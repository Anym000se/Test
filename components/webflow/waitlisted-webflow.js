// Waitlisted — Webflow Custom Code Component
//
// Usage in Webflow:
// 1. Add an Embed element to your page where you want the widget.
// 2. Paste this entire script into the Embed's HTML.
// 3. Set WAITLISTED_KEY and WAITLISTED_API at the top.
//
// For the social proof counter, add a second Embed with just the
// social-proof script tag, or use the same config below.

(function () {
  // ─── CONFIGURE THESE ────────────────────────────────────────────────────
  var WAITLISTED_KEY = 'pk_YOUR_PUBLIC_KEY';
  var WAITLISTED_API = 'https://your-waitlisted-server.com';
  var ACCENT_COLOR   = '#6366f1';
  // ────────────────────────────────────────────────────────────────────────

  if (!WAITLISTED_KEY || WAITLISTED_KEY === 'pk_YOUR_PUBLIC_KEY') {
    console.warn('[waitlisted/webflow] Set WAITLISTED_KEY before deploying.');
  }

  // Inject widget script
  var s = document.createElement('script');
  s.src = WAITLISTED_API + '/widget/waitlisted.js';
  s.setAttribute('data-waitlisted-key', WAITLISTED_KEY);
  s.setAttribute('data-api', WAITLISTED_API);
  s.setAttribute('data-target', '#wl-webflow-mount');

  // Inject CSS override for accent color
  var style = document.createElement('style');
  style.textContent = [
    '.wl-btn, .wl-task-action, .wl-survey-submit { background: ' + ACCENT_COLOR + ' !important; }',
    '.wl-btn:hover, .wl-task-action:hover { filter: brightness(0.9); }',
    '.wl-position-number { color: ' + ACCENT_COLOR + ' !important; }',
    '.wl-input:focus { border-color: ' + ACCENT_COLOR + ' !important; }',
  ].join('\n');
  document.head.appendChild(style);

  // Create mount point
  var mount = document.createElement('div');
  mount.id = 'wl-webflow-mount';
  document.currentScript
    ? document.currentScript.parentNode.insertBefore(mount, document.currentScript)
    : document.body.appendChild(mount);

  document.head.appendChild(s);
})();
