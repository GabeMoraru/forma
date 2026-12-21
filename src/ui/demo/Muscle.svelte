<!-- Mirrored muscle map, cropped to the relevant upper or lower body. Fills use the page's #active / #base gradients; the target (.hot) glows slowly. -->
<script lang="ts">
  let {group, delt}: {group: string; delt?: string} = $props();

  const lower = $derived(['calves', 'quads', 'hams', 'adductors', 'glutes'].includes(group));
  const back = $derived(delt === 'rear' || ['traps', 'back', 'hams', 'calves', 'triceps', 'glutes'].includes(group));
  const shoulder = $derived(delt ? 'delt-' + delt : null);
  /** [zone, path]; the zone lights up when it is the target group or delt head. */
  const shapes = $derived.by((): [string, string][] => {
    if (lower)
      return [
        [back ? 'glutes' : '', 'M15 0H32V19L24 30 13 17Z'],
        [back ? 'hams' : 'quads', 'M13 13Q25 18 26 32L23 45 17 42Q10 26 13 13Z'],
        ['adductors', 'M22 17L32 21 25 40Q27 30 22 17Z'],
        ['', 'M17 42L23 44 24 51 16 50Z'],
        ['calves', 'M16 49L24 50Q26 56 21 72L16 79Q9 60 16 49Z'],
      ];
    const torso: [string, string][] = [
      ['neck', 'M27 -2H37L38 10 32 18 26 10Z'],
      ['traps', 'M26 7Q25 13 10 17L22 24 32 36V14Z'],
    ];
    if (back) torso.push(['back', 'M14 19L24 22 32 35V58L22 51 13 32Z'], ['back', 'M15 21Q19 26 29 29Q20 39 15 32Z']);
    else
      torso.push(
        ['', 'M14 26L32 27V64L22 59 18 43Z'],
        ['chest', 'M13 23Q15 17 31 20V33Q23 39 13 30Z'],
        ...[36, 43, 50, 57].map((y): [string, string] => ['abs', `M24 ${y}l7-1v7l-6 0Z`]),
      );
    return [
      ...torso,
      ['delt-side', 'M14 17Q2 17 4 34L9 31Q7 23 14 17Z'],
      [back ? 'delt-rear' : 'delt-front', 'M14 17Q7 23 9 31L12 29 19 20Z'],
      [back ? 'triceps' : 'biceps', 'M4 34L12 29Q14 39 5 46L2 45Z'],
      ['forearms', 'M2 45L6 46 1 67H-5Z'],
    ];
  });
  const active = (zone: string) => zone === group || zone === shoulder;
  const fill = (zone: string) => `url(#${active(zone) ? 'active' : 'base'})`;
</script>

<svg
  aria-hidden="true"
  class="muscle"
  viewBox={lower ? (group === 'calves' ? '1 30 62 62' : '2 0 60 60') : '0 3 64 64'}
  stroke="#272437"
  stroke-width="1"
>
  <g>
    {#each shapes as [zone, d], i (i)}<path {d} fill={fill(zone)} class={active(zone) ? 'hot' : undefined} />{/each}
  </g>
  <g transform="translate(64 0) scale(-1 1)">
    {#each shapes as [zone, d], i (i)}<path {d} fill={fill(zone)} class={active(zone) ? 'hot' : undefined} />{/each}
  </g>
</svg>
