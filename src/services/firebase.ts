/* The real sync backend: Firebase Auth (Google sign-in) and Firestore, behind SyncBackend.
   cloud.svelte.ts loads this module on demand, so the first screen never waits for the SDK. */
import {initializeApp, type FirebaseOptions} from 'firebase/app';
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  setDoc,
  terminate,
  waitForPendingWrites,
  writeBatch,
} from 'firebase/firestore';
import type {SyncBackend} from './backend.ts';

/** where functions/index.js runs */
const FUNCTIONS_REGION = 'us-central1';

/** emulatorHost: the Mac running the Firebase emulators (ports in firebase.json); null for production */
export function createFirebaseBackend(
  config: FirebaseOptions,
  emulatorHost: string | null,
  pushKey: string,
): SyncBackend {
  const app = initializeApp(config),
    auth = getAuth(app),
    google = new GoogleAuthProvider();
  // else Google silently reuses the account it last signed in, and another can't be chosen
  google.setCustomParameters({prompt: 'select_account'});
  // keeps the plan and logged sets usable without signal, shared across tabs
  const firestore = initializeFirestore(app, {
    localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()}),
  });
  if (emulatorHost) {
    connectAuthEmulator(auth, `http://${emulatorHost}:9099`, {disableWarnings: true});
    connectFirestoreEmulator(firestore, emulatorHost, 8080);
  }
  return {
    get currentUser() {
      return auth.currentUser;
    },
    onAuthStateChanged: (callback) => onAuthStateChanged(auth, callback),
    signInWithPopup: () => signInWithPopup(auth, google),
    signInWithRedirect: () => signInWithRedirect(auth, google),
    getRedirectResult: () => getRedirectResult(auth),
    signOut: () => signOut(auth),
    waitForPendingWrites: () => waitForPendingWrites(firestore),
    clearCache: async () => {
      await terminate(firestore);
      await clearIndexedDbPersistence(firestore);
    },
    // metadata changes too: when the server's copy matches the cache, only the fromCache flag changes, and the app
    // waits for that (ui.serverData) before freezing weeks
    watchCollection: (path, next, fail) =>
      onSnapshot(collection(firestore, path), {includeMetadataChanges: true}, next, fail),
    setDocument: (path, value) => setDoc(doc(firestore, path), value),
    rewriteDocument: (path, sourcePath, rewrite) =>
      runTransaction(firestore, async (transaction) => {
        const source = await transaction.get(doc(firestore, sourcePath)),
          result = rewrite(source.exists() ? source.data() : null);
        if (result === 'delete') transaction.delete(doc(firestore, path));
        else if (result !== 'keep') transaction.set(doc(firestore, path), result.set);
      }),
    getDocument: async (path) => {
      const snapshot = await getDoc(doc(firestore, path));
      return snapshot.exists() ? snapshot.data() : null;
    },
    listDocuments: async (path, newestFirst) =>
      (
        await getDocs(
          newestFirst
            ? query(collection(firestore, path), orderBy(newestFirst.byField, 'desc'), limit(newestFirst.maxDocuments))
            : collection(firestore, path),
        )
      ).docs,
    deleteDocument: (path) => deleteDoc(doc(firestore, path)),
    pushKey,
    // Firebase's callable protocol, by hand: its SDK can't ask for keepalive, and a phone is often locked right after a set
    callServer: async (name, data) => {
      const token = await auth.currentUser?.getIdToken();
      const response = await fetch(`https://${FUNCTIONS_REGION}-${config.projectId}.cloudfunctions.net/${name}`, {
        method: 'POST',
        keepalive: true,
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
        body: JSON.stringify({data}),
      }).catch((error: unknown) => {
        throw Object.assign(new Error('Server unreachable', {cause: error}), {code: 'unavailable'});
      });
      if (!response.ok) throw new Error(`${name}: ${response.status}`);
    },
    writeBatch: (writes) => {
      const batch = writeBatch(firestore);
      writes.forEach((w) =>
        'set' in w ? batch.set(doc(firestore, w.path), w.set) : batch.delete(doc(firestore, w.path)),
      );
      return batch.commit();
    },
  };
}
