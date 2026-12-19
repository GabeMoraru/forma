<script lang="ts">
  import {animate} from '../../lib/motion.ts';
  import {webAuth} from '../../services/cloud.svelte.ts';
  import Brand from '../parts/Brand.svelte';
  import {openGuideSection} from '../sheets/index.ts';

  // web app only: Google accounts (services/cloud.svelte.ts)
  let message = $state('');
  let busy = $state(false);
  let status: HTMLElement;
  async function signIn() {
    busy = true;
    message = '';
    message = await webAuth.google();
    busy = false;
    if (message)
      animate(
        status,
        [
          {opacity: 0, transform: 'translateY(-4px)'},
          {opacity: 1, transform: 'none'},
        ],
        220,
      );
  }
</script>

<div class="welcomeBody">
  <div class="welcomeMark"><Brand /></div>
  <div class="intro">
    <h1>Plan your <em>next lift.</em></h1>
    <p>Sign in to keep your plan and history on every device.</p>
  </div>
  <section class="authCard" aria-label="Sign in">
    <button class="primary" id="google" disabled={busy} onclick={signIn}>Continue with Google</button>
    <p class="authNote">Needs a Google account</p>
    <p class="authMsg" id="authMsg" role="status" bind:this={status}>{message}</p>
  </section>
  <button class="text" id="howItWorks" onclick={() => openGuideSection('basics')}>How Forma works</button>
</div>
