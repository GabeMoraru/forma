<script lang="ts">
  import {goTo} from '../../app/navigation.ts';
  import {EQALL} from '../../model/catalog.ts';
  import {gyms, saveCfg, store} from '../../model/store.svelte.ts';
  import {authState, webAuth} from '../../app/auth.ts';
  import {canHaveRestAlerts, restAlertsOn, setRestAlerts} from '../../app/restAlert.ts';
  import Icon from '../Icon.svelte';
  import {grow, popIn, reveal} from '../motion.ts';
  import OnboardingSteps from '../parts/OnboardingSteps.svelte';
  import Switch from '../parts/Switch.svelte';
  import {openGymSheet} from '../sheets/gym.ts';
  import {canAddToHomeScreen, openHomeScreenGuide} from '../sheets/homeScreen.ts';
  import {syncProblemMessage} from '../../app/sync.svelte.ts';

  // always: in Safari it is the way to add Forma; anywhere else (the Home Screen app, a desktop) the demo watched again
  const homeScreenGuideLabel = canAddToHomeScreen() ? 'Add to Home Screen' : 'Home Screen guide';
  // first run, one gym: does it have everything, or which equipment
  const firstGym = $derived(store.cfg.onboarding && gyms().length === 1 ? gyms()[0] : undefined);
  const hasEverything = $derived(firstGym?.eq.length === EQALL.length);

  let alertsOn = $state(restAlertsOn());
  let alertsBusy = $state(false);
  let alertsProblem = $state('');
  async function switchAlerts() {
    alertsBusy = true;
    alertsProblem = await setRestAlerts(!alertsOn);
    alertsOn = restAlertsOn();
    alertsBusy = false;
  }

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
{#if firstGym}
  <div class="heading"><h1>Your gym</h1></div>
  <p class="note">Forma plans only what your gym can do.</p>
  <section class="gymChoices" use:reveal>
    <button
      class="surface gymChoice"
      id="fullGym"
      aria-pressed={hasEverything}
      onclick={() => {
        firstGym.eq = [...EQALL];
        void saveCfg();
      }}
    >
      <Icon name="work" /><span class="name">Full gym<small>Racks, cables and machines</small></span>
      {#if hasEverything}<i in:popIn><Icon name="check" size={15} /></i>{/if}
    </button>
    <button
      class="surface gymChoice"
      data-gid={firstGym.id}
      aria-pressed={!hasEverything}
      onclick={() => openGymSheet(firstGym.id)}
    >
      <Icon name="list" /><span class="name">
        I’ll pick my equipment<small>
          {hasEverything ? 'Home gym, or a small one' : `${firstGym.eq.length} of ${EQALL.length} items`}
        </small>
      </span>
      {#if hasEverything}<Icon name="right" size={17} />{:else}<i in:popIn><Icon name="check" size={15} /></i>{/if}
    </button>
    <p class="note">Machine taken or missing? Swap it during a workout.</p>
  </section>
{:else}
  <div class="heading">
    <h1>Gyms</h1>
    {#if gyms().length < 3}
      <button class="text" id="addGym" onclick={() => openGymSheet()}><Icon name="plus" size={16} />Add gym</button>
    {/if}
  </div>
  <p class="note">Tap a gym to rename it or change its equipment.</p>
  <section>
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
{/if}
{#if !store.cfg.onboarding}
  <!-- the Home Screen guide from the welcome, again -->
  <div class="surface homeScreenOffer">
    <button class="row" id="homeScreenGuide" onclick={openHomeScreenGuide}>
      <span class="guideNum" aria-hidden="true"><Icon name="share" size={17} /></span>
      <span class="name">{homeScreenGuideLabel}<small>Full screen, like an app</small></span>
      <Icon name="right" size={17} />
    </button>
  </div>
{/if}
{#if authState.signedIn && !store.cfg.onboarding && canHaveRestAlerts()}
  <div class="surface restAlerts">
    <Switch
      id="restAlerts"
      on={alertsOn}
      label="Rest alerts"
      detail="When rest ends and Forma isn’t open"
      disabled={alertsBusy}
      onchange={switchAlerts}
    />
  </div>
  {#if alertsProblem}
    <p class="note problem" id="restAlertsProblem" role="alert" transition:grow>{alertsProblem}</p>
  {/if}
{/if}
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
{#if store.cfg.onboarding}
  <div class="obNext">
    <button
      class="primary"
      id="setupDone"
      onclick={() => {
        void saveCfg();
        goTo('week');
      }}
    >
      Next: your week <Icon name="arrow" />
    </button>
  </div>
{/if}
