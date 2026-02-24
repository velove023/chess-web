/**
 * i18n.js — Beat The Engine Shared Internationalization
 * Supports: English (en), Indonesian (id)
 * Auto-detects from browser language, falls back to saved preference
 * Usage: include this script, then call I18n.init() or I18n.applyTo(element)
 */
(function(global) {
  'use strict';

  const TRANSLATIONS = {
    en: {
      // ── NAV ──
      nav_logo:       'Beat The Engine',
      nav_play:       '▶ Play',
      nav_dashboard:  'Dashboard',
      nav_login:      'Log in',
      nav_register:   'Get started',
      nav_signout:    'Sign out',
      nav_logout:     'Logout',
      nav_home:       'Home',
      nav_about:      'About',
      nav_privacy:    'Privacy',
      nav_terms:      'Terms',

      // ── HERO (index) ──
      hero_eyebrow:        'AI-powered chess platform',
      hero_h1_1:           'Play chess.',
      hero_h1_2:           'Measure',
      hero_h1_3:           'your skill.',
      hero_desc:           'Face off against Stockfish AI, earn a precise Performance Score based on move accuracy and time management, and compete on the weekly leaderboard.',
      hero_cta_primary:    "Start playing — it's free",
      hero_cta_secondary:  'I have an account',
      stat_time:           'Time controls',
      stat_games:          'Games to analyze',
      board_info_vs:       'You vs. Stockfish',
      board_info_sub:      'Blitz · 3+0',
      badge_ps:            'Performance Score',
      badge_quality:       'Quality',

      // ── HOW IT WORKS ──
      how_label:    'How it works',
      how_title:    'Three steps to better chess',
      how_desc:     'Create an account, play games, and get precise feedback on every move you make.',
      step1_num:    'STEP 01', step1_title: 'Create your account',       step1_desc: 'Register in seconds. Your game history, stats, and progress are saved to your personal dashboard.',
      step2_num:    'STEP 02', step2_title: 'Play against Stockfish',    step2_desc: "Choose bullet, blitz, or rapid. Play against the world's strongest open-source chess engine right in your browser.",
      step3_num:    'STEP 03', step3_title: 'Analyze & improve',         step3_desc: 'Review every game move-by-move with an eval bar, accuracy scores, and centipawn loss — just like Lichess.',

      // ── FEATURES ──
      feat_label: 'Features', feat_title: 'Everything you need to improve',
      feat1_title:'Performance Score System',  feat1_desc:'A weighted metric combining result, move accuracy (via centipawn loss), and time efficiency. Reflects your true chess skill.',
      feat2_title:'Move-by-Move Analysis',     feat2_desc:'Replay any game from your history with a real-time evaluation bar, move classification, and accuracy per move.',
      feat3_title:'Weekly Leaderboard',        feat3_desc:'Compete for the top 10 spots. Rankings reset every Monday. Pure chess skill — no quest inflation.',
      feat4_title:'Daily Quests',              feat4_desc:'Complete 3 games a day to earn your bonus. Build a consistent habit and track your daily progress over time.',
      feat5_title:'Personal Dashboard',        feat5_desc:'View your win/draw/loss breakdown, accuracy trends, total points, and full game history in one place.',
      feat6_title:'Anti-Cheat Protection',     feat6_desc:'Automated detection of suspicious patterns. Fair play for everyone — move timing, tab switching, and stat anomalies are flagged.',

      // ── LEADERBOARD ──
      lb_label:   'Leaderboard', lb_title: 'Compete weekly',
      lb_desc:    'Rankings are based purely on average Performance Score — your chess skill, unfiltered. The board resets every Monday.',
      lb_cta:     'Join the competition', lb_header: 'Weekly Leaderboard', lb_top: 'Top 10',
      no_scores:  'No scores yet this week.',

      // ── CTA ──
      cta_title:      'Ready to start playing?',
      cta_desc:       'Create a free account and play your first game in under a minute.',
      cta_primary:    'Create free account',
      cta_secondary:  'Sign in',

      // ── FOOTER ──
      footer_tag:  'Play. Compete. Improve.',
      footer_about:'About', footer_privacy:'Privacy', footer_terms:'Terms',

      // ── AUTH MODALS ──
      login_title:    'Welcome back',     login_user: 'Username',         login_pass: 'Password',
      login_user_ph:  'Your username',    login_pass_ph: 'Your password',
      login_btn:      'Sign in',          login_signing: 'Signing in…',
      login_footer:   "Don't have an account?", login_register: 'Register',
      login_err_empty:'Please fill all fields',  login_err_fail: 'Login failed',
      forgot_link:    'Forgot password?',

      reg_title:      'Create account',   reg_user: 'Username', reg_email: 'Email', reg_pass: 'Password', reg_pass2: 'Confirm Password',
      reg_user_ph:    'Choose a username', reg_email_ph: 'your@email.com',
      reg_pass_ph:    'Min. 6 characters', reg_pass2_ph: 'Repeat password',
      reg_btn:        'Create account',   reg_creating: 'Creating…',
      reg_footer:     'Already have an account?', reg_signin: 'Sign in',
      reg_err_empty:  'Please fill all fields',
      reg_err_mismatch:'Passwords do not match',
      reg_err_short:  'Password must be at least 6 characters',
      reg_err_fail:   'Registration failed',

      forgot_title:       'Forgot Password',
      forgot_desc:        "Enter your registered email and we'll send a reset link.",
      forgot_email_label: 'Email Address',
      forgot_btn:         'Send Reset Link',
      forgot_sending:     'Sending…',
      back_to_login:      '← Back to login',
      reset_title:        'Set New Password',
      reset_for:          'Resetting password for your account.',
      reset_new_pass:     'New Password',
      reset_confirm:      'Confirm New Password',
      reset_btn:          'Set New Password',
      reset_resetting:    'Resetting…',

      // ── TOAST ──
      toast_loggedin:   'Welcome back, {u}! 👋',
      toast_registered: 'Account created! Welcome, {u} 🎉',
      toast_loggedout:  'Signed out successfully',

      // ── LANG TOGGLE ──
      lang_toggle: 'Language',

      // ── CHAT ──
      chat_header:      'Customer Support',
      chat_online:      'Online',
      chat_placeholder: 'Type a message…',
      chat_login_prompt:'Login to chat with support',
      chat_login_btn:   'Login',
      chat_welcome:     '👋 Hi! How can we help you today?',
      chat_closed:      'This chat has been closed by support.',

      // ── GAME PAGE ──
      game_new:       'New game',
      game_resign:    'Resign',
      game_flip:      'Flip board',
      game_bullet:    'Bullet 1+0',
      game_blitz:     'Blitz 3+0',
      game_rapid:     'Rapid 5+0',
      game_you:       'You',
      game_stockfish: 'Stockfish',
      game_depth:     'Depth',
      game_result_win:   '🏆 You won!',
      game_result_loss:  '❌ You lost.',
      game_result_draw:  '🤝 Draw!',
      game_ps_label:  'Performance Score',
      game_accuracy:  'Accuracy',
      game_quality:   'Quality',
      game_time:      'Time used',
      game_save:      'Save to dashboard',
      game_play_again:'Play again',
      game_not_enough:'Not enough moves to calculate a score (need 15+ post-book moves).',
      game_login_save:'Login to save your score to the leaderboard.',
      // Keys used by inline LANG in game.html (now unified here)
      game_btn_play:        '▶ Play vs AI',
      game_btn_resign:      '⚑ Resign',
      game_leaderboard:     'Weekly Leaderboard',
      game_daily_quest:     'Daily Quest',
      game_quest_hint:      'Play 3 games today for +50 bonus!',
      game_quest_label:     'Play 3 games',
      game_quest_reward:    'Reward: +50 Performance Score',
      game_chess_tips:      '♟ Chess Tips & Strategy',
      game_move_history:    'Move History',
      game_status_idle:     'Choose a time control and press Play',
      game_status_your_turn:'Your turn ♔',
      game_status_thinking: 'Engine thinking…',
      game_no_scores:       'No scores yet this week.',
      game_resign_title:    'Resign Game?',
      game_resign_msg:      'This will count as a loss.',
      game_resign_yes:      'Yes, Resign',
      game_cancel:          'Cancel',
      game_close:           'Close',

      // ── DASHBOARD ──
      dash_overview:  'Overview', dash_games: 'Games', dash_stats: 'Stats',
      dash_wins:      'Wins', dash_draws: 'Draws', dash_losses: 'Losses',
      dash_avg_ps:    'Avg. PS', dash_best_ps: 'Best PS', dash_avg_acc: 'Avg. Accuracy',
      dash_total:     'Total Games', dash_weekly_rank: 'Weekly Rank',
      dash_no_games:  'No games yet. Play your first game!',
      dash_loading:   'Loading…',
      dash_filter_all:'All', dash_filter_bullet:'Bullet', dash_filter_blitz:'Blitz', dash_filter_rapid:'Rapid',

      // ── ABOUT ──
      about_mission_label: 'Our Mission',
      about_values_label:  'Our Values',
      about_team_label:    'The Team',
      about_contact_label: 'Contact',

      // ── PRIVACY / TERMS ──
      pp_last_updated: 'Last updated',
      pp_version:      'Version',
      tos_last_updated:'Last updated',
      tos_version:     'Version',
    },

    id: {
      // ── NAV ──
      nav_logo:       'Beat The Engine',
      nav_play:       '▶ Main',
      nav_dashboard:  'Dasbor',
      nav_login:      'Masuk',
      nav_register:   'Mulai Sekarang',
      nav_signout:    'Keluar',
      nav_logout:     'Keluar',
      nav_home:       'Beranda',
      nav_about:      'Tentang',
      nav_privacy:    'Privasi',
      nav_terms:      'Ketentuan',

      // ── HERO ──
      hero_eyebrow:        'Platform catur bertenaga AI',
      hero_h1_1:           'Main catur.',
      hero_h1_2:           'Ukur',
      hero_h1_3:           'kemampuanmu.',
      hero_desc:           'Hadapi Stockfish AI, dapatkan Skor Performa presisi berdasarkan akurasi langkah dan manajemen waktu, lalu bersaing di papan peringkat mingguan.',
      hero_cta_primary:    'Mulai bermain — gratis',
      hero_cta_secondary:  'Saya sudah punya akun',
      stat_time:           'Kontrol waktu',
      stat_games:          'Game untuk dianalisis',
      board_info_vs:       'Kamu vs. Stockfish',
      board_info_sub:      'Blitz · 3+0',
      badge_ps:            'Skor Performa',
      badge_quality:       'Kualitas',

      // ── HOW IT WORKS ──
      how_label:    'Cara kerja',
      how_title:    'Tiga langkah menuju catur yang lebih baik',
      how_desc:     'Buat akun, mainkan game, dan dapatkan umpan balik presisi untuk setiap langkah.',
      step1_num:    'LANGKAH 01', step1_title: 'Buat akun',                step1_desc: 'Daftar dalam hitungan detik. Riwayat game, statistik, dan kemajuanmu tersimpan di dasbor pribadi.',
      step2_num:    'LANGKAH 02', step2_title: 'Main melawan Stockfish',   step2_desc: 'Pilih bullet, blitz, atau rapid. Hadapi mesin catur open-source terkuat di dunia langsung di browser-mu.',
      step3_num:    'LANGKAH 03', step3_title: 'Analisis & berkembang',    step3_desc: 'Tinjau setiap game langkah demi langkah dengan eval bar, skor akurasi, dan centipawn loss.',

      // ── FEATURES ──
      feat_label: 'Fitur', feat_title: 'Semua yang kamu butuhkan untuk berkembang',
      feat1_title:'Sistem Skor Performa',       feat1_desc:'Metrik berbobot yang menggabungkan hasil, akurasi langkah (via centipawn loss), dan efisiensi waktu. Mencerminkan kemampuan caturmu.',
      feat2_title:'Analisis Langkah per Langkah',feat2_desc:'Putar ulang game apa pun dari riwayatmu dengan eval bar real-time, klasifikasi langkah, dan akurasi per langkah.',
      feat3_title:'Papan Peringkat Mingguan',    feat3_desc:'Bersaing untuk masuk 10 besar. Peringkat reset setiap Senin. Murni kemampuan catur — tanpa inflasi quest.',
      feat4_title:'Quest Harian',               feat4_desc:'Selesaikan 3 game sehari untuk mendapat bonus. Bangun kebiasaan konsisten dan lacak progres harianmu.',
      feat5_title:'Dasbor Pribadi',             feat5_desc:'Lihat breakdown menang/seri/kalah, tren akurasi, total poin, dan riwayat game lengkap di satu tempat.',
      feat6_title:'Perlindungan Anti-Curang',   feat6_desc:'Deteksi otomatis pola mencurigakan. Fair play untuk semua — waktu langkah, pergantian tab, dan anomali statistik ditandai.',

      // ── LEADERBOARD ──
      lb_label:   'Papan Peringkat', lb_title: 'Bersaing setiap minggu',
      lb_desc:    'Peringkat didasarkan murni pada rata-rata Skor Performa — kemampuan caturmu tanpa filter. Reset setiap Senin.',
      lb_cta:     'Ikut bersaing', lb_header: 'Papan Peringkat Mingguan', lb_top: 'Top 10',
      no_scores:  'Belum ada skor minggu ini.',

      // ── CTA ──
      cta_title:      'Siap mulai main?',
      cta_desc:       'Buat akun gratis dan mainkan game pertamamu dalam kurang dari satu menit.',
      cta_primary:    'Buat akun gratis',
      cta_secondary:  'Masuk',

      // ── FOOTER ──
      footer_tag:  'Main. Bersaing. Berkembang.',
      footer_about:'Tentang', footer_privacy:'Privasi', footer_terms:'Ketentuan',

      // ── AUTH MODALS ──
      login_title:    'Selamat datang kembali', login_user: 'Nama pengguna', login_pass: 'Kata sandi',
      login_user_ph:  'Nama penggunamu',         login_pass_ph: 'Kata sandimu',
      login_btn:      'Masuk',                   login_signing: 'Sedang masuk…',
      login_footer:   'Belum punya akun?',        login_register: 'Daftar',
      login_err_empty:'Harap isi semua kolom',   login_err_fail: 'Login gagal',
      forgot_link:    'Lupa kata sandi?',

      reg_title:      'Buat akun',          reg_user: 'Nama pengguna', reg_email: 'Email', reg_pass: 'Kata sandi', reg_pass2: 'Konfirmasi Kata Sandi',
      reg_user_ph:    'Pilih nama pengguna', reg_email_ph: 'email@kamu.com',
      reg_pass_ph:    'Min. 6 karakter',    reg_pass2_ph: 'Ulangi kata sandi',
      reg_btn:        'Buat akun',          reg_creating: 'Membuat akun…',
      reg_footer:     'Sudah punya akun?',  reg_signin: 'Masuk',
      reg_err_empty:  'Harap isi semua kolom',
      reg_err_mismatch:'Kata sandi tidak cocok',
      reg_err_short:  'Kata sandi minimal 6 karakter',
      reg_err_fail:   'Pendaftaran gagal',

      forgot_title:       'Lupa Kata Sandi',
      forgot_desc:        'Masukkan email terdaftar dan kami akan mengirim link reset.',
      forgot_email_label: 'Alamat Email',
      forgot_btn:         'Kirim Link Reset',
      forgot_sending:     'Mengirim…',
      back_to_login:      '← Kembali ke login',
      reset_title:        'Atur Kata Sandi Baru',
      reset_for:          'Mengatur ulang kata sandi untuk akunmu.',
      reset_new_pass:     'Kata Sandi Baru',
      reset_confirm:      'Konfirmasi Kata Sandi Baru',
      reset_btn:          'Atur Kata Sandi Baru',
      reset_resetting:    'Mengatur ulang…',

      // ── TOAST ──
      toast_loggedin:   'Selamat datang kembali, {u}! 👋',
      toast_registered: 'Akun dibuat! Selamat datang, {u} 🎉',
      toast_loggedout:  'Berhasil keluar',

      // ── LANG TOGGLE ──
      lang_toggle: 'Bahasa',

      // ── CHAT ──
      chat_header:      'Dukungan Pelanggan',
      chat_online:      'Online',
      chat_placeholder: 'Ketik pesan…',
      chat_login_prompt:'Login untuk chat dengan support',
      chat_login_btn:   'Login',
      chat_welcome:     '👋 Halo! Ada yang bisa kami bantu?',
      chat_closed:      'Chat ini telah ditutup oleh support.',

      // ── GAME PAGE ──
      game_new:       'Game baru',
      game_resign:    'Menyerah',
      game_flip:      'Putar papan',
      game_bullet:    'Bullet 1+0',
      game_blitz:     'Blitz 3+0',
      game_rapid:     'Rapid 5+0',
      game_you:       'Kamu',
      game_stockfish: 'Stockfish',
      game_depth:     'Kedalaman',
      game_result_win:   '🏆 Kamu menang!',
      game_result_loss:  '❌ Kamu kalah.',
      game_result_draw:  '🤝 Seri!',
      game_ps_label:  'Skor Performa',
      game_accuracy:  'Akurasi',
      game_quality:   'Kualitas',
      game_time:      'Waktu digunakan',
      game_save:      'Simpan ke dasbor',
      game_play_again:'Main lagi',
      game_not_enough:'Langkah tidak cukup untuk menghitung skor (butuh 15+ langkah post-book).',
      game_login_save:'Login untuk menyimpan skor ke papan peringkat.',
      // Keys used by inline LANG in game.html (now unified here)
      game_btn_play:        '▶ Main vs AI',
      game_btn_resign:      '⚑ Menyerah',
      game_leaderboard:     'Papan Mingguan',
      game_daily_quest:     'Misi Harian',
      game_quest_hint:      'Main 3 game hari ini untuk bonus +50!',
      game_quest_label:     'Main 3 game',
      game_quest_reward:    'Hadiah: +50 Skor Performa',
      game_chess_tips:      '♟ Tips & Strategi Catur',
      game_move_history:    'Riwayat Langkah',
      game_status_idle:     'Pilih kontrol waktu lalu tekan Main',
      game_status_your_turn:'Giliran kamu ♔',
      game_status_thinking: 'Engine berpikir…',
      game_no_scores:       'Belum ada skor minggu ini.',
      game_resign_title:    'Menyerah?',
      game_resign_msg:      'Ini akan tercatat sebagai kekalahan.',
      game_resign_yes:      'Ya, Menyerah',
      game_cancel:          'Batal',
      game_close:           'Tutup',

      // ── DASHBOARD ──
      dash_overview:  'Ikhtisar', dash_games: 'Game', dash_stats: 'Statistik',
      dash_wins:      'Menang', dash_draws: 'Seri', dash_losses: 'Kalah',
      dash_avg_ps:    'Rata-rata SP', dash_best_ps: 'SP Terbaik', dash_avg_acc: 'Rata-rata Akurasi',
      dash_total:     'Total Game', dash_weekly_rank: 'Peringkat Mingguan',
      dash_no_games:  'Belum ada game. Main game pertamamu!',
      dash_loading:   'Memuat…',
      dash_filter_all:'Semua', dash_filter_bullet:'Bullet', dash_filter_blitz:'Blitz', dash_filter_rapid:'Rapid',

      // ── ABOUT ──
      about_mission_label: 'Misi Kami',
      about_values_label:  'Nilai-Nilai Kami',
      about_team_label:    'Tim Kami',
      about_contact_label: 'Kontak',

      // ── PRIVACY / TERMS ──
      pp_last_updated: 'Terakhir diperbarui',
      pp_version:      'Versi',
      tos_last_updated:'Terakhir diperbarui',
      tos_version:     'Versi',
    },
  };

  // ── Language detection ─────────────────────────────────────
  function detectLang() {
    const saved = localStorage.getItem('chess_lang');
    if (saved && TRANSLATIONS[saved]) return saved;
    const nav = (navigator.language || 'en').toLowerCase();
    if (nav.startsWith('id') || nav.startsWith('ms')) return 'id';
    return 'en';
  }

  let currentLang = detectLang();

  // ── Core API ───────────────────────────────────────────────
  function t(key, vars) {
    const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.en;
    let s = dict[key] ?? TRANSLATIONS.en[key] ?? key;
    if (vars) Object.entries(vars).forEach(([k, v]) => { s = s.replace('{' + k + '}', v); });
    return s;
  }

  function setLang(lang) {
    if (!TRANSLATIONS[lang]) return;
    currentLang = lang;
    localStorage.setItem('chess_lang', lang);
    document.documentElement.lang = lang;
    // Fire custom event so each page can re-apply translations
    document.dispatchEvent(new CustomEvent('langchange', { detail: { lang } }));
    // Update toggle buttons if present
    document.querySelectorAll('[data-lang-btn]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.langBtn === lang);
    });
  }

  function getLang() { return currentLang; }

  // ── Build language toggle HTML ─────────────────────────────
  function buildToggleHTML() {
    return `
      <div class="lang-toggle" aria-label="${t('lang_toggle')}" title="${t('lang_toggle')}">
        <button class="lang-btn${currentLang==='en'?' active':''}" data-lang-btn="en" onclick="I18n.setLang('en')">EN</button>
        <button class="lang-btn${currentLang==='id'?' active':''}" data-lang-btn="id" onclick="I18n.setLang('id')">ID</button>
      </div>`;
  }

  // ── Inject toggle into nav if container exists ─────────────
  function injectToggle(containerId) {
    const el = document.getElementById(containerId || 'langToggleContainer');
    if (el) el.innerHTML = buildToggleHTML();
  }

  // ── Apply data-i18n attributes ─────────────────────────────
  // Usage: <span data-i18n="key"></span> or <input data-i18n-placeholder="key">
  function applyDataAttrs(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach(el => {
      el.textContent = t(el.dataset.i18n);
    });
    scope.querySelectorAll('[data-i18n-html]').forEach(el => {
      // Only use for known-safe content (no user input!)
      el.textContent = t(el.dataset.i18nHtml);
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    scope.querySelectorAll('[data-i18n-title]').forEach(el => {
      el.title = t(el.dataset.i18nTitle);
    });
  }

  // ── Export ─────────────────────────────────────────────────
  global.I18n = { t, setLang, getLang, buildToggleHTML, injectToggle, applyDataAttrs, detectLang, translations: TRANSLATIONS };

})(window);