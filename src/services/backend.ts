/* The small surface the app needs from its sync backend. firebase.ts implements it with the Firebase SDK;
   test/support/firebase.js implements it in memory as window.firebaseStandIn. */
export interface AuthUser {
  uid: string;
  email?: string | null;
  displayName?: string | null;
}
export interface SnapshotDoc {
  id: string;
  data(): unknown;
}
export interface CollectionSnapshot {
  metadata: {fromCache: boolean};
  docs: SnapshotDoc[];
}
/** a collection read from the highest value of byField down, at most maxDocuments */
export interface NewestFirst {
  byField: string;
  maxDocuments: number;
}
/** one write of a batch: a document set or deleted */
export type BatchWrite = {path: string; set: Record<string, unknown>} | {path: string; delete: true};
/** what a rewritten document becomes: its new value, gone, or left as it is */
export type DocumentRewrite = {set: Record<string, unknown>} | 'delete' | 'keep';
export interface SyncBackend {
  readonly currentUser: AuthUser | null;
  onAuthStateChanged(callback: (user: AuthUser | null) => void): () => void;
  signInWithPopup(): Promise<unknown>;
  signInWithRedirect(): Promise<unknown>;
  getRedirectResult(): Promise<unknown>;
  signOut(): Promise<void>;
  /** resolves once every write made so far reached the server (never, while offline) */
  waitForPendingWrites(): Promise<void>;
  /** deletes this device's cache of the documents (after sign-out); the backend is unusable afterwards */
  clearCache(): Promise<void>;
  watchCollection(
    path: string,
    next: (snapshot: CollectionSnapshot) => void,
    fail: (error: unknown) => void,
  ): () => void;
  /** queued while offline, then sent as it was. The account's documents are stored as {j: JSON}, so Firestore's limits (no nested arrays, no undefined) never bite */
  setDocument(path: string, value: Record<string, unknown>): Promise<void>;
  /** Rewrites a document from what `sourcePath` (itself or another) holds on the server at that moment (null: nothing),
      as one step: `rewrite` runs again if the source changes meanwhile. Never queued: rejects with no connection. */
  rewriteDocument(path: string, sourcePath: string, rewrite: (source: unknown) => DocumentRewrite): Promise<void>;
  /** null when it does not exist; rejects when the rules refuse it */
  getDocument(path: string): Promise<unknown>;
  /** every document of a collection, or with newestFirst only the newest few by a number field */
  listDocuments(path: string, newestFirst?: NewestFirst): Promise<SnapshotDoc[]>;
  deleteDocument(path: string): Promise<void>;
  /** the public key alerts to this device are asked for with ('' while the server sends none) */
  readonly pushKey: string;
  /** Calls one of the server's functions (functions/index.js). Goes on after the app is hidden; rejects with no connection. */
  callServer(name: 'scheduleRestAlert' | 'cancelRestAlert', data: Record<string, unknown>): Promise<void>;
  /** all of them or none; the rules judge each one seeing the others done (getAfter) */
  writeBatch(writes: BatchWrite[]): Promise<void>;
}
declare global {
  interface Window {
    firebaseStandIn?: SyncBackend;
  }
}
