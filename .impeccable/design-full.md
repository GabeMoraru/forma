---
name: Forma
description: A near-black training studio on an iPhone, lit by one violet stage light.
colors:
  night: '#0d0d15'
  surface: '#191922'
  surface-deep: '#101017'
  raised: '#292938'
  line: '#333343'
  line-strong: '#6d6b88'
  text: '#f7f6fc'
  muted: '#b3b2c6'
  stage-violet: '#beaaff'
  on-violet: '#1c1233'
  focus: '#dacfff'
  mint: '#85efd1'
  danger: '#ffb4a8'
  warn: '#ffd08c'
  muscle-orange: '#ff6749'
typography:
  display:
    fontFamily: 'Unbounded, sans-serif'
    fontSize: 'clamp(1.75rem, 3.4vw, 2.5rem)'
    fontWeight: 650
    lineHeight: 1.12
    letterSpacing: '-0.024em'
  numeral:
    fontFamily: 'Unbounded, sans-serif'
    fontSize: 'clamp(1.625rem, 7.5vw, 2rem)'
    fontWeight: 600
    lineHeight: 1
    letterSpacing: '-0.04em'
  headline:
    fontFamily: 'Manrope, -apple-system, sans-serif'
    fontSize: '1.4375rem'
    fontWeight: 800
    lineHeight: 1.14
    letterSpacing: '-0.04em'
  title:
    fontFamily: 'Unbounded, sans-serif'
    fontSize: '1.1875rem'
    fontWeight: 530
    lineHeight: 1.3
    letterSpacing: '-0.018em'
  button:
    fontFamily: 'Manrope, -apple-system, sans-serif'
    fontSize: '1.0625rem'
    fontWeight: 800
    letterSpacing: '-0.01em'
  body:
    fontFamily: 'Manrope, -apple-system, sans-serif'
    fontSize: '1rem'
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: 'tnum'
  body-compact:
    fontFamily: 'Manrope, -apple-system, sans-serif'
    fontSize: '0.9375rem'
    fontWeight: 600
  note:
    fontFamily: 'Manrope, -apple-system, sans-serif'
    fontSize: '0.875rem'
    fontWeight: 500
    lineHeight: 1.54
  label:
    fontFamily: 'Manrope, -apple-system, sans-serif'
    fontSize: '0.8125rem'
    fontWeight: 650
    letterSpacing: '0.01em'
  micro:
    fontFamily: 'Manrope, -apple-system, sans-serif'
    fontSize: '0.75rem'
    fontWeight: 620
rounded:
  tiny: '4px'
  small: '8px'
  chip: '10px'
  field: '12px'
  key: '13px'
  button: '14px'
  tile: '16px'
  card: '18px'
  sheet: '28px'
  pill: '999px'
  round: '50%'
spacing:
  tight: '5px'
  gap: '12px'
  card: '16px'
  sheet: '22px'
components:
  button-primary:
    backgroundColor: '{colors.stage-violet}'
    textColor: '{colors.on-violet}'
    typography: '{typography.button}'
    rounded: '{rounded.button}'
    height: '56px'
  button-text:
    textColor: '{colors.stage-violet}'
    typography: '{typography.note}'
    height: '44px'
  button-round:
    backgroundColor: '{colors.raised}'
    rounded: '{rounded.round}'
    size: '44px'
  surface:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    rounded: '{rounded.card}'
  stepper:
    backgroundColor: '{colors.surface-deep}'
    textColor: '{colors.text}'
    typography: '{typography.numeral}'
    rounded: '{rounded.card}'
    padding: '9px 5px 5px'
  choice:
    backgroundColor: '{colors.raised}'
    textColor: '{colors.text}'
    typography: '{typography.body-compact}'
    rounded: '{rounded.button}'
    height: '46px'
  rest-bar:
    backgroundColor: '{colors.surface-deep}'
    textColor: '{colors.text}'
    rounded: '{rounded.card}'
    padding: '8px 8px 8px 10px'
  sheet:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    rounded: '{rounded.sheet}'
    padding: '22px'
---

# Design System: Forma

## Overview

**Creative North Star: "The Night Studio"**

A dark training studio with one violet stage light. The light falls on what matters now: today's workout card, the 3D athlete showing the movement, the button that logs the set. Everything else rests in near-black layers and muted lavender-gray, so a phone held between sets answers at a glance.

The numbers are the interface. Weight, reps and rest time are the largest things in a workout; labels stay small and controls stay where the thumb is.

**Key Characteristics:**

- Always dark: near-black ground, three close tonal layers above it.
- One accent, violet, for the action and the current thing; mint only for targets and logged work.
- Wide Unbounded for titles and numerals, Manrope for everything read.
- A 3D dumbbell and athlete carry the imagery; no photos or stock art.
- iPhone portrait first, from 320×568, Home Screen app, safe areas honored.

## Colors

Near-black violet-tinted neutrals, one violet light, and mint as the sign of work done.

### Primary

- **Stage Violet** (#beaaff): the main action, current tab, current pill, text buttons, caret and selection. Text on it is **On Violet** (#1c1233). Lighter **Focus** (#dacfff) is the focus ring.

### Secondary

- **Mint** (#85efd1): the prescribed target, logged sets, finished rest, a new best and a week on target.

### Tertiary

- **Danger** (#ffb4a8): a rep past failure, destructive actions and errors. **Warn** (#ffd08c): a gap in the gym's equipment, a streak, and assisting muscles in the form key.
- **Muscle Orange** (#ff6749): the muscle an exercise trains, on the 3D athlete and its key.

### Neutral

- **Night** (#0d0d15): the page. **Surface** (#191922): cards and sheets. **Surface Deep** (#101017): wells inside a card (steppers, rest bar). **Raised** (#292938): choices and quiet buttons. **Line** (#333343): hairlines. **Line Strong** (#6d6b88): the only edge of a field or an empty mark, on night or surface (3:1).
- **Text** (#f7f6fc) and **Muted** (#b3b2c6): what is read first, and everything beside it.

### Named Rules

**The One Light Rule.** Violet marks the action or the current thing. The violet gradient is for the main action and today's card; a pick inside a group is flat violet.

**The Mint Is Earned Rule.** Mint means a target or work already done; never decoration.

**The Muscle Rule.** Orange belongs to the trained muscle and nothing else.

## Typography

**Display Font:** Unbounded. **Body Font:** Manrope, then the system font. Both are self-hosted; digits are tabular everywhere.

### Hierarchy

- **Display** (650, 28px on a phone): screen titles and the workout's name.
- **Numeral** (600, 26 to 32px): weight, reps, rest countdown, finish stats.
- **Headline** (800, 23px): the exercise in a workout. **Title** (Unbounded 530, 17px a section, 19px a sheet): their headings.
- **Body** (16px), **Body Compact** (15px): rows and choices. **Note** (14px, muted): explanations.
- **Label** (650, 13px, muted): field labels and tabs. **Micro** (12px): row details and tags.

**The Arm's Length Rule.** A number read between sets is set in Unbounded; a sentence never is.

## Layout

One column, at most 590px wide on a phone, with side padding `clamp(14px, 4.5vw, 26px)`. Cards stack with 12 to 16px between parts. The tab bar is fixed at the bottom; in a workout it gives way to the exercise bar, and controls dock in thumb reach. Targets are 44px or larger. Screen-tall boxes use `var(--screen)`. Tight cases are handled at `max-width: 370px` and `max-height: 740px`.

## Elevation & Depth

Depth comes from tone first: night, surface, raised, with wells cut back to surface-deep.

- **Card** (`--elev-1`: `inset 0 1px 0 #ffffff0d, 0 10px 30px -18px #000c`): a lit top edge and a soft short shadow.
- **Hero** (`--elev-hero`: `0 28px 60px -24px #7b5cf0aa`): the stage light spilling under today's card.
- **Sheet**: the card shadow plus `0 24px 72px #0007`, over a `#05050ccc` scrim.

**The One Glow Rule.** Colored light is for the hero, the current pill and a finished rest. Other surfaces cast plain dark shadows.

## Shapes

Soft rounded rectangles, tighter as they nest: sheets 28px, cards and wells 18px, tiles 16px, buttons and choices 14px, keys inside a well 13px. Tags use 8 to 10px. Icon buttons are 44px circles; counters and progress are pills. Hairlines are 1px and usually inset.

## Components

**Primary button.** The light itself: a violet gradient (`linear-gradient(110deg, #dfd6ff, #bca5ff 85%)`), dark 800-weight label, 56px tall, 14px corners, full width. Pressed scales to 0.955; disabled is 0.4 opacity (Log set 0.75, since its label says when it unlocks); focus is a 3px ring.

A button that deletes is solid danger with dark ink, never the gradient.

**Welcome (signature).** The one screen before a plan exists. The 3D athlete works through three exercises on a violet stage that runs to the screen's top edge and falls off into night; headline, one line of pitch and the main button sit in the dark below. It never scrolls.

**First-run choice.** Two tall cards, one picked: violet tint, 2px violet ring and a check that pops in. The next button docks at the foot, its consequence said over it ("First workout: Upper A, today").

**Text button.** Violet label, no box, 44px target.

**Hero card (signature).** Today's workout on a pale-to-deep violet gradient (`#ded7ff`, `#b79fff`, `#815de3`) with contour lines, a 3D dumbbell that can be turned, dark ink and a near-black Start button. Once the workout is done it keeps the name, wears a mint check and offers Review workout; the check throws a spark into the week's pip. It morphs into the logger when the workout opens. On time off it says until when; its button is I’m back.

**Under Start.** Nothing comes between the week chip and the hero. Below Start, one card at most: a missed workout's note, else cheers, a recap, the friends invite. It folds away when closed.

**Body map.** The demos' athlete in dark graphite clay on a near-black stage with a polished floor: one high soft key, a violet rim from the right, a cold one from the left. A trained muscle is an ember, dull red to muscle orange by how much of its work is done; it melts into the clay instead of ending in an edge. A thin violet line marks the picked muscle. It stands on the sheet itself, no frame; the picked muscle's sets sit beside it and a strip of muscle buttons runs below. On the finish sheet and both recaps the muscles catch one after another as the figure turns (2 s), with up to four numbers counting up either side of it (`RewardStage`).

**Medals.** Struck metal, lit by the same dark room. Shape says the kind (round, hexagon, rounded square), metal the rank (iron, steel, bright; never gold), relief in Unbounded the number. Not earned: a blank with only its rim, no lock. A new one is struck: the blank turns half round, the die hits at 450 ms (violet-white flash, one ring in the medal's shape), it rocks to rest. On the finish sheet the blank leaves its row for the stage, the rest dims, and the medal comes back to its name; one a workout. In Progress the case holds each family's highest; a tap brings it to the front, to turn, with its tiers. Without WebGL: the same medal as an SVG.

**Finish and recaps.** The stage, then rows on the sheet: bests (the old number stands, the new one rolls over it in mint), the XP well (raised track, chips), what is next as a plain line (a fill means it opens something). Weekly recap: the same stage, the week's marks filling, the streak ticking up. Block recap: up to four screens of one height, progress segments on top, Next under the thumb, and a 1080x1920 picture to share, weights only when switched on.

**Logger (signature).** A surface card holding two steppers, the reps-in-reserve choices and Log set. A stepper is a deep well: label, large numeral, minus and plus keys. While it holds the prescribed number it wears a 1px mint ring; typing gives it a 2px violet ring. Under them one muted line says what this set was last time. A logged set, unchanged, turns the violet button into a raised Update set, so Finish is the only call. A header line gives the warm-up weights until the first set is in. Below the card, one grouped card of 56px reference rows: History, Setup and notes, Swap exercise. A swap turns the exercise over in 3D (190 ms to its edge, 380 ms back; Undo turns the other way).

**Choice.** Raised 46px buttons in a row; the pick's fill slides from the old one to the new. The target choice has a mint ring; it is already picked while weight and reps are on target. Moved off, the caption asks how many were left, in warn. Past failure is danger once picked.

**Rest bar.** A deep well with a mint ring that drains, a large countdown and Skip; a logged set uncovers it from the top as Log set glides down, never over it; when rest ends it glows mint.

**Best yet.** A set that beats every earlier day at its machine: a spark twice the usual size flies to the set's pill (420 ms), one mint ring leaves it, and a mint line with a star rolls the old numbers to the new under the countdown, in room the bar already has. Over in under a second, and the set's tab keeps the star. Quiet on purpose: it happens several times a week.

**Set track.** One 5px pill per exercise: raised, violet with a glow when open, mint when done.

**Rows.** Thumbnail, bold name, muted detail, the load in text white and a chevron, divided by hairlines; a superset gets its own outlined card.

**Calendar.** Rest days are a muted number, nothing else. A workout is a solid violet-tinted tile (mint-tinted once done) lying behind its number, named Upper or Lower; time off and off weeks are one quiet band across their days; a missed workout is a dashed outline, a skipped day a small cross, today a violet ring. No legend: a tap opens the day's sheet. When the plan changes, each workout tile slides from its old day to its new one, nearest first (560ms, `--ease-sheet`, 45ms apart).

**Select.** Raised, 12px corners, a small muted chevron of our own.

**Workout sheet.** Each logged set is a raised chip; the one being corrected wears a 2px violet ring and the logger's own steppers and RIR choices open under it.

**Friends.** The week's board gives each person their pips and "3 of 4" (mint "On target") by their own target; a place number only once they have started, ties share it, and nobody is marked last, late or missing. Weeks together wear the streak's flame. A cheer is violet, never danger: the heart fills from the bottom, beats twice and lets four small hearts drift up. When you and a friend both finish the week, the two avatars slide together, touch, and the flame catches (1.7 s, once). With no friends yet, your avatar stands beside a dashed open place over the invitation. News from friends is a violet dot.

**Tab bar.** Three icon-over-label tabs on blurred near-black; the current one is violet on a dark violet fill that slides between tabs.

**Sheet.** Surface panel rising from the bottom on `--ease-sheet`, dragged down to close.

## Do's and Don'ts

### Do:

- **Do** animate every tap that changes the screen, with `--ease-out`, `--ease-in`, `--ease-spring`, `--ease-sheet` and `--dur-fast` 0.18s, `--dur-base` 0.32s, `--dur-move` 0.42s (screens, sheets, entrances), `--dur-slow` 0.7s.
- **Do** keep `--ease-spring` for small rewards and snaps: a pop, a logged pill, a level up.
- **Do** honor reduced motion: no movement, opacity fades of 150ms or less.
- **Do** read colors from the variables in `src/styles/base.css`.
- **Do** show pressed states with `:active`.

### Don't:

- **Don't** add hover styles or a light theme.
- **Don't** use mint, orange or danger as decoration.
- **Don't** set sentences in Unbounded.
- **Don't** put a second violet gradient button on a screen.
- **Don't** animate layout or filters on a canvas; move things with transform and opacity.
