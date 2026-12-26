/* Forma's server: tells a phone that a rest is over. iOS pauses the app once it is hidden, so its own timer can't.
   The app calls scheduleRestAlert as a rest starts and cancelRestAlert when it is skipped or watched to its end
   (src/app/restAlert.ts). Nothing is stored: the phone's address waits inside the task until the rest ends.
   Setup and deploy: README. */
import {initializeApp} from 'firebase-admin/app';
import {getFunctions} from 'firebase-admin/functions';
import {defineSecret} from 'firebase-functions/params';
import {setGlobalOptions} from 'firebase-functions/v2';
import {HttpsError, onCall} from 'firebase-functions/v2/https';
import {onTaskDispatched} from 'firebase-functions/v2/tasks';
import {sendNotification} from 'web-push';
import {readEndsAt, readSubscription, sendRestOver, taskIdOf} from './rest.js';

initializeApp();
// few instances: a runaway caller can't run up a bill
setGlobalOptions({region: 'us-central1', maxInstances: 3, memory: '256MiB'});
const pushPrivateKey = defineSecret('PUSH_PRIVATE_KEY');

const queue = () => getFunctions().taskQueue('sendRestAlert');
function readCall({auth, data}) {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const endsAt = readEndsAt(data, Date.now());
  if (!endsAt) throw new HttpsError('invalid-argument', 'endsAt is not the end of a rest');
  return {endsAt, id: taskIdOf(auth.uid, endsAt)};
}

export const scheduleRestAlert = onCall(async (request) => {
  const {endsAt, id} = readCall(request);
  const subscription = readSubscription(request.data);
  if (!subscription) throw new HttpsError('invalid-argument', 'subscription is not a push subscription');
  await queue().enqueue({subscription, endsAt}, {id, scheduleTime: new Date(endsAt), dispatchDeadlineSeconds: 15});
  return {};
});

export const cancelRestAlert = onCall(async (request) => {
  // one already sent is fine: delete() ignores a task that is gone
  await queue().delete(readCall(request).id);
  return {};
});

export const sendRestAlert = onTaskDispatched(
  {secrets: [pushPrivateKey], retryConfig: {maxAttempts: 3, minBackoffSeconds: 2}},
  async ({data}) => {
    await sendRestOver(data, {
      privateKey: pushPrivateKey.value().trim(),
      send: sendNotification,
      now: Date.now(),
    });
  },
);
