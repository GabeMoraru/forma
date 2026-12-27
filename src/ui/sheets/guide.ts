/* The Guide's sheets. */
import {openSheet, type SheetArrival} from '../../app/sheet.svelte.ts';
import {loadLazySheet} from './lazy.ts';

/** the Guide's contents; its code loads on first open */
export async function openGuide(arrival: SheetArrival = 'forward') {
  const {default: GuideSheet} = await loadLazySheet('Guide', () => import('../guide/GuideSheet.svelte'));
  return openSheet('Guide', GuideSheet, {}, {arrival});
}
/** one Guide section; Back returns to the contents, or to `back` when opened from elsewhere */
export async function openGuideSection(
  id: string,
  arrival: SheetArrival = 'forward',
  back: () => void = () => openGuide('back'),
) {
  const [{default: GuideSection}, {GUIDE}] = await loadLazySheet('Guide', () =>
    Promise.all([import('../guide/GuideSection.svelte'), import('../guide/content.ts')]),
  );
  const section = GUIDE.find((s) => s.id === id);
  if (!section) throw new Error(`No guide section "${id}"`);
  return openSheet(section.title, GuideSection, {section}, {arrival, onClose: back});
}
