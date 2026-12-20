<script lang="ts">
  import {goTo} from '../../app/navigation.ts';
  import {EQALL} from '../../model/catalog.ts';
  import {gyms, store} from '../../model/store.svelte.ts';
  import {account, webAuth} from '../../services/cloud.svelte.ts';
  import Icon from '../Icon.svelte';
  import {grow, reveal} from '../motion.ts';
  import OnboardingSteps from '../parts/OnboardingSteps.svelte';
  import {openGymSheet} from '../sheets/gym.ts';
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
{#if account.signedIn}
  <p class="note account">
    {account.email || 'Signed in'} ·
    <button class="text" id="signOut" onclick={() => webAuth.signOut()}>Sign out</button>
  </p>
{/if}
