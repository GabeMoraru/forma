/* The bottom sheet (one <dialog>, see SheetHost.svelte): which content it shows. */
import {tick, type Component} from 'svelte';

/** how the next content arrives in an open sheet: 'back' slides in from the left, 'swap' redraws in place */
export type SheetArrival = 'forward' | 'back' | 'swap';
export interface SheetContent {
  title: string;
  body: Component<Record<string, unknown>>;
  props: Record<string, unknown>;
  arrival: SheetArrival;
  /** set: the header shows a Back button with this action instead of Close (back to the sheet this came from) */
  onClose?: () => void;
  /** changes with every open, so the same component re-enters */
  serial: number;
}
export const sheet = $state({content: null as SheetContent | null, open: false});
let serial = 0;

export function openSheet<Props extends Record<string, unknown>>(
  title: string,
  body: Component<Props>,
  props: NoInfer<Props>,
  options: {arrival?: SheetArrival; onClose?: () => void} = {},
) {
  sheet.content = {
    title,
    body: body as unknown as Component<Record<string, unknown>>,
    props,
    arrival: options.arrival ?? 'forward',
    onClose: options.onClose,
    serial: ++serial,
  };
  sheet.open = true;
  // resolves once the sheet shows the new content
  return tick();
}
export function closeSheet() {
  sheet.open = false;
}
