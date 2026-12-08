// Ball physics and the pitch's geometry: rolling with drag, bouncing off the
// boards (arena rules, so the ball never leaves play), goals through the mouths,
// and the fake height that makes a shot rise off the grass. No drawing here.

import { BALL, GOAL, PITCH } from './config.js';

export const GOAL_NONE = 0;
export const GOAL_LEFT_TEAM = 1; // ball crossed the left goal line inside the mouth
export const GOAL_RIGHT_TEAM = 2; // ball crossed the right goal line inside the mouth
export const GOAL_OVER_BAR = 3; // crossed the line too high: no goal, goal kick

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** True when (x, y) is inside the goal mouth (between the posts). */
export function inMouth(y) {
  return y > GOAL.mouthTop && y < GOAL.mouthBottom;
}

/** The goal line a team attacks: team 0 shoots right, team 1 shoots left. */
export function attackedLine(teamIndex) {
  return teamIndex === 0 ? PITCH.x + PITCH.width : PITCH.x;
}

/** The centre of the goal a team attacks. */
export function attackedGoalCentre(teamIndex) {
  const x = attackedLine(teamIndex);
  return { x, y: (GOAL.mouthTop + GOAL.mouthBottom) / 2 };
}

/**
 * Roll the free ball one step. Returns GOAL_* when the ball crossed a goal line:
 * a goal when it went through the mouth below the bar, GOAL_OVER_BAR when it flew
 * over, GOAL_NONE otherwise. Side boards bounce; the goal line is open at the mouth.
 */
export function moveBall(ball, dt) {
  if (ball.owner !== null) return GOAL_NONE;
  const drag = Math.exp(-BALL.drag * dt);
  ball.vx *= drag;
  ball.vy *= drag;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  // Fake height: rises, then gravity pulls it back to the grass.
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= 520 * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }
  const left = PITCH.x + BALL.radius;
  const right = PITCH.x + PITCH.width - BALL.radius;
  const top = PITCH.y + BALL.radius;
  const bottom = PITCH.y + PITCH.height - BALL.radius;
  // Top and bottom boards always bounce.
  if (ball.y < top) {
    ball.y = top;
    ball.vy = Math.abs(ball.vy) * 0.55;
  } else if (ball.y > bottom) {
    ball.y = bottom;
    ball.vy = -Math.abs(ball.vy) * 0.55;
  }
  // Goal lines: through the mouth the ball may cross (goal or over the bar);
  // outside the mouth the boards bounce.
  if (ball.x < left) {
    if (inMouth(ball.y)) {
      if (ball.z < 40) return GOAL_LEFT_TEAM;
      return GOAL_OVER_BAR;
    }
    ball.x = left;
    ball.vx = Math.abs(ball.vx) * 0.55;
  } else if (ball.x > right) {
    if (inMouth(ball.y)) {
      if (ball.z < 40) return GOAL_RIGHT_TEAM;
      return GOAL_OVER_BAR;
    }
    ball.x = right;
    ball.vx = -Math.abs(ball.vx) * 0.55;
  }
  return GOAL_NONE;
}

/** Keep a player inside the pitch (goalkeepers may step into their goal mouth). */
export function clampPlayer(player, teamIndex) {
  const margin = 4;
  player.x = clamp(player.x, PITCH.x - GOAL.depth + margin, PITCH.x + PITCH.width + GOAL.depth - margin);
  player.y = clamp(player.y, PITCH.y + margin, PITCH.y + PITCH.height - margin);
  // Outfield players never enter the goal boxes' depth; keep it simple: nobody
  // crosses the goal line except inside the mouth.
  if (player.role !== 'GK') {
    player.x = clamp(player.x, PITCH.x + margin, PITCH.x + PITCH.width - margin);
  }
}

/** Distance between two points. */
export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Angle from (ax, ay) toward (bx, by). */
export function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}
