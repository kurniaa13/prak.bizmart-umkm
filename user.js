// =====================================================================
//  Logika halaman Pelaku UMKM (user.html): katalog, keranjang, pesanan
// =====================================================================

function updateBadge() {
    const n = getCart(me.id).reduce((s, c) => s + c.qty, 0);
    $('cartBadge').innerText = n; $('cartBadge').hidden = !n;
}

// ------------------------------------------------------------------ KATALOG
function renderCatalog() {
    updateBadge();
    const cur = $('catFilter').value;
    $('catFilter').innerHTML = '<option value="">Semua kategori</option>' + getCategories().map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
    $('catFilter').value = cur;
    const kw = $('kwInput').value.trim().toLowerCase(), cat = $('catFilter').value, sort = $('sortBy').value;
    // HANYA TAMPILKAN PRODUK YANG TIDAK DIARSIPKAN
    let list = read('products').filter(p => !p.isArchived && p.name.toLowerCase().includes(kw) && (!cat || p.category === cat));
    const sold = Object.fromEntries(list.map(p => [p.id, productSold(p.id)]));
    list.sort(sort === 'murah' ? (a, b) => a.price - b.price : sort === 'mahal' ? (a, b) => b.price - a.price
        : sort === 'laris' ? (a, b) => sold[b.id] - sold[a.id] : (a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    $('userProductList').innerHTML = list.length ? list.map(p => `
        <div class="product ${p.stock < 1 ? 'soldout' : ''}">
            <div class="ico">${esc(p.icon || '📦')}</div>
            <span class="tag">${esc(p.category)}</span>
            <h4>${esc(p.name)}</h4>
            <p class="desc">${esc(p.desc || '')}</p>
            <p class="price">${rupiah(p.price)}</p>
            <p>${p.stock < 1 ? 'Stok habis' : 'Stok tersedia: ' + p.stock} · Terjual ${sold[p.id]}</p>
            <button class="sm" ${p.stock < 1 ? 'disabled' : ''} onclick="onAdd(${p.id})">+ Keranjang</button>
        </div>`).join('') : '<p class="empty">Tidak ada produk yang tersedia.</p>';
}
function onAdd(id) { notify(addToCart(me.id, id)); updateBadge(); }

// ---------------------------------------------------------------- KERANJANG
function cartLines() {
    const products = read('products');
    return getCart(me.id).map(c => ({ ...c, p: products.find(x => x.id === c.productId) }));
}
function renderCart() {
    updateBadge();
    const lines = cartLines();
    $('cartTable').innerHTML = lines.length ? lines.map(l => l.p && !l.p.isArchived ? `
        <tr><td>${esc(l.p.icon || '📦')} ${esc(l.p.name)}</td><td>${rupiah(l.p.price)}</td>
        <td><div class="qty"><button class="sec" onclick="onQty(${l.p.id},${l.qty - 1})">−</button><b>${l.qty}</b><button class="sec" onclick="onQty(${l.p.id},${l.qty + 1})">+</button></div></td>
        <td>${rupiah(l.p.price * l.qty)}</td><td><button class="sm del" onclick="onQty(${l.p.id},0)">Hapus</button></td></tr>`
        : `<tr><td colspan="4" class="muted">Produk sudah tidak tersedia</td><td><button class="sm del" onclick="onQty(${l.productId},0)">Hapus</button></td></tr>`).join('')
        : '<tr><td colspan="5" class="empty">Keranjang masih kosong. <a href="#katalog">Belanja dulu</a></td></tr>';
    $('coBtn').disabled = !lines.length;
    renderSummary();
}
function onQty(id, qty) {
    const r = cartSetQty(me.id, id, qty);
    if (!r.success) toast(r.msg, false);
    renderCart();
}
function renderSummary(showVoucherResult = false) {
    const lines = cartLines().filter(l => l.p && !l.p.isArchived);
    const sub = lines.reduce((s, l) => s + l.p.price * l.qty, 0);
    const ship = lines.length ? SHIPPING[$('coShip').value].cost : 0;
    let disc = 0, vNote = '';
    const code = $('coVoucher').value.trim();
    if (code && lines.length) {
        const r = checkVoucher(code, sub);
        if (r.success) { disc = r.discount; vNote = r.msg; } else vNote = r.msg;
        if (showVoucherResult) toast(r.msg, r.success);
    }
    $('summary').innerHTML = `
        <div class="sum"><span>Subtotal</span><span>${rupiah(sub)}</span></div>
        <div class="sum"><span>Diskon voucher</span><span>− ${rupiah(disc)}</span></div>
        <div class="sum"><span>Ongkos kirim</span><span>${rupiah(ship)}</span></div>
        <div class="sum total"><span>Total Bayar</span><span>${rupiah(sub - disc + ship)}</span></div>
        ${vNote ? `<p class="muted">${esc(vNote)}</p>` : ''}`;
}
function onCheckout(e) {
    e.preventDefault();
    const r = placeOrder(me.id, { address: $('coAddr').value, phone: $('coPhone').value, shipping: $('coShip').value, payment: $('coPay').value, voucher: $('coVoucher').value });
    if (!r.success) return showMsg('coAlert', r.msg);
    $('checkoutForm').reset();
    $('coAlert').className = 'alert';
    toast(r.msg);
    go('pesanan');
}

// ------------------------------------------------------------- PESANAN SAYA
let myFilter = '';
function renderMyOrders() {
    updateBadge();
    const all = read('orders').filter(o => o.userId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    $('myPills').innerHTML = [['', 'Semua'], ...Object.entries(ORDER_STATUS)].map(([k, l]) => `<button class="pill ${myFilter === k ? 'on' : ''}" onclick="setMyFilter('${k}')">${l} <small>${k ? all.filter(o => o.status === k).length : all.length}</small></button>`).join('');
    const list = all.filter(o => !myFilter || o.status === myFilter);
    $('myOrders').innerHTML = list.length ? list.map(o => {
        const act = o.status === 'Baru' ? `<button class="sm del" onclick="onMyStatus('${o.id}','Dibatalkan')">Batalkan</button>`
            : o.status === 'Dikirim' ? `<button class="sm" onclick="onMyStatus('${o.id}','Selesai')">Pesanan Diterima</button>` : '';
        const last = o.history[o.history.length - 1];
        return `<tr><td>${esc(o.id)}</td><td style="white-space:normal">${o.items.map(i => `${esc(i.name)} ×${i.qty}`).join(', ')}${o.resi ? `<div class="muted">Resi: ${esc(o.resi)}</div>` : ''}</td>
            <td>${rupiah(o.total)}</td><td>${orderBadge(o.status)}<div class="muted">${fmtDateTime(last.at)}</div></td><td>${fmtDate(o.createdAt)}</td><td>${act}</td></tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">Belum ada pesanan.</td></tr>';
}
function setMyFilter(k) { myFilter = k; renderMyOrders(); }
function onMyStatus(id, to) {
    if (to === 'Dibatalkan' && !confirm('Batalkan pesanan ini?')) return;
    if (to === 'Selesai' && !confirm('Konfirmasi pesanan sudah diterima?')) return;
    notify(setOrderStatus(id, to, to === 'Dibatalkan' ? 'Dibatalkan pembeli' : ''));
    renderMyOrders();
}

// ---- Boot (di akhir file agar semua variabel/fungsi sudah terdefinisi) ----
const me = requireAuth(['umkm']);
if (me) {
    mountProfile('profileMount');
    $('coShip').innerHTML = Object.entries(SHIPPING).map(([k, v]) => `<option value="${k}">${v.label} - ${rupiah(v.cost)}</option>`).join('');
    $('coPay').innerHTML = PAYMENT.map(p => `<option>${p}</option>`).join('');
    initTabs({ katalog: renderCatalog, keranjang: renderCart, pesanan: renderMyOrders, profil: () => { } }, 'katalog');
}
