/* What the rest alert's functions (index.js) read and send, kept apart from Firebase so it can be tested alone (rest.test.js). */
import {createECDH, createHash} from 'node:crypto';

/** no programmed rest comes near this (src/model/program.ts LONG_REST_SECONDS) */
const LONGEST_REST_MS = 15 * 60_000;
/** an alert later than this would come in the middle of the next set: it is dropped, here and at the push service */
export const LATEST_MS = 30_000;

/** The push services browsers use, and nothing else: an endpoint comes from a phone, and the server calls it. */
const PUSH_SERVICES = [
  // Safari
  /(^|\.)push\.apple\.com$/,
  // Chrome
  /^fcm\.googleapis\.com$/,
  // Firefox
  /(^|\.)push\.services\.mozilla\.com$/,
];
export function isPushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 1500 || !URL.canParse(value)) return false;
  const {protocol, hostname, port, username, password, href} = new URL(value);
  // written the way it is read, so that what was checked is what is called
  if (protocol !== 'https:' || port || username || password || href !== value) return false;
  return PUSH_SERVICES.some((service) => service.test(hostname));
}

/** When the rest ends, as the app sent it; null when it is no rest. */
export function readEndsAt(data, now) {
  const endsAt = data?.endsAt;
  return Number.isSafeInteger(endsAt) && endsAt > 0 && endsAt <= now + LONGEST_REST_MS ? endsAt : null;
}
/** Where the alert goes, as the browser describes it (PushSubscription.toJSON()); null when it can't be one. */
export function readSubscription(data) {
  const {endpoint, keys} = data?.subscription ?? {};
  if (!isPushEndpoint(endpoint)) return null;
  if (typeof keys?.p256dh !== 'string' || !/^[\w-]{87}$/.test(keys.p256dh)) return null;
  if (typeof keys.auth !== 'string' || !/^[\w-]{22}$/.test(keys.auth)) return null;
  return {endpoint, keys: {p256dh: keys.p256dh, auth: keys.auth}};
}

/** The task of one account's rest: found again to cancel it, and nobody else's can be named. */
export const taskIdOf = (uid, endsAt) => createHash('sha256').update(`${uid}:${endsAt}`).digest('hex');

/** The public half of the key alerts are signed with; the app holds the same one (PUSH_KEY, src/services/cloud.svelte.ts). */
export function publicKeyOf(privateKey) {
  const curve = createECDH('prime256v1');
  curve.setPrivateKey(Buffer.from(privateKey, 'base64url'));
  return curve.getPublicKey().toString('base64url');
}

/** Declarative Web Push: iPhones from iOS 18.4 show it by themselves, older ones through public/sw.js. */
export const REST_OVER = JSON.stringify({
  web_push: 8030,
  notification: {
    title: 'Rest over',
    body: 'Time for your next set.',
    lang: 'en',
    tag: 'rest',
    navigate: 'https://liftforma.com/',
  },
});

/** Sends the alert for a rest that ended at `endsAt`, unless it is too late for it. Throws when a retry may help. */
export async function sendRestOver({subscription, endsAt}, {privateKey, send, now}) {
  const left = Math.floor((endsAt + LATEST_MS - now) / 1000);
  if (left < 1) return 'late';
  try {
    await send(subscription, REST_OVER, {
      TTL: left,
      urgency: 'high',
      timeout: 5000,
      vapidDetails: {subject: 'https://liftforma.com', publicKey: publicKeyOf(privateKey), privateKey},
    });
    return 'sent';
  } catch (error) {
    const status = error?.statusCode;
    // the phone let go of this address (alerts turned off, the app removed); it makes a new one when a rest starts
    if (status === 404 || status === 410) return 'gone';
    // never the error itself: it holds the endpoint, and whoever has that can reach the phone
    const problem = `The push service did not take a rest alert: ${status ?? 'no answer'}`;
    if (status >= 400 && status < 500 && status !== 429) {
      console.error(problem);
      return 'refused';
    }
    // eslint-disable-next-line preserve-caught-error -- it holds the endpoint
    throw new Error(problem);
  }
}
