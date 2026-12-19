/* Where data syncs: Google sign-in and Firestore, under data/users/<uid>/<doc>.
   Firestore rules (firestore.rules) let each account read and write only its own path. */
import {toast} from '../lib/feedback.svelte.ts';
import {clearLocal} from '../model/store.svelte.ts';
import type {AuthUser, SyncBackend} from './backend.ts';

// The web app's Firebase config. Not a secret: the rules decide who reads what.
// Empty: the web version has no sign-in and saves on the device only.
const FIREBASE = {
  apiKey: 'AIzaSyBvIu7s-J8DkClN4vK_gA4V5C2RCFOrbYc',
  authDomain: 'liftforma.com',
  projectId: 'forma-44da8',
  appId: '1:1085582015154:web:e41f6ff849fd44f55de7ab',
};
// The dev server opened over the Wi-Fi (http://<mac>.local:5173, the live preview): the Firebase emulators on that Mac,
// under a demo- project, so it can never reach production.
const EMULATOR_HOST = import.meta.env.DEV && location.hostname.endsWith('.local') ? location.hostname : null;
/** signedOut: show the sign-in screen */
export const account = $state({
  signedOut: false,
  signedIn: false,
  email: null as string | null,
  uid: null as string | null,
  /** the Google account's first name, the default name friends see */
  firstName: '',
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
export const signedInBackend = (): SyncBackend | null => (account.signedIn ? backend : null);

/** documents under the signed-in account, already decoded */
export interface AccountDocs {
  uid: string;
  watch(next: (docs: {id: string; value: unknown}[], fromCache: boolean) => void, fail: () => void): void;
  write(docId: string, value: unknown): Promise<void>;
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
/** Signs in (waiting on the sign-in screen if needed); null when this device has no sync. */
export async function cloudConnect(onSignedIn: (sameAccount: boolean) => void): Promise<AccountDocs | null> {
  if (!onWeb()) return null;
  const sync = (backend =
    window.firebaseStandIn ||
    (await import('./firebase.ts')).createFirebaseBackend(
      EMULATOR_HOST ? {...FIREBASE, projectId: 'demo-forma'} : FIREBASE,
      EMULATOR_HOST,
    ));
  // a failed redirect sign-in (the popup fallback) only reports back here
  sync.getRedirectResult().catch((e) => {
    const m = authError(e);
    if (m) toast(m);
  });
  const user = await new Promise<AuthUser>((done) => {
    let got = false;
    sync.onAuthStateChanged((u) => {
      if (got) return;
      if (u) {
        got = true;
        done(u);
      } else account.signedOut = true;
    });
  });
  account.signedOut = false;
  account.signedIn = true;
  account.email = user.email || null;
  account.uid = user.uid;
  // never the email: friends would see the address's handle
  account.firstName = (user.displayName || '').trim().split(/\s+/)[0];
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
  const decode = (raw: unknown) => {
    const j = (raw as {j?: unknown} | undefined)?.j;
    return typeof j === 'string' ? JSON.parse(j) : raw;
  };
  return {
    uid: user.uid,
    watch: (next, fail) =>
      sync.watchCollection(
        path,
        (q) =>
          next(
            q.docs.map((d) => ({id: d.id, value: decode(d.data())})),
            !!q.metadata?.fromCache,
          ),
        fail,
      ),
    write: (docId, value) => sync.setDocument(path + '/' + docId, {j: JSON.stringify(value)}),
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
  )[(e as {code?: string})?.code ?? ''] ?? 'Could not sign in. Try again.';
const errorCode = (e: unknown) => String((e as {code?: string})?.code ?? '');
export const webAuth = {
  /** home-screen apps (iOS) may refuse popups: sign in by leaving the page instead */
  google(): Promise<string> {
    const sync = backend as SyncBackend;
    return sync
      .signInWithPopup()
      .catch((e) =>
        /popup-blocked|operation-not-supported/.test(errorCode(e)) ? sync.signInWithRedirect() : Promise.reject(e),
      )
      .then(() => '', authError);
  },
  /** the device copy goes with the account */
  async signOut() {
    await backend?.signOut();
    clearLocal();
    try {
      localStorage.removeItem(ACCOUNT_KEY);
    } catch {
      // nothing to clear
    }
    location.reload();
  },
};
