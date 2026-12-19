<!-- The exercise sheet's 3D demo: camera presets, guides toggle, rep clock and orbit. mountDemo runs it. -->
<script lang="ts">
  import Icon from '../Icon.svelte';
  import {pill} from '../motion.ts';
  import {demoLabels, mountDemo} from './form.ts';

  let {key}: {key: string} = $props();
  const labels = $derived(demoLabels(key));
</script>

{#key key}
  <section data-demo={key} class="studio" {@attach mountDemo}>
    <div class="dmTop">
      <div class="dmAngles" role="group" aria-label="Camera" use:pill>
        <button class="dmMain" aria-pressed="true"><Icon name="homeView" size={16} /> Main</button>
        <button class="dmView" aria-pressed="false">{labels.view}</button>
      </div>
      <button class="dmGuides" aria-label="Movement guides" aria-pressed="true">
        <Icon name="guides" size={17} /> Guides
      </button>
    </div>
    <div class="dmStage">
      <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role (focusable so arrow keys rotate it; it reads as one image) -->
      <canvas width="800" height="680" tabindex="0" role="img" aria-label={labels.canvas}></canvas>
    </div>
    <div class="repCycle" aria-hidden="true">
      {#each labels.phases as [phase, seconds] (phase)}<span style:flex-grow={seconds}><i></i></span>{/each}
    </div>
    <p class="repTempo">
      {#each labels.phases as [phase, seconds, text] (phase)}<span
          data-seg={phase}
          style:flex-grow={seconds}
          style:min-width={text ? 'max-content' : null}
        >
          {text}
        </span>{/each}
    </p>
    <div class="dmOrbit">
      <!-- mountDemo fills the label and icon to match the play state -->
      <button class="playback" data-k="playback" aria-label="Pause demonstration"></button><Icon
        name="orbit"
        size={18}
      /><span>Drag to rotate</span>
    </div>
    <div class="dmKey">
      <span class="dmTarget">{labels.target}</span>{#if labels.other}<span class="dmTarget dmOther">
          {labels.other}
        </span>{/if}<span class="dmAxis">{labels.axis}</span><span class="dmPath">{labels.path}</span>
    </div>
  </section>
{/key}
