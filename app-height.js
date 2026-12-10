/* Set the app's CSS height to the physical screen height in standalone mode. */
(() => {
  function updateAppHeight() {
    const standalone = window.navigator.standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;
    const difference = window.screen.height - window.innerHeight;
    const height = standalone && difference >= 1 && difference <= 120
      ? window.screen.height
      : window.innerHeight;
    document.documentElement.style.setProperty('--app-h', height + 'px');
  }

  updateAppHeight();
  ['resize', 'orientationchange', 'pageshow'].forEach(eventName => {
    window.addEventListener(eventName, updateAppHeight);
  });
  document.addEventListener('visibilitychange', updateAppHeight);
})();
