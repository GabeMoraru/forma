---
name: change-saved-data
description: Add, rename or reshape anything Forma saves (Config or Session fields, id formats, localStorage keys, Firestore docs). Use before touching persisted interfaces in src/model/types.ts, src/model/keys.ts, norm(), or what the app writes to localStorage or Firestore.
---

Saved data lives on users' phones (`wp1`, `wp1q`, `wp1r`, `wp1u` in localStorage) and in Firestore (`data/users/<uid>/<doc>` = `{j: JSON}`), written by older app versions that may still be open on another device.

1. Shape: `src/model/types.ts` (`Config`, `Session`, …). New fields are optional; short persisted names (`g`, `n`, `s`, `blk`, `ex`, `q`, …) are a contract: never rename them. New code uses verbose names.
2. Config migrations: `norm()` in `src/model/store.svelte.ts` runs on every load. Make each step idempotent, base it on explicit historical constants (never on live rules that may change later; see `BLOCK_SHAPE_RULES_V1`), and keep unknown keys (an older or newer app may own them). Sessions have no migration pass: a session written before a rule carries a flag (e.g. `unilateralSetsPerSide`) and readers branch on it.
3. Sync: cfg merges per top-level key between device and account (`applyAccountCfg`), so two related keys can arrive separately; readers must cope with one present and the other missing.
4. Ids and key formats: only through `src/model/keys.ts`.
5. Firestore: shared docs (`share/…`, `requests`, `cheers`, `handles`) are guarded by `firestore.rules`; change the rules and `test/rules.js` together (`npm run test:rules`, needs Java). Deploying rules is the owner's step: `firebase deploy --only firestore:rules`.
6. Test: an old-save case (load a save without the field, check what it becomes) in the suite that owns the data (`progress.js`, `schedule.js`, `sync.js`, `points.js`, `gym.js`), plus `npm run check` and `npm test`.
