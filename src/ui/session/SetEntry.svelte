<script module lang="ts">
  /** why the last Log set (or Finish) tap didn't go through, for the set it was about (by its draft key) */
  export type EntryProblem = {set: string; text: string; asks_rir?: boolean};
</script>

<script lang="ts">
  /* The shown set: weight, reps, RIR, Log set, and the rest it waits for. */
  import {flushSync, tick} from 'svelte';
  import {logSet, removeSet, setDraftKey, startRest} from '../../app/session.ts';
  import {ui, type RestState} from '../../app/ui.svelte.ts';
  import {countWord} from '../../lib/format.ts';
  import {animate, EASE, glide} from '../../lib/motion.ts';
  import {personalBest} from '../../model/bests.ts';
  import {PAST_FAILURE, RIRS, rirLabel, rirMeaning} from '../../model/catalog.ts';
  import {logKey, stationKey} from '../../model/keys.ts';
  import {exHistory, prePickedRir, prescribe, stepOf} from '../../model/progression.svelte.ts';
  import {exAt} from '../../model/select.svelte.ts';
  import {readSetEntry, type SetPosition} from '../../model/sets.ts';
  import type {Prescription, Session, SlotView} from '../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {flySpark, grow, pill, pulse, ringOut, shake} from '../motion.ts';
  import LastTime from '../parts/LastTime.svelte';
  import RestBar from '../parts/RestBar.svelte';
  import Stepper from './Stepper.svelte';

  let {
    session: s,
    page: pg,
    pageIndex,
    order,
    position,
    setLabel,
    rest,
    resting,
    secondsLeft,
    move,
    problem: entryProblem = $bindable(),
  }: {
    session: Session;
    page: SlotView[];
    pageIndex: number;
    /** the screen's sets as they are done, and which of them is shown */
    order: SetPosition[];
    position: number;
    /** the shown set's name on its tab */
    setLabel: string;
    rest: RestState | null;
    resting: boolean;
    secondsLeft: number;
    /** to a screen and set on it (Session.svelte) */
    move: (page: number, position?: number, fromExercise?: number, alsoChange?: () => void) => void;
    /** above Log set, or with no RIR picked, the question by the RIR choices */
    problem: EntryProblem | null;
  } = $props();
  // the set just taken back (by its draft key), with its undo
  let removedSet = $state.raw<{set: string; undo: () => void} | null>(null);

  const field = (t: 'L' | 'R') => document.getElementById(t) as HTMLInputElement;
  // the shown set's unsaved field values (ui.draft)
  const shownSetDraftKey = () => {
    const {e, k} = order[position];
    return setDraftKey(pg[e].i, k);
  };
  function setField(t: 'L' | 'R', value: number, sign: number) {
    const inp = field(t);
    ui.draft[shownSetDraftKey() + t] = inp.value = String(value);
    // the number rolls: up on +, down on −
    animate(
      inp,
      [
        {transform: `translateY(${sign * 45}%)`, opacity: 0},
        {transform: 'none', opacity: 1},
      ],
      180,
    );
  }
  function step(t: 'L' | 'R', sign: number) {
    const {e, k} = order[position],
      {i, ex} = pg[e],
      inp = field(t),
      inc = t === 'L' ? stepOf(stationKey(ex, s.gym)) : 1;
    const val = Number(inp.value.replace(',', '.')) || 0;
    // an empty weight starts from the prescription, else a light first guess (4 steps), not from 0
    const nextValue =
      t === 'L' && !inp.value.trim()
        ? (prescribe(s, i, k).load ?? inc * 4)
        : Math.max(t === 'L' ? 0 : 1, Math.round((val + inc * sign) * 10) / 10);
    setField(t, nextValue, sign);
  }
  function log() {
    // the shown set changes once it is logged: take what is needed first
    const {e: ei, k} = order[position],
      {i} = pg[ei],
      at = {pos: position, ei, page: pageIndex, id: setDraftKey(i, k)};
    const entry = readSetEntry(
      field('L').value,
      field('R').value,
      pickedRir(s, i, k, {load: field('L').value, reps: field('R').value}),
    );
    if ('invalidField' in entry) {
      if (entry.invalidField === 'load') {
        field('L').focus();
        entryProblem = {set: at.id, text: 'Enter a weight in lb'};
      } else if (entry.invalidField === 'reps') {
        field('R').focus();
        entryProblem = {set: at.id, text: 'Enter whole reps'};
      } else {
        for (const part of document.querySelectorAll('#rir, .rirCaption')) shake(part);
        entryProblem = {set: at.id, text: ASKS_RIR, asks_rir: true};
      }
      return;
    }
    entryProblem = null;
    // where the tap was, before the screen moves on: a new set's spark flies from here
    const tappedAt = document.getElementById('log')!.getBoundingClientRect();
    const outcome = logSet(s.id, {slotIndex: i, setIndex: k, ...entry});
    const best = outcome.updated ? null : personalBest(s, i, k);
    const {next, rest: nextRest} = outcome;
    if (nextRest && next && next.page !== pageIndex) {
      // the rest starts after the move, which ends the rest of the screen it leaves
      move(next.page, next.position, at.ei);
      glide(document.querySelectorAll('#log,#exercise .exRef,#exercise .nextBar'), () =>
        flushSync(() => startRest(nextRest)),
      );
    } else if (nextRest) move(pageIndex, next?.position ?? at.pos, at.ei, () => startRest(nextRest));
    // what was logged shows where it went: the set's check draws, a spark flies to its pill, the rest bar opens
    // under Log set ("All sets logged" after the last one); an update pops the numbers just saved
    tick().then(() => {
      // the set's check draws itself (again, for an update)
      const drawCheck = () =>
        animate(
          document.querySelector(`.setTabs [data-set="${at.pos}"] path`),
          [
            {strokeDasharray: 24, strokeDashoffset: 24},
            {strokeDasharray: 24, strokeDashoffset: 0},
          ],
          280,
        );
      if (outcome.updated) {
        // an update: the numbers just saved grow and settle back, and the set's tab with them
        const pop = [{transform: 'none'}, {transform: 'scale(1.06)', offset: 0.4}, {transform: 'none'}];
        animate(document.querySelector('#entry .steps'), pop, {duration: 420, easing: EASE.spring});
        animate(document.querySelector(`.setTabs [data-set="${at.pos}"]`), pop, {duration: 420, easing: EASE.spring});
        drawCheck();
      } else {
        // a new set flies up into its screen's pill in the track, which takes it in as it lands: a screen whose sets
        // are all in fills with mint from the left, any other pill swells
        const pill = document.querySelector(`.track i[data-page="${at.page}"]`),
          landsIn = flySpark(tappedAt, pill, !!best);
        if (pill?.classList.contains('ok'))
          animate(pill.firstElementChild, [{transform: 'scaleX(0)'}, {transform: 'none'}], {
            duration: 420,
            delay: landsIn,
            fill: 'backwards',
          });
        else if (landsIn)
          animate(pill, [{transform: 'none'}, {transform: 'scaleY(2.2)', offset: 0.3}, {transform: 'none'}], {
            duration: 380,
            delay: landsIn - 40,
            easing: EASE.spring,
          });
        // a personal best: the pill sends out one ring as the spark lands, and the rest bar says it (RestBar.svelte)
        if (best) ringOut(pill, landsIn);
        animate(document.getElementById('list'), [{transform: 'scale(1.15)'}, {transform: 'none'}]);
        if (pageIndex === at.page && !best) drawCheck();
      }
      animate(
        document.getElementById('log'),
        [{transform: 'scale(.95)'}, {transform: 'scale(1.015)'}, {transform: 'none'}],
        {duration: 340, composite: 'add'},
      );
    });
  }
  function remove(slotIndex: number, setIndex: number) {
    // the logger stays on this set, now with its target
    const at = position;
    removedSet = {set: setDraftKey(slotIndex, setIndex), undo: removeSet(s.id, slotIndex, setIndex)};
    move(pageIndex, at);
  }
  function undoRemove() {
    const at = position;
    removedSet?.undo();
    removedSet = null;
    move(pageIndex, at);
  }
  const ASKS_RIR = 'How many reps were left?';
  /** a set's RIR: the one picked, the one logged, else its target while the weight and reps are still the target's */
  const pickedRir = (
    s: Session,
    slotIndex: number,
    setIndex: number,
    entered: Record<'load' | 'reps', string | number>,
  ) =>
    (ui.draft[setDraftKey(slotIndex, setIndex) + 'I'] as number | undefined) ??
    s.log[logKey(s.tpl, slotIndex)]?.[setIndex]?.rir ??
    prePickedRir(s, slotIndex, setIndex, {
      load: Number(String(entered.load).replace(',', '.')),
      reps: Number(entered.reps),
    });
  // beside the RIR choices: what the pick means; before one, the target; with the target's weight or reps changed (or
  // Log set tapped without a pick), the question
  function rirCaption(s: Session, slotIndex: number, id: string, target: Prescription, rir?: number, gated = false) {
    if (rir != null) return {text: rirLabel(rir) + ' · ' + rirMeaning(rir), look: rir === PAST_FAILURE && 'over'};
    const trainedBefore = exHistory(stationKey(exAt(s, slotIndex), s.gym), s.id).length > 0,
      asked = entryProblem?.set === id && entryProblem.asks_rir;
    return !gated && (trainedBefore || asked)
      ? {text: ASKS_RIR, look: 'asking'}
      : {text: `Target ${rirLabel(target.rir)} ${countWord(target.rir, 'rep')} left`, look: 'goalCaption'};
  }

  const pair = $derived(pg.length > 1);
  const {e: ei, k} = $derived(order[position]);
  const {sl, i} = $derived(pg[ei]);
  const id = $derived(setDraftKey(i, k));
  const done = $derived(s.log[logKey(s.tpl, i)]?.[k]);
  const p = $derived(prescribe(s, i, k));
  const L = $derived(ui.draft[id + 'L'] ?? done?.load ?? p.load ?? '');
  const R = $derived(ui.draft[id + 'R'] ?? done?.reps ?? p.reps);
  const rv = $derived(pickedRir(s, i, k, {load: L, reps: R}));
  const restHere = $derived(!!rest && rest.page === pageIndex);
  const gated = $derived(resting && restHere && !done);
  const caption = $derived(rirCaption(s, i, id, p, rv, gated));
  // a logged set as it was saved: Update set has nothing to do yet
  const unchanged = $derived(
    !!done && Number(String(L).replace(',', '.')) === done.load && Number(R) === done.reps && rv === done.rir,
  );
</script>

<div id="entry">
  <div class="setFields">
    <div class="steps">
      <Stepper
        field="L"
        label="Weight (lb)"
        value={L}
        target={p.load}
        oninput={(typed) => (ui.draft[id + 'L'] = typed)}
        onstep={(sign) => step('L', sign)}
        ontarget={(target, sign) => setField('L', target, sign)}
      /><Stepper
        field="R"
        label="Reps"
        value={R}
        target={p.reps}
        oninput={(typed) => (ui.draft[id + 'R'] = typed)}
        onstep={(sign) => step('R', sign)}
        ontarget={(target, sign) => setField('R', target, sign)}
      />
    </div>
    <LastTime session={s} slotIndex={i} setIndex={k} slot={sl} target={p} logged={!!done} />
  </div>
  <div class={['effort', gated && 'gated']} inert={gated}>
    <div class="fieldRow">
      <span class="fieldLabel" id="rirLabel">RIR</span>
      <span class={['rirCaption', caption.look]} role="status" use:pulse={caption.text}>{caption.text}</span>
    </div>
    <div class="choices" id="rir" role="group" aria-label="Reps in reserve" use:pill>
      {#each RIRS as r (r.v)}
        <button
          data-rir={r.v}
          aria-label="RIR {r.l}"
          aria-pressed={rv === r.v}
          class={[p.rir === r.v && 'goal', r.v === PAST_FAILURE && 'over']}
          onclick={() => {
            ui.draft[id + 'I'] = r.v;
          }}
        >
          {r.l}
        </button>
      {/each}
    </div>
  </div>
  {#if rest && restHere}
    <RestBar {rest} {secondsLeft} />
  {/if}
  {#if entryProblem?.set === id && !entryProblem.asks_rir}
    <p class="note refusal entryProblem" id="entryProblem" role="alert" transition:grow={{duration: 220}}>
      {entryProblem.text}
    </p>
  {/if}
  <button class={['primary', unchanged && 'quiet']} id="log" disabled={gated} use:pulse={unchanged} onclick={log}>
    <i class="sheen" aria-hidden="true"></i>
    {#if gated}<Icon name="lock" />Log {pair ? setLabel : setLabel.toLowerCase()} after rest{:else}<Icon
        name="check"
      />{done ? 'Update set' : 'Log set'}{/if}
  </button>
  <!-- one line for both: Remove set, then that it is gone -->
  {#if done || removedSet?.set === id}
    <p class="note afterLog" transition:grow>
      {#if done}
        <button class="text" id="removeSet" onclick={() => remove(i, k)}>Remove set</button>
      {:else}
        <span id="setRemoved" role="status">Set removed</span>
        <button class="text" id="undoRemove" onclick={undoRemove}>Undo</button>
      {/if}
    </p>
  {/if}
</div>
