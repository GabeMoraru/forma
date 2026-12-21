<script lang="ts">
  import {closeSheet} from '../../app/sheet.svelte.ts';
  import {loggedSets} from '../../model/store.svelte.ts';
  import type {Session, SlotView} from '../../model/types.ts';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import OptionalHead from '../parts/OptionalHead.svelte';
  import ShortName from '../ShortName.svelte';

  // the session's screens, to jump to one
  let {
    session,
    pages,
    current,
    onjump,
  }: {session: Session; pages: SlotView[][]; current: number; onjump: (n: number) => void} = $props();
  const firstOptional = $derived(pages.findIndex((page) => page[0].sl.optional));
</script>

{#each pages as q, n (n)}
  {#if n === firstOptional}<OptionalHead />{/if}
  {@const logged = q.reduce((t, x) => t + loggedSets(session, x.i), 0)}
  {@const planned = q.reduce((t, x) => t + x.sl.sets, 0)}
  <button
    class={['row', 'jumpRow', q.length > 1 && 'ssRow', logged >= planned && 'done']}
    data-jump={n}
    aria-current={n === current}
    onclick={() => {
      closeSheet();
      onjump(n);
    }}
  >
    {#if q.length > 1}<span class="ssThumbs">
        {#each q as x (x.i)}<RepPreview key={x.ex} />{/each}<i><Icon name="link" size={12} /></i>
      </span>{:else}<RepPreview key={q[0].ex} />{/if}
    <span class="name">
      {#each q as x, m (x.i)}{#if m}<br /><i>+</i>{/if}<ShortName ex={x.ex} />{/each}{#if q.length > 1}<small>
          <em>Superset</em>no rest between
        </small>{/if}
    </span>
    {#if logged >= planned}<span class="jumpDone">
        <Icon name="check" size={16} /><span class="visuallyHidden">Done</span>
      </span>{:else}<small>
        {logged}/{planned}
      </small>{/if}
    <Icon name="right" size={16} />
  </button>
{/each}
