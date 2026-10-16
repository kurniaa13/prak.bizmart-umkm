// =====================================================================
//  Logika halaman Admin (dashboard.html)
// =====================================================================

const sortDesc = (a, b) => b.createdAt.localeCompare(a.createdAt);
function catOptions(sel, selected, allLabel) {
    const cur = selected ?? sel.value;
    sel.innerHTML = (allLabel ? `<option value="">${allLabel}</option>` : '<option value="">- Pilih kategori -</option>') +
        getCategories().map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
    sel.value = cur;
    if (sel.value !== cur) sel.value = '';
}

// ---------------------------------------------------------------- RINGKASAN
function renderOverview() {
    const orders = read('orders'), products = read('products'), users = read('users');
    const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const done = orders.filter(o => o.status === 'Selesai');
    const revMonth = done.filter(o => new Date(o.completedAt) >= mStart).reduce((s, o) => s + netOf(o), 0);
    const newOrders = orders.filter(o => o.status === 'Baru').length;
    const toPack = orders.filter(o => o.status === 'Dikemas').length;
    const active = products.filter(p => !p.isArchived);
    const pendingUsers = users.filter(u => u.role === 'umkm' && u.status === 'Pending').length;
    $('statCards').innerHTML = `
        <div class="stat"><small>Pendapatan ${MONTHS[now.getMonth()]}</small><b>${rupiah(revMonth)}</b><span>dari pesanan selesai</span></div>
        <div class="stat"><small>Pesanan perlu diproses</small><b>${newOrders + toPack}</b><span>${newOrders} baru · ${toPack} dikemas</span></div>
        <div class="stat"><small>Produk tampil</small><b>${active.length}</b><span>dari ${products.length} produk</span></div>
        <div class="stat"><small>UMKM menunggu persetujuan</small><b>${pendingUsers}</b><span>${users.filter(u => u.role === 'umkm').length} total akun UMKM</span></div>`;

    const from = new Date(now); from.setDate(from.getDate() - 6);
    barChart($('chart7'), revenueReport({ mode: 'tanggal', from: ymd(from), to: ymd(now) }).buckets);

    const low = products.filter(p => !p.isArchived && p.stock <= LOW_STOCK).sort((a, b) => a.stock - b.stock);
    const todo = [];
    if (newOrders) todo.push(`<a href="#pesanan">${newOrders} pesanan baru</a> menunggu konfirmasi`);
    if (toPack) todo.push(`<a href="#pesanan">${toPack} pesanan</a> siap dikirim`);
    if (pendingUsers) todo.push(`<a href="#pengguna">${pendingUsers} pendaftar UMKM</a> menunggu persetujuan`);
    if (low.length) todo.push(`<a href="#daftar-produk">${low.length} produk</a> stok menipis atau habis`);
    $('todoList').innerHTML = todo.length ? todo.map(t => `<li>${t}</li>`).join('') : '<li class="muted">Semua beres, tidak ada yang perlu ditindaklanjuti 🎉</li>';
    $('lowStock').innerHTML = low.length ? low.map(p => `<tr><td>${esc(p.icon || '📦')} ${esc(p.name)}</td><td>${p.stock === 0 ? '<span class="badge off">Habis</span>' : `<b>${p.stock}</b>`}</td></tr>`).join('')
        : '<tr><td colspan="2" class="empty">Stok semua produk aman.</td></tr>';
    const recent = [...orders].sort(sortDesc).slice(0, 5);
    $('recentOrders').innerHTML = recent.length ? recent.map(o => `<tr><td>${esc(o.id)}</td><td>${esc(o.userName)}</td><td>${rupiah(o.total)}</td><td>${orderBadge(o.status)}</td><td>${fmtDate(o.createdAt)}</td></tr>`).join('')
        : '<tr><td colspan="5" class="empty">Belum ada pesanan.</td></tr>';
}

// ------------------------------------------------------------------ PESANAN
let orderFilter = '', openOrders = new Set();
function renderOrders() {
    const all = read('orders').sort(sortDesc);
    const cnt = (s) => all.filter(o => o.status === s).length;
    $('orderPills').innerHTML = [['', 'Semua', all.length], ...Object.keys(ORDER_STATUS).map(s => [s, ORDER_STATUS[s], cnt(s)])]
        .map(([k, l, n]) => `<button class="pill ${orderFilter === k ? 'on' : ''}" onclick="setOrderFilter('${k}')">${l} <small>${n}</small></button>`).join('');
    const kw = $('orderSearch').value.trim().toLowerCase();
    const list = all.filter(o => (!orderFilter || o.status === orderFilter) && (!kw || o.id.toLowerCase().includes(kw) || o.userName.toLowerCase().includes(kw)));
    $('orderTable').innerHTML = list.length ? list.map(o => {
        const acts = {
            Baru: `<button class="sm" onclick="doOrder('${o.id}','Dikemas')">Proses (Kemas)</button><button class="sm del" onclick="doOrder('${o.id}','Dibatalkan')">Tolak</button>`,
            Dikemas: `<button class="sm" onclick="doOrder('${o.id}','Dikirim')">Kirim Pesanan</button><button class="sm del" onclick="doOrder('${o.id}','Dibatalkan')">Batalkan</button>`,
            Dikirim: `<button class="sm" onclick="doOrder('${o.id}','Selesai')">Tandai Selesai</button>`
        }[o.status] || '';
        const open = openOrders.has(o.id);
        return `<tr><td>${esc(o.id)}</td><td>${esc(o.userName)}</td><td>${rupiah(o.total)}</td><td>${orderBadge(o.status)}</td><td>${fmtDate(o.createdAt)}</td>
            <td><div class="acts"><button class="sm sec" onclick="toggleOrder('${o.id}')">${open ? 'Tutup' : 'Detail'}</button>${acts}</div></td></tr>` +
            (open ? `<tr class="detail"><td colspan="6"><div class="cols">
                <div><b>Barang</b><ul>${o.items.map(i => `<li>${esc(i.icon || '')} ${esc(i.name)} × ${i.qty} = ${rupiah(i.price * i.qty)}</li>`).join('')}</ul>
                    <div class="muted">Subtotal ${rupiah(o.subtotal)}${o.discount ? ` · Diskon (${esc(o.voucherCode)}) −${rupiah(o.discount)}` : ''} · Ongkir ${rupiah(o.shipping.cost)}</div></div>
                <div><b>Pengiriman &amp; Pembayaran</b><div class="muted">${esc(o.address)}<br>HP: ${esc(o.phone)}<br>${esc(o.shipping.label)}${o.resi ? ' · Resi <b>' + esc(o.resi) + '</b>' : ''}<br>${esc(o.payment)}</div></div>
                <div><b>Riwayat Status</b><ul class="tl">${o.history.map(h => `<li><b>${esc(ORDER_STATUS[h.status])}</b> · ${fmtDateTime(h.at)} · ${esc(h.by)}${h.note ? ' · ' + esc(h.note) : ''}</li>`).join('')}</ul></div>
            </div></td></tr>` : '');
    }).join('') : '<tr><td colspan="6" class="empty">Tidak ada pesanan.</td></tr>';
}
function setOrderFilter(k) { orderFilter = k; renderOrders(); }
function toggleOrder(id) { openOrders.has(id) ? openOrders.delete(id) : openOrders.add(id); renderOrders(); }
function doOrder(id, to) {
    let note = '';
    if (to === 'Dibatalkan') {
        const r = prompt('Alasan pembatalan/penolakan (opsional):');
        if (r === null) return;
        note = r.trim().slice(0, 100);
    }
    notify(setOrderStatus(id, to, note));
    renderOrders();
}

// ------------------------------------------------------------ TAMBAH / EDIT
let editId = null;
function renderProductForm() {
    catOptions($('pCat'));
    if (!getCategories().length) showMsg('pAlert', 'Belum ada kategori. Buat kategori dulu di tab Kategori.');
    else if ($('pAlert').classList.contains('danger') && $('pAlert').innerText.startsWith('Belum ada kategori')) $('pAlert').className = 'alert';
    $('formHeading').innerText = editId ? 'Edit Produk' : 'Tambah Produk';
}
function onSaveProduct(e) {
    e.preventDefault();
    const r = saveProduct({ name: $('pName').value, category: $('pCat').value, price: $('pPrice').value, stock: $('pStock').value, icon: $('pIcon').value, desc: $('pDesc').value }, editId);
    if (!r.success) return showMsg('pAlert', r.msg);
    const wasEdit = !!editId;
    resetForm();
    showMsg('pAlert', r.msg, true);
    toast(r.msg);
    if (wasEdit) go('daftar-produk');
}
function onEdit(id) {
    const p = read('products').find(x => x.id === id);
    if (!p) return;
    editId = id;
    catOptions($('pCat'), p.category);
    $('pName').value = p.name; $('pPrice').value = p.price; $('pStock').value = p.stock;
    $('pIcon').value = p.icon || ''; $('pDesc').value = p.desc || '';
    $('formTitle').innerText = 'Edit Produk: ' + p.name;
    $('saveBtn').innerText = 'Simpan Perubahan';
    $('cancelBtn').style.display = 'block';
    $('pAlert').className = 'alert';
    go('tambah-produk');
}
function resetForm() {
    editId = null;
    $('productForm').reset();
    $('formTitle').innerText = 'Tambah Produk/Stok Baru';
    $('formHeading').innerText = 'Tambah Produk';
    $('saveBtn').innerText = 'Simpan Produk';
    $('cancelBtn').style.display = 'none';
}

// ------------------------------------------------------------ DAFTAR & STOK
function renderProductList() {
    catOptions($('listCat'), null, 'Semua kategori');
    const kw = $('searchInput').value.trim().toLowerCase(), cat = $('listCat').value, st = $('listStatus').value;
    const list = read('products').filter(p => p.name.toLowerCase().includes(kw) && (!cat || p.category === cat) &&
        (!st || (st === 'tampil' && !p.isArchived) || (st === 'arsip' && p.isArchived) || (st === 'menipis' && p.stock <= LOW_STOCK && p.stock > 0) || (st === 'habis' && p.stock === 0)));
    $('productTable').innerHTML = list.length ? list.map(p => `
        <tr>
            <td>${p.id}</td>
            <td>${esc(p.icon || '📦')} ${esc(p.name)}</td>
            <td>${esc(p.category)}</td>
            <td>${rupiah(p.price)}</td>
            <td><div class="stk"><button class="sec" title="Kurangi stok" onclick="onStep(${p.id},-1)">−</button><b>${p.stock}</b><button class="sec" title="Tambah stok" onclick="onStep(${p.id},1)">+</button>${p.stock === 0 ? '<span class="badge off">Habis</span>' : p.stock <= LOW_STOCK ? '<span class="badge wait">Menipis</span>' : ''}</div></td>
            <td>${productSold(p.id)}</td>
            <td>${p.isArchived ? '<span class="badge off">Diarsipkan</span>' : '<span class="badge ok">Tampil</span>'}</td>
            <td><button class="sm sec" onclick="onEdit(${p.id})">Edit</button></td>
        </tr>`).join('') : '<tr><td colspan="8" class="empty">Produk tidak ditemukan.</td></tr>';
}
function onStep(id, delta) { notify(changeStock(id, delta)); renderProductList(); }

// ------------------------------------------------------------- ARSIP & HAPUS
function renderArchive() {
    const kw = $('arcSearch').value.trim().toLowerCase(), f = $('arcFilter').value;
    const list = read('products').filter(p => p.name.toLowerCase().includes(kw) && (!f || (f === 'arsip') === p.isArchived));
    $('arcAll').checked = false;
    $('archiveTable').innerHTML = list.length ? list.map(p => `
        <tr>
            <td><input type="checkbox" class="arc-chk" value="${p.id}" aria-label="Pilih ${esc(p.name)}"></td>
            <td>${p.id}</td><td>${esc(p.icon || '📦')} ${esc(p.name)}</td><td>${esc(p.category)}</td><td>${p.stock}</td>
            <td>${p.isArchived ? '<span class="badge off">Diarsipkan</span>' : '<span class="badge ok">Tampil</span>'}</td>
            <td><div class="acts"><button class="sm ${p.isArchived ? '' : 'warn'}" onclick="onToggleArchive(${p.id})">${p.isArchived ? 'Buka Arsip' : 'Arsipkan'}</button><button class="sm del" onclick="onDelete(${p.id})">Hapus</button></div></td>
        </tr>`).join('') : '<tr><td colspan="7" class="empty">Produk tidak ditemukan.</td></tr>';
}
const checkedIds = () => [...document.querySelectorAll('.arc-chk:checked')].map(c => Number(c.value));
function toggleAll(v) { document.querySelectorAll('.arc-chk').forEach(c => c.checked = v); }
function onToggleArchive(id) { notify(toggleArchiveProduct(id)); renderArchive(); }
function activeOrdersFor(id) { return read('orders').filter(o => ['Baru', 'Dikemas', 'Dikirim'].includes(o.status) && o.items.some(i => i.productId === id)).length; }
function onDelete(id) {
    const p = read('products').find(x => x.id === id);
    if (!p) return;
    const n = activeOrdersFor(id);
    if (!confirm(`Hapus produk "${p.name}"? Tindakan ini tidak bisa dibatalkan.` + (n ? `\n\nPerhatian: produk ini ada di ${n} pesanan yang masih berjalan (data pesanan tetap tersimpan).` : ''))) return;
    if (editId === id) resetForm();
    notify(deleteProduct(id));
    renderArchive();
}
function bulkArchive() {
    const ids = checkedIds();
    if (!ids.length) return toast('Pilih minimal satu produk.', false);
    ids.forEach(id => toggleArchiveProduct(id));
    toast(`${ids.length} produk diubah status arsipnya.`);
    renderArchive();
}
function bulkDelete() {
    const ids = checkedIds();
    if (!ids.length) return toast('Pilih minimal satu produk.', false);
    if (!confirm(`Hapus ${ids.length} produk terpilih secara permanen?`)) return;
    ids.forEach(id => { if (editId === id) resetForm(); deleteProduct(id); });
    toast(`${ids.length} produk dihapus.`);
    renderArchive();
}

// ------------------------------------------------------------------ KATEGORI
let catEditId = null;
function renderCategories() {
    const products = read('products');
    const cats = getCategories();
    $('catTable').innerHTML = cats.length ? cats.map(c => {
        const n = products.filter(p => p.category === c.name).length;
        return `<tr><td>${esc(c.name)}</td><td>${n}</td><td><div class="acts"><button class="sm sec" onclick="onEditCat(${c.id})">Ubah</button><button class="sm del" onclick="onDeleteCat(${c.id})">Hapus</button></div></td></tr>`;
    }).join('') : '<tr><td colspan="3" class="empty">Belum ada kategori.</td></tr>';
}
function onSaveCategory(e) {
    e.preventDefault();
    const r = catEditId ? renameCategory(catEditId, $('catName').value) : addCategory($('catName').value);
    notify(r);
    if (r.success) { resetCatForm(); renderCategories(); }
}
function onEditCat(id) {
    const c = getCategories().find(x => x.id === id);
    if (!c) return;
    catEditId = id; $('catName').value = c.name;
    $('catFormTitle').innerText = 'Ubah Kategori'; $('catSave').innerText = 'Simpan Perubahan'; $('catCancel').style.display = 'block';
    $('catName').focus();
}
function resetCatForm() {
    catEditId = null; $('catForm').reset();
    $('catFormTitle').innerText = 'Tambah Kategori'; $('catSave').innerText = 'Simpan Kategori'; $('catCancel').style.display = 'none';
}
function onDeleteCat(id) {
    const c = getCategories().find(x => x.id === id);
    if (!c || !confirm(`Hapus kategori "${c.name}"?`)) return;
    if (notify(deleteCategory(id)) && catEditId === id) resetCatForm();
    renderCategories();
}

// ----------------------------------------------------------------- PENDAPATAN
let lastReport = null;
function initRevenue() {
    if (!$('revFrom').value) {
        const now = new Date(), from = new Date(now); from.setDate(from.getDate() - 29);
        $('revFrom').value = ymd(from); $('revTo').value = ymd(now);
        $('revMonth').value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
        $('revMode').value = 'bulan';
    }
    const yNow = new Date().getFullYear();
    const yMin = Math.min(yNow - 2, ...read('orders').map(o => new Date(o.completedAt || o.createdAt).getFullYear()));
    const cur = $('revYear').value || String(yNow);
    $('revYear').innerHTML = Array.from({ length: yNow - yMin + 1 }, (_, i) => yNow - i).map(y => `<option value="${y}">${y}</option>`).join('');
    $('revYear').value = cur;
    onRevMode();
}
function onRevMode() {
    const m = $('revMode').value;
    $('fTanggal1').hidden = $('fTanggal2').hidden = m !== 'tanggal';
    $('fBulan').hidden = m !== 'bulan';
    $('fTahun').hidden = m !== 'tahun';
    renderRevenue();
}
function renderRevenue() {
    const rep = revenueReport({ mode: $('revMode').value, from: $('revFrom').value, to: $('revTo').value, month: $('revMonth').value, year: $('revYear').value });
    if (rep.error) {
        lastReport = null;
        showMsg('revAlert', rep.error);
        ['revStats', 'revChart', 'revTable', 'revTop'].forEach(i => $(i).innerHTML = '');
        return;
    }
    lastReport = rep;
    $('revAlert').className = 'alert';
    const unitName = { jam: 'Jam', hari: 'Tanggal', bulan: 'Bulan' }[rep.unit];
    $('revTitle').innerText = `Grafik Pendapatan - ${rep.title}`;
    $('revUnitHead').innerText = unitName;
    $('revStats').innerHTML = `
        <div class="stat"><small>Total Pendapatan</small><b>${rupiah(rep.total)}</b></div>
        <div class="stat"><small>Pesanan Selesai</small><b>${rep.count}</b></div>
        <div class="stat"><small>Rata-rata per Pesanan</small><b>${rupiah(rep.avg)}</b></div>
        <div class="stat"><small>Item Terjual</small><b>${rep.itemsSold}</b></div>`;
    barChart($('revChart'), rep.buckets);
    const rows = rep.buckets.filter(b => b.orders > 0);
    $('revTable').innerHTML = rows.length ? rows.map(b => `<tr><td>${esc(b.label)}</td><td class="right">${b.orders}</td><td class="right">${rupiah(b.revenue)}</td></tr>`).join('')
        + `<tr><td><b>Total</b></td><td class="right"><b>${rep.count}</b></td><td class="right"><b>${rupiah(rep.total)}</b></td></tr>`
        : '<tr><td colspan="3" class="empty">Tidak ada transaksi pada periode ini.</td></tr>';
    $('revTop').innerHTML = rep.top.length ? rep.top.map(t => `<tr><td>${esc(t.icon || '')} ${esc(t.name)}</td><td class="right">${t.qty}</td><td class="right">${rupiah(t.sales)}</td></tr>`).join('')
        : '<tr><td colspan="3" class="empty">-</td></tr>';
}
function exportRevenue() {
    if (!lastReport) return toast('Tidak ada data untuk diunduh. Periksa filter.', false);
    const r = lastReport;
    const rows = [['Laporan Pendapatan', r.title], [], [r.unit === 'jam' ? 'Jam' : r.unit === 'hari' ? 'Tanggal' : 'Bulan', 'Jumlah Pesanan', 'Pendapatan (Rp)']];
    r.buckets.forEach(b => rows.push([b.label, b.orders, b.revenue]));
    rows.push(['Total', r.count, r.total]);
    downloadCSV(`pendapatan-${r.title.replace(/[^\w]+/g, '-').toLowerCase()}.csv`, rows);
}

// -------------------------------------------------------------------- VOUCHER
let vEditId = null;
function renderVouchers() {
    const today = ymd(new Date());
    const list = read('vouchers');
    $('vTable').innerHTML = list.length ? list.map(v => {
        const expired = v.expiry < today;
        const st = expired ? '<span class="badge off">Kedaluwarsa</span>' : v.used >= v.quota ? '<span class="badge off">Habis</span>' : v.active ? '<span class="badge ok">Aktif</span>' : '<span class="badge wait">Nonaktif</span>';
        return `<tr><td><b>${esc(v.code)}</b></td><td>${v.type === 'percent' ? v.value + '%' : rupiah(v.value)}</td><td>${rupiah(v.minSpend)}</td><td>${v.used}/${v.quota}</td><td>${fmtDate(v.expiry + 'T00:00:00')}</td><td>${st}</td>
            <td><div class="acts"><button class="sm sec" onclick="onEditVoucher(${v.id})">Edit</button><button class="sm warn" onclick="onToggleVoucher(${v.id})">${v.active ? 'Nonaktifkan' : 'Aktifkan'}</button><button class="sm del" onclick="onDeleteVoucher(${v.id})">Hapus</button></div></td></tr>`;
    }).join('') : '<tr><td colspan="7" class="empty">Belum ada voucher.</td></tr>';
}
function onSaveVoucher(e) {
    e.preventDefault();
    const r = saveVoucher({ code: $('vCode').value, type: $('vType').value, value: $('vValue').value, minSpend: $('vMin').value, quota: $('vQuota').value, expiry: $('vExp').value }, vEditId);
    notify(r);
    if (r.success) { resetVForm(); renderVouchers(); }
}
function onEditVoucher(id) {
    const v = read('vouchers').find(x => x.id === id);
    if (!v) return;
    vEditId = id;
    $('vCode').value = v.code; $('vType').value = v.type; $('vValue').value = v.value; $('vMin').value = v.minSpend; $('vQuota').value = v.quota; $('vExp').value = v.expiry;
    $('vTitle').innerText = 'Edit Voucher'; $('vSave').innerText = 'Simpan Perubahan'; $('vCancel').style.display = 'block';
    $('vCode').focus();
}
function resetVForm() {
    vEditId = null; $('vForm').reset();
    $('vTitle').innerText = 'Buat Voucher'; $('vSave').innerText = 'Simpan Voucher'; $('vCancel').style.display = 'none';
}
function onToggleVoucher(id) { notify(toggleVoucher(id)); renderVouchers(); }
function onDeleteVoucher(id) {
    const v = read('vouchers').find(x => x.id === id);
    if (!v || !confirm(`Hapus voucher ${v.code}?`)) return;
    if (vEditId === id) resetVForm();
    notify(deleteVoucher(id)); renderVouchers();
}

// ------------------------------------------------------------ MANAJEMEN USER
let userFilter = '', userEditId = null;
function renderUsers() {
    const all = read('users').filter(u => u.role === 'umkm');
    const orders = read('orders');
    const pills = [['', 'Semua'], ['Pending', 'Menunggu'], ['Approved', 'Disetujui'], ['Suspended', 'Ditangguhkan'], ['Rejected', 'Ditolak']];
    $('userPills').innerHTML = pills.map(([k, l]) => `<button class="pill ${userFilter === k ? 'on' : ''}" onclick="setUserFilter('${k}')">${l} <small>${k ? all.filter(u => u.status === k).length : all.length}</small></button>`).join('');
    const kw = $('userSearch').value.trim().toLowerCase();
    const list = all.filter(u => (!userFilter || u.status === userFilter) && (!kw || u.name.toLowerCase().includes(kw) || u.email.toLowerCase().includes(kw)));
    $('umkmTable').innerHTML = list.length ? list.map(u => {
        const acts = {
            Pending: `<button class="sm" onclick="onUserStatus(${u.id},'Approved')">Setujui UMKM</button><button class="sm del" onclick="onUserStatus(${u.id},'Rejected')">Tolak</button>`,
            Approved: `<button class="sm warn" onclick="onUserStatus(${u.id},'Suspended')">Tangguhkan</button>`,
            Suspended: `<button class="sm" onclick="onUserStatus(${u.id},'Approved')">Aktifkan</button>`,
            Rejected: `<button class="sm" onclick="onUserStatus(${u.id},'Approved')">Setujui</button>`
        }[u.status] || '';
        return `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${badge(u.status)}</td><td>${fmtDate(u.createdAt)}</td><td>${orders.filter(o => o.userId === u.id).length}</td>
            <td><div class="acts">${acts}<button class="sm sec" onclick="onEditUser(${u.id})">Ubah Nama</button><button class="sm sec" onclick="onResetPw(${u.id})">Reset Password</button><button class="sm del" onclick="onDeleteUser(${u.id})">Hapus</button></div></td></tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">Tidak ada akun UMKM.</td></tr>';
}
function setUserFilter(k) { userFilter = k; renderUsers(); }
function onUserStatus(id, st) {
    if (st === 'Suspended' && !confirm('Tangguhkan akun ini? Pengguna tidak bisa login sampai diaktifkan kembali.')) return;
    notify(setUserStatus(id, st)); renderUsers();
}
function onSaveUser(e) {
    e.preventDefault();
    const r = userEditId ? updateUserName(userEditId, $('uName').value) : createUser({ name: $('uName').value, email: $('uEmail').value, password: $('uPass').value, role: 'umkm' });
    notify(r);
    if (r.success) { resetUserForm(); renderUsers(); }
}
function onEditUser(id) {
    const u = read('users').find(x => x.id === id);
    if (!u) return;
    userEditId = id; $('uName').value = u.name;
    $('uEmailWrap').hidden = $('uPassWrap').hidden = true;
    $('userFormTitle').innerText = 'Ubah Nama: ' + u.email; $('uSave').innerText = 'Simpan Perubahan'; $('uCancel').style.display = 'block';
    $('userForm').scrollIntoView({ behavior: 'smooth' }); $('uName').focus();
}
function resetUserForm() {
    userEditId = null; $('userForm').reset();
    $('uEmailWrap').hidden = $('uPassWrap').hidden = false;
    $('userFormTitle').innerText = 'Tambah Akun Pelaku UMKM'; $('uSave').innerText = 'Tambah Akun'; $('uCancel').style.display = 'none';
}
function onResetPw(id) {
    const u = read('users').find(x => x.id === id);
    if (!u || !confirm(`Reset password ${u.name}? Password lama tidak berlaku lagi.`)) return;
    const r = resetUserPassword(id);
    if (!r.success) return toast(r.msg, false);
    alert(`Password sementara untuk ${r.name}:\n\n${r.temp}\n\nSampaikan ke pengguna dan minta segera menggantinya di menu Profil.`);
}
function onDeleteUser(id) {
    const u = read('users').find(x => x.id === id);
    if (!u || !confirm(`Hapus akun "${u.name}" secara permanen?`)) return;
    if (userEditId === id) resetUserForm();
    notify(deleteUser(id)); renderUsers();
}

// ------------------------------------------------------------------------ LOG
function renderLog() {
    const kw = $('logSearch').value.trim().toLowerCase();
    const list = read('activityLog').filter(l => l.role !== 'superadmin').reverse()
        .filter(l => !kw || `${l.action} ${l.name} ${l.detail}`.toLowerCase().includes(kw)).slice(0, 150);
    $('logTable').innerHTML = list.length ? list.map(l => `<tr><td>${fmtDateTime(l.at)}</td><td>${esc(l.name)}</td><td>${esc(ROLE_LABEL[l.role] || l.role)}</td><td>${esc(l.action)}</td><td style="white-space:normal">${esc(l.detail)}</td></tr>`).join('')
        : '<tr><td colspan="5" class="empty">Belum ada aktivitas.</td></tr>';
}

// ---- Boot (di akhir file agar semua variabel/fungsi sudah terdefinisi) ----
const me = requireAuth(['admin']);
if (me) {
    mountProfile('profileMount');
    initTabs({
        'ringkasan': renderOverview, 'pesanan': renderOrders, 'tambah-produk': renderProductForm,
        'daftar-produk': renderProductList, 'arsip-hapus': renderArchive, 'kategori': renderCategories,
        'pendapatan': initRevenue, 'voucher': renderVouchers, 'pengguna': renderUsers,
        'aktivitas': renderLog, 'profil': () => { }
    }, 'ringkasan');
}
