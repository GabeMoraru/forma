/* What kind of browser the app runs in. */

/** opened from its Home Screen icon (iOS standalone): no browser chrome, and no popups */
export const isHomeScreenApp = (): boolean => !!(navigator as Navigator & {standalone?: boolean}).standalone;
