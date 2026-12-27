# Accounts, sync and friends

Also for `src/app/sync.svelte.ts`, `src/app/friends.svelte.ts` and `firestore.rules`.

## Firebase

- Firebase SDK only in `services/firebase.ts`; the server's functions are called through `callServer` there.
- Empty `FIREBASE` config (`services/cloud.svelte.ts`) or an unknown host = device-only saves.
- Dev server on a `*.local` host (the live preview over Wi-Fi) = the Firebase emulators on that Mac (`firebase.json`, project `demo-forma`, never production); `?fresh` in dev wipes the address's saved data.
- Google sign-in on our own domain: `authDomain` liftforma.com, helper in `public/__/` (copied from `forma-44da8.firebaseapp.com/__/auth/*`; refresh if sign-in breaks after an SDK update), redirect URI `https://liftforma.com/__/auth/handler` in the Google OAuth client.
- Firebase errors: `lib/errors.ts` (`errorCode`, `isTimeout`, `isConnectionError`); a read that can't reach the server rejects, never reads as missing or "not friends".
- Background work logs non-connection failures (`reportUnlessConnectionError`).
- Tests use stand-in `window.firebaseStandIn` (`test/support/firebase.js`).
- Test: `web.js`.

## Friends

- Firestore `data/users/<uid>/<doc>` = `{j: JSON}`; `firestore.rules` (deploy: `firebase deploy --only firestore:rules`) = own account only, plus friends: `share/<uid>` (shared profile, activity only, never loads/reps/RIR) readable by `share/<uid>/friends/<friend>`, `requests` (friend requests under the sender's username, live 30 days, only to someone sharing; accepted in one batch, or declined, which adds the sender to `blocked`) and `cheers` beside it, `handles/<username>` (exact lookup, never listed; names that pass for the app reserved) with `handleOf/<uid>` (one per account, written in the same batch).
- Access in `services/social.ts`, state and publishing in `app/friends.svelte.ts`, the board and weeks together in `app/friendsWeek.ts` (pure; missed weeks are never shared or shown).
- A new field in the shared profile is optional in `parseProfile`: friends run older builds.
- Stand-in failures (`window.readsFail`, `refuseWrites`, …): header of `test/support/firebase.js`.
- Test: `friends.js`; `firestore.rules` itself: `npm run test:rules` (emulator; Java), or `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node test/rules.js` against one already running (`npm test` skips it).

## Sync

- Refused writes stay on the device (never rolled back), retried next visit; the Gyms screen says so by the account.
- Device copy `wp1` belongs to account `wp1u`: shown at boot before Firebase loads, cleared on sign out or account change.
- cfg and sessions reach the account only by `rewriteDocument` (a transaction on the account's current copy, never Firestore's offline queue, which would replay an old whole document over newer changes): cfg lays only its unsent top-level keys over it (sharing's switch only if switched here), a session merges set by set (`model/sessions.ts`).
- Offline they wait in `wp1q` (survives an app kill, cleared with `wp1`) and `sendUnsent` retries: `online`, return to the app, a server snapshot, 30 s; no connection is never `refused`.
- cfg also waits for `ui.serverData`.
- The shared profile is published the same way, only while the account's cfg says sharing is on.
- A cached snapshot never touches what the device copy has.
- Data from the account or a friend is checked before use (`readSession`, `parseProfile`).
- No device copy: the boot logo stays until the account's data comes (never setup), saying why when it waits.
- Sign out asks first (under Sign out) if changes are unsent and clears Firestore's cache.
