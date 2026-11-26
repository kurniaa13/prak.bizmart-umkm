
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { TextEncoder, TextDecoder } = require('util');

const { createInstrumenter } = require('istanbul-lib-instrument');
const { createCoverageMap } = require('istanbul-lib-coverage');

// ==========================================
// SETUP WHITE BOX COVERAGE
// ==========================================

const projectRoot = path.join(__dirname, '..');
const appPath = path.join(projectRoot, 'app.js');

const source = fs.readFileSync(appPath, 'utf8');

const instrumenter = createInstrumenter({
  coverageVariable: '__coverage__',
  produceSourceMap: false
});

const instrumentedSource = instrumenter.instrumentSync(
  source,
  appPath.replace(/\\/g, '/')
);

const coverageMap = createCoverageMap({});

// ==========================================
// SETUP APLIKASI
// ==========================================


function createApp(initialStorage = {}) {
  const dom = new JSDOM(
    '<!doctype html><html><body></body></html>',
    {
      url: 'http://localhost/',
      runScripts: 'outside-only'
    }
  );

  dom.window.TextEncoder = TextEncoder;
  dom.window.TextDecoder = TextDecoder;

  // Menyiapkan data localStorage sebelum aplikasi dijalankan
  Object.entries(initialStorage).forEach(([key, value]) => {
    dom.window.localStorage.setItem(
      key,
      typeof value === 'string'
        ? value
        : JSON.stringify(value)
    );
  });

  dom.window.eval(
  instrumentedSource +
  '\nwindow.__testRequireAuth = requireAuth;' +
  '\nwindow.__testLogout = logout;' +
  '\nwindow.__testBadge = badge;' +
  '\nwindow.__testOrderBadge = orderBadge;' +
  '\nwindow.__testShowMsg = showMsg;' +
  '\nwindow.__testToast = toast;' +
  '\nwindow.__testNotify = notify;' +
  '\nwindow.__testValidateCategoryName = validateCategoryName;' +
  '\nwindow.__testValidateAddress = validateAddress;' +
  '\nwindow.__testValidatePhone = validatePhone;' +
  '\nwindow.__testProductSold = productSold;'
);

  return dom;
}

// ==========================================
// WHITE BOX TESTING
// ==========================================

describe('BizMart UMKM - White Box Testing 8 Feature Sets', () => {
  let dom;
  let w;

  beforeEach(() => {
    dom = createApp();
    w = dom.window;
  });

  afterEach(() => {
    // Menggabungkan coverage dari setiap instance JSDOM
    if (dom.window.__coverage__) {
      coverageMap.merge(dom.window.__coverage__);
    }

    dom.window.close();
  });

  afterAll(() => {
    // Menyimpan data coverage untuk dibaca NYC
    const outputDir = path.join(projectRoot, '.nyc_output');

    fs.mkdirSync(outputDir, { recursive: true });

    fs.writeFileSync(
      path.join(outputDir, 'out.json'),
      JSON.stringify(coverageMap.toJSON(), null, 2)
    );
  });

  // ==========================================
  // FS-001 LOGIN
  // ==========================================

  describe('FS-001 Login', () => {
    test('menolak email dan password kosong', () => {
      expect(w.handleLogin('', '')).toMatchObject({
        success: false,
        msg: 'Email dan password wajib diisi.'
      });
    });

    test('menolak format email tidak valid', () => {
      expect(
        w.handleLogin('email-salah', 'Password123').success
      ).toBe(false);
    });

    test('menolak kredensial yang salah', () => {
      expect(
        w.handleLogin('superadmin@bizmart.com', 'Salah123')
      ).toMatchObject({ success: false });
    });

    test('menolak akun berstatus Pending, Rejected, dan Suspended', () => {
      const users = JSON.parse(
        w.localStorage.getItem('users')
      );

      const user = users.find(
        x => x.email === 'umkm@bizmart.com'
      );

      for (const status of ['Pending', 'Rejected', 'Suspended']) {
        user.status = status;

        w.localStorage.setItem(
          'users',
          JSON.stringify(users)
        );

        expect(
          w.handleLogin(user.email, 'Password123').success
        ).toBe(false);
      }
    });

    test('berhasil login dan membuat sesi untuk akun Approved', () => {
      expect(
        w.handleLogin(
          'superadmin@bizmart.com',
          'Password123'
        )
      ).toMatchObject({
        success: true,
        role: 'superadmin'
      });

      expect(
        JSON.parse(
          w.localStorage.getItem('currentUser')
        ).email
      ).toBe('superadmin@bizmart.com');
    });
  });

  // ==========================================
  // FS-002 REGISTER
  // ==========================================

  describe('FS-002 Register', () => {
    test('menolak nama yang tidak memenuhi validasi', () => {
      expect(
        w.handleRegister(
          'A',
          'baru@example.com',
          'Password123',
          'umkm'
        ).success
      ).toBe(false);
    });

    test('menolak email duplikat', () => {
      expect(
        w.handleRegister(
          'Pengguna Baru',
          'umkm@bizmart.com',
          'Password123',
          'umkm'
        )
      ).toMatchObject({
        success: false,
        msg: 'Email sudah terdaftar!'
      });
    });

    test('menolak role yang tidak diizinkan', () => {
      expect(
        w.handleRegister(
          'Pengguna Baru',
          'baru@example.com',
          'Password123',
          'superadmin'
        ).success
      ).toBe(false);
    });

    test('menyimpan pendaftaran baru dengan status Pending', () => {
      const result = w.handleRegister(
        'Pengguna Baru',
        'BARU@example.com',
        'Password123',
        'umkm'
      );

      expect(result.success).toBe(true);

      const user = JSON.parse(
        w.localStorage.getItem('users')
      ).find(x => x.email === 'baru@example.com');

      expect(user.status).toBe('Pending');
      expect(user.passHash).toBeTruthy();
      expect(user.password).toBeUndefined();
    });
  });

  // ==========================================
  // FS-003 FORGOT PASSWORD
  // ==========================================

  describe('FS-003 Forgot Password', () => {
    test('menolak format email tidak valid dan email yang tidak terdaftar', () => {
      expect(
        w.requestPasswordReset('bukan-email').success
      ).toBe(false);

      expect(
        w.requestPasswordReset('tidakada@example.com')
      ).toMatchObject({
        success: false,
        msg: 'Email tidak terdaftar.'
      });
    });

    test('membuat kode reset untuk email terdaftar', () => {
      const result = w.requestPasswordReset(
        'umkm@bizmart.com'
      );

      expect(result.success).toBe(true);
      expect(result.code).toMatch(/^\d{6}$/);

      expect(
        JSON.parse(
          w.localStorage.getItem('resets')
        )[0].tries
      ).toBe(0);
    });

    test('menolak kode reset yang salah dan menghitung percobaan', () => {
      w.requestPasswordReset('umkm@bizmart.com');

      const result = w.confirmPasswordReset(
        'umkm@bizmart.com',
        '000000',
        'Password456',
        'Password456'
      );

      expect(result.success).toBe(false);
      expect(result.msg).toContain('Sisa percobaan');

      expect(
        JSON.parse(
          w.localStorage.getItem('resets')
        )[0].tries
      ).toBe(1);
    });

    test('mengganti password jika kode benar dan konfirmasi cocok', () => {
      const request = w.requestPasswordReset(
        'umkm@bizmart.com'
      );

      const result = w.confirmPasswordReset(
        'umkm@bizmart.com',
        request.code,
        'Password456',
        'Password456'
      );

      expect(result.success).toBe(true);

      expect(
        w.handleLogin(
          'umkm@bizmart.com',
          'Password456'
        ).success
      ).toBe(true);
    });

    test('menolak password baru yang tidak sama dengan konfirmasi', () => {
      const request = w.requestPasswordReset(
        'umkm@bizmart.com'
      );

      expect(
        w.confirmPasswordReset(
          'umkm@bizmart.com',
          request.code,
          'Password456',
          'Password789'
        ).success
      ).toBe(false);
    });
  });

  // ==========================================
  // FS-004 TAMBAH PRODUK
  // ==========================================

  describe('FS-004 Tambah Produk', () => {
    test('menolak data produk yang tidak valid', () => {
      expect(
        w.saveProduct({
          name: '',
          category: 'Makanan',
          price: 15000,
          stock: 5
        }).success
      ).toBe(false);

      expect(
        w.saveProduct({
          name: 'Produk Uji',
          category: 'Tidak Ada',
          price: 15000,
          stock: 5
        }).success
      ).toBe(false);

      expect(
        w.saveProduct({
          name: 'Produk Uji',
          category: 'Makanan',
          price: 500,
          stock: 5
        }).success
      ).toBe(false);
    });

    test('berhasil menambahkan produk valid', () => {
      const result = w.saveProduct({
        name: 'Produk Uji Whitebox',
        category: 'Makanan',
        price: 15000,
        stock: 10,
        icon: '📦',
        desc: 'Produk untuk pengujian'
      });

      expect(result.success).toBe(true);

      const products = JSON.parse(
        w.localStorage.getItem('products')
      );

      expect(
        products.some(
          p => p.name === 'Produk Uji Whitebox' &&
               p.stock === 10
        )
      ).toBe(true);
    });

    test('berhasil mengedit produk yang sudah ada', () => {
      const result = w.saveProduct({
        name: 'Nama Produk Diubah',
        category: 'Makanan',
        price: 20000,
        stock: 8,
        desc: ''
      }, 101);

      expect(result.success).toBe(true);

      const product = JSON.parse(
        w.localStorage.getItem('products')
      ).find(p => p.id === 101);

      expect(product.name).toBe('Nama Produk Diubah');
    });

    test('menolak edit produk dengan ID yang tidak ditemukan', () => {
      expect(
        w.saveProduct({
          name: 'Produk Uji',
          category: 'Makanan',
          price: 15000,
          stock: 5
        }, 999999).success
      ).toBe(false);
    });
  });

  // ==========================================
  // FS-005 DAFTAR DAN STOK
  // ==========================================

  describe('FS-005 Daftar dan Stok', () => {
    test('mengembalikan kegagalan jika produk tidak ditemukan', () => {
      expect(
        w.changeStock(999999, 1).success
      ).toBe(false);
    });

    test('menolak stok di bawah batas minimum', () => {
      expect(
        w.changeStock(104, -3).success
      ).toBe(false);
    });

    test('menolak stok di atas batas maksimum', () => {
      const products = JSON.parse(
        w.localStorage.getItem('products')
      );

      products.find(p => p.id === 101).stock = 9999;

      w.localStorage.setItem(
        'products',
        JSON.stringify(products)
      );

      expect(
        w.changeStock(101, 1).success
      ).toBe(false);
    });

    test('berhasil menambah dan mengurangi stok dalam batas valid', () => {
      const before = JSON.parse(
        w.localStorage.getItem('products')
      ).find(p => p.id === 101).stock;

      expect(
        w.changeStock(101, 2).success
      ).toBe(true);

      expect(
        w.changeStock(101, -1).success
      ).toBe(true);

      const after = JSON.parse(
        w.localStorage.getItem('products')
      ).find(p => p.id === 101).stock;

      expect(after).toBe(before + 1);
    });
  });

  // ==========================================
  // FS-006 ARSIP DAN HAPUS
  // ==========================================

  describe('FS-006 Arsip dan Hapus', () => {
    test('menolak arsip dan hapus untuk produk yang tidak ditemukan', () => {
      expect(
        w.toggleArchiveProduct(999999).success
      ).toBe(false);

      expect(
        w.deleteProduct(999999).success
      ).toBe(false);
    });

    test('mengarsipkan dan membuka kembali arsip produk', () => {
      expect(
        w.toggleArchiveProduct(101).success
      ).toBe(true);

      let product = JSON.parse(
        w.localStorage.getItem('products')
      ).find(p => p.id === 101);

      expect(product.isArchived).toBe(true);

      expect(
        w.toggleArchiveProduct(101).success
      ).toBe(true);

      product = JSON.parse(
        w.localStorage.getItem('products')
      ).find(p => p.id === 101);

      expect(product.isArchived).toBe(false);
    });

    test('menghapus produk dari penyimpanan', () => {
      expect(
        w.deleteProduct(101).success
      ).toBe(true);

      const products = JSON.parse(
        w.localStorage.getItem('products')
      );

      expect(
        products.some(p => p.id === 101)
      ).toBe(false);
    });
  });

  // ==========================================
  // FS-007 VOUCHER DAN PROMO
  // ==========================================

  describe('FS-007 Voucher dan Promo', () => {
    const validVoucher = () => ({
      code: 'UJI2026',
      type: 'percent',
      value: 10,
      minSpend: 10000,
      quota: 10,
      expiry: '2099-12-31'
    });

    test('menolak kode voucher dengan format tidak valid', () => {
      expect(
        w.saveVoucher({
          ...validVoucher(),
          code: 'A B'
        }).success
      ).toBe(false);
    });

    test('menolak nilai diskon persen di luar rentang', () => {
      expect(
        w.saveVoucher({
          ...validVoucher(),
          value: 100
        }).success
      ).toBe(false);
    });

    test('menolak kuota yang bukan bilangan bulat atau di luar rentang', () => {
      expect(
        w.saveVoucher({
          ...validVoucher(),
          quota: 0
        }).success
      ).toBe(false);

      expect(
        w.saveVoucher({
          ...validVoucher(),
          quota: 1.5
        }).success
      ).toBe(false);
    });

    test('berhasil menyimpan voucher dan menghitung diskon', () => {
      expect(
        w.saveVoucher(validVoucher()).success
      ).toBe(true);

      const result = w.checkVoucher(
        'uji2026',
        50000
      );

      expect(result.success).toBe(true);
      expect(result.discount).toBe(5000);
    });

    test('menolak voucher tidak ditemukan, tidak aktif, atau belanja minimum tidak tercapai', () => {
      expect(
        w.checkVoucher('TIDAKADA', 50000).success
      ).toBe(false);

      const saved = JSON.parse(
        w.localStorage.getItem('vouchers')
      );

      saved.find(
        v => v.code === 'HEMAT10'
      ).active = false;

      w.localStorage.setItem(
        'vouchers',
        JSON.stringify(saved)
      );

      expect(
        w.checkVoucher('HEMAT10', 100000).success
      ).toBe(false);

      expect(
        w.checkVoucher('ONGKIR5K', 1000).success
      ).toBe(false);
    });

    test('dapat mengaktifkan/nonaktifkan dan menghapus voucher', () => {
      expect(
        w.toggleVoucher(1).success
      ).toBe(true);

      expect(
        w.toggleVoucher(1).success
      ).toBe(true);

      expect(
        w.deleteVoucher(1).success
      ).toBe(true);

      expect(
        JSON.parse(
          w.localStorage.getItem('vouchers')
        ).some(v => v.id === 1)
      ).toBe(false);
    });
  });

  // ==========================================
  // FS-008 MANAJEMEN USER
  // ==========================================

  describe('FS-008 Manajemen User', () => {
    function loginAsSuperAdmin() {
      w.handleLogin(
        'superadmin@bizmart.com',
        'Password123'
      );
    }

    test('menerapkan aturan hak akses berdasarkan peran', () => {
      const users = JSON.parse(
        w.localStorage.getItem('users')
      );

      const admin = users.find(
        u => u.email === 'admin@bizmart.com'
      );

      const umkm = users.find(
        u => u.email === 'umkm@bizmart.com'
      );

      expect(
        w.canManage(admin, umkm)
      ).toBe(true);

      expect(
        w.canManage(umkm, admin)
      ).toBe(false);

      expect(
        w.canManage(admin, admin)
      ).toBe(false);
    });

    test('SuperAdmin dapat mengubah status akun yang dikelola', () => {
      loginAsSuperAdmin();

      const target = JSON.parse(
        w.localStorage.getItem('users')
      ).find(
        u => u.email === 'umkm.pending@bizmart.com'
      );

      expect(
        w.setUserStatus(
          target.id,
          'Approved'
        ).success
      ).toBe(true);

      const updated = JSON.parse(
        w.localStorage.getItem('users')
      ).find(u => u.id === target.id);

      expect(updated.status).toBe('Approved');
    });

    test('menolak status yang tidak valid dan target yang tidak berhak dikelola', () => {
      loginAsSuperAdmin();

      expect(
        w.setUserStatus(3, 'UNKNOWN').success
      ).toBe(false);

      expect(
        w.setUserStatus(1, 'Approved').success
      ).toBe(false);
    });

    test('membuat akun baru dengan status Pending', () => {
      loginAsSuperAdmin();

      const result = w.createUser({
        name: 'Akun Baru',
        email: 'akunbaru@example.com',
        password: 'Password123',
        role: 'umkm'
      });

      expect(result.success).toBe(true);

      const user = JSON.parse(
        w.localStorage.getItem('users')
      ).find(
        u => u.email === 'akunbaru@example.com'
      );

      expect(user.status).toBe('Pending');
    });

    test('mengubah nama, mereset password, dan menghapus akun target', () => {
      loginAsSuperAdmin();

      const target = JSON.parse(
        w.localStorage.getItem('users')
      ).find(
        u => u.email === 'umkm.pending@bizmart.com'
      );

      expect(
        w.updateUserName(
          target.id,
          'Nama Baru UMKM'
        ).success
      ).toBe(true);

      const reset = w.resetUserPassword(
        target.id
      );

      expect(reset.success).toBe(true);
      expect(reset.temp).toMatch(/^Bm\d{6}$/);

      expect(
        w.deleteUser(target.id).success
      ).toBe(true);

      expect(
        JSON.parse(
          w.localStorage.getItem('users')
        ).some(u => u.id === target.id)
      ).toBe(false);
    });
  });


  // ==========================================
  // TAMBAHAN COVERAGE - MIGRASI DATA
  // ==========================================

  describe('Tambahan Coverage - Migrasi Data', () => {

    test('berhasil memigrasikan data versi lama ke versi terbaru', () => {

      // Tutup aplikasi awal dan buat aplikasi dengan data lama
      dom.window.close();

      dom = createApp({
        users: [
          {
            id: 1,
            name: 'Admin Lama',
            email: 'admin@bizmart.com',
            password: 'Password123',
            role: 'admin',
            status: 'Pending'
          },
          {
            id: 3,
            name: 'UMKM Lama',
            email: 'umkm@bizmart.com',
            password: 'Password123',
            role: 'umkm',
            status: 'Pending'
          },
          {
            id: 20,
            name: 'Pengguna Lama',
            email: 'lama@example.com',
            password: 'Password123',
            role: 'umkm',
            status: 'Approved'
          }
        ],

        products: [
          {
            id: 9001,
            name: 'Produk Migrasi',
            category: 'Kategori Migrasi',
            price: 15000,
            stock: 10
          }
        ],

        dataVersion: 1
      });

      w = dom.window;

      // Memastikan password lama telah diubah menjadi hash
      const users = JSON.parse(
        w.localStorage.getItem('users')
      );

      const admin = users.find(
        u => u.email === 'admin@bizmart.com'
      );

      const umkm = users.find(
        u => u.email === 'umkm@bizmart.com'
      );

      const pengguna = users.find(
        u => u.email === 'lama@example.com'
      );

      expect(admin.passHash).toBeTruthy();
      expect(admin.password).toBeUndefined();
      expect(admin.status).toBe('Approved');

      expect(umkm.passHash).toBeTruthy();
      expect(umkm.password).toBeUndefined();
      expect(umkm.status).toBe('Approved');

      expect(pengguna.passHash).toBeTruthy();
      expect(pengguna.password).toBeUndefined();

      // Memastikan koleksi user default ditambahkan
      expect(users.some(u => u.id >= 4)).toBe(true);

      // Memastikan produk lama tetap tersimpan
      const products = JSON.parse(
        w.localStorage.getItem('products')
      );

      const product = products.find(
        p => p.id === 9001
      );

      expect(product).toBeDefined();
      expect(product.icon).toBe('📦');
      expect(product.desc).toBe('');
      expect(product.createdAt).toBeTruthy();

      // Memastikan kategori produk ikut dimigrasikan
      const categories = JSON.parse(
        w.localStorage.getItem('categories')
      );

      expect(
        categories.some(
          c => c.name === 'Kategori Migrasi'
        )
      ).toBe(true);

      // Memastikan koleksi baru berhasil dibuat
      expect(
        Array.isArray(
          JSON.parse(w.localStorage.getItem('vouchers'))
        )
      ).toBe(true);

      expect(
        Array.isArray(
          JSON.parse(w.localStorage.getItem('activityLog'))
        )
      ).toBe(true);

      expect(
        Array.isArray(
          JSON.parse(w.localStorage.getItem('orders'))
        )
      ).toBe(true);

      // Memastikan versi data sudah diperbarui
      expect(
        w.localStorage.getItem('dataVersion')
      ).toBe('2');
    });

  });



  // ==========================================
  // TAMBAHAN COVERAGE - REQUIRE AUTH
  // ==========================================

  describe('Tambahan Coverage - Require Auth', () => {

    test('berhasil mengakses halaman dengan sesi valid dan role sesuai', () => {

      // Login sebagai SuperAdmin
      const login = w.handleLogin(
        'superadmin@bizmart.com',
        'Password123'
      );

      expect(login.success).toBe(true);

      // Panggil fungsi requireAuth secara langsung
      const user = w.__testRequireAuth(['superadmin']);

      // Pastikan pengguna berhasil lolos autentikasi
      expect(user).not.toBeNull();
      expect(user.email).toBe('superadmin@bizmart.com');
      expect(user.status).toBe('Approved');

      // Pastikan sesi diperbarui
      const session = JSON.parse(
        w.localStorage.getItem('currentUser')
      );

      expect(session.lastActive).toBeGreaterThan(0);
      expect(session.name).toBe(user.name);
      expect(session.role).toBe(user.role);
    });


    test('menolak akses ketika belum ada sesi login', () => {

      // Pastikan tidak ada sesi login
      w.localStorage.removeItem('currentUser');

      const result = w.__testRequireAuth(['superadmin']);

      // Pastikan akses ditolak
      expect(result).toBeNull();

      // Pastikan sesi dihapus
      expect(
        w.localStorage.getItem('currentUser')
      ).toBeNull();

      // Pastikan pesan flash dibuat
      const flash = JSON.parse(
        w.sessionStorage.getItem('flash')
      );

      expect(flash.msg).toBe(
        'Silakan login terlebih dahulu.'
      );

      expect(flash.ok).toBe(false);
    });


    test('menolak akses ketika sesi sudah kedaluwarsa', () => {

      // Login sebagai SuperAdmin
      const login = w.handleLogin(
        'superadmin@bizmart.com',
        'Password123'
      );

      expect(login.success).toBe(true);

      // Ambil data sesi
      const session = JSON.parse(
        w.localStorage.getItem('currentUser')
      );

      // Buat sesi kedaluwarsa
      session.lastActive = 1;

      w.localStorage.setItem(
        'currentUser',
        JSON.stringify(session)
      );

      // Panggil requireAuth
      const result = w.__testRequireAuth(['superadmin']);

      // Pastikan akses ditolak
      expect(result).toBeNull();

      // Pastikan sesi dihapus
      expect(
        w.localStorage.getItem('currentUser')
      ).toBeNull();

      // Pastikan pesan sesi kedaluwarsa dibuat
      const flash = JSON.parse(
        w.sessionStorage.getItem('flash')
      );

      expect(flash.msg).toContain(
        'Sesi Anda berakhir'
      );

      expect(flash.ok).toBe(false);
    });

  });


  // ==========================================
  // WHITE BOX TAMBAHAN - LAPORAN DAN BACKUP
  // ==========================================

  
  // ==========================================
  // TAMBAHAN COVERAGE - LOGOUT
  // ==========================================

  describe('Tambahan Coverage - Logout', () => {

    test('berhasil logout ketika konfirmasi disetujui', () => {
      w.handleLogin('superadmin@bizmart.com', 'Password123');
      w.confirm = jest.fn(() => true);

      w.__testLogout(true);

      expect(w.localStorage.getItem('currentUser')).toBeNull();
      expect(w.sessionStorage.getItem('flash')).toContain('Anda berhasil logout.');
    });

    test('membatalkan logout ketika konfirmasi ditolak', () => {
      w.handleLogin('superadmin@bizmart.com', 'Password123');
      w.confirm = jest.fn(() => false);

      const sessionBefore = w.localStorage.getItem('currentUser');

      w.__testLogout(true);

      expect(w.localStorage.getItem('currentUser')).toBe(sessionBefore);
    });

    test('berhasil logout tanpa konfirmasi', () => {
      w.handleLogin('superadmin@bizmart.com', 'Password123');
      w.confirm = jest.fn();

      w.__testLogout(false);

      expect(w.confirm).not.toHaveBeenCalled();
      expect(w.localStorage.getItem('currentUser')).toBeNull();
    });

    test('logout ketika tidak ada pengguna login', () => {
      w.confirm = jest.fn(() => true);

      w.__testLogout(true);

      expect(w.localStorage.getItem('currentUser')).toBeNull();
    });

  });

  describe('Tambahan Coverage - Laporan Pendapatan', () => {
    test('menolak laporan tanggal tanpa tanggal awal atau akhir', () => {
      expect(w.revenueReport({
        mode: 'tanggal',
        from: '',
        to: ''
      })).toHaveProperty('error');
    });

    test('menolak tanggal awal yang lebih besar dari tanggal akhir', () => {
      expect(w.revenueReport({
        mode: 'tanggal',
        from: '2026-11-27',
        to: '2026-11-20'
      })).toHaveProperty('error');
    });

    test('menghasilkan laporan pendapatan harian', () => {
      const result = w.revenueReport({
        mode: 'tanggal',
        from: '2026-01-01',
        to: '2026-01-01'
      });

      expect(result).toHaveProperty('buckets');
      expect(result).toHaveProperty('total');
      expect(result).toHaveProperty('count');
      expect(result.unit).toBe('jam');
      expect(result.buckets).toHaveLength(24);
    });

    test('menghasilkan laporan pendapatan bulanan', () => {
      const result = w.revenueReport({
        mode: 'bulan',
        month: '2026-01'
      });

      expect(result.unit).toBe('hari');
      expect(result.title).toBe('Januari 2026');
      expect(result.buckets).toHaveLength(31);
    });

    test('menolak format bulan yang tidak valid', () => {
      expect(w.revenueReport({
        mode: 'bulan',
        month: '2026-1'
      })).toHaveProperty('error');
    });

    test('menghasilkan laporan pendapatan tahunan', () => {
      const result = w.revenueReport({
        mode: 'tahun',
        year: '2026'
      });

      expect(result.unit).toBe('bulan');
      expect(result.buckets).toHaveLength(12);
    });

    test('menolak tahun kosong atau nol', () => {
      expect(w.revenueReport({
        mode: 'tahun',
        year: '0'
      })).toHaveProperty('error');
    });

    test('memformat angka pendapatan sesuai satuan', () => {
      expect(w.compactRp(500)).toBe('500');
      expect(w.compactRp(1500)).toContain('rb');
      expect(w.compactRp(1500000)).toContain('jt');
      expect(w.compactRp(1500000000)).toContain('M');
    });
  });

  describe('Tambahan Coverage - Grafik Pendapatan', () => {
    test('menampilkan pesan jika tidak ada pendapatan', () => {
      const el = w.document.createElement('div');

      w.barChart(el, [
        { revenue: 0, label: 'Jan', orders: 0 }
      ]);

      expect(el.innerHTML).toContain(
        'Belum ada pendapatan'
      );
    });

    test('menghasilkan grafik jika terdapat pendapatan', () => {
      const el = w.document.createElement('div');

      w.barChart(el, [
        { revenue: 100000, label: 'Jan', orders: 2 },
        { revenue: 200000, label: 'Feb', orders: 3 }
      ]);

      expect(el.innerHTML).toContain('<svg');
      expect(el.innerHTML).toContain('<rect');
      expect(el.innerHTML).toContain('Grafik pendapatan');
    });
  });


  // ==========================================
  // TAMBAHAN COVERAGE - BACKUP DAN RESET
  // ==========================================

  describe('Tambahan Coverage - Backup dan Reset', () => {

    test('menolak file backup dengan format JSON tidak valid', () => {
      const result = w.importBackup('{json tidak valid}');

      expect(result.success).toBe(false);
    });

    test('menolak struktur backup yang tidak sesuai', () => {
      expect(w.importBackup(JSON.stringify({
        users: {},
        products: []
      }))).toMatchObject({
        success: false,
        msg: 'Format backup tidak dikenali.'
      });
    });

    test('berhasil mengimpor backup tanpa dataVersion', () => {
      const backup = {
        users: [],
        products: [],
        categories: [],
        orders: []
      };

      const result = w.importBackup(JSON.stringify(backup));

      expect(result.success).toBe(true);
      expect(w.localStorage.getItem('dataVersion')).toBe('2');
    });

    test('berhasil mengimpor backup dengan dataVersion', () => {
      const backup = {
        users: [],
        products: [],
        dataVersion: 2
      };

      expect(
        w.importBackup(JSON.stringify(backup)).success
      ).toBe(true);

      expect(w.localStorage.getItem('dataVersion')).toBe('2');
    });

    test('berhasil mengekspor backup', () => {
      w.URL.createObjectURL = jest.fn(() => 'blob:http://localhost/backup');
      w.URL.revokeObjectURL = jest.fn();

      const clickMock = jest.fn();
      const originalCreateElement = w.document.createElement.bind(w.document);

      jest.spyOn(w.document, 'createElement').mockImplementation((tag) => {
        const element = originalCreateElement(tag);

        if (tag.toLowerCase() === 'a') {
          element.click = clickMock;
        }

        return element;
      });

      expect(() => w.exportBackup()).not.toThrow();
      expect(w.URL.createObjectURL).toHaveBeenCalled();
      expect(clickMock).toHaveBeenCalled();

      jest.restoreAllMocks();
    });

    test('berhasil mereset data demo', () => {
      w.localStorage.setItem('cart_3', JSON.stringify([
        { productId: 101, qty: 1 }
      ]));

      w.localStorage.setItem('resets', '1');

      w.resetDemoData();

      expect(w.localStorage.getItem('cart_3')).toBeNull();
      expect(w.localStorage.getItem('resets')).toBeNull();

      expect(
        JSON.parse(w.localStorage.getItem('users'))
      ).toHaveLength(6);

      expect(
        JSON.parse(w.localStorage.getItem('products'))
      ).toHaveLength(8);
    });

  });


  // ==========================================
  // TAMBAHAN COVERAGE - BADGE
  // ==========================================

  describe('Tambahan Coverage - Badge', () => {

    test.each([
      ['Approved', 'ok', 'Disetujui'],
      ['Pending', 'wait', 'Menunggu'],
      ['Rejected', 'off', 'Ditolak'],
      ['Suspended', 'off', 'Ditangguhkan'],
      ['Unknown', 'wait', 'Unknown']
    ])('menampilkan badge status %s', (status, css, label) => {
      const result = w.__testBadge(status);

      expect(result).toContain(`badge ${css}`);
      expect(result).toContain(label);
    });

    test('menampilkan badge status pesanan', () => {
      const result = w.__testOrderBadge('Baru');

      expect(result).toContain('badge st-');
      expect(result).toContain('Baru');
    });

    test('menampilkan badge untuk status pesanan tidak dikenal', () => {
      const result = w.__testOrderBadge('Unknown');

      expect(result).toContain('Unknown');
    });

  });


  // ==========================================
  // TAMBAHAN COVERAGE - PESAN DAN NOTIFIKASI
  // ==========================================

  describe('Tambahan Coverage - Pesan dan Notifikasi', () => {

    test('menampilkan pesan sukses', () => {
      const el = w.document.createElement('div');
      el.id = 'messageBox';
      w.document.body.appendChild(el);

      w.__testShowMsg('messageBox', 'Berhasil disimpan', true);

      expect(el.innerText).toBe('Berhasil disimpan');
      expect(el.className).toBe('alert success');
      expect(el._t).toBeDefined();
    });

    test('menampilkan pesan gagal', () => {
      const el = w.document.createElement('div');
      el.id = 'messageBox';
      w.document.body.appendChild(el);

      w.__testShowMsg('messageBox', 'Terjadi kesalahan', false);

      expect(el.innerText).toBe('Terjadi kesalahan');
      expect(el.className).toBe('alert danger');
    });

    test('membuat toast ketika elemen toastBox belum tersedia', () => {
      w.__testToast('Berhasil ditambahkan', true);

      const box = w.document.getElementById('toastBox');

      expect(box).not.toBeNull();
      expect(box.getAttribute('role')).toBe('status');
      expect(box.textContent).toContain('Berhasil ditambahkan');
      expect(box.firstElementChild.className).toBe('toast ok');
    });

    test('menampilkan toast gagal', () => {
      w.__testToast('Gagal menyimpan data', false);

      const box = w.document.getElementById('toastBox');

      expect(box).not.toBeNull();
      expect(box.textContent).toContain('Gagal menyimpan data');
      expect(box.firstElementChild.className).toBe('toast no');
    });

    test('menggunakan toastBox yang sudah tersedia', () => {
      const box = w.document.createElement('div');
      box.id = 'toastBox';
      w.document.body.appendChild(box);

      w.__testToast('Pesan kedua', true);

      expect(w.document.querySelectorAll('#toastBox').length).toBe(1);
      expect(box.textContent).toContain('Pesan kedua');
    });

    test('notify mengembalikan true untuk operasi berhasil', () => {
      const result = w.__testNotify({
        success: true,
        msg: 'Operasi berhasil'
      });

      expect(result).toBe(true);
      expect(
        w.document.getElementById('toastBox').textContent
      ).toContain('Operasi berhasil');
    });

    test('notify mengembalikan false untuk operasi gagal', () => {
      const result = w.__testNotify({
        success: false,
        msg: 'Operasi gagal'
      });

      expect(result).toBe(false);
      expect(
        w.document.getElementById('toastBox').textContent
      ).toContain('Operasi gagal');
    });

  });


  // ==========================================
  // TAMBAHAN COVERAGE - VALIDASI
  // ==========================================

  describe('Tambahan Coverage - Validasi Tambahan', () => {

    test('menerima nama kategori yang valid', () => {
      expect(w.__testValidateCategoryName('Elektronik')).toBeNull();
      expect(w.__testValidateCategoryName('Makanan & Minuman')).toBeNull();
      expect(w.__testValidateCategoryName('Fashion-2026')).toBeNull();
    });

    test('menolak nama kategori kurang dari 3 karakter', () => {
      expect(w.__testValidateCategoryName('AB'))
        .toBe('Nama kategori harus berisi 3 - 30 karakter.');
    });

    test('menolak nama kategori lebih dari 30 karakter', () => {
      expect(w.__testValidateCategoryName('A'.repeat(31)))
        .toBe('Nama kategori harus berisi 3 - 30 karakter.');
    });

    test('menolak karakter nama kategori yang tidak diizinkan', () => {
      expect(w.__testValidateCategoryName('Kategori@'))
        .toBe('Nama kategori hanya boleh huruf, angka, spasi, &, / dan -.');
    });

    test('menangani nama kategori kosong atau null', () => {
      expect(w.__testValidateCategoryName('')).not.toBeNull();
      expect(w.__testValidateCategoryName(null)).not.toBeNull();
    });

    test('menerima alamat dengan panjang valid', () => {
      expect(w.__testValidateAddress('Jl. Merdeka No. 10')).toBeNull();
    });

    test('menolak alamat kurang dari 10 karakter', () => {
      expect(w.__testValidateAddress('Jalan'))
        .toBe('Alamat harus berisi 10 - 200 karakter.');
    });

    test('menolak alamat lebih dari 200 karakter', () => {
      expect(w.__testValidateAddress('A'.repeat(201)))
        .toBe('Alamat harus berisi 10 - 200 karakter.');
    });

    test('menerima nomor HP dengan format valid', () => {
      expect(w.__testValidatePhone('081234567890')).toBeNull();
      expect(w.__testValidatePhone('0812345678')).toBeNull();
    });

    test('menolak nomor HP dengan awalan selain 08', () => {
      expect(w.__testValidatePhone('071234567890')).not.toBeNull();
    });

    test('menolak nomor HP dengan jumlah digit tidak valid', () => {
      expect(w.__testValidatePhone('081234567')).not.toBeNull();
      expect(w.__testValidatePhone('081234567890123')).not.toBeNull();
    });

    test('menolak nomor HP yang mengandung huruf', () => {
      expect(w.__testValidatePhone('08123abc890')).not.toBeNull();
    });

  });

  // ==========================================
  // TAMBAHAN COVERAGE - VALIDASI INPUT
  // ==========================================

  describe('Tambahan Coverage - Validasi Input', () => {
    test('memvalidasi nama dan password pada batas serta format yang valid', () => {
      expect(w.validateName('  Nama Valid  ')).toBeNull();
      expect(w.validateName('')).toContain('3 - 50');
      expect(w.validateName('A'.repeat(51))).toContain('3 - 50');
      expect(w.validateName('Nama123')).toContain('huruf dan spasi');

      expect(w.validatePassword('Password123')).toBeNull();
      expect(w.validatePassword('')).toContain('8 - 20');
      expect(w.validatePassword('short1')).toContain('8 - 20');
      expect(w.validatePassword('A'.repeat(21) + '1')).toContain('8 - 20');
      expect(w.validatePassword('password')).toContain('huruf dan angka');
      expect(w.validatePassword('Password1!')).toContain('huruf dan angka');
    });

    test('memvalidasi harga, stok, dan seluruh aturan data produk', () => {
      expect(w.validatePrice('1000')).toBeNull();
      expect(w.validatePrice('')).toContain('angka');
      expect(w.validatePrice('bukan angka')).toContain('angka');
      expect(w.validatePrice(999)).toContain('Rp1.000');
      expect(w.validatePrice(100000001)).toContain('Rp100.000.000');

      expect(w.validateStock('1')).toBeNull();
      expect(w.validateStock('')).toContain('angka bulat');
      expect(w.validateStock(1.5)).toContain('angka bulat');
      expect(w.validateStock(0)).toContain('1 sampai 9.999');
      expect(w.validateStock(10000)).toContain('1 sampai 9.999');

      const validProduct = {
        name: 'Produk Baru',
        category: 'Makanan',
        price: 1000,
        stock: 1,
        desc: ''
      };
      expect(w.validateProduct({ ...validProduct, name: '' })).toContain('wajib diisi');
      expect(w.validateProduct({ ...validProduct, category: '' })).toContain('wajib diisi');
      expect(w.validateProduct({ ...validProduct, name: 'P'.repeat(101) })).toContain('maksimal 100');
      expect(w.validateProduct({ ...validProduct, category: 'Tidak Ada' })).toContain('Kategori tidak valid');
      expect(w.validateProduct({ ...validProduct, desc: 'D'.repeat(201) })).toContain('maksimal 200');
      expect(w.validateProduct(validProduct)).toBeNull();
    });

    test('menambahkan produk memakai ikon default dan menolak data produk invalid', () => {
      expect(w.saveProduct({
        name: '  Produk Minimal  ',
        category: 'Makanan',
        price: '1000',
        stock: '1',
        icon: ' ',
        desc: ' deskripsi '
      })).toMatchObject({ success: true });

      const products = JSON.parse(w.localStorage.getItem('products'));
      const product = products.find(p => p.name === 'Produk Minimal');
      expect(product).toMatchObject({
        icon: '📦',
        desc: 'deskripsi',
        price: 1000,
        stock: 1,
        isArchived: false
      });

      expect(w.saveProduct({
        name: 'Produk Harga Invalid',
        category: 'Makanan',
        price: 'x',
        stock: 2
      }).success).toBe(false);
      expect(w.saveProduct({
        name: 'Produk Stok Invalid',
        category: 'Makanan',
        price: 1000,
        stock: 1.5
      }).success).toBe(false);
    });
  });

  // ==========================================
  // TAMBAHAN COVERAGE - RESET PASSWORD
  // ==========================================

  describe('Tambahan Coverage - Reset Password', () => {
    test('menolak kode reset yang tidak ditemukan dan kedaluwarsa', () => {
      expect(w.confirmPasswordReset(
        'umkm@bizmart.com',
        '123456',
        'Password456',
        'Password456'
      )).toMatchObject({ success: false, msg: expect.stringContaining('tidak ditemukan') });

      const request = w.requestPasswordReset('umkm@bizmart.com');
      const resets = JSON.parse(w.localStorage.getItem('resets'));
      resets[0].expiresAt = Date.now() - 1;
      w.localStorage.setItem('resets', JSON.stringify(resets));

      expect(w.confirmPasswordReset(
        'umkm@bizmart.com',
        request.code,
        'Password456',
        'Password456'
      )).toMatchObject({ success: false, msg: expect.stringContaining('kedaluwarsa') });
      expect(JSON.parse(w.localStorage.getItem('resets'))).toHaveLength(0);
    });

    test('menghapus permintaan reset setelah lima kode salah', () => {
      w.requestPasswordReset('umkm@bizmart.com');

      let result;
      for (let attempt = 0; attempt < 5; attempt++) {
        result = w.confirmPasswordReset(
          'umkm@bizmart.com',
          'wrong-code',
          'Password456',
          'Password456'
        );
      }

      expect(result).toMatchObject({
        success: false,
        msg: expect.stringContaining('Terlalu banyak')
      });
      expect(JSON.parse(w.localStorage.getItem('resets'))).toHaveLength(0);
    });

    test('menolak password baru yang tidak valid dan mempertahankan kode untuk percobaan ulang', () => {
      const request = w.requestPasswordReset('umkm@bizmart.com');

      expect(w.confirmPasswordReset(
        'umkm@bizmart.com',
        request.code,
        'short',
        'short'
      ).msg).toContain('8 - 20');
      expect(JSON.parse(w.localStorage.getItem('resets'))).toHaveLength(1);

      expect(w.confirmPasswordReset(
        'umkm@bizmart.com',
        request.code,
        'Password456',
        'Password789'
      ).msg).toContain('Konfirmasi password');
      expect(JSON.parse(w.localStorage.getItem('resets'))).toHaveLength(1);

      expect(w.confirmPasswordReset(
        'umkm@bizmart.com',
        request.code,
        'Password456',
        'Password456'
      ).success).toBe(true);
      expect(JSON.parse(w.localStorage.getItem('resets'))).toHaveLength(0);
    });
  });

  // ==========================================
  // TAMBAHAN COVERAGE - PROFIL DAN PASSWORD
  // ==========================================

  describe('Tambahan Coverage - Profil dan Password', () => {
    test('menolak perubahan profil dan password tanpa sesi valid', () => {
      expect(w.updateOwnProfile('Nama Valid').msg).toContain('Sesi tidak valid');
      expect(w.changeOwnPassword('Password123', 'Password456', 'Password456').msg)
        .toContain('Sesi tidak valid');
    });

    test('mengubah profil dan menangani seluruh validasi ganti password', () => {
      expect(w.handleLogin('umkm@bizmart.com', 'Password123').success).toBe(true);
      const userEl = w.document.createElement('span');
      userEl.className = 'js-user';
      w.document.body.appendChild(userEl);

      expect(w.updateOwnProfile(' Nama Baru UMKM ')).toMatchObject({ success: true });
      expect(userEl.innerText).toBe('Nama Baru UMKM');
      expect(JSON.parse(w.localStorage.getItem('currentUser')).name).toBe('Nama Baru UMKM');
      expect(w.updateOwnProfile('A').success).toBe(false);

      expect(w.changeOwnPassword('', 'Password456', 'Password456').msg)
        .toContain('Password lama wajib');
      expect(w.changeOwnPassword('Salah123', 'Password456', 'Password456').msg)
        .toContain('Password lama salah');
      expect(w.changeOwnPassword('Password123', 'short', 'short').msg)
        .toContain('8 - 20');
      expect(w.changeOwnPassword('Password123', 'Password123', 'Password123').msg)
        .toContain('tidak boleh sama');
      expect(w.changeOwnPassword('Password123', 'Password456', 'Password789').msg)
        .toContain('Konfirmasi password');

      expect(w.changeOwnPassword(
        'Password123',
        'Password456',
        'Password456'
      )).toMatchObject({ success: true });
      expect(w.handleLogin('umkm@bizmart.com', 'Password456').success).toBe(true);
    });

    test('mountProfile menghubungkan form profil, checkbox, dan form ganti password', () => {
      expect(w.handleLogin('superadmin@bizmart.com', 'Password123').success).toBe(true);
      const root = w.document.createElement('section');
      root.id = 'profile';
      w.document.body.appendChild(root);

      w.mountProfile('profile');
      expect(root.querySelector('#pfName').value).toBe('Super Admin Pusat');
      expect(root.querySelector('input[disabled]').value).toBe('superadmin@bizmart.com');

      const show = root.querySelector('#pwShow');
      show.checked = true;
      show.dispatchEvent(new w.Event('change'));
      expect(root.querySelector('#pwOld').type).toBe('text');
      show.checked = false;
      show.dispatchEvent(new w.Event('change'));
      expect(root.querySelector('#pwOld').type).toBe('password');

      root.querySelector('#pfName').value = 'Nama Profil Baru';
      root.querySelector('#pfForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
      expect(JSON.parse(w.localStorage.getItem('currentUser')).name).toBe('Nama Profil Baru');

      root.querySelector('#pwOld').value = 'Password123';
      root.querySelector('#pwNew').value = 'Profile456';
      root.querySelector('#pwNew2').value = 'Profile456';
      root.querySelector('#pwForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
      expect(root.querySelector('#pwOld').value).toBe('');
      expect(w.handleLogin('superadmin@bizmart.com', 'Profile456').success).toBe(true);
    });
  });

  // ==========================================
  // TAMBAHAN COVERAGE - USER DAN KATEGORI
  // ==========================================

  describe('Tambahan Coverage - Hak Akses dan Kategori', () => {
    test('menerapkan hierarki hak akses SuperAdmin, Admin, dan UMKM', () => {
      const users = JSON.parse(w.localStorage.getItem('users'));
      const byEmail = email => users.find(user => user.email === email);
      const superadmin = byEmail('superadmin@bizmart.com');
      const admin = byEmail('admin@bizmart.com');
      const umkm = byEmail('umkm@bizmart.com');

      expect(w.canManage(null, umkm)).toBe(false);
      expect(w.canManage(superadmin, superadmin)).toBe(false);
      expect(w.canManage(superadmin, admin)).toBe(true);
      expect(w.canManage(superadmin, umkm)).toBe(true);
      expect(w.canManage(admin, umkm)).toBe(true);
      expect(w.canManage(admin, superadmin)).toBe(false);
      expect(w.canManage(umkm, umkm)).toBe(false);

      expect(w.handleLogin('admin@bizmart.com', 'Password123').success).toBe(true);
      expect(w.createUser({
        name: 'Admin Tidak Diizinkan',
        email: 'admin-baru@example.com',
        password: 'Password123',
        role: 'admin'
      }).success).toBe(false);
      expect(w.createUser({
        name: 'UMKM Baru',
        email: 'umkm-baru@example.com',
        password: 'Password123',
        role: 'umkm'
      }).success).toBe(true);
    });

    test('menolak operasi manajemen pengguna untuk target atau data tidak valid', () => {
      expect(w.updateUserName(999999, 'Nama Baru').success).toBe(false);
      expect(w.resetUserPassword(999999).success).toBe(false);
      expect(w.deleteUser(999999).success).toBe(false);
      expect(w.setUserStatus(999999, 'Approved').success).toBe(false);

      expect(w.handleLogin('superadmin@bizmart.com', 'Password123').success).toBe(true);
      const target = JSON.parse(w.localStorage.getItem('users'))
        .find(user => user.email === 'umkm.pending@bizmart.com');
      expect(w.approveUser(target.id)).toMatchObject({ success: true });
      expect(JSON.parse(w.localStorage.getItem('users'))
        .find(user => user.id === target.id).status).toBe('Approved');
      expect(w.updateUserName(target.id, 'A').success).toBe(false);

      w.localStorage.setItem('cart_' + target.id, JSON.stringify([{ productId: 101, qty: 1 }]));
      expect(w.deleteUser(target.id).success).toBe(true);
      expect(w.localStorage.getItem('cart_' + target.id)).toBeNull();
    });

    test('menambah, mengganti, dan menghapus kategori dengan sinkronisasi produk', () => {
      expect(w.addCategory('X')).toMatchObject({ success: false });
      expect(w.addCategory('mAkAnAn').msg).toContain('sudah ada');
      expect(w.addCategory(' Kategori Uji ')).toMatchObject({ success: true });

      let categories = JSON.parse(w.localStorage.getItem('categories'));
      const category = categories.find(item => item.name === 'Kategori Uji');
      expect(category).toBeDefined();
      expect(w.renameCategory(999999, 'Nama Lain').msg).toContain('tidak ditemukan');
      expect(w.renameCategory(category.id, 'Makanan').msg).toContain('sudah ada');

      w.saveProduct({
        name: 'Produk Kategori Uji',
        category: 'Kategori Uji',
        price: 1000,
        stock: 1
      });
      expect(w.renameCategory(category.id, 'Kategori Baru')).toMatchObject({ success: true });
      expect(JSON.parse(w.localStorage.getItem('products'))
        .find(item => item.name === 'Produk Kategori Uji').category).toBe('Kategori Baru');
      expect(w.deleteCategory(category.id).msg).toContain('masih dipakai');

      const unused = w.addCategory('Kategori Kosong');
      const unusedCategory = JSON.parse(w.localStorage.getItem('categories'))
        .find(item => item.name === 'Kategori Kosong');
      expect(unused.success).toBe(true);
      expect(w.deleteCategory(unusedCategory.id)).toMatchObject({ success: true });
      expect(w.deleteCategory(unusedCategory.id).msg).toContain('tidak ditemukan');
    });
  });

  describe('Tambahan Coverage - Aktivitas Sesi dan Produk Terjual', () => {
    test('memperbarui sesi melalui klik, interval, dan pageshow tersimpan', () => {
      expect(w.handleLogin('superadmin@bizmart.com', 'Password123').success).toBe(true);
      const user = w.document.createElement('span');
      user.className = 'js-user';
      const role = w.document.createElement('span');
      role.className = 'js-role';
      w.document.body.append(user, role);

      let now = Date.now();
      w.Date.now = () => now;
      const intervals = [];
      w.setInterval = callback => {
        intervals.push(callback);
        return intervals.length;
      };

      expect(w.__testRequireAuth(['superadmin']).name).toBe('Super Admin Pusat');
      expect(user.innerText).toBe('Super Admin Pusat');
      expect(role.innerText).toBe('SuperAdmin');

      now += 10001;
      w.document.dispatchEvent(new w.Event('click'));
      expect(JSON.parse(w.localStorage.getItem('currentUser')).lastActive).toBe(now);
      intervals[0]();
      expect(user.innerText).toBe('Super Admin Pusat');

      const pageshow = new w.Event('pageshow');
      Object.defineProperty(pageshow, 'persisted', { value: true });
      w.dispatchEvent(pageshow);
      expect(JSON.parse(w.localStorage.getItem('currentUser')).lastActive).toBe(now);

      w.localStorage.removeItem('currentUser');
      now += 10001;
      w.document.dispatchEvent(new w.Event('click'));
      expect(w.localStorage.getItem('currentUser')).toBeNull();
    });

    test('menghitung unit produk hanya dari pesanan selesai', () => {
      const orders = JSON.parse(w.localStorage.getItem('orders'));
      const expected = orders
        .filter(order => order.status === 'Selesai')
        .reduce((sum, order) => sum + order.items
          .filter(item => item.productId === 101)
          .reduce((quantity, item) => quantity + item.qty, 0), 0);

      expect(w.__testProductSold(101)).toBe(expected);
      w.localStorage.setItem('orders', JSON.stringify([]));
      expect(w.__testProductSold(101)).toBe(0);
    });
  });

  // ==========================================
  // TAMBAHAN COVERAGE - VOUCHER, KERANJANG, PESANAN
  // ==========================================

  describe('Tambahan Coverage - Voucher dan Penyimpanan', () => {
    const voucher = overrides => ({
      code: 'TEST2026',
      type: 'percent',
      value: 10,
      minSpend: 0,
      quota: 10,
      expiry: '2099-12-31',
      ...overrides
    });

    test('menolak variasi input voucher invalid dan perubahan kuota yang tidak sah', () => {
      expect(w.saveVoucher(voucher({ type: 'lainnya' })).msg).toContain('Tipe voucher');
      expect(w.saveVoucher(voucher({ type: 'percent', value: 1.5 })).msg).toContain('bilangan bulat');
      expect(w.saveVoucher(voucher({ type: 'nominal', value: 999 })).msg).toContain('Rp1.000');
      expect(w.saveVoucher(voucher({ type: 'nominal', value: 1000001 })).msg).toContain('Rp1.000.000');
      expect(w.saveVoucher(voucher({ minSpend: -1 })).msg).toContain('Minimal belanja');
      expect(w.saveVoucher(voucher({ minSpend: 100000001 })).msg).toContain('Minimal belanja');
      expect(w.saveVoucher(voucher({ quota: 10000 })).msg).toContain('Kuota');
      expect(w.saveVoucher(voucher({ expiry: '' })).msg).toContain('wajib diisi');
      expect(w.saveVoucher(voucher({ expiry: '2000-01-01' })).msg).toContain('masa lalu');
      expect(w.saveVoucher(voucher({ code: 'HEMAT10' })).msg).toContain('sudah dipakai');
      expect(w.saveVoucher(voucher({ type: 'nominal', value: 2500 })).success).toBe(true);

      expect(w.saveVoucher(voucher({ code: 'UNUSED99' }), 999999).msg)
        .toContain('tidak ditemukan');
      const usedVoucher = JSON.parse(w.localStorage.getItem('vouchers'));
      usedVoucher.find(item => item.id === 1).used = 2;
      w.localStorage.setItem('vouchers', JSON.stringify(usedVoucher));
      expect(w.saveVoucher(voucher({ code: 'HEMAT10', quota: 1 }), 1).msg)
        .toContain('di bawah jumlah pemakaian');
      expect(w.saveVoucher(voucher({
        code: 'HEMAT10',
        quota: 5,
        expiry: '2000-01-01'
      }), 1)).toMatchObject({ success: true });

      const vouchers = JSON.parse(w.localStorage.getItem('vouchers'));
      expect(vouchers.find(item => item.id === 1)).toMatchObject({
        code: 'HEMAT10',
        quota: 5,
        used: 2,
        expiry: '2000-01-01'
      });
    });

    test('checkVoucher menolak voucher kedaluwarsa dan kuota habis', () => {
      const vouchers = JSON.parse(w.localStorage.getItem('vouchers'));
      vouchers[0].expiry = '2000-01-01';
      w.localStorage.setItem('vouchers', JSON.stringify(vouchers));
      expect(w.checkVoucher(vouchers[0].code, 100000).msg).toContain('kedaluwarsa');

      vouchers[0].expiry = '2099-12-31';
      vouchers[0].used = vouchers[0].quota;
      w.localStorage.setItem('vouchers', JSON.stringify(vouchers));
      expect(w.checkVoucher(vouchers[0].code, 100000).msg).toContain('Kuota');
    });
  });

  describe('Tambahan Coverage - Keranjang dan Pemesanan', () => {
    const orderForm = overrides => ({
      address: 'Jl. Merdeka No. 10',
      phone: '081234567890',
      shipping: 'hemat',
      payment: 'COD (Bayar di Tempat)',
      ...overrides
    });

    test('mengatur kuantitas keranjang dan menolak produk yang tidak tersedia', () => {
      expect(w.addToCart(3, 999999).success).toBe(false);
      expect(w.addToCart(3, 102).success).toBe(false);
      expect(w.addToCart(3, 101).success).toBe(true);
      expect(w.addToCart(3, 101).success).toBe(true);
      expect(JSON.parse(w.localStorage.getItem('cart_3'))[0].qty).toBe(2);

      expect(w.cartSetQty(3, 101, 51).success).toBe(false);
      expect(w.cartSetQty(3, 999999, 1).msg).toContain('tidak ditemukan');
      expect(w.cartSetQty(3, 101, 4).success).toBe(true);
      expect(JSON.parse(w.localStorage.getItem('cart_3'))[0].qty).toBe(4);
      expect(w.cartSetQty(3, 101, 0).success).toBe(true);
      expect(JSON.parse(w.localStorage.getItem('cart_3'))).toHaveLength(0);
    });

    test('menolak pemesanan untuk data akun, keranjang, pengiriman, dan barang invalid', () => {
      expect(w.placeOrder(999999, orderForm()).msg).toContain('Sesi tidak valid');
      expect(w.placeOrder(3, orderForm()).msg).toContain('Keranjang masih kosong');

      w.localStorage.setItem('cart_3', JSON.stringify([{ productId: 101, qty: 1 }]));
      expect(w.placeOrder(3, orderForm({ address: 'Jalan' })).msg).toContain('Alamat');
      expect(w.placeOrder(3, orderForm({ phone: '123' })).msg).toContain('Nomor HP');
      expect(w.placeOrder(3, orderForm({ shipping: 'udara' })).msg).toContain('pengiriman');
      expect(w.placeOrder(3, orderForm({ payment: 'Tunai' })).msg).toContain('pembayaran');

      w.localStorage.setItem('cart_3', JSON.stringify([{ productId: 999999, qty: 1 }]));
      expect(w.placeOrder(3, orderForm()).msg).toContain('sudah tidak tersedia');
      w.localStorage.setItem('cart_3', JSON.stringify([{ productId: 102, qty: 1 }]));
      expect(w.placeOrder(3, orderForm()).msg).toContain('sudah tidak tersedia');
      w.localStorage.setItem('cart_3', JSON.stringify([{ productId: 104, qty: 4 }]));
      expect(w.placeOrder(3, orderForm()).msg).toContain('tersisa 3');
      w.localStorage.setItem('cart_3', JSON.stringify([{ productId: 101, qty: 1 }]));
      expect(w.placeOrder(3, orderForm({ voucher: 'TIDAKADA' })).msg)
        .toContain('tidak ditemukan');
    });

    test('membuat pesanan dan memperbarui stok, voucher, serta keranjang', () => {
      expect(w.saveVoucher({
        code: 'ORDER10',
        type: 'percent',
        value: 10,
        minSpend: 0,
        quota: 2,
        expiry: '2099-12-31'
      }).success).toBe(true);
      w.localStorage.setItem('cart_3', JSON.stringify([{ productId: 101, qty: 2 }]));

      const result = w.placeOrder(3, orderForm({ voucher: 'order10' }));
      expect(result.success).toBe(true);
      expect(result.order).toMatchObject({
        userId: 3,
        status: 'Baru',
        subtotal: 30000,
        discount: 3000,
        voucherCode: 'ORDER10',
        total: 34000
      });
      expect(result.order.history[0].status).toBe('Baru');
      expect(JSON.parse(w.localStorage.getItem('cart_3'))).toEqual([]);
      expect(JSON.parse(w.localStorage.getItem('products'))
        .find(item => item.id === 101).stock).toBe(48);
      expect(JSON.parse(w.localStorage.getItem('vouchers'))
        .find(item => item.code === 'ORDER10').used).toBe(1);
    });
  });

  describe('Tambahan Coverage - Status Pesanan', () => {
    const createOrder = overrides => {
      w.localStorage.setItem('cart_3', JSON.stringify([{ productId: 101, qty: 1 }]));
      return w.placeOrder(3, {
        address: 'Jl. Merdeka No. 10',
        phone: '081234567890',
        shipping: 'reguler',
        payment: 'Transfer Bank',
        ...overrides
      }).order;
    };

    test('membatasi perubahan status pesanan berdasarkan sesi, peran, dan alur', () => {
      const order = createOrder();
      expect(w.setOrderStatus(order.id, 'Dikemas').msg).toContain('Sesi tidak valid');
      expect(w.handleLogin('umkm@bizmart.com', 'Password123').success).toBe(true);
      expect(w.setOrderStatus('tidak-ada', 'Dibatalkan').msg).toContain('tidak ditemukan');
      expect(w.setOrderStatus(order.id, 'Dikemas').msg).toContain('tidak bisa mengubah');
      expect(w.handleLogin('sarirasa@bizmart.com', 'Password123').success).toBe(true);
      expect(w.setOrderStatus(order.id, 'Dibatalkan').msg).toContain('tidak bisa mengubah');
      expect(w.handleLogin('superadmin@bizmart.com', 'Password123').success).toBe(true);
      expect(w.setOrderStatus(order.id, 'Dikemas').msg).toContain('tidak punya akses');
      expect(w.handleLogin('admin@bizmart.com', 'Password123').success).toBe(true);
      expect(w.setOrderStatus(order.id, 'Selesai').msg).toContain('Status tidak bisa diubah');
    });

    test('memproses alur Admin hingga selesai dan mencatat resi serta riwayat', () => {
      const order = createOrder();
      expect(w.handleLogin('admin@bizmart.com', 'Password123').success).toBe(true);

      expect(w.setOrderStatus(order.id, 'Dikemas', 'Pesanan disiapkan').success).toBe(true);
      expect(w.setOrderStatus(order.id, 'Dikirim').success).toBe(true);
      expect(w.setOrderStatus(order.id, 'Selesai').success).toBe(true);

      const saved = JSON.parse(w.localStorage.getItem('orders'))
        .find(item => item.id === order.id);
      expect(saved).toMatchObject({ status: 'Selesai' });
      expect(saved.resi).toMatch(/^BZM\d{6}$/);
      expect(saved.completedAt).toBeTruthy();
      expect(saved.history[1].note).toBe('Pesanan disiapkan');
      expect(saved.history.map(item => item.status)).toEqual([
        'Baru', 'Dikemas', 'Dikirim', 'Selesai'
      ]);
    });

    test('membolehkan pembeli membatalkan pesanan dan mengembalikan stok serta voucher', () => {
      expect(w.saveVoucher({
        code: 'CANCEL10',
        type: 'percent',
        value: 10,
        minSpend: 0,
        quota: 2,
        expiry: '2099-12-31'
      }).success).toBe(true);
      const order = createOrder({ voucher: 'CANCEL10' });
      expect(w.handleLogin('umkm@bizmart.com', 'Password123').success).toBe(true);

      expect(w.setOrderStatus(order.id, 'Dibatalkan', 'Berubah pikiran').success).toBe(true);
      const saved = JSON.parse(w.localStorage.getItem('orders'))
        .find(item => item.id === order.id);
      expect(saved.status).toBe('Dibatalkan');
      expect(saved.history[1].note).toBe('Berubah pikiran');
      expect(JSON.parse(w.localStorage.getItem('products'))
        .find(item => item.id === 101).stock).toBe(50);
      expect(JSON.parse(w.localStorage.getItem('vouchers'))
        .find(item => item.code === 'CANCEL10').used).toBe(0);
    });
  });

  // ==========================================
  // TAMBAHAN COVERAGE - TAB, TOAST, DAN CSV
  // ==========================================

  describe('Tambahan Coverage - Navigasi dan Ekspor', () => {
    test('memilih tab default dan merender tab saat hash berubah', () => {
      const home = w.document.createElement('section');
      home.dataset.panel = 'home';
      const profile = w.document.createElement('section');
      profile.dataset.panel = 'profile';
      const homeTab = w.document.createElement('button');
      homeTab.dataset.tab = 'home';
      const profileTab = w.document.createElement('button');
      profileTab.dataset.tab = 'profile';
      w.document.body.append(home, profile, homeTab, profileTab);
      w.document.body.classList.add('nav-open');
      w.location.hash = '#unknown';

      const renderHome = jest.fn();
      const renderProfile = jest.fn();
      w.initTabs({ home: renderHome, profile: renderProfile }, 'home');

      expect(home.hidden).toBe(false);
      expect(profile.hidden).toBe(true);
      expect(homeTab.classList.contains('active')).toBe(true);
      expect(w.document.body.classList.contains('nav-open')).toBe(false);
      expect(renderHome).toHaveBeenCalledTimes(1);

      w.location.hash = '#profile';
      w.dispatchEvent(new w.Event('hashchange'));
      expect(home.hidden).toBe(true);
      expect(profile.hidden).toBe(false);
      expect(profileTab.classList.contains('active')).toBe(true);
      expect(renderProfile).toHaveBeenCalledTimes(1);
    });

    test('menampilkan notifikasi jika renderer tab melempar error', () => {
      const consoleError = jest.spyOn(w.console, 'error').mockImplementation(() => {});
      w.initTabs({
        broken: () => { throw new Error('render gagal'); }
      }, 'broken');

      expect(consoleError).toHaveBeenCalled();
      expect(w.document.getElementById('toastBox').textContent)
        .toContain('Terjadi kesalahan saat memuat tab: render gagal');
      consoleError.mockRestore();
    });

    test('callback pesan dan toast memperbarui atau menghapus elemen setelah timeout', () => {
      const callbacks = [];
      w.setTimeout = (callback, delay) => {
        callbacks.push({ callback, delay });
        return callbacks.length;
      };
      w.clearTimeout = jest.fn();

      const message = w.document.createElement('div');
      message.id = 'timerMessage';
      w.document.body.appendChild(message);
      w.__testShowMsg('timerMessage', 'Sukses', true);
      expect(callbacks[0].delay).toBe(4000);
      callbacks[0].callback();
      expect(message.className).toBe('alert');

      w.__testShowMsg('timerMessage', 'Gagal', false);
      expect(w.clearTimeout).toHaveBeenCalled();
      expect(callbacks).toHaveLength(1);

      w.__testToast('Toast sukses', true);
      w.__testToast('Toast gagal', false);
      const box = w.document.getElementById('toastBox');
      expect(callbacks.slice(1).map(item => item.delay)).toEqual([3500, 6500]);
      callbacks[1].callback();
      callbacks[2].callback();
      expect(box.children).toHaveLength(0);
    });

    test('downloadCSV membuat file CSV ber-escape dan mengaktifkan tautan unduhan', async () => {
      let downloadedBlob;
      const click = jest.fn();
      const createElement = w.document.createElement.bind(w.document);
      jest.spyOn(w.document, 'createElement').mockImplementation(tag => {
        const element = createElement(tag);
        if (tag.toLowerCase() === 'a') element.click = click;
        return element;
      });
      w.URL.createObjectURL = jest.fn(blob => {
        downloadedBlob = blob;
        return 'blob:http://localhost/report';
      });

      w.downloadCSV('laporan.csv', [
        ['Nama', 'Catatan'],
        ['Toko; A', 'Ucapan "bagus"']
      ]);

      expect(w.URL.createObjectURL).toHaveBeenCalledTimes(1);
      expect(downloadedBlob.type).toBe('text/csv;charset=utf-8');
      expect(click).toHaveBeenCalledTimes(1);
      expect(w.document.querySelector('a[download="laporan.csv"]')).toBeNull();

      const buffer = await new Promise(resolve => {
        const reader = new w.FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsArrayBuffer(downloadedBlob);
      });
      expect(Array.from(new Uint8Array(buffer).slice(0, 3))).toEqual([0xEF, 0xBB, 0xBF]);

      const text = await new Promise(resolve => {
        const reader = new w.FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsText(downloadedBlob);
      });
      expect(text).toContain('"Toko; A";"Ucapan ""bagus"""');
    });
  });

});

