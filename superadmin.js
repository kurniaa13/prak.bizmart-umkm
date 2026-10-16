// =====================================================================
//  Logika halaman SuperAdmin (superadmin.html)
// =====================================================================

function renderSys() {
    const users = read('users'), orders = read('orders');
    const adm = users.filter(u => u.role === 'admin'), um = users.filter(u => u.role === 'umkm');
    const pend = adm.filter(u => u.status === 'Pending').length;
    $('sysStats').innerHTML = `
        <div class="stat"><small>Total Akun</small><b>${users.length}</b></div>
        <div class="stat"><small>Admin</small><b>${adm.length}</b><span>${pend} menunggu persetujuan</span></div>
        <div class="stat"><small>Pelaku UMKM</small><b>${um.length}</b><span>${um.filter(u => u.status === 'Pending').length} menunggu Admin</span></div>
        <div class="stat"><small>Pesanan / Produk</small><b>${orders.length} / ${read('products').length}</b></div>`;
    $('sysTodo').innerHTML = pend ? `<li><a href="#admin">${pend} pendaftar Admin</a> menunggu persetujuan</li>` : '<li class="muted">Tidak ada pendaftar Admin yang menunggu.</li>';
}

let admFilter = '';
function renderAdmins() {
    const all = read('users').filter(u => u.role === 'admin');
    const pills = [['', 'Semua'], ['Pending', 'Menunggu'], ['Approved', 'Disetujui'], ['Suspended', 'Ditangguhkan'], ['Rejected', 'Ditolak']];
    $('admPills').innerHTML = pills.map(([k, l]) => `<button class="pill ${admFilter === k ? 'on' : ''}" onclick="setAdmFilter('${k}')">${l} <small>${k ? all.filter(u => u.status === k).length : all.length}</small></button>`).join('');
    const list = all.filter(u => !admFilter || u.status === admFilter);
    $('adminTable').innerHTML = list.length ? list.map(a => {
        const acts = {
            Pending: `<button class="sm" onclick="onStatus(${a.id},'Approved')">Setujui (Approve)</button><button class="sm del" onclick="onStatus(${a.id},'Rejected')">Tolak</button>`,
            Approved: `<button class="sm warn" onclick="onStatus(${a.id},'Suspended')">Tangguhkan</button>`,
            Suspended: `<button class="sm" onclick="onStatus(${a.id},'Approved')">Aktifkan</button>`,
            Rejected: `<button class="sm" onclick="onStatus(${a.id},'Approved')">Setujui</button>`
        }[a.status] || '';
        return `<tr><td>${esc(a.name)}</td><td>${esc(a.email)}</td><td>${badge(a.status)}</td><td>${fmtDate(a.createdAt)}</td>
            <td><div class="acts">${acts}<button class="sm sec" onclick="onResetPw(${a.id})">Reset Password</button><button class="sm del" onclick="onDelete(${a.id})">Hapus</button></div></td></tr>`;
    }).join('') : '<tr><td colspan="5" class="empty">Tidak ada akun Admin.</td></tr>';
}
function setAdmFilter(k) { admFilter = k; renderAdmins(); }
function onStatus(id, st) {
    if (st === 'Suspended' && !confirm('Tangguhkan akun Admin ini? Ia tidak bisa login sampai diaktifkan kembali.')) return;
    notify(setUserStatus(id, st)); renderAdmins();
}
function onApprove(id) { onStatus(id, 'Approved'); }
function onCreateAdmin(e) {
    e.preventDefault();
    const r = createUser({ name: $('aName').value, email: $('aEmail').value, password: $('aPass').value, role: 'admin' });
    notify(r);
    if (r.success) { $('admForm').reset(); renderAdmins(); }
}
function onResetPw(id) {
    const u = read('users').find(x => x.id === id);
    if (!u || !confirm(`Reset password ${u.name}?`)) return;
    const r = resetUserPassword(id);
    if (!r.success) return toast(r.msg, false);
    alert(`Password sementara untuk ${r.name}:\n\n${r.temp}\n\nMinta pengguna segera menggantinya di menu Profil.`);
}
function onDelete(id) {
    const u = read('users').find(x => x.id === id);
    if (!u || !confirm(`Hapus akun Admin "${u.name}" secara permanen?`)) return;
    notify(deleteUser(id)); renderAdmins();
}

function renderAll() {
    const kw = $('allSearch').value.trim().toLowerCase();
    const list = read('users').filter(u => !kw || u.name.toLowerCase().includes(kw) || u.email.toLowerCase().includes(kw));
    $('allTable').innerHTML = list.length ? list.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(ROLE_LABEL[u.role])}</td><td>${badge(u.status)}</td><td>${fmtDate(u.createdAt)}</td></tr>`).join('')
        : '<tr><td colspan="5" class="empty">Tidak ada pengguna.</td></tr>';
}
function renderLog() {
    const kw = $('logSearch').value.trim().toLowerCase();
    const list = read('activityLog').slice().reverse().filter(l => !kw || `${l.action} ${l.name} ${l.detail}`.toLowerCase().includes(kw)).slice(0, 200);
    $('logTable').innerHTML = list.length ? list.map(l => `<tr><td>${fmtDateTime(l.at)}</td><td>${esc(l.name)}</td><td>${esc(ROLE_LABEL[l.role] || l.role)}</td><td>${esc(l.action)}</td><td style="white-space:normal">${esc(l.detail)}</td></tr>`).join('')
        : '<tr><td colspan="5" class="empty">Belum ada aktivitas.</td></tr>';
}
function onRestore() {
    const f = $('restoreFile').files[0];
    if (!f) return toast('Pilih file backup (.json) dulu.', false);
    if (!confirm('Data saat ini akan ditimpa dengan isi backup. Lanjutkan?')) return;
    const rd = new FileReader();
    rd.onload = () => { const r = importBackup(rd.result); notify(r); if (r.success) setTimeout(() => location.reload(), 800); };
    rd.readAsText(f);
}
function onReset() {
    if (!confirm('Reset SEMUA data ke kondisi awal? Tindakan ini tidak bisa dibatalkan.')) return;
    resetDemoData();
    flash('Data demo berhasil direset. Silakan login kembali.');
    localStorage.removeItem('currentUser');
    location.href = 'index.html';
}

// ---- Boot (di akhir file agar semua variabel/fungsi sudah terdefinisi) ----
const me = requireAuth(['superadmin']);
if (me) {
    mountProfile('profileMount');
    initTabs({ ringkasan: renderSys, admin: renderAdmins, semua: renderAll, aktivitas: renderLog, sistem: () => { }, profil: () => { } }, 'ringkasan');
}
