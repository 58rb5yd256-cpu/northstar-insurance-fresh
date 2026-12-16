/* One document, one shared navigation stack, and one history guard. */
const navStack = window.NorthstarNavigation.stack;
window.NorthstarNavigation.reset({ type: 'public', screen: 'screen-welcome' });
/* Every history entry carries its stack depth; popstate syncs the stack to that depth. */
function nsState(kind) { return { ns: 'ns', kind: kind, depth: navStack.length - 1 }; }
window.history.replaceState(nsState('public'), '', window.location.pathname);

/* ===== 1. STRICT NO-ZOOM & PINCH BLOCKERS (iOS SAFARI) ===== */
['gesturestart', 'gesturechange', 'gestureend'].forEach(evtName => {
  document.addEventListener(evtName, e => e.preventDefault(), { passive: false });
});

document.addEventListener('touchmove', e => {
  if (e.touches.length > 1) {
    e.preventDefault();
  }
}, { passive: false });

let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEnd <= 300) {
    e.preventDefault();
  }
  lastTouchEnd = now;
}, { passive: false });

/* ===== 2. SINGLE DASHBOARD NAVIGATION STACK ===== */
let currentDashTab = 'home';
let toastTimer;

function getActiveScrollContainer() {
  return document.getElementById('mainScroll');
}

function saveCurrentScroll() {
  const container = getActiveScrollContainer();
  const root = navStack.findLast ? navStack.findLast(item => item.type === 'tab') : navStack.slice().reverse().find(item => item.type === 'tab');
  if (container && root) root.scroll = container.scrollTop;
}

function restoreScroll(scrollPos) {
  requestAnimationFrame(() => {
    const container = getActiveScrollContainer();
    if (container) container.scrollTop = scrollPos || 0;
  });
}

function renderDashboardEntry(entry) {
  const layer = document.getElementById('dashboardScreenLayer');
  if (entry && entry.type === 'screen' && layer) {
    currentDashTab = entry.tab || currentDashTab;
    const header = el('div', { className: 'dashboard-screen-header' }, [
      el('div', { className: 'dashboard-screen-eyebrow' }, [entry.eyebrow || 'Northstar Insurance']),
      el('h1', { className: 'dashboard-screen-title' }, [entry.title || 'Details'])
    ]);
    const content = el('div', { className: 'dashboard-screen-content' }, []);
    (entry.nodes || []).forEach(node => { if (node) content.appendChild(node); });
    layer.replaceChildren(header, content);
    layer.classList.add('open');
    return;
  }
  if (layer) {
    layer.classList.remove('open');
    layer.replaceChildren();
  }
  const root = entry && entry.type === 'tab' ? entry : navStack[0];
  renderDashboardTab(root.tab || currentDashTab || 'home', root.scroll || 0);
}

function openDashboardScreen(title, eyebrow, nodes) {
  const replaceModalEntry = !!document.getElementById('modalBackdrop')?.classList.contains('open');
  if (replaceModalEntry) closeModal(true);
  saveCurrentScroll();
  const entry = {
    type: 'screen',
    title,
    eyebrow,
    nodes: (nodes || []).filter(Boolean),
    tab: currentDashTab,
    scroll: getActiveScrollContainer()?.scrollTop || 0
  };
  navStack.push(entry);
  try { window.history[replaceModalEntry ? 'replaceState' : 'pushState'](nsState('app'), '', window.location.pathname); } catch (e) {}
  renderDashboardEntry(entry);
}

function closeDashboardScreen() {
  const top = navStack[navStack.length - 1];
  if (!top || top.type !== 'screen') return;
  historyBackWithFallback();
}

/* history.back(), with a fallback if the browser does not move (entry skipped or missing). */
function historyBackWithFallback() {
  const before = navStack.length - 1;
  if (before < 1) return;
  try { window.history.back(); } catch (e) {}
  setTimeout(() => {
    if (navStack.length - 1 === before) {
      syncToDepth(before - 1);
      try { window.history.replaceState(nsState(document.body.classList.contains('northstar-authenticated') ? 'app' : 'public'), '', window.location.pathname); } catch (e) {}
    }
  }, 400);
}

function goBack() { historyBackWithFallback(); }

/* Bring the JS stack and the screen to the depth stored in the history entry. */
function syncToDepth(target) {
  const modal = document.getElementById('modalBackdrop');
  let poppedScreen = false;
  while (navStack.length - 1 > target && navStack.length > 1) {
    const removed = navStack.pop();
    if (removed.type !== 'modal') poppedScreen = true;
  }
  const top = navStack[navStack.length - 1];
  if (top.type !== 'modal' && modal?.classList.contains('open')) modal.classList.remove('open');
  if (top.type === 'public') {
    document.querySelectorAll('.screen').forEach(screen => {
      screen.classList.toggle('active', screen.id === top.screen);
    });
  } else if (poppedScreen && top.type !== 'modal') {
    renderDashboardEntry(top);
  }
}

let pendingTab = null;
let pendingTabTimer;

/* After sign-in or sign-out, walk the history back to its first entry and rewrite it,
   so no old Welcome / Sign In / dashboard page is left behind the current root. */
function historyDepth() {
  const st = window.history.state;
  return st && st.ns === 'ns' && typeof st.depth === 'number' ? st.depth : navStack.length - 1;
}
let pendingReset = null;
let pendingResetTimer;
function resetHistoryTo(kind, steps) {
  const apply = () => {
    clearTimeout(pendingResetTimer);
    pendingReset = null;
    try { window.history.replaceState(nsState(kind), '', window.location.pathname); } catch (e) {}
  };
  if (steps > 0) {
    pendingReset = apply;
    pendingResetTimer = setTimeout(() => { if (pendingReset) pendingReset(); }, 500);
    try { window.history.go(-steps); } catch (e) { apply(); }
  } else {
    apply();
  }
}

window.addEventListener('popstate', (event) => {
  if (pendingReset) { pendingReset(); return; }
  if (pendingTab) { finishTabSwitch(); return; }
  const state = event.state;
  const signedIn = document.body.classList.contains('northstar-authenticated');
  if (signedIn) {
    // Public pages behind the dashboard are never shown again: step forward to the dashboard entry.
    if (!state || state.ns !== 'ns' || state.kind !== 'app') {
      try { window.history.go(1); } catch (e) {}
      return;
    }
    syncToDepth(state.depth);
    return;
  }
  if (state && state.ns === 'ns' && state.kind === 'public') {
    syncToDepth(state.depth);
    return;
  }
  // Signed out and landed on an old dashboard entry: treat it as the Welcome page.
  syncToDepth(0);
  try { window.history.replaceState(nsState('public'), '', window.location.pathname); } catch (e) {}
});

/* The native iPhone left-edge gesture is the dashboard back action. */



function showToast(msg) {
  const t = document.getElementById('globalToast') || document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

async function handleLogout() {
  closeModal(true);
  showToast('Signing out of Northstar Insurance…');
  try {
    const { error } = await window.northstarSupabase.auth.signOut();
    if (error) throw error;
    sessionStorage.removeItem('northstarSignedOutGuard');
    sessionStorage.removeItem('northstarDashboardHandoff');
    window.northstarShowWelcome();
  } catch (error) {
    showToast(error.message || 'Sign out could not be completed.');
  }
}

/* ===== 3. REAL PHOTOGRAPHY FOR ALL POLICY COVERAGES ===== */
/* ===== 4. POLICIES DATA & HEADER / NAVIGATION BUILDER ===== */
const POLICIES = [
  {
    id: 'life', group: 'life',
    image: 'https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=1400&q=88',
    photoAlt: 'Family portrait representing long-term protection',
    category: 'Life Insurance', title: 'Term Life — Death Benefit Claim',
    policyNumber: 'NS-55108', status: 'Approved – Awaiting Payment', statusClass: 'status-pending',
    limit: '$5,000,000', limitSub: 'Pending Disbursement',
    summary: 'Insured: Ryan Davis (Deceased) • Beneficiary: Eleanor Davis',
    details: [
      ['Insured Policyholder', 'Ryan Davis (Deceased)'],
      ['Primary Beneficiary', 'Eleanor Davis (Daughter — 100%)'],
      ['Approved Benefit', '$5,000,000.00 (Tax-Free IRC §101)'],
      ['Deductible', '$0.00'],
      ['Disbursement Status', 'Approved – Awaiting Payment (Dec 10–12, 2026)'],
      ['Payout Account', 'JPMorgan Private Client •••• 4829']
    ],
    benefits: [
      'Full $5,000,000.00 face value approved with zero deductions',
      'Accidental Death Rider verified',
      'All future premiums waived effective Oct 18, 2026'
    ],
    documents: ['Claim Approval Certificate (PDF)', 'IRS Form 712 Benefit Statement', 'Executed Beneficiary Verification']
  },
  {
    id: 'auto', group: 'property',
    image: 'https://images.unsplash.com/photo-1555215695-3004980ad54e?auto=format&fit=crop&w=1400&q=88',
    photoAlt: 'Luxury sedan representing auto coverage',
    category: 'Auto Insurance', title: '2025 Honda Accord & 2024 BMW X5',
    policyNumber: 'NS-88412', status: 'Active', statusClass: 'status-active',
    limit: '$500k / $500k', limitSub: '$500 Deductible',
    summary: '2 Vehicles • 2 Rated Drivers • Roadside & Rental Included',
    details: [
      ['Covered Vehicles', '2025 Honda Accord Touring (VIN: 1HGCV2F38SA041928), 2024 BMW X5 xDrive40i'],
      ['Rated Drivers', 'Eleanor Davis (Primary), Marcus Davis (Occasional)'],
      ['Bodily Injury / Property', '$500,000 per accident / $250,000 property damage'],
      ['Collision / Comprehensive', '$500 Collision Deductible / $250 Comprehensive Deductible'],
      ['Monthly Premium', '$148.50 / month']
    ],
    benefits: ['24/7 Nationwide Roadside Assistance & 100-mile towing', 'OEM Replacement Parts & Rental Car ($75/day)'],
    documents: ['Texas Auto Liability ID Card (PDF)', 'Auto Declarations Page 2026–2027', 'Multi-Vehicle Schedule & Endorsements']
  },
  {
    id: 'home', group: 'property',
    image: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1400&q=88',
    photoAlt: 'Contemporary Austin-style residence',
    category: 'Homeowners Insurance', title: '412 Oak Ridge Dr, Austin, TX',
    policyNumber: 'NS-77319', status: 'Active', statusClass: 'status-active',
    limit: '$1,250,000', limitSub: '$2,500 Deductible',
    summary: 'HO-5 Premier Form • Guaranteed Replacement Cost',
    details: [
      ['Insured Property', '412 Oak Ridge Dr, Austin, TX 78746'],
      ['Dwelling Coverage (A)', '$1,250,000 Guaranteed Replacement Cost'],
      ['Personal Property (C)', '$625,000 Scheduled Valuables & Contents'],
      ['All-Peril Deductible', '$2,500 (1% Wind/Hail)'],
      ['Monthly Premium', '$132.00 / month']
    ],
    benefits: ['Water backup, foundation & windstorm protection', 'Additional Living Expenses up to $250,000'],
    documents: ['HO-5 Policy Declarations (PDF)', 'Mortgagee Evidence of Insurance', 'Scheduled Personal Property & Fine Art Rider']
  },
  {
    id: 'health', group: 'health',
    image: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1400&q=88',
    photoAlt: 'Healthcare professional in a clinical setting',
    category: 'Health & Medical', title: 'Northstar Platinum PPO Plan',
    policyNumber: 'NS-66204', status: 'Active', statusClass: 'status-active',
    limit: '$1,500 Ded.', limitSub: '$4,000 OOP Max',
    summary: 'Nationwide PPO Network • $0 Preventive & Virtual Care',
    details: [
      ['Primary Member', 'Eleanor Davis (Member ID: NST88492014)'],
      ['Group Number', 'GRP-77410-TX'],
      ['Annual Deductible', '$1,500 Individual ($950 met YTD)'],
      ['Office Visit Copays', '$20 Primary Care / $40 Specialist / $150 ER']
    ],
    benefits: ['$0 Virtual Urgent Care 24/7', 'Mayo Clinic & MD Anderson Center of Excellence access'],
    documents: ['Summary of Benefits & Coverage (SBC)', 'Digital Health & Rx ID Card (PDF)', 'PPO Network & Preventive Care Schedule']
  },
  {
    id: 'estate', group: 'life',
    image: 'https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=1400&q=88',
    photoAlt: 'Estate planning documents being reviewed',
    category: 'Estate Planning', title: 'Davis Family Living Trust & Will',
    policyNumber: 'NS-EST-9901', status: 'Active', statusClass: 'status-active',
    limit: 'Protected', limitSub: 'Trust & Legal Vault',
    summary: 'Successor Trustee: Eleanor Davis • Probate Shield Active',
    details: [
      ['Trust Entity', 'Ryan & Eleanor Davis Revocable Living Trust'],
      ['Successor Trustee', 'Eleanor Davis'],
      ['Probate Protection', 'Full Asset Titling & Pour-Over Will Active']
    ],
    benefits: ['Direct $5M life proceeds trust-routing protection', 'Durable Financial POA & Healthcare Directive on file'],
    documents: ['Certificate of Trust (PDF)', 'Executed Pour-Over Will', 'Durable Financial POA & Healthcare Directive']
  },
  {
    id: 'umbrella', group: 'property',
    image: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&w=1400&q=88',
    photoAlt: 'Professional business setting representing liability protection',
    category: 'Umbrella Liability', title: 'Personal Excess Liability Umbrella',
    policyNumber: 'NS-44102', status: 'Active', statusClass: 'status-active',
    limit: '$3,000,000', limitSub: '$0 Deductible',
    summary: 'Excess protection over Auto, Home & Watercraft',
    details: [
      ['Excess Liability Limit', '$3,000,000 per occurrence'],
      ['Underlying Policies', 'Auto (#NS-88412) & Homeowners (#NS-77319)']
    ],
    benefits: ['Worldwide personal liability defense', 'Protects trust assets & home equity'],
    documents: ['$3,000,000 Umbrella Policy Certificate (PDF)', 'Excess Liability Declarations Page']
  },
  {
    id: 'dental', group: 'health',
    image: 'https://images.unsplash.com/photo-1606811971618-4486d14f3f99?auto=format&fit=crop&w=1400&q=88',
    photoAlt: 'Dental care setting representing dental and vision coverage',
    category: 'Dental & Vision', title: 'Premier Dental & Vision Plus',
    policyNumber: 'NS-66209', status: 'Active', statusClass: 'status-active',
    limit: '$3,000 / yr', limitSub: '$50 Deductible',
    summary: '100% Preventive Cleanings • $300 Eyewear Allowance',
    details: [
      ['Annual Dental Max', '$3,000 per insured member'],
      ['Vision Allowance', '$300 annual frame or contact lens allowance']
    ],
    benefits: ['100% Preventive cleanings & X-rays', '$10 annual eye exam copay'],
    documents: ['Dental & Vision Schedule of Benefits (PDF)', 'Member Benefit Certificate']
  },
  {
    id: 'travel', group: 'health',
    image: 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=1400&q=88',
    photoAlt: 'Travel destination and luggage',
    category: 'Travel Insurance', title: 'Global Executive Annual Multi-Trip',
    policyNumber: 'NS-33910', status: 'Active', statusClass: 'status-active',
    limit: '$250,000', limitSub: '$0 Deductible',
    summary: 'Unlimited International & Domestic Trips up to 45 Days',
    details: [
      ['Trip Cancellation', 'Up to $15,000 per trip'],
      ['Emergency MedEvac', '$250,000 24/7 Global Air Rescue']
    ],
    benefits: ['Primary rental car collision waiver worldwide', 'Flight-delay lounge pass'],
    documents: ['Schengen & Global Visa Insurance Letter (PDF)', 'Global Executive Multi-Trip Certificate']
  },
  {
    id: 'pet', group: 'health',
    image: 'https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&fit=crop&w=1400&q=88',
    photoAlt: 'Golden retriever representing pet insurance',
    category: 'Pet Insurance', title: 'Max — Golden Retriever (Age 4)',
    policyNumber: 'NS-22805', status: 'Active', statusClass: 'status-active',
    limit: '90% Reimb.', limitSub: '$250 Annual Ded.',
    summary: 'Accident, Illness & Wellness • Any Licensed US Vet',
    details: [
      ['Covered Pet', 'Max (Golden Retriever, 4 yrs)'],
      ['Reimbursement Rate', '90% of eligible vet bills']
    ],
    benefits: ['Unlimited annual payout cap', '24/7 Vet Telehealth helpline'],
    documents: ['Pet Policy Certificate — Max (PDF)', 'Wellness & Veterinary Coverage Schedule']
  }
];

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  if (attrs) {
    Object.keys(attrs).forEach(k => {
      if (k === 'className') node.className = attrs[k];
      else if (k === 'style') node.setAttribute('style', attrs[k]);
      else if (k === 'innerHTML') node.innerHTML = attrs[k];
      else if (k.startsWith('on') && typeof attrs[k] === 'function') node.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
      else node.setAttribute(k, attrs[k]);
    });
  }
  (children || []).forEach(c => {
    if (typeof c === 'string') node.appendChild(document.createTextNode(c));
    else if (c) node.appendChild(c);
  });
  return node;
}

/* Consistent NORTHSTAR INSURANCE — Private Client & Estate Top Header on ALL Screens */
function buildDashboardShell() {
  const host = document.getElementById('dashboardApp');
  host.innerHTML = '';

  const shieldSvg = `<svg width="22" height="22" viewBox="0 0 64 64" fill="none"><path d="M32 5L54 14V31C54 45.5 44.5 55.8 32 60C19.5 55.8 10 45.5 10 31V14L32 5Z" fill="#182D5C" stroke="#E8AC38" stroke-width="3.5"/><polygon points="32,14 36,27 49,31 36,35 32,48 28,35 15,31 28,27" fill="#E8AC38"/><circle cx="32" cy="31" r="3.5" fill="#132245" stroke="#FFE08C" stroke-width="1.5"/></svg>`;

  const header = el('header', { className: 'top-bar' }, [
    el('div', { className: 'brand-header-left' }, [
      el('div', { className: 'brand-shield-badge', innerHTML: shieldSvg }),
      el('div', { className: 'brand-header-titles' }, [
        el('div', { className: 'brand-main-title' }, ['NORTHSTAR INSURANCE']),
        el('div', { className: 'brand-sub-title' }, ['PRIVATE CLIENT & ESTATE'])
      ])
    ]),
    el('div', { className: 'top-actions' }, [
      el('button', {
        type: 'button',
        className: 'notif-bell-btn',
        'aria-label': 'Open Notifications & Alerts',
        title: 'Notifications & Alerts',
        onClick: openNotificationsModal
      }, [
        el('span', {
          innerHTML: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>'
        }),
        el('span', { className: 'notif-dot', 'aria-hidden': 'true' })
      ]),
      el('button', { type: 'button', className: 'avatar-btn', 'aria-label': 'Account Profile', onClick: openProfileModal }, ['ED'])
    ])
  ]);

  const main = el('main', { className: 'main-scroll', id: 'mainScroll' }, [
    buildHomeTab(),
    buildPoliciesTab(),
    buildClaimsTab(),
    buildBillingTab(),
    buildIdCardsTab()
  ]);

  const aiBtn = el('button', { type: 'button', className: 'ai-fab', onClick: () => openAiModal() }, ['✦ Northstar AI']);
  const nav = buildFloatingPillNav();
  const screenLayer = el('div', { className: 'dashboard-screen-layer', id: 'dashboardScreenLayer', 'aria-live': 'polite' });
  const modal = el('div', { className: 'modal-backdrop', id: 'modalBackdrop', onClick: closeModalOnBg }, [
    el('div', { className: 'modal-sheet', id: 'modalContent' })
  ]);

  host.append(header, main, aiBtn, nav, screenLayer, modal);
}
/* ===== 5. FLOATING PILL NAVIGATION BAR (5 US INSURANCE TABS) ===== */
function buildFloatingPillNav() {
  const tabs = [
    {
      id: 'home', label: 'Home',
      outline: '<svg class="icon-outline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
      filled: '<svg class="icon-filled" viewBox="0 0 24 24" fill="currentColor"><path d="M11.47 3.84a.75.75 0 0 1 1.06 0l8.69 8.69a.75.75 0 1 0 1.06-1.06l-8.689-8.69a2.25 2.25 0 0 0-3.182 0l-8.69 8.69a.75.75 0 0 0 1.061 1.06l8.69-8.69Z"/><path d="m12 5.432 8.159 8.159c.03.03.06.058.091.086v6.198c0 1.035-.84 1.875-1.875 1.875H15a.75.75 0 0 1-.75-.75v-4.5a.75.75 0 0 0-.75-.75h-3a.75.75 0 0 0-.75.75V21a.75.75 0 0 1-.75.75H5.625a1.875 1.875 0 0 1-1.875-1.875v-6.198a2.29 2.29 0 0 0 .091-.086L12 5.432Z"/></svg>'
    },
    {
      id: 'policies', label: 'Policies',
      outline: '<svg class="icon-outline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
      filled: '<svg class="icon-filled" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M12.516 2.17a.75.75 0 0 0-1.032 0 11.209 11.209 0 0 1-7.877 3.08.75.75 0 0 0-.722.515A12.74 12.74 0 0 0 2.25 9.75c0 5.942 4.064 10.933 9.563 12.348a.749.749 0 0 0 .374 0c5.499-1.415 9.563-6.406 9.563-12.348 0-1.39-.223-2.73-.635-3.985a.75.75 0 0 0-.722-.516l-.143.001c-2.996 0-5.717-1.17-7.734-3.08Z" clip-rule="evenodd"/></svg>'
    },
    {
      id: 'claims', label: 'Claims',
      outline: '<svg class="icon-outline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
      filled: '<svg class="icon-filled" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M5.625 1.5c-1.036 0-1.875.84-1.875 1.875v17.25c0 1.035.84 1.875 1.875 1.875h12.75c1.035 0 1.875-.84 1.875-1.875V12.75A3.75 3.75 0 0 0 16.5 9h-1.875a1.875 1.875 0 0 1-1.875-1.875V5.25A3.75 3.75 0 0 0 9 1.5H5.625ZM7.5 15a.75.75 0 0 1 .75-.75h7.5a.75.75 0 0 1 0 1.5h-7.5A.75.75 0 0 1 7.5 15Zm.75 2.25a.75.75 0 0 0 0 1.5H12a.75.75 0 0 0 0-1.5H8.25Z" clip-rule="evenodd"/><path d="M12.971 1.816A5.23 5.23 0 0 1 14.25 5.25v1.875c0 .207.168.375.375.375H16.5a5.23 5.23 0 0 1 3.434 1.279 9.768 9.768 0 0 0-6.963-6.963Z"/></svg>'
    },
    {
      id: 'billing', label: 'Billing',
      outline: '<svg class="icon-outline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>',
      filled: '<svg class="icon-filled" viewBox="0 0 24 24" fill="currentColor"><path d="M4.5 3.75a3 3 0 0 0-3 3v.75h21v-.75a3 3 0 0 0-3-3h-15Z"/><path fill-rule="evenodd" d="M22.5 9.75h-21v7.5a3 3 0 0 0 3 3h15a3 3 0 0 0 3-3v-7.5Zm-18 3.75a.75.75 0 0 1 .75-.75h6a.75.75 0 0 1 0 1.5h-6a.75.75 0 0 1-.75-.75Zm.75 2.25a.75.75 0 0 0 0 1.5h3a.75.75 0 0 0 0-1.5h-3Z" clip-rule="evenodd"/></svg>'
    },
    {
      id: 'idcards', label: 'Account',
      outline: '<svg class="icon-outline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h2"/><path d="M15 12h2"/><path d="M7 16h10"/></svg>',
      filled: '<svg class="icon-filled" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M4.5 3.75A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V6a2.25 2.25 0 0 0-2.25-2.25h-15Zm4.5 4.5a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5Zm-3 7.5a3 3 0 0 1 6 0v.75H6v-.75Zm8.25-6.75a.75.75 0 0 0 0 1.5h3.75a.75.75 0 0 0 0-1.5h-3.75Zm0 3a.75.75 0 0 0 0 1.5h3.75a.75.75 0 0 0 0-1.5h-3.75Z" clip-rule="evenodd"/></svg>'
    }
  ];

  return el('nav', { className: 'floating-pill-nav', 'aria-label': 'Primary Navigation' }, tabs.map((t, i) =>
    el('button', {
      type: 'button',
      className: i === 0 ? 'pill-nav-btn active' : 'pill-nav-btn',
      'data-tab': t.id,
      'aria-label': t.label,
      onClick: () => switchTab(t.id)
    }, [
      el('span', { innerHTML: t.outline + t.filled, style: 'display:contents;' }),
      el('span', { className: 'pill-nav-label' }, [t.label])
    ])
  ));
}

function renderDashboardTab(tabName, scrollPos) {
  currentDashTab = tabName;
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.pill-nav-btn').forEach(b => b.classList.remove('active'));

  const targetView = document.getElementById('tab-' + tabName);
  const targetBtn = document.querySelector(`.pill-nav-btn[data-tab="${tabName}"]`);
  if (targetView) targetView.classList.add('active');
  if (targetBtn) targetBtn.classList.add('active');

  restoreScroll(scrollPos);
}

function switchTab(tabName) {
  if (!tabName) return;
  const depth = navStack.length - 1;
  if (depth > 0 && !pendingTab) {
    // Unwind the history entries of the open screens/modals first, so swipe-back stays in step.
    pendingTab = tabName;
    clearTimeout(pendingTabTimer);
    pendingTabTimer = setTimeout(finishTabSwitch, 450);
    try { window.history.go(-depth); } catch (e) { finishTabSwitch(); }
    return;
  }
  applyTab(tabName);
}

function finishTabSwitch() {
  clearTimeout(pendingTabTimer);
  const tabName = pendingTab;
  pendingTab = null;
  if (tabName) applyTab(tabName);
}

function applyTab(tabName) {
  const modal = document.getElementById('modalBackdrop');
  if (modal) modal.classList.remove('open');
  const layer = document.getElementById('dashboardScreenLayer');
  if (layer) { layer.classList.remove('open'); layer.replaceChildren(); }
  navStack.splice(0, navStack.length, { type: 'tab', tab: tabName, scroll: 0 });
  currentDashTab = tabName;
  try { window.history.replaceState(nsState('app'), '', window.location.pathname); } catch (e) {}
  renderDashboardTab(tabName, 0);
}

// Open a destination tab as a navigable screen when launched from a detail view.
// This preserves the detail screen as the immediately previous back-stack entry.
function openDashboardTabFromScreen(tabName) {
  // Tab selection changes the dashboard root; it is not a detail-stack entry.
  switchTab(tabName);
}
/* ===== 6. TAB 1: HOME & TAB 2: POLICIES ===== */
function buildHomeTab() {
  const hero = el('div', { className: 'life-hero-card' }, [
    el('div', { className: 'life-hero-top' }, [
      el('div', null, [
        el('div', { style: 'font-size:11px;font-weight:700;color:#d8b063;text-transform:uppercase;' }, ['Term Life Death-Benefit Claim']),
        el('div', { style: 'font-size:12px;color:rgba(255,255,255,.8);margin-top:2px;' }, ['Claim #CLM-LF-88410 • Policy #NS-55108'])
      ]),
      el('span', { className: 'status-pill-pending' }, ['Approved – Awaiting Payment'])
    ]),
    el('div', { className: 'benefit-amount' }, ['$5,000,000.00']),
    el('div', { className: 'benefit-sub' }, ['Approved Payable Benefit • Scheduled Fedwire Dec 10–12, 2026']),
    el('div', { className: 'parties-box' }, [
      el('div', null, [el('div', { className: 'party-label' }, ['Deceased Insured']), el('strong', null, ['Ryan Davis (Father)'])]),
      el('div', null, [el('div', { className: 'party-label' }, ['Sole Beneficiary']), el('strong', null, ['Eleanor Davis (Daughter)'])])
    ]),
    el('div', { className: 'hero-btn-row' }, [
      el('button', { type: 'button', className: 'btn-gold', onClick: () => switchTab('claims') }, ['Track Disbursement']),
      el('button', { type: 'button', className: 'btn-glass', onClick: () => openPolicyDetail('life') }, ['Policy Details'])
    ])
  ]);

  const summaryStrip = el('div', { className: 'summary-strip' }, [
    el('div', { className: 'summary-tile', onClick: () => switchTab('policies') }, [
      el('div', { className: 'summary-tile-label' }, ['Active Portfolio']),
      el('div', { className: 'summary-tile-val' }, ['9 Policies']),
      el('div', { className: 'summary-tile-sub' }, ['● All Coverages In Force'])
    ]),
    el('div', { className: 'summary-tile', onClick: () => switchTab('billing') }, [
      el('div', { className: 'summary-tile-label' }, ['Next Payment Due']),
      el('div', { className: 'summary-tile-val' }, ['$412.80']),
      el('div', { className: 'summary-tile-sub', style: 'color:var(--navy-mid);' }, ['Auto-Pay Dec 20, 2026'])
    ])
  ]);

  const quickActions = el('div', { className: 'quick-grid' }, [
    ['ID Cards', () => switchTab('idcards'), '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="7" y1="10" x2="12" y2="10"/><line x1="7" y1="14" x2="16" y2="14"/></svg>'],
    ['Pay Bill', () => switchTab('billing'), '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>'],
    ['New Claim', () => openNewClaimModal(), '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>'],
    ['Roadside', () => openRoadsideModal(), '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"/><circle cx="6.5" cy="16.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/></svg>']
  ].map(([lbl, fn, svg]) => el('button', { type: 'button', className: 'quick-tile', onClick: fn }, [
    el('div', { className: 'quick-circle', innerHTML: svg }),
    el('span', null, [lbl])
  ])));

  const alertBox = el('div', { className: 'alert-banner' }, [
    el('strong', { style: 'font-size:16px;' }, ['!']),
    el('div', null, [
      el('strong', null, ['Treasury Disbursement Notice: ']),
      el('span', null, ['Wire instructions for JPMorgan Private Client (•••• 4829) are verified for Claim #CLM-LF-88410.'])
    ])
  ]);

  const recentActivity = el('div', { className: 'card-box' }, [
    ['Nov 28, 2026', 'Life Claim #CLM-LF-88410 Approved ($5,000,000.00)'],
    ['Nov 20, 2026', 'Monthly Bundle Auto-Pay Processed ($412.80)'],
    ['Nov 15, 2026', 'Successor Trustee Access Activated (#NS-EST-9901)']
  ].map(([date, desc]) => el('div', { className: 'ledger-row' }, [
    el('div', null, [
      el('div', { style: 'font-size:13px;font-weight:700;color:var(--navy-deep);' }, [desc]),
      el('div', { style: 'font-size:11.5px;color:var(--muted);' }, [date])
    ])
  ])));

  const welcomeRow = el('div', { className: 'greeting-row' }, [
    el('h2', { style: 'font-size:16px;font-weight:800;color:#0b1d3a;' }, ['Welcome back, Eleanor Davis']),
    el('span', { className: 'member-chip' }, ['Member ID: NS-904821'])
  ]);

  return el('section', { className: 'tab-view active', id: 'tab-home' }, [
    welcomeRow,
    hero,
    summaryStrip,
    quickActions,
    alertBox,
    el('div', { className: 'section-head' }, [el('h2', null, ['Recent Activity'])]),
    recentActivity,
    el('div', { className: 'section-head' }, [
      el('h2', null, ['Featured Policies']),
      el('button', { type: 'button', className: 'section-link', onClick: () => switchTab('policies') }, ['View All 9 ›'])
    ]),
    el('div', { id: 'homePoliciesList' })
  ]);
}

function buildPoliciesTab() {
  const filters = [['all', 'All (9)'], ['life', 'Life & Estate'], ['property', 'Auto & Home'], ['health', 'Health & Family']].map(([g, label], i) =>
    el('button', { type: 'button', className: i === 0 ? 'f-chip active' : 'f-chip', onClick: function () { filterPolicies(g, this); } }, [label])
  );
  return el('section', { className: 'tab-view', id: 'tab-policies' }, [
    el('div', { className: 'filter-strip', id: 'policyFilters' }, filters),
    el('div', { id: 'allPoliciesList' })
  ]);
}
/* ===== 7. TAB 3: CLAIMS & TAB 4: BILLING ===== */
function openClaimDetail() {
  const steps = [
    ['First Notice of Loss Submitted', 'Oct 21, 2026 • Completed', 'Eleanor Davis initiated the death-benefit claim under Policy #NS-55108.'],
    ['Certified Death Certificate Verified', 'Oct 29, 2026 • Completed', 'The supporting vital-record document was recorded as verified.'],
    ['Beneficiary Identity & Form W-9 Cleared', 'Nov 12, 2026 • Completed', 'Eleanor Davis is recorded as the sole primary beneficiary (100%).'],
    ['Senior Claims Committee Approval', 'Nov 28, 2026 • Approved', 'Approved payable benefit: $5,000,000.00.'],
    ['Treasury Disbursement', 'Dec 10–12, 2026 • Awaiting Payment', 'Payment release is shown as pending; no completed payment is recorded.']
  ];
  const timeline = el('div', { className: 'timeline' }, steps.map((step, index) => el('div', { className: 'tl-item' }, [
    el('span', { className: index === steps.length - 1 ? 'tl-dot pending' : 'tl-dot' }),
    el('div', { className: 'tl-title' }, [step[0]]),
    el('div', { className: 'tl-date' }, [step[1]]),
    el('div', { className: 'tl-desc' }, [step[2]])
  ])));
  openDashboardScreen('Claim Details', 'Claims Center • Life Insurance', [
    el('div', { className: 'card-box', style: 'border:1.5px solid var(--gold);' }, [
      el('div', { style: 'display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;' }, [
        el('div', null, [
          el('div', { style: 'font-size:11px;color:var(--muted);font-weight:700;' }, ['CLAIM NUMBER']),
          el('div', { style: 'font-size:17px;font-weight:800;color:var(--navy-deep);' }, ['#CLM-LF-88410'])
        ]),
        el('span', { className: 'status-badge status-pending' }, ['Approved – Awaiting Payment'])
      ]),
      el('div', { style: 'margin-top:16px;padding:14px;background:#f8fafc;border-radius:14px;' }, [
        el('div', { style: 'font-size:11px;color:var(--muted);font-weight:700;text-transform:uppercase;' }, ['Approved payable benefit']),
        el('div', { style: 'font-size:27px;font-weight:800;color:var(--navy);margin-top:3px;' }, ['$5,000,000.00']),
        el('div', { style: 'font-size:11.5px;color:#a16207;font-weight:700;margin-top:4px;' }, ['Payment is pending • Scheduled notice: Dec 10–12, 2026'])
      ])
    ]),
    el('div', { className: 'card-box' }, [
      el('h3', { style: 'font-size:15px;font-weight:800;color:var(--navy-deep);margin-bottom:12px;' }, ['Claim Information']),
      ...[
        ['Insured', 'Ryan Davis (Deceased)'],
        ['Beneficiary', 'Eleanor Davis (Daughter — 100%)'],
        ['Policy', 'Term Life • #NS-55108'],
        ['Claim type', 'Death Benefit'],
        ['Deduction recorded', '$0.00'],
        ['Payment destination', 'JPMorgan Private Client •••• 4829']
      ].map(([label, value]) => el('div', { className: 'ledger-row' }, [
        el('span', { style: 'font-size:12px;color:var(--muted);' }, [label]),
        el('strong', { style: 'font-size:12px;text-align:right;max-width:58%;' }, [value])
      ]))
    ]),
    el('div', { className: 'card-box' }, [
      el('h3', { style: 'font-size:15px;font-weight:800;color:var(--navy-deep);' }, ['Claim Progress']),
      el('p', { style: 'font-size:12px;color:var(--muted);margin-top:4px;' }, ['Review each recorded milestone. The final payment stage remains pending.']),
      timeline
    ]),
    el('div', { className: 'card-box' }, [
      el('h3', { style: 'font-size:15px;font-weight:800;color:var(--navy-deep);' }, ['Claims Adjuster Contact']),
      el('p', { style: 'font-size:13px;font-weight:700;margin-top:8px;' }, ['Northstar Claims Service Team']),
      el('p', { style: 'font-size:12px;color:var(--muted);margin:3px 0 12px;' }, ['For claim questions and status assistance, contact the 24/7 Claims & Roadside Dispatch line.']),
      el('a', { href: 'tel:18005550199', className: 'btn-navy', style: 'display:flex;align-items:center;justify-content:center;text-decoration:none;' }, ['Call 1-800-555-0199'])
    ]),
    el('button', { type: 'button', className: 'btn-gold', onClick: () => showToast('The approval certificate is available in the claim documents area.') }, ['View Approval Certificate'])
  ]);
}

function buildClaimsTab() {
  const steps = [
    ['1. First Notice of Loss Submitted', 'Oct 21, 2026 • Completed', 'Eleanor Davis initiated death-benefit claim under Policy #NS-55108.', false],
    ['2. Certified Death Certificate Verified', 'Oct 29, 2026 • Completed', 'Travis County Vital Statistics record authenticated.', false],
    ['3. Beneficiary Identity & Form W-9 Cleared', 'Nov 12, 2026 • Completed', 'Eleanor Davis verified as sole primary beneficiary (100%).', false],
    ['4. Senior Claims Committee Full Approval', 'Nov 28, 2026 • Approved ($5,000,000.00)', 'Full $5,000,000.00 benefit approved with zero deductions.', false],
    ['5. Treasury Disbursement — Awaiting Payment', 'Scheduled: Dec 10–12, 2026 • Pending', 'Fedwire queued for JPMorgan Private Client (•••• 4829).', true]
  ].map(([t, d, desc, pend]) => el('div', { className: 'tl-item' }, [
    el('span', { className: pend ? 'tl-dot pending' : 'tl-dot' }),
    el('div', { className: 'tl-title' }, [t]),
    el('div', { className: 'tl-date' }, [d]),
    el('div', { className: 'tl-desc' }, [desc])
  ]));

  const pastClaims = el('div', { className: 'card-box' }, [
    ['#CLM-AU-44109 • Auto Glass Replacement', 'Aug 14, 2026 • Paid $680.00'],
    ['#CLM-HM-31902 • Austin Hail & Roof Repair', 'May 03, 2026 • Paid $4,250.00']
  ].map(([title, sub]) => el('div', { className: 'ledger-row' }, [
    el('div', null, [
      el('div', { style: 'font-size:13px;font-weight:700;' }, [title]),
      el('div', { style: 'font-size:11.5px;color:var(--green);font-weight:600;' }, [sub])
    ])
  ])));

  const roadsideBox = el('div', { className: 'card-box', style: 'border-left:4px solid var(--navy);' }, [
    el('h3', { style: 'font-size:15px;font-weight:800;color:var(--navy-deep);margin-bottom:4px;' }, ['24/7 Emergency Roadside Assistance']),
    el('p', { style: 'font-size:12.5px;color:var(--muted);margin-bottom:12px;' }, ['Included on Auto Policy #NS-88412 • Towing, battery jump, flat tire & lockout dispatch.']),
    el('button', { type: 'button', className: 'btn-navy', onClick: openRoadsideModal }, ['Request Roadside Dispatch'])
  ]);

  return el('section', { className: 'tab-view', id: 'tab-claims' }, [
    el('div', { className: 'greeting-row' }, [
      el('h2', { style: 'font-size:16px;font-weight:800;color:var(--navy-deep);' }, ['Open Claims (1)']),
      el('button', { type: 'button', className: 'btn-gold', style: 'padding:0 14px;height:36px;', onClick: openNewClaimModal }, ['+ Start New Claim'])
    ]),
    el('div', { className: 'card-box', style: 'border:1.5px solid var(--gold);' }, [
      el('div', { style: 'display:flex;justify-content:space-between;align-items:center;' }, [
        el('h2', { style: 'font-size:17px;font-weight:800;color:var(--navy-deep);' }, ['Claim #CLM-LF-88410']),
        el('span', { className: 'status-badge status-pending' }, ['Approved – Awaiting Payment'])
      ]),
      el('div', { style: 'background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin:12px 0;' }, [
        el('div', { style: 'display:flex;justify-content:space-between;' }, [el('span', null, ['Approved Benefit']), el('strong', { style: 'font-size:19px;color:var(--navy);' }, ['$5,000,000.00'])]),
        el('div', { style: 'font-size:11.5px;color:#b45309;font-weight:700;margin-top:4px;' }, ['Fedwire Release: Dec 10–12, 2026 • JPMorgan •••• 4829'])
      ]),
      el('div', { className: 'timeline' }, steps),
      el('button', { type: 'button', className: 'btn-navy', style: 'margin-top:12px;', onClick: openClaimDetail }, ['View Claim Details']),
      el('button', { type: 'button', className: 'btn-navy', style: 'width:100%;margin-top:8px;background:#fff;color:var(--navy);border:1.5px solid var(--navy);box-shadow:none;', onClick: () => showToast('The approval certificate is available in the claim documents area.') }, ['View Approval Certificate'])
    ]),
    roadsideBox,
    el('div', { className: 'section-head' }, [el('h2', null, ['Past Settled Claims'])]),
    pastClaims
  ]);
}

function buildBillingTab() {
  const breakdown = [
    ['Auto Insurance (2 Vehicles)', 'Policy #NS-88412', '$148.50'],
    ['Homeowners Insurance', 'Policy #NS-77319', '$132.00'],
    ['Health, Dental & Vision', 'Policies #NS-66204 / #NS-66209', '$84.30'],
    ['Umbrella, Travel, Pet & Estate', 'Multi-Policy Bundle', '$48.00'],
    ['Term Life (#NS-55108 — Ryan Davis)', 'Waived — Death Benefit Approved', '$0.00']
  ].map(([t, s, amt]) => el('div', { className: 'ledger-row' }, [
    el('div', null, [el('div', { style: 'font-size:13px;font-weight:600;' }, [t]), el('div', { style: 'font-size:11px;color:var(--muted);' }, [s])]),
    el('strong', null, [amt])
  ]));

  const settingsBox = el('div', { className: 'card-box' }, [
    el('div', { className: 'ledger-row' }, [
      el('div', null, [el('strong', { style: 'font-size:13.5px;' }, ['Auto-Pay Enrolled']), el('div', { style: 'font-size:11.5px;color:var(--muted);' }, ['Visa Private Client •••• 7741'])]),
      el('label', { className: 'switch' }, [el('input', { type: 'checkbox', checked: 'true', onChange: checked => { northstarPaymentState.autopay = checked; showToast('Auto-Pay preference updated.'); } }), el('span', { className: 'slider' })])
    ]),
    el('div', { className: 'ledger-row' }, [
      el('div', null, [el('strong', { style: 'font-size:13.5px;' }, ['Paperless Billing & eStatements']), el('div', { style: 'font-size:11.5px;color:var(--muted);' }, ['eleanordavis088@gmail.com'])]),
      el('label', { className: 'switch' }, [el('input', { type: 'checkbox', checked: 'true', onChange: () => showToast('Paperless delivery preference updated.') }), el('span', { className: 'slider' })])
    ])
  ]);

  const history = el('div', { className: 'card-box' }, northstarPaymentState.payments.slice(0, 3).map(payment => el('div', { className: 'ledger-row' }, [
    el('div', null, [el('div', { style: 'font-size:13px;font-weight:700;' }, [payment.date + ' • ' + payment.method]), el('div', { style: 'font-size:11px;color:var(--muted);' }, [payment.id])]),
    el('strong', { style: 'color:var(--green);' }, [payment.amount])
  ])));

  return el('section', { className: 'tab-view', id: 'tab-billing' }, [
    el('div', { className: 'life-hero-card' }, [
      el('div', { style: 'font-size:11px;font-weight:700;color:#d8b063;text-transform:uppercase;' }, ['Current Statement Balance']),
      el('div', { className: 'benefit-amount' }, ['$412.80']),
      el('div', { className: 'benefit-sub' }, ['Due Date: Dec 20, 2026 • Auto-Pay Scheduled']),
      el('button', { type: 'button', className: 'btn-gold', style: 'width:100%;margin-top:12px;', onClick: openPayModal }, ['Make One-Time Payment'])
    ]),
    el('div', { className: 'section-head' }, [el('h2', null, ['Payment Methods & Paperless'])]),
    el('button', { type: 'button', className: 'btn-navy', style: 'margin-bottom:8px;', onClick: openPaymentMethods }, ['Manage Payment Methods']),
    el('button', { type: 'button', className: 'btn-outline', style: 'margin-bottom:12px;', onClick: openAutopaySetup }, ['Set Up Auto-Pay']),
    settingsBox,
    el('div', { className: 'section-head' }, [el('h2', null, ['Policy Breakdown'])]),
    el('div', { className: 'card-box' }, breakdown),
    el('div', { className: 'section-head' }, [el('h2', null, ['Payment History']), el('button', { type: 'button', className: 'section-link', onClick: openPaymentHistory }, ['View All ›'])]),
    history
  ]);
}
/* ===== 8. TAB 5: WALLET & DIGITAL ID CARDS + POLICY CARD RENDERER ===== */
let autoCardFlipped = false;
let healthCardFlipped = false;

function renderAutoIdCard(mountOverride = null) {
  const mount = mountOverride || document.getElementById('autoIdCardMount');
  if (!mount) return;
  mount.innerHTML = '';

  const header = el('div', { className: 'id-header-bar' }, [
    el('div', { className: 'id-insurer-brand' }, [
      el('div', { className: 'id-mini-shield' }, [el('strong', { style: 'color:#fff;font-size:15px;' }, ['N'])]),
      el('div', null, [
        el('div', { style: 'font-size:13.5px;font-weight:800;letter-spacing:0.05em;' }, ['NORTHSTAR INSURANCE CO.']),
        el('div', { style: 'font-size:10px;color:rgba(255,255,255,.78);' }, [autoCardFlipped ? 'CARD BACK • COVERAGE & ROADSIDE' : 'TEXAS LIABILITY INSURANCE CARD'])
      ])
    ]),
    el('button', { type: 'button', className: 'flip-toggle-btn', onClick: () => { autoCardFlipped = !autoCardFlipped; renderAutoIdCard(mount); } }, [autoCardFlipped ? '↻ View Front' : '↻ View Back'])
  ]);

  const front = el('div', { className: 'id-data-grid' }, [
    el('div', null, [el('div', { className: 'id-field-label' }, ['Policy Number']), el('div', { className: 'id-field-value' }, ['NS-88412'])]),
    el('div', null, [el('div', { className: 'id-field-label' }, ['Effective / Expiration']), el('div', { className: 'id-field-value' }, ['01/01/26 – 01/01/27'])]),
    el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['Named Insured']), el('div', { className: 'id-field-value' }, ['ELEANOR DAVIS'])]),
    el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['Covered Vehicles']), el('div', { className: 'id-field-value' }, ['2025 HONDA ACCORD TOURING • 2024 BMW X5 xDRIVE40i'])]),
    el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['Vehicle Identification Number (VIN)']), el('div', { className: 'id-field-mono' }, ['1HGCV2F38SA041928'])])
  ]);

  const back = el('div', { className: 'id-data-grid' }, [
    el('div', null, [el('div', { className: 'id-field-label' }, ['Bodily Injury']), el('div', { className: 'id-field-value' }, ['$500,000 per accident'])]),
    el('div', null, [el('div', { className: 'id-field-label' }, ['Property Damage']), el('div', { className: 'id-field-value' }, ['$250,000'])]),
    el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['Rated Drivers']), el('div', { className: 'id-field-value' }, ['ELEANOR DAVIS • MARCUS DAVIS'])]),
    el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['24/7 Claims & Roadside Dispatch']), el('div', { className: 'id-field-value' }, ['1-800-555-0199'])]),
    el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['NAIC']), el('div', { className: 'id-field-mono' }, ['#19482'])])
  ]);

  const footer = el('div', { className: 'id-card-footer-strip' }, [
    el('span', null, [autoCardFlipped ? 'Keep this card available in your vehicle.' : '24/7 Claims & Roadside:']),
    el('strong', { style: 'color:#f8e5b8;font-size:13.5px;' }, ['1-800-555-0199'])
  ]);

  mount.appendChild(el('div', { className: 'us-id-card' }, [header, autoCardFlipped ? back : front, footer]));
}

function openFullScreenIdCard(kind) {
  const isAuto = kind === 'auto';
  const title = isAuto ? 'Auto Insurance ID Card' : 'Health & Rx ID Card';
  const mount = el('div', { className: 'id-card-fullscreen-mount' });
  const note = el('div', { className: 'card-box', style: 'margin-top:12px;padding:14px;' }, isAuto ? [
    el('div', { style: 'font-size:11px;font-weight:800;color:var(--gold-dark);text-transform:uppercase;letter-spacing:.06em;' }, ['Auto coverage']),
    el('div', { style: 'font-size:13px;font-weight:750;color:var(--navy-deep);margin-top:5px;' }, ['Policy NS-88412 • 2025 Honda Accord Touring and 2024 BMW X5 xDrive40i']),
    el('div', { style: 'font-size:11px;color:var(--muted);margin-top:4px;' }, ['Named insured: Eleanor Davis • Coverage dates shown on card'])
  ] : [
    el('div', { style: 'font-size:11px;font-weight:800;color:var(--gold-dark);text-transform:uppercase;letter-spacing:.06em;' }, ['Medical coverage']),
    el('div', { style: 'font-size:13px;font-weight:750;color:var(--navy-deep);margin-top:5px;' }, ['Northstar Platinum PPO • Group GRP-77410-TX']),
    el('div', { style: 'font-size:11px;color:var(--muted);margin-top:4px;' }, ['Member: Eleanor Davis • Member ID: NST88492014 • Nationwide PPO Network'])
  ]);
  note.appendChild(el('p', { style: 'font-size:11px;line-height:1.5;color:var(--muted);margin-top:10px;' }, [
    'Sample member card for this Northstar prototype. Confirm current coverage with the insurer before relying on this display.'
  ]));
  const wallet = buildAppleWalletBadge(title);
  const actions = el('div', { className: 'id-action-toolbar' }, [
    el('button', { type: 'button', className: 'id-util-btn', onClick: () => shareIdCard(title) }, ['↗ Share']),
    el('button', { type: 'button', className: 'id-util-btn', onClick: () => window.print() }, ['⎙ Print'])
  ]);
  openDashboardScreen(title, 'Digital insurance card', [mount, actions, wallet, note]);
  if (isAuto) renderAutoIdCard(mount);
  else renderHealthIdCard(mount);
}

function explainWalletUnavailable(cardTitle) {
  openModalNodes([
    modalHeader('Apple Wallet', 'Wallet pass not available'),
    el('div', { className: 'card-box' }, [
      el('p', { style: 'font-size:13px;line-height:1.6;color:#334155;' }, [
        'This prototype does not yet have a signed Apple Wallet pass. A real Add to Apple Wallet flow requires an insurer-issued pass file and signing certificate. Nothing has been added to Wallet.'
      ]),
      el('p', { style: 'font-size:12px;line-height:1.5;color:var(--muted);margin-top:10px;' }, [
        cardTitle + ' remains viewable and shareable in this app.'
      ])
    ]),
    el('button', { type: 'button', className: 'btn-navy', onClick: closeModal }, ['Close'])
  ]);
}

function buildAppleWalletBadge(cardTitle) {
  return el('button', {
    type: 'button',
    className: 'apple-wallet-badge',
    'aria-label': `Add ${cardTitle} to Apple Wallet`,
    onClick: () => explainWalletUnavailable(cardTitle)
  }, [
    el('span', {
      innerHTML: '<svg width="26" height="20" viewBox="0 0 28 22" fill="none" aria-hidden="true"><rect x="1" y="1" width="26" height="20" rx="4" fill="#1c1c1e" stroke="#666" stroke-width="1"/><path d="M1 6h26v3H1z" fill="#ff3b30"/><path d="M1 9h26v3H1z" fill="#ffcc00"/><path d="M1 12h26v3H1z" fill="#34c759"/><path d="M1 15h26v4a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2v-4z" fill="#007aff"/><path d="M9 11h10a2 2 0 0 1 2 2v1H7v-1a2 2 0 0 1 2-2z" fill="#ffffff"/></svg>'
    }),
    el('div', { className: 'apple-wallet-text' }, [
      el('span', { className: 'apple-wallet-small' }, ['Add to']),
      el('span', { className: 'apple-wallet-large' }, ['Apple Wallet'])
    ])
  ]);
}

function buildCardActionToolbar(cardName) {
  return el('div', { className: 'id-action-toolbar' }, [
    el('button', { type: 'button', className: 'id-util-btn', onClick: () => shareIdCard(cardName) }, ['↗ Share']),
    el('button', { type: 'button', className: 'id-util-btn', onClick: () => showToast(`${cardName} emailed to eleanordavis088@gmail.com`) }, ['✉ Email']),
    el('button', { type: 'button', className: 'id-util-btn', onClick: () => showToast(`${cardName} PDF downloaded.`) }, ['↓ Download'])
  ]);
}

function shareIdCard(title) {
  if (navigator.share) {
    navigator.share({ title: `Northstar ${title}`, text: 'Official Northstar Insurance Proof of Coverage — Eleanor Davis' }).catch(() => {});
  } else {
    showToast(`Share link copied for ${title}`);
  }
}

function escapeDocumentHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function downloadPolicyDocument(policy, title) {
  const details = (policy.details || []).map(([label, value]) => `<tr><th>${escapeDocumentHtml(label)}</th><td>${escapeDocumentHtml(value)}</td></tr>`).join('');
  const benefits = (policy.benefits || []).map(item => `<li>${escapeDocumentHtml(item)}</li>`).join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeDocumentHtml(title)}</title><style>body{font:15px/1.55 Arial,sans-serif;color:#17233d;max-width:850px;margin:36px auto;padding:0 22px}header{border-bottom:3px solid #d5a33b;padding-bottom:16px;margin-bottom:22px}h1{font-size:23px;margin:0 0 5px}h2{font-size:16px;margin:24px 0 9px;color:#1b315e}.meta{font-size:12px;color:#52617a;letter-spacing:.02em}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px;border-bottom:1px solid #e3e8ef;vertical-align:top}th{width:38%;color:#5b6678;font-weight:600}li{margin:7px 0}.foot{margin-top:28px;padding-top:12px;border-top:1px solid #e3e8ef;color:#5b6678;font-size:12px}</style></head><body><header><div class="meta">NORTHSTAR INSURANCE — PRIVATE CLIENT &amp; ESTATE</div><h1>${escapeDocumentHtml(title)}</h1><div class="meta">Northstar Private Client Portal • Member ID: NS-904821 • Updated Dec 11, 2026.</div></header><table><tr><th>Policy Number</th><td>${escapeDocumentHtml(policy.policyNumber)}</td></tr><tr><th>Member</th><td>Eleanor Davis</td></tr><tr><th>Coverage Limit / Value</th><td>${escapeDocumentHtml(policy.limit)} — ${escapeDocumentHtml(policy.limitSub)}</td></tr><tr><th>Effective Dates</th><td>Not specified in account data</td></tr><tr><th>Policy Record</th><td>${escapeDocumentHtml(policy.title)} • ${escapeDocumentHtml(policy.status)}</td></tr></table><h2>Policy Details</h2><table>${details}</table><h2>Summary</h2><p>${escapeDocumentHtml(policy.summary || '')}</p><ul>${benefits}</ul><div class="foot">Northstar Private Client Portal • Member ID: NS-904821 • Updated Dec 11, 2026.</div></body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = String(title).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
  link.href = url;
  link.download = `northstar-${safeName || 'policy-document'}.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openPolicyDocument(policy, title) {
  if (!policy) return;
  const details = (policy.details || []).map(([label, value]) => el('div', { className: 'ledger-row', style: 'align-items:flex-start;' }, [
    el('span', { style: 'font-size:12px;color:var(--muted);' }, [label]),
    el('strong', { style: 'font-size:12px;text-align:right;max-width:62%;' }, [value])
  ]));
  const summaryItems = [
    policy.summary,
    ...(policy.benefits || [])
  ].filter(Boolean);
  openModalNodes([
    modalHeader('Northstar Insurance • Policy Document', title),
    el('div', { style: 'font-size:10px;font-weight:800;letter-spacing:.035em;color:#52617a;background:#f1f5f9;border:1px solid #dbe3ed;border-radius:9px;padding:10px 12px;margin:0 0 12px;' }, ['Northstar Private Client Portal • Member ID: NS-904821 • Updated Dec 11, 2026.']),
    el('div', { className: 'card-box' }, [
      ['Document Title', title],
      ['Policy Number', policy.policyNumber],
      ['Member', 'Eleanor Davis'],
      ['Coverage Limit / Value', policy.limit + ' • ' + policy.limitSub],
      ['Effective Dates', 'Not specified in account data'],
      ['Policy Status', policy.status]
    ].map(([label, value]) => el('div', { className: 'ledger-row', style: 'align-items:flex-start;' }, [
      el('span', { style: 'font-size:12px;color:var(--muted);' }, [label]),
      el('strong', { style: 'font-size:12px;text-align:right;max-width:62%;' }, [value])
    ]))),
    el('h3', { style: 'font-size:14px;font-weight:800;color:var(--navy-deep);margin:14px 0 8px;' }, ['Policy Schedule & Details']),
    el('div', { className: 'card-box' }, details),
    el('h3', { style: 'font-size:14px;font-weight:800;color:var(--navy-deep);margin:14px 0 8px;' }, ['Summary']),
    el('ul', { style: 'padding-left:19px;margin:0 0 14px;' }, summaryItems.map(item => el('li', { style: 'font-size:12.5px;line-height:1.5;margin:0 0 8px;color:#334155;' }, [item]))),
    el('button', { type: 'button', className: 'btn-navy', onClick: () => downloadPolicyDocument(policy, title) }, ['Download HTML Summary'])
  ]);
}

function openVaultDocumentPreview(doc) {
  const policy = POLICIES.find(item => item.documents.includes(doc));
  if (policy) openPolicyDocument(policy, doc);
}
function buildIdCardsTab() {
  const autoCardContainer = el('div', { id: 'autoIdCardMount' });
  const healthCardContainer = el('div', { id: 'healthIdCardMount' });

  const profileVault = el('div', { className: 'card-box' }, [
    ['Client Name', 'Eleanor Davis'],
    ['Member ID', 'NS-904821'],
    ['Verified Payout Account', 'JPMorgan Private Client •••• 4829'],
    ['Account Profile', 'Private Client & Estate'],
    ['Face ID & Security', 'Device security controls']
  ].map(([label, value]) => el('div', { className: 'ledger-row' }, [
    el('div', null, [
      el('div', { style: 'font-size:12px;color:var(--muted);font-weight:600;' }, [label]),
      el('div', { style: 'font-size:13px;color:var(--navy-deep);font-weight:750;margin-top:3px;' }, [value])
    ]),
    el('span', { style: 'color:var(--green);font-size:11px;font-weight:800;' }, [label === 'Verified Payout Account' ? 'ON FILE' : label === 'Face ID & Security' ? 'REVIEW' : ''])
  ])));

  const household = el('div', { className: 'card-box' }, [
    ['Eleanor Davis', '100% Primary Beneficiary'],
    ['Marcus Davis', 'Rated Driver'],
    ['Max', 'Insured Pet • Golden Retriever']
  ].map(([name, detail]) => el('div', { className: 'ledger-row' }, [
    el('div', null, [
      el('div', { style: 'font-size:13px;font-weight:800;color:var(--navy-deep);' }, [name]),
      el('div', { style: 'font-size:11.5px;color:var(--muted);margin-top:2px;' }, [detail])
    ]),
    el('span', { style: 'font-size:17px;color:var(--gold);' }, ['•'])
  ])));

  const vaultDocs = POLICIES.flatMap(policy => policy.documents.map(doc => ({ policy, doc })));
  const documentVault = el('div', { className: 'card-box' }, vaultDocs.map(({ policy, doc }) => el('div', { className: 'ledger-row', style: 'align-items:center;gap:8px;' }, [
    el('div', { style: 'flex:1;min-width:0;' }, [
      el('div', { style: 'font-size:12.5px;font-weight:700;color:var(--navy-deep);' }, [doc]),
      el('div', { style: 'font-size:10.5px;color:var(--muted);margin-top:2px;' }, [policy.category + ' • #' + policy.policyNumber])
    ]),
    el('button', { type: 'button', className: 'text-action-btn', style: 'margin:0;font-size:12px;', onClick: () => openPolicyDocument(policy, doc) }, ['View']),
    el('button', { type: 'button', className: 'text-action-btn', style: 'margin:0;font-size:12px;', onClick: () => downloadPolicyDocument(policy, doc) }, ['Download'])
  ])));

  const supportServices = el('div', { className: 'card-box' }, [
    ['24/7 Roadside Dispatch', 'Tow, battery, flat tire and lockout assistance', openRoadsideModal],
    ['Private Client Advisor Concierge', 'Priority assistance • (800) 555-0199', () => showToast('Private Client Advisor contact options opened.')],
    ['Living Trust & Beneficiary Support', 'Trust #NS-EST-9901 and household records', () => openPolicyDetail('estate')]
  ].map(([title, subtitle, action]) => el('div', { className: 'ledger-row', style: 'cursor:pointer;', onClick: action }, [
    el('div', null, [
      el('div', { style: 'font-size:13px;font-weight:750;color:var(--navy-deep);' }, [title]),
      el('div', { style: 'font-size:11px;color:var(--muted);margin-top:3px;' }, [subtitle])
    ]),
    el('strong', { style: 'font-size:18px;color:var(--navy);' }, ['›'])
  ])));

  const container = el('section', { className: 'tab-view', id: 'tab-idcards' }, [
    el('div', { className: 'section-head' }, [el('h2', null, ['Account & Wallet'])]),
    el('div', { className: 'section-head' }, [el('h2', null, ['Auto Liability Digital ID Card'])]),
    el('button', { type: 'button', className: 'btn-navy', style: 'width:100%;margin:0 0 10px;', onClick: () => openFullScreenIdCard('auto') }, ['View Full-Screen Auto ID Card']),
    autoCardContainer,
    buildCardActionToolbar('Auto Insurance ID Card'),
    buildAppleWalletBadge('Auto Insurance ID Card'),
    el('div', { className: 'section-head' }, [el('h2', null, ['Health & Rx Digital ID Card'])]),
    el('button', { type: 'button', className: 'btn-navy', style: 'width:100%;margin:0 0 10px;', onClick: () => openFullScreenIdCard('health') }, ['View Full-Screen Health ID Card']),
    healthCardContainer,
    buildCardActionToolbar('Health Insurance ID Card'),
    buildAppleWalletBadge('Health Insurance ID Card'),
    el('div', { className: 'section-head' }, [el('h2', null, ['Client Profile & Verified Payout Account'])]),
    profileVault,
    el('div', { style: 'font-size:10.5px;line-height:1.4;color:var(--muted);padding:0 3px;margin-top:-6px;' }, ['Payout and security details are displayed for reference; live bank connectivity and biometric verification are not enabled.']),
    el('div', { className: 'section-head' }, [el('h2', null, ['Covered Beneficiaries & Household Members'])]),
    household,
    el('div', { className: 'section-head' }, [el('h2', null, ['Estate & Legal Document Vault'])]),
    documentVault,
    el('div', { className: 'section-head' }, [el('h2', null, ['24/7 Support & Private Client Concierge'])]),
    supportServices,
    el('button', {
      type: 'button',
      className: 'btn-outline',
      style: 'margin:14px 0 24px;border-color:#b91c1c;color:#b91c1c;',
      onClick: handleLogout
    }, ['Sign Out'])
  ]);

  setTimeout(renderAutoIdCard, 0);
  setTimeout(renderHealthIdCard, 0);
  return container;
}


function renderHealthIdCard(mountOverride = null) {
  const mount = mountOverride || document.getElementById('healthIdCardMount');
  if (!mount) return;
  mount.innerHTML = '';

  const header = el('div', { className: 'id-header-bar' }, [
    el('div', { className: 'id-insurer-brand' }, [
      el('div', { className: 'id-mini-shield' }, [el('strong', { style: 'color:#fff;font-size:15px;' }, ['N'])]),
      el('div', null, [
        el('div', { style: 'font-size:13.5px;font-weight:800;letter-spacing:0.05em;' }, ['NORTHSTAR PLATINUM PPO']),
        el('div', { style: 'font-size:10px;color:rgba(255,255,255,.78);' }, [healthCardFlipped ? 'CARD BACK • PHARMACY & SUPPORT' : 'CARD FRONT • MEDICAL COVERAGE'])
      ])
    ]),
    el('button', {
      type: 'button',
      className: 'flip-toggle-btn',
      onClick: () => {
        healthCardFlipped = !healthCardFlipped;
        renderHealthIdCard(mount);
      }
    }, [healthCardFlipped ? '↻ View Front' : '↻ View Back'])
  ]);

  const frontGrid = el('div', { className: 'id-data-grid' }, [
    el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['Member Name']), el('div', { className: 'id-field-value' }, ['ELEANOR DAVIS'])]),
    el('div', null, [el('div', { className: 'id-field-label' }, ['Member ID']), el('div', { className: 'id-field-mono' }, ['NST88492014'])]),
    el('div', null, [el('div', { className: 'id-field-label' }, ['Group Number']), el('div', { className: 'id-field-mono' }, ['GRP-77410-TX'])]),
    el('div', null, [el('div', { className: 'id-field-label' }, ['Office Copays']), el('div', { className: 'id-field-value' }, ['$20 PCP / $40 Spec'])]),
    el('div', null, [el('div', { className: 'id-field-label' }, ['Urgent / ER']), el('div', { className: 'id-field-value' }, ['$35 Urgent / $150 ER'])])
  ]);

  const backGrid = el('div', { className: 'id-data-grid' }, [
    el('div', null, [el('div', { className: 'id-field-label' }, ['Rx BIN']), el('div', { className: 'id-field-mono' }, ['610014'])]),
    el('div', null, [el('div', { className: 'id-field-label' }, ['Rx PCN']), el('div', { className: 'id-field-mono' }, ['NSTRX01'])]),
    el('div', null, [el('div', { className: 'id-field-label' }, ['Rx Group']), el('div', { className: 'id-field-mono' }, ['RX77410'])]),
    el('div', null, [el('div', { className: 'id-field-label' }, ['Deductible / OOP']), el('div', { className: 'id-field-value' }, ['$1,500 / $4,000'])]),
    el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['Provider Claims Submission']), el('div', { style: 'font-size:12px;color:#e2e8f0;' }, ['EDI Payer ID: 87726 • PO Box 90412, Austin, TX 78709'])])
  ]);

  const footer = el('div', { className: 'id-card-footer-strip' }, [
    el('span', null, ['24/7 Member Services:']),
    el('strong', { style: 'color:#f8e5b8;font-size:13.5px;' }, ['1-800-555-0142'])
  ]);

  mount.appendChild(el('div', { className: 'us-id-card health-theme' }, [
    header,
    healthCardFlipped ? backGrid : frontGrid,
    footer
  ]));
}


const POLICY_PHOTO_FALLBACK = 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1400&q=85';

function buildPolicyPhoto(p) {
  return el('img', {
    src: p.image,
    alt: p.photoAlt || p.category,
    loading: 'lazy',
    decoding: 'async',
    style: 'display:block;width:100%;height:100%;object-fit:cover;',
    onError: e => {
      const img = e.currentTarget;
      if (img.dataset.fallbackApplied === 'true') return;
      img.dataset.fallbackApplied = 'true';
      img.src = POLICY_PHOTO_FALLBACK;
    }
  });
}

function buildPolicyCard(p) {
  return el('article', { className: 'policy-card', onClick: () => openPolicyDetail(p.id) }, [
    el('div', { className: 'policy-img-wrap' }, [
      buildPolicyPhoto(p),
      el('div', { className: 'policy-img-overlay' }, [
        el('div', { className: 'badge-row' }, [
          el('span', { className: 'cat-tag' }, [p.category]),
          el('span', { className: 'status-badge ' + p.statusClass }, [p.status])
        ]),
        el('div', { className: 'policy-img-title' }, [p.title])
      ])
    ]),
    el('div', { className: 'policy-card-body' }, [
      el('div', null, [
        el('div', { className: 'policy-meta-main' }, ['Policy #' + p.policyNumber]),
        el('div', { className: 'policy-meta-sub' }, [p.summary])
      ]),
      el('div', { className: 'policy-limit' }, [
        el('strong', null, [p.limit]),
        el('span', null, [p.limitSub])
      ])
    ])
  ]);
}
/* ===== 9. POLICY FILTERS, MODALS, NORTHSTAR AI & INITIALIZATION ===== */
function renderList(id, items) {
  const box = document.getElementById(id);
  if (!box) return;
  box.innerHTML = '';
  items.forEach(p => box.appendChild(buildPolicyCard(p)));
}

function filterPolicies(group, btn) {
  document.querySelectorAll('#policyFilters .f-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  renderList('allPoliciesList', group === 'all' ? POLICIES : POLICIES.filter(p => p.group === group));
}

function openModalNodes(nodes) {
  const backdrop = document.getElementById('modalBackdrop');
  const box = document.getElementById('modalContent');
  if (!backdrop || !box) return;
  if (!backdrop.classList.contains('open')) {
    saveCurrentScroll();
    navStack.push({
      type: 'modal',
      tab: currentDashTab,
      scroll: getActiveScrollContainer()?.scrollTop || 0
    });
    try { window.history.pushState(nsState('app'), '', window.location.pathname); } catch (e) {}
  }
  box.replaceChildren();
  nodes.forEach(n => { if (n) box.appendChild(n); });
  backdrop.classList.add('open');
}

function closeModal(fromPopState = false) {
  const backdrop = document.getElementById('modalBackdrop');
  if (!backdrop?.classList.contains('open')) return;
  if (!fromPopState) {
    // Let the single popstate handler close the modal and update the JS stack.
    historyBackWithFallback();
    return;
  }
  backdrop.classList.remove('open');
  const top = navStack[navStack.length - 1];
  if (top?.type === 'modal') navStack.pop();
}

function closeModalOnBg(e) {
  if (e.target.id === 'modalBackdrop') closeModal();
}

function modalHeader(eyebrow, title) {
  return el('div', { className: 'modal-top' }, [
    el('div', null, [
      el('div', { style: 'font-size:11px;font-weight:800;color:var(--gold-dark);text-transform:uppercase;' }, [eyebrow]),
      el('h2', { style: 'font-size:18px;font-weight:800;color:var(--navy-deep);' }, [title])
    ]),
    el('button', { type: 'button', className: 'close-btn', 'aria-label': 'Close', onClick: closeModal }, ['✕'])
  ]);
}

function openPolicyDetail(id) {
  const p = POLICIES.find(item => item.id === id);
  if (!p) return;
  openDashboardScreen('Policy Details', p.category + ' • #' + p.policyNumber, [
    el('h2', { style: 'font-size:16px;font-weight:800;color:var(--navy-deep);margin:0 0 12px;' }, [p.title]),
    el('div', { className: 'policy-img-wrap', style: 'border-radius:14px;margin-bottom:12px;overflow:hidden;' }, [
      buildPolicyPhoto(p)
    ]),
    el('div', { className: 'card-box' }, p.details.map(([k, v]) => el('div', { className: 'ledger-row' }, [
      el('span', { style: 'font-size:12.5px;color:var(--muted);' }, [k]),
      el('strong', { style: 'font-size:12.5px;text-align:right;max-width:60%;' }, [v])
    ]))),
    el('h3', { style: 'font-size:13.5px;font-weight:800;margin:10px 0 6px;' }, ['Included Coverages & Benefits']),
    el('ul', { style: 'padding-left:18px;margin-bottom:14px;' }, p.benefits.map(b => el('li', { style: 'margin-bottom:6px;font-size:13px;' }, [b]))),
    el('h3', { style: 'font-size:13.5px;font-weight:800;margin:10px 0 6px;' }, ['Policy Documents']),
    el('div', { className: 'card-box' }, p.documents.map(doc => el('div', { className: 'ledger-row', style: 'align-items:center;gap:8px;' }, [
      el('span', { style: 'font-size:12.5px;font-weight:600;flex:1;min-width:0;' }, [doc]),
      el('button', { type: 'button', className: 'text-action-btn', style: 'margin:0;font-size:12px;', onClick: () => openPolicyDocument(p, doc) }, ['View']),
      el('button', { type: 'button', className: 'text-action-btn', style: 'margin:0;font-size:12px;', onClick: () => downloadPolicyDocument(p, doc) }, ['Download'])
    ]))),
    el('button', {
      type: 'button',
      className: 'btn-navy',
      onClick: () => p.id === 'life' ? switchTab('claims') : openDashboardTabFromScreen('idcards')
    }, [p.id === 'life' ? 'Track $5M Claim' : 'View Digital ID Card'])
  ]);
}

function openNotificationsModal() {
  const items = [
    ['Fedwire Disbursement Notice', '$5,000,000.00 • Claim #CLM-LF-88410', 'Scheduled notice: Dec 10–12, 2026 • JPMorgan Private Client •••• 4829', 'PENDING'],
    ['Auto-Pay Confirmation', '$412.80 • Visa Private Client •••• 7741', 'Auto-Pay is scheduled for Dec 20, 2026; this notice does not indicate a completed payment.', 'SCHEDULED'],
    ['Trust Update', 'Davis Family Living Trust • #NS-EST-9901', 'Successor Trustee access update listed for Eleanor Davis • Nov 15, 2026.', 'UPDATED']
  ];

  openDashboardScreen('Notifications', 'Recent Account Activity', [
    el('div', { className: 'card-box' }, items.map(([title, amount, detail, status]) => el('div', { className: 'ledger-row', style: 'align-items:flex-start;padding:13px 0;' }, [
      el('div', null, [
        el('div', { style: 'font-size:13px;font-weight:800;color:var(--navy-deep);' }, [title]),
        el('div', { style: 'font-size:13px;font-weight:750;color:var(--navy);margin-top:4px;' }, [amount]),
        el('div', { style: 'font-size:11.5px;line-height:1.45;color:var(--muted);margin-top:4px;' }, [detail])
      ]),
      el('span', { style: 'font-size:9px;font-weight:800;letter-spacing:.04em;color:#9a6b12;background:#fdf6e7;border-radius:6px;padding:5px 7px;white-space:nowrap;' }, [status])
    ]))),
    el('div', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-top:10px;' }, ['Disbursement remains pending; no transfer confirmation has been recorded. Auto-Pay remains scheduled; payment has not been processed.'])
  ]);
}

const northstarAccountPrefs = {
  notifications: (() => { try { return { claims: true, billing: true, policy: true, security: true, ...JSON.parse(sessionStorage.getItem('northstarNotificationPrefs') || '{}') }; } catch (e) { return { claims: true, billing: true, policy: true, security: true }; } })(),
  faceId: sessionStorage.getItem('northstarFaceIdPreference') === 'true'
};

function accountActionRow(title, subtitle, action, danger = false) {
  return el('button', {
    type: 'button',
    className: danger ? 'btn-outline' : 'btn-navy',
    style: 'width:100%;text-align:left;display:flex;justify-content:space-between;align-items:center;margin:0 0 9px;' + (danger ? 'border-color:#b91c1c;color:#b91c1c;' : ''),
    onClick: action
  }, [
    el('span', null, [
      el('span', { style: 'display:block;font-size:13px;font-weight:800;' }, [title]),
      el('span', { style: 'display:block;font-size:10.5px;font-weight:500;opacity:.75;margin-top:3px;' }, [subtitle])
    ]),
    el('strong', { style: 'font-size:18px;' }, ['›'])
  ]);
}

function openProfileModal() {
  openDashboardScreen('Account Profile', 'Account & Security', [
    el('div', { className: 'card-box' }, [
      el('div', { style: 'display:flex;align-items:center;gap:12px;margin-bottom:15px;' }, [
        el('div', { className: 'avatar-btn', style: 'width:48px;height:48px;display:grid;place-items:center;' }, ['ED']),
        el('div', null, [
          el('div', { style: 'font-size:16px;font-weight:850;color:var(--navy-deep);' }, ['Eleanor Davis']),
          el('div', { style: 'font-size:11px;color:var(--muted);margin-top:3px;' }, ['Private Client & Estate'])
        ])
      ]),
      ...[
        ['Account Holder', 'Eleanor Davis'],
        ['Member ID', 'NS-904821'],
        ['Email Address', 'eleanordavis088@gmail.com'],
        ['Verified Payout Account', 'JPMorgan Private Client •••• 4829']
      ].map(([k, v]) => el('div', { className: 'ledger-row' }, [
        el('span', { style: 'font-size:12px;color:var(--muted);' }, [k]),
        el('strong', { style: 'font-size:12px;text-align:right;max-width:60%;' }, [v])
      ]))
    ]),
    accountActionRow('Terms of Use', 'Read the portal terms', openTermsScreen),
    accountActionRow('Privacy Notice', 'How information is handled in this portal', openPrivacyScreen),
    accountActionRow('Settings', 'Account preferences and app information', openSettingsScreen),
    accountActionRow('Northstar Rewards', 'View sample member rewards', openRewardsScreen),
    accountActionRow('Empty States', 'Preview no-record and empty-list screens', openEmptyStatesScreen),
    accountActionRow('Connection Status', 'View current network availability', openOfflineStateScreen),
    accountActionRow('Session Timeout', 'Preview the expired-session screen', openSessionTimeoutScreen),
    accountActionRow('Contact Us', 'Prepare a message for client support', openContactUsScreen),
    accountActionRow('Help & FAQ', 'Answers to common account questions', openHelpFaqScreen),
    accountActionRow('Find an Agent', 'Explore agent support by location', openFindAgentScreen),
    accountActionRow('Documents Center', 'View and download policy documents', openDocumentsCenter),
    accountActionRow('Change Password', 'Update your sign-in password', openChangePasswordScreen),
    accountActionRow('Notification Settings', 'Choose the alerts you receive', openNotificationSettingsScreen),
    accountActionRow('Face ID & Device Security', 'Manage this device preference', openFaceIdSettingsScreen),
    accountActionRow('Sign Out', 'End this Northstar session', openSignOutScreen, true),
    el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);' }, ['Profile information is sample account data in this prototype.'])
  ]);
}

function openSignOutScreen() {
  openDashboardScreen('Sign Out', 'Account Security', [
    el('div', { className: 'card-box' }, [
      el('div', { style: 'font-size:15px;font-weight:850;color:var(--navy-deep);' }, ['Are you sure you want to sign out?']),
      el('p', { style: 'font-size:12px;line-height:1.55;color:var(--muted);margin-top:8px;' }, ['You will be returned to the Northstar sign-in screen. Any unsaved changes in this demo session may be lost.']),
      el('button', { type: 'button', className: 'btn-navy', style: 'width:100%;margin-top:14px;background:#b91c1c;', onClick: handleLogout }, ['Sign Out']),
      el('button', { type: 'button', className: 'btn-outline', style: 'width:100%;margin-top:9px;', onClick: closeDashboardScreen }, ['Stay Signed In'])
    ])
  ]);
}

function accountFieldLabel(value) {
  return el('label', { style: 'display:block;font-size:12px;font-weight:750;color:var(--navy-deep);margin:13px 0 6px;' }, [value]);
}

function accountInput(type, placeholder, autocomplete) {
  return el('input', {
    type,
    placeholder,
    autocomplete: autocomplete || 'off',
    style: 'display:block;width:100%;min-height:48px;border:1.5px solid #cbd5e1;border-radius:11px;padding:11px 13px;background:#fff;font-size:16px;color:#0f172a;box-sizing:border-box;'
  });
}

function openChangePasswordScreen() {
  const current = accountInput('password', 'Current password', 'current-password');
  const next = accountInput('password', 'New password (at least 8 characters)', 'new-password');
  const confirm = accountInput('password', 'Confirm new password', 'new-password');
  const status = el('p', { style: 'font-size:12px;line-height:1.5;color:var(--muted);margin-top:10px;' }, ['Your new password will be sent to the connected sign-in service for update.']);
  const save = el('button', { type: 'button', className: 'btn-navy', style: 'width:100%;margin-top:15px;' }, ['Update Password']);
  save.addEventListener('click', async () => {
    const oldPassword = current.value;
    const newPassword = next.value;
    if (!oldPassword || !newPassword || !confirm.value) { status.textContent = 'Enter all three password fields.'; return; }
    if (newPassword.length < 8) { status.textContent = 'Use at least 8 characters for your new password.'; return; }
    if (newPassword !== confirm.value) { status.textContent = 'The new passwords do not match.'; return; }
    if (newPassword === oldPassword) { status.textContent = 'Choose a password different from your current password.'; return; }
    save.disabled = true; save.textContent = 'Updating…';
    try {
      const { error: verifyError } = await window.northstarSupabase.auth.signInWithPassword({
        email: 'eleanordavis088@gmail.com', password: oldPassword
      });
      if (verifyError) throw verifyError;
      const { error } = await window.northstarSupabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      current.value = ''; next.value = ''; confirm.value = '';
      status.textContent = 'Password updated successfully.';
      showToast('Your password has been updated.');
    } catch (error) {
      status.textContent = error.message || 'Password could not be updated. Please try again.';
    } finally {
      save.disabled = false; save.textContent = 'Update Password';
    }
  });
  openDashboardScreen('Change Password', 'Account Security', [
    el('div', { className: 'card-box' }, [
      accountFieldLabel('Current password'), current,
      accountFieldLabel('New password'), next,
      accountFieldLabel('Confirm new password'), confirm,
      status, save
    ]),
    el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);' }, ['Password changes require a valid connected Supabase session.'])
  ]);
}

function openNotificationSettingsScreen() {
  const descriptions = {
    claims: ['Claims & Updates', 'Claim status changes and adjuster messages'],
    billing: ['Billing & Payments', 'Statements, due dates and payment notices'],
    policy: ['Policy & Coverage', 'Renewals, documents and coverage changes'],
    security: ['Security Alerts', 'Sign-in and account security activity']
  };
  const rows = Object.entries(descriptions).map(([key, [title, subtitle]]) => {
    const input = el('input', { type: 'checkbox', checked: northstarAccountPrefs.notifications[key], style: 'width:22px;height:22px;accent-color:var(--navy);' });
    input.addEventListener('change', () => {
      northstarAccountPrefs.notifications[key] = input.checked;
      sessionStorage.setItem('northstarNotificationPrefs', JSON.stringify(northstarAccountPrefs.notifications));
      showToast(title + (input.checked ? ' enabled' : ' muted'));
    });
    return el('div', { className: 'ledger-row', style: 'align-items:center;gap:12px;' }, [
      el('div', { style: 'flex:1;' }, [
        el('div', { style: 'font-size:13px;font-weight:800;color:var(--navy-deep);' }, [title]),
        el('div', { style: 'font-size:11px;color:var(--muted);margin-top:3px;' }, [subtitle])
      ]), input
    ]);
  });
  openDashboardScreen('Notification Settings', 'Preferences', [
    el('div', { className: 'card-box' }, rows),
    el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);margin-top:10px;' }, ['These notification preferences are saved for this browser session only. Push and email delivery are not connected in this prototype.'])
  ]);
}

function openFaceIdSettingsScreen() {
  const input = el('input', { type: 'checkbox', checked: northstarAccountPrefs.faceId, style: 'width:24px;height:24px;accent-color:var(--navy);' });
  const state = el('div', { style: 'font-size:12px;color:var(--muted);margin-top:8px;' }, [northstarAccountPrefs.faceId ? 'Preference enabled on this screen.' : 'Preference currently off.']);
  input.addEventListener('change', () => {
    northstarAccountPrefs.faceId = input.checked;
    sessionStorage.setItem('northstarFaceIdPreference', input.checked ? 'true' : 'false');
    state.textContent = input.checked ? 'Face ID preference enabled for this prototype.' : 'Face ID preference turned off.';
    showToast(input.checked ? 'Face ID preference enabled' : 'Face ID preference disabled');
  });
  openDashboardScreen('Face ID & Security', 'Device Preferences', [
    el('div', { className: 'card-box' }, [
      el('div', { className: 'ledger-row', style: 'align-items:center;gap:12px;' }, [
        el('div', { style: 'flex:1;' }, [
          el('div', { style: 'font-size:14px;font-weight:800;color:var(--navy-deep);' }, ['Use Face ID']),
          el('div', { style: 'font-size:11px;color:var(--muted);margin-top:4px;' }, ['Remember this preference for this browser session'])
        ]), input
      ]),
      state
    ]),
    el('div', { style: 'font-size:11px;line-height:1.55;color:var(--muted);background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-top:10px;' }, [
      'This is a demonstration preference only. The app does not invoke Apple LocalAuthentication, enroll biometrics, or use Face ID to unlock the account.'
    ])
  ]);
}

function openNewClaimModal() {
  const claim = { policy: 'Auto Insurance • #NS-88412', type: 'Auto accident', date: '', location: '', description: '', photos: [] };
  let step = 1;
  const root = el('div', { className: 'claim-wizard' });
  const fieldLabel = text => el('label', { style: 'display:block;font-size:12px;font-weight:700;color:var(--navy-deep);margin:12px 0 5px;' }, [text]);
  const inputStyle = 'width:100%;min-height:46px;border:1.5px solid #cbd5e1;border-radius:10px;padding:10px 12px;background:#fff;font-size:16px;color:#0f172a;';
  const render = () => {
    root.replaceChildren();
    if (step <= 4) {
      root.appendChild(el('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;' }, [
        el('strong', { style: 'font-size:12px;color:var(--navy-deep);' }, ['STEP ' + step + ' OF 4']),
        el('span', { style: 'font-size:11px;color:var(--muted);' }, [['Policy & incident','Date & location','Details & photos','Review'][step - 1]])
      ]));
      const track = el('div', { style: 'height:5px;background:#e2e8f0;border-radius:99px;overflow:hidden;margin-bottom:18px;' });
      track.appendChild(el('div', { style: 'height:100%;width:' + (step * 25) + '%;background:linear-gradient(90deg,var(--navy),var(--gold));border-radius:99px;' }));
      root.appendChild(track);
    }
    if (step === 1) {
      root.appendChild(el('h3', { style: 'font-size:16px;font-weight:800;color:var(--navy-deep);' }, ['Which policy is affected?']));
      root.appendChild(fieldLabel('Select policy'));
      const policy = el('select', { style: inputStyle });
      ['Auto Insurance • #NS-88412','Homeowners • #NS-77319','Health & Medical • #NS-66204','Umbrella • #NS-44102'].forEach(value => policy.appendChild(el('option', { value }, [value])));
      policy.value = claim.policy;
      policy.addEventListener('change', () => { claim.policy = policy.value; });
      root.appendChild(policy);
      root.appendChild(fieldLabel('What happened?'));
      const type = el('select', { style: inputStyle });
      ['Auto accident','Glass damage','Weather / hail','Property damage','Medical / health event','Other'].forEach(value => type.appendChild(el('option', { value }, [value])));
      type.value = claim.type;
      type.addEventListener('change', () => { claim.type = type.value; });
      root.appendChild(type);
      root.appendChild(el('p', { style: 'font-size:12px;color:var(--muted);margin-top:12px;' }, ['Choose the policy and incident category that best match your report.']));
    } else if (step === 2) {
      root.appendChild(el('h3', { style: 'font-size:16px;font-weight:800;color:var(--navy-deep);' }, ['When and where did it happen?']));
      root.appendChild(fieldLabel('Date of incident'));
      const date = el('input', { type: 'date', style: inputStyle, max: new Date().toISOString().slice(0,10), value: claim.date });
      date.addEventListener('change', () => { claim.date = date.value; });
      root.appendChild(date);
      root.appendChild(fieldLabel('Incident location'));
      const location = el('input', { type: 'text', style: inputStyle, placeholder: 'Street, city, state or ZIP', value: claim.location, autocomplete: 'street-address' });
      location.addEventListener('input', () => { claim.location = location.value; });
      root.appendChild(location);
      root.appendChild(el('p', { style: 'font-size:12px;color:var(--muted);margin-top:12px;' }, ['If the exact address is unknown, enter the nearest street or landmark.']));
    } else if (step === 3) {
      root.appendChild(el('h3', { style: 'font-size:16px;font-weight:800;color:var(--navy-deep);' }, ['Tell us what happened']));
      root.appendChild(fieldLabel('Incident description'));
      const description = el('textarea', { style: inputStyle + 'min-height:118px;resize:vertical;', placeholder: 'Describe what happened, the damage or loss, and anyone involved.' });
      description.value = claim.description;
      description.addEventListener('input', () => { claim.description = description.value; });
      root.appendChild(description);
      root.appendChild(fieldLabel('Photos or supporting images (optional)'));
      const files = el('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'width:100%;font-size:16px;padding:10px 0;' });
      files.addEventListener('change', () => {
        claim.photos = Array.from(files.files || []).map(file => file.name);
        renderPhotoNames();
      });
      root.appendChild(files);
      const photoList = el('div', { id: 'claimPhotoNames', style: 'font-size:12px;color:var(--muted);margin-top:4px;' });
      root.appendChild(photoList);
      const renderPhotoNames = () => {
        photoList.textContent = claim.photos.length ? claim.photos.join(' • ') : 'No photos selected.';
      };
      renderPhotoNames();
      root.appendChild(el('p', { style: 'font-size:11px;color:var(--muted);margin-top:10px;' }, ['Selected images stay on this device in this prototype; they are not uploaded to an insurer.']));
    } else if (step === 4) {
      root.appendChild(el('h3', { style: 'font-size:16px;font-weight:800;color:var(--navy-deep);' }, ['Review your claim report']));
      const rows = [
        ['Policy', claim.policy], ['Incident', claim.type], ['Date', claim.date], ['Location', claim.location], ['Description', claim.description], ['Photos', claim.photos.length ? claim.photos.join(', ') : 'None attached']
      ];
      root.appendChild(el('div', { className: 'card-box', style: 'margin-top:14px;' }, rows.map(([label,value]) => el('div', { className: 'ledger-row', style: 'align-items:flex-start;' }, [
        el('span', { style: 'font-size:11.5px;color:var(--muted);min-width:82px;' }, [label]),
        el('strong', { style: 'font-size:12px;text-align:right;max-width:68%;overflow-wrap:anywhere;' }, [value || '—'])
      ]))));
      root.appendChild(el('p', { style: 'font-size:12px;color:var(--muted);line-height:1.5;' }, ['Please check these details. Selecting Submit creates a demo claim record for this prototype; it does not send a real claim to an insurance company.']));
    }
    if (step <= 4) {
      const actions = el('div', { style: 'display:flex;gap:10px;margin-top:18px;' });
      if (step > 1) actions.appendChild(el('button', { type: 'button', className: 'btn-navy', style: 'flex:1;height:46px;background:#fff;color:var(--navy);border:1.5px solid var(--navy);box-shadow:none;', onClick: () => { step -= 1; render(); } }, ['Back']));
      actions.appendChild(el('button', { type: 'button', className: 'btn-navy', style: 'flex:2;', onClick: next }, [step === 4 ? 'Submit Claim Report' : 'Continue']));
      root.appendChild(actions);
      if (step === 1) root.appendChild(el('button', { type: 'button', style: 'width:100%;border:0;background:transparent;color:var(--muted);padding:14px;font-size:13px;', onClick: closeDashboardScreen }, ['Cancel']));
    }
  };
  const next = () => {
    if (step === 2) {
      if (!claim.date || !claim.location.trim()) { showToast('Enter the incident date and location to continue.'); return; }
      if (claim.date > new Date().toISOString().slice(0,10)) { showToast('The incident date cannot be in the future.'); return; }
    }
    if (step === 3 && claim.description.trim().length < 15) { showToast('Please add a little more detail about what happened.'); return; }
    if (step < 4) { step += 1; render(); return; }
    const confirmation = el('div', { className: 'card-box', style: 'text-align:center;padding:26px 18px;' }, [
      el('div', { style: 'width:58px;height:58px;border-radius:50%;display:grid;place-items:center;margin:0 auto 14px;background:#e8f5ed;color:#16834a;font-size:30px;font-weight:800;' }, ['✓']),
      el('h3', { style: 'font-size:18px;font-weight:800;color:var(--navy-deep);' }, ['Claim report created']),
      el('p', { style: 'font-size:12px;color:var(--muted);margin:8px 0 16px;' }, ['Your demo claim reference is']),
      el('strong', { style: 'font-size:19px;color:var(--navy);' }, ['#CLM-95104']),
      el('p', { style: 'font-size:12px;color:var(--muted);line-height:1.5;margin:14px 0 18px;' }, ['This is a prototype confirmation only. No real claim was submitted and no adjuster has been assigned.']),
      el('button', { type: 'button', className: 'btn-navy', onClick: () => { closeDashboardScreen(); switchTab('claims'); } }, ['Return to Claims'])
    ]);
    root.replaceChildren(confirmation);
    showToast('Demo claim #CLM-95104 created.');
  };
  render();
  openDashboardScreen('File a Claim', 'Claims Center • Guided Report', [root]);
}


function openRoadsideModal() {
  openDashboardScreen('Roadside Help', '24/7 Emergency Dispatch', [
    el('form', {
      onSubmit: e => {
        e.preventDefault();
        closeDashboardScreen();
        showToast('Roadside technician dispatched! ETA: 18 mins.');
      }
    }, [
      el('label', { style: 'font-size:12px;font-weight:700;' }, ['Service Needed']),
      el('select', { className: 'form-input' }, ['Tow Truck (Up to 100 miles)', 'Dead Battery Jump-Start', 'Flat Tire Change', 'Lockout Service'].map(o => el('option', null, [o]))),
      el('label', { style: 'font-size:12px;font-weight:700;' }, ['Current Location']),
      el('input', { type: 'text', className: 'form-input', value: 'I-35 North, Austin, TX (GPS)', required: 'true' }),
      el('button', { type: 'submit', className: 'btn-navy' }, ['Dispatch Help Now'])
    ])
  ]);
}


/* ===== BATCH C: PAYMENT RECEIPT & LOCAL DEMO PAYMENT STATE ===== */
const northstarPaymentState = {
  methods: [{ id: 'visa-7741', type: 'card', label: 'Visa Private Client', last4: '7741', primary: true }],
  payments: [
    { id: 'PMT-99281', date: 'Nov 20, 2026', method: 'Visa •••• 7741', amount: '$412.80', status: 'Paid' },
    { id: 'PMT-98104', date: 'Oct 20, 2026', method: 'Visa •••• 7741', amount: '$412.80', status: 'Paid' },
    { id: 'PMT-96882', date: 'Sep 20, 2026', method: 'Visa •••• 7741', amount: '$412.80', status: 'Paid' }
  ],
  autopay: true,
  nextPayment: 'Dec 20, 2026'
};
let latestDemoReceipt = null;


/* ===== BATCH C: PAYMENT METHODS ===== */

/* ===== BATCH C: AUTOPAY SETUP ===== */

/* ===== BATCH C: PAYMENT HISTORY ===== */
function openPaymentHistory() {
  const root = el('div', null, []);
  const rows = northstarPaymentState.payments.map(payment => el('div', { className: 'card-box', style: 'padding:13px;margin-bottom:10px;' }, [
    el('div', { className: 'ledger-row' }, [
      el('div', null, [
        el('div', { style: 'font-size:13px;font-weight:800;color:var(--navy-deep);' }, [payment.date]),
        el('div', { style: 'font-size:11px;color:var(--muted);margin-top:3px;' }, [payment.id + ' • ' + payment.method])
      ]),
      el('div', { style: 'text-align:right;' }, [
        el('strong', { style: 'font-size:13px;color:var(--green);' }, [payment.amount]),
        el('div', { style: 'font-size:10px;color:var(--muted);margin-top:3px;' }, [payment.status])
      ])
    ]),
    el('button', { type: 'button', className: 'text-link-btn', style: 'margin-top:8px;', onClick: () => openPaymentReceipt(payment) }, ['View Receipt ›'])
  ]));
  if (!rows.length) root.appendChild(el('div', { className: 'card-box', style: 'padding:18px;text-align:center;color:var(--muted);' }, ['No payments to display yet.']));
  else rows.forEach(row => root.appendChild(row));
  root.appendChild(el('p', { style: 'font-size:11px;color:var(--muted);line-height:1.5;margin-top:8px;' }, ['Payment history contains sample records and any receipts created during this browser session. It is not connected to a payment processor or insurer ledger.']));
  openDashboardScreen('Payment History', 'Billing • Past Transactions', [root]);
}

function openAutopaySetup() {
  const root = el('div', null, []);
  const enabled = el('input', { type: 'checkbox', style: 'width:20px;height:20px;accent-color:var(--navy);' });
  enabled.checked = !!northstarPaymentState.autopay;
  const day = el('select', { className: 'form-input' }, [
    el('option', { value: '20' }, ['20th of each month']),
    el('option', { value: '15' }, ['15th of each month']),
    el('option', { value: '25' }, ['25th of each month'])
  ]);
  day.value = northstarPaymentState.autopayDay || '20';
  const method = el('select', { className: 'form-input' }, northstarPaymentState.methods.map(item => el('option', { value: item.id }, [(item.label + ' •••• ' + item.last4)])));
  const selected = northstarPaymentState.methods.find(item => item.primary) || northstarPaymentState.methods[0];
  if (selected) method.value = selected.id;
  root.append(
    el('div', { className: 'card-box', style: 'padding:16px;margin-bottom:14px;' }, [
      el('div', { className: 'ledger-row' }, [
        el('div', null, [
          el('div', { style: 'font-size:14px;font-weight:800;color:var(--navy-deep);' }, ['Automatic premium payments']),
          el('div', { style: 'font-size:11px;color:var(--muted);margin-top:4px;' }, ['Choose whether the monthly statement is marked for automatic payment.'])
        ]),
        enabled
      ]),
      el('div', { style: 'font-size:12px;color:var(--muted);line-height:1.5;margin-top:12px;' }, ['Current statement: $412.80 • Next scheduled date: ' + northstarPaymentState.nextPayment])
    ]),
    el('label', { className: 'form-label' }, ['Payment day']),
    day,
    el('label', { className: 'form-label', style: 'margin-top:12px;' }, ['Payment method']),
    method,
    el('button', { type: 'button', className: 'btn-navy', style: 'margin-top:18px;', onClick: () => {
      northstarPaymentState.autopay = enabled.checked;
      northstarPaymentState.autopayDay = day.value;
      northstarPaymentState.methods.forEach(item => item.primary = item.id === method.value);
      northstarPaymentState.nextPayment = 'Dec ' + day.value + ', 2026';
      showToast(enabled.checked ? 'Demo Auto-Pay preferences saved.' : 'Demo Auto-Pay turned off.');
      closeDashboardScreen();
    } }, ['Save Auto-Pay Settings']),
    el('p', { style: 'font-size:11px;color:var(--muted);line-height:1.5;margin-top:12px;' }, ['This setting changes only the local demonstration state. It does not authorize recurring withdrawals or contact a bank.'])
  );
  openDashboardScreen('Auto-Pay Setup', 'Billing • Recurring Payments', [root]);
}

function openPaymentMethods() {
  const root = el('div', null, []);
  const render = () => {
    root.replaceChildren();
    root.appendChild(el('p', { style: 'font-size:12px;color:var(--muted);line-height:1.5;margin-bottom:12px;' }, ['Manage the demo cards and bank accounts available for premium payments. Full account details are never saved in this prototype.']));
    northstarPaymentState.methods.forEach(method => {
      root.appendChild(el('div', { className: 'card-box', style: 'padding:13px;margin-bottom:10px;' }, [
        el('div', { className: 'ledger-row' }, [
          el('div', null, [
            el('div', { style: 'font-size:13px;font-weight:800;color:var(--navy-deep);' }, [method.label]),
            el('div', { style: 'font-size:11px;color:var(--muted);margin-top:3px;' }, [(method.type === 'bank' ? 'Bank account' : 'Card') + ' •••• ' + method.last4])
          ]),
          method.primary ? el('span', { className: 'status-badge status-active' }, ['Default']) : el('button', { type: 'button', className: 'text-link-btn', onClick: () => { northstarPaymentState.methods.forEach(x => x.primary = x.id === method.id); render(); showToast('Default payment method updated.'); } }, ['Set default'])
        ]),
        el('button', { type: 'button', className: 'text-link-btn', style: 'margin-top:9px;color:#b42318;', onClick: () => {
          if (northstarPaymentState.methods.length === 1) { showToast('Keep at least one payment method on file.'); return; }
          northstarPaymentState.methods = northstarPaymentState.methods.filter(x => x.id !== method.id);
          if (!northstarPaymentState.methods.some(x => x.primary)) northstarPaymentState.methods[0].primary = true;
          render();
        } }, ['Remove'])
      ]));
    });
    const type = el('select', { className: 'form-input' }, [
      el('option', { value: 'card' }, ['Debit or credit card']),
      el('option', { value: 'bank' }, ['Bank account'])
    ]);
    const holder = el('input', { className: 'form-input', placeholder: 'Name on account', autocomplete: 'name', required: 'true' });
    const number = el('input', { className: 'form-input', placeholder: 'Card or account number', inputmode: 'numeric', autocomplete: 'off', required: 'true' });
    const expiry = el('input', { className: 'form-input', placeholder: 'Expiry (MM/YY) — cards only', autocomplete: 'off' });
    const form = el('form', { className: 'card-box', style: 'padding:14px;margin-top:14px;', onSubmit: event => {
      event.preventDefault();
      const digits = number.value.replace(/\D/g, '');
      if (digits.length < 4 || (type.value === 'card' && digits.length < 12)) { showToast('Enter valid payment details to continue.'); return; }
      if (type.value === 'card' && !/^\d{2}\/\d{2}$/.test(expiry.value.trim())) { showToast('Enter the card expiry as MM/YY.'); return; }
      const method = { id: 'method-' + Date.now(), type: type.value, label: holder.value.trim() + (type.value === 'card' ? ' • Card' : ' • Bank'), last4: digits.slice(-4), primary: northstarPaymentState.methods.length === 0 };
      northstarPaymentState.methods.push(method);
      number.value = '';
      expiry.value = '';
      holder.value = '';
      render();
      showToast('Demo payment method added on this device.');
    } }, [
      el('div', { style: 'font-size:14px;font-weight:800;color:var(--navy-deep);margin-bottom:10px;' }, ['Add a payment method']),
      el('label', { className: 'form-label' }, ['Method type']), type,
      el('label', { className: 'form-label', style: 'margin-top:10px;' }, ['Account holder']), holder,
      el('label', { className: 'form-label', style: 'margin-top:10px;' }, ['Card or account number']), number,
      el('label', { className: 'form-label', style: 'margin-top:10px;' }, ['Card expiry (MM/YY)']), expiry,
      el('button', { type: 'submit', className: 'btn-navy', style: 'margin-top:12px;' }, ['Add Method'])
    ]);
    root.appendChild(form);
    root.appendChild(el('p', { style: 'font-size:11px;color:var(--muted);line-height:1.5;margin-top:10px;' }, ['Prototype only: no card verification, bank connection, tokenization or payment processing occurs. Only the account name and last four digits remain in this page session.']));
  };
  render();
  openDashboardScreen('Payment Methods', 'Billing • Wallet', [root]);
}

function openPaymentReceipt(payment) {
  const item = payment || latestDemoReceipt;
  if (!item) { showToast('No payment receipt is available yet.'); return; }
  const receipt = el('div', { className: 'card-box', style: 'padding:18px;' }, [
    el('div', { style: 'text-align:center;padding:8px 0 16px;' }, [
      el('div', { style: 'width:54px;height:54px;border-radius:50%;background:#e8f5ed;color:#16834a;display:grid;place-items:center;font-size:28px;font-weight:800;margin:0 auto 10px;' }, ['✓']),
      el('div', { style: 'font-size:17px;font-weight:800;color:var(--navy-deep);' }, ['Payment receipt']),
      el('div', { style: 'font-size:12px;color:var(--muted);margin-top:4px;' }, ['Demo record • Not a bank transaction'])
    ]),
    el('div', { style: 'text-align:center;padding:12px;border-top:1px dashed var(--border);border-bottom:1px dashed var(--border);margin-bottom:10px;' }, [
      el('div', { style: 'font-size:11px;color:var(--muted);' }, ['AMOUNT']),
      el('div', { style: 'font-size:30px;font-weight:800;color:var(--navy);margin-top:3px;' }, [item.amount])
    ]),
    ...[['Receipt number', item.id], ['Date', item.date], ['Payment method', item.method], ['Description', 'Northstar monthly policy premium'], ['Status', item.status]].map(([label,value]) => el('div', { className: 'ledger-row' }, [
      el('span', { style: 'font-size:12px;color:var(--muted);' }, [label]),
      el('strong', { style: 'font-size:12px;text-align:right;' }, [value])
    ])),
    el('p', { style: 'font-size:11px;color:var(--muted);line-height:1.5;margin-top:14px;' }, ['This receipt is generated within the Northstar demonstration app. No funds were transferred and no payment processor was contacted.'])
  ]);
  openDashboardScreen('Payment Receipt', 'Billing • Transaction Details', [
    receipt,
    el('button', { type: 'button', className: 'btn-navy', onClick: () => showToast('Demo receipt is ready to save from your browser.') }, ['Save Receipt']),
    el('button', { type: 'button', className: 'btn-outline', onClick: closeDashboardScreen }, ['Back to Billing'])
  ]);
}

function openPayModal() {
  openDashboardScreen('One-Time Payment', 'Express Billing', [
    el('p', { style: 'font-size:13.5px;margin-bottom:14px;' }, ['Confirm payment of $412.80 using Visa Private Client •••• 7741?']),
    el('button', {
      type: 'button',
      className: 'btn-navy',
      onClick: () => {
        const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        const method = northstarPaymentState.methods.find(item => item.primary) || northstarPaymentState.methods[0];
        latestDemoReceipt = { id: 'DEMO-' + Date.now().toString().slice(-8), date, method: (method?.label || 'Payment method') + ' •••• ' + (method?.last4 || '0000'), amount: '$412.80', status: 'Demo record' };
        northstarPaymentState.payments.unshift(latestDemoReceipt);
        closeDashboardScreen();
        openPaymentReceipt(latestDemoReceipt);
      }
    }, ['Create Demo Receipt'])
  ]);
}

function generateAiReply(question) {
  const q = question.toLowerCase();
  if (q.includes('life') || q.includes('5,000,000') || q.includes('5m') || q.includes('ryan') || q.includes('payout') || q.includes('wire') || q.includes('claim')) {
    return 'Ryan Davis’s Term Life Death-Benefit Claim (#CLM-LF-88410 under Policy #NS-55108) is Approved – Awaiting Payment for $5,000,000.00. Fedwire disbursement to JPMorgan Private Client (•••• 4829) is scheduled for Dec 10–12, 2026.';
  }
  if (q.includes('bill') || q.includes('pay') || q.includes('balance') || q.includes('due') || q.includes('autopay')) {
    return 'Your current statement balance is $412.80, scheduled for Auto-Pay on Dec 20, 2026 via Visa •••• 7741 (Auto $148.50, Home $132.00, Health/Dental $84.30, Umbrella/Travel/Pet $48.00, Life $0.00 waived).';
  }
  if (q.includes('auto') || q.includes('car') || q.includes('vin') || q.includes('honda') || q.includes('bmw') || q.includes('roadside')) {
    return 'Your Auto Policy (#NS-88412, NAIC #19482) covers your 2025 Honda Accord Touring (VIN: 1HGCV2F38SA041928) and 2024 BMW X5 with $500k/$500k limits, $500 collision deductible, and 24/7 Roadside Assistance (1-800-555-0199).';
  }
  if (q.includes('health') || q.includes('medical') || q.includes('copay') || q.includes('bin') || q.includes('rx') || q.includes('doctor')) {
    return 'Your Northstar Platinum PPO (#NS-66204, Member ID NST88492014, Group GRP-77410-TX) has a $1,500 deductible, $20 PCP / $40 Specialist copays, Rx BIN 610014, and Rx PCN NSTRX01.';
  }
  if (q.includes('home') || q.includes('house') || q.includes('austin') || q.includes('oak ridge')) {
    return 'Your Austin residence (412 Oak Ridge Dr, Austin, TX 78746) is covered under HO-5 Policy #NS-77319 with $1,250,000 guaranteed dwelling replacement and a $2,500 deductible.';
  }
  return 'You have 9 active policies under Member ID NS-904821, including your approved $5,000,000.00 Life claim (#CLM-LF-88410), Auto (#NS-88412), Homeowners (#NS-77319), Platinum PPO Health (#NS-66204), and $3M Umbrella (#NS-44102). Ask me about any policy, bill, VIN, or claim!';
}

function openAiModal(prefill) {
  const chatBox = el('div', { className: 'chat-box', id: 'aiChatBox' }, [
    el('div', { className: 'msg ai' }, ['Hello Eleanor. I can answer questions about your $5,000,000.00 Life claim (#CLM-LF-88410), any of your 9 policies, billing, or digital ID cards. What would you like to check?'])
  ]);
  const input = el('input', { type: 'text', id: 'aiInput', placeholder: 'Ask about policies, billing, VIN, claims...', required: 'true' });
  if (prefill) input.value = prefill;
  const form = el('form', {
    className: 'chat-input-row',
    onSubmit: e => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) return;
      chatBox.appendChild(el('div', { className: 'msg user' }, [q]));
      input.value = '';
      setTimeout(() => {
        chatBox.appendChild(el('div', { className: 'msg ai' }, [generateAiReply(q)]));
        chatBox.scrollTop = chatBox.scrollHeight;
      }, 260);
    }
  }, [
    input,
    el('button', { type: 'submit', className: 'btn-navy', style: 'width:76px;height:44px;' }, ['Send'])
  ]);
  openDashboardScreen('Northstar AI Concierge', 'Northstar AI', [chatBox, form]);
  if (prefill) setTimeout(() => form.dispatchEvent(new Event('submit')), 200);
}

let appInitialized = false;

function buildDashboardOnce() {
  if (appInitialized) return;
  const dashboardHost = document.getElementById('dashboardApp');
  if (!dashboardHost) {
    console.error('Northstar dashboard could not start: #dashboardApp was not found.');
    return;
  }
  buildDashboardShell();
  renderList('homePoliciesList', POLICIES.slice(0, 3));
  renderList('allPoliciesList', POLICIES);
  appInitialized = true;
}

function northstarEnterDashboard() {
  buildDashboardOnce();
  const dashboardHost = document.getElementById('dashboardApp');
  if (!dashboardHost) return;

  const publicSteps = historyDepth();
  navStack.splice(0, navStack.length, { type: 'tab', tab: 'home', scroll: 0 });
  resetHistoryTo('app', publicSteps);

  currentDashTab = 'home';
  document.body.classList.add('northstar-authenticated');
  document.querySelectorAll('.screen').forEach(screen => screen.classList.remove('active'));
  renderDashboardTab('home', 0);
}

window.northstarEnterDashboard = northstarEnterDashboard;

window.northstarShowWelcome = function () {
  // Sign-out clears the authenticated stack and replaces the current history state.
  const appSteps = historyDepth();
  navStack.splice(0, navStack.length, { type: 'public', screen: 'screen-welcome' });
  document.body.classList.remove('northstar-authenticated');
  resetHistoryTo('public', appSteps);
  document.querySelectorAll('.screen').forEach(screen => {
    screen.classList.toggle('active', screen.id === 'screen-welcome');
  });
  const modal = document.getElementById('modalBackdrop');
  if (modal) modal.classList.remove('open');
  const layer = document.getElementById('dashboardScreenLayer');
  if (layer) { layer.classList.remove('open'); layer.replaceChildren(); }
};

async function initApp() {
  try {
    // Every fresh launch starts on Welcome: clear any saved sign-in on this device.
    try { await window.northstarSupabase.auth.signOut({ scope: 'local' }); } catch (e) {}
    window.northstarShowWelcome();
  } catch (error) {
    console.error('Northstar session check failed.', error);
    window.northstarShowWelcome();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp, { once: true });
} else {
  initApp();
}

/* ===== BATCH F: DOCUMENTS CENTER ===== */
function openDocumentsCenter() {
  const root = el('div', null, []);
  const all = POLICIES.flatMap(policy => (policy.documents || []).map(title => ({ title, policy })));
  const search = el('input', { type: 'search', className: 'form-input', placeholder: 'Search policy documents', autocomplete: 'off', style: 'font-size:16px;width:100%;box-sizing:border-box;' });
  const list = el('div', null, []);
  const render = () => {
    const q = search.value.trim().toLowerCase();
    const matches = all.filter(item => (item.title + ' ' + item.policy.category + ' ' + item.policy.policyNumber).toLowerCase().includes(q));
    list.replaceChildren();
    if (!matches.length) {
      list.appendChild(el('div', { className: 'card-box', style: 'padding:18px;text-align:center;color:var(--muted);' }, ['No documents match your search.']));
      return;
    }
    matches.forEach(item => list.appendChild(el('button', { type: 'button', className: 'card-box', style: 'width:100%;text-align:left;padding:14px;margin-bottom:9px;display:flex;align-items:center;gap:12px;border:1px solid var(--border);' , onClick: () => openVaultDocumentPreview(item.title) }, [
      el('span', { style: 'width:38px;height:42px;border-radius:9px;background:#edf2fa;color:var(--navy);display:grid;place-items:center;font-size:19px;flex:none;' }, ['▤']),
      el('span', { style: 'min-width:0;flex:1;' }, [
        el('span', { style: 'display:block;font-size:13px;font-weight:800;color:var(--navy-deep);' }, [item.title]),
        el('span', { style: 'display:block;font-size:11px;color:var(--muted);margin-top:4px;' }, [item.policy.category + ' • ' + item.policy.policyNumber])
      ]),
      el('span', { style: 'color:var(--navy);font-size:18px;' }, ['›'])
    ])));
  };
  search.addEventListener('input', render);
  root.append(
    el('p', { style: 'font-size:12px;line-height:1.5;color:var(--muted);margin-bottom:12px;' }, ['Browse the policy schedules and coverage documents available in this member portal. Select a document to review or download its HTML summary.']),
    search,
    el('div', { className: 'section-head', style: 'margin-top:16px;' }, [el('h2', null, ['Available Documents']), el('span', { style: 'font-size:11px;color:var(--muted);' }, [all.length + ' files'])]),
    list
  );
  render();
  openDashboardScreen('Documents Center', 'Policies • Document Vault', [root]);
}


/* ===== BATCH F: FIND AN AGENT ===== */
function openFindAgentScreen() {
  const root = el('div', null, []);
  const zip = el('input', { type: 'text', className: 'form-input', placeholder: 'Enter ZIP code or city', autocomplete: 'postal-code', style: 'font-size:16px;width:100%;box-sizing:border-box;' });
  const results = el('div', null, []);
  const directory = [
    { name: 'Jordan Miller', role: 'Senior Personal Lines Agent', area: 'Austin, TX', zip: '78701', specialties: 'Auto • Home • Umbrella' },
    { name: 'Taylor Brooks', role: 'Life & Estate Planning Agent', area: 'West Lake Hills, TX', zip: '78746', specialties: 'Life • Estate • Beneficiary Support' },
    { name: 'Morgan Reed', role: 'Health Benefits Agent', area: 'Round Rock, TX', zip: '78664', specialties: 'Health • Dental • Vision' }
  ];
  const render = () => {
    const q = zip.value.trim().toLowerCase();
    results.replaceChildren();
    if (!q) {
      results.appendChild(el('p', { style: 'font-size:12px;color:var(--muted);line-height:1.5;' }, ['Enter a ZIP code or city to view matching sample agent profiles.']));
      return;
    }
    const matches = directory.filter(item => (item.area + ' ' + item.zip + ' ' + item.specialties).toLowerCase().includes(q));
    if (!matches.length) {
      results.appendChild(el('div', { className: 'card-box', style: 'padding:16px;' }, [
        el('strong', { style: 'font-size:13px;color:var(--navy-deep);' }, ['No sample agent match']),
        el('p', { style: 'font-size:12px;color:var(--muted);line-height:1.5;margin-top:5px;' }, ['The demonstration directory has no matching profile. Contact the service team for assistance.']),
        el('button', { type: 'button', className: 'btn-outline', onClick: openContactUsScreen }, ['Contact Northstar'])
      ]));
      return;
    }
    matches.forEach(item => results.appendChild(el('div', { className: 'card-box', style: 'padding:15px;margin-bottom:10px;' }, [
      el('div', { style: 'font-size:14px;font-weight:800;color:var(--navy-deep);' }, [item.name]),
      el('div', { style: 'font-size:11px;color:var(--navy-mid);margin-top:3px;' }, [item.role]),
      el('div', { style: 'font-size:12px;color:var(--muted);margin-top:8px;' }, [item.area + ' • ' + item.zip]),
      el('div', { style: 'font-size:12px;color:var(--muted);margin-top:4px;' }, [item.specialties])
    ])));
    results.appendChild(el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);margin-top:8px;' }, ['Sample directory profiles for this prototype only. They are not real licensed agents or verified appointments.']));
  };
  const form = el('form', { onSubmit: event => { event.preventDefault(); render(); } }, [
    el('label', { className: 'form-label' }, ['ZIP code or city']),
    zip,
    el('button', { type: 'submit', className: 'btn-navy', style: 'margin-top:12px;' }, ['Find Agents'])
  ]);
  root.append(form, results);
  openDashboardScreen('Find an Agent', 'Support • Agent Directory', [root]);
}


/* ===== BATCH F: HELP & FAQ ===== */
function openHelpFaqScreen() {
  const root = el('div', null, []);
  const faqs = [
    ['Where can I find my policy number?', 'Open Policies and select a coverage card. Your policy number and coverage details appear in the policy summary.'],
    ['How do I download a policy document?', 'Open Documents Center, search for the document, then select it to review the available summary and download option.'],
    ['How do I file a claim?', 'Open Claims and choose File a Claim. Follow the guided steps to describe the incident and review the information before creating the demo confirmation.'],
    ['When will an approved claim be paid?', 'The claim detail screen shows the current status and any payment timing recorded in the account. An approved status is not proof that funds have been received.'],
    ['How do I update my payment method?', 'Open Billing, then Payment Methods. You can add or remove a demonstration payment method in this prototype.'],
    ['Can I add my ID card to Apple Wallet?', 'The portal can display and share the sample ID card. A real Apple Wallet pass requires an insurer-issued, signed pass and is not available in this prototype.'],
    ['How do I change my password?', 'Open Account Profile and choose Change Password. This requires an active Supabase sign-in session.']
  ];
  faqs.forEach(([question, answer]) => {
    const answerBox = el('div', { style: 'display:none;padding:0 13px 13px;font-size:12px;line-height:1.55;color:var(--muted);' }, [answer]);
    const button = el('button', { type: 'button', className: 'card-box', style: 'width:100%;text-align:left;padding:13px;margin-bottom:8px;border:1px solid var(--border);' , 'aria-expanded': 'false', onClick: () => {
      const open = answerBox.style.display !== 'none';
      answerBox.style.display = open ? 'none' : 'block';
      button.setAttribute('aria-expanded', String(!open));
      icon.textContent = open ? '+' : '−';
    } }, []);
    const icon = el('span', { style: 'font-size:18px;font-weight:700;color:var(--navy);' }, ['+']);
    button.append(el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;' }, [
      el('span', { style: 'font-size:12.5px;font-weight:800;color:var(--navy-deep);' }, [question]), icon
    ]));
    root.append(button, answerBox);
  });
  root.append(
    el('div', { className: 'card-box', style: 'padding:15px;margin-top:10px;' }, [
      el('strong', { style: 'font-size:13px;color:var(--navy-deep);' }, ['Still need help?']),
      el('p', { style: 'font-size:12px;color:var(--muted);line-height:1.5;margin:6px 0 12px;' }, ['Send a message to the Northstar service team.']),
      el('button', { type: 'button', className: 'btn-navy', onClick: openContactUsScreen }, ['Contact Us'])
    ])
  );
  openDashboardScreen('Help & FAQ', 'Support • Help Center', [root]);
}


/* ===== BATCH F: CONTACT US ===== */
function openContactUsScreen() {
  const root = el('div', null, []);
  const name = el('input', { type: 'text', className: 'form-input', value: 'Eleanor Davis', autocomplete: 'name', required: 'true', style: 'font-size:16px;width:100%;box-sizing:border-box;' });
  const email = el('input', { type: 'email', className: 'form-input', value: 'eleanordavis088@gmail.com', autocomplete: 'email', required: 'true', style: 'font-size:16px;width:100%;box-sizing:border-box;' });
  const topic = el('select', { className: 'form-input', style: 'font-size:16px;width:100%;box-sizing:border-box;' }, [
    el('option', { value: 'Policy question' }, ['Policy question']),
    el('option', { value: 'Claims support' }, ['Claims support']),
    el('option', { value: 'Billing question' }, ['Billing question']),
    el('option', { value: 'Technical support' }, ['Technical support']),
    el('option', { value: 'Other' }, ['Other'])
  ]);
  const message = el('textarea', { className: 'form-input', rows: '4', placeholder: 'How can we help?', required: 'true', style: 'font-size:16px;width:100%;box-sizing:border-box;resize:vertical;' });
  const form = el('form', { className: 'card-box', style: 'padding:15px;', onSubmit: event => {
    event.preventDefault();
    const ref = 'DEMO-SVC-' + Date.now().toString().slice(-6);
    root.replaceChildren(
      el('div', { className: 'card-box', style: 'padding:20px;text-align:center;' }, [
        el('div', { style: 'width:54px;height:54px;border-radius:50%;background:#e8f5ed;color:#16834a;display:grid;place-items:center;font-size:27px;font-weight:800;margin:0 auto 12px;' }, ['✓']),
        el('h3', { style: 'font-size:17px;font-weight:800;color:var(--navy-deep);' }, ['Message prepared']),
        el('p', { style: 'font-size:12px;color:var(--muted);line-height:1.5;margin:8px 0;' }, ['Your local demo reference is ' + ref + '. No message was transmitted to Northstar.']),
        el('button', { type: 'button', className: 'btn-navy', onClick: closeDashboardScreen }, ['Done'])
      ])
    );
    showToast('Demo contact request prepared.');
  } }, [
    el('label', { className: 'form-label' }, ['Your name']), name,
    el('label', { className: 'form-label', style: 'margin-top:12px;' }, ['Email address']), email,
    el('label', { className: 'form-label', style: 'margin-top:12px;' }, ['What do you need help with?']), topic,
    el('label', { className: 'form-label', style: 'margin-top:12px;' }, ['Message']), message,
    el('button', { type: 'submit', className: 'btn-navy', style: 'margin-top:14px;' }, ['Prepare Message'])
  ]);
  root.append(
    el('div', { className: 'card-box', style: 'padding:14px;margin-bottom:12px;' }, [
      el('div', { style: 'font-size:13px;font-weight:800;color:var(--navy-deep);' }, ['Northstar Client Support']),
      el('p', { style: 'font-size:12px;line-height:1.5;color:var(--muted);margin:6px 0 0;' }, ['Use the form to prepare a support request, or visit Help & FAQ for common questions.'])
    ]),
    form,
    el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);margin-top:10px;' }, ['Prototype notice: this form creates a local confirmation only. It does not send email, create a service ticket or contact an insurer.'])
  );
  openDashboardScreen('Contact Us', 'Support • Client Services', [root]);
}


/* ===== BATCH G: TERMS OF USE ===== */
function openTermsScreen() {
  const sections = [
    ['Using this portal', 'This portal is a demonstration interface for viewing sample insurance policies, claims, billing information and member services. The account records and people shown are sample data.'],
    ['Coverage and policy documents', 'The screens in this portal do not create, amend, renew or interpret an insurance contract. Coverage, exclusions, limits, deductibles and eligibility would be governed by the applicable issued policy documents and endorsements.'],
    ['Claims and payments', 'A status, receipt, payment method or claim confirmation displayed here is not proof that an insurer accepted a real claim, transferred funds or received a premium. No payment processor or insurer claims system is connected.'],
    ['Account and security features', 'Password changes require the configured sign-in service. Notification and Face ID preferences shown in this portal are local demonstration settings and do not guarantee delivery or biometric protection.'],
    ['Availability and changes', 'Demonstration features may be changed, unavailable or reset. Do not rely on this portal for emergency assistance, policy decisions, legal advice or financial transactions.'],
    ['Questions', 'For this demonstration, use the Contact Us screen to prepare a sample support message. It is not transmitted to a real service team.']
  ];
  const root = el('div', null, [
    el('div', { className: 'card-box', style: 'padding:15px;margin-bottom:12px;' }, [
      el('div', { style: 'font-size:11px;font-weight:800;letter-spacing:.08em;color:var(--navy-mid);' }, ['NORTHSTAR INSURANCE']),
      el('h2', { style: 'font-size:18px;font-weight:850;color:var(--navy-deep);margin:6px 0;' }, ['Terms of Use']),
      el('div', { style: 'font-size:11px;color:var(--muted);' }, ['Portal information • Updated December 14, 2026'])
    ])
  ]);
  sections.forEach(([heading, body]) => root.appendChild(el('section', { style: 'padding:12px 2px;border-bottom:1px solid var(--border);' }, [
    el('h3', { style: 'font-size:13px;font-weight:800;color:var(--navy-deep);margin:0 0 6px;' }, [heading]),
    el('p', { style: 'font-size:12px;line-height:1.65;color:var(--muted);margin:0;' }, [body])
  ])));
  root.appendChild(el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);margin-top:14px;' }, ['These terms describe this demonstration portal only and are not a substitute for an insurance contract.']));
  openDashboardScreen('Terms of Use', 'Legal • Portal Terms', [root]);
}


/* ===== BATCH G: PRIVACY NOTICE ===== */
function openPrivacyScreen() {
  const sections = [
    ['Information shown', 'This portal displays sample member details, policy information, claim records, billing examples and contact-form fields. The names, identifiers and account details shown are demonstration data.'],
    ['Information you enter', 'Text entered into forms may be handled by the browser while you use the page. Some preferences are kept in session storage for the current browser session. Do not enter real financial account numbers, identity documents or sensitive personal information.'],
    ['Authentication', 'Sign-in is handled by the configured Supabase authentication service. Authentication data is subject to the settings and privacy terms of that service. This portal does not provide a separate production identity-verification process.'],
    ['Sharing and communications', 'The sample Contact Us form does not send a message. Notification preferences do not trigger real email or push delivery. No sample claim, payment or agent-search action is transmitted to an insurer.'],
    ['Retention and control', 'Session-based demonstration preferences are cleared when the browser session ends. Authentication and hosting providers may process technical data under their own terms.'],
    ['Privacy questions', 'This notice describes the demonstration portal only. It is not a complete privacy policy for a licensed insurer or financial institution.']
  ];
  const root = el('div', null, [
    el('div', { className: 'card-box', style: 'padding:15px;margin-bottom:12px;' }, [
      el('div', { style: 'font-size:11px;font-weight:800;letter-spacing:.08em;color:var(--navy-mid);' }, ['NORTHSTAR INSURANCE']),
      el('h2', { style: 'font-size:18px;font-weight:850;color:var(--navy-deep);margin:6px 0;' }, ['Privacy Notice']),
      el('div', { style: 'font-size:11px;color:var(--muted);' }, ['Portal information • Updated December 14, 2026'])
    ])
  ]);
  sections.forEach(([heading, body]) => root.appendChild(el('section', { style: 'padding:12px 2px;border-bottom:1px solid var(--border);' }, [
    el('h3', { style: 'font-size:13px;font-weight:800;color:var(--navy-deep);margin:0 0 6px;' }, [heading]),
    el('p', { style: 'font-size:12px;line-height:1.65;color:var(--muted);margin:0;' }, [body])
  ])));
  root.appendChild(el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);margin-top:14px;' }, ['This notice is limited to the sample portal and does not describe the privacy practices of a real insurer.']));
  openDashboardScreen('Privacy Notice', 'Legal • Privacy', [root]);
}


/* ===== BATCH G: SETTINGS HUB ===== */
function openSettingsScreen() {
  const root = el('div', null, []);
  const group = (heading, rows) => {
    root.appendChild(el('div', { className: 'section-head', style: 'margin-top:14px;' }, [el('h2', null, [heading])]));
    rows.forEach(([title, subtitle, action]) => root.appendChild(accountActionRow(title, subtitle, action)));
  };
  group('Account & Security', [
    ['Account Profile', 'Personal and member details', openProfileModal],
    ['Change Password', 'Update your sign-in password', openChangePasswordScreen],
    ['Notification Settings', 'Choose which alerts are enabled', openNotificationSettingsScreen],
    ['Face ID & Device Security', 'Manage the device preference', openFaceIdSettingsScreen]
  ]);
  group('Support & Information', [
    ['Help & FAQ', 'Answers to common questions', openHelpFaqScreen],
    ['Contact Us', 'Prepare a support message', openContactUsScreen],
    ['Terms of Use', 'Review portal terms', openTermsScreen],
    ['Privacy Notice', 'Review information practices', openPrivacyScreen]
  ]);
  group('App States', [
    ['Empty States', 'Preview empty-list screens', openEmptyStatesScreen],
    ['Connection Status', 'Check online or offline state', openOfflineStateScreen],
    ['Session Timeout', 'Preview the signed-out state', openSessionTimeoutScreen]
  ]);
  root.appendChild(el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);margin-top:14px;' }, ['Some preferences are stored only for this browser session.']));
  openDashboardScreen('Settings', 'Account • Preferences', [root]);
}


/* ===== BATCH G: NORTHSTAR REWARDS ===== */
let northstarRewardsPoints = 2450;
function openRewardsScreen() {
  const root = el('div', null, []);
  const pointsValue = el('div', { style: 'font-size:34px;font-weight:900;letter-spacing:-.04em;color:white;' }, [northstarRewardsPoints.toLocaleString('en-US')]);
  const updatePoints = () => { pointsValue.textContent = northstarRewardsPoints.toLocaleString('en-US'); };
  root.append(
    el('div', { className: 'life-hero-card', style: 'padding:20px;' }, [
      el('div', { style: 'font-size:11px;font-weight:800;letter-spacing:.08em;color:#d8b063;text-transform:uppercase;' }, ['NORTHSTAR REWARDS']),
      pointsValue,
      el('div', { style: 'font-size:12px;color:rgba(255,255,255,.8);margin-top:2px;' }, ['Sample points balance']),
      el('div', { style: 'font-size:11px;color:rgba(255,255,255,.75);margin-top:12px;' }, ['Member • Eleanor Davis'])
    ]),
    el('div', { className: 'section-head' }, [el('h2', null, ['Ways to Use Points'])]),
    ...[
      ['Digital Gift Card', '2,000 points', 'Sample reward'],
      ['Travel Credit', '3,500 points', 'Sample reward'],
      ['Wellness Credit', '1,500 points', 'Sample reward']
    ].map(([name, cost, label]) => el('div', { className: 'card-box', style: 'padding:14px;margin-bottom:9px;' }, [
      el('div', { className: 'ledger-row' }, [
        el('div', null, [
          el('div', { style: 'font-size:13px;font-weight:800;color:var(--navy-deep);' }, [name]),
          el('div', { style: 'font-size:11px;color:var(--muted);margin-top:4px;' }, [cost + ' • ' + label])
        ]),
        el('button', { type: 'button', className: 'btn-outline', style: 'width:auto;padding:8px 11px;', onClick: () => {
          const amount = Number(cost.replace(/\D/g, ''));
          if (northstarRewardsPoints < amount) { showToast('You do not have enough sample points for this reward.'); return; }
          northstarRewardsPoints -= amount;
          updatePoints();
          showToast('Sample reward selected. No reward was issued.');
        } }, ['Use Points'])
      ])
    ])),
    el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);margin-top:8px;' }, ['Rewards, points and redemption options are illustrative sample data only. No real points are earned, deducted from an insurer account or exchanged for a reward.'])
  );
  openDashboardScreen('Northstar Rewards', 'Member Benefits • Rewards', [root]);
}


/* ===== BATCH G: EMPTY STATES ===== */
function openEmptyStatesScreen() {
  const root = el('div', null, []);
  const emptyCard = (icon, title, message, actionLabel, action) => el('div', { className: 'card-box', style: 'padding:18px;text-align:center;margin-bottom:12px;' }, [
    el('div', { style: 'width:48px;height:48px;border-radius:15px;background:#edf2fa;color:var(--navy);display:grid;place-items:center;font-size:22px;font-weight:800;margin:0 auto 11px;' }, [icon]),
    el('h3', { style: 'font-size:14px;font-weight:850;color:var(--navy-deep);margin:0 0 6px;' }, [title]),
    el('p', { style: 'font-size:11.5px;line-height:1.55;color:var(--muted);margin:0 0 13px;' }, [message]),
    el('button', { type: 'button', className: 'btn-outline', onClick: action }, [actionLabel])
  ]);
  root.append(
    el('p', { style: 'font-size:12px;line-height:1.5;color:var(--muted);margin-bottom:12px;' }, ['Examples of how the portal responds when a list has no matching records.']),
    emptyCard('▤', 'No documents found', 'There are no documents matching the selected search or filter.', 'Browse Documents', openDocumentsCenter),
    emptyCard('◷', 'No recent activity', 'New account activity will appear here when records become available.', 'Go to Home', () => { closeDashboardScreen(); switchTab('home'); }),
    emptyCard('＋', 'No saved payment methods', 'Add a payment method to see it listed in your billing wallet.', 'Manage Payment Methods', openPaymentMethods)
  );
  openDashboardScreen('Empty States', 'App States • No Records', [root]);
}


/* ===== BATCH G: OFFLINE STATE ===== */
function openOfflineStateScreen() {
  const root = el('div', null, []);
  const status = el('div', { className: 'card-box', style: 'padding:18px;text-align:center;' }, []);
  const refresh = () => {
    const online = navigator.onLine;
    status.replaceChildren(
      el('div', { style: 'width:52px;height:52px;border-radius:50%;display:grid;place-items:center;margin:0 auto 12px;background:' + (online ? '#e8f5ed' : '#fff1e8') + ';color:' + (online ? '#16834a' : '#b54708') + ';font-size:24px;font-weight:900;' }, [online ? '✓' : '!']),
      el('h3', { style: 'font-size:15px;font-weight:850;color:var(--navy-deep);margin:0 0 6px;' }, [online ? 'You are online' : 'You are offline']),
      el('p', { style: 'font-size:12px;line-height:1.55;color:var(--muted);margin:0;' }, [online ? 'Your device reports an active network connection. This does not guarantee that every service is reachable.' : 'The device reports no network connection. Some account and server features may be unavailable until you reconnect.'])
    );
  };
  const retry = el('button', { type: 'button', className: 'btn-navy', onClick: async () => {
    retry.disabled = true;
    retry.textContent = 'Checking…';
    try {
      await fetch(window.location.pathname, { method: 'HEAD', cache: 'no-store' });
      showToast('The portal page responded to the connection check.');
    } catch (error) {
      showToast('The portal could not be reached. Check your connection.');
    } finally {
      retry.disabled = false;
      retry.textContent = 'Retry Connection';
      refresh();
    }
  } }, ['Retry Connection']);
  const onlineHandler = () => refresh();
  window.addEventListener('online', onlineHandler);
  window.addEventListener('offline', onlineHandler);
  root.append(status, retry,
    el('p', { style: 'font-size:10.5px;line-height:1.5;color:var(--muted);margin-top:12px;' }, ['The status follows your device network events. Previously loaded screens may remain visible, but new server requests require connectivity.'])
  );
  const cleanup = () => {
    window.removeEventListener('online', onlineHandler);
    window.removeEventListener('offline', onlineHandler);
  };
  const originalClose = closeDashboardScreen;
  refresh();
  openDashboardScreen('Connection Status', 'App States • Network', [root]);
  // The screen listener is short-lived and is also removed on navigation away.
  const layer = document.getElementById('dashboardScreenLayer');
  if (layer) {
    const observer = new MutationObserver(() => {
      if (!layer.classList.contains('open') || !layer.contains(root)) {
        cleanup();
        observer.disconnect();
      }
    });
    observer.observe(layer, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
}


/* ===== BATCH G: SESSION TIMEOUT STATE ===== */
function openSessionTimeoutScreen() {
  const root = el('div', { className: 'card-box', style: 'padding:20px;text-align:center;' }, [
    el('div', { style: 'width:58px;height:58px;border-radius:50%;background:#fff4e5;color:#b54708;display:grid;place-items:center;font-size:25px;font-weight:900;margin:0 auto 13px;' }, ['!']),
    el('h2', { style: 'font-size:17px;font-weight:850;color:var(--navy-deep);margin:0 0 7px;' }, ['Your session has ended']),
    el('p', { style: 'font-size:12px;line-height:1.6;color:var(--muted);margin:0 0 16px;' }, ['For your security, sign in again to continue to your Northstar account. Any unsaved changes on the previous screen may not be retained.']),
    el('button', { type: 'button', className: 'btn-navy', onClick: () => {
      window.northstarSupabase.auth.signOut().finally(() => window.northstarShowWelcome());
    } }, ['Return to Sign In'])
  ]);
  openDashboardScreen('Session Timeout', 'Security • Sign-In Required', [root]);
}