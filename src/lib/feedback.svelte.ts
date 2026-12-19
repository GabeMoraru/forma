/* Toasts: short feedback any layer can give. The Toast component shows `toastState`. */
export interface ToastAction {
  /** a short verb shown as a button in the toast, e.g. "Undo" */
  action_label: string;
  on_action: () => void;
}
export const toastState = $state({
  message: '',
  shown: false,
  serial: 0,
  action: null as ToastAction | null,
});
let hideTimer: ReturnType<typeof setTimeout> | undefined;

/** Shows a short message; with an action (Undo) it stays 5 s so the button can be reached. */
export function toast(message: string, action?: ToastAction) {
  toastState.message = message;
  toastState.action = action ?? null;
  toastState.shown = true;
  // a new message while one shows pops in again
  toastState.serial++;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => (toastState.shown = false), action ? 5000 : 2200);
}
export function hideToast() {
  clearTimeout(hideTimer);
  toastState.shown = false;
}
