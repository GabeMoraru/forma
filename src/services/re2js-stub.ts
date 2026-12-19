/* Stands in for the `re2js` package (vite.config.ts alias): Firestore imports it only to run pipeline regex and LIKE
   filters, which this app never sends. Leaving it out takes ~46 kB gzipped off the Firebase chunk. */
export const RE2JS = {
  compile(): never {
    throw new Error('re2js is not bundled: Firestore pipeline regex filters are unsupported (vite.config.ts)');
  },
};
