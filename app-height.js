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

  /*
   * Shared navigation controller for the public welcome flow and signed-in
   * dashboard. The public screens and dashboard live in separate documents,
   * so sessionStorage carries only the authentication state across that handoff.
   */
  function installNavigation() {
    const dashboardHost = document.getElementById('dashboardApp');
    const isDashboard = !!dashboardHost;
    const authScreens = new Set([
      'screen-welcome',
      'screen-signin',
      'screen-register-1',
      'screen-register-2',
      'screen-forgot'
    ]);
    // Public entry always starts signed out; dashboard authorization is checked by app.js.
    let signedIn = isDashboard;
    let signedOutGuard = sessionStorage.getItem('northstarSignedOutGuard') === 'true';
    let publicStack = [{ screen: 'screen-welcome' }];
    let publicPopLock = false;
    let edgeStartX = 0;
    let edgeStartY = 0;
    let edgeTracking = false;

    const publicState = screen => ({
      screen,
      signedIn: false,
      signedOutGuard
    });
    const dashboardState = () => ({
      screen: 'dashboard',
      signedIn: true,
      tab: typeof currentDashTab === 'string' ? currentDashTab : 'home'
    });

    function setPublicScreen(screenId) {
      document.querySelectorAll('.screen').forEach(screen => screen.classList.remove('active'));
      const target = document.getElementById(screenId);
      if (target) target.classList.add('active');
    }

    function publicGoBack(fromPopState) {
      if (signedIn) {
        if (fromPopState) window.history.pushState(dashboardState(), '');
        return;
      }

      if (signedOutGuard && fromPopState) {
        const state = window.history.state;
        if (state?.signedIn === true || (state?.screen && state.screen !== 'screen-welcome')) {
          window.history.pushState(publicState('screen-welcome'), '');
          return;
        }
      }

      if (publicStack.length <= 1) {
        if (fromPopState) window.history.pushState(publicState(publicStack[0].screen), '');
        return;
      }

      publicStack.pop();
      const previous = publicStack[publicStack.length - 1];
      setPublicScreen(previous.screen);

      if (!fromPopState) {
        publicPopLock = true;
        window.history.back();
        window.setTimeout(() => { publicPopLock = false; }, 180);
      }
    }

    function dashboardGoBack(fromPopState) {
      const modal = document.getElementById('modalBackdrop');
      const modalOpen = !!modal?.classList.contains('open');

      if (modalOpen && navStack.length > 1 && navStack[navStack.length - 1].type === 'modal') {
        if (fromPopState) isHandlingPop = true;
        closeModal();
        if (fromPopState) isHandlingPop = false;
        return;
      }

      if (navStack.length > 1) {
        navStack.pop();
        const previous = navStack[navStack.length - 1];
        renderDashboardTab(previous.tab || currentDashTab || 'home', previous.scroll || 0);
        if (!fromPopState) {
          isHandlingPop = true;
          window.history.back();
          window.setTimeout(() => { isHandlingPop = false; }, 180);
        }
        return;
      }

      // The dashboard is the signed-in root. Never reveal public/auth screens.
      if (fromPopState) window.history.pushState(dashboardState(), '');
    }

    function goBack(fromPopState = false) {
      if (isDashboard) dashboardGoBack(fromPopState);
      else publicGoBack(fromPopState);
    }

    if (isDashboard) {
      if (!signedIn) {
        window.location.replace('index.html');
        return;
      }

      // Keep one root item; tab changes replace this root instead of adding history.
      navStack.splice(0, navStack.length, {
        tab: currentDashTab || 'home',
        scroll: 0,
        type: 'tab'
      });
      window.history.replaceState(dashboardState(), '');

      const baseOpenModalNodes = openModalNodes;
      const baseCloseModal = closeModal;

      openModalNodes = function (nodes) {
        const alreadyOpen = document.getElementById('modalBackdrop')?.classList.contains('open');
        if (!alreadyOpen) {
          saveCurrentScroll();
          navStack.push({
            type: 'modal',
            tab: currentDashTab,
            scroll: getActiveScrollContainer()?.scrollTop || 0
          });
          window.history.pushState({ screen: 'dashboard-detail', signedIn: true }, '');
        }
        return baseOpenModalNodes(nodes);
      };

      closeModal = function () {
        const wasOpen = document.getElementById('modalBackdrop')?.classList.contains('open');
        const result = baseCloseModal();
        if (wasOpen && navStack.length > 1 && navStack[navStack.length - 1].type === 'modal') {
          navStack.pop();
          if (!isHandlingPop) {
            isHandlingPop = true;
            window.history.back();
            window.setTimeout(() => { isHandlingPop = false; }, 180);
          }
        }
        return result;
      };

      // Existing popstate and edge-swipe listeners now share this one handler.
      goBackOneStep = function (fromPopState) {
        goBack(!!fromPopState);
      };

      // Tabs are views, not history entries. Only modal/detail views are stacked.
      switchTab = function (tabName) {
        if (!tabName || tabName === currentDashTab) return;
        saveCurrentScroll();
        navStack.splice(0, navStack.length, { tab: tabName, scroll: 0, type: 'tab' });
        window.history.replaceState(dashboardState(), '');
        renderDashboardTab(tabName, 0);
      };

      let signingOut = false;
      async function signOut() {
        if (signingOut) return;
        signingOut = true;

        try {
          const client = window.northstarSupabase;
          if (!client?.auth) throw new Error('Sign out is temporarily unavailable. Please try again.');
          const { error } = await client.auth.signOut();
          if (error) throw error;

          signedIn = false;
          sessionStorage.removeItem('northstarSignedIn');
          sessionStorage.removeItem('northstarDashboardHandoff');
          sessionStorage.setItem('northstarSignedOutGuard', 'true');
          navStack.splice(0, navStack.length, { screen: 'screen-welcome' });
          window.history.replaceState({
            screen: 'screen-welcome',
            signedIn: false,
            signedOutGuard: true
          }, '');
          window.location.replace('index.html');
        } catch (error) {
          signingOut = false;
          const toast = document.getElementById('globalToast');
          if (toast) {
            toast.textContent = error.message || 'Sign out could not be completed. Please try again.';
            toast.classList.add('show');
          }
        }
      }

      // Catch both dashboard sign-out controls, including handlers created earlier.
      document.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        const label = (button.textContent || '').trim();
        if (label === 'Sign Out' || label === 'Log Out of Northstar Insurance') {
          event.preventDefault();
          event.stopImmediatePropagation();
          signOut();
        }
      }, true);
      window.handleLogout = signOut;
      window.goBack = goBack;
      return;
    }

    // A stale signed-in session must never show the public authentication screens.
    if (signedIn) {
      window.location.replace('dashboard.html');
      return;
    }

    const savedScreen = window.history.state?.screen;
    const initialScreen = !signedOutGuard && document.getElementById(savedScreen)?.classList.contains('screen')
      ? savedScreen
      : 'screen-welcome';
    publicStack = [{ screen: initialScreen }];
    setPublicScreen(initialScreen);
    window.history.replaceState(publicState(initialScreen), '');

    window.goTo = function (screenId) {
      if (!document.getElementById(screenId)) return;
      if (signedIn && authScreens.has(screenId)) return;

      const current = publicStack[publicStack.length - 1]?.screen || 'screen-welcome';
      if (screenId === current) return;

      // Existing Back buttons target the prior screen via goTo(); unwind instead
      // of creating a duplicate forward entry when that screen is already stacked.
      const priorIndex = publicStack.map(item => item.screen).lastIndexOf(screenId);
      if (priorIndex >= 0) {
        const steps = publicStack.length - 1 - priorIndex;
        publicStack.splice(priorIndex + 1);
        setPublicScreen(screenId);
        if (steps > 0) {
          publicPopLock = true;
          window.history.go(-steps);
          window.setTimeout(() => { publicPopLock = false; }, 220);
        }
        return;
      }

      if (signedOutGuard && screenId !== 'screen-welcome') {
        signedOutGuard = false;
        sessionStorage.removeItem('northstarSignedOutGuard');
      }
      publicStack.push({ screen: screenId });
      window.history.pushState(publicState(screenId), '');
      setPublicScreen(screenId);
    };

    window.goBack = goBack;
    window.addEventListener('popstate', event => {
      if (publicPopLock) return;
      if (signedIn || event.state?.signedIn === true) {
        window.history.pushState(publicState(publicStack[publicStack.length - 1]?.screen || 'screen-welcome'), '');
        return;
      }
      if (signedOutGuard && event.state?.screen !== 'screen-welcome') {
        window.history.pushState(publicState('screen-welcome'), '');
        setPublicScreen('screen-welcome');
        return;
      }
      goBack(true);
    });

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
      signedIn = true;
      signedOutGuard = false;
      sessionStorage.setItem('northstarDashboardHandoff', 'true');
      sessionStorage.removeItem('northstarSignedOutGuard');
      publicStack = [{ screen: 'dashboard' }];
      window.history.replaceState({ screen: 'dashboard', signedIn: true }, '');
      if (message) window.showToast(message);
      window.location.replace('dashboard.html');
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.setTimeout(installNavigation, 0), { once: true });
  } else {
    window.setTimeout(installNavigation, 0);
  }
})();
