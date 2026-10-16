# BizMart UMKM (versi revisi)

Buka `index.html` di browser (tanpa server/instal). Data tersimpan di `localStorage`.

## Akun demo (password semua: `Password123`)
| Email | Peran | Status |
|---|---|---|
| superadmin@bizmart.com | SuperAdmin | Aktif |
| admin@bizmart.com | Admin | Aktif |
| umkm@bizmart.com / sarirasa@bizmart.com | Pelaku UMKM | Aktif |
| admin.pending@bizmart.com | Admin | Menunggu persetujuan SuperAdmin |
| umkm.pending@bizmart.com | UMKM | Menunggu persetujuan Admin |

## Struktur
- `app.js` : inti (data, autentikasi, aturan validasi, layanan produk/pesanan/pendapatan)
- `index.html` : login, daftar, lupa password
- `dashboard.html` + `admin.js` : panel Admin (11 tab)
- `superadmin.html` + `superadmin.js` : panel SuperAdmin
- `user.html` + `user.js` : katalog, keranjang, pesanan (Pelaku UMKM)

## Aturan validasi (tidak diubah, aman untuk test case BVA/EP yang sudah ada)
Nama 3-50 huruf | Password 8-20 huruf+angka | Stok 1-9.999 | Harga Rp1.000-Rp100.000.000

Aturan baru: kategori 3-30 karakter, alamat 10-200, HP `08` + 8-12 digit, kode voucher 4-15 huruf/angka,
diskon persen 1-90, diskon nominal Rp1.000-1.000.000, kuota 1-9.999.

## Catatan
- Password disimpan sebagai hash SHA-256 (demo front-end; produksi wajib hash di server).
- Sesi berakhir setelah 60 menit tanpa aktivitas (`SESSION_MINUTES` di `app.js`).
- Pendapatan = (subtotal - diskon) pesanan berstatus Selesai, dicatat pada tanggal selesai; ongkir tidak dihitung.
- Reset data demo / backup: login SuperAdmin > Data & Sistem.
- Semua akun baru, termasuk yang ditambahkan manual oleh Admin/SuperAdmin, berstatus Menunggu dan harus disetujui dulu: UMKM oleh Admin, Admin oleh SuperAdmin.
- Tampilan: tema hijau-putih, hanya mengubah `style.css` dan markup menu/login (ikon SVG, layout dua kolom). File `*.js` tidak diubah. Font memakai Google Fonts (Bricolage Grotesque + Figtree) dengan cadangan font sistem bila offline.
