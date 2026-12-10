/* TEMPORARY Northstar viewport diagnostics — remove when no longer needed. */
(() => {
  let tapCount = 0;
  let firstTapAt = 0;
  let panel = null;
  let safeAreaProbe = null;

  function readMeasurements() {
    const app = document.querySelector('.app-shell') || document.getElementById('dashboardApp');
    const appBottom = app ? app.getBoundingClientRect().bottom : 'App container not found';
    const nav = document.querySelector('.floating-pill-nav');
    const navBottom = nav ? nav.getBoundingClientRect().bottom : 'Navigation not found';
    const appHeight = window.getComputedStyle(document.documentElement).getPropertyValue('--app-h').trim();
    const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

    if (!safeAreaProbe) {
      safeAreaProbe = document.createElement('div');
      safeAreaProbe.setAttribute('aria-hidden', 'true');
      safeAreaProbe.style.cssText = [
        'position:fixed',
        'left:0',
        'top:0',
        'width:0',
        'height:0',
        'padding-top:env(safe-area-inset-top, 0px)',
        'padding-bottom:env(safe-area-inset-bottom, 0px)',
        'visibility:hidden',
        'pointer-events:none'
      ].join(';');
      document.body.appendChild(safeAreaProbe);
    }

    const safeStyle = window.getComputedStyle(safeAreaProbe);
    const viewportHeight = window.visualViewport ? window.visualViewport.height : 'Unavailable';

    return [
      ['window.innerHeight', window.innerHeight + ' px'],
      ['documentElement.clientHeight', document.documentElement.clientHeight + ' px'],
      ['visualViewport.height', typeof viewportHeight === 'number' ? viewportHeight + ' px' : viewportHeight],
      ['screen.height', window.screen.height + ' px'],
      ['App container bottom', typeof appBottom === 'number' ? appBottom.toFixed(2) + ' px' : appBottom],
      ['--app-h', appHeight],
      ['Navigation bar bottom', typeof navBottom === 'number' ? navBottom.toFixed(2) + ' px' : navBottom],
      ['Standalone', String(standalone)],
      ['safe-area-inset-top', safeStyle.paddingTop],
      ['safe-area-inset-bottom', safeStyle.paddingBottom]
    ];
  }

  function refreshPanel() {
    if (!panel) return;
    const output = panel.querySelector('[data-debug-values]');
    if (!output) return;
    output.textContent = readMeasurements().map(([label, value]) => label + ': ' + value).join('\n');
  }

  function togglePanel() {
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'northstar-temporary-debug-panel';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Temporary viewport debug panel');
      panel.style.cssText = [
        'position:fixed',
        'top:calc(env(safe-area-inset-top, 0px) + 12px)',
        'left:12px',
        'right:12px',
        'max-height:60vh',
        'overflow:auto',
        'z-index:10000',
        'padding:13px',
        'border:1px solid #E8AC38',
        'border-radius:12px',
        'background:#0F1E3D',
        'color:#FFFFFF',
        'box-shadow:0 12px 30px rgba(0,0,0,.35)',
        'font:12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace',
        'white-space:pre-wrap'
      ].join(';');

      const heading = document.createElement('div');
      heading.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:9px;font:700 12px/1.3 Inter,-apple-system,sans-serif;letter-spacing:.06em;';
      const title = document.createElement('strong');
      title.textContent = 'TEMPORARY DEBUG PANEL';
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = 'Close';
      close.setAttribute('aria-label', 'Close debug panel');
      close.style.cssText = 'border:1px solid #FFFFFF;background:#FFFFFF;color:#0F1E3D;border-radius:7px;padding:5px 9px;font:700 11px Inter,-apple-system,sans-serif;';
      close.addEventListener('click', () => { panel.hidden = true; });
      heading.append(title, close);

      const values = document.createElement('pre');
      values.setAttribute('data-debug-values', '');
      values.style.cssText = 'margin:0;color:#FFFFFF;font:inherit;white-space:pre-wrap;';
      panel.append(heading, values);
      document.body.appendChild(panel);
    }

    panel.hidden = !panel.hidden;
    if (!panel.hidden) refreshPanel();
  }

  ['resize', 'orientationchange', 'pageshow'].forEach(eventName => {
    window.addEventListener(eventName, refreshPanel);
  });
  document.addEventListener('visibilitychange', refreshPanel);

  document.addEventListener('click', event => {
    if (!event.target.closest('.brand-3d-badge, .brand-shield-badge')) return;

    const now = Date.now();
    if (now - firstTapAt > 1400) tapCount = 0;
    if (tapCount === 0) firstTapAt = now;
    tapCount += 1;

    if (tapCount >= 5) {
      tapCount = 0;
      firstTapAt = 0;
      togglePanel();
    }
  }, true);
})();
