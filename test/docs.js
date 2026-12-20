// Agent docs name only things that exist. Run: node test/docs.js
// In CLAUDE.md, AGENTS.md, README.md, PRODUCT.md and skills (.claude/skills/*/SKILL.md), a backticked:
// - `name.ext` must match a tracked file (a path suffix, so `model/types.ts` and `types.ts` both pass),
// - `dir/` must be a tracked folder,
// - identifier (`ORDER`, `slotAt()`, `cfg.blockShapes`) must appear as a word in the code, so a rename that leaves a
//   doc behind fails here.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {encoding: 'utf8'})
  .split('\n')
  .filter(Boolean);
const docs = tracked.filter((path) => /(^|\/)(CLAUDE|AGENTS|README|PRODUCT|SKILL)\.md$/.test(path));
assert.ok(docs.length >= 4, `expected CLAUDE.md, AGENTS.md, README.md and PRODUCT.md, found ${docs}`);
// Firebase's copied sign-in helper is not ours to name
const code = tracked.filter(
  (path) =>
    /^(src|test|public|scripts|\.github)\/.*\.(ts|js|mjs|svelte|css|json|yml|html|webmanifest)$|^[^/]+\.(js|ts|json)$/.test(
      path,
    ) && !path.startsWith('public/__/'),
);
const codeWords = new Set(code.flatMap((path) => readFileSync(path, 'utf8').match(/[A-Za-z_$][\w$]*/g) || []));

const missing = [];
for (const doc of docs) {
  for (const [, span] of readFileSync(doc, 'utf8').matchAll(/`([^`\n]+)`/g)) {
    const file = span.match(/^[^\s*]+\.(?:ts|js|mjs|svelte|css|json|yml|md|html|webmanifest)$/);
    if (file) {
      if (span.startsWith('.') && !span.startsWith('.github/') && !span.startsWith('.claude/')) continue; // `.svelte.ts`
      if (!tracked.some((path) => path === span || path.endsWith(`/${span}`))) missing.push(`${doc}: file ${span}`);
      continue;
    }
    // build output (`dist/`, `assets/`) is not tracked; only source folders are checked
    if (/^(src|test|public|scripts|\.github|\.claude)(\/[\w.-]+)*\/$/.test(span)) {
      if (!tracked.some((path) => path.startsWith(span) || path.includes(`/${span}`)))
        missing.push(`${doc}: folder ${span}`);
      continue;
    }
    const identifier = span.match(/^([A-Za-z_][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(?:\(\))?$/);
    if (!identifier) continue;
    for (const part of identifier[1].split('.'))
      if (!codeWords.has(part)) missing.push(`${doc}: ${span} (no "${part}" in the code)`);
  }
}
assert.deepEqual(missing, [], `docs name things that do not exist:\n${missing.join('\n')}`);
