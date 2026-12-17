/* One document, one shared navigation stack, and one history guard. */
const navStack = window.NorthstarNavigation.stack;
window.NorthstarNavigation.reset({ type: 'public', screen: 'screen-welcome' });
/* The app keeps ONE browser history entry. All back navigation is the JS stack above,
   driven by the left-edge swipe handler below, so the browser's own swipe never has
   an old page to show and the stack can never get out of step with the history. */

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
  renderDashboardEntry(entry);
}

function closeDashboardScreen() {
  const top = navStack[navStack.length - 1];
  if (!top || top.type !== 'screen') return;
  goBack();
}

/* All back actions (edge swipe, in-app close buttons) resolve through this one function. */
function goBack() {
  const modal = document.getElementById('modalBackdrop');
  if (modal?.classList.contains('open')) {
    closeModal(true);
    return;
  }
  if (navStack.length <= 1) return;
  const removed = navStack.pop();
  const top = navStack[navStack.length - 1];
  if (top.type === 'public') {
    document.querySelectorAll('.screen').forEach(screen => {
      screen.classList.toggle('active', screen.id === top.screen);
    });
  } else if (removed.type !== 'modal') {
    renderDashboardEntry(top);
  }
}

/* ===== iPhone-style left-edge swipe back (own handler, one browser history entry) ===== */
(function installEdgeSwipeBack() {
  const EDGE = 26;
  let active = false, decided = false, startX = 0, startY = 0, dx = 0, target = null;

  function canGoBack() {
    return navStack.length > 1 || !!document.getElementById('modalBackdrop')?.classList.contains('open');
  }
  function dragTarget() {
    if (document.getElementById('modalBackdrop')?.classList.contains('open')) return null;
    const top = navStack[navStack.length - 1];
    if (!top) return null;
    if (top.type === 'screen') return document.getElementById('dashboardScreenLayer');
    if (top.type === 'public') return document.querySelector('.screen.active');
    return null;
  }
  function clearTarget(el) {
    if (!el) return;
    el.style.transition = 'none';
    el.style.transform = '';
    void el.offsetWidth;
    el.style.transition = '';
  }

  document.addEventListener('touchstart', e => {
    active = false;
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX > EDGE || !canGoBack()) return;
    active = true; decided = false; dx = 0;
    startX = t.clientX; startY = t.clientY;
    target = dragTarget();
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (!active) return;
    const t = e.touches[0];
    dx = t.clientX - startX;
    const dy = t.clientY - startY;
    if (!decided) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      decided = true;
      if (Math.abs(dy) > Math.abs(dx) || dx < 0) { active = false; return; }
    }
    if (e.cancelable) e.preventDefault();
    if (target && dx > 0) {
      target.style.transition = 'none';
      target.style.transform = 'translateX(' + dx + 'px)';
    }
  }, { passive: false });

  function finish(cancelled) {
    if (!active || !decided) { active = false; return; }
    active = false;
    const el = target; target = null;
    const commit = !cancelled && dx > Math.min(90, window.innerWidth * 0.22);
    if (!commit) {
      if (el) {
        el.style.transition = 'transform .18s ease';
        el.style.transform = 'translateX(0)';
        setTimeout(() => clearTarget(el), 200);
      }
      return;
    }
    if (el) {
      el.style.transition = 'transform .16s ease';
      el.style.transform = 'translateX(' + window.innerWidth + 'px)';
      setTimeout(() => { goBack(); clearTarget(el); }, 160);
    } else {
      goBack();
    }
  }
  document.addEventListener('touchend', () => finish(false), { passive: true });
  document.addEventListener('touchcancel', () => finish(true), { passive: true });
})();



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
  applyTab(tabName);
}

function applyTab(tabName) {
  const modal = document.getElementById('modalBackdrop');
  if (modal) modal.classList.remove('open');
  const layer = document.getElementById('dashboardScreenLayer');
  if (layer) { layer.classList.remove('open'); layer.replaceChildren(); }
  navStack.splice(0, navStack.length, { type: 'tab', tab: tabName, scroll: 0 });
  currentDashTab = tabName;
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