// The screenshot scenes behind ?shot=kickoff|attack|goal|fulltime. Each one plays
// the real match forward from a fresh world, steered by the autopilot (the same
// decisions a decent player makes: chase the ball, pass when pressed, shoot in
// range), so every frame is what a real game looks like and the same seed always
// gives the same frame. No scene is posed by hand: goals are scored by the sim.

import { PITCH, STEP } from './config.js';
import { EVENT_GOAL } from './world.js';
import { autopilot } from './ai.js';
import { SCREEN_GOAL, SCREEN_OVER, SCREEN_PLAY } from './render.js';

/**
 * One autopilot-driven step: the controlled player follows the autopilot, and a
 * shot is charged briefly, then released, the way holding SPACE works.
 */
function autopilotStep(world, charge, attack) {
  const state = world.state;
  const controlled = state.controlled;
  const decision = autopilot(controlled, state, attack);
  let control = {
    move: decision.move,
    sprint: decision.sprint,
    pass: decision.pass,
    shootPress: false,
    shootRelease: false,
    shootHeld: false,
    tackle: decision.tackle,
    aim: null,
  };
  if (decision.shoot && state.ball.owner === controlled) {
    if (charge.time < 0.25) {
      charge.time += STEP;
      control.shootHeld = true;
      if (charge.time === STEP) control.shootPress = true;
    } else {
      control.shootRelease = true;
      charge.time = 0;
    }
  } else {
    charge.time = 0;
  }
  return world.step(STEP, control);
}

function runMatch(world, seconds, attack) {
  const charge = { time: 0 };
  const steps = Math.floor(seconds / STEP);
  let events = 0;
  for (let i = 0; i < steps; i += 1) {
    events = autopilotStep(world, charge, attack);
    if (world.state.phase === 'fulltime') break;
  }
  return events;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best result to show. kickoff: an early passage of play. attack: the reds
 * pouring forward with a shot flying. goal: a real goal and its celebration.
 * fulltime: the final whistle and the result.
 */
export function stageShot(name, world) {
  world.startMatch();
  if (name === 'kickoff') {
    runMatch(world, 9, false);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'attack') {
    // Play until the reds carry the ball into the final third, then a little
    // further so the shot is in the air; fall back to a plain passage of play.
    const charge = { time: 0 };
    let staged = false;
    for (let i = 0; i < 90 / STEP; i += 1) {
      autopilotStep(world, charge, true);
      const ball = world.state.ball;
      if (ball.owner !== null && ball.owner.team === 0 && ball.x > PITCH.x + PITCH.width * 0.8) {
        staged = true;
        break;
      }
      if (world.state.phase === 'fulltime') break;
    }
    if (staged) runMatch(world, 0.6, true);
    // A goal may have gone in during those last steps: show its banner.
    return { screen: world.state.phase === 'goal' ? SCREEN_GOAL : SCREEN_PLAY, best: 0 };
  }
  if (name === 'goal') {
    // Play whole matches until the reds score; a match always produces goals.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const charge = { time: 0 };
      for (let i = 0; i < 150 / STEP; i += 1) {
        const events = autopilotStep(world, charge, true);
        if (events & EVENT_GOAL) {
          if (world.state.goalTeam === 0) {
            runMatch(world, 0.9, true);
            return { screen: SCREEN_GOAL, best: 0 };
          }
          // Blue scored: let the celebration pass, then keep playing.
          runMatch(world, 3.2, true);
        }
        if (world.state.phase === 'fulltime') break;
      }
      world.startMatch();
    }
    // Last resort: a plain passage of play (still a real game, no goal yet).
    runMatch(world, 20, true);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // fulltime: a whole match, autopilot on both sides, however many steps the
  // goal celebrations take.
  {
    const charge = { time: 0 };
    for (let i = 0; i < 260 / STEP; i += 1) {
      autopilotStep(world, charge, true);
      if (world.state.phase === 'fulltime') break;
    }
  }
  return { screen: SCREEN_OVER, best: 0 };
}
