import {animate, EASE, reducedMotion} from '../../lib/motion.ts';

type CardTouch = TouchEvent & {currentTarget: HTMLElement};
/** swipe between screens: the card follows the finger, rubber-bands at the ends */
export function swipeBetween(screens: {readonly open: number; readonly count: number; move: (to: number) => void}) {
  let swipe: {x: number; y: number; time: number; axis: 'x' | 'y' | null; dx: number} | null = null;
  function snapBack(card: HTMLElement) {
    const from = card.style.transform;
    card.style.transform = '';
    if (from) animate(card, [{transform: from}, {transform: 'none'}], {duration: 320, easing: EASE.spring});
  }
  return {
    start(ev: CardTouch) {
      const touch = ev.touches[0];
      swipe =
        ev.touches.length === 1 && !(ev.target as Element).closest('input,button')
          ? {x: touch.clientX, y: touch.clientY, time: ev.timeStamp, axis: null, dx: 0}
          : null;
    },
    move(ev: CardTouch) {
      if (!swipe) return;
      const touch = ev.touches[0],
        dx = touch.clientX - swipe.x,
        dy = touch.clientY - swipe.y;
      if (!swipe.axis && Math.hypot(dx, dy) > 8) swipe.axis = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'x' : 'y';
      if (swipe.axis !== 'x') return;
      swipe.dx = dx;
      if (reducedMotion.matches) return;
      const atEnd = (dx > 0 && screens.open === 0) || (dx < 0 && screens.open === screens.count - 1),
        shown = atEnd ? dx * 0.25 : dx;
      ev.currentTarget.style.transform = `translateX(${shown}px) rotateY(${shown * -0.03}deg)`;
    },
    end(ev: CardTouch) {
      const gesture = swipe;
      swipe = null;
      if (!gesture || gesture.axis !== 'x') return;
      const card = ev.currentTarget,
        dx = gesture.dx,
        velocity = Math.abs(dx) / Math.max(1, ev.timeStamp - gesture.time),
        target = screens.open - Math.sign(dx);
      if (target >= 0 && target < screens.count && (Math.abs(dx) > 70 || (velocity > 0.45 && Math.abs(dx) > 24))) {
        card.style.transform = '';
        screens.move(target);
      } else snapBack(card);
    },
    cancel(ev: CardTouch) {
      swipe = null;
      snapBack(ev.currentTarget);
    },
  };
}
