<script lang="ts">
  /* A set's weight or reps: the number, - and +. The prescription fills the box and wears the mint target ring; moved
     off it with - + or typing, the label gives way to the target, which puts it back on tap. */
  import {fmtL} from '../../lib/format.ts';
  import Icon from '../Icon.svelte';
  import {holdToRepeat} from '../motion.ts';

  let {
    field: t,
    label,
    value,
    target,
    oninput,
    onstep,
    ontarget,
  }: {
    /** load or reps: the input's id */
    field: 'L' | 'R';
    label: string;
    value: string | number;
    target: number | null | undefined;
    oninput: (typed: string) => void;
    onstep: (sign: number) => void;
    ontarget: (target: number, sign: number) => void;
  } = $props();
  const shown = $derived(String(value).trim());
  const offTarget = $derived(target != null && (!shown || Number(shown.replace(',', '.')) !== target));
</script>

<div class={['step', target != null && !offTarget && 'onTarget', offTarget && 'offTarget']}>
  <button data-t={t} data-add="-1" aria-label="Decrease {label}" use:holdToRepeat={() => onstep(-1)}>
    <Icon name="minus" />
  </button>
  <label>
    <span class="fieldLabel">{label}</span><input
      name={t}
      id={t}
      inputmode={t === 'L' ? 'decimal' : 'numeric'}
      autocomplete="off"
      {value}
      placeholder={t === 'L' ? 'Pick a weight' : '–'}
      oninput={(ev) => oninput(ev.currentTarget.value)}
      onfocus={(ev) => ev.currentTarget.select()}
      onkeydown={(ev) => {
        if (ev.key === 'Enter') ev.currentTarget.blur();
      }}
    />
  </label>
  <button data-t={t} data-add="1" aria-label="Increase {label}" use:holdToRepeat={() => onstep(1)}>
    <Icon name="plus" />
  </button>
  {#if target != null}
    <button
      class="toTarget"
      data-target={t}
      tabindex={offTarget ? 0 : -1}
      aria-hidden={!offTarget}
      aria-label="Back to target {target}{t === 'L' ? ' lb' : ' reps'}"
      onclick={() => ontarget(target, target > (Number(shown.replace(',', '.')) || 0) ? 1 : -1)}
    >
      Target {fmtL(target)}{t === 'L' ? ' lb' : ''}
    </button>
  {/if}
</div>
