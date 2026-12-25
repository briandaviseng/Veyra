/* VEYRA bootstrap — local-only, no bare imports.
   Dynamically importing the app makes engine/CDN failures catchable instead of silent. */
window.__veyraLocal = true;
if (window.__veyraStep) window.__veyraStep('mod', 'run', 'linking');

(async function () {
  try {
    await import('./app.js');
    if (window.__veyraStep) window.__veyraStep('mod', 'ok', 'linked');
  } catch (err) {
    console.error('[VEYRA] app module failed to load', err);
    if (window.__veyraStep) window.__veyraStep('mod', 'fail', 'import rejected');
    if (window.__veyraFail) {
      window.__veyraFail(err, 'net',
        'The engine module import was rejected. Switch mirror below, or clear the cache if an older build is cached.');
    }
  }
})();
