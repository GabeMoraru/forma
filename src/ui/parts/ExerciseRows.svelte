<script lang="ts">
  import {fmtL} from '../../lib/format.ts';
  import {prescribe} from '../../model/progression.svelte.ts';
  import {pagesOf} from '../../model/select.svelte.ts';
  import {loggedSets} from '../../model/store.svelte.ts';
  import type {Session, SlotView} from '../../model/types.ts';
  import RepPreview from '../demo/RepPreview.svelte';
  import Icon from '../Icon.svelte';
  import {shortName} from '../names.ts';
  import ShortName from '../ShortName.svelte';
  import OptionalHead from './OptionalHead.svelte';
  import SetPips from './SetPips.svelte';
  import {openSlotSheet} from '../sheets/index.ts';
  import {setsLabel} from '../setName.ts';

  // a session's exercises; a superset is one card: both exercises, done back to back, one tap
  let {session}: {session: Session} = $props();
  const pages = $derived(pagesOf(session));
  const firstOptional = $derived(pages.findIndex((page) => page[0].sl.optional));
</script>

{#snippet load({sl, i}: SlotView)}
  {@const done = loggedSets(session, i)}
  {@const p = prescribe(session, i, Math.min(done, sl.sets - 1))}
  {#if done >= sl.sets}<b class="load"><Icon name="check" /></b>
  {:else if p.load == null}<b class="load unset">New</b>
  {:else}<b class="load">{fmtL(p.load)} <small>lb</small></b>{/if}
{/snippet}

{#each pages as page, n (page.map((x) => x.ex + x.i).join())}
  {#if n === firstOptional}<OptionalHead />{/if}
  {#if page.length > 1}
    {@const [a, b] = page}
    <button
      class="row ssCard"
      data-ex={a.i}
      aria-label="Superset: {shortName(a.ex)}, then {shortName(b.ex)}"
      onclick={() => openSlotSheet(session, a.i)}
    >
      <span class="ssThumbs">
        {#each page as x (x.i)}<RepPreview key={x.ex} />{/each}<i><Icon name="link" size={12} /></i>
      </span>
      <span class="ssBody">
        {#each page as x, n (x.i)}<span class="ssName">
            {#if n}<i>+</i>{/if}<ShortName ex={x.ex} />
          </span>{@render load(x)}{/each}
        <small>
          <em>Superset</em><span class="nw">
            {#if a.sl.sets === b.sl.sets}<SetPips
                total={a.sl.sets}
                logged={Math.min(loggedSets(session, a.i), loggedSets(session, b.i))}
              />{/if}{setsLabel(a.sl) === setsLabel(b.sl)
              ? setsLabel(a.sl)
              : setsLabel(a.sl) + ' + ' + setsLabel(b.sl)}{a.sl.range.join() === b.sl.range.join()
              ? ' · ' + a.sl.range.join('–') + ' reps'
              : ''}
          </span>
        </small>
      </span>
      <Icon name="right" size={17} />
    </button>
  {:else}
    {@const x = page[0]}
    <button class="row" data-ex={x.i} onclick={() => openSlotSheet(session, x.i)}>
      <RepPreview key={x.ex} />
      <span class="name">
        <ShortName ex={x.ex} /><small>
          <span class="nw">
            <SetPips total={x.sl.sets} logged={loggedSets(session, x.i)} />{setsLabel(x.sl)} <span>·</span>
          </span> <span class="nw">{x.sl.range.join('–')} reps</span>
        </small>
      </span>
      {@render load(x)}
      <Icon name="right" size={17} />
    </button>
  {/if}
{/each}
