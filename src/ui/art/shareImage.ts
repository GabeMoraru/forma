/* A block's share picture, 1080 x 1920: the figure lit by the block, its numbers, and its focus. Weights only when asked. */
import {shortDate} from '../../lib/dates.ts';
import {loadAndReps, plural} from '../../lib/format.ts';
import {muscleHeat} from '../../model/muscles.ts';
import type {BlockRecap} from '../../model/recap.ts';
import {drawBodyMapStill} from '../demo/bodyMap.ts';
import {muscleNames, shortName} from '../names.ts';

const WIDTH = 1080,
  HEIGHT = 1920,
  MARGIN = 84;
const NIGHT = '#0d0d15',
  TEXT = '#f7f6fc',
  MUTED = '#b3b2c6',
  VIOLET = '#beaaff',
  MINT = '#85efd1';
const BRAND: [string, string][] = [
  ['#c3b3ff', 'M0 29 12 4Q13 2 15 2H22L9 29Z'],
  ['#a68bff', 'M13 29 25 4Q26 2 28 2H35L22 29Z'],
  ['#8061ed', 'M26 29 32 16H38L32 29Z'],
];

export async function drawShareImage(canvas: HTMLCanvasElement, recap: BlockRecap, showWeights: boolean) {
  const figure = document.createElement('canvas');
  figure.width = 900;
  figure.height = showWeights ? 780 : 980;
  await Promise.all([
    drawBodyMapStill(figure, muscleHeat(recap.muscles)),
    document.fonts.load('700 80px Unbounded'),
    document.fonts.load('600 40px Manrope'),
  ]);
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const text = (value: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };
  ctx.fillStyle = NIGHT;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const figureTop = 400,
    light = ctx.createRadialGradient(WIDTH / 2, figureTop + figure.height * 0.45, 60, WIDTH / 2, 900, 900);
  light.addColorStop(0, '#2b2547');
  light.addColorStop(1, '#0d0d1500');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.save();
  ctx.translate(MARGIN, 96);
  ctx.scale(1.7, 1.7);
  for (const [color, path] of BRAND) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  ctx.restore();
  text('Forma', MARGIN + 82, 143, '700 42px Unbounded', TEXT);

  text(recap.block.name + ' done', MARGIN, 296, '700 84px Unbounded', TEXT);
  text(`${shortDate(recap.from)} – ${shortDate(recap.to)}`, MARGIN, 356, '600 38px Manrope', MUTED);
  ctx.drawImage(figure, (WIDTH - figure.width) / 2, figureTop);

  const counted = recap.weeks.filter((w) => w.result !== 'rest'),
    onTarget = counted.filter((w) => w.result === 'hit').length;
  let y = figureTop + figure.height + 120;
  for (const [i, [value, label, color]] of (
    [
      [recap.workouts, recap.workouts === 1 ? 'workout' : 'workouts', TEXT],
      [recap.sets, 'sets', TEXT],
      [`${onTarget}/${counted.length}`, 'weeks on target', MINT],
    ] as const
  ).entries()) {
    const x = [MARGIN, WIDTH / 2, WIDTH - MARGIN][i],
      align = (['left', 'center', 'right'] as const)[i];
    text(String(value), x, y, '700 82px Unbounded', color, align);
    text(label, x, y + 58, '600 36px Manrope', MUTED, align);
  }
  y += 150;
  if (showWeights)
    for (const {exercise, percent, history} of recap.gains.slice(0, 3)) {
      ctx.fillStyle = '#ffffff1a';
      ctx.fillRect(MARGIN, y - 50, WIDTH - 2 * MARGIN, 2);
      text(shortName(exercise), MARGIN, y + 12, '700 38px Manrope', TEXT, 'left');
      const set = history[history.length - 1].sets[0];
      text(
        loadAndReps(set) + (percent ? `  +${percent}%` : ''),
        WIDTH - MARGIN,
        y + 12,
        '600 36px Unbounded',
        MINT,
        'right',
      );
      y += 88;
    }
  if (recap.block.f1?.length)
    text(muscleNames(recap.block.f1) + ' focus', MARGIN, HEIGHT - 90, '700 38px Manrope', VIOLET);
  else text(plural(recap.hours, 'hour') + ' lifted', MARGIN, HEIGHT - 90, '700 38px Manrope', VIOLET);
  text('liftforma.com', WIDTH - MARGIN, HEIGHT - 90, '600 34px Manrope', MUTED, 'right');
}

/** the phone can share pictures */
export const canSharePictures = () => {
  const probe = new File([], 'forma.png', {type: 'image/png'});
  return !!navigator.canShare?.({files: [probe]});
};
