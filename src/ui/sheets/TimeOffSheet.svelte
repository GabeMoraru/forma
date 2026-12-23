<!-- Planned time away: the plan waits and the streak holds. -->
<script lang="ts">
  import {takeTimeOff} from '../../app/planChanges.svelte.ts';
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {add, nice} from '../../lib/dates.ts';
  import {workoutName} from '../../model/plan.svelte.ts';
  import {
    firstBreakDay,
    firstWorkoutAfter,
    marksForBreak,
    MAX_BREAK_DAYS,
    streakSafeWith,
  } from '../../model/schedule.svelte.ts';
  import {grow, pill, pulse, shake} from '../motion.ts';

  const LENGTHS = [
    [3, '3 days'],
    [7, '1 week'],
    [14, '2 weeks'],
  ] as const;
  let from = $state(firstBreakDay());
  let back = $state(add(firstBreakDay(), 7));
  // moving the first day keeps the length picked
  function start(e: Event) {
    const picked = (e.currentTarget as HTMLInputElement).value,
      length = LENGTHS.find(([days]) => add(from, days) === back)?.[0];
    from = picked;
    if (picked && length) back = add(picked, length);
  }
  const outcome = $derived.by(() => {
    const marks = marksForBreak(from, back);
    if (typeof marks === 'string') return {refusal: marks, text: marks};
    const first = firstWorkoutAfter(add(back, -1), marks);
    return {
      refusal: '',
      text: [
        first && `Next workout: ${workoutName(first)}, ${nice(first.date)}.`,
        streakSafeWith(from, marks) && 'Your streak is safe.',
      ]
        .filter(Boolean)
        .join(' '),
    };
  });
  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (outcome.refusal) return void shake(document.getElementById('timeOffOutcome'));
    closeSheet();
    takeTimeOff(from, back);
  }
</script>

<form id="timeOffForm" onsubmit={submit}>
  <p class="note">Away, ill or just tired. Your plan waits, and days off never count against your streak.</p>
  <div class="choices" use:pill>
    {#each LENGTHS as [days, label] (days)}
      <button
        type="button"
        data-days={days}
        aria-pressed={!!from && add(from, days) === back}
        onclick={() => (back = add(from || firstBreakDay(), days))}
      >
        {label}
      </button>
    {/each}
  </div>
  <div class="dateFields">
    <label>From<input id="offFrom" type="date" min={firstBreakDay()} value={from} onchange={start} /></label>
    <label>
      Back on<input
        id="offBack"
        type="date"
        min={from && add(from, 1)}
        max={from && add(from, MAX_BREAK_DAYS)}
        bind:value={back}
        use:pulse={back}
      />
    </label>
  </div>
  {#if outcome.text}
    <p
      class={['note', outcome.refusal && 'refusal']}
      id="timeOffOutcome"
      role="status"
      transition:grow
      use:pulse={outcome.text}
    >
      {outcome.text}
    </p>
  {/if}
  <button class="primary" id="takeTimeOff">Take time off</button>
</form>
