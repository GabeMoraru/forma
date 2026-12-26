// A stand-in for the Firebase backend (src/services/firebase.js): same interface, set as window.firebaseStandIn. Use: p.addInitScript(fakeFirebase, seed).
// Accounts and documents live in sessionStorage so they survive reloads. Reads and writes follow firestore.rules
// (the account's own data/users/<uid>/, share/, handles/, handleOf/); seed.readOnly refuses every write.
// seed (applied on the first load only): uid = already signed in, docs = {path: {j: JSON}}.
// seed.authAfter = ms: sign-in state arrives that much later (Firebase still loading).
// seed.serverAfter = ms: the first snapshot comes from the cache (fromCache) and the server's only that much later.
// seed.watchAfter = ms: the first snapshot (cache or server) comes that late (default 10).
// seed.connectFailures = n: the first n connects fail (Firebase failed to load), per page load.
// Like Firestore, a refused write shows in snapshots at once and is rolled back when the server refuses it;
// window.refuseWrites refuses the account's writes from then on, window.writesHang never sends them (offline),
// window.serverUnreachable = true: no connection (rewrites fail as unavailable, queued writes never answer),
// window.writeFromAnotherDevice(path, value) changes the server's copy (undefined: deletes it) past the rules,
// window.signOutError makes sign-out fail, window.readsFail = code makes document reads fail with that code (e.g.
// 'unavailable': no connection). Sign-out's cache clear sets sessionStorage fbCacheCleared.
// seed.pushKey: the server sends rest alerts; window.serverCalls lists the calls to its functions.
// window.serverNow = ms: the server's clock, for cheers (else this page's).
// Google sign-in signs in window.googleAs (an email, new ones get an account); window.popupError makes the popup fail with that code.
export default function fakeFirebase(seed = {}) {
  if (!sessionStorage.getItem('fbSeeded')) {
    sessionStorage.setItem('fbSeeded', '1');
    if (seed.uid) sessionStorage.setItem('fbUser', seed.uid);
    if (seed.docs) sessionStorage.setItem('fbDocs', JSON.stringify(seed.docs));
  }
  const load = (k) => JSON.parse(sessionStorage.getItem(k) || '{}'),
    keep = (k, v) => sessionStorage.setItem(k, JSON.stringify(v));
  const accounts = load('fbAccounts'),
    docs = load('fbDocs'),
    listeners = [],
    subs = [];
  let connectFailures = seed.connectFailures ?? 0;
  let current = sessionStorage.getItem('fbUser')
    ? {uid: sessionStorage.getItem('fbUser'), email: accounts[sessionStorage.getItem('fbUser')]?.email}
    : null;
  const fail = (code) => Promise.reject(Object.assign(new Error(code), {code}));
  const become = (u) => {
    current = u;
    u ? sessionStorage.setItem('fbUser', u.uid) : sessionStorage.removeItem('fbUser');
    listeners.forEach((cb) => setTimeout(() => cb(current), 0));
  };
  const google = () => {
    const email = window.googleAs;
    if (!email) return fail('auth/popup-closed-by-user');
    let uid = Object.keys(accounts).find((k) => accounts[k].email === email);
    if (!uid) {
      uid = 'u' + (Object.keys(accounts).length + 1);
      accounts[uid] = {email};
      keep('fbAccounts', accounts);
    }
    return Promise.resolve(become({uid, email}));
  };
  window.writeFromAnotherDevice = (path, value) => {
    if (value === undefined) delete docs[path];
    else docs[path] = value;
    keep('fbDocs', docs);
    if (!window.serverUnreachable)
      subs.filter(([p]) => p === path.slice(0, path.lastIndexOf('/'))).forEach(([p, next]) => next(snapshot(p)));
  };
  // while the server has not answered (seed.serverAfter), every snapshot, echoes of local writes too, is the cache's
  let offline = false;
  const snapshot = (path, fromCache = offline, view = docs) => ({
    metadata: {fromCache},
    docs: Object.entries(view)
      .filter(([k]) => k.slice(0, k.lastIndexOf('/')) === path)
      .map(([k, v]) => ({id: k.split('/').pop(), data: () => v})),
  });
  window.firebaseStandIn = {
    get currentUser() {
      return current;
    },
    onAuthStateChanged(cb) {
      if (connectFailures-- > 0) throw new Error('Failed to fetch dynamically imported module');
      listeners.push(cb);
      setTimeout(() => cb(current), seed.authAfter ?? 10);
      return () => {};
    },
    signInWithPopup: () => (window.popupError ? fail(window.popupError) : google()),
    // the real one leaves the page and comes back signed in
    signInWithRedirect: () => {
      window.redirected = true;
      return google();
    },
    getRedirectResult: () => Promise.resolve({user: null}),
    signOut: () => (window.signOutError ? fail(window.signOutError) : Promise.resolve(become(null))),
    waitForPendingWrites: () => (window.writesHang ? new Promise(() => {}) : Promise.resolve()),
    clearCache() {
      sessionStorage.setItem('fbCacheCleared', '1');
      return Promise.resolve();
    },
    watchCollection(path, next) {
      if (!path.startsWith('data/users/' + current?.uid)) throw new Error('permission-denied');
      subs.push([path, next]);
      const first = seed.watchAfter ?? 10;
      if (seed.serverAfter) {
        offline = true;
        setTimeout(() => next(snapshot(path, true)), first);
        setTimeout(() => {
          offline = false;
          next(snapshot(path));
        }, seed.serverAfter);
      } else setTimeout(() => next(snapshot(path)), first);
      return () => {};
    },
    setDocument(path, v) {
      const watching = subs.filter(([p]) => p === path.slice(0, path.lastIndexOf('/')));
      if (window.writesHang || window.serverUnreachable) return new Promise(() => {});
      if (seed.readOnly || window.refuseWrites || !mayWrite(path, v, {...docs, [path]: v})) {
        // shown at once, then rolled back when the server refuses it
        watching.forEach(([p, next]) => setTimeout(() => next(snapshot(p, offline, {...docs, [path]: v})), 5));
        return new Promise((_, reject) =>
          setTimeout(() => {
            watching.forEach(([p, next]) => next(snapshot(p)));
            reject(Object.assign(new Error('permission-denied'), {code: 'permission-denied'}));
          }, 20),
        );
      }
      if (
        (path.startsWith('data/users/') || /^share\/[^/]+$/.test(path)) &&
        (Object.keys(v).join() !== 'j' || typeof v.j !== 'string')
      )
        return fail('invalid-shape');
      docs[path] = v;
      keep('fbDocs', docs);
      watching.forEach(([p, next]) => setTimeout(() => next(snapshot(p)), 10));
      return Promise.resolve();
    },
    // a transaction: from what the server holds, never queued
    rewriteDocument(path, sourcePath, rewrite) {
      if (window.serverUnreachable) return fail('unavailable');
      if (window.writesHang) return new Promise(() => {});
      return Promise.resolve().then(() => {
        const result = rewrite(structuredClone(docs[sourcePath] ?? null));
        if (result === 'keep') return;
        return result === 'delete' ? this.deleteDocument(path) : this.setDocument(path, result.set);
      });
    },
    getDocument(path) {
      if (window.readsFail) return fail(window.readsFail);
      if (!mayRead(path)) return fail('permission-denied');
      return Promise.resolve(docs[path] ?? null);
    },
    listDocuments(path, newestFirst) {
      if (!current || !new RegExp(`^share/${current.uid}/(friends|cheers|requests)$`).test(path))
        return fail('permission-denied');
      const all = snapshot(path).docs;
      if (!newestFirst) return Promise.resolve(all);
      const value = (d) => d.data()[newestFirst.byField];
      return Promise.resolve(all.sort((a, b) => value(b) - value(a)).slice(0, newestFirst.maxDocuments));
    },
    deleteDocument(path) {
      if (window.writesHang) return new Promise(() => {});
      if (!mayDelete(path)) return fail('permission-denied');
      delete docs[path];
      keep('fbDocs', docs);
      subs
        .filter(([p]) => p === path.slice(0, path.lastIndexOf('/')))
        .forEach(([p, next]) => setTimeout(() => next(snapshot(p)), 10));
      return Promise.resolve();
    },
    pushKey: seed.pushKey ?? '',
    callServer(name, data) {
      if (window.serverUnreachable) return fail('unavailable');
      (window.serverCalls ??= []).push({name, ...data});
      return Promise.resolve();
    },
    // all or none; each write is judged seeing the batch done (the rules' getAfter), reads see the state before
    writeBatch(writes) {
      if (seed.readOnly) return fail('permission-denied');
      const after = {...docs};
      writes.forEach((w) => ('set' in w ? (after[w.path] = w.set) : delete after[w.path]));
      if (!writes.every((w) => ('set' in w ? mayWrite(w.path, w.set, after) : mayDelete(w.path, after))))
        return fail('permission-denied');
      writes.forEach((w) => ('set' in w ? (docs[w.path] = w.set) : delete docs[w.path]));
      keep('fbDocs', docs);
      return Promise.resolve();
    },
  };
  // firestore.rules, in short (same checks, same limits)
  const keysOnly = (v, keys) => Object.keys(v).every((k) => keys.includes(k));
  const shortText = (x, max) => typeof x === 'string' && x.length > 0 && x.length <= max;
  // a friend's own name on your list: their username, or (none held) one that is nobody's and not the app's
  const ownName = (name, uid) =>
    docs['handles/' + name]
      ? docs['handles/' + name].uid === uid
      : !docs['handleOf/' + uid] && !/forma|admin|support|official/i.test(name);
  const isInt = (x) => Number.isInteger(x);
  const liveRequest = (to, from) => docs[`share/${to}/requests/${from}`]?.at > Date.now() - 30 * 864e5;
  function isFriend(owner) {
    return !!docs[`share/${owner}/friends/${current?.uid}`];
  }
  function mayRead(path) {
    const me = current?.uid;
    if (!me) return false;
    if (path.startsWith('data/users/' + me + '/') || path.startsWith('handles/')) return true;
    if (path === 'handleOf/' + me || path.startsWith(`share/${me}/blocked/`)) return true;
    const shared = /^share\/([^/]+)$/.exec(path);
    if (shared) return shared[1] === me || isFriend(shared[1]);
    const pair = /^share\/([^/]+)\/(friends|requests)\/([^/]+)$/.exec(path);
    return !!pair && (pair[1] === me || pair[3] === me);
  }
  function mayWrite(path, v, after) {
    const me = current?.uid;
    if (!me) return false;
    if (path.startsWith('data/users/' + me + '/')) return path.length - ('data/users/' + me + '/').length <= 64;
    if (path === 'share/' + me) return typeof v.j === 'string' && v.j.length < 20000;
    const handle = /^handles\/(.+)$/.exec(path);
    if (handle)
      return (
        /^[a-z][a-z0-9_]{2,19}$/.test(handle[1]) &&
        !['forma', 'liftforma', 'admin', 'support', 'official'].includes(handle[1]) &&
        (!docs[path] || docs[path].uid === me) &&
        keysOnly(v, ['uid', 'name']) &&
        v.uid === me &&
        shortText(v.name, 40) &&
        after['handleOf/' + me]?.handle === handle[1]
      );
    if (path === 'handleOf/' + me)
      return (
        keysOnly(v, ['handle']) &&
        after['handles/' + v.handle]?.uid === me &&
        (!docs[path] || docs[path].handle === v.handle || !after['handles/' + docs[path].handle])
      );
    const blocked = /^share\/([^/]+)\/blocked\/([^/]+)$/.exec(path);
    if (blocked) return blocked[1] === me && blocked[2] !== me && keysOnly(v, ['at']) && isInt(v.at);
    const friend = /^share\/([^/]+)\/friends\/([^/]+)$/.exec(path);
    if (friend) {
      const [, owner, who] = friend;
      return (
        !docs[path] &&
        owner !== who &&
        keysOnly(v, ['name', 'since']) &&
        shortText(v.name, 40) &&
        isInt(v.since) &&
        ((owner === me && liveRequest(owner, who)) || (who === me && liveRequest(who, owner) && ownName(v.name, me)))
      );
    }
    const request = /^share\/([^/]+)\/requests\/([^/]+)$/.exec(path);
    if (request)
      return (
        request[2] === me &&
        request[1] !== me &&
        !!docs['share/' + request[1]] &&
        !docs[`share/${request[1]}/blocked/${me}`] &&
        keysOnly(v, ['name', 'handle', 'at']) &&
        shortText(v.name, 40) &&
        docs['handles/' + v.handle]?.uid === me &&
        docs['handles/' + v.handle].name === v.name &&
        isInt(v.at) &&
        v.at <= Date.now() + 864e5
      );
    const cheer = /^share\/([^/]+)\/cheers\/([^/]+)$/.exec(path);
    if (cheer)
      return (
        !docs[path] &&
        v.from === me &&
        cheer[2] === me + '_' + v.session &&
        isFriend(cheer[1]) &&
        keysOnly(v, ['from', 'name', 'session', 'label', 'at']) &&
        shortText(v.name, 40) &&
        /^s_\d{4}-\d{2}-\d{2}_(UA|LA|UB|LB)$/.test(v.session) &&
        shortText(v.label, 40) &&
        isInt(v.at) &&
        v.at <= (window.serverNow ?? Date.now()) + 5 * 60e3
      );
    return false;
  }
  function mayDelete(path, after = docs) {
    const me = current?.uid;
    if (!me) return false;
    // the account's own documents (firestore.rules: read, delete)
    if (path.startsWith(`data/users/${me}/`)) return !seed.readOnly && !window.refuseWrites;
    if (path === 'share/' + me || /^share\/[^/]+\/(cheers|blocked)\//.test(path)) return path.split('/')[1] === me;
    if (path.startsWith('handles/'))
      return docs[path]?.uid === me && after['handleOf/' + me]?.handle !== path.slice('handles/'.length);
    const pair = /^share\/([^/]+)\/(friends|requests)\/([^/]+)$/.exec(path);
    return !!pair && (pair[1] === me || pair[3] === me);
  }
}
