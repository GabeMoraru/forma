<!-- The medal case: each family's highest medal (a blank before the first). A tap brings one forward, to turn with a
     finger, with its other tiers below it. -->
<script lang="ts">
  import {tick} from 'svelte';
  import {animate, arrive, EASE} from '../../lib/motion.ts';
  import {nextTier, type Badge, type BadgeFamily, type BadgeFamilyId} from '../../model/points.svelte.ts';
  import Icon from '../Icon.svelte';
  import {pulse} from '../motion.ts';
  import Medal from './Medal.svelte';
  import {badgeLook} from './medals.ts';
  import XpBar from './XpBar.svelte';

  let {families}: {families: BadgeFamily[]} = $props();
  let openId = $state<BadgeFamilyId | null>(null);
  let pickedId = $state('');
  // the case keeps its height, so what follows it stays put
  let height = $state(0);
  let root: HTMLElement;

  const held = ({tiers}: BadgeFamily): Badge => tiers.findLast((tier) => tier.earned) ?? tiers[0];
  const open = $derived(families.find(({id}) => id === openId));
  const shown = $derived(open?.tiers.find(({id}) => id === pickedId) ?? (open && held(open)));

  /** the medal travels between its place in the case and the front */
  async function change(from: Element | null | undefined, next: BadgeFamilyId | null) {
    const was = openId,
      // a tier lower or higher than the one in the case doesn't travel: it would arrive as another medal
      start = next || (open && shown === held(open)) ? from?.getBoundingClientRect() : undefined;
    height = root.getBoundingClientRect().height;
    openId = next;
    pickedId = '';
    await tick();
    const to = root.querySelector<HTMLElement>(next ? '.medalFront .medal' : `[data-family="${was}"] .medal`),
      end = to?.getBoundingClientRect();
    arrive(root, [{opacity: 0.35}, {opacity: 1}], 260);
    if (start && end)
      animate(
        to,
        [
          {
            transform: `translate(${start.left + start.width / 2 - end.left - end.width / 2}px,${start.top + start.height / 2 - end.top - end.height / 2}px) scale(${start.width / end.width})`,
          },
          {transform: 'none'},
        ],
        {duration: 420, easing: EASE.sheet},
      );
    root.querySelector<HTMLElement>(next ? '#allBadges' : `[data-family="${was}"]`)?.focus({preventScroll: true});
  }
  /** the medal turns, and comes round as the other tier */
  async function pick(tier: Badge) {
    if (tier === shown) return;
    pickedId = tier.id;
    await tick();
    arrive(
      root.querySelector('.medalFront .medal'),
      [{transform: 'perspective(700px) rotateY(-90deg)'}, {transform: 'perspective(700px)'}],
      420,
    );
  }
</script>

<div class="medalCase" bind:this={root} style:min-height={open ? height + 'px' : undefined}>
  {#if open && shown}
    {@const next = nextTier(open)}
    <div class="medalFront">
      <button class="text" id="allBadges" onclick={() => change(root.querySelector('.medalFront .medal'), null)}>
        <Icon name="left" size={17} />All badges
      </button>
      <Medal look={badgeLook(shown)} mode="turn" size={208} />
      <div use:pulse={shown.id}>
        <b>{shown.name}</b>
        <p class="note">{open.hint}</p>
      </div>
      {#if next && next.badge.need > 1}
        <div class="badgeProgress">
          <XpBar to={next.count / next.badge.need} label="To {next.badge.name}" />
          <small>{next.count} of {next.badge.need}</small>
        </div>
      {/if}
      {#if open.tiers.length > 1}
        <div class="medalTiers" role="group" aria-label="Tiers">
          {#each open.tiers as tier (tier.id)}
            <button data-tier={tier.id} aria-pressed={tier === shown} onclick={() => pick(tier)}>
              <Medal look={badgeLook(tier)} size={46} />{tier.need}
              {#if !tier.earned}<span class="visuallyHidden">Not earned</span>{/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <ul class="badges">
      {#each families as family (family.id)}
        {@const badge = held(family)}
        {@const next = nextTier(family)}
        <li>
          <button
            data-family={family.id}
            data-badge={badge.id}
            class={[badge.earned && 'earned']}
            onclick={(e) => change(e.currentTarget.querySelector('.medal'), family.id)}
          >
            <Medal look={badgeLook(badge)} size={76} />
            <b>{family.name}</b>
            <small>
              {#if next && next.badge.need > 1}{next.count} of {next.badge.need}{:else if next}Not yet{:else}Complete{/if}
            </small>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
