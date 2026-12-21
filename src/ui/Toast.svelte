<script lang="ts">
  import {onMount} from 'svelte';
  import {hideToast, toastState} from '../lib/feedback.svelte.ts';
  import {animate, EASE} from '../lib/motion.ts';

  let element: HTMLElement;
  let lastSerial = 0,
    lastShown = false;
  // a popover lives in the top layer, so a toast shows above an open sheet (a modal dialog) too. Each new toast
  // re-enters the top layer, above whatever opened since, before it slides in.
  onMount(() => element.showPopover?.());
  $effect.pre(() => {
    const {shown, serial} = toastState;
    // a toast already up is re-raised only when a sheet may have opened over it since
    if (!shown || serial === lastSerial || !element?.showPopover) return;
    if (lastShown && !document.querySelector('dialog[open]')) return;
    element.hidePopover();
    element.showPopover();
    // the hidden style is the transition's starting point
    void element.offsetWidth;
  });
  // a new message (or the same one again) while one shows pops in again
  $effect(() => {
    const {serial, shown} = toastState;
    if (serial !== lastSerial && shown && lastShown)
      animate(
        element,
        [
          {scale: 0.92, opacity: 0.6},
          {scale: 1, opacity: 1},
        ],
        {duration: 340, easing: EASE.spring},
      );
    lastSerial = serial;
    lastShown = shown;
  });
</script>

<div
  id="toast"
  popover="manual"
  role="status"
  class:on={toastState.shown}
  class:act={!!toastState.action}
  bind:this={element}
>
  <span>{toastState.message}</span>{#if toastState.action}{@const action = toastState.action}<button
      id="toastAction"
      tabindex={toastState.shown ? 0 : -1}
      onclick={() => {
        hideToast();
        action.on_action();
      }}
    >
      {action.action_label}
    </button>{/if}
</div>
