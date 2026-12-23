<!-- One Guide section: its gist, then short groups of bullets. -->
<script lang="ts">
  import '../../styles/guide.css';
  import Icon from '../Icon.svelte';
  import {openGuideSection} from '../sheets/index.ts';
  import {GUIDE, type GuideSection} from './content.ts';

  let {section}: {section: GuideSection} = $props();
  // by id: sheet props arrive as reactive proxies, not the GUIDE objects themselves
  const next = $derived(GUIDE[GUIDE.findIndex((s) => s.id === section.id) + 1]);
</script>

<p class="guideLead" data-section={section.id}>{section.lead}</p>
{#each section.parts as part (part.heading)}
  <section class="guidePart">
    <h3 class="cueHead">{part.heading}</h3>
    <ul class="cues">
      {#each part.points as point, i (i)}<li>{point}</li>{/each}
    </ul>
  </section>
{/each}
{#if next}
  <button class="row guideNext" data-guide-next={next.id} onclick={() => openGuideSection(next.id)}>
    <span class="name"><small>Next</small>{next.title}</span>
    <Icon name="right" size={17} />
  </button>
{/if}
