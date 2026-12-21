<script lang="ts">
  import {tick} from 'svelte';
  import type {Action} from 'svelte/action';
  import {ui} from '../../app/ui.svelte.ts';
  import {today} from '../../lib/clock.svelte.ts';
  import {add, nice, pd, WEEKDAY_LETTERS} from '../../lib/dates.ts';
  import {animate} from '../../lib/motion.ts';
  import {workoutName} from '../../model/plan.svelte.ts';
  import {MAX_TRAINING_DAYS_IN_A_ROW} from '../../model/program.ts';
  import {dayStatus, toggleDay, type DayStatusKind} from '../../model/schedule.svelte.ts';
  import {gymIcon, gymName, saveCfg} from '../../model/store.svelte.ts';
  import type {DateKey} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {grow, shake} from '../motion.ts';

  // calendar tap: workout -> no lift -> auto; a plain rest day -> forced workout (toggleDay)
  // why the last tapped day couldn't change, under the month
  let refusal = $state('');

  const t = $derived(today());
  const thisMonth = $derived(t.slice(0, 8) + '01');
  // the month shown never goes before this one
  const month = $derived(!ui.calendarMonth || ui.calendarMonth < thisMonth ? thisMonth : ui.calendarMonth);
  const first = $derived(pd(month));
  const lead = $derived((first.getDay() + 6) % 7);
  const label = $derived(first.toLocaleDateString('en-US', {month: 'long', year: 'numeric'}));
  // rest: a Usual week No lift day; off: this date only (cfg.skip); free: a lift day the planner left empty
  const LABELS = {rest: 'No lift', off: 'No lift', dead: 'Off week', free: 'Rest'} as Record<string, string>;
  // a day's class (model/schedule.svelte.ts `dayStatus`)
  const STATE: Record<DayStatusKind, string> = {
    done: 'done',
    workout: 'lift',
    skipped: 'off',
    deload: 'dead',
    liftDay: 'free',
    rest: 'rest',
  };
  const days = $derived.by(() => {
    const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return Array.from({length: n}, (_, k) => {
      const d = add(month, k),
        status = dayStatus(d),
        state = STATE[status.kind];
      // the dead week before a block is the deload: the planner never trains there
      return {
        d,
        k,
        it: status.session,
        state,
        fixed: d < t || status.kind === 'done' || status.open || state === 'dead',
      };
    });
  });

  let grid: HTMLElement;
  let prev: HTMLButtonElement, next: HTMLButtonElement;
  async function shift(k: number) {
    const f = pd(month),
      g = new Date(f.getFullYear(), f.getMonth() + k, 1);
    refusal = '';
    ui.calendarMonth = g.getFullYear() + '-' + String(g.getMonth() + 1).padStart(2, '0') + '-01';
    await tick();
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
    (k > 0 || prev.disabled ? next : prev).focus({preventScroll: true});
  }

  // a day whose state changed ticks in; the tapped one quicker
  let tapped: DateKey | null = null;
  const changed: Action<HTMLElement, string> = (el, signature) => {
    let last = signature;
    return {
      update(now) {
        if (now === last) return;
        last = now;
        animate(
          el,
          [
            {transform: 'scale(.82)', opacity: 0.4},
            {transform: 'none', opacity: 1},
          ],
          // the tapped day first, the rest of a changed weekday ripple down the month
          el.dataset.day === tapped
            ? 320
            : {duration: 420, delay: Math.min(Number(el.dataset.row) * 45, 270), fill: 'backwards'},
        );
      },
    };
  };
  function tap(e: MouseEvent, d: DateKey, hasWorkout: boolean, state: string) {
    tapped = d;
    // only this tap's own redraw treats the day as the tapped one
    setTimeout(() => (tapped = null), 0);
    if (!toggleDay(d, hasWorkout ? 'workout' : state === 'off' ? 'off' : 'rest')) {
      shake(e.currentTarget as HTMLElement);
      refusal = `That would be ${MAX_TRAINING_DAYS_IN_A_ROW + 1} days in a row`;
      return;
    }
    refusal = '';
    saveCfg();
    (e.currentTarget as HTMLElement).focus({preventScroll: true});
  }
</script>

<section class="cal">
  <div class="heading">
    <h2><span id="calTitle">{label}</span></h2>
    <span class="calNav">
      <button
        class="round"
        id="calPrev"
        disabled={month <= thisMonth}
        aria-label="Previous month"
        bind:this={prev}
        onclick={() => shift(-1)}
      >
        <Icon name="left" size={18} />
      </button><button class="round" id="calNext" aria-label="Next month" bind:this={next} onclick={() => shift(1)}>
        <Icon name="right" size={18} />
      </button>
    </span>
  </div>
  <div class="surface">
    <div class="calHead">
      {#each [...WEEKDAY_LETTERS.slice(1), WEEKDAY_LETTERS[0]] as x, i (i)}<span>{x}</span>{/each}
    </div>
    <div class="calGrid" bind:this={grid}>
      {#each {length: lead}, i (i)}<i></i>{/each}
      {#each days as { d, k, it, state, fixed } (d)}
        <button
          class={['cd', state, d === t && 'now']}
          disabled={fixed}
          data-day={d}
          data-row={Math.floor((lead + k) / 7)}
          data-w={it ? 1 : ''}
          aria-label="{nice(d)}{it ? ', ' + workoutName(it) + ', ' + gymName(it.gym) : ', ' + LABELS[state]}"
          use:changed={state + (it ? it.tpl + it.gym : '')}
          onclick={(e) => tap(e, d, !!it, state)}
        >
          <b>{k + 1}</b><small>
            {#if it}{it.tpl}<Icon name={gymIcon(it.gym)} size={10} />{:else}{state === 'dead'
                ? 'Off'
                : LABELS[state]}{/if}
          </small>
        </button>
      {/each}
    </div>
    {#if refusal}
      <p class="note refusal" id="calRefusal" role="status" transition:grow>{refusal}</p>
    {/if}
    <p class="legend">
      {#each [['lift', 'Workout'], ['done', 'Done'], ['free', 'Rest'], ['off', 'No lift'], ['dead', 'Off week']] as [k, l] (k)}<span>
          <span class="k {k}"></span>{l}
        </span>{/each}
    </p>
    <p class="calHint">UA = Upper A, LB = Lower B. Tap a day to change it.</p>
  </div>
</section>
