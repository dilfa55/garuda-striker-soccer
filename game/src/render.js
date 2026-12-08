// Everything the eye sees, drawn on one canvas: the stands and their crowd,
// the striped pitch with its markings, the two goals and nets, the players in
// readable kits, the ball with its shadow and trail, the scoreboard and clock,
// and the title, goal, pause and full-time panels. The logical field is
// 1280x720; the canvas scales to the window.

import { FIELD, GOAL, MATCH_SECONDS, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_GOAL = 3;
export const SCREEN_OVER = 4;

const CROWD_COLOURS = ['#f2c94c', '#e5484d', '#3b82f6', '#f4f7f4', '#ff8a5c', '#7dd87d', '#c084fc'];

function formatClock(seconds) {
  const total = Math.max(0, Math.min(MATCH_SECONDS, Math.floor(seconds)));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let confetti = [];
  const crowdRandom = createRandom(20261207);
  const crowd = [];
  for (let i = 0; i < 340; i += 1) {
    const top = i < 170;
    crowd.push({
      x: 20 + crowdRandom() * (FIELD.width - 40),
      y: top ? 10 + crowdRandom() * 78 : FIELD.height - 66 + crowdRandom() * 56,
      colour: CROWD_COLOURS[Math.floor(crowdRandom() * CROWD_COLOURS.length)],
      phase: crowdRandom() * Math.PI * 2,
      size: 3 + crowdRandom() * 3,
    });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    scale = Math.min(width / FIELD.width, height / FIELD.height) * ratio;
    offsetX = (canvas.width - FIELD.width * scale) / 2;
    offsetY = (canvas.height - FIELD.height * scale) / 2;
  }

  function celebrate() {
    const burst = createRandom(99);
    confetti = [];
    for (let i = 0; i < 160; i += 1) {
      confetti.push({
        x: FIELD.width / 2 + (burst() - 0.5) * 700,
        y: 60 + burst() * 120,
        vx: (burst() - 0.5) * 120,
        vy: 60 + burst() * 140,
        colour: CROWD_COLOURS[Math.floor(burst() * CROWD_COLOURS.length)],
        size: 4 + burst() * 5,
        rot: burst() * Math.PI,
        spin: (burst() - 0.5) * 6,
      });
    }
  }

  function updateConfetti(dt) {
    for (const piece of confetti) {
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.rot += piece.spin * dt;
      piece.vy += 30 * dt;
    }
    confetti = confetti.filter((piece) => piece.y < FIELD.height + 20);
  }

  function drawCrowd(time, excitement) {
    for (const person of crowd) {
      const jump = excitement * Math.abs(Math.sin(time * 7 + person.phase)) * 9;
      ctx.fillStyle = person.colour;
      ctx.beginPath();
      ctx.arc(person.x, person.y - jump, person.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPitch() {
    // Surround and stands.
    ctx.fillStyle = PALETTE.surround;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.standTop;
    ctx.fillRect(0, 0, FIELD.width, PITCH.y - 6);
    ctx.fillStyle = PALETTE.standBottom;
    ctx.fillRect(0, PITCH.y + PITCH.height + 6, FIELD.width, FIELD.height - PITCH.y - PITCH.height - 6);
    // Mowed stripes.
    const stripes = 12;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.stripeA : PALETTE.stripeB;
      ctx.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes, PITCH.height);
    }
    // Line markings.
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    ctx.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.line;
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty and goal boxes, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(Math.min(x0, x0 + dir * 168), PITCH.y + 96, 168, PITCH.height - 192);
      ctx.strokeRect(Math.min(x0, x0 + dir * 64), PITCH.y + 176, 64, PITCH.height - 352);
      ctx.beginPath();
      ctx.arc(x0 + dir * 118, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
      ctx.fill();
      // Penalty arc.
      ctx.beginPath();
      ctx.arc(x0 + dir * 118, PITCH.y + PITCH.height / 2, 58, side === 0 ? -0.93 : Math.PI - 0.93, side === 0 ? 0.93 : Math.PI + 0.93);
      ctx.stroke();
    }
    // Corner arcs.
    ctx.lineWidth = 2;
    for (const [cx, cy, start] of [
      [PITCH.x, PITCH.y, 0],
      [PITCH.x + PITCH.width, PITCH.y, Math.PI / 2],
      [PITCH.x + PITCH.width, PITCH.y + PITCH.height, Math.PI],
      [PITCH.x, PITCH.y + PITCH.height, -Math.PI / 2],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 18, start, start + Math.PI / 2);
      ctx.stroke();
    }
  }

  function drawGoals() {
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? -1 : 1;
      const netX = Math.min(x0, x0 + dir * GOAL.depth);
      // Net: translucent box with a grid.
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(netX, GOAL.mouthTop, GOAL.depth, GOAL.mouthBottom - GOAL.mouthTop);
      ctx.strokeStyle = PALETTE.net;
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= GOAL.depth; gx += 8) {
        ctx.beginPath();
        ctx.moveTo(netX + gx, GOAL.mouthTop);
        ctx.lineTo(netX + gx, GOAL.mouthBottom);
        ctx.stroke();
      }
      for (let gy = GOAL.mouthTop; gy <= GOAL.mouthBottom; gy += 10) {
        ctx.beginPath();
        ctx.moveTo(netX, gy);
        ctx.lineTo(netX + GOAL.depth, gy);
        ctx.stroke();
      }
      // Posts and crossbar.
      ctx.fillStyle = PALETTE.post;
      for (const py of [GOAL.mouthTop, GOAL.mouthBottom]) {
        ctx.beginPath();
        ctx.arc(x0, py, GOAL.postRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillRect(Math.min(x0, x0), GOAL.mouthTop - 3, 3, GOAL.mouthBottom - GOAL.mouthTop + 6);
    }
  }

  function drawPlayers(state, time) {
    for (const team of state.teams) {
      for (const player of team.players) {
        const isControlled = state.phase === 'play' && player === state.controlled;
        // Shadow.
        ctx.fillStyle = PALETTE.shadow;
        ctx.beginPath();
        ctx.ellipse(player.x + 2, player.y + PLAYER.radius - 2, PLAYER.radius, PLAYER.radius * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
        // Controlled player's pulsing ring and YOU tag.
        if (isControlled) {
          const pulse = 3 + Math.sin(time * 6) * 1.5;
          ctx.strokeStyle = PALETTE.youRing;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(player.x, player.y, PLAYER.radius + 6 + pulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = PALETTE.youRing;
          ctx.font = 'bold 13px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('YOU', player.x, player.y - PLAYER.radius - 14);
        }
        // Kit: circle, darker ring, number, facing tick.
        ctx.fillStyle = team.main;
        ctx.beginPath();
        ctx.arc(player.x, player.y, PLAYER.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = team.dark;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.strokeStyle = team.trim;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(player.x, player.y);
        ctx.lineTo(player.x + Math.cos(player.face) * (PLAYER.radius + 5), player.y + Math.sin(player.face) * (PLAYER.radius + 5));
        ctx.stroke();
        ctx.fillStyle = team.number;
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(player.number), player.x, player.y + 0.5);
        ctx.textBaseline = 'alphabetic';
        // Stamina bar under the controlled player while it is low or sprinting.
        if (isControlled && player.stamina < 70) {
          const width = 44;
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          roundRect(ctx, player.x - width / 2, player.y + PLAYER.radius + 6, width, 6, 3);
          ctx.fill();
          ctx.fillStyle = player.stamina < PLAYER.tiredBelow ? '#ff5c5c' : PALETTE.gold;
          roundRect(ctx, player.x - width / 2, player.y + PLAYER.radius + 6, width * (player.stamina / 100), 6, 3);
          ctx.fill();
        }
        if (player.stumble > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('✕', player.x, player.y - PLAYER.radius - 4);
        }
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    // Motion trail on a fast ball.
    ball.trail.forEach((point, index) => {
      ctx.fillStyle = `rgba(255,255,255,${0.28 - index * 0.035})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 7 - index * 0.7, 0, Math.PI * 2);
      ctx.fill();
    });
    // Shadow stays on the grass; the ball rises above it.
    const heightScale = 1 - Math.min(0.45, ball.z / 120);
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(ball.x + 3, ball.y + 7, 10 * heightScale + 2, 4.5 * heightScale + 1, 0, 0, Math.PI * 2);
    ctx.fill();
    const y = ball.y - ball.z;
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath();
    ctx.arc(ball.x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Spots that turn as the ball rolls, so it reads at speed.
    const spin = ball.x * 0.05 + ball.y * 0.03;
    ctx.fillStyle = PALETTE.ballMark;
    for (let i = 0; i < 3; i += 1) {
      const a = spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(ball.x + Math.cos(a) * 4.5, y + Math.sin(a) * 4.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Shot-charge ring around the carrier while aiming.
    if (state.charging && state.controlled !== null) {
      const p = state.controlled;
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.charge);
      ctx.stroke();
    }
  }

  function drawScoreboard(state) {
    const width = 420;
    const height = 58;
    const x = (FIELD.width - width) / 2;
    const y = 14;
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, x, y, width, height, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, width, height, 12);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = TEAMS[0].main;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('GAR', x + 52, y + height / 2 + 1);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`${state.teams[0].score}  –  ${state.teams[1].score}`, x + width / 2, y + height / 2 + 1);
    ctx.fillStyle = TEAMS[1].main;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('SAM', x + width - 52, y + height / 2 + 1);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(formatClock(state.clock), x + width / 2, y + height + 14);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Garuda Merah', 18, y + 24);
    ctx.textAlign = 'right';
    ctx.fillText('Samudra Biru', FIELD.width - 18, y + 24);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
  }

  function drawHints() {
    ctx.fillStyle = 'rgba(10, 18, 12, 0.72)';
    roundRect(ctx, FIELD.width / 2 - 330, FIELD.height - 34, 660, 26, 13);
    ctx.fill();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WASD / arrows move   ·   X pass   ·   SPACE shoot (hold = power)   ·   SHIFT sprint   ·   C tackle   ·   P pause', FIELD.width / 2, FIELD.height - 16);
  }

  function drawBanner(text, subtext) {
    ctx.fillStyle = 'rgba(8, 14, 9, 0.45)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.banner;
    ctx.font = 'bold 92px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, FIELD.width / 2, FIELD.height / 2 - 6);
    if (subtext) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.fillText(subtext, FIELD.width / 2, FIELD.height / 2 + 44);
    }
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(8, 14, 9, 0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GARUDA STRIKER', FIELD.width / 2, 268);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('5-a-side arcade soccer  ·  Garuda Merah vs Samudra Biru', FIELD.width / 2, 322);
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('First to the final whistle wins. Two minutes, no mercy.', FIELD.width / 2, 360);
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, FIELD.width / 2 - 300, 398, 600, 108, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    roundRect(ctx, FIELD.width / 2 - 300, 398, 600, 108, 14);
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('WASD / arrows — move        X — pass        SPACE — shoot (hold for power)', FIELD.width / 2, 432);
    ctx.fillText('SHIFT — sprint (stamina)        C — tackle        Click — shoot at the cursor', FIELD.width / 2, 462);
    ctx.fillText('P — pause        Auto-switches to the player nearest the ball', FIELD.width / 2, 492);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText('Press SPACE or click to kick off', FIELD.width / 2, 566);
    if (best > 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(`Best winning margin: ${best} goal${best === 1 ? '' : 's'}`, FIELD.width / 2, 606);
    }
  }

  function drawFullTime(state) {
    const home = state.teams[0].score;
    const away = state.teams[1].score;
    const result = home > away ? 'GARUDA WIN!' : home < away ? 'SAMUDRA WIN!' : 'DRAW!';
    ctx.fillStyle = 'rgba(8, 14, 9, 0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, FIELD.width / 2 - 330, 150, 660, 380, 18);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    roundRect(ctx, FIELD.width / 2 - 330, 150, 660, 380, 18);
    ctx.stroke();
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 58px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FULL TIME', FIELD.width / 2, 232);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 76px system-ui, sans-serif';
    ctx.fillText(`${home}  –  ${away}`, FIELD.width / 2, 330);
    ctx.fillStyle = home >= away ? TEAMS[0].main : TEAMS[1].main;
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(result, FIELD.width / 2, 392);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '20px system-ui, sans-serif';
    const stats = state.stats;
    ctx.fillText(`Shots   GAR ${stats.shots[0]}  –  ${stats.shots[1]} SAM      Passes   GAR ${stats.passes[0]}  –  ${stats.passes[1]} SAM`, FIELD.width / 2, 440);
    ctx.fillText(`Saves   GAR ${stats.saves[0]}  –  ${stats.saves[1]} SAM      Tackles   GAR ${stats.tackles[0]}  –  ${stats.tackles[1]} SAM`, FIELD.width / 2, 472);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('Press SPACE for a rematch', FIELD.width / 2, 512);
  }

  function draw(state, screen, best, time) {
    resize();
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    ctx.clearRect(-offsetX / scale, -offsetY / scale, canvas.width / scale, canvas.height / scale);
    if (state.shake > 0.3) {
      ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    }
    drawPitch();
    drawGoals();
    // The crowd sits in the stands the pitch paints, so it is drawn after them.
    drawCrowd(time, state.crowd);
    drawPlayers(state, time);
    drawBall(state);
    if (screen !== SCREEN_TITLE) drawScoreboard(state);
    if (screen === SCREEN_PLAY) drawHints();
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    if (screen === SCREEN_GOAL) {
      for (const piece of confetti) {
        ctx.save();
        ctx.translate(piece.x, piece.y);
        ctx.rotate(piece.rot);
        ctx.fillStyle = piece.colour;
        ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
        ctx.restore();
      }
      const scorer = state.goalTeam === 0 ? 'GARUDA MERAH' : 'SAMUDRA BIRU';
      drawBanner('GOOOL!', `${scorer} score — ${state.teams[0].score} : ${state.teams[1].score}`);
    }
    if (screen === SCREEN_PAUSED) drawBanner('PAUSED', 'Press P to resume');
    if (screen === SCREEN_OVER) drawFullTime(state);
  }

  /** Convert a pointer's client pixels to logical field coordinates. */
  function toLogical(clientX, clientY) {
    const ratio = window.devicePixelRatio || 1;
    return {
      x: (clientX - offsetX / ratio) / (scale / ratio),
      y: (clientY - offsetY / ratio) / (scale / ratio),
    };
  }

  window.addEventListener('resize', resize);
  resize();

  return { draw, celebrate, updateConfetti, resize, toLogical };
}
