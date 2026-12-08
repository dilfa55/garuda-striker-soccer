// The match itself: two teams of five, the ball, the clock, goals and full time.
// No drawing and no browser in it. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react (sound, announcements)
// without the world knowing about screens. The human side's controlled player is
// steered by the `control` argument; every other player thinks in ai.js.

import {
  BALL, CELEBRATION_SECONDS, FORMATION, GOAL, MATCH_SECONDS, PITCH, PLAYER, ROLES, STEP, TEAMS,
} from './config.js';
import { decideCarrier, decideGoalkeeper, decideOutfield, bestPassTarget, homeSpot } from './ai.js';
import {
  GOAL_LEFT_TEAM, GOAL_NONE, GOAL_OVER_BAR, GOAL_RIGHT_TEAM, angleTo, attackedGoalCentre,
  attackedLine, clampPlayer, dist, moveBall,
} from './physics.js';

export const EVENT_KICK = 1;
export const EVENT_PASS = 2;
export const EVENT_SHOT = 4;
export const EVENT_SAVE = 8;
export const EVENT_TACKLE = 16;
export const EVENT_GOAL = 32;
export const EVENT_FULLTIME = 64;
export const EVENT_OVER_BAR = 128;
export const EVENT_WHISTLE = 256;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createWorld(random) {
  const teams = TEAMS.map((team, teamIndex) => ({
    ...team,
    index: teamIndex,
    score: 0,
    players: ROLES.map((role, roleIndex) => ({
      team: teamIndex,
      role,
      roleIndex,
      number: roleIndex === 0 ? 1 : roleIndex + 1,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      face: team.attacksRight ? 0 : Math.PI,
      stamina: PLAYER.staminaMax,
      tackleTimer: 0,
      stumble: 0,
      holdTimer: 0,
    })),
  }));

  const ball = {
    x: PITCH.x + PITCH.width / 2,
    y: PITCH.y + PITCH.height / 2,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: null,
    passer: null,
    intended: null,
    passLockout: 0,
    trail: [],
  };

  const state = {
    teams,
    ball,
    clock: 0,
    phase: 'title', // title | play | goal | fulltime
    goalTimer: 0,
    goalTeam: -1,
    goalScorer: null,
    kickoffProtect: 0,
    kicker: null,
    protectPlayer: null,
    protectTimer: 0,
    ballHeldTime: 0,
    /** Seconds after kick-off during which shoot/pass/tackle input is ignored,
     * so the key that started the match cannot fire a shot by accident. */
    inputGrace: 0,
    controlled: teams[0].players[4],
    charge: 0,
    charging: false,
    crowd: 0,
    shake: 0,
    stepCount: 0,
    stats: { shots: [0, 0], passes: [0, 0], tackles: [0, 0], saves: [0, 0] },
    best: 0,
  };

  function formationSpot(team, roleIndex) {
    const spot = FORMATION[roleIndex];
    const fx = team.attacksRight ? spot.x : 1 - spot.x;
    return {
      x: PITCH.x + fx * PITCH.width,
      y: PITCH.y + spot.y * PITCH.height,
    };
  }

  function placeTeams(kickoffTeam) {
    for (const team of teams) {
      team.players.forEach((player, index) => {
        const spot = formationSpot(team, index);
        player.x = spot.x;
        player.y = spot.y;
        player.vx = 0;
        player.vy = 0;
        player.stumble = 0;
        player.tackleTimer = 0;
        player.face = team.attacksRight ? 0 : Math.PI;
      });
    }
    // The kick-off forward stands on the ball; everyone else stays on their half:
    // the other team's midfield steps back so nobody starts on top of the ball.
    const kicker = teams[kickoffTeam].players[4];
    kicker.x = PITCH.x + PITCH.width / 2 + (teams[kickoffTeam].attacksRight ? -14 : 14);
    kicker.y = PITCH.y + PITCH.height / 2;
    const other = teams[1 - kickoffTeam];
    const centreX = PITCH.x + PITCH.width / 2;
    for (const player of other.players) {
      if (player.role === 'GK') continue;
      if (other.attacksRight) player.x = Math.min(player.x, centreX - 140);
      else player.x = Math.max(player.x, centreX + 140);
    }
    ball.x = PITCH.x + PITCH.width / 2;
    ball.y = PITCH.y + PITCH.height / 2;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.owner = kicker;
    ball.passer = null;
    ball.passLockout = 0;
    ball.trail.length = 0;
    state.controlled = kicker;
    state.charge = 0;
    state.charging = false;
    // The kick-off team gets a short grace period to build up: nobody may
    // tackle the kicker while it lasts, and the kicker's first act is a pass.
    state.kickoffProtect = 2.0;
    state.kicker = kicker;
    state.inputGrace = 0.6;
  }

  function reset() {
    for (const team of teams) team.score = 0;
    state.clock = 0;
    state.phase = 'title';
    state.goalTimer = 0;
    state.goalTeam = -1;
    state.goalScorer = null;
    state.crowd = 0.25;
    state.shake = 0;
    state.stats = { shots: [0, 0], passes: [0, 0], tackles: [0, 0], saves: [0, 0] };
    placeTeams(0);
  }

  function startMatch() {
    reset();
    state.phase = 'play';
  }

  /** Who controls the human side now: the outfielder nearest the ball. */
  function pickControlled() {
    const mine = teams[0].players.filter((p) => p.role !== 'GK');
    let best = state.controlled;
    let bestDist = dist(best.x, best.y, ball.x, ball.y);
    for (const player of mine) {
      const d = dist(player.x, player.y, ball.x, ball.y);
      if (d < bestDist - 30) {
        bestDist = d;
        best = player;
      }
    }
    state.controlled = best;
  }

  function playerSpeed(player, sprinting) {
    const tired = player.stamina < PLAYER.tiredBelow ? PLAYER.tiredSpeed : 1;
    // A diving goalkeeper bursts across the line faster than a sprint.
    // A diving goalkeeper bursts across the line faster than a sprint.
    const base = sprinting ? (player.role === 'GK' ? 460 : PLAYER.sprintSpeed) : PLAYER.walkSpeed;
    return base * tired;
  }

  function movePlayer(player, move, sprinting, dt) {
    const speed = playerSpeed(player, sprinting);
    const wantX = move.x * speed;
    const wantY = move.y * speed;
    player.vx += clamp(wantX - player.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
    player.vy += clamp(wantY - player.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    clampPlayer(player, player.team);
    if (Math.hypot(player.vx, player.vy) > 30) {
      player.face = Math.atan2(player.vy, player.vx);
    }
    // Stamina: sprinting drains, standing still refills fastest.
    if (sprinting && Math.hypot(move.x, move.y) > 0.1) {
      player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    } else if (Math.hypot(move.x, move.y) < 0.1) {
      player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegenIdle * dt);
    } else {
      player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
    }
  }

  function releaseBall(player, vx, vy, vz) {
    ball.owner = null;
    ball.passer = player;
    ball.intended = null;
    ball.passLockout = BALL.passLockout;
    ball.x = player.x + Math.cos(player.face) * (PLAYER.radius + BALL.radius + 2);
    ball.y = player.y + Math.sin(player.face) * (PLAYER.radius + BALL.radius + 2);
    ball.vx = vx;
    ball.vy = vy;
    ball.vz = vz;
    const speed = Math.hypot(vx, vy);
    if (speed > BALL.maxSpeed) {
      ball.vx = (vx / speed) * BALL.maxSpeed;
      ball.vy = (vy / speed) * BALL.maxSpeed;
    }
  }

  function doPass(player) {
    const target = bestPassTarget(player, teams[player.team].players, teams[1 - player.team].players);
    if (target === null) return false;
    passTo(player, target);
    return true;
  }

  /** A kick-off pass: back to the nearest defender to start the build-up. */
  function doKickoffPass(player) {
    const mates = teams[player.team].players.filter((p) => p.role === 'DF');
    let best = mates[0];
    let bestDist = Infinity;
    for (const mate of mates) {
      const d = dist(player.x, player.y, mate.x, mate.y);
      if (d < bestDist) {
        bestDist = d;
        best = mate;
      }
    }
    passTo(player, best);
    state.kicker = null;
    state.kickoffProtect = 0;
    // The defender who takes the kick-off pass gets a moment to settle.
    state.protectPlayer = best;
    state.protectTimer = 1.2;
    return true;
  }

  function passTo(player, target) {
    const lead = 0.28;
    const tx = target.x + target.vx * lead;
    const ty = target.y + target.vy * lead;
    const angle = angleTo(player.x, player.y, tx, ty);
    player.face = angle;
    releaseBall(player, Math.cos(angle) * BALL.passSpeed, Math.sin(angle) * BALL.passSpeed, 0);
    ball.intended = target;
    state.stats.passes[player.team] += 1;
  }

  function doShoot(player, power, aim) {
    const goal = attackedGoalCentre(player.team);
    // Aim at the far corner from the keeper: the keeper's y decides which.
    const keeper = teams[1 - player.team].players[0];
    const farY = keeper.y > (GOAL.mouthTop + GOAL.mouthBottom) / 2
      ? GOAL.mouthTop + 14
      : GOAL.mouthBottom - 14;
    let targetX = goal.x;
    let targetY = farY;
    if (aim !== null && aim !== undefined) {
      // A mouse aim bends the shot toward the click, clamped inside the goal.
      targetX = clamp(aim.x, Math.min(goal.x, PITCH.x + PITCH.width) - 4, Math.max(goal.x, PITCH.x + PITCH.width) + 4);
      targetY = clamp(aim.y, GOAL.mouthTop + 8, GOAL.mouthBottom - 8);
    }
    // An aimed shot (mouse) goes where it is pointed; a struck shot without an
    // aim wobbles off the far corner, more the harder it is hit, so not every
    // shot is a goal: some fly wide and rattle the boards.
    if (aim === null || aim === undefined) {
      targetY = clamp(targetY + (random() - 0.5) * (70 - power * 34), GOAL.mouthTop - 26, GOAL.mouthBottom + 26);
    }
    const angle = angleTo(player.x, player.y, targetX, targetY);
    player.face = angle;
    const speed = BALL.shotSpeed + power * BALL.shotChargeBonus;
    // Rise just enough to clear the grass but stay under the bar at the line:
    // pick vz so the ball is ~20px up when it reaches the goal, whatever the range.
    const flightTime = Math.max(0.12, dist(player.x, player.y, targetX, targetY) / speed);
    const riseVelocity = (20 + 260 * flightTime * flightTime) / flightTime;
    releaseBall(player, Math.cos(angle) * speed, Math.sin(angle) * speed, riseVelocity);
    ball.z = 0.1;
    state.stats.shots[player.team] += 1;
    return true;
  }

  function doTackle(player) {
    if (player.tackleTimer > 0 || player.stumble > 0) return 0;
    player.tackleTimer = PLAYER.tackleCooldown;
    const carrier = ball.owner;
    // During a grace period the protected player cannot be tackled: the lunge
    // whiffs and the tackler stumbles past. This covers the kick-off taker and
    // anyone who just received a keeper's clearance.
    if (carrier !== null && carrier.team !== player.team
      && ((carrier === state.kicker && state.kickoffProtect > 0)
        || (carrier === state.protectPlayer && state.protectTimer > 0))) {
      const angle = angleTo(player.x, player.y, carrier.x, carrier.y);
      player.vx = Math.cos(angle) * PLAYER.tackleSpeed;
      player.vy = Math.sin(angle) * PLAYER.tackleSpeed;
      player.face = angle;
      player.stumble = 0.4;
      return 0;
    }
    let events = 0;
    const target = carrier !== null
      ? { x: carrier.x, y: carrier.y }
      : { x: ball.x, y: ball.y };
    const angle = angleTo(player.x, player.y, target.x, target.y);
    player.vx = Math.cos(angle) * PLAYER.tackleSpeed;
    player.vy = Math.sin(angle) * PLAYER.tackleSpeed;
    player.face = angle;
    if (carrier !== null && carrier.team !== player.team && dist(player.x, player.y, carrier.x, carrier.y) < PLAYER.tackleReach + 14) {
      // A clean nick: the ball pops loose toward the tackler's team.
      if (random() < 0.5) {
        const pop = angleTo(carrier.x, carrier.y, player.x, player.y) + (random() - 0.5) * 0.9;
        releaseBall(carrier, Math.cos(pop) * 220, Math.sin(pop) * 220, 0);
        ball.passer = null;
        carrier.stumble = 0.45;
        state.stats.tackles[player.team] += 1;
        events |= EVENT_TACKLE;
      } else {
        player.stumble = 0.4;
      }
    } else {
      player.stumble = 0.35;
    }
    return events;
  }

  /** A goalkeeper that catches a slow ball plays it long upfield at once: a
   * short pass to a pressed defender would feed the press, so the keeper
   * clears to the most open midfielder or forward instead. */
  function keeperDistribute(keeper) {
    const mates = teams[keeper.team].players.filter((p) => p.role === 'MF' || p.role === 'FW');
    let best = mates[0];
    let bestOpen = -Infinity;
    for (const mate of mates) {
      let open = 0;
      for (const opp of teams[1 - keeper.team].players) open += dist(mate.x, mate.y, opp.x, opp.y);
      if (open > bestOpen) {
        bestOpen = open;
        best = mate;
      }
    }
    const angle = angleTo(keeper.x, keeper.y, best.x, best.y);
    keeper.face = angle;
    releaseBall(keeper, Math.cos(angle) * BALL.passSpeed * 0.9, Math.sin(angle) * BALL.passSpeed * 0.9, 0);
    ball.intended = best;
    state.stats.passes[keeper.team] += 1;
    // The receiver gets a moment to settle before anyone may tackle him.
    state.protectPlayer = best;
    state.protectTimer = 1.2;
  }

  function onGoal(scoringTeam, scorer) {
    teams[scoringTeam].score += 1;
    state.phase = 'goal';
    state.goalTimer = CELEBRATION_SECONDS;
    state.goalTeam = scoringTeam;
    state.goalScorer = scorer;
    state.crowd = 1;
    state.shake = 10;
    state.charging = false;
    state.charge = 0;
  }

  function goalKick(defendingTeam) {
    const keeper = teams[defendingTeam].players[0];
    ball.x = keeper.x + (teams[defendingTeam].attacksRight ? 26 : -26);
    ball.y = keeper.y;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.owner = keeper;
    ball.passer = null;
    ball.passLockout = 0;
    keeper.holdTimer = 0.5;
  }

  /**
   * One fixed step. `control` steers the human side's controlled player:
   * {move, sprint, pass, shootPress, shootRelease, shootHeld, tackle, aim}.
   * In the title screen the world idles; in a goal celebration it counts down.
   */
  function step(dt, control) {
    let events = 0;
    if (state.phase === 'title') {
      // Idle sway behind the title: players breathe on their spots, ball at centre.
      const t = state.clock;
      state.clock += dt;
      for (const team of teams) {
        for (const player of team.players) {
          const spot = formationSpot(team, player.roleIndex);
          player.x = spot.x + Math.sin(t * 0.8 + player.roleIndex) * 4;
          player.y = spot.y + Math.cos(t * 0.6 + player.roleIndex * 2) * 4;
        }
      }
      return events;
    }
    if (state.phase === 'fulltime') return events;
    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      state.crowd = Math.max(0.4, state.crowd - dt * 0.25);
      state.shake = Math.max(0, state.shake - dt * 14);
      if (state.goalTimer <= 0) {
        placeTeams(1 - state.goalTeam);
        state.phase = 'play';
      }
      return events;
    }

    // --- play ---
    state.clock += dt;
    state.stepCount += 1;
    if (state.inputGrace > 0) {
      state.inputGrace -= dt;
      if (control !== null) {
        control = {
          ...control,
          pass: false,
          shootPress: false,
          shootRelease: false,
          shootHeld: false,
          tackle: false,
        };
      }
    }
    if (state.kickoffProtect > 0) {
      state.kickoffProtect -= dt;
      if (state.kickoffProtect <= 0) state.kicker = null;
    }
    if (state.protectTimer > 0) {
      state.protectTimer -= dt;
      if (state.protectTimer <= 0) state.protectPlayer = null;
    }
    state.crowd = Math.max(0.15, state.crowd - dt * 0.08);
    state.shake = Math.max(0, state.shake - dt * 14);
    if (ball.passLockout > 0) ball.passLockout -= dt;
    if (state.clock >= MATCH_SECONDS) {
      state.phase = 'fulltime';
      state.crowd = 0.4;
      return events | EVENT_FULLTIME | EVENT_WHISTLE;
    }

    pickControlled();
    const controlled = state.controlled;

    // A goalkeeper holding the ball plays it out after a short hold.
    if (ball.owner !== null && ball.owner.role === 'GK') {
      ball.owner.holdTimer -= dt;
      if (ball.owner.holdTimer <= 0) keeperDistribute(ball.owner);
    }

    // Charge a shot while the button is held by the ball carrier; a quick tap
    // still shoots (soft), and losing the ball clears the charge.
    if (control !== null && ball.owner === controlled) {
      if (control.shootPress) state.charging = true;
      if (control.shootHeld) {
        state.charging = true;
        state.charge = Math.min(1, state.charge + dt / 0.7);
      }
      if (control.shootRelease) {
        const power = state.charging ? 0.45 + 0.55 * state.charge : 0.45;
        doShoot(controlled, power, control.aim);
        state.charging = false;
        state.charge = 0;
        events |= EVENT_SHOT;
      }
    } else {
      state.charging = false;
      state.charge = 0;
    }

    // Teams take turns acting first each step, so neither side wins every 50/50
    // just by going first in the loop.
    const order = state.stepCount % 2 === 0 ? teams : [teams[1], teams[0]];
    for (const team of order) {
      for (const player of team.players) {
        if (player.tackleTimer > 0) player.tackleTimer -= dt;
        if (player.stumble > 0) {
          player.stumble -= dt;
          player.vx *= 0.9;
          player.vy *= 0.9;
          player.x += player.vx * dt;
          player.y += player.vy * dt;
          clampPlayer(player, player.team);
          continue;
        }
        let decision;
        if (player === controlled && control !== null) {
          decision = {
            move: control.move,
            sprint: control.sprint,
            pass: false,
            shoot: false,
            shootPower: 0,
            tackle: false,
          };
        } else if (ball.owner === player) {
          // A goalkeeper with the ball holds still: the world plays it out.
          decision = player.role === 'GK'
            ? { move: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, shootPower: 0, tackle: false }
            : decideCarrier(player, state);
        } else if (player.role === 'GK') {
          decision = decideGoalkeeper(player, state);
        } else {
          decision = decideOutfield(player, state);
        }

        if (player === controlled && control !== null) {
          if (control.pass && ball.owner === player) {
            if (doPass(player)) events |= EVENT_PASS;
          } else if (control.tackle && ball.owner !== player) {
            events |= doTackle(player);
          }
        } else {
          if (decision.kickoffPass && ball.owner === player) {
            doKickoffPass(player);
            events |= EVENT_PASS;
          } else if (decision.pass && ball.owner === player) {
            if (doPass(player)) events |= EVENT_PASS;
          } else if (decision.shoot && ball.owner === player) {
            doShoot(player, decision.shootPower, null);
            events |= EVENT_SHOT;
          } else if (decision.tackle && ball.owner !== player) {
            events |= doTackle(player);
          }
        }

        movePlayer(player, decision.move, decision.sprint, dt);

        // The keeper catches a slow ball and plays it out at once — but only a
        // ball coming at his goal (or a dead ball at his feet): he is not a
        // vacuum for every loose ball near the line. Only a catch of a
        // genuinely fast ball counts as a save in the stats.
        const incoming = Math.hypot(ball.vx, ball.vy);
        const towardGoal = player.team === 0 ? ball.vx < 0 : ball.vx > 0;
        if (player.role === 'GK' && ball.owner === null && ball.z < 12
          && incoming < BALL.trapSpeed && (towardGoal || incoming < 150)
          && dist(player.x, player.y, ball.x, ball.y) < PLAYER.radius + BALL.radius + 12) {
          ball.owner = player;
          ball.passer = null;
          ball.passLockout = 0;
          if (incoming > 350) {
            events |= EVENT_SAVE;
            state.stats.saves[player.team] += 1;
          }
          keeperDistribute(player);
          events |= EVENT_PASS;
        }
      }
    }

    // The ball follows its owner; otherwise it rolls free.
    if (ball.owner !== null) {
      state.ballHeldTime += dt;
      const owner = ball.owner;
      ball.x = owner.x + Math.cos(owner.face) * (PLAYER.radius + BALL.radius + 2);
      ball.y = owner.y + Math.sin(owner.face) * (PLAYER.radius + BALL.radius + 2);
      ball.z = 0;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
    } else {
      state.ballHeldTime = 0;
      const goal = moveBall(ball, dt);
      if (goal === GOAL_LEFT_TEAM || goal === GOAL_RIGHT_TEAM) {
        // Left goal belongs to team 1 (blue defends left)... team 0 attacks right,
        // so a ball in the left goal was scored by team 1; in the right, by team 0.
        const scoringTeam = goal === GOAL_RIGHT_TEAM ? 0 : 1;
        onGoal(scoringTeam, null);
        events |= EVENT_GOAL | EVENT_WHISTLE;
      } else if (goal === GOAL_OVER_BAR) {
        const defendingTeam = ball.x < PITCH.x + PITCH.width / 2 ? 1 : 0;
        goalKick(defendingTeam);
        events |= EVENT_OVER_BAR;
      }
      // A fast ball at the keeper's gloves, flying at his goal: parry it away.
      if (state.phase === 'play' && ball.owner === null) {
        for (const team of teams) {
          const keeper = team.players[0];
          const towardGoal = keeper.team === 0 ? ball.vx < 0 : ball.vx > 0;
          if (towardGoal
            && dist(keeper.x, keeper.y, ball.x, ball.y) < PLAYER.radius + BALL.radius + 10
            && Math.hypot(ball.vx, ball.vy) > BALL.trapSpeed && ball.z < 40) {
            const away = keeper.team === 0 ? 1 : -1;
            ball.vx = away * 380 + (random() - 0.5) * 160;
            ball.vy = (ball.y < PITCH.y + PITCH.height / 2 ? -1 : 1) * (180 + random() * 160);
            ball.vz = 120;
            ball.x = keeper.x + away * (PLAYER.radius + BALL.radius + 4);
            state.stats.saves[keeper.team] += 1;
            state.crowd = Math.max(state.crowd, 0.55);
            events |= EVENT_SAVE;
          }
        }
      }
    }

    // A slow free ball near a player is trapped; the pass's intended receiver
    // reaches a little further, so passes really find their man.
    if (ball.owner === null && state.phase === 'play'
      && Math.hypot(ball.vx, ball.vy) < BALL.trapSpeed && ball.z < 14) {
      let best = null;
      let bestDist = Infinity;
      for (const team of teams) {
        for (const player of team.players) {
          if (ball.passer === player && ball.passLockout > 0) continue;
          const reach = PLAYER.radius + BALL.radius + (player === ball.intended ? 26 : 14);
          const d = dist(player.x, player.y, ball.x, ball.y) - (player === ball.intended ? 12 : 0);
          if (d < bestDist && dist(player.x, player.y, ball.x, ball.y) < reach) {
            bestDist = d;
            best = player;
          }
        }
      }
      if (best !== null) {
        ball.owner = best;
        ball.passer = null;
        ball.intended = null;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        ball.z = 0;
        events |= EVENT_KICK;
      }
    }

    // Trail for the motion blur on fast balls (newest first, capped).
    if (Math.hypot(ball.vx, ball.vy) > 380) {
      ball.trail.unshift({ x: ball.x, y: ball.y });
      if (ball.trail.length > 7) ball.trail.pop();
    } else if (ball.trail.length > 0) {
      ball.trail.pop();
    }

    return events;
  }

  reset();
  return { state, reset, startMatch, step, placeTeams };
}
