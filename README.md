# Blacktop Legends

A 1v1 basketball game in the browser, on Cloudflare Pages. Create a MyPLAYER, start on the streets, get signed, and take on a parody league of 30 teams.

All teams and players are made up. No real logos, names or likenesses are used.

## Modes (`/play.html`)

- **Play Now**: use your MyPLAYER or any of the 90 league stars against the CPU, Rookie to Hall of Fame.
- **MyCAREER**: beat five street legends, choose from three offers, play a 12-game season and the playoffs. Games pay coins (never real money) that raise ratings up to your potential, and badges level up as you use them.
- **Play Online**: 1v1 with a 4-character room code or invite link.

## MyPLAYER creator (`/`)

Position, Body, Look, Potential, Badges, Moves, Name, then a scouting report. Height, weight and wingspan cap each rating, ratings share a 1,650-point budget, and **Badge goals** raises the ratings a badge needs. Saved players, share links and compare are under **My players**.

## Controls

| Action | Keyboard | Controller |
| --- | --- | --- |
| Move / sprint | WASD / Shift | Left stick / RT |
| Shoot, layup, dunk | Hold E, release in the green | Hold X, or right stick down |
| Crossover / behind the back | Z / X | Right stick away from the ball / up |
| Spin / step back | C / V | B / A |
| Hesitation | B | Right stick toward the ball |
| Guard | Hold G | LT |
| Block or rebound / steal | E or Space / F | Y / X |

Touch controls can be set to Auto, On or Off in Settings.

## Code

- `public/js/engine/`: `sim.js` (rules and physics), `ai.js`, `view.js` (rendering), `human.js` (characters), `motion.js` (motion matching), `arena.js`, `match.js`, `league.js`, `career.js`, `stage.js` (creator preview), `intro.js` (trailer).
- `public/js/creator.js`, `play.js`: the two pages. `build.js`, `data.js`: MyPLAYER rules.
- `functions/api/`: room codes for online play.
- Credits: [`public/assets/CREDITS.md`](public/assets/CREDITS.md).

## Run locally

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:8788. A plain static server on `public/` works too, except for online rooms.

## How online works

The host's browser runs the game (`engine/net.js`, `engine/room.js`). `functions/api/` with the D1 database `blacktop-rooms` only matches a room code to a host, then the two browsers connect directly with WebRTC. Because of that, the two players' devices learn each other's IP address, and networks that block direct connections can't play online.

## Deploy

Cloudflare Pages publishes `main` on every push, using `wrangler.toml`. The tables are in `schema.sql`.

## Tests

```bash
npm test
```
