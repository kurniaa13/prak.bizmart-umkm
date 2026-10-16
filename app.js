// =====================================================================
//  BizMart UMKM - inti aplikasi (data, autentikasi, aturan validasi, layanan)
//  Penyimpanan: localStorage (tanpa backend) - cocok untuk demo & pengujian.
// =====================================================================

// --- HELPER UMUM ---
const $ = (id) => document.getElementById(id);
const read = (k, d = []) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupiah = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
const ok = (msg, extra = {}) => ({ success: true, msg, ...extra });
const fail = (msg) => ({ success: false, msg });

// --- KONSTANTA ---
const SESSION_MINUTES = 60;          // sesi berakhir bila tidak ada aktivitas selama ini
const LOW_STOCK = 5;                 // batas "stok menipis"
const DATA_VERSION = 2;
const ROLE_LABEL = { superadmin: 'SuperAdmin', admin: 'Admin Operasional', umkm: 'Pelaku UMKM' };
const HOME = { superadmin: 'superadmin.html', admin: 'dashboard.html', umkm: 'user.html' };
const ORDER_STATUS = { Baru: 'Menunggu Konfirmasi', Dikemas: 'Dikemas', Dikirim: 'Dikirim', Selesai: 'Selesai', Dibatalkan: 'Dibatalkan' };
const ORDER_FLOW = { Baru: ['Dikemas', 'Dibatalkan'], Dikemas: ['Dikirim', 'Dibatalkan'], Dikirim: ['Selesai'] };
const SHIPPING = { reguler: { label: 'Reguler (3-5 hari)', cost: 10000 }, hemat: { label: 'Hemat (5-7 hari)', cost: 7000 }, express: { label: 'Express (1-2 hari)', cost: 25000 } };
const PAYMENT = ['COD (Bayar di Tempat)', 'Transfer Bank', 'E-Wallet'];
const BACKUP_KEYS = ['users', 'products', 'categories', 'orders', 'vouchers', 'activityLog', 'seq', 'dataVersion'];

const badge = (s) => {
    const m = { Approved: ['ok', 'Disetujui'], Pending: ['wait', 'Menunggu'], Rejected: ['off', 'Ditolak'], Suspended: ['off', 'Ditangguhkan'] }[s] || ['wait', s];
    return `<span class="badge ${m[0]}">${m[1]}</span>`;
};
const orderBadge = (s) => `<span class="badge st-${esc(s)}">${esc(ORDER_STATUS[s] || s)}</span>`;

function showMsg(id, msg, okFlag = false) {
    const el = $(id);
    el.innerText = msg;
    el.className = 'alert ' + (okFlag ? 'success' : 'danger');
    clearTimeout(el._t);
    if (okFlag) el._t = setTimeout(() => { el.className = 'alert'; }, 4000);
}
function toast(msg, okFlag = true) {
    let box = $('toastBox');
    if (!box) { box = document.createElement('div'); box.id = 'toastBox'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast ' + (okFlag ? 'ok' : 'no');
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => t.remove(), okFlag ? 3500 : 6500);
}
const notify = (r) => { toast(r.msg, r.success); return r.success; };

// --- HASH PASSWORD (SHA-256 sinkron) ---
// Catatan: ini hanya untuk demo front-end agar password tidak tersimpan polos di localStorage.
// Di sistem produksi hashing wajib dilakukan di server (bcrypt/argon2).
function sha256(msg) {
    const bytes = Array.from(new TextEncoder().encode(msg));
    const primes = [];
    for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n);
    const frac = (x) => Math.floor((x - Math.floor(x)) * 4294967296);
    const K = primes.map(p => frac(Math.cbrt(p)));
    let H = primes.slice(0, 8).map(p => frac(Math.sqrt(p)));
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 255);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < bytes.length; o += 64) {
        const w = new Array(64);
        for (let i = 0; i < 16; i++) w[i] = (bytes[o + 4 * i] << 24) | (bytes[o + 4 * i + 1] << 16) | (bytes[o + 4 * i + 2] << 8) | bytes[o + 4 * i + 3];
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        let [a, b, c, d, e, f, g, h] = H;
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + maj) | 0;
            h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        const v = [a, b, c, d, e, f, g, h];
        H = H.map((x, i) => (x + v[i]) | 0);
    }
    return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
const hashPw = (email, pw) => sha256('bizmart|' + email + '|' + pw);

// --- ID BERURUT ---
function nextId(coll, list, base = 0) {
    const seq = read('seq', {});
    const cur = Math.max(seq[coll] || 0, base, ...list.map(x => (typeof x.id === 'number' && x.id < 1e11) ? x.id : 0));
    seq[coll] = cur + 1;
    write('seq', seq);
    return cur + 1;
}

// =====================================================================
//  DATA AWAL (SEED) & MIGRASI
// =====================================================================
function mulberry32(a) {
    return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

function seedUsers() {
    const now = new Date().toISOString();
    const mk = (id, name, email, role, status) => ({ id, name, email, passHash: hashPw(email, 'Password123'), role, status, createdAt: now });
    return [
        mk(1, 'Super Admin Pusat', 'superadmin@bizmart.com', 'superadmin', 'Approved'),
        mk(2, 'Admin Daerah A', 'admin@bizmart.com', 'admin', 'Approved'),
        mk(3, 'UMKM Berkah', 'umkm@bizmart.com', 'umkm', 'Approved'),
        mk(4, 'Toko Sari Rasa', 'sarirasa@bizmart.com', 'umkm', 'Approved'),
        mk(5, 'Warung Maju Jaya', 'umkm.pending@bizmart.com', 'umkm', 'Pending'),
        mk(6, 'Admin Daerah B', 'admin.pending@bizmart.com', 'admin', 'Pending')
    ];
}
function seedCategories() {
    return ['Makanan', 'Minuman', 'Pakaian', 'Kerajinan', 'Lainnya'].map((name, i) => ({ id: i + 1, name }));
}
function seedProducts() {
    const now = new Date().toISOString();
    const p = (id, name, category, price, stock, icon, desc, isArchived = false) => ({ id, name, category, price, stock, isArchived, icon, desc, createdAt: now });
    return [
        p(101, 'Keripik Tempe Renyah', 'Makanan', 15000, 50, '🍘', 'Keripik tempe gurih, tanpa pengawet.'),
        p(102, 'Batik Tulis Madura', 'Pakaian', 250000, 12, '👘', 'Batik tulis motif khas Madura.', true),
        p(103, 'Kopi Robusta Lumajang 250g', 'Minuman', 45000, 80, '☕', 'Kopi robusta sangrai medium.'),
        p(104, 'Sambal Pecel Botol', 'Makanan', 22000, 3, '🌶️', 'Sambal pecel pedas manis 200 gram.'),
        p(105, 'Tas Anyaman Pandan', 'Kerajinan', 85000, 20, '👜', 'Tas anyaman pandan buatan perajin lokal.'),
        p(106, 'Kaos Sablon Lokal', 'Pakaian', 75000, 35, '👕', 'Kaos katun combed 30s, sablon manual.'),
        p(107, 'Madu Hutan Murni 500ml', 'Minuman', 120000, 15, '🍯', 'Madu hutan asli tanpa campuran.'),
        p(108, 'Gantungan Kunci Rotan', 'Kerajinan', 8000, 200, '🔑', 'Souvenir gantungan kunci rotan.')
    ];
}
function seedVouchers() {
    const d = new Date(); d.setFullYear(d.getFullYear() + 1);
    return [
        { id: 1, code: 'HEMAT10', type: 'percent', value: 10, minSpend: 50000, quota: 100, used: 0, expiry: ymd(d), active: true },
        { id: 2, code: 'ONGKIR5K', type: 'nominal', value: 5000, minSpend: 25000, quota: 50, used: 0, expiry: ymd(d), active: true }
    ];
}
// Pesanan contoh agar grafik pendapatan langsung terisi (ditandai demo:true)
function seedOrders(users, products) {
    const buyers = users.filter(u => u.role === 'umkm' && u.status === 'Approved');
    if (!buyers.length || !products.length) return [];
    const rnd = mulberry32(20260101);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const now = Date.now();
    const shipKeys = Object.keys(SHIPPING);
    const list = [];
    for (let i = 0; i < 75; i++) {
        const daysAgo = Math.floor(Math.pow(rnd(), 1.25) * 400);
        const created = new Date(now - daysAgo * 864e5);
        created.setHours(8 + Math.floor(rnd() * 12), Math.floor(rnd() * 60), 0, 0);
        if (created.getTime() > now) created.setTime(now - 36e5);
        const buyer = pick(buyers);
        const chosen = [...products].sort(() => rnd() - 0.5).slice(0, 1 + Math.floor(rnd() * 3));
        const items = chosen.map(p => ({ productId: p.id, name: p.name, price: p.price, qty: 1 + Math.floor(rnd() * 4), icon: p.icon }));
        const subtotal = items.reduce((s, it) => s + it.price * it.qty, 0);
        const ship = pick(shipKeys);
        let status;
        if (daysAgo > 8) status = rnd() < 0.88 ? 'Selesai' : 'Dibatalkan';
        else if (daysAgo <= 1) status = rnd() < 0.6 ? 'Baru' : 'Dikemas';
        else if (daysAgo <= 3) status = rnd() < 0.5 ? 'Dikemas' : 'Dikirim';
        else status = rnd() < 0.5 ? 'Dikirim' : 'Selesai';
        const t0 = created.getTime();
        const at = (h) => new Date(Math.min(t0 + h * 36e5, now)).toISOString();
        const history = [{ status: 'Baru', at: created.toISOString(), by: buyer.name }];
        let completedAt = null;
        if (status === 'Dibatalkan') history.push({ status, at: at(5), by: buyer.name, note: 'Dibatalkan pembeli' });
        else {
            if (['Dikemas', 'Dikirim', 'Selesai'].includes(status)) history.push({ status: 'Dikemas', at: at(6), by: 'Admin Daerah A' });
            if (['Dikirim', 'Selesai'].includes(status)) history.push({ status: 'Dikirim', at: at(24), by: 'Admin Daerah A' });
            if (status === 'Selesai') { completedAt = at(24 * (2 + Math.floor(rnd() * 4))); history.push({ status: 'Selesai', at: completedAt, by: buyer.name }); }
        }
        list.push({
            id: 'ORD-' + ymd(created).replace(/-/g, '') + '-' + (1000 + i), userId: buyer.id, userName: buyer.name, items,
            subtotal, discount: 0, voucherCode: '', shipping: { method: ship, label: SHIPPING[ship].label, cost: SHIPPING[ship].cost },
            payment: pick(PAYMENT), address: 'Jl. Contoh No. ' + (1 + Math.floor(rnd() * 90)) + ', Lumajang', phone: '08123456' + String(1000 + i),
            total: subtotal + SHIPPING[ship].cost, status, createdAt: created.toISOString(), updatedAt: history[history.length - 1].at,
            completedAt, resi: ['Dikirim', 'Selesai'].includes(status) ? 'BZM' + (100000 + i * 37) : '', history, demo: true
        });
    }
    return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function seedAll() {
    const users = seedUsers(), products = seedProducts();
    write('users', users); write('categories', seedCategories()); write('products', products);
    write('vouchers', seedVouchers()); write('orders', seedOrders(users, products));
    write('activityLog', []); write('seq', {}); write('dataVersion', DATA_VERSION);
}

function initData() {
    if (!Array.isArray(read('users', null))) { seedAll(); return; }
    // Migrasi dari versi lama (v1): password polos -> hash, tambah koleksi baru
    if (read('dataVersion', 0) < DATA_VERSION) {
        const users = read('users').map(u => {
            const n = { ...u, createdAt: u.createdAt || new Date().toISOString() };
            if (n.password !== undefined) { n.passHash = hashPw(n.email, n.password); delete n.password; }
            if (n.email === 'admin@bizmart.com' && n.status === 'Pending') n.status = 'Approved';
            if (n.email === 'umkm@bizmart.com' && n.status === 'Pending') n.status = 'Approved';
            return n;
        });
        const have = new Set(users.map(u => u.email));
        seedUsers().forEach(u => { if (!have.has(u.email) && u.id >= 4) users.push(u); });
        write('users', users);
        let products = read('products');
        const ids = new Set(products.map(p => p.id));
        seedProducts().forEach(p => { if (!ids.has(p.id)) products.push(p); });
        products = products.map(p => ({ icon: '📦', desc: '', createdAt: new Date().toISOString(), ...p }));
        write('products', products);
        if (!Array.isArray(read('categories', null))) {
            const cats = seedCategories();
            products.forEach(p => { if (p.category && !cats.some(c => c.name.toLowerCase() === p.category.toLowerCase())) cats.push({ id: cats.length + 1, name: p.category }); });
            write('categories', cats);
        }
        if (!Array.isArray(read('vouchers', null))) write('vouchers', seedVouchers());
        if (!Array.isArray(read('activityLog', null))) write('activityLog', []);
        if (!Array.isArray(read('orders', null))) write('orders', seedOrders(users, products));
        write('dataVersion', DATA_VERSION);
    }
}
initData();

// =====================================================================
//  SESI & AKSES HALAMAN
// =====================================================================
const session = () => { const s = read('currentUser', null); return s && s.id ? s : null; };
function currentUser() { const s = session(); return s ? (read('users').find(u => u.id === s.id) || null) : null; }
const actor = currentUser;

function startSession(u) {
    write('currentUser', { id: u.id, name: u.name, email: u.email, role: u.role, loginAt: Date.now(), lastActive: Date.now() });
}
function flash(msg, okFlag = true) { sessionStorage.setItem('flash', JSON.stringify({ msg, ok: okFlag })); }

function requireAuth(roles) {
    const check = () => {
        const s = session();
        const u = s ? read('users').find(x => x.id === s.id) : null;
        const expired = !!s && (Date.now() - (s.lastActive || 0)) > SESSION_MINUTES * 60000;
        if (!s || !u || u.status !== 'Approved' || expired) {
            localStorage.removeItem('currentUser');
            flash(expired ? 'Sesi Anda berakhir karena tidak ada aktivitas. Silakan login kembali.' : 'Silakan login terlebih dahulu.', false);
            location.replace('index.html');
            return null;
        }
        if (!roles.includes(u.role)) { location.replace(HOME[u.role]); return null; }
        s.lastActive = Date.now(); s.name = u.name; s.role = u.role;
        write('currentUser', s);
        return u;
    };
    const u = check();
    if (!u) return null;
    const paint = (user) => {
        document.querySelectorAll('.js-user').forEach(el => el.innerText = user.name);
        document.querySelectorAll('.js-role').forEach(el => el.innerText = ROLE_LABEL[user.role]);
    };
    paint(u);
    let last = Date.now();
    document.addEventListener('click', () => {
        if (Date.now() - last > 10000) { last = Date.now(); const s = session(); if (s) { s.lastActive = Date.now(); write('currentUser', s); } }
    });
    setInterval(() => { const x = check(); if (x) paint(x); }, 30000);
    window.addEventListener('pageshow', (e) => { if (e.persisted) check(); });   // tombol Back setelah logout
    return u;
}

function logout(confirmFirst = true) {
    if (confirmFirst && !confirm('Yakin ingin keluar dari akun?')) return;
    const u = currentUser();
    if (u) logActivity('Logout', 'Keluar dari sistem', u);
    localStorage.removeItem('currentUser');
    flash('Anda berhasil logout.');
    location.href = 'index.html';
}

// --- LOG AKTIVITAS ---
function logActivity(action, detail = '', by = null) {
    const u = by || currentUser();
    const log = read('activityLog');
    log.push({ at: new Date().toISOString(), userId: u ? u.id : null, name: u ? u.name : 'Sistem', role: u ? u.role : '-', action, detail });
    write('activityLog', log.slice(-400));
}

// =====================================================================
//  ATURAN VALIDASI INPUT (EP & BVA)  -- JANGAN UBAH batasnya (dipakai di test case)
// =====================================================================
function validateName(name) {
    if (!name || name.trim().length < 3 || name.trim().length > 50) return "Nama harus berisi 3 - 50 karakter.";
    if (!/^[a-zA-Z\s]+$/.test(name)) return "Nama hanya boleh berisi huruf dan spasi.";
    return null;
}
function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '') ? null : "Format email tidak valid.";
}
function validatePassword(password) {
    if (!password || password.length < 8 || password.length > 20) return "Password harus berisi 8 - 20 karakter.";
    if (!/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{8,20}$/.test(password)) return "Password wajib kombinasi huruf dan angka.";
    return null;
}
function validateStock(stock) {
    const num = Number(stock);
    if (String(stock).trim() === '' || !Number.isInteger(num)) return "Stok harus berupa angka bulat.";
    if (num < 1 || num > 9999) return "Stok harus bernilai antara 1 sampai 9.999.";
    return null;
}
function validatePrice(price) {
    const num = Number(price);
    if (String(price).trim() === '' || isNaN(num)) return "Harga harus berupa angka.";
    if (num < 1000 || num > 100000000) return "Harga harus di antara Rp1.000 - Rp100.000.000.";
    return null;
}
// aturan tambahan (fitur baru)
function validateCategoryName(name) {
    const n = (name || '').trim();
    if (n.length < 3 || n.length > 30) return "Nama kategori harus berisi 3 - 30 karakter.";
    if (!/^[A-Za-z0-9&\/\- ]+$/.test(n)) return "Nama kategori hanya boleh huruf, angka, spasi, &, / dan -.";
    return null;
}
function validateAddress(a) {
    const n = (a || '').trim();
    return (n.length < 10 || n.length > 200) ? "Alamat harus berisi 10 - 200 karakter." : null;
}
function validatePhone(p) {
    return /^08\d{8,12}$/.test((p || '').trim()) ? null : "Nomor HP harus diawali 08 dan berisi 10 - 14 digit angka.";
}

// =====================================================================
//  AUTENTIKASI
// =====================================================================
function handleRegister(name, email, password, role) {
    email = (email || '').trim().toLowerCase();
    const err = validateName(name) || validateEmail(email) || validatePassword(password);
    if (err) return fail(err);
    if (!['admin', 'umkm'].includes(role)) return fail("Peran tidak valid.");

    const users = read('users');
    if (users.find(u => u.email === email)) return fail("Email sudah terdaftar!");

    const u = { id: nextId('users', users), name: name.trim(), email, passHash: hashPw(email, password), role, status: 'Pending', createdAt: new Date().toISOString() };
    users.push(u);
    write('users', users);
    logActivity('Registrasi', `Akun ${ROLE_LABEL[role]} baru: ${email}`, u);
    return ok("Pendaftaran berhasil! Status akun Anda [Menunggu Disetujui].");
}

function handleLogin(email, password) {
    email = (email || '').trim().toLowerCase();
    if (!email || !password) return fail("Email dan password wajib diisi.");
    const emailErr = validateEmail(email);
    if (emailErr) return fail(emailErr);
    const user = read('users').find(u => u.email === email && u.passHash === hashPw(email, password));
    if (!user) return fail("Email atau Password salah!");

    const approver = user.role === 'admin' ? 'SuperAdmin' : 'Admin';
    if (user.status === 'Pending') return fail(`Akun ${ROLE_LABEL[user.role]} Anda masih dalam status [Menunggu Disetujui] oleh ${approver}.`);
    if (user.status === 'Rejected') return fail(`Pendaftaran akun Anda ditolak oleh ${approver}. Hubungi ${approver} untuk informasi lebih lanjut.`);
    if (user.status === 'Suspended') return fail(`Akun Anda sedang ditangguhkan oleh ${approver}. Hubungi ${approver} untuk mengaktifkan kembali.`);
    startSession(user);
    logActivity('Login', 'Masuk ke sistem', user);
    return ok('Login berhasil.', { role: user.role });
}

// Lupa password (simulasi tanpa server: kode reset ditampilkan di layar sebagai "email simulasi")
function requestPasswordReset(email) {
    email = (email || '').trim().toLowerCase();
    const err = validateEmail(email);
    if (err) return fail(err);
    const user = read('users').find(u => u.email === email);
    if (!user) return fail("Email tidak terdaftar.");
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const resets = read('resets').filter(r => r.email !== email);
    resets.push({ email, code, expiresAt: Date.now() + 10 * 60000, tries: 0 });
    write('resets', resets);
    logActivity('Minta reset password', email, user);
    return ok('Kode reset dibuat.', { code });
}
function confirmPasswordReset(email, code, newPass, confirmPass) {
    email = (email || '').trim().toLowerCase();
    const resets = read('resets');
    const r = resets.find(x => x.email === email);
    if (!r) return fail("Permintaan reset tidak ditemukan. Minta kode baru.");
    if (Date.now() > r.expiresAt) { write('resets', resets.filter(x => x !== r)); return fail("Kode reset sudah kedaluwarsa (10 menit). Minta kode baru."); }
    if (String(code || '').trim() !== r.code) {
        r.tries++;
        if (r.tries >= 5) { write('resets', resets.filter(x => x !== r)); return fail("Terlalu banyak kode salah. Minta kode baru."); }
        write('resets', resets);
        return fail(`Kode reset salah. Sisa percobaan: ${5 - r.tries}.`);
    }
    const err = validatePassword(newPass);
    if (err) return fail(err);
    if (newPass !== confirmPass) return fail("Konfirmasi password tidak sama.");
    const users = read('users');
    const u = users.find(x => x.email === email);
    if (!u) return fail("Akun tidak ditemukan.");
    u.passHash = hashPw(email, newPass);
    write('users', users);
    write('resets', resets.filter(x => x !== r));
    logActivity('Reset password', 'Password diganti lewat fitur lupa password', u);
    return ok("Password berhasil diganti. Silakan login dengan password baru.");
}

// --- AKUN SENDIRI (profil) ---
function updateOwnProfile(name) {
    const err = validateName(name);
    if (err) return fail(err);
    const users = read('users'), me = actor();
    const u = me && users.find(x => x.id === me.id);
    if (!u) return fail("Sesi tidak valid.");
    u.name = name.trim();
    write('users', users);
    const s = session(); if (s) { s.name = u.name; write('currentUser', s); }
    document.querySelectorAll('.js-user').forEach(el => el.innerText = u.name);
    logActivity('Ubah profil', 'Nama diperbarui', u);
    return ok("Profil berhasil diperbarui.");
}
function changeOwnPassword(oldPass, newPass, confirmPass) {
    const users = read('users'), me = actor();
    const u = me && users.find(x => x.id === me.id);
    if (!u) return fail("Sesi tidak valid.");
    if (!oldPass) return fail("Password lama wajib diisi.");
    if (u.passHash !== hashPw(u.email, oldPass)) return fail("Password lama salah.");
    const err = validatePassword(newPass);
    if (err) return fail(err);
    if (newPass === oldPass) return fail("Password baru tidak boleh sama dengan password lama.");
    if (newPass !== confirmPass) return fail("Konfirmasi password tidak sama.");
    u.passHash = hashPw(u.email, newPass);
    write('users', users);
    logActivity('Ganti password', 'Password diganti dari halaman profil', u);
    return ok("Password berhasil diganti.");
}

// --- MANAJEMEN PENGGUNA (hak akses sesuai peran) ---
// SuperAdmin -> mengelola Admin & UMKM. Admin -> hanya mengelola UMKM.
function canManage(a, t) {
    if (!a || !t || a.id === t.id) return false;
    if (a.role === 'superadmin') return t.role !== 'superadmin';
    if (a.role === 'admin') return t.role === 'umkm';
    return false;
}
function setUserStatus(id, status) {
    const a = actor(), users = read('users'), t = users.find(u => u.id === id);
    if (!canManage(a, t)) return fail("Anda tidak punya akses untuk mengelola akun ini.");
    if (!['Approved', 'Pending', 'Rejected', 'Suspended'].includes(status)) return fail("Status tidak valid.");
    t.status = status;
    write('users', users);
    const label = { Approved: 'Setujui/aktifkan', Rejected: 'Tolak', Suspended: 'Tangguhkan', Pending: 'Kembalikan ke menunggu' }[status];
    logActivity(label + ' akun', `${t.name} (${t.email})`, a);
    return ok(`Akun ${t.name}: status menjadi ${{ Approved: 'Disetujui', Rejected: 'Ditolak', Suspended: 'Ditangguhkan', Pending: 'Menunggu' }[status]}.`);
}
function approveUser(userId) { return setUserStatus(userId, 'Approved'); }
function createUser({ name, email, password, role }) {
    const a = actor();
    const allowed = a && a.role === 'superadmin' ? ['admin', 'umkm'] : a && a.role === 'admin' ? ['umkm'] : [];
    if (!allowed.includes(role)) return fail("Anda tidak punya akses membuat akun dengan peran ini.");
    email = (email || '').trim().toLowerCase();
    const err = validateName(name) || validateEmail(email) || validatePassword(password);
    if (err) return fail(err);
    const users = read('users');
    if (users.find(u => u.email === email)) return fail("Email sudah terdaftar!");
    users.push({ id: nextId('users', users), name: name.trim(), email, passHash: hashPw(email, password), role, status: 'Pending', createdAt: new Date().toISOString() });
    write('users', users);
    logActivity('Tambah akun', `${ROLE_LABEL[role]} ${email} (status Menunggu)`, a);
    return ok(`Akun ${name.trim()} dibuat dengan status Menunggu. Setujui dulu di daftar agar bisa login.`);
}
function updateUserName(id, name) {
    const a = actor(), users = read('users'), t = users.find(u => u.id === id);
    if (!canManage(a, t)) return fail("Anda tidak punya akses untuk mengelola akun ini.");
    const err = validateName(name);
    if (err) return fail(err);
    t.name = name.trim();
    write('users', users);
    logActivity('Ubah nama akun', t.email, a);
    return ok("Nama pengguna diperbarui.");
}
function resetUserPassword(id) {
    const a = actor(), users = read('users'), t = users.find(u => u.id === id);
    if (!canManage(a, t)) return fail("Anda tidak punya akses untuk mengelola akun ini.");
    const temp = 'Bm' + Math.floor(100000 + Math.random() * 900000);
    t.passHash = hashPw(t.email, temp);
    write('users', users);
    logActivity('Reset password pengguna', t.email, a);
    return ok('Password direset.', { temp, name: t.name });
}
function deleteUser(id) {
    const a = actor(), users = read('users'), t = users.find(u => u.id === id);
    if (!canManage(a, t)) return fail("Anda tidak punya akses untuk mengelola akun ini.");
    write('users', users.filter(u => u.id !== id));
    localStorage.removeItem('cart_' + id);
    logActivity('Hapus akun', `${t.name} (${t.email})`, a);
    return ok(`Akun ${t.name} dihapus.`);
}

// =====================================================================
//  KATEGORI
// =====================================================================
const getCategories = () => read('categories');
function addCategory(name) {
    const err = validateCategoryName(name);
    if (err) return fail(err);
    const cats = getCategories();
    if (cats.some(c => c.name.toLowerCase() === name.trim().toLowerCase())) return fail("Kategori dengan nama tersebut sudah ada.");
    cats.push({ id: nextId('categories', cats), name: name.trim() });
    write('categories', cats);
    logActivity('Tambah kategori', name.trim());
    return ok(`Kategori "${name.trim()}" ditambahkan.`);
}
function renameCategory(id, name) {
    const err = validateCategoryName(name);
    if (err) return fail(err);
    const cats = getCategories(), c = cats.find(x => x.id === id);
    if (!c) return fail("Kategori tidak ditemukan.");
    if (cats.some(x => x.id !== id && x.name.toLowerCase() === name.trim().toLowerCase())) return fail("Kategori dengan nama tersebut sudah ada.");
    const old = c.name;
    c.name = name.trim();
    write('categories', cats);
    write('products', read('products').map(p => p.category === old ? { ...p, category: c.name } : p));
    logActivity('Ubah kategori', `${old} -> ${c.name}`);
    return ok(`Kategori diubah menjadi "${c.name}".`);
}
function deleteCategory(id) {
    const cats = getCategories(), c = cats.find(x => x.id === id);
    if (!c) return fail("Kategori tidak ditemukan.");
    const used = read('products').filter(p => p.category === c.name).length;
    if (used) return fail(`Kategori "${c.name}" masih dipakai ${used} produk. Pindahkan/hapus produknya dulu.`);
    write('categories', cats.filter(x => x.id !== id));
    logActivity('Hapus kategori', c.name);
    return ok(`Kategori "${c.name}" dihapus.`);
}

// =====================================================================
//  PRODUK
// =====================================================================
function validateProduct(d) {
    const name = (d.name || '').trim();
    if (!name || !d.category) return 'Nama produk dan kategori wajib diisi.';
    if (name.length > 100) return 'Nama produk maksimal 100 karakter.';
    if (!getCategories().some(c => c.name === d.category)) return 'Kategori tidak valid. Pilih dari daftar kategori.';
    if ((d.desc || '').length > 200) return 'Deskripsi maksimal 200 karakter.';
    return validatePrice(d.price) || validateStock(d.stock);
}
function saveProduct(d, editId = null) {
    const err = validateProduct(d);
    if (err) return fail(err);
    const data = { name: d.name.trim(), category: d.category, price: Number(d.price), stock: Number(d.stock), icon: (d.icon || '').trim() || '📦', desc: (d.desc || '').trim() };
    const products = read('products');
    if (editId) {
        if (!products.some(p => p.id === editId)) return fail("Produk tidak ditemukan.");
        write('products', products.map(p => p.id === editId ? { ...p, ...data } : p));
        logActivity('Edit produk', data.name);
        return ok('Produk berhasil diperbarui!');
    }
    products.push({ id: nextId('products', products, 108), ...data, isArchived: false, createdAt: new Date().toISOString() });
    write('products', products);
    logActivity('Tambah produk', data.name);
    return ok('Produk berhasil ditambahkan!');
}
function toggleArchiveProduct(productId) {
    const products = read('products'), p = products.find(x => x.id === productId);
    if (!p) return fail("Produk tidak ditemukan.");
    p.isArchived = !p.isArchived;
    write('products', products);
    logActivity(p.isArchived ? 'Arsipkan produk' : 'Buka arsip produk', p.name);
    return ok(p.isArchived ? `"${p.name}" diarsipkan (tidak tampil di katalog).` : `"${p.name}" ditampilkan kembali di katalog.`);
}
function updateProduct(id, data) {
    write('products', read('products').map(p => p.id === id ? { ...p, ...data } : p));
}
function deleteProduct(id) {
    const p = read('products').find(x => x.id === id);
    if (!p) return fail("Produk tidak ditemukan.");
    write('products', read('products').filter(x => x.id !== id));
    logActivity('Hapus produk', p.name);
    return ok(`Produk "${p.name}" dihapus.`);
}
function changeStock(id, delta) {
    const p = read('products').find(p => p.id === id);
    if (!p) return fail("Produk tidak ditemukan.");
    const next = p.stock + delta;
    if (next < 1) return fail(`Stok "${p.name}" sudah di batas minimum (1). Gunakan Arsipkan atau Hapus jika produk tidak dijual lagi.`);
    if (next > 9999) return fail(`Stok "${p.name}" sudah di batas maksimum (9.999).`);
    updateProduct(id, { stock: next });
    logActivity('Ubah stok', `${p.name}: ${p.stock} -> ${next}`);
    return ok(`Stok "${p.name}" menjadi ${next}.`);
}
const productSold = (productId) => read('orders').filter(o => o.status === 'Selesai')
    .reduce((s, o) => s + o.items.filter(i => i.productId === productId).reduce((x, i) => x + i.qty, 0), 0);

// =====================================================================
//  VOUCHER
// =====================================================================
function saveVoucher(d, editId = null) {
    const code = (d.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,15}$/.test(code)) return fail("Kode voucher 4 - 15 karakter (huruf/angka tanpa spasi).");
    if (!['percent', 'nominal'].includes(d.type)) return fail("Tipe voucher tidak valid.");
    const value = Number(d.value), minSpend = Number(d.minSpend || 0), quota = Number(d.quota);
    if (d.type === 'percent' && (!Number.isInteger(value) || value < 1 || value > 90)) return fail("Diskon persen harus bilangan bulat 1 - 90.");
    if (d.type === 'nominal' && (isNaN(value) || value < 1000 || value > 1000000)) return fail("Diskon nominal harus Rp1.000 - Rp1.000.000.");
    if (isNaN(minSpend) || minSpend < 0 || minSpend > 100000000) return fail("Minimal belanja harus Rp0 - Rp100.000.000.");
    if (!Number.isInteger(quota) || quota < 1 || quota > 9999) return fail("Kuota harus bilangan bulat 1 - 9.999.");
    if (!d.expiry) return fail("Tanggal kedaluwarsa wajib diisi.");
    if (!editId && d.expiry < ymd(new Date())) return fail("Tanggal kedaluwarsa tidak boleh di masa lalu.");
    const list = read('vouchers');
    if (list.some(v => v.code === code && v.id !== editId)) return fail("Kode voucher sudah dipakai.");
    if (editId) {
        const v = list.find(x => x.id === editId);
        if (!v) return fail("Voucher tidak ditemukan.");
        if (quota < v.used) return fail(`Kuota tidak boleh di bawah jumlah pemakaian (${v.used}).`);
        Object.assign(v, { code, type: d.type, value, minSpend, quota, expiry: d.expiry });
    } else {
        list.push({ id: nextId('vouchers', list), code, type: d.type, value, minSpend, quota, used: 0, expiry: d.expiry, active: true });
    }
    write('vouchers', list);
    logActivity(editId ? 'Edit voucher' : 'Tambah voucher', code);
    return ok(editId ? 'Voucher diperbarui.' : 'Voucher dibuat.');
}
function toggleVoucher(id) {
    const list = read('vouchers'), v = list.find(x => x.id === id);
    if (!v) return fail("Voucher tidak ditemukan.");
    v.active = !v.active; write('vouchers', list);
    logActivity(v.active ? 'Aktifkan voucher' : 'Nonaktifkan voucher', v.code);
    return ok(`Voucher ${v.code} ${v.active ? 'diaktifkan' : 'dinonaktifkan'}.`);
}
function deleteVoucher(id) {
    const list = read('vouchers'), v = list.find(x => x.id === id);
    if (!v) return fail("Voucher tidak ditemukan.");
    write('vouchers', list.filter(x => x.id !== id));
    logActivity('Hapus voucher', v.code);
    return ok(`Voucher ${v.code} dihapus.`);
}
function checkVoucher(code, subtotal) {
    code = (code || '').trim().toUpperCase();
    const v = read('vouchers').find(x => x.code === code);
    if (!v) return fail("Kode voucher tidak ditemukan.");
    if (!v.active) return fail("Voucher sedang tidak aktif.");
    if (v.expiry < ymd(new Date())) return fail("Voucher sudah kedaluwarsa.");
    if (v.used >= v.quota) return fail("Kuota voucher sudah habis.");
    if (subtotal < v.minSpend) return fail(`Minimal belanja untuk voucher ini ${rupiah(v.minSpend)}.`);
    const discount = Math.min(subtotal, v.type === 'percent' ? Math.floor(subtotal * v.value / 100) : v.value);
    return ok(`Voucher ${v.code} dipakai, hemat ${rupiah(discount)}.`, { voucher: v, discount });
}

// =====================================================================
//  KERANJANG & PESANAN
// =====================================================================
const getCart = (uid) => read('cart_' + uid);
const setCart = (uid, c) => write('cart_' + uid, c);

function addToCart(uid, productId) {
    const p = read('products').find(x => x.id === productId);
    if (!p || p.isArchived) return fail("Produk tidak tersedia.");
    const cart = getCart(uid), line = cart.find(c => c.productId === productId);
    const qty = (line ? line.qty : 0) + 1;
    if (qty > p.stock) return fail(`Stok "${p.name}" hanya ${p.stock}.`);
    if (line) line.qty = qty; else cart.push({ productId, qty });
    setCart(uid, cart);
    return ok(`"${p.name}" masuk keranjang.`);
}
function cartSetQty(uid, productId, qty) {
    const p = read('products').find(x => x.id === productId);
    let cart = getCart(uid);
    if (qty < 1) { setCart(uid, cart.filter(c => c.productId !== productId)); return ok('Dihapus dari keranjang.'); }
    if (!p) return fail("Produk tidak ditemukan.");
    if (qty > p.stock) return fail(`Stok "${p.name}" hanya ${p.stock}.`);
    cart.forEach(c => { if (c.productId === productId) c.qty = qty; });
    setCart(uid, cart);
    return ok('Keranjang diperbarui.');
}

function placeOrder(uid, f) {
    const buyer = read('users').find(u => u.id === uid);
    if (!buyer) return fail("Sesi tidak valid.");
    const cart = getCart(uid);
    if (!cart.length) return fail("Keranjang masih kosong.");
    const err = validateAddress(f.address) || validatePhone(f.phone);
    if (err) return fail(err);
    if (!SHIPPING[f.shipping]) return fail("Pilih metode pengiriman.");
    if (!PAYMENT.includes(f.payment)) return fail("Pilih metode pembayaran.");

    const products = read('products'), items = [];
    for (const c of cart) {
        const p = products.find(x => x.id === c.productId);
        if (!p || p.isArchived) return fail("Ada produk di keranjang yang sudah tidak tersedia. Hapus dulu dari keranjang.");
        if (c.qty > p.stock) return fail(`Stok "${p.name}" tersisa ${p.stock}. Kurangi jumlahnya.`);
        items.push({ productId: p.id, name: p.name, price: p.price, qty: c.qty, icon: p.icon });
    }
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    let discount = 0, voucherCode = '';
    const vouchers = read('vouchers');
    if ((f.voucher || '').trim()) {
        const r = checkVoucher(f.voucher, subtotal);
        if (!r.success) return r;
        discount = r.discount; voucherCode = r.voucher.code;
        vouchers.find(v => v.id === r.voucher.id).used++;
        write('vouchers', vouchers);
    }
    items.forEach(i => { products.find(p => p.id === i.productId).stock -= i.qty; });
    write('products', products);

    const orders = read('orders'), now = new Date();
    let id;
    do { id = 'ORD-' + ymd(now).replace(/-/g, '') + '-' + Math.floor(1000 + Math.random() * 9000); } while (orders.some(o => o.id === id));
    const ship = SHIPPING[f.shipping];
    const order = {
        id, userId: uid, userName: buyer.name, items, subtotal, discount, voucherCode,
        shipping: { method: f.shipping, label: ship.label, cost: ship.cost }, payment: f.payment,
        address: f.address.trim(), phone: f.phone.trim(), total: subtotal - discount + ship.cost,
        status: 'Baru', createdAt: now.toISOString(), updatedAt: now.toISOString(), completedAt: null, resi: '',
        history: [{ status: 'Baru', at: now.toISOString(), by: buyer.name }]
    };
    orders.push(order);
    write('orders', orders);
    setCart(uid, []);
    logActivity('Buat pesanan', `${id} (${rupiah(order.total)})`, buyer);
    return ok(`Pesanan ${id} berhasil dibuat.`, { order });
}

function setOrderStatus(orderId, to, note = '') {
    const a = actor(), orders = read('orders'), o = orders.find(x => x.id === orderId);
    if (!a) return fail("Sesi tidak valid.");
    if (!o) return fail("Pesanan tidak ditemukan.");
    if (a.role === 'umkm') {
        const allowed = o.userId === a.id && ((o.status === 'Baru' && to === 'Dibatalkan') || (o.status === 'Dikirim' && to === 'Selesai'));
        if (!allowed) return fail("Anda tidak bisa mengubah status pesanan ini.");
    } else if (a.role !== 'admin') return fail("Anda tidak punya akses mengubah pesanan.");
    if (!(ORDER_FLOW[o.status] || []).includes(to)) return fail(`Status tidak bisa diubah dari "${ORDER_STATUS[o.status]}" ke "${ORDER_STATUS[to]}".`);

    const now = new Date().toISOString();
    if (to === 'Dibatalkan') {
        const products = read('products');
        o.items.forEach(i => { const p = products.find(x => x.id === i.productId); if (p) p.stock = Math.min(9999, p.stock + i.qty); });
        write('products', products);
        if (o.voucherCode) {
            const vs = read('vouchers'), v = vs.find(x => x.code === o.voucherCode);
            if (v && v.used > 0) { v.used--; write('vouchers', vs); }
        }
    }
    if (to === 'Dikirim') o.resi = 'BZM' + Math.floor(100000 + Math.random() * 900000);
    if (to === 'Selesai') o.completedAt = now;
    o.status = to; o.updatedAt = now;
    o.history.push({ status: to, at: now, by: a.name, ...(note ? { note } : {}) });
    write('orders', orders);
    logActivity('Status pesanan ' + ORDER_STATUS[to], o.id, a);
    return ok(`Pesanan ${o.id} → ${ORDER_STATUS[to]}.`);
}

// =====================================================================
//  LAPORAN PENDAPATAN
//  Pendapatan = (subtotal produk - diskon) dari pesanan berstatus "Selesai",
//  dicatat pada tanggal selesai. Ongkir tidak dihitung.
// =====================================================================
const netOf = (o) => o.subtotal - o.discount;

function revenueReport(f) {
    let start, end, unit, title;
    if (f.mode === 'tanggal') {
        if (!f.from || !f.to) return { error: 'Tanggal awal dan tanggal akhir wajib diisi.' };
        if (f.from > f.to) return { error: 'Tanggal awal tidak boleh lebih besar dari tanggal akhir.' };
        start = new Date(f.from + 'T00:00:00'); end = new Date(f.to + 'T00:00:00'); end.setDate(end.getDate() + 1);
        const days = Math.round((end - start) / 864e5);
        unit = days === 1 ? 'jam' : days <= 62 ? 'hari' : 'bulan';
        title = f.from === f.to ? `Tanggal ${fmtDate(start)}` : `${fmtDate(start)} - ${fmtDate(f.to + 'T00:00:00')}`;
    } else if (f.mode === 'bulan') {
        if (!/^\d{4}-\d{2}$/.test(f.month || '')) return { error: 'Pilih bulan terlebih dahulu.' };
        const [y, m] = f.month.split('-').map(Number);
        start = new Date(y, m - 1, 1); end = new Date(y, m, 1); unit = 'hari'; title = `${MONTHS[m - 1]} ${y}`;
    } else {
        const y = Number(f.year);
        if (!y) return { error: 'Pilih tahun terlebih dahulu.' };
        start = new Date(y, 0, 1); end = new Date(y + 1, 0, 1); unit = 'bulan'; title = `Tahun ${y}`;
    }
    const keyOf = (d) => unit === 'jam' ? pad(d.getHours()) : unit === 'hari' ? ymd(d) : `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    const buckets = [];
    if (unit === 'jam') for (let h = 0; h < 24; h++) buckets.push({ key: pad(h), label: pad(h) + ':00', revenue: 0, orders: 0 });
    else if (unit === 'hari') for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) buckets.push({ key: ymd(d), label: f.mode === 'bulan' ? String(d.getDate()) : pad(d.getDate()) + '/' + pad(d.getMonth() + 1), revenue: 0, orders: 0 });
    else for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d < end; d.setMonth(d.getMonth() + 1)) buckets.push({ key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, label: MONTHS_SHORT[d.getMonth()] + (f.mode === 'tahun' ? '' : " '" + String(d.getFullYear()).slice(2)), revenue: 0, orders: 0 });

    const idx = Object.fromEntries(buckets.map((b, i) => [b.key, i]));
    const orders = read('orders').filter(o => o.status === 'Selesai').map(o => ({ o, d: new Date(o.completedAt || o.createdAt) }))
        .filter(x => x.d >= start && x.d < end).sort((a, b) => a.d - b.d);
    const top = {};
    let total = 0, itemsSold = 0;
    orders.forEach(({ o, d }) => {
        const b = buckets[idx[keyOf(d)]];
        if (b) { b.revenue += netOf(o); b.orders++; }
        total += netOf(o);
        o.items.forEach(i => {
            itemsSold += i.qty;
            const k = i.productId + '|' + i.name;
            top[k] = top[k] || { name: i.name, icon: i.icon, qty: 0, sales: 0 };
            top[k].qty += i.qty; top[k].sales += i.price * i.qty;
        });
    });
    return {
        title, unit, buckets, orders: orders.map(x => x.o), total, count: orders.length, itemsSold,
        avg: orders.length ? Math.round(total / orders.length) : 0,
        top: Object.values(top).sort((a, b) => b.qty - a.qty).slice(0, 5)
    };
}

// --- GRAFIK BATANG (SVG murni, tanpa library) ---
function compactRp(n) {
    if (n >= 1e9) return (n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M';
    if (n >= 1e6) return (n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
    if (n >= 1e3) return (n / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' rb';
    return String(n);
}
function barChart(el, buckets) {
    const max = Math.max(0, ...buckets.map(b => b.revenue));
    if (!max) { el.innerHTML = '<p class="empty">Belum ada pendapatan pada periode ini.</p>'; return; }
    const W = 760, H = 300, m = { l: 62, r: 12, t: 14, b: 34 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const raw = max / 4, p10 = Math.pow(10, Math.floor(Math.log10(raw))), nn = raw / p10;
    const step = (nn <= 1 ? 1 : nn <= 2 ? 2 : nn <= 5 ? 5 : 10) * p10;
    const top = Math.ceil(max / step) * step;
    const slot = pw / buckets.length, bw = Math.max(2, slot * 0.68);
    const every = Math.max(1, Math.ceil(buckets.length / Math.floor(pw / 34)));
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik pendapatan">`;
    for (let v = 0; v <= top + 1; v += step) {
        const y = m.t + ph - (v / top) * ph;
        s += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}"/><text x="${m.l - 8}" y="${y + 4}" text-anchor="end">${compactRp(v)}</text>`;
    }
    buckets.forEach((b, i) => {
        const h = (b.revenue / top) * ph, x = m.l + i * slot + (slot - bw) / 2, y = m.t + ph - h;
        if (b.revenue > 0) s += `<rect class="bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2"><title>${esc(b.label)}: ${rupiah(b.revenue)} (${b.orders} pesanan)</title></rect>`;
        if (i % every === 0) s += `<text x="${(m.l + i * slot + slot / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle">${esc(b.label)}</text>`;
    });
    el.innerHTML = s + '</svg>';
}

function downloadCSV(filename, rows) {
    const csv = '\ufeff' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = filename; document.body.appendChild(a); a.click(); a.remove();
}

// =====================================================================
//  NAVIGASI TAB (berbasis #hash agar tetap di tab yang sama saat refresh)
// =====================================================================
function initTabs(renderers, def) {
    const show = () => {
        let t = decodeURIComponent(location.hash.slice(1));
        if (!renderers[t]) t = def;
        document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== t; });
        document.querySelectorAll('[data-tab]').forEach(a => a.classList.toggle('active', a.dataset.tab === t));
        document.body.classList.remove('nav-open');
        try { renderers[t](); } catch (e) { console.error(e); toast('Terjadi kesalahan saat memuat tab: ' + e.message, false); }
    };
    window.addEventListener('hashchange', show);
    show();
    return show;
}
const go = (tab) => { if (location.hash === '#' + tab) window.dispatchEvent(new Event('hashchange')); else location.hash = tab; };

// =====================================================================
//  PROFIL (dipakai bersama oleh semua peran)
// =====================================================================
function mountProfile(id) {
    const u = currentUser();
    $(id).innerHTML = `
    <div class="card">
        <h3>Data Akun</h3>
        <form id="pfForm" novalidate>
            <label for="pfName">Nama Lengkap</label><input type="text" id="pfName" value="${esc(u.name)}">
            <label>Email</label><input type="text" value="${esc(u.email)}" disabled>
            <label>Peran</label><input type="text" value="${esc(ROLE_LABEL[u.role])}" disabled>
            <label>Terdaftar sejak</label><input type="text" value="${esc(fmtDate(u.createdAt))}" disabled>
            <button type="submit">Simpan Profil</button>
        </form>
    </div>
    <div class="card">
        <h3>Ganti Password</h3>
        <form id="pwForm" novalidate>
            <label for="pwOld">Password Lama</label><input type="password" id="pwOld" autocomplete="current-password">
            <label for="pwNew">Password Baru</label><input type="password" id="pwNew" placeholder="8-20 karakter, huruf + angka" autocomplete="new-password">
            <label for="pwNew2">Konfirmasi Password Baru</label><input type="password" id="pwNew2" autocomplete="new-password">
            <label class="chk"><input type="checkbox" id="pwShow"> Tampilkan password</label>
            <button type="submit">Ganti Password</button>
        </form>
    </div>`;
    $('pfForm').onsubmit = (e) => { e.preventDefault(); notify(updateOwnProfile($('pfName').value)); };
    $('pwShow').onchange = (e) => ['pwOld', 'pwNew', 'pwNew2'].forEach(i => $(i).type = e.target.checked ? 'text' : 'password');
    $('pwForm').onsubmit = (e) => {
        e.preventDefault();
        const r = changeOwnPassword($('pwOld').value, $('pwNew').value, $('pwNew2').value);
        notify(r);
        if (r.success) $('pwForm').reset();
    };
}

// --- BACKUP / RESET DATA (SuperAdmin) ---
function exportBackup() {
    const data = {}; BACKUP_KEYS.forEach(k => { const v = localStorage.getItem(k); if (v !== null) data[k] = JSON.parse(v); });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'bizmart-backup-' + ymd(new Date()) + '.json'; document.body.appendChild(a); a.click(); a.remove();
}
function importBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch { return fail("File bukan JSON yang valid."); }
    if (!data || !Array.isArray(data.users) || !Array.isArray(data.products)) return fail("Format backup tidak dikenali.");
    BACKUP_KEYS.forEach(k => { if (k in data) write(k, data[k]); });
    if (!data.dataVersion) write('dataVersion', DATA_VERSION);
    return ok("Backup berhasil dipulihkan.");
}
function resetDemoData() {
    Object.keys(localStorage).filter(k => k.startsWith('cart_') || BACKUP_KEYS.includes(k) || k === 'resets').forEach(k => localStorage.removeItem(k));
    seedAll();
}
