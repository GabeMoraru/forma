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

<!-- impeccable:design-map -->
Name: Forma
Colors: primary: stage-violet #beaaff; secondary: mint #85efd1; tertiary: danger #ffb4a8; neutral: night #0d0d15; primary: on-violet #1c1233; primary: focus #dacfff; tertiary: warn #ffd08c (+7 more in the sidecar)
Fonts: Unbounded (display, numeral, title); Manrope (headline, button, body, body-compact, note, label, micro)
Type sizes: display clamp(1.75rem, 3.4vw, 2.5rem), numeral clamp(1.625rem, 7.5vw, 2rem), headline 1.4375rem, title 1.1875rem, button 1.0625rem, body 1rem, body-compact 0.9375rem, note 0.875rem (+2 more in the frontmatter)
Spacing: tight 5px, gap 12px, card 16px, sheet 22px
Radius: tiny 4px, small 8px, chip 10px, field 12px, key 13px, button 14px, tile 16px, card 18px, sheet 28px, pill 999px, round 50%
North Star: "The Night Studio"
Rules:
- The One Light Rule. Violet marks the action or the current thing.
- The Mint Is Earned Rule. Mint means a target or work already done; never decoration.
- The Muscle Rule. Orange belongs to the trained muscle and nothing else.
- The Arm's Length Rule. A number read between sets is set in Unbounded; a sentence never is.
- The One Glow Rule. Colored light is for the hero, the current pill and a finished rest.
Elevation:
- Card: --elev-1
- Hero: --elev-hero
- Sheet: the card shadow plus 0 24px 72px #0007, over a #05050ccc scrim.
Don't:
- Don't add hover styles or a light theme.
- Don't use mint, orange or danger as decoration.
- Don't set sentences in Unbounded.
- Don't put a second violet gradient button on a screen.
- Don't animate layout or filters on a canvas; move things with transform and opacity.
Do:
- Do animate every tap that changes the screen, with `--ease-out`, `--ease-in`, `--ease-spring`, `--ease-sheet` and `--dur-fast` 0.18s, `--dur-base` 0.32s, `--dur-move` 0.42s (screens, sheets, entrances), `--dur-slow` 0.7s.
- Do keep `--ease-spring` for small rewards and snaps: a pop, a logged pill, a level up.
- Do honor reduced motion: no movement, opacity fades of 150ms or less.
- Do read colors from the variables in `src/styles/base.css`.
- Do show pressed states with `:active`.
Components (8): Primary Button, Text Button, Round Button, Surface Card, Stepper, Choice Group, Rest Bar, Tab Bar
Map: src/styles/app.css (the region files in cascade order)
Full: .impeccable/design-full.md (read a section when you need its detail)
