/* The alert when a rest ends while Forma is hidden. iOS pauses a hidden app, timers included, so the server sends it
   (functions/index.js): asked as the rest starts, called off when the rest is skipped or watched to its end. The
   countdown never waits on any of this: with no connection there is just no alert. */
import {reportUnlessConnectionError, within} from '../lib/errors.ts';
import {signedInBackend} from '../services/cloud.svelte.ts';

/** this device wants alerts; kept on it alone, whoever signs in */
const WANTED_KEY = 'formaRestAlerts';
/** Forma open this long before the end shows it itself: the alert is called off, with time for that to reach the server */
const CALL_OFF_MS = 5000;

/** Alerts can be offered here: the server sends them, and this is a browser that gets them (an iPhone: only from the
    Home Screen icon, iOS 16.4 and up). */
export const canHaveRestAlerts = (): boolean =>
  !!signedInBackend()?.pushKey && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function restAlertsOn(): boolean {
  try {
    return canHaveRestAlerts() && Notification.permission === 'granted' && !!localStorage.getItem(WANTED_KEY);
  } catch {
    return false;
  }
}

/** Turns alerts on or off, from a tap (iOS asks only then). Returns why it can't, '' when it did. */
export async function setRestAlerts(on: boolean): Promise<string> {
  try {
    if (!on) {
      cancelRestAlert();
      localStorage.removeItem(WANTED_KEY);
      return '';
    }
    // first, before any other wait: iOS asks only right in the tap, and only once
    const permission = await Notification.requestPermission();
    if (permission === 'denied') return 'Notifications are off for Forma. Turn them on in iPhone Settings.';
    if (permission !== 'granted') return 'Allow notifications to get alerts.';
    await subscription();
    localStorage.setItem(WANTED_KEY, '1');
    return '';
  } catch (error) {
    console.error('Rest alerts could not be turned on', error);
    return 'Could not turn on alerts. Try again.';
  }
}

/** This device's address for alerts. Made again when it is gone: iOS drops one without a word. */
async function subscription(): Promise<PushSubscriptionJSON> {
  const {pushManager} = await navigator.serviceWorker.ready,
    applicationServerKey = signedInBackend()?.pushKey;
  const existing = await pushManager.getSubscription();
  return (existing ?? (await pushManager.subscribe({userVisibleOnly: true, applicationServerKey}))).toJSON();
}

/** the end of the rest an alert was last asked for; calls go one after another, so a cancel never overtakes its rest */
let calls: Promise<unknown> = Promise.resolve();
let callOffTimer: ReturnType<typeof setTimeout> | undefined;
function call(whatFailed: string, work: () => Promise<unknown> | undefined) {
  calls = calls
    .then(() => within(Promise.resolve(work())))
    .catch((error: unknown) => reportUnlessConnectionError(whatFailed, error));
}

let alertAt: number | null = null;
/** A rest started: its alert is asked for. */
export function scheduleRestAlert(endsAt: number) {
  if (!restAlertsOn()) return;
  alertAt = endsAt;
  call('Rest alert not scheduled', async () => {
    // skipped meanwhile
    if (alertAt !== endsAt) return;
    await signedInBackend()?.callServer('scheduleRestAlert', {endsAt, subscription: await subscription()});
  });
  callOffWhileOpen(endsAt);
}
/** Forma is open on a running rest (it started, or the app came back to it, even after iOS closed it): the alert is
    called off just before the end if Forma is still in front then. */
export function callOffWhileOpen(endsAt: number) {
  clearTimeout(callOffTimer);
  // whether alerts are on is asked when it is called off: after a launch the account signs in later than the rest is back
  alertAt = endsAt;
  callOffTimer = setTimeout(
    () => document.visibilityState === 'visible' && cancelRestAlert(),
    Math.max(0, endsAt - Date.now() - CALL_OFF_MS),
  );
}
/** The rest was skipped, taken back or watched: no alert. */
export function cancelRestAlert() {
  clearTimeout(callOffTimer);
  const endsAt = alertAt;
  alertAt = null;
  if (endsAt && endsAt > Date.now() && restAlertsOn())
    call('Rest alert not called off', () => signedInBackend()?.callServer('cancelRestAlert', {endsAt}));
}

/** Back in Forma: an alert still on the lock screen has been answered. */
export async function clearShownAlerts() {
  if (!restAlertsOn()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  for (const shown of (await registration?.getNotifications({tag: 'rest'})) ?? []) shown.close();
}
