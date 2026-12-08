/* ===== 1. STRICT NO-ZOOM GESTURE BLOCKERS (iOS SAFARI) ===== */
['gesturestart', 'gesturechange', 'gestureend'].forEach(evtName => {
  document.addEventListener(evtName, e => e.preventDefault(), { passive: false });
});

let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEnd <= 300) {
    e.preventDefault();
  }
  lastTouchEnd = now;
}, { passive: false });

/* ===== 4. REAL NAVIGATION STACK (HISTORY API + LEFT-EDGE SWIPE BACK) ===== */
const navStack = [{ view: 'auth', index: 0, scroll: 0 }];
let currentScreenIdx = 0;
let currentDashTab = 'home';
let isAuthenticated = false;
let isHandlingPop = false;
let isEdgeSwiping = false;
let touchStartX = 0;
let touchStartY = 0;

function getActiveScrollContainer() {
  if (isAuthenticated) {
    return document.getElementById('mainScroll');
  }
  return document.querySelector(`.screen[data-screen="${currentScreenIdx}"]`);
}

function saveCurrentScroll() {
  const container = getActiveScrollContainer();
  if (container && navStack.length > 0) {
    navStack[navStack.length - 1].scroll = container.scrollTop;
  }
}

function restoreScroll(scrollPos) {
  requestAnimationFrame(() => {
    const container = getActiveScrollContainer();
    if (container) container.scrollTop = scrollPos || 0;
  });
}

function applyScreenBackground(mode) {
  const root = document.documentElement;
  const isAuth = mode === 'auth';
  root.style.setProperty('--app-bg-top', isAuth ? 'var(--sky)' : 'var(--surface)');
  root.style.setProperty('--app-bg', isAuth ? 'var(--sky)' : 'var(--bg)');
  const hex = isAuth ? '#eef2f6' : '#ffffff';
  const themeMeta = document.getElementById('themeColorMeta');
  const statusMeta = document.getElementById('statusBarStyleMeta');
  if (themeMeta) themeMeta.setAttribute('content', hex);
  if (statusMeta) statusMeta.setAttribute('content', 'default');
}

function renderAuthScreen(idx, scrollPos) {
  currentScreenIdx = idx;
  const track = document.getElementById('track');
  if (track) {
    track.style.transition = 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1)';
    track.style.transform = `translateX(-${idx * (100 / 9)}%)`;
  }
  applyScreenBackground(idx >= 4 && idx <= 7 ? 'guest' : 'auth');
  restoreScroll(scrollPos);
}

function navigateTo(idx, skipHistory) {
  saveCurrentScroll();
  if (!skipHistory) {
    const entry = { view: 'auth', index: idx, scroll: 0 };
    navStack.push(entry);
    try {
      window.history.pushState({ depth: navStack.length - 1 }, '');
    } catch (e) {}
  }
  renderAuthScreen(idx, 0);
}

function goBackOneStep(fromPopState) {
  if (document.getElementById('modalBackdrop')?.classList.contains('open')) {
    closeModal();
    if (!fromPopState) {
      try { window.history.back(); } catch (e) {}
    }
    return;
  }

  if (navStack.length <= 1) return;

  navStack.pop();
  const prev = navStack[navStack.length - 1];

  if (!fromPopState) {
    isHandlingPop = true;
    try { window.history.back(); } catch (e) {}
    setTimeout(() => { isHandlingPop = false; }, 80);
  }

  if (prev.view === 'auth') {
    if (isAuthenticated) {
      setAuthState(false);
      document.getElementById('dashboardApp').style.display = 'none';
      document.getElementById('authFlow').style.display = 'block';
    }
    renderAuthScreen(prev.index, prev.scroll);
  } else if (prev.view === 'dash') {
    if (!isAuthenticated) {
      setAuthState(true);
      document.getElementById('authFlow').style.display = 'none';
      document.getElementById('dashboardApp').style.display = 'flex';
    }
    applyScreenBackground('dashboard');
    renderDashboardTab(prev.tab, prev.scroll);
  }
}

window.addEventListener('popstate', () => {
  if (isHandlingPop) return;
  goBackOneStep(true);
});

/* Custom Left-Edge Swipe Back Gesture (starts within 24px of left edge) */
document.addEventListener('touchstart', e => {
  if (e.touches.length !== 1) return;
  const x = e.touches[0].clientX;
  const y = e.touches[0].clientY;
  if (x <= 24 && (navStack.length > 1 || document.getElementById('modalBackdrop')?.classList.contains('open'))) {
    isEdgeSwiping = true;
    touchStartX = x;
    touchStartY = y;
    const track = document.getElementById('track');
    if (!isAuthenticated && track) {
      track.style.transition = 'none';
    }
  } else {
    isEdgeSwiping = false;
  }
}, { passive: true });

document.addEventListener('touchmove', e => {
  if (!isEdgeSwiping || e.touches.length !== 1) return;
  const dx = e.touches[0].clientX - touchStartX;
  const dy = Math.abs(e.touches[0].clientY - touchStartY);
  if (dy > 60 && dx < 40) {
    isEdgeSwiping = false;
    return;
  }
  if (!isAuthenticated && dx > 0) {
    const track = document.getElementById('track');
    const vw = Math.min(window.innerWidth, 480);
    const dragPct = Math.min(dx / vw, 1) * (100 / 9);
    const basePct = currentScreenIdx * (100 / 9);
    if (track) track.style.transform = `translateX(-${Math.max(0, basePct - dragPct)}%)`;
  }
}, { passive: true });

document.addEventListener('touchend', e => {
  if (!isEdgeSwiping) return;
  isEdgeSwiping = false;
  const dx = (e.changedTouches[0]?.clientX || 0) - touchStartX;
  const track = document.getElementById('track');
  if (track) track.style.transition = 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1)';
  if (dx > 65) {
    goBackOneStep(false);
  } else if (!isAuthenticated && track) {
    track.style.transform = `translateX(-${currentScreenIdx * (100 / 9)}%)`;
  }
}, { passive: true });

/* ===== TOP-LEVEL AUTH & GUEST HANDLERS ===== */
const VALID_EMAIL = 'demo@northstar.example';
const VALID_PASS = 'NorthstarDemo2026!';
let toastTimer;

function togglePw(inputId, btnId) {
  const inp = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (!inp || !btn) return;
  const showing = inp.type === 'text';
  inp.type = showing ? 'password' : 'text';
  btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  btn.innerHTML = showing
    ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
    : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
}

function validateSignIn() {
  const e = document.getElementById('emailInput')?.value.trim() || '';
  document.getElementById('emailCheck')?.classList.toggle('visible', e.length >= 4);
}

function showToast(msg) {
  const t = document.getElementById('globalToast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

function setAuthState(val) {
  isAuthenticated = val;
  try {
    val ? window.sessionStorage.setItem('northstar_auth', 'true') : window.sessionStorage.removeItem('northstar_auth');
  } catch (e) {}
}

function getAuthState() {
  try {
    return window.sessionStorage.getItem('northstar_auth') === 'true';
  } catch (e) {
    return isAuthenticated;
  }
}

function enterDashboard() {
  saveCurrentScroll();
  setAuthState(true);
  document.getElementById('authFlow').style.display = 'none';
  document.getElementById('dashboardApp').style.display = 'flex';
  applyScreenBackground('dashboard');
  navStack.push({ view: 'dash', tab: 'home', scroll: 0 });
  try { window.history.pushState({ depth: navStack.length - 1 }, ''); } catch (e) {}
  renderDashboardTab('home', 0);
  showToast('Welcome back, Eleanor Davis');
}

function handleSignIn(e) {
  e.preventDefault();
  const email = document.getElementById('emailInput').value.trim().toLowerCase();
  const pass = document.getElementById('pwInput').value;
  if (email === VALID_EMAIL && pass === VALID_PASS) {
    enterDashboard();
  } else {
    showToast('Invalid credentials. Use eleanordavis088@gmail.com');
  }
}

function handleForgot(e) {
  e.preventDefault();
  showToast('Password reset link sent to your email!');
  setTimeout(() => goBackOneStep(false), 1200);
}

function handleRegister(e) {
  e.preventDefault();
  showToast('Account activated! Please sign in.');
  setTimeout(() => navigateTo(1), 1200);
}

function lookupIdCard(e) {
  e.preventDefault();
  const pol = document.getElementById('idPolicy').value.trim().toUpperCase();
  if (pol) document.getElementById('cardPolicyNum').textContent = pol;
  document.getElementById('idCardPreview').classList.add('visible');
}

function lookupBill(e) {
  e.preventDefault();
  document.getElementById('billSummary').classList.add('visible');
}

function submitRoadside(e) {
  e.preventDefault();
  showToast('Roadside tow unit dispatched! ETA: 18 mins.');
  setTimeout(() => goBackOneStep(false), 1500);
}

function submitClaim(e) {
  e.preventDefault();
  showToast('Claim #CLM-94821 submitted! Adjuster assigned.');
  setTimeout(() => goBackOneStep(false), 1500);
}

function sendOtpCode(e) {
  e.preventDefault();
  document.getElementById('otpPhoneStep').style.display = 'none';
  document.getElementById('otpCodeStep').style.display = 'block';
  document.getElementById('otpSubtitle').textContent = 'Enter the 6-digit code sent to your US mobile number.';
}

function verifyOtpCode(e) {
  e.preventDefault();
  enterDashboard();
}

function handleLogout() {
  closeModal();
  setAuthState(false);
  navStack.length = 0;
  navStack.push({ view: 'auth', index: 0, scroll: 0 });
  document.getElementById('dashboardApp').style.display = 'none';
  document.getElementById('authFlow').style.display = 'block';
  renderAuthScreen(0, 0);
  showToast('Signed out of Northstar.');
}

/* ===== 6 & 7. US INSURANCE APP DATA (ALL 5 TABS POPULATED) ===== */
const TAB_META = {
  home: { title: 'Home', sub: 'Eleanor Davis • Member ID NS-904821' },
  policies: { title: 'Policies', sub: '9 Active Policies & Estate Vault' },
  claims: { title: 'Claims', sub: 'Claims Tracker & 24/7 Roadside' },
  billing: { title: 'Billing', sub: 'Statements, Auto-Pay & Receipts' },
  idcards: { title: 'ID Cards', sub: 'Official US Digital Proof of Coverage' }
};

const POLICIES = [
  {
    id: 'life', group: 'life', category: 'Life Insurance', title: 'Term Life — Death Benefit Claim',
    policyNumber: 'NS-55108', status: 'Approved – Awaiting Payment', statusClass: 'status-pending',
    limit: '$5,000,000', limitSub: 'Pending Disbursement',
    summary: 'Insured: Ryan Davis (Deceased) • Beneficiary: Eleanor Davis',
    image: 'https://placehold.co/600x300/143264/c89d4c?text=Northstar+Private+Life',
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
    id: 'auto', group: 'property', category: 'Auto Insurance', title: '2025 Honda Accord & 2024 BMW X5',
    policyNumber: 'NS-88412', status: 'Active', statusClass: 'status-active',
    limit: '$500k / $500k', limitSub: '$500 Deductible',
    summary: '2 Vehicles • 2 Rated Drivers • Roadside & Rental Included',
    image: 'https://placehold.co/600x300/1e293b/ffffff?text=Auto+Premier+Coverage',
    details: [
      ['Covered Vehicles', '2025 Honda Accord Touring (VIN: 1HGCV2F38SA041928), 2024 BMW X5 xDrive40i'],
      ['Rated Drivers', 'Eleanor Davis (Primary), Marcus Davis (Occasional)'],
      ['Bodily Injury / Property', '$500,000 per accident / $250,000 property damage'],
      ['Collision / Comprehensive', '$500 Collision Deductible / $250 Comprehensive Deductible'],
      ['Monthly Premium', '$148.50 / month']
    ],
    benefits: ['24/7 Nationwide Roadside Assistance & 100-mile towing', 'OEM Replacement Parts & Rental Car ($75/day)'],
    documents: ['Texas Auto Liability ID Card (PDF)', 'Auto Declarations Page 2026–2027']
  },
  {
    id: 'home', group: 'property', category: 'Homeowners Insurance', title: '412 Oak Ridge Dr, Austin, TX',
    policyNumber: 'NS-77319', status: 'Active', statusClass: 'status-active',
    limit: '$1,250,000', limitSub: '$2,500 Deductible',
    summary: 'HO-5 Premier Form • Guaranteed Replacement Cost',
    image: 'https://placehold.co/600x300/1d4485/ffffff?text=Austin+Residence+HO-5',
    details: [
      ['Insured Property', '412 Oak Ridge Dr, Austin, TX 78746'],
      ['Dwelling Coverage (A)', '$1,250,000 Guaranteed Replacement Cost'],
      ['Personal Property (C)', '$625,000 Scheduled Valuables & Contents'],
      ['All-Peril Deductible', '$2,500 (1% Wind/Hail)'],
      ['Monthly Premium', '$132.00 / month']
    ],
    benefits: ['Water backup, foundation & windstorm protection', 'Additional Living Expenses up to $250,000'],
    documents: ['HO-5 Policy Declarations (PDF)', 'Mortgagee Evidence of Insurance']
  },
  {
    id: 'health', group: 'health', category: 'Health & Medical', title: 'Northstar Platinum PPO Plan',
    policyNumber: 'NS-66204', status: 'Active', statusClass: 'status-active',
    limit: '$1,500 Ded.', limitSub: '$4,000 OOP Max',
    summary: 'Nationwide PPO Network • $0 Preventive & Virtual Care',
    image: 'https://placehold.co/600x300/0f3d3e/ffffff?text=Platinum+PPO+Health',
    details: [
      ['Primary Member', 'Eleanor Davis (Member ID: NST88492014)'],
      ['Group Number', 'GRP-77410-TX'],
      ['Annual Deductible', '$1,500 Individual ($950 met YTD)'],
      ['Office Visit Copays', '$20 Primary Care / $40 Specialist / $150 ER']
    ],
    benefits: ['$0 Virtual Urgent Care 24/7', 'Mayo Clinic & MD Anderson Center of Excellence access'],
    documents: ['Summary of Benefits & Coverage (SBC)', 'Digital Health ID Card (Front & Back)']
  },
  {
    id: 'estate', group: 'life', category: 'Estate Planning', title: 'Davis Family Living Trust & Will',
    policyNumber: 'NS-EST-9901', status: 'Active', statusClass: 'status-active',
    limit: 'Protected', limitSub: 'Trust & Legal Vault',
    summary: 'Successor Trustee: Eleanor Davis • Probate Shield Active',
    image: 'https://placehold.co/600x300/0b1d3a/ffffff?text=Davis+Family+Trust',
    details: [
      ['Trust Entity', 'Ryan & Eleanor Davis Revocable Living Trust'],
      ['Successor Trustee', 'Eleanor Davis'],
      ['Probate Protection', 'Full Asset Titling & Pour-Over Will Active']
    ],
    benefits: ['Direct $5M life proceeds trust-routing protection', 'Durable Financial POA & Healthcare Directive on file'],
    documents: ['Certificate of Trust (PDF)', 'Executed Pour-Over Will']
  },
  {
    id: 'umbrella', group: 'property', category: 'Umbrella Liability', title: 'Personal Excess Liability Umbrella',
    policyNumber: 'NS-44102', status: 'Active', statusClass: 'status-active',
    limit: '$3,000,000', limitSub: '$0 Deductible',
    summary: 'Excess protection over Auto, Home & Watercraft',
    image: 'https://placehold.co/600x300/143264/ffffff?text=%243M+Umbrella+Shield',
    details: [
      ['Excess Liability Limit', '$3,000,000 per occurrence'],
      ['Underlying Policies', 'Auto (#NS-88412) & Homeowners (#NS-77319)']
    ],
    benefits: ['Worldwide personal liability defense', 'Protects trust assets & home equity'],
    documents: ['Umbrella Policy Certificate (PDF)']
  },
  {
    id: 'dental', group: 'health', category: 'Dental & Vision', title: 'Premier Dental & Vision Plus',
    policyNumber: 'NS-66209', status: 'Active', statusClass: 'status-active',
    limit: '$3,000 / yr', limitSub: '$50 Deductible',
    summary: '100% Preventive Cleanings • $300 Eyewear Allowance',
    image: 'https://placehold.co/600x300/115e59/ffffff?text=Dental+%26+Vision+Plus',
    details: [
      ['Annual Dental Max', '$3,000 per insured member'],
      ['Vision Allowance', '$300 annual frame or contact lens allowance']
    ],
    benefits: ['100% Preventive cleanings & X-rays', '$10 annual eye exam copay'],
    documents: ['Dental & Vision Schedule of Benefits']
  },
  {
    id: 'travel', group: 'health', category: 'Travel Insurance', title: 'Global Executive Annual Multi-Trip',
    policyNumber: 'NS-33910', status: 'Active', statusClass: 'status-active',
    limit: '$250,000', limitSub: '$0 Deductible',
    summary: 'Unlimited International & Domestic Trips up to 45 Days',
    image: 'https://placehold.co/600x300/1e3a8a/ffffff?text=Global+Executive+Travel',
    details: [
      ['Trip Cancellation', 'Up to $15,000 per trip'],
      ['Emergency MedEvac', '$250,000 24/7 Global Air Rescue']
    ],
    benefits: ['Primary rental car collision waiver worldwide', 'Flight-delay lounge pass'],
    documents: ['Schengen & Global Visa Insurance Letter']
  },
  {
    id: 'pet', group: 'health', category: 'Pet Insurance', title: 'Max — Golden Retriever (Age 4)',
    policyNumber: 'NS-22805', status: 'Active', statusClass: 'status-active',
    limit: '90% Reimb.', limitSub: '$250 Annual Ded.',
    summary: 'Accident, Illness & Wellness • Any Licensed US Vet',
    image: 'https://placehold.co/600x300/334155/ffffff?text=Pet+Wellness+%26+Care',
    details: [
      ['Covered Pet', 'Max (Golden Retriever, 4 yrs)'],
      ['Reimbursement Rate', '90% of eligible vet bills']
    ],
    benefits: ['Unlimited annual payout cap', '24/7 Vet Telehealth helpline'],
    documents: ['Pet Policy Certificate (PDF)']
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

function buildDashboardShell() {
  const host = document.getElementById('dashboardApp');
  host.innerHTML = '';

  const header = el('header', { className: 'top-bar' }, [
    el('div', null, [
      el('div', { className: 'active-section-sub', id: 'headerSectionSub' }, [TAB_META.home.sub]),
      el('h1', { className: 'active-section-heading', id: 'headerSectionTitle' }, [TAB_META.home.title])
    ]),
    el('div', { className: 'top-actions' }, [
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
  const modal = el('div', { className: 'modal-backdrop', id: 'modalBackdrop', onClick: closeModalOnBg }, [
    el('div', { className: 'modal-sheet', id: 'modalContent' })
  ]);

  host.append(header, main, aiBtn, nav, modal);
}

/* 6. FLOATING PILL NAVIGATION BAR (5 US INSURANCE TABS) */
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
      id: 'idcards', label: 'ID Cards',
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

  const meta = TAB_META[tabName] || TAB_META.home;
  const titleEl = document.getElementById('headerSectionTitle');
  const subEl = document.getElementById('headerSectionSub');
  if (titleEl) titleEl.textContent = meta.title;
  if (subEl) subEl.textContent = meta.sub;

  restoreScroll(scrollPos);
}

function switchTab(tabName) {
  if (tabName === currentDashTab) return;
  saveCurrentScroll();
  navStack.push({ view: 'dash', tab: tabName, scroll: 0 });
  try { window.history.pushState({ depth: navStack.length - 1 }, ''); } catch (e) {}
  renderDashboardTab(tabName, 0);
}

/* ===== 7. TAB 1: HOME (POLICY SUMMARY, NEXT PAYMENT, QUICK ACTIONS, ALERTS, RECENT ACTIVITY) ===== */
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

  return el('section', { className: 'tab-view active', id: 'tab-home' }, [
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

/* ===== 7. TAB 2: POLICIES ===== */
function buildPoliciesTab() {
  const filters = [['all', 'All (9)'], ['life', 'Life & Estate'], ['property', 'Auto & Home'], ['health', 'Health & Family']].map(([g, label], i) =>
    el('button', { type: 'button', className: i === 0 ? 'f-chip active' : 'f-chip', onClick: function () { filterPolicies(g, this); } }, [label])
  );
  return el('section', { className: 'tab-view', id: 'tab-policies' }, [
    el('div', { className: 'filter-strip', id: 'policyFilters' }, filters),
    el('div', { id: 'allPoliciesList' })
  ]);
}

/* ===== 7. TAB 3: CLAIMS (NEW CLAIM, OPEN TRACKER, PAST CLAIMS, ROADSIDE HELP) ===== */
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
      el('button', { type: 'button', className: 'btn-navy', style: 'margin-top:12px;', onClick: () => showToast('Approval Certificate PDF downloaded.') }, ['Download Approval Certificate'])
    ]),
    roadsideBox,
    el('div', { className: 'section-head' }, [el('h2', null, ['Past Settled Claims'])]),
    pastClaims
  ]);
}

/* ===== 7. TAB 4: BILLING (BALANCE, DUE DATE, AUTOPAY, PAYMENT METHODS, HISTORY, PAPERLESS) ===== */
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
      el('label', { className: 'switch' }, [el('input', { type: 'checkbox', checked: 'true', onChange: () => showToast('Auto-Pay preference updated.') }), el('span', { className: 'slider' })])
    ]),
    el('div', { className: 'ledger-row' }, [
      el('div', null, [el('strong', { style: 'font-size:13.5px;' }, ['Paperless Billing & eStatements']), el('div', { style: 'font-size:11.5px;color:var(--muted);' }, ['eleanordavis088@gmail.com'])]),
      el('label', { className: 'switch' }, [el('input', { type: 'checkbox', checked: 'true', onChange: () => showToast('Paperless delivery preference updated.') }), el('span', { className: 'slider' })])
    ])
  ]);

  const history = el('div', { className: 'card-box' }, [
    ['Nov 20, 2026 • Visa •••• 7741', '#PMT-99281', '$412.80'],
    ['Oct 20, 2026 • Visa •••• 7741', '#PMT-98104', '$412.80'],
    ['Sep 20, 2026 • Visa •••• 7741', '#PMT-96882', '$412.80']
  ].map(([t, ref, amt]) => el('div', { className: 'ledger-row' }, [
    el('div', null, [el('div', { style: 'font-size:13px;font-weight:700;' }, [t]), el('div', { style: 'font-size:11px;color:var(--muted);' }, [ref])]),
    el('strong', { style: 'color:var(--green);' }, [amt])
  ])));

  return el('section', { className: 'tab-view', id: 'tab-billing' }, [
    el('div', { className: 'life-hero-card' }, [
      el('div', { style: 'font-size:11px;font-weight:700;color:#d8b063;text-transform:uppercase;' }, ['Current Statement Balance']),
      el('div', { className: 'benefit-amount' }, ['$412.80']),
      el('div', { className: 'benefit-sub' }, ['Due Date: Dec 20, 2026 • Auto-Pay Scheduled']),
      el('button', { type: 'button', className: 'btn-gold', style: 'width:100%;margin-top:12px;', onClick: openPayModal }, ['Make One-Time Payment'])
    ]),
    el('div', { className: 'section-head' }, [el('h2', null, ['Payment Methods & Paperless'])]),
    settingsBox,
    el('div', { className: 'section-head' }, [el('h2', null, ['Policy Breakdown'])]),
    el('div', { className: 'card-box' }, breakdown),
    el('div', { className: 'section-head' }, [el('h2', null, ['Payment History'])]),
    history
  ]);
}

/* ===== 8. TAB 5: REALISTIC US DIGITAL ID CARDS (AUTO + HEALTH FRONT/BACK + SHARE/EMAIL/DOWNLOAD + OFFICIAL APPLE WALLET) ===== */
let healthCardFlipped = false;

function buildAppleWalletBadge(cardTitle) {
  return el('button', {
    type: 'button',
    className: 'apple-wallet-badge',
    'aria-label': `Add ${cardTitle} to Apple Wallet`,
    onClick: () => showToast(`${cardTitle} added to Apple Wallet!`)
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
    navigator.share({ title: `Northstar ${title}`, text: `Official Northstar Insurance Proof of Coverage — Eleanor Davis` }).catch(() => {});
  } else {
    showToast(`Share link copied for ${title}`);
  }
}

function buildIdCardsTab() {
  /* 1. US AUTO INSURANCE ID CARD */
  const autoCard = el('div', { className: 'us-id-card' }, [
    el('div', { className: 'id-header-bar' }, [
      el('div', { className: 'id-insurer-brand' }, [
        el('div', { className: 'id-mini-shield' }, [el('strong', { style: 'color:#fff;font-size:15px;' }, ['N'])]),
        el('div', null, [
          el('div', { style: 'font-size:14px;font-weight:800;letter-spacing:0.06em;' }, ['NORTHSTAR INSURANCE CO.']),
          el('div', { style: 'font-size:10.5px;color:rgba(255,255,255,.78);' }, ['TEXAS LIABILITY INSURANCE CARD'])
        ])
      ]),
      el('span', { className: 'id-naic-pill' }, ['NAIC #19482'])
    ]),
    el('div', { className: 'id-data-grid' }, [
      el('div', null, [el('div', { className: 'id-field-label' }, ['Policy Number']), el('div', { className: 'id-field-value' }, ['NS-88412'])]),
      el('div', null, [el('div', { className: 'id-field-label' }, ['Effective / Expiration']), el('div', { className: 'id-field-value' }, ['01/01/26 – 01/01/27'])]),
      el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['Named Insured']), el('div', { className: 'id-field-value' }, ['ELEANOR DAVIS'])]),
      el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['Year / Make / Model']), el('div', { className: 'id-field-value' }, ['2025 HONDA ACCORD TOURING'])]),
      el('div', { className: 'id-field-full' }, [el('div', { className: 'id-field-label' }, ['Vehicle Identification Number (VIN)']), el('div', { className: 'id-field-mono' }, ['1HGCV2F38SA041928'])])
    ]),
    el('div', { className: 'id-card-footer-strip' }, [
      el('span', null, ['24/7 Claims & Roadside:']),
      el('strong', { style: 'color:#f8e5b8;font-size:13.5px;' }, ['1-800-555-0199'])
    ])
  ]);

  /* 2. US HEALTH INSURANCE ID CARD (WITH FRONT / BACK FLIP) */
  const healthCardContainer = el('div', { id: 'healthIdCardMount' });

  const container = el('section', { className: 'tab-view', id: 'tab-idcards' }, [
    el('div', { className: 'section-head' }, [el('h2', null, ['Auto Liability ID Card'])]),
    autoCard,
    buildCardActionToolbar('Auto Insurance ID Card'),
    buildAppleWalletBadge('Auto Insurance ID Card'),
    el('div', { className: 'section-head' }, [el('h2', null, ['Health & Rx ID Card'])]),
    healthCardContainer,
    buildCardActionToolbar('Health Insurance ID Card'),
    buildAppleWalletBadge('Health Insurance ID Card')
  ]);

  setTimeout(renderHealthIdCard, 0);
  return container;
}

function renderHealthIdCard() {
  const mount = document.getElementById('healthIdCardMount');
  if (!mount) return;
  mount.innerHTML = '';

  const header = el('div', { className: 'id-header-bar' }, [
    el('div', { className: 'id-insurer-brand' }, [
      el('div', { className: 'id-mini-shield' }, [el('strong', { style: 'color:#fff;font-size:15px;' }, ['N'])]),
      el('div', null, [
        el('div', { style: 'font-size:14px;font-weight:800;letter-spacing:0.05em;' }, ['NORTHSTAR PLATINUM PPO']),
        el('div', { style: 'font-size:10.5px;color:rgba(255,255,255,.78);' }, [healthCardFlipped ? 'CARD BACK • PHARMACY & SUPPORT' : 'CARD FRONT • MEDICAL COVERAGE'])
      ])
    ]),
    el('button', {
      type: 'button',
      className: 'flip-toggle-btn',
      onClick: () => {
        healthCardFlipped = !healthCardFlipped;
        renderHealthIdCard();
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

/* ===== POLICY CARDS & MODALS ===== */
function buildPolicyCard(p) {
  return el('article', { className: 'policy-card', onClick: () => openPolicyDetail(p.id) }, [
    el('div', { className: 'policy-img-wrap' }, [
      el('img', { src: p.image, alt: p.category, loading: 'lazy' }),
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
  const box = document.getElementById('modalContent');
  box.innerHTML = '';
  nodes.forEach(n => { if (n) box.appendChild(n); });
  document.getElementById('modalBackdrop').classList.add('open');
}

function closeModal() {
  document.getElementById('modalBackdrop').classList.remove('open');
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
  openModalNodes([
    modalHeader(p.category + ' • #' + p.policyNumber, p.title),
    el('div', { className: 'card-box' }, p.details.map(([k, v]) => el('div', { className: 'ledger-row' }, [
      el('span', { style: 'font-size:12.5px;color:var(--muted);' }, [k]),
      el('strong', { style: 'font-size:12.5px;text-align:right;max-width:60%;' }, [v])
    ]))),
    el('h3', { style: 'font-size:13.5px;font-weight:800;margin:10px 0 6px;' }, ['Included Coverages & Benefits']),
    el('ul', { style: 'padding-left:18px;margin-bottom:14px;' }, p.benefits.map(b => el('li', { style: 'margin-bottom:6px;font-size:13px;' }, [b]))),
    el('h3', { style: 'font-size:13.5px;font-weight:800;margin:10px 0 6px;' }, ['Policy Documents']),
    el('div', { className: 'card-box' }, p.documents.map(doc => el('div', { className: 'ledger-row' }, [
      el('span', { style: 'font-size:13px;font-weight:600;' }, [doc]),
      el('button', { type: 'button', className: 'text-action-btn', style: 'margin:0;font-size:12.5px;', onClick: () => showToast(`Downloaded ${doc}`) }, ['Download'])
    ]))),
    el('button', {
      type: 'button',
      className: 'btn-navy',
      onClick: () => { closeModal(); switchTab(p.id === 'life' ? 'claims' : 'idcards'); }
    }, [p.id === 'life' ? 'Track $5M Claim' : 'View Digital ID Card'])
  ]);
}

function openProfileModal() {
  openModalNodes([
    modalHeader('Account & Security', 'Eleanor Davis'),
    el('div', { className: 'card-box' }, [
      ['Account Holder', 'Eleanor Davis'],
      ['Member ID', 'NS-904821'],
      ['Email', 'eleanordavis088@gmail.com'],
      ['Verified Payout Bank', 'JPMorgan Private Client •••• 4829']
    ].map(([k, v]) => el('div', { className: 'ledger-row' }, [
      el('span', { style: 'font-size:12.5px;color:var(--muted);' }, [k]),
      el('strong', null, [v])
    ]))),
    el('button', { type: 'button', className: 'btn-navy', style: 'background:#b91c1c;', onClick: handleLogout }, ['Log Out of Northstar'])
  ]);
}

function openNewClaimModal() {
  openModalNodes([
    modalHeader('24/7 Claims Center', 'Start a New Claim'),
    el('form', {
      onSubmit: e => {
        e.preventDefault();
        closeModal();
        switchTab('claims');
        showToast('New claim #CLM-95104 submitted!');
      }
    }, [
      el('label', { style: 'font-size:12px;font-weight:700;' }, ['Select Policy']),
      el('select', { className: 'form-input' }, ['Auto (#NS-88412)', 'Homeowners (#NS-77319)', 'Health (#NS-66204)', 'Umbrella (#NS-44102)'].map(o => el('option', null, [o]))),
      el('label', { style: 'font-size:12px;font-weight:700;' }, ['Incident Description']),
      el('textarea', { className: 'form-input', style: 'height:82px;padding-top:8px;', placeholder: 'Describe what happened...', required: 'true' }),
      el('button', { type: 'submit', className: 'btn-navy' }, ['Submit Claim'])
    ])
  ]);
}

function openRoadsideModal() {
  openModalNodes([
    modalHeader('24/7 Emergency Dispatch', 'Roadside Help'),
    el('form', {
      onSubmit: e => {
        e.preventDefault();
        closeModal();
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

function openPayModal() {
  openModalNodes([
    modalHeader('Express Billing', 'One-Time Payment'),
    el('p', { style: 'font-size:13.5px;margin-bottom:14px;' }, ['Confirm payment of $412.80 using Visa Private Client •••• 7741?']),
    el('button', {
      type: 'button',
      className: 'btn-navy',
      onClick: () => {
        closeModal();
        showToast('Payment of $412.80 confirmed!');
      }
    }, ['Confirm $412.80 Payment'])
  ]);
}

/* SMART NORTHSTAR AI ASSISTANT (ANSWERS QUESTIONS ACROSS ALL POLICIES, BILLING, CLAIMS & ID CARDS) */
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
  openModalNodes([modalHeader('AI Concierge', 'Northstar AI'), chatBox, form]);
  if (prefill) setTimeout(() => form.dispatchEvent(new Event('submit')), 200);
}

function initApp() {
  buildDashboardShell();
  renderList('homePoliciesList', POLICIES.slice(0, 3));
  renderList('allPoliciesList', POLICIES);
  try { window.history.replaceState({ depth: 0 }, ''); } catch (e) {}

  if (getAuthState()) {
    document.getElementById('authFlow').style.display = 'none';
    document.getElementById('dashboardApp').style.display = 'flex';
    applyScreenBackground('dashboard');
    renderDashboardTab('home', 0);
  } else {
    applyScreenBackground('auth');
  }
}

document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', initApp) : initApp();