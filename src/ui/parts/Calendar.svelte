<script lang="ts">
  import {tick, untrack} from 'svelte';
  import {shownPlanChange} from '../../app/planChanges.svelte.ts';
  import {ui} from '../../app/ui.svelte.ts';
  import {today} from '../../lib/clock.svelte.ts';
  import {add, nice, pad, pd, shortDate, WEEKDAY_LETTERS} from '../../lib/dates.ts';
  import {animate, arrive, EASE, glideFromHere, reducedMotion} from '../../lib/motion.ts';
  import {workoutName} from '../../model/plan.svelte.ts';
  import {TEMPLATE_DAYS} from '../../model/program.ts';
  import {currentBreak, dayStatus, lastPlannedDate, type DayStatusKind} from '../../model/schedule.svelte.ts';
  import {doneList, gymIcon, gymName, usualGymFor} from '../../model/store.svelte.ts';
  import type {DateKey} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {grow, popIn, pulse, rise} from '../motion.ts';
  import {openDay, openTimeOff} from '../sheets/schedule.ts';
  import PlanChange from './PlanChange.svelte';

  const t = $derived(today());
  const monthOf = (d: DateKey) => d.slice(0, 8) + '01';
  // from the first workout's month to the last planned one's
  const firstMonth = $derived(monthOf([doneList()[0]?.date ?? t, t].sort()[0]));
  const lastMonth = $derived(monthOf([lastPlannedDate() ?? t, t].sort()[1]));
  const month = $derived(
    !ui.calendarMonth
      ? monthOf(t)
      : ui.calendarMonth < firstMonth
        ? firstMonth
        : ui.calendarMonth > lastMonth
          ? lastMonth
          : ui.calendarMonth,
  );
  const first = $derived(pd(month));
  const lead = $derived((first.getDay() + 6) % 7);
  const label = $derived(first.toLocaleDateString('en-US', {month: 'long', year: 'numeric'}));
  // read out; only bands and workouts are named on the grid
  const LABELS: Record<Exclude<DayStatusKind, 'done' | 'workout'>, string> = {
    missed: 'Missed',
    break: 'Time off',
    skipped: 'Skipped',
    deload: 'Off week',
    liftDay: 'Rest',
    rest: 'Rest',
  };
  const days = $derived.by(() => {
    const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return Array.from({length: n}, (_, k) => {
      const d = add(month, k),
        {kind, session, number} = dayStatus(d),
        cell = lead + k;
      return {d, k, kind, session, number, row: Math.floor(cell / 7) + 1, column: (cell % 7) + 1};
    });
  });
  // the workouts lie over the days as pieces of their own, so one that moves slides to its new day. A planned one is
  // known by its number in the queue, which it keeps
  const workouts = $derived(
    days.flatMap(({session, number, kind, ...day}) =>
      session ? [{...day, kind, session, key: number === undefined ? day.d : String(number)}] : [],
    ),
  );
  // days in a row without training, off week or time off: one band each, cut where the week wraps
  const bands = $derived.by(() => {
    const out: {key: string; kind: 'deload' | 'break'; row: number; from: number; to: number}[] = [];
    for (const {d, kind, row, column} of days) {
      if (kind !== 'deload' && kind !== 'break') continue;
      const last = out.at(-1);
      if (last?.kind === kind && last.row === row && last.to === column) last.to++;
      else out.push({key: kind + d, kind, row, from: column, to: column + 1});
    }
    return out;
  });
  const timeOff = $derived(currentBreak());
  const timeOffLabel = $derived(timeOff ? `Time off to ${shortDate(timeOff.to)}` : 'Taking time off?');

  let grid: HTMLElement;
  let prev: HTMLButtonElement, next: HTMLButtonElement;
  async function shift(k: number) {
    // a month with more or fewer weeks: what sits below slides to its new place
    const slide = glideFromHere(document.querySelectorAll('.calFoot, .cal ~ section, .calendarLayout ~ section'));
    const f = pd(month),
      g = new Date(f.getFullYear(), f.getMonth() + k, 1);
    ui.calendarMonth = g.getFullYear() + '-' + pad(g.getMonth() + 1) + '-01';
    await tick();
    slide(320);
    animate(
      grid,
      [
        {transform: `translateX(${k * 28}px)`, opacity: 0.4},
        {transform: 'none', opacity: 1},
      ],
      320,
    );
    // the month name slides with its grid
    animate(
      document.getElementById('calTitle'),
      [
        {transform: `translateX(${k * 12}px)`, opacity: 0},
        {transform: 'none', opacity: 1},
      ],
      320,
    );
    const pressed = k > 0 ? next : prev;
    (pressed.disabled ? (k > 0 ? prev : next) : pressed).focus({preventScroll: true});
  }

  /* The plan changed: every workout travels from the day it was on to the day it is on now, the nearest first, so the
     shift runs through the month like a queue closing up. One that was not on the grid rises in. */
  const MOVE = {duration: 560, step: 45, longestDelay: 360, sheetLeaves: 180};
  let drawn = {month: '', keys: new Set<string>()};
  $effect.pre(() => {
    const now = {month, keys: new Set(workouts.map((x) => x.key))};
    untrack(() => {
      const was = drawn;
      drawn = now;
      if (was.month !== now.month || !grid) return;
      // made in a day's sheet: they set off once it is out of the way
      const wait = document.querySelector('dialog[open]') ? MOVE.sheetLeaves : 0;
      const slide = glideFromHere(grid.querySelectorAll('.dayWorkout'));
      void tick().then(() => {
        const pieces = [...grid.querySelectorAll<HTMLElement>('.dayWorkout')],
          // counted from the first piece that moves
          order = new Map(pieces.filter((piece) => piece.dataset.kind === 'workout').map((piece, i) => [piece, i]));
        let firstMoved: number | undefined;
        const timing = (piece: Element): KeyframeAnimationOptions => {
          const place = order.get(piece as HTMLElement) ?? 0;
          firstMoved ??= place;
          return {
            duration: MOVE.duration,
            delay: wait + Math.min(Math.max(0, place - firstMoved) * MOVE.step, MOVE.longestDelay),
            easing: EASE.sheet,
            fill: 'backwards',
          };
        };
        const moved = slide(timing);
        // without movement they fade in where they are now
        if (reducedMotion.matches) for (const piece of moved) arrive(piece, []);
        for (const piece of pieces)
          if (!was.keys.has(piece.dataset.key ?? ''))
            arrive(
              piece,
              [
                {transform: 'scale(.7)', opacity: 0},
                {transform: 'none', opacity: 1},
              ],
              timing(piece),
            );
      });
    });
  });
</script>

<section class="cal">
  <div class="heading">
    <h2><span id="calTitle">{label}</span></h2>
    <span class="calNav">
      <button
        class="round"
        id="calPrev"
        disabled={month <= firstMonth}
        aria-label="Previous month"
        bind:this={prev}
        onclick={() => shift(-1)}
      >
        <Icon name="left" size={18} />
      </button><button
        class="round"
        id="calNext"
        disabled={month >= lastMonth}
        aria-label="Next month"
        bind:this={next}
        onclick={() => shift(1)}
      >
        <Icon name="right" size={18} />
      </button>
    </span>
  </div>
  <div class="surface">
    <div class="calHead" aria-hidden="true">
      {#each [...WEEKDAY_LETTERS.slice(1), WEEKDAY_LETTERS[0]] as x, i (i)}<span>{x}</span>{/each}
    </div>
    <div class="calGrid" bind:this={grid}>
      {#each bands as band (band.key)}
        <span class="dayBand" in:rise data-kind={band.kind} style="grid-area:{band.row}/{band.from}/auto/{band.to}">
          {band.to - band.from > 1 ? (band.kind === 'break' ? 'Time off' : 'Off week') : 'Off'}
        </span>
      {/each}
      {#each workouts as x (x.key)}
        <span
          class="dayWorkout"
          data-kind={x.kind}
          data-key={x.key}
          style="grid-area:{x.row}/{x.column}"
          aria-hidden="true"
        >
          <span use:pulse={x.session.tpl}>{TEMPLATE_DAYS[x.session.tpl].type === 'U' ? 'Upper' : 'Lower'}</span>
        </span>
      {/each}
      {#each days as { d, k, session, kind, row, column } (d)}
        <button
          class={['cd', kind, d === t && 'now']}
          style="grid-area:{row}/{column}"
          disabled={d < t && !['done', 'workout', 'missed'].includes(kind)}
          data-day={d}
          aria-label="{nice(d)}, {kind === 'done' || kind === 'workout'
            ? (kind === 'done' ? 'Done: ' : '') +
              (session ? workoutName(session) + ', ' + gymName(session.gym) : 'Workout')
            : LABELS[kind]}"
          onclick={() => openDay(d)}
        >
          <b>{k + 1}</b>
          {#if kind === 'skipped'}<Icon name="close" size={12} />
          {:else if kind === 'workout' && session && session.gym !== usualGymFor(d)}<i class="otherGym" in:popIn>
              <Icon name={gymIcon(session.gym)} size={11} />
            </i>{/if}
        </button>
      {/each}
    </div>
    <div class="calFoot">
      {#if shownPlanChange()}
        <div transition:grow><PlanChange id="calChange" /></div>
      {/if}
      <div class="calHint">
        <span>Tap a day to change it</span>
        <button
          class="text"
          id="timeOff"
          use:pulse={timeOffLabel}
          onclick={() => (timeOff ? openDay(timeOff.from < t ? t : timeOff.from) : openTimeOff())}
        >
          {timeOffLabel}
        </button>
      </div>
    </div>
  </div>
</section>
