// The brains: where each player runs when they do not have the ball, what the
// ball carrier does with it, and how the goalkeeper guards the line. The human
// side's controlled player is steered by input instead; everyone else thinks here.
// `decide` returns {move: {x, y}, sprint, pass, shoot, shootPower, tackle}.

import { BALL, FORMATION, GOAL, PITCH, PLAYER } from './config.js';
import { angleTo, attackedGoalCentre, attackedLine, dist, inMouth } from './physics.js';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toward(from, to, out) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  out.x = dx / length;
  out.y = dy / length;
  return out;
}

/** The team's home spot for a role, shifted toward the ball as the game flows. */
export function homeSpot(team, roleIndex, ball) {
  const spot = FORMATION[roleIndex];
  const fx = team.attacksRight ? spot.x : 1 - spot.x;
  const x = PITCH.x + fx * PITCH.width;
  const y = PITCH.y + spot.y * PITCH.height;
  // The whole shape leans toward the ball: attack when it is upfield, cover when back.
  const lean = team.attacksRight ? 0.22 : -0.22;
  const ballLean = ((ball.x - (PITCH.x + PITCH.width / 2)) / PITCH.width) * lean * PITCH.width;
  return {
    x: clamp(x + ballLean, PITCH.x + 30, PITCH.x + PITCH.width - 30),
    y: clamp(y + (ball.y - (PITCH.y + PITCH.height / 2)) * 0.18, PITCH.y + 30, PITCH.y + PITCH.height - 30),
  };
}

/** The most open teammate to pass to: ahead of the carrier, far from opponents. */
export function bestPassTarget(carrier, teammates, opponents) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate === carrier || mate.role === 'GK') continue;
    const goalX = attackedLine(carrier.team);
    const forward = carrier.team === 0 ? mate.x - carrier.x : carrier.x - mate.x;
    let open = 0;
    for (const opp of opponents) open += dist(mate.x, mate.y, opp.x, opp.y);
    const score = forward * 1.4 + open * 0.5 + (mate.role === 'FW' ? 60 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** A carrier's decision: shoot in range, pass when pressed, else dribble at goal. */
export function decideCarrier(player, world) {
  const out = { move: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, shootPower: 0.7, tackle: false, kickoffPass: false };
  // Fresh from kick-off: play it back to a defender and build up.
  if (world.kickoffProtect > 0 && world.kicker === player) {
    out.kickoffPass = true;
    out.pass = true;
    return out;
  }
  const goal = attackedGoalCentre(player.team);
  const goalDist = dist(player.x, player.y, goal.x, goal.y);
  const opponents = world.teams[1 - player.team].players;
  let nearestOpp = Infinity;
  for (const opp of opponents) nearestOpp = Math.min(nearestOpp, dist(player.x, player.y, opp.x, opp.y));
  const goalAngle = Math.abs(angleTo(player.x, player.y, goal.x, goal.y));
  const heldTime = world.ballHeldTime || 0;

  // A defender who has carried the ball well out of his own half lays it off
  // instead of dribbling the whole pitch: build-up, not a solo run.
  if (player.role === 'DF') {
    const spot = FORMATION[player.roleIndex];
    const homeX = PITCH.x + (player.team === 0 ? spot.x : 1 - spot.x) * PITCH.width;
    const advanced = player.team === 0 ? player.x - homeX : homeX - player.x;
    if (advanced > 240) {
      out.pass = true;
      return out;
    }
  }

  if (goalDist < 230 && goalAngle < 0.95 && heldTime > 0.4) {
    // In range with a sight of goal, ball settled: shoot, harder the closer it is.
    out.shoot = true;
    out.shootPower = clamp(1.15 - goalDist / 500, 0.55, 1);
    return out;
  }
  if (nearestOpp < 60) {
    // Pressed: pass to the most open teammate, or shoot if the goal is near.
    if (goalDist < 380) {
      out.shoot = true;
      out.shootPower = 0.8;
    } else {
      out.pass = true;
    }
    return out;
  }
  // Dribble at the goal, bending around the nearest opponent.
  const move = toward(player, goal, out.move);
  let dodgeX = 0;
  let dodgeY = 0;
  for (const opp of opponents) {
    const d = dist(player.x, player.y, opp.x, opp.y);
    if (d < 90) {
      dodgeX += (player.x - opp.x) / d;
      dodgeY += (player.y - opp.y) / d;
    }
  }
  if (dodgeX !== 0 || dodgeY !== 0) {
    const len = Math.hypot(dodgeX, dodgeY);
    move.x = (move.x + (dodgeX / len) * 0.6) / 1.3;
    move.y = (move.y + (dodgeY / len) * 0.6) / 1.3;
    const m = Math.hypot(move.x, move.y);
    move.x /= m;
    move.y /= m;
  }
  out.sprint = goalDist > 240 && player.stamina > 30;
  return out;
}

/** A goalkeeper's decision: hold the line between ball and goal, rush loose balls near. */
export function decideGoalkeeper(player, world) {
  const out = { move: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, shootPower: 0, tackle: false };
  const ball = world.ball;
  const ownGoalX = player.team === 0 ? PITCH.x : PITCH.x + PITCH.width;
  // Close to the line: the keeper's gloves must reach a ball crossing it.
  const standOff = 14;
  const guardX = player.team === 0 ? ownGoalX + standOff : ownGoalX - standOff;
  // Hold the angle: stand on the goal line between the ball and the goal's
  // centre, so neither corner is left wide open.
  const centreY = (GOAL.mouthTop + GOAL.mouthBottom) / 2;
  const guardY = clamp(centreY + (ball.y - centreY) * 0.45, GOAL.mouthTop - 10, GOAL.mouthBottom + 10);
  // A loose ball close to goal: rush it.
  if (ball.owner === null && dist(player.x, player.y, ball.x, ball.y) < 190 && Math.abs(ball.x - ownGoalX) < 260) {
    toward(player, ball, out.move);
    out.sprint = true;
    return out;
  }
  // A shot flying at the goal: dive across to cut it off, but only once it is
  // close, and never perfectly: the dive aims a little off the true line.
  if (ball.owner === null && Math.hypot(ball.vx, ball.vy) > 420) {
    const timeToLine = Math.abs((ownGoalX - ball.x) / (ball.vx || 1));
    if (timeToLine < 0.5) {
      const interceptY = ball.y + ball.vy * timeToLine + (ball.y > (GOAL.mouthTop + GOAL.mouthBottom) / 2 ? -16 : 16);
      if (inMouth(interceptY)) {
        toward(player, { x: guardX, y: interceptY }, out.move);
        out.sprint = true;
        return out;
      }
    }
  }
  toward(player, { x: guardX, y: guardY }, out.move);
  return out;
}

/** An outfield player without the ball: press the carrier, or hold the shape. */
export function decideOutfield(player, world) {
  const out = { move: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, shootPower: 0, tackle: false };
  const ball = world.ball;
  const myTeam = world.teams[player.team];
  const hasBall = ball.owner !== null && ball.owner.team === player.team;
  const ballX = ball.x;
  const ballY = ball.y;

  if (hasBall) {
    // Support the carrier: the nearest two push into space ahead of the ball.
    const spot = homeSpot(myTeam, player.roleIndex, ball);
    const ahead = player.team === 0 ? 90 : -90;
    const target = { x: clamp(spot.x + ahead * 0.6, PITCH.x + 30, PITCH.x + PITCH.width - 30), y: spot.y };
    toward(player, target, out.move);
    return out;
  }

  // Defending: the nearest outfielders press the carrier; the rest hold shape.
  // The human side presses with one AI teammate (the human is the other
  // presser); the AI side presses with two, so the numbers stay even.
  const carrier = ball.owner;
  const pressers = player.team === 0 ? 1 : 2;
  const mates = myTeam.players.filter((p) => p.role !== 'GK' && p !== player);
  const myDist = carrier ? dist(player.x, player.y, carrier.x, carrier.y) : Infinity;
  let nearer = 0;
  for (const mate of mates) {
    if (carrier && dist(mate.x, mate.y, carrier.x, carrier.y) < myDist) nearer += 1;
  }
  if (carrier !== null && nearer < pressers) {
    toward(player, { x: carrier.x, y: carrier.y }, out.move);
    out.sprint = myDist > 120 && player.stamina > 25;
    // Close enough to nick it: lunge.
    if (myDist < PLAYER.tackleReach + 6) out.tackle = true;
    return out;
  }
  if (ball.owner === null) {
    // Loose ball: the nearest outfielder chases it.
    let nearestMate = Infinity;
    for (const mate of mates) nearestMate = Math.min(nearestMate, dist(mate.x, mate.y, ballX, ballY));
    if (myDist !== Infinity && dist(player.x, player.y, ballX, ballY) <= nearestMate + 1) {
      toward(player, { x: ballX, y: ballY }, out.move);
      out.sprint = true;
      return out;
    }
  }
  const spot = homeSpot(myTeam, player.roleIndex, ball);
  toward(player, spot, out.move);
  return out;
}

/**
 * The autopilot that stages screenshots: it steers the human side's controlled
 * player the way a decent player would — chase the ball, pass when pressed,
 * shoot in range — while the rest of the match is the real AI. `attack` makes
 * it push forward instead of holding shape.
 */
export function autopilot(player, world, attack) {
  const ball = world.ball;
  if (ball.owner === player) return decideCarrier(player, world);
  if (ball.owner !== null && ball.owner.team === player.team) {
    const out = { move: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, shootPower: 0, tackle: false };
    const goal = attackedGoalCentre(player.team);
    const spot = homeSpot(world.teams[player.team], player.roleIndex, ball);
    const target = attack
      ? { x: clamp(goal.x + (player.team === 0 ? -160 : 160), PITCH.x + 40, PITCH.x + PITCH.width - 40), y: ball.y }
      : spot;
    toward(player, target, out.move);
    out.sprint = attack;
    return out;
  }
  // Defending or loose: chase the ball.
  const out = { move: { x: 0, y: 0 }, sprint: true, pass: false, shoot: false, shootPower: 0, tackle: false };
  toward(player, { x: ball.x, y: ball.y }, out.move);
  if (ball.owner !== null && dist(player.x, player.y, ball.owner.x, ball.owner.y) < PLAYER.tackleReach + 6) {
    out.tackle = true;
  }
  return out;
}
