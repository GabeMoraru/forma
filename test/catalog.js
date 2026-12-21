// The exercise catalog and the program's tables agree with each other. Run: node test/catalog.js (no browser).
// Adding an exercise or changing a rule table: a failure here names the key that is missing or wrong.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EQ, EQALL, EQUIPMENT_DEMO_EXERCISE, EX, MUSC} from '../src/model/catalog.ts';
import {HOW} from '../src/model/how.ts';
import {BASE, MYGYMS, TPL} from '../src/model/legacy.ts';
import {
  ACCESSORY_MUSCLES,
  DROPPED_ROLE_SET_GOES_TO,
  LONG_REST_EXERCISES,
  OPTIONAL_MUSCLES,
  POOL,
  REG,
  REP_RANGE_BY_MUSCLE,
  RIR_LADDER,
  ROLES,
  ROTATION,
  SUPER,
  VAR,
} from '../src/model/program.ts';

// exercises no role picks, kept on purpose
const UNPICKED = {
  // logged in older sessions and saved versions; the wide-grip pulldown and single-arm cable pulldown cover the role
  pulldownN: 'kept for saved workouts',
};

const problems = [];
const expect = (ok, problem) => ok || problems.push(problem);
const exercises = Object.keys(EX),
  muscles = Object.keys(MUSC),
  equipment = new Set(EQALL),
  roles = Object.values(ROLES).flat();

// every exercise: form notes, a demo preset, a tempo, equipment that exists
const demoPresets = new Set(
  [...readFileSync(new URL('../src/ui/demo/form.ts', import.meta.url), 'utf8').matchAll(/^group\('([^']+)'/gm)].flatMap(
    ([, keys]) => keys.split(' '),
  ),
);
for (const [id, e] of Object.entries(EX)) {
  expect(HOW[id], `${id}: no form notes in how.ts`);
  expect(demoPresets.has(id), `${id}: no demo preset (group) in ui/demo/form.ts`);
  expect(/^\d{4}$/.test(e.tempo), `${id}: tempo "${e.tempo}" is not 4 digits`);
  expect(muscles.includes(e.g), `${id}: muscle group "${e.g}" is not in MUSC`);
  for (const need of e.q.flat()) expect(equipment.has(need), `${id}: needs "${need}", which is not in EQ`);
}
for (const id of Object.keys(HOW)) expect(EX[id], `how.ts: "${id}" is not an exercise`);
for (const id of demoPresets) expect(EX[id], `ui/demo/form.ts: preset "${id}" is not an exercise`);

// every equipment id: listed once, and its demo exercise needs it
expect(EQALL.length === equipment.size, `EQ lists an equipment id twice: ${EQALL}`);
expect(
  EQ.every(([group]) => group),
  'EQ: a group has no title',
);
for (const id of EQALL) {
  const demo = EQUIPMENT_DEMO_EXERCISE[id];
  expect(demo && EX[demo]?.q.flat().includes(id), `${id}: EQUIPMENT_DEMO_EXERCISE "${demo}" does not need it`);
}

// the selection tables name real exercises, options and roles
const options = new Set([...exercises, ...Object.keys(VAR)]);
expect(
  roles.length === new Set(roles).size &&
    roles.every((r) => POOL[r]) &&
    Object.keys(POOL).every((r) => roles.includes(r)),
  `ROLES and POOL list different roles: ${roles} / ${Object.keys(POOL)}`,
);
for (const [role, list] of Object.entries(POOL))
  for (const option of list) expect(options.has(option), `POOL.${role}: "${option}" is neither an exercise nor in VAR`);
for (const [option, list] of Object.entries(VAR))
  for (const id of list) expect(EX[id], `VAR.${option}: "${id}" is not an exercise`);
for (const option of Object.keys(REG)) expect(options.has(option), `REG: "${option}" is not a POOL option`);
for (const [role, after] of Object.entries({...SUPER, ...DROPPED_ROLE_SET_GOES_TO}))
  expect(roles.includes(role) && roles.includes(after), `SUPER / DROPPED_ROLE_SET_GOES_TO: "${role}: ${after}"`);
for (const id of LONG_REST_EXERCISES) expect(EX[id], `LONG_REST_EXERCISES: "${id}" is not an exercise`);
for (const muscle of [...ACCESSORY_MUSCLES, ...Object.keys(REP_RANGE_BY_MUSCLE)])
  expect(muscles.includes(muscle), `"${muscle}" (ACCESSORY_MUSCLES / REP_RANGE_BY_MUSCLE) is not in MUSC`);
for (const muscle of OPTIONAL_MUSCLES)
  expect(
    ACCESSORY_MUSCLES.includes(muscle),
    `OPTIONAL_MUSCLES: "${muscle}" is not an accessory, so it could be a focus`,
  );

// every exercise can be picked by some role (directly or through a VAR list)
const picked = new Set(Object.values(POOL).flatMap((list) => list.flatMap((option) => VAR[option] ?? [option])));
for (const id of exercises)
  expect(picked.has(id) || UNPICKED[id], `${id}: no role picks it (add it to POOL or a VAR list)`);
for (const id of Object.keys(UNPICKED))
  expect(EX[id] && !picked.has(id), `UNPICKED: "${id}" is picked now or no exercise: take it off the list`);

// the rotation: every non-accessory muscle is a primary focus exactly once a cycle, accessories never a focus
const primary = ROTATION.flatMap((block) => block.f1);
for (const muscle of muscles.filter((m) => !ACCESSORY_MUSCLES.includes(m))) {
  const times = primary.filter((m) => m === muscle).length;
  expect(times === 1, `ROTATION: ${muscle} is f1 in ${times} blocks, not 1`);
}
for (const [k, block] of ROTATION.entries())
  for (const muscle of [...block.f1, ...block.f2])
    expect(muscles.includes(muscle) && !ACCESSORY_MUSCLES.includes(muscle), `ROTATION[${k}]: "${muscle}"`);
expect(
  RIR_LADDER.length >= 2 && RIR_LADDER.every((v, i) => !i || v < RIR_LADDER[i - 1]),
  `RIR_LADDER must step down: ${RIR_LADDER}`,
);

// the legacy carry-over names real exercises and equipment
for (const [day, template] of Object.entries(TPL))
  for (const [i, slot] of template.slots.entries())
    for (const id of typeof slot.ex === 'string' ? [slot.ex] : Object.values(slot.ex))
      expect(EX[id], `legacy TPL.${day}[${i}]: "${id}" is not an exercise`);
for (const [, id] of BASE) expect(EX[id], `legacy BASE: "${id}" is not an exercise`);
for (const gym of MYGYMS) for (const id of gym.eq) expect(equipment.has(id), `legacy ${gym.id}: "${id}" is not in EQ`);

assert.deepEqual(problems, [], `catalog problems:\n${problems.join('\n')}`);
console.log('ok   catalog');
