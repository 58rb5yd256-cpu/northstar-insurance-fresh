/* Keep the app fitted to the available iPhone viewport. */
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

  // Shared stack object used by both the public flow and authenticated dashboard.
  const sharedNavigationStack = [];
  window.NorthstarNavigation = {
    stack: sharedNavigationStack,
    reset(entry) {
      sharedNavigationStack.splice(0, sharedNavigationStack.length);
      if (entry) sharedNavigationStack.push(entry);
    },
    push(entry) {
      sharedNavigationStack.push(entry);
      return sharedNavigationStack.length;
    },
    pop() {
      return sharedNavigationStack.pop();
    },
    current() {
      return sharedNavigationStack[sharedNavigationStack.length - 1] || null;
    },
    depth() {
      return Math.max(0, sharedNavigationStack.length - 1);
    }
  };

  /* Public welcome, sign-in, registration and guest flows share one stack.
     The authenticated dashboard has its own stack in app.js; the handoff
     replaces this document and resets navigation at the sign-in boundary. */
  function installPublicNavigation() {
    if (document.getElementById('dashboardApp')) return;

    const screens = Array.from(document.querySelectorAll('.screen'));
    if (!screens.length) return;

    const publicStack = window.NorthstarNavigation.stack;
    window.NorthstarNavigation.reset({ screen: 'screen-welcome' });
    let popLock = false;
    let edgeStartX = 0;
    let edgeStartY = 0;
    let edgeTracking = false;

    function setScreen(screenId) {
      screens.forEach(screen => screen.classList.toggle('active', screen.id === screenId));
    }

    function stateFor(screenId) {
      return { northstarPublicScreen: screenId, signedIn: false };
    }

    function goBack(fromPopState = false) {
      if (publicStack.length <= 1) {
        if (fromPopState) {
          try { window.history.pushState(stateFor('screen-welcome'), ''); } catch (e) {}
        }
        return;
      }

      publicStack.pop();
      const previous = publicStack[publicStack.length - 1];
      setScreen(previous.screen);

      if (!fromPopState) {
        popLock = true;
        try { window.history.back(); } catch (e) {}
        window.setTimeout(() => { popLock = false; }, 220);
      }
    }

    // Every public entry begins at Welcome, including a fresh Home Screen launch.
    setScreen('screen-welcome');
    try { window.history.replaceState(stateFor('screen-welcome'), ''); } catch (e) {}

    window.goTo = function (screenId) {
      const target = document.getElementById(screenId);
      if (!target || !target.classList.contains('screen')) return;

      const current = publicStack[publicStack.length - 1]?.screen || 'screen-welcome';
      if (screenId === current) return;

      const priorIndex = publicStack.map(item => item.screen).lastIndexOf(screenId);
      if (priorIndex >= 0) {
        const steps = publicStack.length - 1 - priorIndex;
        publicStack.splice(priorIndex + 1);
        setScreen(screenId);
        if (steps > 0) {
          popLock = true;
          try { window.history.go(-steps); } catch (e) {}
          window.setTimeout(() => { popLock = false; }, 240);
        }
        return;
      }

      publicStack.push({ screen: screenId });
      try { window.history.pushState(stateFor(screenId), ''); } catch (e) {}
      setScreen(screenId);
    };

    window.goBack = goBack;

    window.addEventListener('popstate', () => {
      if (popLock) return;
      goBack(true);
    });

    // Edge swipe is limited to the left edge and only navigates the stack.
    document.addEventListener('touchstart', event => {
      if (event.touches.length !== 1) return;
      edgeStartX = event.touches[0].clientX;
      edgeStartY = event.touches[0].clientY;
      edgeTracking = edgeStartX <= 24 && publicStack.length > 1;
    }, { passive: true });

    document.addEventListener('touchend', event => {
      if (!edgeTracking) return;
      edgeTracking = false;
      const dx = (event.changedTouches[0]?.clientX || 0) - edgeStartX;
      const dy = Math.abs((event.changedTouches[0]?.clientY || 0) - edgeStartY);
      if (dx > 65 && dy < 60) goBack(false);
    }, { passive: true });

    window.completeToDashboard = function (message) {
      publicStack = [];
      try { window.history.replaceState({ northstarDashboardHandoff: true, signedIn: true }, ''); } catch (e) {}
      sessionStorage.setItem('northstarDashboardHandoff', 'true');
      sessionStorage.removeItem('northstarSignedOutGuard');
      if (message && typeof window.showToast === 'function') window.showToast(message);
      window.location.replace('dashboard.html');
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installPublicNavigation, { once: true });
  } else {
    installPublicNavigation();
  }
})();
