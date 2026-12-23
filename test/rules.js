// firestore.rules itself, against the Firestore emulator (test/support/firebase.js only mirrors it).
// Run: npm run test:rules (starts an emulator), or with FIRESTORE_EMULATOR_HOST set to a running one.
// Skipped when no emulator is set, so `npm test` and CI pass without Java.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) {
  console.log('skip rules (no FIRESTORE_EMULATOR_HOST)');
  process.exit(0);
}
// a project of its own, so a running emulator's other data is never touched
const PROJECT = 'demo-rulescheck',
  base = `http://${host}`,
  documents = `${base}/v1/projects/${PROJECT}/databases/(default)/documents`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
// the emulator takes unsigned tokens
const token = (uid) =>
  b64({alg: 'none', typ: 'JWT'}) +
  '.' +
  b64({
    sub: uid,
    user_id: uid,
    aud: PROJECT,
    iss: 'https://securetoken.google.com/' + PROJECT,
    iat: 1,
    exp: 9999999999,
    auth_time: 1,
    firebase: {sign_in_provider: 'google.com'},
  }) +
  '.';
const fields = (o) =>
  Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? {integerValue: String(v)} : {stringValue: v}]),
  );
const headers = (uid) => ({Authorization: 'Bearer ' + token(uid), 'Content-Type': 'application/json'});
/** true when the rules allow it */
const write = async (uid, path, data) =>
  (
    await fetch(`${documents}/${path}`, {
      method: 'PATCH',
      headers: headers(uid),
      body: JSON.stringify({fields: fields(data)}),
    })
  ).ok;
/** writes past the rules (the emulator's owner token), for data from before a rule */
const seed = async (path, data) =>
  (
    await fetch(`${documents}/${path}`, {
      method: 'PATCH',
      headers: {Authorization: 'Bearer owner', 'Content-Type': 'application/json'},
      body: JSON.stringify({fields: fields(data)}),
    })
  ).ok;
const read = async (uid, path) => (await fetch(`${documents}/${path}`, {headers: headers(uid)})).status !== 403;
const remove = async (uid, path) => (await fetch(`${documents}/${path}`, {method: 'DELETE', headers: headers(uid)})).ok;
/** a batch: [path, data] sets, [path] deletes */
const batch = async (uid, writes) =>
  (
    await fetch(`${documents}:commit`, {
      method: 'POST',
      headers: headers(uid),
      body: JSON.stringify({
        writes: writes.map(([path, data]) => {
          const name = `projects/${PROJECT}/databases/(default)/documents/${path}`;
          return data ? {update: {name, fields: fields(data)}} : {delete: name};
        }),
      }),
    })
  ).ok;
/** true when the rules allow reading a collection's newest documents by a field (src/services/social.ts listCheers) */
const newest = async (uid, parent, collectionId, field) =>
  (
    await fetch(`${documents}/${parent}:runQuery`, {
      method: 'POST',
      headers: headers(uid),
      body: JSON.stringify({
        structuredQuery: {
          from: [{collectionId}],
          orderBy: [{field: {fieldPath: field}, direction: 'DESCENDING'}],
          limit: 50,
        },
      }),
    })
  ).ok;
const claim = (uid, handle, name, old) =>
  batch(uid, [[`handles/${handle}`, {uid, name}], [`handleOf/${uid}`, {handle}], ...(old ? [[`handles/${old}`]] : [])]);

const loaded = await fetch(`${base}/emulator/v1/projects/${PROJECT}:securityRules`, {
  method: 'PUT',
  body: JSON.stringify({rules: {files: [{name: 'firestore.rules', content: readFileSync('firestore.rules', 'utf8')}]}}),
});
assert(loaded.ok, 'rules load: ' + (await loaded.text()));
await fetch(`${base}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {method: 'DELETE'});

const now = Date.now(),
  request = (name, handle, at = now) => ({name, handle, at});
const cases = [
  // usernames: one per account, never someone else's
  ['ana claims a username', () => claim('ana', 'ana', 'Ana'), true],
  ['bea takes it', () => claim('bea', 'ana', 'Bea'), false],
  ['a username alone, without handleOf', () => write('bea', 'handles/bea', {uid: 'bea', name: 'Bea'}), false],
  [
    'a username for another account',
    () => claim('bea', 'zed', 'X').then(() => write('bea', 'handles/zed2', {uid: 'ana', name: 'X'})),
    false,
  ],
  ['not a username', () => claim('bea', '9ab', 'Bea'), false],
  ['bea claims hers', () => claim('bea', 'bea', 'Bea', 'zed'), true],
  ['a second username, keeping the first', () => claim('bea', 'bea2', 'Bea'), false],
  ['looked up by name', () => read('bea', 'handles/ana'), true],
  ['listing usernames', () => read('bea', 'handles'), false],
  ['someone else’s handleOf', () => read('bea', 'handleOf/ana'), false],
  ['a reserved username', () => claim('cy', 'admin', 'Cy'), false],
  ['the app’s name', () => claim('dee', 'forma', 'Dee'), false],
  [
    'a reserved username held from before stays its holder’s',
    () =>
      seed('handles/support', {uid: 'eve', name: 'Eve'})
        .then(() => seed('handleOf/eve', {handle: 'support'}))
        .then(() => write('eve', 'handles/support', {uid: 'eve', name: 'support'})),
    true,
  ],
  // an older username's stored name becomes the username (src/services/social.ts tidyHandleName)
  ['ana’s username takes its own name', () => write('ana', 'handles/ana', {uid: 'ana', name: 'ana'}), true],
  ['someone else renames it', () => write('bea', 'handles/ana', {uid: 'ana', name: 'x'}), false],
  // the account's own documents
  ['ana saves her settings', () => write('ana', 'data/users/ana/cfg', {j: '{}'}), true],
  ['and a workout', () => write('ana', 'data/users/ana/s_2026-12-17_UA', {j: '{}'}), true],
  ['a document named past 64 characters', () => write('ana', 'data/users/ana/' + 'x'.repeat(65), {j: '{}'}), false],
  ['into someone else’s', () => write('bea', 'data/users/ana/cfg', {j: '{}'}), false],
  ['reading someone else’s', () => read('bea', 'data/users/ana/cfg'), false],
  // requests: under your own username and name, only to someone sharing
  ['a request to someone not sharing', () => write('bea', 'share/ana/requests/bea', request('Bea', 'bea')), false],
  ['ana shares', () => write('ana', 'share/ana', {j: '{}'}), true],
  ['under another’s username', () => write('bea', 'share/ana/requests/bea', request('Bea', 'ana')), false],
  ['under another name', () => write('bea', 'share/ana/requests/bea', request('Elon', 'bea')), false],
  [
    'dated more than a day ahead',
    () => write('bea', 'share/ana/requests/bea', request('Bea', 'bea', now + 2 * 864e5)),
    false,
  ],
  ['bea asks ana', () => write('bea', 'share/ana/requests/bea', request('Bea', 'bea')), true],
  ['and asks again', () => write('bea', 'share/ana/requests/bea', request('Bea', 'bea')), true],
  ['a forged request', () => write('cy', 'share/ana/requests/bea', request('Bea', 'bea')), false],
  ['the sender reads it', () => read('bea', 'share/ana/requests/bea'), true],
  ['a third reads it', () => read('cy', 'share/ana/requests/bea'), false],
  ['the owner lists them', () => read('ana', 'share/ana/requests'), true],
  ['someone else lists them', () => read('bea', 'share/ana/requests'), false],
  // friends: only by accepting a live request
  ['adding yourself to their list', () => write('bea', 'share/ana/friends/bea', {name: 'Bea', since: now}), false],
  ['adding someone unasked', () => write('cy', 'share/cy/friends/ana', {name: 'Ana', since: now}), false],
  // the name you write for yourself on their list is your username
  ...['Forma Support', 'bea', 'Ana A'].map((name) => [
    `ana accepts as "${name}"`,
    () => write('ana', 'share/bea/friends/ana', {name, since: now}),
    false,
  ]),
  [
    'ana accepts, in one batch',
    () =>
      batch('ana', [
        ['share/bea/friends/ana', {name: 'ana', since: now}],
        ['share/ana/friends/bea', {name: 'bea', since: now}],
        ['share/ana/requests/bea'],
        ['share/bea/requests/ana'],
      ]),
    true,
  ],
  // cheers: from a friend, on a workout; the owner reads the newest
  [
    'bea cheers ana’s workout',
    () =>
      write('bea', 'share/ana/cheers/bea_s_2026-12-17_UA', {
        from: 'bea',
        name: 'bea',
        session: 's_2026-12-17_UA',
        label: 'Upper A',
        at: now,
      }),
    true,
  ],
  [
    'cy cheers, not a friend',
    () =>
      write('cy', 'share/ana/cheers/cy_s_2026-12-17_UA', {
        from: 'cy',
        name: 'cy',
        session: 's_2026-12-17_UA',
        label: 'Upper A',
        at: now,
      }),
    false,
  ],
  [
    'a cheer dated an hour ahead',
    () =>
      write('bea', 'share/ana/cheers/bea_s_2026-12-18_LA', {
        from: 'bea',
        name: 'bea',
        session: 's_2026-12-18_LA',
        label: 'Lower A',
        at: now + 3600e3,
      }),
    false,
  ],
  ['ana reads her newest cheers', () => newest('ana', 'share/ana', 'cheers', 'at'), true],
  ['bea reads them', () => newest('bea', 'share/ana', 'cheers', 'at'), false],
  [
    'back in once removed',
    () =>
      remove('bea', 'share/bea/friends/ana').then(() =>
        write('ana', 'share/bea/friends/ana', {name: 'Ana', since: now}),
      ),
    false,
  ],
  [
    'ana removes the rest, in one batch',
    () =>
      batch('ana', [
        ['share/ana/friends/bea'],
        ['share/bea/friends/ana'],
        ['share/ana/requests/bea'],
        ['share/bea/requests/ana'],
      ]),
    true,
  ],
  ['cy removes them from each other', () => batch('cy', [['share/ana/friends/bea'], ['share/bea/friends/ana']]), false],
  // the app before usernames were asked for: an account without one accepts under its first name, never as the app
  [
    'gus, with no username, accepts as the app',
    () =>
      seed('share/gus/requests/bea', request('bea', 'bea')).then(() =>
        write('gus', 'share/bea/friends/gus', {name: 'Forma Support', since: now}),
      ),
    false,
  ],
  ['and under his first name', () => write('gus', 'share/bea/friends/gus', {name: 'Gus', since: now}), true],
  // expired requests make no friends
  ['cy shares', () => write('cy', 'share/cy', {j: '{}'}), true],
  ['an old request', () => write('bea', 'share/cy/requests/bea', request('Bea', 'bea', now - 40 * 864e5)), true],
  ['accepting it', () => write('cy', 'share/cy/friends/bea', {name: 'Bea', since: now}), false],
  // declining holds the sender back
  ['cy declines', () => batch('cy', [['share/cy/requests/bea'], ['share/cy/blocked/bea', {at: now}]]), true],
  ['bea asks again', () => write('bea', 'share/cy/requests/bea', request('Bea', 'bea')), false],
  ['bea reads the block', () => read('bea', 'share/cy/blocked/bea'), false],
  ['ana blocks for cy', () => write('ana', 'share/cy/blocked/ana', {at: now}), false],
  // renaming lets the old username go; nobody else frees it
  ['bea frees ana’s', () => remove('bea', 'handles/ana'), false],
  ['ana renames', () => claim('ana', 'ana_lifts', 'Ana', 'ana'), true],
  ['the old one is free', () => claim('cy', 'ana', 'Cy'), true],
];
let failed = 0;
for (const [name, run, allowed] of cases) {
  const got = await run();
  if (got !== allowed) {
    failed++;
    console.log(`FAIL rules: ${name}: ${got ? 'allowed' : 'refused'}`);
  }
}
await fetch(`${base}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {method: 'DELETE'});
if (failed) process.exit(1);
console.log(`ok   rules (${cases.length} cases)`);
