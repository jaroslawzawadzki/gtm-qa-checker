// Build variant. build.config.mjs replaces __SCHREIBTEIL__ at build time: false only in the build without the write
// part (npm run package:store -- --ohne-schreibteil), true in every other build, the store build 0.9.0 included. A bundle built without the define (the QA bundle of
// tests/run.mjs) keeps the write part, so the existing tests see the full extension.
// false: no Yes, no No on a proposal card, no write handler in the service worker. The Hub switch extension_schreiben
// cannot bring them back, the code is not in the bundle.
declare const __SCHREIBTEIL__: boolean | undefined;

export const SCHREIBTEIL: boolean = typeof __SCHREIBTEIL__ === 'undefined' ? true : __SCHREIBTEIL__;
