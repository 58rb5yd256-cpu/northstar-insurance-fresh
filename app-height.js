/* Shared iPhone viewport sizing and the single Northstar navigation stack. */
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

  const stack = [];
  window.NorthstarNavigation = {
    stack,
    reset(entry) {
      stack.splice(0, stack.length);
      if (entry) stack.push(entry);
    },
    push(entry) {
      stack.push(entry);
      return stack.length;
    },
    pop() {
      return stack.pop();
    },
    current() {
      return stack[stack.length - 1] || null;
    },
    depth() {
      return Math.max(0, stack.length - 1);
    }
  };
})();
