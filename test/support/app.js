// Opens the app once its modules expose window.T (see src/main.ts).
// Tests run against one build of the app (`vite build --mode test`: the production bundle plus window.T), served statically.
// A run builds it once for every test file (test/support/setup.js passes FORMA_TEST_URL); a file run on its own builds its own.
// Served on 127.0.0.1, not localhost, so the app stays on the device unless a test supplies window.firebaseStandIn.
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {build, preview} from 'vite';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** Builds the test bundle into a temporary folder and serves it; `close()` stops the server and removes the folder. */
export async function serveTestBuild() {
  const outDir = mkdtempSync(join(tmpdir(), 'forma-test-'));
  await build({root, mode: 'test', logLevel: 'error', build: {outDir, emptyOutDir: true}});
  const server = await preview({root, logLevel: 'error', build: {outDir}, preview: {host: '127.0.0.1', port: 0}});
  return {
    url: server.resolvedUrls.local[0],
    server,
    outDir,
    close: async () => {
      await server.close();
      rmSync(outDir, {recursive: true, force: true});
    },
  };
}

let ownServer;
const appUrl = async () => {
  if (process.env.FORMA_TEST_URL) return process.env.FORMA_TEST_URL;
  ownServer ??= serveTestBuild().then((served) => {
    // never keep a finished test process alive, and leave no build behind
    served.server.httpServer.unref();
    process.once('exit', () => rmSync(served.outDir, {recursive: true, force: true}));
    return served;
  });
  return (await ownServer).url;
};

// Claude's cloud machines come with a Chromium that is not the build Playwright asks for, and can't download that one
const CLOUD_CHROMIUM = '/opt/pw-browsers/chromium_headless_shell';

// CI has no GPU, so Chromium emulates one (SwiftShader) in a single process that every page's canvases queue for.
// Without it, canvases draw on each page's own CPU thread and the 3D demos take their 2D fallback: several times faster.
// Only test/form.js asks for the GPU, to check the WebGL renderer.
export const launch = ({gpu = false} = {}) =>
  chromium.launch({
    args: gpu ? [] : ['--disable-gpu', '--disable-webgl'],
    executablePath: existsSync(CLOUD_CHROMIUM) ? CLOUD_CHROMIUM : undefined,
  });

// Every CSS, WAAPI and View Transition animation plays this many times faster, so a tap does not wait ~0.4-0.9 s for a
// sliding sheet to settle (Playwright taps only still elements). Timers are untouched. motion.js measures at real speed (setAnimationSpeed).
const ANIMATION_SPEED = 10;

// the rate holds only while its devtools session stays attached (detaching puts it back to 1×): one per page, kept
const sessions = new WeakMap();
/** Sets how many times faster than real time the page's animations play, from now on and after reloads. */
export async function setAnimationSpeed(p, playbackRate) {
  if (!sessions.has(p)) sessions.set(p, p.context().newCDPSession(p));
  await (await sessions.get(p)).send('Animation.setPlaybackRate', {playbackRate});
}

/** Waits until what a tap started has played: no screen change, no animation running but loops and countdowns. */
export async function settled(p) {
  // a screen changes a frame after its tap
  await p.waitForTimeout(60);
  await p.waitForFunction(
    () =>
      !('nav' in document.documentElement.dataset) &&
      !document.getAnimations().some((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime <= 3000),
  );
}

/** Opens the app and waits `settleMs` once its modules are up. */
export default async (p, {settleMs = 300, animationSpeed = ANIMATION_SPEED} = {}) => {
  if (animationSpeed !== 1) await setAnimationSpeed(p, animationSpeed);
  await p.goto(await appUrl());
  await p.waitForFunction(() => window.T);
  await p.waitForTimeout(settleMs);
};
