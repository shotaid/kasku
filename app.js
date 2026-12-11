/**
 * ============================================================================
 * KASKU — MANAJEMEN KEUANGAN MULTI-REKENING (IPHONE EDITION)
 * ============================================================================
 * Fitur Utama:
 * - Multi-Rekening & Filter Saldo Real-Time
 * - Mode Pantau Terbuka + Wajib Login Akun (Username & Password) saat Input
 * - Kategori Transaksi Default & Custom (+ Baru)
 * - Audit Tracking Lengkap & Deteksi Input Mundur (Backdated Flag)
 * - Panel Admin Terproteksi PIN (1234) + Export Excel (.xlsx) 3 Sheet
 * - Sinkronisasi Cloud Google Sheets v2 (6 Sheet) Auto-Polling 5 Detik
 */

const STORAGE_KEYS = {
  STATE: 'kasku_pro_state_v2',
  GS_URL: 'kasku_gs_webapp_url_v2',
  SESSION: 'kasku_active_session_v2'
};

const ACCOUNT_THEMES = {
  blue: 'from-blue-600 to-indigo-700 text-white',
  amber: 'from-amber-500 to-orange-600 text-white',
  sky: 'from-sky-500 to-cyan-600 text-white',
  emerald: 'from-emerald-600 to-teal-700 text-white',
  purple: 'from-purple-600 to-fuchsia-700 text-white'
};

// State Utama Aplikasi
let appState = {
  accounts: [
    { id: 'acc_bca', name: 'BCA Utama', initialBalance: 15000000, color: 'blue' },
    { id: 'acc_mandiri', name: 'Mandiri Tabungan', initialBalance: 8500000, color: 'amber' },
    { id: 'acc_gopay', name: 'GoPay', initialBalance: 1250000, color: 'sky' },
    { id: 'acc_cash', name: 'Dompet Tunai', initialBalance: 750000, color: 'emerald' }
  ],
  transactions: [
    {
      id: 'tx_demo_1',
      accountId: 'acc_bca',
      type: 'in',
      amount: 6500000,
      category: 'Penjualan / Usaha',
      note: 'Settlement pembayaran klien proyek web',
      date: getTodayISO(),
      createdBy: 'Rangga Wijaya',
      createdByUsername: 'rangga',
      createdAt: new Date().toISOString()
    },
    {
      id: 'tx_demo_2',
      accountId: 'acc_cash',
      type: 'out',
      amount: 145000,
      category: 'Operasional Usaha',
      note: 'Pembelian perlengkapan kantor & cetak dokumen',
      date: getTodayISO(),
      createdBy: 'Sinta Maharani',
      createdByUsername: 'sinta',
      createdAt: new Date().toISOString()
    }
  ],
  defaultCategories: {
    in: ['Gaji & Honor', 'Penjualan / Usaha', 'Bonus & Komisi', 'Investasi & Dividen', 'Transfer Masuk', 'Lainnya'],
    out: ['Makan & Minum', 'Belanja Harian', 'Transportasi & BBM', 'Tagihan & Utilitas', 'Operasional Usaha', 'Kesehatan', 'Hiburan', 'Lainnya']
  },
  customCategories: {
    in: [],
    out: []
  },
  users: [
    { id: 'usr_rangga', name: 'Rangga Wijaya', username: 'rangga', password: 'admin123', role: 'admin' },
    { id: 'usr_sinta', name: 'Sinta Maharani', username: 'sinta', password: 'kasir123', role: 'staff' },
    { id: 'usr_budi', name: 'Budi Santoso', username: 'budi', password: 'staf123', role: 'staff' }
  ],
  auditLogs: [
    {
      id: 'log_init_1',
      timestamp: new Date().toISOString(),
      actorName: 'Sistem KasKu',
      actorUsername: 'system',
      actorRole: 'system',
      action: 'INISIALISASI',
      detail: 'Aplikasi KasKu siap digunakan',
      device: detectDeviceLabel()
    }
  ],
  adminPin: '1234'
};

// State UI Sesi & Navigasi
let selectedAccountId = 'all';
let currentTxType = 'out';
let currentUser = null; // null = Mode Tamu (Pantau Read-Only)
let isAdminUnlocked = false;
let pendingPostLoginAction = null;
let pinBuffer = '';
let gsWebAppUrl = '';
let syncIntervalTimer = null;
let isSyncingNow = false;
let diCollapseTimeout = null;

/**
 * ============================================================================
 * INISIALISASI APLIKASI
 * ============================================================================
 */
document.addEventListener('DOMContentLoaded', () => {
  loadLocalState();
  startClock();

  const dateInput = document.getElementById('tx-date');
  if (dateInput) dateInput.value = getTodayISO();

  renderAll();

  // Cek jika URL Google Sheets sudah tersimpan sebelumnya
  const savedUrl = localStorage.getItem(STORAGE_KEYS.GS_URL);
  if (savedUrl) {
    gsWebAppUrl = savedUrl;
    const urlInput = document.getElementById('gs-url-input');
    if (urlInput) urlInput.value = savedUrl;
    startCloudSync();
  }
});

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.STATE);
    if (raw) {
      const parsed = JSON.parse(raw);
      appState = { ...appState, ...parsed };
    }
    const rawSession = localStorage.getItem(STORAGE_KEYS.SESSION);
    if (rawSession) {
      const sess = JSON.parse(rawSession);
      const validUser = appState.users.find(u => u.id === sess.id && u.username === sess.username);
      if (validUser) currentUser = validUser;
    }
  } catch (e) {
    console.warn('Gagal memuat state lokal:', e);
  }
}

function saveLocalState() {
  try {
    localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(appState));
  } catch (e) {
    console.warn('Gagal menyimpan state lokal:', e);
  }
}

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function detectDeviceLabel() {
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone Safari';
  if (/iPad/i.test(ua)) return 'iPadOS';
  if (/Android/i.test(ua)) return 'Android Mobile';
  return 'Desktop Browser';
}

function formatRupiah(num) {
  const n = Number(num || 0);
  const prefix = n < 0 ? '-Rp ' : 'Rp ';
  return prefix + Math.abs(Math.round(n)).toLocaleString('id-ID');
}

function formatCurrencyInput(input) {
  const digits = input.value.replace(/\D/g, '');
  input.value = digits ? Number(digits).toLocaleString('id-ID') : '';
}

function parseCurrencyValue(str) {
  return Number(String(str || '').replace(/\D/g, '')) || 0;
}

/**
 * ============================================================================
 * JAM REAL-TIME & DYNAMIC ISLAND RESPONSIF
 * ============================================================================
 */
function startClock() {
  const update = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const el = document.getElementById('ios-clock');
    if (el) el.textContent = `${hh}:${mm}`;
  };
  update();
  setInterval(update, 10000);
}

function toggleDynamicIsland(e) {
  if (e) e.stopPropagation();
  const di = document.getElementById('dynamic-island');
  if (!di) return;
  if (di.classList.contains('di-collapsed')) {
    expandDynamicIsland();
  } else {
    closeDynamicIsland();
  }
}

function expandDynamicIsland() {
  const di = document.getElementById('dynamic-island');
  const compact = document.getElementById('di-compact-content');
  const expanded = document.getElementById('di-expanded-content');
  if (!di || !compact || !expanded) return;

  // Perbarui data saldo aktif sebelum dibuka
  const stats = calculateDashboardStats();
  document.getElementById('di-exp-balance').textContent = formatRupiah(stats.activeBalance);
  document.getElementById('di-exp-badge').textContent = gsWebAppUrl ? 'Cloud Live' : 'Mode Lokal';

  di.classList.remove('di-collapsed');
  di.classList.add('di-expanded');
  compact.classList.add('hidden');
  expanded.classList.remove('hidden');

  clearTimeout(diCollapseTimeout);
  diCollapseTimeout = setTimeout(() => closeDynamicIsland(), 6000);
}

function closeDynamicIsland() {
  const di = document.getElementById('dynamic-island');
  const compact = document.getElementById('di-compact-content');
  const expanded = document.getElementById('di-expanded-content');
  if (!di || !compact || !expanded) return;

  di.classList.remove('di-expanded');
  di.classList.add('di-collapsed');
  expanded.classList.add('hidden');
  compact.classList.remove('hidden');
}

function notifyDynamicIsland(message, dotColorClass = 'bg-emerald-400') {
  const textEl = document.getElementById('di-compact-text');
  const dotEl = document.getElementById('di-status-dot');
  if (!textEl || !dotEl) return;

  textEl.textContent = message;
  dotEl.className = `w-2 h-2 rounded-full shrink-0 ${dotColorClass}`;

  clearTimeout(diCollapseTimeout);
  diCollapseTimeout = setTimeout(() => {
    updateIdleDynamicIsland();
  }, 3500);
}

function updateIdleDynamicIsland() {
  const textEl = document.getElementById('di-compact-text');
  const dotEl = document.getElementById('di-status-dot');
  if (!textEl || !dotEl) return;

  if (currentUser) {
    textEl.textContent = `${currentUser.name.split(' ')[0]} • ${gsWebAppUrl ? 'Cloud Sync' : 'Aktif'}`;
    dotEl.className = 'w-2 h-2 rounded-full bg-emerald-400 shrink-0';
  } else {
    textEl.textContent = `KasKu • ${gsWebAppUrl ? 'Cloud Pantau' : 'Mode Pantau'}`;
    dotEl.className = 'w-2 h-2 rounded-full bg-amber-400 shrink-0 animate-pulse';
  }
}

/**
 * ============================================================================
 * AUTENTIKASI PENGGUNA (WAJIB LOGIN AKUN BUATAN ADMIN SAAT INPUT)
 * ============================================================================
 */
function handleHeaderUserClick() {
  if (!currentUser) {
    openUserLoginModal(null);
  } else {
    document.getElementById('session-modal-avatar').textContent = currentUser.name.charAt(0).toUpperCase();
    document.getElementById('session-modal-name').textContent = currentUser.name;
    document.getElementById('session-modal-meta').textContent = `@${currentUser.username} • ${currentUser.role.toUpperCase()}`;
    openModal('modal-session-info');
  }
}

function requireAuthForInput(actionAfterLogin = 'form') {
  if (currentUser) return true;
  openUserLoginModal(actionAfterLogin);
  return false;
}

function checkAuthOnFocus(e) {
  if (!currentUser) {
    e.target.blur();
    openUserLoginModal('form');
  }
}

function openUserLoginModal(nextAction) {
  pendingPostLoginAction = nextAction;
  document.getElementById('login-error-msg').classList.add('hidden');
  document.getElementById('login-username').value = '';
  document.getElementById('login-password').value = '';
  openModal('modal-user-login');
  setTimeout(() => document.getElementById('login-username').focus(), 100);
}

function quickFillLogin(username, password) {
  document.getElementById('login-username').value = username;
  document.getElementById('login-password').value = password;
}

function handleUserLoginSubmit(e) {
  e.preventDefault();
  const uname = document.getElementById('login-username').value.trim().toLowerCase();
  const pass = document.getElementById('login-password').value.trim();
  const errEl = document.getElementById('login-error-msg');

  const found = appState.users.find(
    u => u.username.toLowerCase() === uname && u.password === pass
  );

  if (!found) {
    errEl.textContent = 'Username atau password tidak sesuai. Hubungi Admin jika lupa.';
    errEl.classList.remove('hidden');
    recordAuditLog('LOGIN_GAGAL', `Percobaan login gagal untuk username "${uname}"`, uname, 'guest');
    return;
  }

  currentUser = found;
  localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify({ id: found.id, username: found.username }));
  closeModal('modal-user-login');

  recordAuditLog('LOGIN_BERHASIL', `${found.name} (@${found.username}) masuk ke sesi input`);
  notifyDynamicIsland(`Halo, ${found.name.split(' ')[0]}!`, 'bg-emerald-400');
  renderAll();

  if (pendingPostLoginAction === 'form') {
    const formCard = document.getElementById('section-form-card');
    if (formCard) formCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => document.getElementById('tx-amount').focus(), 200);
  }
  pendingPostLoginAction = null;
}

function logoutUser() {
  if (currentUser) {
    recordAuditLog('LOGOUT', `${currentUser.name} (@${currentUser.username}) keluar dari sesi`);
  }
  currentUser = null;
  localStorage.removeItem(STORAGE_KEYS.SESSION);
  closeModal('modal-session-info');
  notifyDynamicIsland('Mode Tamu (Pantau)', 'bg-amber-400');
  renderAll();
}

/**
 * ============================================================================
 * NAVIGASI TAB & PROTEKSI PIN PANEL ADMIN
 * ============================================================================
 */
function navigateTab(tab) {
  const homeView = document.getElementById('view-home');
  const adminView = document.getElementById('view-admin');

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('text-blue-600');
    btn.classList.add('text-slate-400');
  });

  if (tab === 'admin') {
    if (!isAdminUnlocked) {
      openAdminPinModal();
      return;
    }
    homeView.classList.add('hidden');
    adminView.classList.remove('hidden');
    document.getElementById('nav-tab-admin').classList.replace('text-slate-400', 'text-blue-600');
    renderAdminPanel();
    return;
  }

  // Tab Beranda / Catat / Riwayat
  adminView.classList.add('hidden');
  homeView.classList.remove('hidden');

  if (tab === 'catat') {
    document.getElementById('nav-tab-catat').classList.replace('text-slate-400', 'text-blue-600');
    if (!requireAuthForInput('form')) return;
    document.getElementById('section-form-card').scrollIntoView({ behavior: 'smooth' });
  } else if (tab === 'riwayat') {
    document.getElementById('nav-tab-riwayat').classList.replace('text-slate-400', 'text-blue-600');
    document.getElementById('section-history-card').scrollIntoView({ behavior: 'smooth' });
  } else {
    document.getElementById('nav-tab-home').classList.replace('text-slate-400', 'text-blue-600');
    document.getElementById('main-scroll-area').scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function openAdminPinModal() {
  pinBuffer = '';
  updatePinDotsUI();
  document.getElementById('pin-error-text').classList.add('hidden');
  openModal('modal-admin-pin');
}

function pressPinKey(digit) {
  if (pinBuffer.length >= 4) return;
  pinBuffer += digit;
  updatePinDotsUI();

  if (pinBuffer.length === 4) {
    setTimeout(() => verifyAdminPinInput(), 140);
  }
}

function backspacePinBuffer() {
  pinBuffer = pinBuffer.slice(0, -1);
  updatePinDotsUI();
}

function clearPinBuffer() {
  pinBuffer = '';
  updatePinDotsUI();
}

function updatePinDotsUI() {
  const dots = document.querySelectorAll('#pin-dots span');
  dots.forEach((dot, idx) => {
    if (idx < pinBuffer.length) {
      dot.classList.add('bg-blue-500', 'border-blue-400', 'scale-110');
    } else {
      dot.classList.remove('bg-blue-500', 'border-blue-400', 'scale-110');
    }
  });
}

function verifyAdminPinInput() {
  if (pinBuffer === appState.adminPin) {
    isAdminUnlocked = true;
    closeModal('modal-admin-pin');
    recordAuditLog('BUKA_PANEL_ADMIN', 'Akses Panel Admin berhasil diverifikasi dengan PIN');
    notifyDynamicIsland('Panel Admin Terbuka', 'bg-blue-400');
    navigateTab('admin');
  } else {
    document.getElementById('pin-error-text').classList.remove('hidden');
    recordAuditLog('AKSES_ADMIN_DITOLAK', 'Percobaan masuk Panel Admin dengan PIN salah');
    pinBuffer = '';
    updatePinDotsUI();
  }
}

function lockAdminPanel() {
  isAdminUnlocked = false;
  notifyDynamicIsland('Panel Admin Dikunci', 'bg-slate-400');
  navigateTab('home');
}

function openChangePinModal() {
  document.getElementById('old-pin-input').value = '';
  document.getElementById('new-pin-input').value = '';
  openModal('modal-change-pin');
}

async function handleChangePinSubmit(e) {
  e.preventDefault();
  const oldPin = document.getElementById('old-pin-input').value.trim();
  const newPin = document.getElementById('new-pin-input').value.trim();

  if (oldPin !== appState.adminPin) {
    alert('PIN lama tidak sesuai.');
    return;
  }
  if (!/^\d{4}$/.test(newPin)) {
    alert('PIN baru wajib 4 digit angka.');
    return;
  }

  appState.adminPin = newPin;
  saveLocalState();
  const audit = createAuditObject('UBAH_PIN_ADMIN', 'PIN keamanan Panel Admin diperbarui');
  appState.auditLogs.unshift(audit);
  saveLocalState();
  closeModal('modal-change-pin');
  notifyDynamicIsland('PIN Admin Diperbarui', 'bg-emerald-400');

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'CHANGE_PIN', oldPin, newPin, audit });
  }
}

/**
 * ============================================================================
 * KALKULASI SALDO & RENDER HALAMAN DEPAN
 * ============================================================================
 */
function getAccountCurrentBalance(accountId) {
  const acc = appState.accounts.find(a => a.id === accountId);
  if (!acc) return 0;
  let balance = Number(acc.initialBalance || 0);
  appState.transactions.forEach(tx => {
    if (tx.accountId === accountId) {
      balance += tx.type === 'in' ? Number(tx.amount) : -Number(tx.amount);
    }
  });
  return balance;
}

function calculateDashboardStats() {
  const filteredTx = selectedAccountId === 'all'
    ? appState.transactions
    : appState.transactions.filter(t => t.accountId === selectedAccountId);

  let totalIn = 0;
  let countIn = 0;
  let totalOut = 0;
  let countOut = 0;

  filteredTx.forEach(tx => {
    if (tx.type === 'in') {
      totalIn += Number(tx.amount);
      countIn++;
    } else {
      totalOut += Number(tx.amount);
      countOut++;
    }
  });

  const activeBalance = selectedAccountId === 'all'
    ? appState.accounts.reduce((sum, acc) => sum + getAccountCurrentBalance(acc.id), 0)
    : getAccountCurrentBalance(selectedAccountId);

  return { activeBalance, totalIn, countIn, totalOut, countOut, filteredTx };
}

function renderAll() {
  updateSessionUI();
  updateIdleDynamicIsland();
  renderAccountCards();
  renderKPIs();
  populateFormSelects();
  renderHomeHistory();
  if (isAdminUnlocked) renderAdminPanel();
}

function updateSessionUI() {
  const dot = document.getElementById('header-user-dot');
  const label = document.getElementById('header-user-label');
  const roleText = document.getElementById('session-role-text');
  const nameText = document.getElementById('session-name-text');
  const actionBtn = document.getElementById('session-action-btn');
  const shield = document.getElementById('form-guest-shield');
  const lockBadge = document.getElementById('form-lock-badge');
  const creatorInput = document.getElementById('tx-creator-display');

  if (currentUser) {
    dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
    label.textContent = currentUser.name.split(' ')[0];
    roleText.textContent = `Sesi Terverifikasi • ${currentUser.role.toUpperCase()}`;
    roleText.className = 'text-[10px] font-bold uppercase tracking-wider text-emerald-600';
    nameText.textContent = `${currentUser.name} (@${currentUser.username})`;
    actionBtn.textContent = 'Ganti / Keluar';
    actionBtn.className = 'px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 transition';
    shield.classList.add('hidden');
    lockBadge.innerHTML = `✓ ${currentUser.username}`;
    lockBadge.className = 'inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200';
    creatorInput.value = `${currentUser.name} (@${currentUser.username})`;
  } else {
    dot.className = 'w-2 h-2 rounded-full bg-amber-400';
    label.textContent = 'Mode Tamu';
    roleText.textContent = 'Mode Pantau (Tamu)';
    roleText.className = 'text-[10px] font-bold uppercase tracking-wider text-amber-600';
    nameText.textContent = 'Login akun untuk mencatat';
    actionBtn.textContent = 'Login';
    actionBtn.className = 'px-2.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition';
    shield.classList.remove('hidden');
    lockBadge.textContent = 'Wajib Login';
    lockBadge.className = 'inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200';
    creatorInput.value = 'Belum Login';
  }
}

function renderAccountCards() {
  const container = document.getElementById('account-cards-container');
  if (!container) return;

  const totalAll = appState.accounts.reduce((s, a) => s + getAccountCurrentBalance(a.id), 0);
  const allActive = selectedAccountId === 'all';

  let html = `
    <button type="button" onclick="selectAccount('all')" class="shrink-0 w-44 p-3.5 rounded-2xl text-left transition-all ${allActive ? 'bg-slate-900 text-white shadow-md scale-[1.01]' : 'bg-white text-slate-800 border border-slate-200/80 hover:border-slate-300'}">
      <div class="flex items-center justify-between">
        <span class="text-[10px] font-bold uppercase tracking-wider ${allActive ? 'text-blue-300' : 'text-slate-400'}">Gabungan</span>
        <span class="w-2 h-2 rounded-full ${allActive ? 'bg-blue-400' : 'bg-slate-300'}"></span>
      </div>
      <p class="text-xs font-bold mt-1 truncate">Semua Rekening</p>
      <p class="text-sm font-extrabold font-mono mt-2 truncate">${formatRupiah(totalAll)}</p>
    </button>
  `;

  appState.accounts.forEach(acc => {
    const bal = getAccountCurrentBalance(acc.id);
    const isSelected = selectedAccountId === acc.id;
    const gradient = ACCOUNT_THEMES[acc.color] || ACCOUNT_THEMES.blue;

    html += `
      <button type="button" onclick="selectAccount('${acc.id}')" class="shrink-0 w-44 p-3.5 rounded-2xl text-left transition-all ${isSelected ? `bg-gradient-to-br ${gradient} shadow-md scale-[1.01]` : 'bg-white text-slate-800 border border-slate-200/80 hover:border-slate-300'}">
        <div class="flex items-center justify-between">
          <span class="text-[10px] font-bold uppercase tracking-wider ${isSelected ? 'text-white/80' : 'text-slate-400'}">Rekening</span>
          <span class="w-2 h-2 rounded-full ${isSelected ? 'bg-white' : 'bg-blue-500'}"></span>
        </div>
        <p class="text-xs font-bold mt-1 truncate">${escapeHtml(acc.name)}</p>
        <p class="text-sm font-extrabold font-mono mt-2 truncate">${formatRupiah(bal)}</p>
      </button>
    `;
  });

  container.innerHTML = html;
}

function selectAccount(accId) {
  selectedAccountId = accId;
  const badge = document.getElementById('active-account-badge');
  const sub = document.getElementById('history-subtitle');

  if (accId === 'all') {
    badge.textContent = 'Semua Rekening';
    sub.textContent = 'Menampilkan semua mutasi rekening terbaru';
  } else {
    const acc = appState.accounts.find(a => a.id === accId);
    const name = acc ? acc.name : 'Rekening';
    badge.textContent = name;
    sub.textContent = `Filter khusus mutasi: ${name}`;
    const formSelect = document.getElementById('tx-account');
    if (formSelect) formSelect.value = accId;
  }

  renderAccountCards();
  renderKPIs();
  renderHomeHistory();
}

function renderKPIs() {
  const stats = calculateDashboardStats();
  document.getElementById('kpi-balance').textContent = formatRupiah(stats.activeBalance);
  document.getElementById('kpi-balance-sub').textContent = selectedAccountId === 'all'
    ? `Dari ${appState.accounts.length} rekening aktif`
    : 'Saldo akhir rekening terpilih';

  document.getElementById('kpi-income').textContent = formatRupiah(stats.totalIn);
  document.getElementById('kpi-income-count').textContent = `${stats.countIn} transaksi masuk`;

  document.getElementById('kpi-expense').textContent = formatRupiah(stats.totalOut);
  document.getElementById('kpi-expense-count').textContent = `${stats.countOut} transaksi keluar`;
}

/**
 * ============================================================================
 * FORM TRANSAKSI & KATEGORI CUSTOM
 * ============================================================================
 */
function setTxType(type) {
  currentTxType = type;
  const btnOut = document.getElementById('btn-type-out');
  const btnIn = document.getElementById('btn-type-in');

  if (type === 'out') {
    btnOut.className = 'py-2 rounded-xl text-xs font-bold bg-rose-600 text-white shadow-xs transition';
    btnIn.className = 'py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 transition';
  } else {
    btnIn.className = 'py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white shadow-xs transition';
    btnOut.className = 'py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 transition';
  }
  populateFormSelects();
}

function populateFormSelects() {
  const accSelect = document.getElementById('tx-account');
  if (accSelect) {
    const prevVal = accSelect.value;
    accSelect.innerHTML = appState.accounts
      .map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${formatRupiah(getAccountCurrentBalance(a.id))})</option>`)
      .join('');
    if (selectedAccountId !== 'all') {
      accSelect.value = selectedAccountId;
    } else if (prevVal && appState.accounts.some(a => a.id === prevVal)) {
      accSelect.value = prevVal;
    }
  }

  const catSelect = document.getElementById('tx-category');
  if (catSelect) {
    const defs = appState.defaultCategories[currentTxType] || [];
    const custs = appState.customCategories[currentTxType] || [];
    const allCats = [...defs, ...custs];

    catSelect.innerHTML = allCats
      .map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join('') + `<option value="__ADD_NEW__">+ Tambah Kategori Baru...</option>`;
  }
}

function handleCategorySelectChange(selectEl) {
  if (selectEl.value === '__ADD_NEW__') {
    selectEl.selectedIndex = 0;
    openQuickCategoryModal();
  }
}

function openQuickCategoryModal() {
  if (!requireAuthForInput('form')) return;
  document.getElementById('quick-cat-subtitle').textContent =
    `Menambahkan kategori baru untuk ${currentTxType === 'in' ? 'Pemasukan' : 'Pengeluaran'}`;
  document.getElementById('quick-cat-input').value = '';
  openModal('modal-quick-category');
  setTimeout(() => document.getElementById('quick-cat-input').focus(), 100);
}

async function handleQuickCategorySubmit(e) {
  e.preventDefault();
  const name = document.getElementById('quick-cat-input').value.trim();
  if (!name) return;

  const existing = [
    ...(appState.defaultCategories[currentTxType] || []),
    ...(appState.customCategories[currentTxType] || [])
  ];
  if (existing.some(c => c.toLowerCase() === name.toLowerCase())) {
    alert('Nama kategori tersebut sudah tersedia.');
    return;
  }

  appState.customCategories[currentTxType].push(name);
  const audit = createAuditObject('TAMBAH_KATEGORI', `Kategori kustom "${name}" (${currentTxType === 'in' ? 'Pemasukan' : 'Pengeluaran'}) ditambahkan`);
  appState.auditLogs.unshift(audit);
  saveLocalState();

  closeModal('modal-quick-category');
  populateFormSelects();
  document.getElementById('tx-category').value = name;
  notifyDynamicIsland(`Kategori: ${name}`, 'bg-blue-400');

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'ADD_CATEGORY', type: currentTxType, name, audit });
  }
}

async function handleTransactionSubmit(e) {
  e.preventDefault();
  if (!requireAuthForInput('form')) return;

  const accountId = document.getElementById('tx-account').value;
  const amount = parseCurrencyValue(document.getElementById('tx-amount').value);
  const category = document.getElementById('tx-category').value;
  const date = document.getElementById('tx-date').value || getTodayISO();
  const note = document.getElementById('tx-note').value.trim();

  if (!accountId || amount <= 0) {
    alert('Nominal transaksi harus lebih dari Rp 0.');
    return;
  }

  const newTx = {
    id: 'tx_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    accountId,
    type: currentTxType,
    amount,
    category,
    note,
    date,
    createdBy: currentUser.name,
    createdByUsername: currentUser.username,
    createdAt: new Date().toISOString()
  };

  const acc = appState.accounts.find(a => a.id === accountId);
  const accName = acc ? acc.name : accountId;
  const backdateInfo = detectBackdateFlag(date, newTx.createdAt);
  const auditDetail = `${currentTxType === 'in' ? 'Pemasukan' : 'Pengeluaran'} ${formatRupiah(amount)} di ${accName} [${category}]${backdateInfo ? ' — ' + backdateInfo : ''}`;
  const audit = createAuditObject('TAMBAH_TRANSAKSI', auditDetail);

  appState.transactions.unshift(newTx);
  appState.auditLogs.unshift(audit);
  saveLocalState();

  // Reset form sebagian
  document.getElementById('tx-amount').value = '';
  document.getElementById('tx-note').value = '';

  renderAll();
  notifyDynamicIsland(`Tersimpan: ${formatRupiah(amount)}`, currentTxType === 'in' ? 'bg-emerald-400' : 'bg-rose-400');

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'ADD_TRANSACTION', transaction: newTx, audit });
  }
}

/**
 * ============================================================================
 * RIWAYAT TRANSAKSI (READ-ONLY) & DETEKSI INPUT MUNDUR (BACKDATED)
 * ============================================================================
 */
function detectBackdateFlag(txDateStr, createdAtIso) {
  if (!txDateStr || !createdAtIso) return null;
  const createdDate = new Date(createdAtIso);
  const createdDayStr = `${createdDate.getFullYear()}-${String(createdDate.getMonth() + 1).padStart(2, '0')}-${String(createdDate.getDate()).padStart(2, '0')}`;
  if (txDateStr === createdDayStr) return null;

  const d1 = new Date(txDateStr + 'T00:00:00');
  const d2 = new Date(createdDayStr + 'T00:00:00');
  const diffDays = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
  if (diffDays > 0) return `Input Mundur (${diffDays} hari)`;
  if (diffDays < 0) return `Tanggal Maju (${Math.abs(diffDays)} hari)`;
  return null;
}

function formatTimeWIB(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
  } catch {
    return '';
  }
}

function renderHomeHistory() {
  const container = document.getElementById('home-transaction-list');
  if (!container) return;

  const query = (document.getElementById('home-search-input')?.value || '').toLowerCase();
  const { filteredTx } = calculateDashboardStats();

  const items = filteredTx.filter(tx => {
    if (!query) return true;
    return (
      tx.category.toLowerCase().includes(query) ||
      (tx.note || '').toLowerCase().includes(query) ||
      (tx.createdBy || '').toLowerCase().includes(query)
    );
  });

  if (items.length === 0) {
    container.innerHTML = `
      <div class="text-center py-10 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
        <p class="text-xs font-bold text-slate-500">Belum ada transaksi ditemukan</p>
        <p class="text-[11px] text-slate-400 mt-0.5">Transaksi yang dicatat akan langsung muncul di sini</p>
      </div>
    `;
    return;
  }

  container.innerHTML = items.map(tx => {
    const acc = appState.accounts.find(a => a.id === tx.accountId);
    const accName = acc ? acc.name : 'Rekening';
    const isIncome = tx.type === 'in';
    const backdate = detectBackdateFlag(tx.date, tx.createdAt);
    const timeLabel = formatTimeWIB(tx.createdAt);

    return `
      <div class="p-3.5 rounded-2xl bg-slate-50/90 hover:bg-slate-100/80 border border-slate-200/60 transition flex items-start justify-between gap-3">
        <div class="flex items-start gap-3 min-w-0">
          <div class="w-9 h-9 rounded-2xl ${isIncome ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'} flex items-center justify-center font-extrabold text-sm shrink-0 mt-0.5">
            ${isIncome ? '↓' : '↑'}
          </div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(tx.category)}</span>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">${escapeHtml(accName)}</span>
              ${backdate ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">${backdate}</span>` : ''}
            </div>
            <p class="text-xs text-slate-600 mt-0.5 truncate">${escapeHtml(tx.note || 'Tanpa keterangan')}</p>
            <p class="text-[10px] text-slate-400 mt-1">
              Tgl: <strong class="text-slate-600">${tx.date}</strong> • Oleh: <strong class="text-slate-700">${escapeHtml(tx.createdBy)}</strong> ${timeLabel ? `(${timeLabel})` : ''}
            </p>
          </div>
        </div>
        <div class="text-right shrink-0">
          <p class="text-xs sm:text-sm font-extrabold font-mono ${isIncome ? 'text-emerald-600' : 'text-rose-600'}">
            ${isIncome ? '+' : '-'}${formatRupiah(tx.amount)}
          </p>
        </div>
      </div>
    `;
  }).join('');
}

/**
 * ============================================================================
 * PANEL ADMIN: REKENING, USER, KATEGORI, AUDIT LOG & EXPORT EXCEL
 * ============================================================================
 */
function renderAdminPanel() {
  // Status Cloud
  const badge = document.getElementById('admin-cloud-badge');
  const indicator = document.getElementById('gs-connection-indicator');
  if (gsWebAppUrl) {
    badge.textContent = 'Google Sheets Live Sync';
    badge.className = 'px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold';
    indicator.textContent = 'Terhubung (Auto 5d)';
    indicator.className = 'text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700';
  } else {
    badge.textContent = 'Penyimpanan Lokal';
    badge.className = 'px-2 py-0.5 rounded-md bg-white/10 text-slate-300 text-[10px] font-semibold';
    indicator.textContent = 'Tidak Terhubung';
    indicator.className = 'text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600';
  }

  // Statistik Entitas
  document.getElementById('sync-stat-acc').textContent = appState.accounts.length;
  document.getElementById('sync-stat-tx').textContent = appState.transactions.length;
  document.getElementById('sync-stat-usr').textContent = appState.users.length;
  document.getElementById('sync-stat-log').textContent = appState.auditLogs.length;

  renderAdminUsersList();
  renderAdminAccountsList();
  renderAdminCategoriesList();
  renderAdminContributorCards();
  populateAdminFilterDropdowns();
  renderAdminTransactions();
  renderAdminAuditLogs();
}

function renderAdminUsersList() {
  const container = document.getElementById('admin-users-list');
  if (!container) return;

  container.innerHTML = appState.users.map(u => `
    <div class="p-2.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
      <div class="min-w-0">
        <div class="flex items-center gap-1.5">
          <span class="text-xs font-bold text-slate-900 truncate">${escapeHtml(u.name)}</span>
          <span class="text-[10px] font-bold px-1.5 py-0.5 rounded ${u.role === 'admin' ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-700'}">${u.role.toUpperCase()}</span>
        </div>
        <p class="text-[11px] font-mono text-slate-500">@${escapeHtml(u.username)} • Pass: ${escapeHtml(u.password)}</p>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" onclick="promptResetUserPassword('${u.id}')" class="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-700 hover:bg-slate-100">Reset Pass</button>
        <button type="button" onclick="handleDeleteUser('${u.id}')" class="px-2 py-1 rounded-lg bg-rose-50 text-[10px] font-bold text-rose-600 hover:bg-rose-100">Hapus</button>
      </div>
    </div>
  `).join('');
}

async function handleAddUser(e) {
  e.preventDefault();
  const name = document.getElementById('new-user-name').value.trim();
  const username = document.getElementById('new-user-username').value.trim().toLowerCase();
  const password = document.getElementById('new-user-password').value.trim();
  const role = document.getElementById('new-user-role').value;

  if (!/^[a-z0-9._-]+$/.test(username)) {
    alert('Username hanya boleh huruf kecil, angka, titik, atau underscore.');
    return;
  }
  if (password.length < 4) {
    alert('Password minimal 4 karakter.');
    return;
  }
  if (appState.users.some(u => u.username.toLowerCase() === username)) {
    alert('Username sudah digunakan.');
    return;
  }

  const newUser = {
    id: 'usr_' + Date.now(),
    name,
    username,
    password,
    role
  };

  appState.users.push(newUser);
  const audit = createAuditObject('TAMBAH_USER', `Akun baru dibuat: ${name} (@${username}) sebagai ${role.toUpperCase()}`);
  appState.auditLogs.unshift(audit);
  saveLocalState();

  document.getElementById('new-user-name').value = '';
  document.getElementById('new-user-username').value = '';
  document.getElementById('new-user-password').value = '';

  renderAdminPanel();
  notifyDynamicIsland(`User @${username} dibuat`, 'bg-emerald-400');

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'ADD_USER', pin: appState.adminPin, user: newUser, audit });
  }
}

async function promptResetUserPassword(userId) {
  const target = appState.users.find(u => u.id === userId);
  if (!target) return;
  const newPassword = prompt(`Masukkan password baru untuk ${target.name} (@${target.username}):`, target.password);
  if (!newPassword || newPassword.trim().length < 4) return;

  target.password = newPassword.trim();
  const audit = createAuditObject('UBAH_PASSWORD_USER', `Password untuk @${target.username} diperbarui oleh Admin`);
  appState.auditLogs.unshift(audit);
  saveLocalState();
  renderAdminPanel();

  if (gsWebAppUrl) {
    await postToGoogleSheets({
      action: 'UPDATE_USER_PASSWORD',
      pin: appState.adminPin,
      id: userId,
      newPassword: target.password,
      audit
    });
  }
}

async function handleDeleteUser(userId) {
  const target = appState.users.find(u => u.id === userId);
  if (!target) return;

  const adminCount = appState.users.filter(u => u.role === 'admin').length;
  if (target.role === 'admin' && adminCount <= 1) {
    alert('Tidak dapat menghapus akun Admin terakhir.');
    return;
  }
  if (!confirm(`Hapus akun ${target.name} (@${target.username})?`)) return;

  appState.users = appState.users.filter(u => u.id !== userId);
  const audit = createAuditObject('HAPUS_USER', `Akun pengguna ${target.name} (@${target.username}) dihapus`);
  appState.auditLogs.unshift(audit);
  saveLocalState();
  renderAdminPanel();

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'DELETE_USER', pin: appState.adminPin, id: userId, audit });
  }
}

function renderAdminAccountsList() {
  const container = document.getElementById('admin-accounts-list');
  if (!container) return;

  container.innerHTML = appState.accounts.map(acc => {
    const currentBal = getAccountCurrentBalance(acc.id);
    return `
      <div class="p-2.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(acc.name)}</p>
          <p class="text-[11px] font-mono text-slate-500">Awal: ${formatRupiah(acc.initialBalance)} • <strong class="text-blue-700">Akhir: ${formatRupiah(currentBal)}</strong></p>
        </div>
        <button type="button" onclick="handleDeleteAccount('${acc.id}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 text-[10px] font-bold hover:bg-rose-100 shrink-0">Hapus</button>
      </div>
    `;
  }).join('');
}

async function handleAddAccount(e) {
  e.preventDefault();
  const name = document.getElementById('new-acc-name').value.trim();
  const initialBalance = parseCurrencyValue(document.getElementById('new-acc-balance').value);
  const color = document.getElementById('new-acc-color').value;
  if (!name) return;

  const newAcc = {
    id: 'acc_' + Date.now(),
    name,
    initialBalance,
    color
  };

  appState.accounts.push(newAcc);
  const audit = createAuditObject('TAMBAH_REKENING', `Rekening "${name}" ditambahkan (Saldo awal ${formatRupiah(initialBalance)})`);
  appState.auditLogs.unshift(audit);
  saveLocalState();

  document.getElementById('new-acc-name').value = '';
  document.getElementById('new-acc-balance').value = '';
  renderAll();

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'ADD_ACCOUNT', pin: appState.adminPin, account: newAcc, audit });
  }
}

async function handleDeleteAccount(accId) {
  if (appState.accounts.length <= 1) {
    alert('Minimal harus tersisa 1 rekening sumber.');
    return;
  }
  const target = appState.accounts.find(a => a.id === accId);
  if (!target || !confirm(`Hapus rekening "${target.name}" beserta seluruh mutasinya?`)) return;

  appState.accounts = appState.accounts.filter(a => a.id !== accId);
  appState.transactions = appState.transactions.filter(t => t.accountId !== accId);
  if (selectedAccountId === accId) selectedAccountId = 'all';

  const audit = createAuditObject('HAPUS_REKENING', `Rekening "${target.name}" dihapus beserta riwayat terkait`);
  appState.auditLogs.unshift(audit);
  saveLocalState();
  renderAll();

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'DELETE_ACCOUNT', pin: appState.adminPin, id: accId, audit });
  }
}

function renderAdminCategoriesList() {
  const container = document.getElementById('admin-categories-list');
  if (!container) return;

  const rows = [];
  ['out', 'in'].forEach(type => {
    const label = type === 'in' ? 'Masuk' : 'Keluar';
    (appState.customCategories[type] || []).forEach(name => {
      rows.push(`
        <div class="px-3 py-2 rounded-xl bg-blue-50/60 border border-blue-100 flex items-center justify-between text-xs">
          <span><strong class="text-blue-700">[${label}]</strong> ${escapeHtml(name)} <span class="text-[10px] text-blue-500">(Custom)</span></span>
          <button type="button" onclick="handleDeleteCategory('${type}', '${escapeHtml(name)}')" class="text-rose-600 font-bold text-[11px]">Hapus</button>
        </div>
      `);
    });
    (appState.defaultCategories[type] || []).forEach(name => {
      rows.push(`
        <div class="px-3 py-1.5 rounded-xl bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <span><strong>[${label}]</strong> ${escapeHtml(name)}</span>
          <span class="text-[10px]">Bawaan</span>
        </div>
      `);
    });
  });

  container.innerHTML = rows.join('');
}

async function handleAdminAddCategory(e) {
  e.preventDefault();
  const type = document.getElementById('admin-cat-type').value;
  const name = document.getElementById('admin-cat-name').value.trim();
  if (!name) return;

  const existing = [...appState.defaultCategories[type], ...appState.customCategories[type]];
  if (existing.some(c => c.toLowerCase() === name.toLowerCase())) {
    alert('Kategori sudah ada.');
    return;
  }

  appState.customCategories[type].push(name);
  const audit = createAuditObject('TAMBAH_KATEGORI', `Kategori kustom "${name}" ditambahkan via Panel Admin`);
  appState.auditLogs.unshift(audit);
  saveLocalState();
  document.getElementById('admin-cat-name').value = '';
  renderAll();

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'ADD_CATEGORY', type, name, audit });
  }
}

async function handleDeleteCategory(type, name) {
  appState.customCategories[type] = (appState.customCategories[type] || []).filter(c => c !== name);
  const audit = createAuditObject('HAPUS_KATEGORI', `Kategori kustom "${name}" dihapus`);
  appState.auditLogs.unshift(audit);
  saveLocalState();
  renderAll();

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'DELETE_CATEGORY', pin: appState.adminPin, type, name, audit });
  }
}

function renderAdminContributorCards() {
  const container = document.getElementById('admin-contributor-cards');
  if (!container) return;

  const map = {};
  appState.transactions.forEach(tx => {
    const key = tx.createdBy || 'Pengguna';
    if (!map[key]) map[key] = { count: 0, total: 0 };
    map[key].count++;
    map[key].total += Number(tx.amount || 0);
  });

  const entries = Object.entries(map);
  if (entries.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-400">Belum ada data kontribusi transaksi.</p>`;
    return;
  }

  container.innerHTML = entries.map(([name, stat]) => `
    <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
      <p class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(name)}</p>
      <p class="text-[11px] text-slate-500 mt-0.5">${stat.count} transaksi tercatat</p>
      <p class="text-xs font-extrabold font-mono text-blue-700 mt-1">${formatRupiah(stat.total)}</p>
    </div>
  `).join('');
}

function switchAdminAuditTab(tab) {
  const panelTx = document.getElementById('panel-admin-tx');
  const panelLog = document.getElementById('panel-admin-log');
  const btnTx = document.getElementById('tab-admin-tx');
  const btnLog = document.getElementById('tab-admin-log');

  if (tab === 'tx') {
    panelTx.classList.remove('hidden');
    panelLog.classList.add('hidden');
    btnTx.className = 'px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold';
    btnLog.className = 'px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold';
  } else {
    panelTx.classList.add('hidden');
    panelLog.classList.remove('hidden');
    btnLog.className = 'px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold';
    btnTx.className = 'px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold';
  }
}

function populateAdminFilterDropdowns() {
  const accFilter = document.getElementById('filter-admin-acc');
  if (accFilter) {
    const prev = accFilter.value;
    accFilter.innerHTML = `<option value="all">Semua Rekening</option>` +
      appState.accounts.map(a => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('');
    if (prev) accFilter.value = prev;
  }

  const userFilter = document.getElementById('filter-admin-user');
  if (userFilter) {
    const prev = userFilter.value;
    const creators = [...new Set(appState.transactions.map(t => t.createdBy).filter(Boolean))];
    userFilter.innerHTML = `<option value="all">Semua Penginput</option>` +
      creators.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if (prev) userFilter.value = prev;
  }
}

function renderAdminTransactions() {
  const container = document.getElementById('admin-transaction-list');
  if (!container) return;

  const fAcc = document.getElementById('filter-admin-acc')?.value || 'all';
  const fType = document.getElementById('filter-admin-type')?.value || 'all';
  const fUser = document.getElementById('filter-admin-user')?.value || 'all';
  const fDate = document.getElementById('filter-admin-date')?.value || '';
  const fSearch = (document.getElementById('filter-admin-search')?.value || '').toLowerCase();

  const filtered = appState.transactions.filter(tx => {
    if (fAcc !== 'all' && tx.accountId !== fAcc) return false;
    if (fType !== 'all' && tx.type !== fType) return false;
    if (fUser !== 'all' && tx.createdBy !== fUser) return false;
    if (fDate && tx.date !== fDate) return false;
    if (fSearch && !tx.category.toLowerCase().includes(fSearch) && !(tx.note || '').toLowerCase().includes(fSearch)) return false;
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-400 text-center py-6">Tidak ada transaksi yang cocok dengan filter.</p>`;
    return;
  }

  container.innerHTML = filtered.map(tx => {
    const acc = appState.accounts.find(a => a.id === tx.accountId);
    const accName = acc ? acc.name : tx.accountId;
    const backdate = detectBackdateFlag(tx.date, tx.createdAt);

    return `
      <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-xs font-extrabold text-slate-900">${escapeHtml(tx.category)}</span>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">${escapeHtml(accName)}</span>
            ${backdate ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">${backdate}</span>` : ''}
          </div>
          <p class="text-[11px] text-slate-500 mt-0.5 truncate">${escapeHtml(tx.note || '-')} • Tgl: ${tx.date} • Input: <strong>${escapeHtml(tx.createdBy)}</strong></p>
        </div>
        <div class="flex items-center gap-2.5 shrink-0">
          <span class="text-xs font-extrabold font-mono ${tx.type === 'in' ? 'text-emerald-600' : 'text-rose-600'}">
            ${tx.type === 'in' ? '+' : '-'}${formatRupiah(tx.amount)}
          </span>
          <button type="button" onclick="handleDeleteTransaction('${tx.id}')" class="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold">Hapus</button>
        </div>
      </div>
    `;
  }).join('');
}

async function handleDeleteTransaction(txId) {
  const target = appState.transactions.find(t => t.id === txId);
  if (!target || !confirm(`Hapus transaksi ${target.category} senilai ${formatRupiah(target.amount)}?`)) return;

  appState.transactions = appState.transactions.filter(t => t.id !== txId);
  const audit = createAuditObject('HAPUS_TRANSAKSI', `Menghapus transaksi ${target.category} (${formatRupiah(target.amount)})`);
  appState.auditLogs.unshift(audit);
  saveLocalState();
  renderAll();
  notifyDynamicIsland('Transaksi Dihapus', 'bg-rose-400');

  if (gsWebAppUrl) {
    await postToGoogleSheets({ action: 'DELETE_TRANSACTION', pin: appState.adminPin, id: txId, audit });
  }
}

function renderAdminAuditLogs() {
  const container = document.getElementById('panel-admin-log');
  if (!container) return;

  container.innerHTML = appState.auditLogs.map(log => {
    const dt = new Date(log.timestamp);
    const formatted = dt.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    return `
      <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0">
          <span class="text-[10px] font-extrabold px-2 py-0.5 rounded bg-slate-900 text-white mr-1.5">${escapeHtml(log.action)}</span>
          <span class="font-bold text-slate-800">${escapeHtml(log.actorName)}</span>
          <span class="text-slate-600">— ${escapeHtml(log.detail)}</span>
        </div>
        <span class="text-[10px] font-mono text-slate-400 shrink-0">${formatted} • ${escapeHtml(log.device)}</span>
      </div>
    `;
  }).join('');
}

function createAuditObject(action, detail, overrideUsername = null, overrideRole = null) {
  return {
    id: 'log_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    timestamp: new Date().toISOString(),
    actorName: currentUser ? currentUser.name : (overrideUsername || 'Tamu'),
    actorUsername: currentUser ? currentUser.username : (overrideUsername || 'guest'),
    actorRole: currentUser ? currentUser.role : (overrideRole || 'guest'),
    action,
    detail,
    device: detectDeviceLabel()
  };
}

function recordAuditLog(action, detail, overrideUsername = null, overrideRole = null) {
  const audit = createAuditObject(action, detail, overrideUsername, overrideRole);
  appState.auditLogs.unshift(audit);
  saveLocalState();
  if (gsWebAppUrl) {
    postToGoogleSheets({ action: 'ADD_AUDIT_LOG', audit });
  }
}

/**
 * ============================================================================
 * EXPORT LAPORAN EXCEL (.XLSX) 3 SHEET VIA SHEETJS
 * ============================================================================
 */
function exportToExcel() {
  if (typeof XLSX === 'undefined') {
    alert('Library SheetJS sedang dimuat, silakan coba beberapa detik lagi.');
    return;
  }

  const wb = XLSX.utils.book_new();

  // Sheet 1: Riwayat Transaksi + Audit Info
  let totalIn = 0;
  let totalOut = 0;
  const txRows = appState.transactions.map((tx, idx) => {
    const acc = appState.accounts.find(a => a.id === tx.accountId);
    const amount = Number(tx.amount || 0);
    if (tx.type === 'in') totalIn += amount;
    else totalOut += amount;

    return {
      No: idx + 1,
      Tanggal: tx.date,
      Rekening: acc ? acc.name : tx.accountId,
      Jenis: tx.type === 'in' ? 'Pemasukan' : 'Pengeluaran',
      Kategori: tx.category,
      Nominal_Rp: amount,
      Catatan: tx.note || '',
      Diinput_Oleh: tx.createdBy,
      Username: tx.createdByUsername || '-',
      Status_Audit: detectBackdateFlag(tx.date, tx.createdAt) || 'Normal'
    };
  });

  txRows.push({
    No: '',
    Tanggal: 'TOTAL',
    Rekening: '',
    Jenis: `Masuk: ${formatRupiah(totalIn)}`,
    Kategori: `Keluar: ${formatRupiah(totalOut)}`,
    Nominal_Rp: totalIn - totalOut,
    Catatan: 'Selisih Bersih Arus Kas',
    Diinput_Oleh: '',
    Username: '',
    Status_Audit: ''
  });

  const wsTx = XLSX.utils.json_to_sheet(txRows);
  XLSX.utils.book_append_sheet(wb, wsTx, 'Riwayat_Transaksi');

  // Sheet 2: Ringkasan Rekening
  const accRows = appState.accounts.map((acc, idx) => ({
    No: idx + 1,
    Nama_Rekening: acc.name,
    Saldo_Awal_Rp: Number(acc.initialBalance || 0),
    Saldo_Akhir_Rp: getAccountCurrentBalance(acc.id)
  }));
  const wsAcc = XLSX.utils.json_to_sheet(accRows);
  XLSX.utils.book_append_sheet(wb, wsAcc, 'Ringkasan_Rekening');

  // Sheet 3: Log Aktivitas Audit
  const logRows = appState.auditLogs.map((log, idx) => ({
    No: idx + 1,
    Waktu_ISO: log.timestamp,
    Pelaku: log.actorName,
    Username: log.actorUsername,
    Peran: log.actorRole,
    Aksi: log.action,
    Detail: log.detail,
    Perangkat: log.device
  }));
  const wsLog = XLSX.utils.json_to_sheet(logRows);
  XLSX.utils.book_append_sheet(wb, wsLog, 'Log_Aktivitas_Audit');

  const filename = `Laporan_KasKu_${getTodayISO()}.xlsx`;
  XLSX.writeFile(wb, filename);
  recordAuditLog('EXPORT_EXCEL', `Mengunduh laporan Excel 3 sheet (${filename})`);
  notifyDynamicIsland('Excel (.xlsx) Diunduh', 'bg-emerald-400');
}

/**
 * ============================================================================
 * SINKRONISASI CLOUD GOOGLE SHEETS V2 (6 SHEET)
 * ============================================================================
 */
function connectGoogleSheets() {
  const inputUrl = document.getElementById('gs-url-input').value.trim();
  if (!inputUrl || !inputUrl.startsWith('https://script.google.com/')) {
    alert('Masukkan URL Web App Google Apps Script yang valid (berawalan https://script.google.com/.../exec).');
    return;
  }
  gsWebAppUrl = inputUrl;
  localStorage.setItem(STORAGE_KEYS.GS_URL, gsWebAppUrl);
  startCloudSync();
  notifyDynamicIsland('Menghubungkan Cloud...', 'bg-blue-400');
}

function disconnectGoogleSheets() {
  gsWebAppUrl = '';
  localStorage.removeItem(STORAGE_KEYS.GS_URL);
  if (syncIntervalTimer) clearInterval(syncIntervalTimer);
  updateSyncPillUI(false);
  renderAll();
  notifyDynamicIsland('Koneksi Cloud Diputus', 'bg-slate-400');
}

function startCloudSync() {
  if (syncIntervalTimer) clearInterval(syncIntervalTimer);
  updateSyncPillUI(true);
  fetchFromGoogleSheets();
  syncIntervalTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && gsWebAppUrl) {
      fetchFromGoogleSheets();
    }
  }, 5000);
}

function triggerManualSync() {
  if (!gsWebAppUrl) {
    notifyDynamicIsland('Mode Lokal (Belum Sync)', 'bg-amber-400');
    return;
  }
  notifyDynamicIsland('Menyinkronkan Data...', 'bg-blue-400');
  fetchFromGoogleSheets();
}

async function fetchFromGoogleSheets() {
  if (!gsWebAppUrl || isSyncingNow) return;
  isSyncingNow = true;

  try {
    const res = await fetch(gsWebAppUrl);
    const json = await res.json();
    if (json.status === 'success' && json.data) {
      const d = json.data;
      if (Array.isArray(d.accounts) && d.accounts.length > 0) appState.accounts = d.accounts;
      if (Array.isArray(d.transactions)) appState.transactions = d.transactions;
      if (d.defaultCategories) appState.defaultCategories = d.defaultCategories;
      if (d.customCategories) appState.customCategories = d.customCategories;
      if (Array.isArray(d.users) && d.users.length > 0) appState.users = d.users;
      if (Array.isArray(d.auditLogs)) appState.auditLogs = d.auditLogs;

      saveLocalState();
      updateSyncPillUI(true);
      renderAll();
    }
  } catch (err) {
    console.warn('Sync GET error:', err);
  } finally {
    isSyncingNow = false;
  }
}

async function postToGoogleSheets(payload) {
  if (!gsWebAppUrl) return;
  try {
    const res = await fetch(gsWebAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (json.status === 'success' && json.data) {
      const d = json.data;
      if (Array.isArray(d.accounts) && d.accounts.length > 0) appState.accounts = d.accounts;
      if (Array.isArray(d.transactions)) appState.transactions = d.transactions;
      if (Array.isArray(d.users) && d.users.length > 0) appState.users = d.users;
      if (Array.isArray(d.auditLogs)) appState.auditLogs = d.auditLogs;
      saveLocalState();
      renderAll();
    }
  } catch (err) {
    console.warn('Sync POST error:', err);
  }
}

function updateSyncPillUI(isConnected) {
  const pill = document.getElementById('sync-status-pill');
  if (!pill) return;
  if (isConnected) {
    pill.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span> Cloud Google Sheets Live`;
    pill.className = 'inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200';
  } else {
    pill.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-slate-500"></span> Mode Lokal`;
    pill.className = 'inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-200/80 text-slate-700';
  }
}

/**
 * ============================================================================
 * MODAL HELPERS & ESCAPE HTML
 * ============================================================================
 */
function openModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove('hidden');
    el.classList.add('flex');
  }
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.add('hidden');
    el.classList.remove('flex');
  }
}


function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"')
    .replace(/'/g, ''');
}
