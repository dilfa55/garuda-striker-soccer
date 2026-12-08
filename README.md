# garuda-striker-soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/dilfa55/garuda-striker-soccer/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/dilfa55/garuda-striker-soccer/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Garuda Striker is a 5-a-side arcade soccer game that runs offline in a desktop browser: Garuda Merah (red, you) against Samudra Biru (blue, the AI) in a two-minute match on a striped pitch with a live crowd. Pass, sprint, tackle and shoot — hold shoot to charge power and watch the ball rise off the grass. Goals bring a roaring crowd, confetti and a shaking screen; the clock runs to full time and the result screen keeps shots, passes, saves and tackles.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. No build step, no network: the game is plain static files under `game/`.

## Controls

- **WASD / arrows** — move (auto-switches to the player nearest the ball)
- **X** — pass to the most open teammate
- **SPACE** — shoot; hold to charge power, release to strike
- **SHIFT** — sprint (drains stamina, tired players run slower)
- **C** — sliding tackle
- **Click** — shoot toward the cursor
- **P** — pause

## Screenshots

The four screenshots under `screenshots/` are real renders of the game's own code, staged by `game/src/shots.js` (`?shot=kickoff|attack|goal|fulltime` with a fixed seed): kick-off, an attack with a shot flying, a goal celebration, and full time.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ff3mcang&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
