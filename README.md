# Crab Clash

Turn-based artillery: two crews of crabs lob silly weapons across an island that breaks apart. Play the computer, or two players on one device. Plain canvas and JavaScript, no engine and no build step.

## Run it

- Quickest: open `index.html` in a browser.
- As a site: `python -m http.server 8791` in this folder, then http://localhost:8791/. On a phone on the same Wi-Fi, use the computer's address instead of `localhost` (allow Python through the Windows firewall if asked).
- Google sign-in only works on the Arcade site; the local address isn't on the allowed list.

## Controls

- **Touch or mouse:** drag anywhere to aim, then FIRE. ◀ ▶ walk, Jump, Weapon, Map (see the whole island).
- **Keyboard:** arrows aim, A/D walk, W jump, 1-6 weapon, Space fire, M map, Esc or P pause.

## Files

- `js/rules.js`: terrain, physics, weapons, turns, score, the computer player. No page code.
- `js/ui.js`: drawing, input, sound, menus. `js/icons.js`: every button and weapon icon, as SVG. `js/arcade.js`: the shared Arcade file, don't edit here.
- `icon.svg`: the app icon (also the Arcade card); `icon-180.png` and `icon-192.png` are renders of it.
- `tools/check.js`: rules and balance check, `node tools/check.js [matches]`.
- `tools/playtest.js`: headless play on phone (upright, sideways) and desktop. Needs `NODE_PATH`, see `CLAUDE.md`.
- `PLAN.md`: every design call, so they can be changed.

## Replay hooks

Score and best per difficulty, leaderboards (`easy`, `normal`, `hard`, `daily-<date>`), a daily battle, seeded maps, two-player versus.

## Status (2026-12-31)

First version is live at https://craigsubnarine.github.io/html-artillery/ with a card on the Arcade, for testing. Tested headless; feedback from play still to come.

**Next step:** play it and answer the three questions at the end of `PLAN.md`. After that: tune it, then online rooms.

## Lessons

- Keep a shot's movement free of side effects (`moveShot`) and the computer player can dry-run hundreds of shots with the real physics, so its aim never disagrees with the game.
- Computer-against-computer matches in Node check balance: each difficulty should beat the one below.
- A test hook on `window` replaces a page function of the same name (`crab`).
