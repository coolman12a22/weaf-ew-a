# CIRCUT

A turn-based 2D grid strategy game for 2 or 3 players. Build wires, appliances and power
sources on a 9×9 grid, manage energy, and score the most points in 15 rounds.

## Files
- `server.js`: the online server. Serves the game page, runs rooms and matchmaking,
  and checks every online move with the game engine before accepting it.
- `public/index.html`: the whole game (rules, board, menus, sound, computer opponents).
- `package.json`: dependencies (`ws`, `jsdom`) and the start command.
- `snapshots/`: screenshots of the menu, mid-game board, round summary, tooltip and game over.
- `thumbnail.png`: 1280×720 thumbnail.
- `tests/`: test scripts (rule checks, computer-game simulation, network and browser tests).

## Run locally
1. Install Node.js 18 or newer.
2. In this folder, run `npm install`, then `npm start`.
3. Open http://localhost:3000. Choose **Play vs computer** for a solo game, or **Play online**.

## Deploy on Render
1. Push this folder to a GitHub repository.
2. In Render, choose New → Web Service and connect the repository.
3. Settings: Runtime Node, Build command `npm install`, Start command `npm start`.
4. Open the Render URL and test with two browsers.

## How the rules work (summary)
- Wires are free. Each wire links up to 2 tiles; an adaptor links up to 8.
- Up to 4 wires (or adaptors) per turn, each within 2 tiles of your own appliance or hub.
- A wire cannot touch an enemy wire.
- An appliance can have up to 4 wires touching it. Two or more shut it off.
- Each live wire touching an appliance gives 1 territory point per round.
- Batteries store leftover energy and can pay for builds, cards and abilities.
- Keyboard: Enter ends the turn, U undoes, Esc cancels the current selection.

## Online play
- Quick match (2 or 3 players), or a private room code.
- The server runs the game engine for each room and refuses illegal moves.
- Each action goes into the room's log. Clients rebuild the board from the log, so
  refreshing the page reconnects you to the same seat (within 90 seconds), and undo
  removes your last action in the room.

## Computer opponents
- Easy plays at random.
- Medium builds with a scoring function and avoids choking its own network.
- Hard also avoids shorting appliances, uses source abilities, and shuts down the
  strongest enemy appliance.

## Tests
From `tests/`, with Node dependencies installed in the project folder:
- `node botsim.js ../public/index.html 20`: plays full all-computer games and reports
  errors and wins by seat.
- `node sim.js ../public/index.html 30`: random-bot games for regression checks.
- `node net-test.js`: network checks against a running server on port 3999.
- `python3 e2e.py`, `python3 browser_test.py`: browser tests (need Playwright with Chromium).

## Known limits
- Balance is not yet confirmed by human playtests. Bot games show that Player 1 wins most
  2-player games, and the hard computer is not much stronger than medium.
- Each refresh costs the page's local game state; reconnecting uses the server's log.
- Free Render instances sleep when idle, so the first connection can be slow.
