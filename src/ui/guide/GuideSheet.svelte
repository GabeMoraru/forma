<!-- The Guide's contents: one row per section. -->
<script lang="ts">
  import Icon from '../Icon.svelte';
  import {reveal} from '../motion.ts';
  import {openGuideSection} from '../sheets/index.ts';
  import {GUIDE} from './content.ts';
</script>

<p class="note">How Forma plans your training, and how to get the most from it.</p>
<div id="guideList" use:reveal>
  {#each GUIDE as section, i (section.id)}
    <button class="row guideRow" data-guide={section.id} onclick={() => openGuideSection(section.id)}>
      <span class="guideNum" aria-hidden="true">{i + 1}</span>
      <span class="name">{section.title}<small>{section.summary}</small></span>
      <Icon name="right" size={17} />
    </button>
  {/each}
</div>
