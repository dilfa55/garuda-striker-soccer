// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, play, paused,
// goal celebration and full time.
//
// ?seed=N fixes the match's random stream. ?shot=kickoff|attack|goal|fulltime
// (with &seed=N) stages that scene instead of running the loop, paints it and
// sets window.__shotReady for a screenshot.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_OVER_BAR, EVENT_PASS, EVENT_SAVE,
  EVENT_SHOT, EVENT_TACKLE, EVENT_WHISTLE, createWorld,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT_PRESS, ACTION_SHOOT_RELEASE,
  ACTION_TACKLE, createInput,
} from './input.js';
import { createRenderer, SCREEN_GOAL, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { createSound } from './sound.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  if (scene.screen === SCREEN_GOAL) {
    renderer.celebrate();
    renderer.updateConfetti(0.9);
  }
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, 1.2);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let time = 0;
  /** One-shot presses collected this frame, consumed by the next world step. */
  let pendingActions = 0;
  /** A click during play becomes a shot toward the cursor on the next step. */
  let clickShoot = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    sound.unlock();
    sound.click();
    world.startMatch();
    screen = SCREEN_PLAY;
    announce('Kick-off. Garuda Merah versus Samudra Biru. Two minutes.');
  }

  function endMatch() {
    screen = SCREEN_OVER;
    const home = world.state.teams[0].score;
    const away = world.state.teams[1].score;
    const margin = home - away;
    if (margin > best) {
      best = margin;
      saveBest(best);
    }
    announce(`Full time. Garuda Merah ${home}, Samudra Biru ${away}.`);
  }

  /** Translate the raw input into one step's control for the controlled player. */
  function readControl(actions) {
    const pointer = input.pointer();
    const aim = pointer !== null ? renderer.toLogical(pointer.x, pointer.y) : null;
    return {
      move: input.move(),
      sprint: input.sprinting(),
      pass: Boolean(actions & ACTION_PASS),
      shootPress: Boolean(actions & ACTION_SHOOT_PRESS),
      shootRelease: Boolean(actions & ACTION_SHOOT_RELEASE),
      shootHeld: input.shooting(),
      tackle: Boolean(actions & ACTION_TACKLE),
      aim,
    };
  }

  function handleEvents(events) {
    if (events & EVENT_GOAL) {
      sound.cheer();
      renderer.celebrate();
      screen = SCREEN_GOAL;
      const scorer = world.state.goalTeam === 0 ? 'Garuda Merah' : 'Samudra Biru';
      announce(`Goal for ${scorer}. ${world.state.teams[0].score} to ${world.state.teams[1].score}.`);
    }
    if (events & EVENT_FULLTIME) endMatch();
    if (events & EVENT_WHISTLE && !(events & EVENT_GOAL) && !(events & EVENT_FULLTIME)) sound.whistle(false);
    if (events & EVENT_SHOT) sound.shot();
    if (events & EVENT_PASS) sound.pass();
    if (events & EVENT_TACKLE) sound.tackle();
    if (events & EVENT_SAVE) sound.save();
    if (events & EVENT_KICK) sound.kick();
    if (events & EVENT_OVER_BAR) announce('Over the bar. Goal kick.');
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    time += dt;
    pendingActions |= input.takeActions();

    if (pendingActions & ACTION_CONFIRM) {
      pendingActions &= ~ACTION_CONFIRM;
      sound.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startMatch();
      else if (screen === SCREEN_PLAY) clickShoot = true;
    }
    if (pendingActions & ACTION_SHOOT_PRESS) {
      pendingActions &= ~ACTION_SHOOT_PRESS;
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
        sound.unlock();
        startMatch();
      }
    }
    if (pendingActions & ACTION_PAUSE) {
      pendingActions &= ~ACTION_PAUSE;
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }

    if (screen === SCREEN_PLAY || screen === SCREEN_GOAL) {
      accumulator += dt;
      while (accumulator >= STEP && (screen === SCREEN_PLAY || screen === SCREEN_GOAL)) {
        if (clickShoot) {
          // A click shoots at the cursor with a medium charge.
          world.state.charging = true;
          world.state.charge = 0.6;
        }
        const control = readControl(pendingActions);
        if (clickShoot) {
          control.shootRelease = true;
          clickShoot = false;
        }
        pendingActions = 0;
        const events = world.step(STEP, control);
        handleEvents(events);
        if (world.state.phase === 'goal' && screen === SCREEN_PLAY) screen = SCREEN_GOAL;
        if (world.state.phase === 'play' && screen === SCREEN_GOAL) screen = SCREEN_PLAY;
        if (world.state.phase === 'fulltime' && screen !== SCREEN_OVER) endMatch();
        accumulator -= STEP;
      }
      renderer.updateConfetti(dt);
    } else if (screen === SCREEN_TITLE) {
      accumulator += dt;
      while (accumulator >= STEP) {
        world.step(STEP, null);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, time);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Garuda Striker. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
