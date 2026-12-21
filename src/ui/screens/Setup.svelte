<script lang="ts">
  import {goTo} from '../../app/navigation.ts';
  import {EQALL} from '../../model/catalog.ts';
  import {gyms, store} from '../../model/store.svelte.ts';
  import {authState, webAuth} from '../../app/auth.ts';
  import Icon from '../Icon.svelte';
  import {grow, reveal} from '../motion.ts';
  import OnboardingSteps from '../parts/OnboardingSteps.svelte';
  import {openGymSheet} from '../sheets/gym.ts';
  import {syncProblemMessage} from '../../app/sync.svelte.ts';

  // Sign out found changes not sent yet ('unsent': asked here), or couldn't sign out ('failed')
  let signOutStop = $state<'unsent' | 'failed' | null>(null);
  let signingOut = $state(false);
  async function signOut(evenIfUnsent = false) {
    signingOut = true;
    const outcome = await webAuth.signOut(evenIfUnsent);
    signingOut = false;
    // signed out: the app reloads
    signOutStop = outcome === 'signedOut' ? null : outcome;
  }
</script>

{#if store.cfg.onboarding}<OnboardingSteps current={1} />{/if}
<div class="heading"><h1>Gym setup</h1></div>
<p class="note">Tap a gym to name it and check its equipment. New gyms start with everything selected.</p>
<section>
  <div class="heading">
    <h2>Your gyms</h2>
    {#if gyms().length < 3}
      <button class="text" id="addGym" onclick={() => openGymSheet()}><Icon name="plus" size={16} />Add gym</button>
    {/if}
  </div>
  <div class="surface" use:reveal>
    {#each gyms() as g (g.id)}
      <!-- an added gym opens into the list, a removed one folds away -->
      <button class="row" data-gid={g.id} transition:grow onclick={() => openGymSheet(g.id)}>
        <Icon name={g.ic} /><span class="name">
          {g.name}<small>
            {g.eq.length} of {EQALL.length} items{g.eq.includes('db') ? ' · dumbbells to ' + g.db + ' lb' : ''}
          </small>
        </span><Icon name="right" size={17} />
      </button>
    {/each}
  </div>
</section>
<button class="primary" id="setupDone" onclick={() => goTo('week')}>Review schedule <Icon name="arrow" /></button>
{#if authState.signedIn}
  <p class="note account">
    {authState.email || 'Signed in'} ·
    <button class="text" id="signOut" disabled={signingOut} onclick={() => signOut()}>Sign out</button>
  </p>
  <!-- the account's sync, while it isn't keeping up: saves wait on this device -->
  {#if syncProblemMessage()}
    <p class="note refusal syncNote" id="syncNote" role="status" transition:grow>{syncProblemMessage()}</p>
  {/if}
  {#if signOutStop === 'unsent'}
    <p class="note problem signOutAsk" id="signOutAsk" role="alert" transition:grow>
      Some changes are not synced yet. Signing out loses them.<button
        class="text"
        id="signOutAnyway"
        disabled={signingOut}
        onclick={() => signOut(true)}
      >
        Sign out anyway
      </button>
    </p>
  {:else if signOutStop === 'failed'}
    <p class="note problem" id="signOutFailed" role="alert" transition:grow>Could not sign out. Try again.</p>
  {/if}
{/if}
