/* Form notes: w = muscles worked (main · also), s = setup, d = how to do it. First setup line shows in the session.
   Every exercise needs its notes (the compiler checks); write them in your own words: the repo is public. */
import type {ExerciseId} from './catalog.ts';

export interface FormNotes {
  w: string;
  s: string[];
  d: string[];
}
const FORM_NOTES = {
  pecfly: {
    w: 'Mid chest · upper chest, front delts',
    s: ['Handles level with mid chest (set seat height)'],
    d: ['Elbows bend to 90° in the stretch', 'Straighten the arms as the hands meet'],
  },
  incline: {
    w: 'Upper chest · mid chest, front delts, triceps',
    s: ['Set handles at upper chest height', 'Align forearms with the press path'],
    d: ['Elbows 30–45° from your sides', 'Press up and in. Stop just short on plates, lock out on pins'],
  },
  rowH: {
    w: 'Rear delts, traps · lats',
    s: ['Use straps; chest stays on the pad', 'Grip that lets elbows flare 45–60°'],
    d: ['Stop at 90°, elbows in line with your back', 'Lower to a full arm stretch'],
  },
  rowW: {
    w: 'Rear delts, traps · lats',
    s: ['Chest on the pad; use straps', 'Grip that lets elbows flare 45–60°'],
    d: ['Stop at 90°, elbows in line with your back', 'Reach long at the bottom'],
  },
  kelsoH: {
    w: 'Traps',
    s: ['Right after the rows, same machine and straps'],
    d: ['Arms straight; pinch shoulder blades together', 'A few reps is enough'],
  },
  kelsoW: {
    w: 'Traps',
    s: ['Right after the rows, same machine and straps'],
    d: ['Arms straight; pinch shoulder blades together', 'A few reps is enough'],
  },
  pushdown: {
    w: 'Triceps',
    s: ['One arm; D-handle, neutral grip (thumb forward)'],
    d: ['Elbow pinned at your side', 'Lock out fully at the bottom'],
  },
  ohext: {
    w: 'Triceps · long head',
    s: ['Double rope, cable about chest height', 'Stand facing away, staggered stance'],
    d: ['Elbows out in a Y, deep stretch behind the head', 'Lock out fully overhead'],
  },
  preacher: {
    w: 'Biceps · brachialis',
    s: ['Align elbows with the machine pivot', 'Armpits tight on the pad'],
    d: ['Curl to about 90°, a little past is fine', 'Lower to straight or nearly straight arms'],
  },
  dbcurl: {
    w: 'Biceps, brachioradialis · brachialis',
    s: ['Stand tall, one arm at a time'],
    d: ['Thumb up at the bottom, turn palm up early', 'Curl to about 90° or a bit higher, lower to straight'],
  },
  hammerDB: {
    w: 'Brachialis, brachioradialis · biceps',
    s: ['Stand tall, palms facing your thighs', 'One arm at a time'],
    d: ['Keep the thumb up the whole rep', 'Curl to about 90° or a bit higher, lower to straight'],
  },
  latM: {
    w: 'Side delts',
    s: ['Pads on the outside of the elbows'],
    d: ['Raise to 90°, upper arms level with the floor', 'Can’t reach 90° = 1 RIR; stuck under ~20° = 0 RIR'],
  },
  latC: {
    w: 'Side delts · front delts',
    s: ['Cable at or just below knee height; cuff or D-handle', 'Start with the arm 30–40° out from your side'],
    d: ['Raise until the arm is parallel to the floor', 'Missing 90° counts as 0 RIR'],
  },
  pulldown: {
    w: 'Lats · traps',
    s: ['Use straps; hands about 2× shoulder width'],
    d: ['Stay almost upright, don’t row it', 'Pull the bar to mouth or eye level, same every rep'],
  },
  frontraise: {
    w: 'Upper chest · front delts',
    s: ['Back on a 45–60° bench, small arch'],
    d: ['Raise up and slightly inward', 'Stop just above parallel to the floor'],
  },
  revcurl: {
    w: 'Brachioradialis · biceps, brachialis',
    s: ['Overhand grip, wrists in line with elbows'],
    d: ['Curl to 90°', 'No swinging'],
  },
  toepress: {
    w: 'Calves (gastrocnemius) · soleus',
    s: ['One leg, knee straight, balls of the foot on the edge'],
    d: ['Long stretch at the bottom, pause', 'Push only to a flat foot or slightly past'],
  },
  toepressB: {
    w: 'Calves (gastrocnemius) · soleus',
    s: ['Knees straight, balls of the feet on the edge'],
    d: ['Long stretch at the bottom, pause', 'Push only to a flat foot or slightly past'],
  },
  legext: {
    w: 'Quads',
    s: ['Knees lined up with the machine’s pivot', 'Pull yourself into the seat with the handles'],
    d: ['Feet neutral, toes pointed up', 'Squeeze at the top, slow down'],
  },
  legextU: {
    w: 'Quads',
    s: ['Knee lined up with the machine’s pivot', 'Other foot up on the seat, out of the way'],
    d: ['One leg at a time, toes pointed up', 'Squeeze at the top, slow down'],
  },
  curlS: {
    w: 'Hamstrings',
    s: ['Lean slightly forward; feet turned out slightly'],
    d: ['Toes pointed up', 'Curl to 90°, control the way back'],
  },
  curlL: {
    w: 'Hamstrings',
    s: ['Knees just off the pad’s edge, hips down'],
    d: ['Toes pointed up', 'Curl to 90°, slow down'],
  },
  legpress: {
    w: 'Quads, adductor magnus · glutes',
    s: ['Feet where you get the deepest knee bend'],
    d: ['Lower back never rounds off the pad', 'Slow 4 s down, then drive up'],
  },
  legpressM: {
    w: 'Quads · glutes, adductors',
    s: ['Feet where you get the deepest knee bend'],
    d: ['Lower back stays on the pad', 'Go deep, don’t lock out hard'],
  },
  adduct: {
    w: 'Adductors',
    s: ['Pull yourself into the seat with the handles', 'Open the range a bit more each warm-up set'],
    d: ['Squeeze knees together', 'Slow stretch back out'],
  },
  hipThrustM: {
    w: 'Glutes · hamstrings',
    s: ['Pad across the hip crease; feet flat, about shoulder width', 'Shins vertical at the top'],
    d: ['Drive through the heels until hips are straight', 'Ribs down: finish with the glutes, not the low back'],
  },
  smithHipThrust: {
    w: 'Glutes · hamstrings',
    s: ['Upper back on a flat bench, padded bar across the hips', 'Shins vertical at the top'],
    d: ['Drive through the heels until hips are straight', 'Chin tucked, ribs down; lower slowly'],
  },
  dbHipThrust: {
    w: 'Glutes · hamstrings',
    s: ['Upper back on a flat bench, dumbbell across the hips', 'Hold it with both hands; shins vertical at the top'],
    d: ['Drive through the heels until hips are straight', 'Chin tucked, ribs down; lower slowly'],
  },
  crunchM: {w: 'Abs', s: ['Pads high on the chest'], d: ['Round the spine, hips stay put', 'Exhale as you crunch']},
  crunchC: {
    w: 'Abs',
    s: ['Kneel; rope by your head, cable just above head height'],
    d: ['Roll the spine down, don’t bend at the hips', 'Slow on the way up'],
  },
  wrist: {
    w: 'Wrist flexors',
    s: ['Seated, forearms on the thighs, wrists past the knees'],
    d: ['Let the weight roll to your fingers', 'Curl the wrist up fully'],
  },
  neck: {
    w: 'Neck flexors',
    s: ['Lie face up, head off the bench end', 'Plate on the forehead, held with both hands'],
    d: ['Tuck chin toward chest', 'Lower slowly to a stretch'],
  },
  convpress: {
    w: 'Mid chest · front delts, triceps',
    s: ['Handles level with mid chest; shoulder blades back'],
    d: ['Press until hands come together', 'Lower to a deep stretch'],
  },
  smithInc: {
    w: 'Upper chest · front delts, triceps',
    s: ['Bench at 30–45°, bar over upper chest'],
    d: ['Touch the upper chest', 'Press straight up'],
  },
  cableFly: {
    w: 'Upper chest · front delts',
    s: ['Cables at knee height, palms facing in, step forward'],
    d: ['Sweep up and in, arms straightening', 'Elbows bend to 90° in the stretch'],
  },
  cableRow: {
    w: 'Upper back · rear delts, lats',
    s: ['Wide grip, chest up'],
    d: ['Elbows wide, pull to upper belly', 'Reach long, torso still'],
  },
  uniRow: {
    w: 'Lats · upper back',
    s: ['One arm, handle at belly height'],
    d: ['Let the shoulder reach forward', 'Drive the elbow to the hip'],
  },
  pulldownN: {
    w: 'Lats · upper back',
    s: ['Close neutral grip, thighs locked in'],
    d: ['Chest up, slight lean', 'Pull elbows down to the ribs'],
  },
  uniPull: {
    w: 'Lats',
    s: ['Cable high, one arm, kneel or sit'],
    d: ['Full stretch overhead', 'Elbow down to your side'],
  },
  kelsoC: {
    w: 'Traps',
    s: ['Right after the rows, same cable; a bar or two handles'],
    d: ['Arms straight; pinch shoulder blades together', 'Stay still; only the shoulder blades move'],
  },
  smithShrug: {
    w: 'Traps',
    s: ['Bar at mid thigh, straps on'],
    d: ['Shoulders straight up to the ears', 'Pause, then slow down'],
  },
  latDB: {
    w: 'Side delts',
    s: ['Chest on a steep bench, about 70°'],
    d: ['Raise out to the side to shoulder height', 'Slow on the way down'],
  },
  revFly: {
    w: 'Rear delts · traps',
    s: ['Chest on the pad, handles at shoulder height'],
    d: ['Sweep arms back, wide', 'Don’t shrug'],
  },
  cableRear: {
    w: 'Rear delts · traps',
    s: ['One arm; cable at shoulder height on the other side'],
    d: ['Sweep the arm out and back, about 75° from your side', 'Shoulders stay down'],
  },
  crossExt: {
    w: 'Triceps',
    s: ['Cable high on the other side'],
    d: ['Upper arm about 45° out from your side, elbow still', 'Straighten the arm along that line'],
  },
  cableCurl: {
    w: 'Biceps · brachialis',
    s: ['EZ bar on a low cable'],
    d: ['Elbows at your sides', 'Curl to 90°, then slow down'],
  },
  smithSquat: {
    w: 'Quads · glutes, adductors',
    s: ['Feet forward of the bar, toes turned out slightly'],
    d: ['Sit as deep as you can, back neutral', 'Drive up through the whole foot'],
  },
  uniPecFly: {
    w: 'Chest · front delts',
    s: ['Handle level with mid chest'],
    d: ['One arm; sweep to the middle', 'Slow stretch back'],
  },
  shoulderPress: {
    w: 'Front delts · triceps',
    s: ['Back flat on the pad'],
    d: ['Lower to about chin level', 'Press up, no hard lockout'],
  },
  elbowDB: {w: 'Biceps', s: ['Elbow braced on a pad or thigh'], d: ['Full stretch at the bottom', 'Curl to the top']},
  inclineCurl: {
    w: 'Biceps long head',
    s: ['Back on a 45–60° bench, arms hanging straight down'],
    d: ['Keep elbows behind your body', 'Full stretch at the bottom, curl to 90°'],
  },
  preacherU: {
    w: 'Biceps · brachialis',
    s: ['One arm; armpit tight to the pad'],
    d: ['Full stretch at the bottom', 'Curl up without lifting off the pad'],
  },
  hack: {
    w: 'Quads · glutes, adductors',
    s: ['Back and shoulders flat on the pads', 'Feet where you get the deepest knee bend'],
    d: ['Sink deep, knees travel forward', 'Drive up, no hard lockout'],
  },
  plateLP: {
    w: 'Quads · glutes, adductors',
    s: ['Feet low on the sled for more knee bend'],
    d: ['Lower back stays on the pad', 'Go deep, don’t lock out hard'],
  },
  bbBench: {
    w: 'Chest · front delts, triceps',
    s: ['Eyes under the bar; shoulder blades back and down', 'Grip a bit wider than the shoulders'],
    d: ['Lower to mid chest, elbows about 45° out', 'Press up and slightly back'],
  },
  inclineBB: {
    w: 'Upper chest · front delts, triceps',
    s: ['Bench at 30–45°; shoulder blades back'],
    d: ['Lower to the upper chest', 'Press straight up'],
  },
  dbBench: {
    w: 'Chest · front delts, triceps',
    s: ['Kick the dumbbells up off your knees', 'Shoulder blades back and down'],
    d: ['Lower to a deep stretch beside the chest', 'Press up and slightly in'],
  },
  inclineDB: {
    w: 'Upper chest · front delts, triceps',
    s: ['Bench at 30–45°'],
    d: ['Lower to a deep stretch at the upper chest', 'Press up and slightly in'],
  },
  row90: {
    w: 'Upper back, rear delts · traps',
    s: ['Chest on the pad; use straps', 'Wide grip so elbows flare to 90°, level with the shoulders'],
    d: ['Stop at 90°, elbows in line with your back', 'Reach long at the bottom'],
  },
  row90C: {
    w: 'Upper back, rear delts · traps',
    s: ['Chest on an incline bench facing a low cable', 'Rope or two D-handles; elbows out to 90°'],
    d: ['Stop at 90°, elbows level with your back', 'Reach long at the bottom'],
  },
  pushEZs: {
    w: 'Triceps',
    s: ['EZ bar on a high cable; chest on an incline bench pad, facing the cable'],
    d: ['Elbows pinned, upper arms still', 'Lock out fully at the bottom'],
  },
  pushEZ: {
    w: 'Triceps',
    s: ['EZ bar on a high cable; stand tall, slight lean'],
    d: ['Elbows pinned at your sides', 'Lock out fully at the bottom'],
  },
  cableChest: {
    w: 'Chest · front delts, triceps',
    s: ['Cables at chest height; staggered stance, facing away'],
    d: ['Press until the hands meet', 'Let the elbows travel back to a stretch'],
  },
} satisfies Record<ExerciseId, FormNotes>;
/** form notes by exercise id (any saved string: an id an older save holds may have none) */
export const HOW: Readonly<Record<string, FormNotes>> = FORM_NOTES;
