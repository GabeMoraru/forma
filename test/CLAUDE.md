# Tests

- `test/*.js`, one suite per file, no shared state.
- Launch Chromium with `launch()` and open the app with `open()` from `test/support/app.js` (animations play 10× fast so taps don't wait on them; `setAnimationSpeed(p, 1)` where motion is measured; prefer `p.clock` over long real waits): a test build (`--mode test`, built once per run by `test/support/setup.js`) on 127.0.0.1, stays on device.
- No GPU (CI has none): demos take the 2D renderer; only `form.js` asks for WebGL.
- Dev and test builds expose every module's exports as `window.T` (`T.store`, `T.plan(4)`): export a name to reach it.
- `build.js` boots the production bundle.
- Legacy gyms: `test/support/gyms.js`.
- Pure model files (`catalog.ts`, `program.ts`, `keys.ts`, `legacy.ts`, `how.ts`) import straight into Node (`catalog.js` runs without a browser; fixtures can take `ORDER` and `keys.ts` helpers from them): keep them free of runes, the DOM and value imports from other files.
- Also `motion.js`, `session.js`, `web.js`, `taps.js` (crawls every screen and sheet: everything a tap changes on screen must be in, around or pushed along by something that animates; a message popping in while the list behind it jumps fails).

## Running

- `npm test` all: `test:quick` and `test:taps`, side by side on 8 cores or more (about 45 s), else one after the other (about 2 min 15 s on a 4-core cloud machine). `npm run test:quick` all but `taps.js`, `node test/x.js` one file.
- On a small machine never run `test:taps` beside other tests: it uses every core.
- Claude's cloud machines: `export PATH=/opt/node24/bin:$PATH` first (their default Node is too old for the tests); `launch()` takes their Chromium.
- CI splits `taps.js` over runners of its own (`TAPS_SHARD`: each crawls one `part` of its starting scenes, `TAPS_PAGES` pages at once) and the rest in the groups of `test/support/groups.js`: put a new test file in the lightest group (one in none fails CI).
- Wait on what the page shows (`settled()` in `test/support/app.js`: a tap's motion is over), not a fixed time; an app delay (a poll, a debounce) is fired with `p.clock.fastForward` (`friends.js`).
