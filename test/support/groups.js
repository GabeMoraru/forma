// How CI (.github/workflows/ci.yml) splits the test files over its runners: taps.js on runners of its own (each crawls
// a TAPS_SHARD of it with TAPS_PAGES pages), every other file in one of GROUPS, which run side by side. Keep the groups' CI times even (about
// 75 s of files each; node --test prints each file's time) when adding a file or one gets slower.
// node test/support/groups.js 2/3   prints group 2's files, checking CI runs 3 groups
// node test/support/groups.js own   prints the files that get runners of their own (CI's taps jobs)
// node test/support/groups.js quick prints every other file (npm run test:quick)
// A test file in no group, in two, or listed but gone fails every CI test job: a new file can't be skipped.
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export const OWN_RUNNER = ['test/taps.js'];
export const GROUPS = [
  ['test/build.js', 'test/session.js', 'test/superset.js', 'test/optional.js', 'test/gym.js', 'test/calendar.js'],
  ['test/form.js', 'test/points.js', 'test/install.js', 'test/sync.js', 'test/newuser.js', 'test/alerts.js'],
  [
    'test/friends.js',
    'test/motion.js',
    'test/web.js',
    'test/schedule.js',
    'test/guide.js',
    'test/mobile.js',
    'test/progress.js',
    'test/docs.js',
    'test/rules.js',
    'test/catalog.js',
  ],
];

const testDir = fileURLToPath(new URL('..', import.meta.url));
const files = readdirSync(testDir)
  .filter((name) => name.endsWith('.js'))
  .map((name) => 'test/' + name);
const listed = [...OWN_RUNNER, ...GROUPS.flat()];
const problems = [
  ...files.filter((f) => !listed.includes(f)).map((f) => `${f} is in no CI group`),
  ...listed.filter((f) => !files.includes(f)).map((f) => `${f} is listed but does not exist`),
  ...listed.filter((f, i) => listed.indexOf(f) !== i).map((f) => `${f} is listed twice`),
];
if (problems.length) throw new Error('test/support/groups.js: ' + problems.join('; '));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [which = ''] = process.argv.slice(2);
  const [, group, of] = which.match(/^(\d+)\/(\d+)$/) ?? [];
  if (which === 'quick') console.log(GROUPS.flat().join(' '));
  else if (which === 'own') console.log(OWN_RUNNER.join(' '));
  else if (group && Number(of) === GROUPS.length && GROUPS[group - 1]) console.log(GROUPS[group - 1].join(' '));
  else
    throw new Error(
      `usage: node test/support/groups.js <group>/${GROUPS.length} | own | quick (CI's matrix must list every group)`,
    );
}
