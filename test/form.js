// Run with Playwright + Chromium. Exercise the actual player and its view controls.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';

(async () => {
  const browser = await launch({gpu: true});
  const software = await launch();
  try {
    const p = await browser.newPage({
      viewport: {width: 375, height: 812},
      deviceScaleFactor: 3,
      reducedMotion: 'reduce',
    });
    const errors = [];
    // The body map and a medal, on the page's own renderer: drawn, and a tap on the chest picks the chest.
    const drawBodyMapAndMedal = (page) =>
      page.evaluate(async () => {
        const stage = document.createElement('div');
        stage.style.cssText = 'position:fixed;inset:0;z-index:99';
        stage.innerHTML = '<canvas style="width:150px;height:240px"></canvas><b style="display:block;width:72px"></b>';
        document.body.append(stage);
        const [canvas, medal] = stage.children;
        const until = async (done) => {
          while (!done()) await new Promise((resolve) => setTimeout(resolve, 20));
        };
        const picks = [];
        const map = T.mountBodyMap(canvas, {
          heat: {chest: 1, quads: 0.5},
          mode: 'explore',
          picked: null,
          onPick: (muscle) => picks.push(muscle),
        });
        const look = {shape: 'hexagon', metal: 'steel', mark: '12', earned: true};
        const removeMedal = T.mountMedal(medal, {look, mode: 'still'});
        await until(() => 'ready' in canvas.dataset);
        // rises from the ground, but never fills it
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let solid = 0,
          orange = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] > 200) solid++;
          if (pixels[i] > 150 && pixels[i] > pixels[i + 2] * 1.8) orange++;
        }
        const tap = (type, x, y) =>
          canvas.dispatchEvent(
            new PointerEvent(type, {clientX: x, clientY: y, isPrimary: true, button: 0, pointerId: 1, bubbles: true}),
          );
        canvas.setPointerCapture = () => {};
        for (const [x, y] of [
          [68, 58],
          [3, 200],
        ]) {
          tap('pointerdown', x, y);
          tap('pointerup', x, y);
        }
        const accelerated = !!T.artSurface();
        if (accelerated) await until(() => medal.dataset.drawn === 'canvas');
        const drawn = medal.firstChild.nodeName.toLowerCase(),
          mark = medal.textContent;
        map.destroy();
        removeMedal();
        stage.remove();
        return {solid: solid / (pixels.length / 4), orange, picks, accelerated, drawn, mark};
      });
    p.on('pageerror', (e) => errors.push(e.message));
    await open(p);
    await p.evaluate(() => T.demoSheet('dbcurl'));
    const size = () => p.locator('.studio canvas').evaluate((c) => [c.width, c.clientWidth, !!T.studioGPU()]);
    const [widthBefore, cssWidth, accelerated] = await size();
    if (accelerated) assert(Math.abs(widthBefore - cssWidth * 3) <= 2);
    await p.setViewportSize({width: 490, height: 812});
    await p.waitForFunction((w) => document.querySelector('.studio canvas').width > w, widthBefore);
    await p.setViewportSize({width: 375, height: 812});
    // every preset renders, through the 2D renderer: the poses and equipment are the same, and CI emulates WebGL slowly
    const plain = await software.newPage({viewport: {width: 375, height: 812}, reducedMotion: 'reduce'});
    plain.on('pageerror', (e) => errors.push(e.message));
    await open(plain);
    const count = await plain.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const keys = Object.keys(T.EX);
      for (const key of keys) {
        await T.demoSheet(key);
        const canvas = document.querySelector('.studio canvas');
        const ctx = canvas.getContext('2d');
        for (const selector of ['.dmMain', '.dmView']) {
          document.querySelector(selector).click();
          await frame();
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let opaque = 0;
          for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 200) opaque++;
          if (opaque < canvas.width * canvas.height * 0.025) throw Error('Empty demo ' + key + ' ' + selector);
        }
      }
      return keys.length;
    });
    // Thumbnails keep the last frame of the 12 most recent exercises; an evicted canvas off the page frees its bitmap.
    const thumbs = await plain.evaluate(() => {
      const thumb = (key) => {
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'width:60px;height:60px';
        document.body.append(canvas);
        T.repPreview(canvas, key);
        return canvas;
      };
      const keys = Object.keys(T.EX),
        gone = thumb(keys[0]);
      gone.remove();
      const kept = keys.slice(1, 1 + T.LAST_THUMBS_KEPT).map(thumb);
      return {size: T.lastThumb.size, gone: gone.width, kept: kept.every((canvas) => canvas.width > 0)};
    });
    assert.deepEqual(thumbs, {size: 12, gone: 0, kept: true});
    // A moving thumbnail draws each frame of its rep once, then shows the kept ones; only a few exercises keep theirs.
    // (at real speed: sped up, thumbnails come to rest in a second and a half)
    const thumbnails = await software.newPage({viewport: {width: 375, height: 812}});
    thumbnails.on('pageerror', (e) => errors.push(e.message));
    await open(thumbnails, {animationSpeed: 1});
    const reps = await thumbnails.evaluate(async () => {
      const shown = [];
      for (const key of Object.keys(T.EX).slice(20, 21 + T.REPS_KEPT)) {
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:fixed;top:0;left:0;width:60px;height:60px';
        document.body.append(canvas);
        const thumb = T.repPreview(canvas, key);
        const period = (T.cadence(key).period + 0.5) * 1000,
          wait = (ms) => new Promise((done) => setTimeout(done, ms));
        for (const giveUpAt = Date.now() + 5000; ![...T.repFrames.keys()].at(-1)?.startsWith(key + ' '); await wait(20))
          if (Date.now() > giveUpAt) throw Error('no kept frames of ' + key);
        const frames = [...T.repFrames.values()].at(-1);
        if (!shown.length) {
          await wait(period * 3);
          const drawn = [...frames.values()],
            before = canvas.toDataURL();
          await wait(period / 4);
          const moved = canvas.toDataURL() !== before;
          shown.push({drawn: drawn.length, moved, same: drawn.every((frame, i) => [...frames.values()][i] === frame)});
        }
        thumb.destroy();
        canvas.remove();
      }
      return {...shown[0], size: T.repFrames.size, cap: T.REPS_KEPT};
    });
    assert(reps.drawn > 8 && reps.drawn <= 50 && reps.moved && reps.same, JSON.stringify(reps));
    assert.equal(reps.size, reps.cap);
    await thumbnails.close();
    const software2d = await drawBodyMapAndMedal(plain);
    assert.equal(software2d.accelerated, false);
    // without WebGL the medal is an SVG of the same shape and mark
    assert.deepEqual([software2d.drawn, software2d.mark.slice(-2)], ['svg', '12']);
    const webgl = await drawBodyMapAndMedal(p);
    if (webgl.accelerated) assert.equal(webgl.drawn, 'canvas');
    for (const {solid, orange, picks} of [software2d, webgl]) {
      assert(solid > 0.08 && solid < 0.6 && orange > 50, `Body map drawn: ${solid} solid, ${orange} orange`);
      assert.deepEqual(picks, ['chest']);
    }
    await plain.close();
    console.log('Rendered both preset views for ' + count + ' exercises');
    await p.evaluate(() => T.demoSheet('incline'));
    const play = p.getByRole('button', {name: 'Play demonstration'});
    await play.waitFor();
    const snapshot = () => p.locator('.studio canvas').evaluate((c) => c.toDataURL());
    await p.waitForTimeout(150);
    const still = await snapshot();
    await p.waitForTimeout(200);
    assert.equal((await snapshot()) === still, true);
    await play.click();
    const first = await p.locator('.studio canvas').evaluate((c) => c.toDataURL());
    await p.waitForFunction((image) => document.querySelector('.studio canvas').toDataURL() !== image, first);
    await p.getByRole('button', {name: 'Pause demonstration'}).click();
    const paused = await snapshot();
    await p.waitForTimeout(200);
    assert.equal((await snapshot()) === paused, true);
    await p.locator('.dmView').click();
    await p.waitForSelector('.dmPath:text("Elbow path")');
    const canvas = p.locator('.studio canvas');
    const {x, y, width, height} = await canvas.boundingBox();
    await p.mouse.move(x + width * 0.3, y + height * 0.5);
    await p.mouse.down();
    await p.mouse.move(x + width * 0.8, y + height * 0.6, {steps: 5});
    await p.mouse.up();
    await p.waitForFunction(() => !document.querySelector('.dmAngles [aria-pressed=true]'));
    assert.equal(await p.locator('.dmOrbit span').textContent(), 'Drag to rotate');
    await canvas.press('Home');
    await p.waitForSelector('.dmMain[aria-pressed=true]');
    // A double tap also returns to the main camera; the orbit hint has stepped back after the drag.
    await p.keyboard.press('ArrowLeft');
    await p.waitForSelector('.dmMain[aria-pressed=false]');
    // A finger's tap jitters a pixel or two: still a tap, even after the camera left its presets.
    for (const jitter of [1, 2]) {
      await p.mouse.move(x + width / 2, y + height / 2);
      await p.mouse.down();
      await p.mouse.move(x + width / 2 + jitter, y + height / 2 + 1);
      await p.mouse.up();
    }
    await p.waitForSelector('.dmMain[aria-pressed=true]');
    assert.equal(await p.locator('.dmOrbit > span').evaluate((s) => getComputedStyle(s).opacity), '0.4');
    await p.locator('.dmGuides').click();
    assert.equal(await p.locator('.dmPath').isVisible(), false);
    await p.locator('.dmGuides').click();
    await p.waitForSelector('.dmPath:text("Hand path")');
    await p.locator('#shClose').click();
    await p.waitForSelector('.studio', {state: 'hidden'});
    // Embedded browsers can disallow WebGL. Keep the loop and controls usable.
    await p.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.startsWith('webgl') ? null : get.call(this, type, ...args);
      };
    });
    await open(p);
    await p.evaluate(() => T.demoSheet('dbcurl'));
    assert.equal((await size())[2], false);
    await p.locator('.dmGuides').click();
    await p.waitForSelector('.studio.clean');
    assert(await canvas.evaluate((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean)));
    assert.deepEqual(errors, []);
    console.log('Passed rotation, preset reset and guide toggling');
  } finally {
    await Promise.all([browser.close(), software.close()]);
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
