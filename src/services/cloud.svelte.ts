/* Where data syncs: Google sign-in and Firestore, under data/users/<uid>/<doc>.
   Firestore rules (firestore.rules) let each account read and write only its own path. */
import {errorCode, within} from '../lib/errors.ts';
import {isHomeScreenApp} from '../lib/platform.ts';
import {clearLocal, sendsSettled, unsentToAccount, type RemoteRewriter} from '../model/store.svelte.ts';
import type {AuthUser, SyncBackend} from './backend.ts';

// The web app's Firebase config. Not a secret: the rules decide who reads what.
// Empty: the web version has no sign-in and saves on the device only.
const FIREBASE = {
  apiKey: 'AIzaSyBvIu7s-J8DkClN4vK_gA4V5C2RCFOrbYc',
  authDomain: 'liftforma.com',
  projectId: 'forma-44da8',
  appId: '1:1085582015154:web:e41f6ff849fd44f55de7ab',
};
// The public half of the key that signs rest alerts (README, "Rest alerts"). Not a secret.
// Empty: the server isn't set up, and nothing offers alerts.
const PUSH_KEY = 'BOWHZKzqwX_1_GwmjsoHyjOxTuWY6-EOfDSPJ4HUCSL0dGk4mQc0c6sc0l4uxbotk9hWlhZ3wV8iHnEhN-bTBSw';
// The dev server opened over the Wi-Fi (http://<mac>.local:5173, the live preview): the Firebase emulators on that Mac,
// under a demo- project, so it can never reach production.
const EMULATOR_HOST = import.meta.env.DEV && location.hostname.endsWith('.local') ? location.hostname : null;
/** who is signed in; signedOut: show the sign-in screen */
export const authState = $state({
  signedOut: false,
  signedIn: false,
  email: null as string | null,
  uid: null as string | null,
  /** the Google account's first name, the default name friends see */
  firstName: '',
  /** why a redirect sign-in failed (it only reports back on the next launch): the sign-in screen shows it */
  redirectSignInProblem: '',
});
let backend: SyncBackend | null = null;

/** the web app with Firebase set up (a test may supply window.firebaseStandIn) */
export const onWeb = () =>
  !!(
    window.firebaseStandIn ||
    (FIREBASE.apiKey && /(^|\.)(liftforma\.com|github\.io|localhost)$/.test(location.hostname)) ||
    EMULATOR_HOST
  );

/** the backend once signed in, for documents outside the account's own (services/social.ts) */
export const signedInBackend = (): SyncBackend | null => (authState.signedIn ? backend : null);

/** documents under the signed-in account, already decoded */
export interface AccountDocs {
  uid: string;
  /** each document as its JSON text, so unchanged ones are skipped without parsing */
  watch(next: (docs: {id: string; json: string}[], fromCache: boolean) => void, fail: (error: unknown) => void): void;
  /** queued while offline: only for a document nothing else writes */
  write(docId: string, value: unknown): Promise<void>;
  rewrite: RemoteRewriter;
}
const ACCOUNT_KEY = 'wp1u';
/** the account the device copy belongs to (the last one signed in here), if any */
export function deviceAccount(): string | null {
  try {
    return localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
}
/** Firebase could not start (its code failed to load: an offline launch). Connecting again later may work. */
export class BackendUnavailable extends Error {
  constructor(cause: unknown) {
    super('Sync backend unavailable', {cause});
    this.name = 'BackendUnavailable';
  }
}
// loaded once; a failed load (offline launch) is tried again on the next connect
let backendLoading: Promise<SyncBackend> | null = null;
const loadBackend = (): Promise<SyncBackend> =>
  window.firebaseStandIn
    ? Promise.resolve(window.firebaseStandIn)
    : (backendLoading ??= import('./firebase.ts')
        .then(({createFirebaseBackend}) =>
          EMULATOR_HOST
            ? createFirebaseBackend({...FIREBASE, projectId: 'demo-forma'}, EMULATOR_HOST, '')
            : createFirebaseBackend(FIREBASE, null, PUSH_KEY),
        )
        .catch((error: unknown) => {
          backendLoading = null;
          throw new BackendUnavailable(error);
        }));
/** Signs in (waiting on the sign-in screen if needed); null when this device has no sync. Rejects with
    BackendUnavailable when Firebase fails to start: call it again later. Any other rejection is a bug. */
export async function cloudConnect(onSignedIn: (sameAccount: boolean) => void): Promise<AccountDocs | null> {
  if (!onWeb()) return null;
  const sync = (backend = await loadBackend());
  // a failed redirect sign-in (the popup fallback) only reports back here
  sync.getRedirectResult().catch((e) => {
    authState.redirectSignInProblem = authError(e);
  });
  const user = await new Promise<AuthUser>((done, fail) => {
    let got = false;
    try {
      sync.onAuthStateChanged((u) => {
        if (got) return;
        if (u) {
          got = true;
          done(u);
        } else authState.signedOut = true;
      });
    } catch (error) {
      // Auth could not start listening: as unavailable as a failed load
      fail(new BackendUnavailable(error));
    }
  });
  authState.signedOut = false;
  authState.signedIn = true;
  authState.email = user.email || null;
  authState.uid = user.uid;
  // never the email: friends would see the address's handle
  authState.firstName = (user.displayName || '').trim().split(/\s+/)[0];
  // the device copy belongs to one account: another account's starts empty
  let sameAccount = false;
  try {
    sameAccount = localStorage.getItem(ACCOUNT_KEY) === user.uid;
    if (!sameAccount) {
      clearLocal();
      localStorage.setItem(ACCOUNT_KEY, user.uid);
    }
  } catch {
    // no storage: nothing to keep apart
  }
  onSignedIn(sameAccount);
  const path = 'data/users/' + user.uid;
  const jsonOf = (raw: unknown) => {
    const j = (raw as {j?: unknown} | undefined)?.j;
    return typeof j === 'string' ? j : JSON.stringify(raw);
  };
  return {
    uid: user.uid,
    watch: (next, fail) =>
      sync.watchCollection(
        path,
        (q) =>
          next(
            q.docs.map((d) => ({id: d.id, json: jsonOf(d.data())})),
            !!q.metadata?.fromCache,
          ),
        fail,
      ),
    write: (docId, value) => sync.setDocument(path + '/' + docId, {j: JSON.stringify(value)}),
    // given up on after a while, it may still land: harmless, as the rewrite reads this device's data when it runs
    rewrite: (docId, rewrite) =>
      within(
        sync.rewriteDocument(path + '/' + docId, path + '/' + docId, (raw) => {
          const result = rewrite(raw ? (JSON.parse(jsonOf(raw)) as unknown) : undefined);
          return typeof result === 'string' ? result : {set: {j: JSON.stringify(result.set)}};
        }),
      ),
  };
}
// sign-in screen actions; each resolves to an error message, or '' when done
const authError = (e: unknown) =>
  (
    ({
      'auth/network-request-failed': 'No connection. Try again.',
      'auth/too-many-requests': 'Too many tries. Wait a minute.',
      'auth/user-disabled': 'This account is disabled.',
      'auth/unauthorized-domain': 'Sign-in is not set up for this site.',
      'auth/popup-closed-by-user': '',
      'auth/cancelled-popup-request': '',
      'auth/user-cancelled': '',
    }) as Record<string, string>
  )[errorCode(e)] ?? 'Could not sign in. Try again.';
export const webAuth = {
  /** popups may be refused (always on a Home Screen app): sign in by leaving the page instead */
  google(): Promise<string> {
    const sync = backend as SyncBackend;
    if (isHomeScreenApp()) return sync.signInWithRedirect().then(() => '', authError);
    return sync
      .signInWithPopup()
      .catch((e) =>
        /popup-blocked|operation-not-supported/.test(errorCode(e)) ? sync.signInWithRedirect() : Promise.reject(e),
      )
      .then(() => '', authError);
  },
  /** The device copy and the cached documents go with the account, and the app reloads. Changes not yet sent are asked
      about first: 'unsent' (call again with evenIfUnsent to sign out anyway); 'failed' when it could not sign out. */
  async signOut(evenIfUnsent = false): Promise<'unsent' | 'failed' | 'signedOut'> {
    const sync = backend;
    if (!sync) return 'failed';
    if (!evenIfUnsent) {
      // offline, writes wait: give them a moment to go
      const sent = await Promise.race([
        Promise.all([sync.waitForPendingWrites(), sendsSettled()]).then(() => true),
        new Promise<boolean>((done) => setTimeout(() => done(false), 3000)),
      ]);
      if (!sent || unsentToAccount()) return 'unsent';
    }
    try {
      await sync.signOut();
    } catch {
      return 'failed';
    }
    // Firestore's own cache of this account's documents, so the next account on this device can't read them
    await sync
      .clearCache()
      .catch((error: unknown) =>
        console.error(
          'Could not clear Firestore’s cache after sign-out: the last account’s documents may remain',
          error,
        ),
      );
    clearLocal();
    try {
      localStorage.removeItem(ACCOUNT_KEY);
    } catch {
      // nothing to clear
    }
    location.reload();
    return 'signedOut';
  },
};
