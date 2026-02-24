'use strict';

/**
 * server.js — BTE | Beat The Engine | Orchestrator
 *
 * CHANGELOG v1.2.0:
 * - [FIX] avg_ps calculation: sekarang menggunakan incremental moving average
 *         dari raw performance_score, bukan total_points / games (yang salah)
 * - [FIX] scheduleWeeklyReset: tambah guard `if (next <= now)` agar reset tidak
 *         ditunda 7 hari saat server start tepat/setelah Senin 00:00
 * - [FIX] Delete user: hapus no-op SQL (LIMIT 0) yang tidak melakukan apa-apa
 * - [FIX] bcrypt: semua hashSync/compareSync diubah ke async hash/compare
 *         agar tidak memblokir event loop Node.js saat autentikasi
 * - [FIX] /api/config: tidak lagi butuh auth (halaman publik juga perlu config)
 * - [NEW] Content-Security-Policy header ditambahkan
 * --- v1.1.0 ---
 * - [FIX] Gunakan SITE_URL dari config.js (bukan hardcode `http://localhost:${PORT}`)
 * - [FIX] Helmet-style security headers ditambah (X-Content-Type-Options, X-Frame-Options)
 * - [FIX] Email validation saat register (format dasar)
 * - [FIX] Tab switch handler: verifikasi game_log milik user sebelum update
 * - [IMPROVEMENT] IS_PROD check untuk seed users lebih jelas
 * - [IMPROVEMENT] tryParse dipindah ke atas agar tersedia lebih awal
 */

// ── Imports ────────────────────────────────────────────────────

const express  = require('express');
const http     = require('http');
const { Server } = require('socket.io');
const jwt      = require('jsonwebtoken');
const bcrypt   = require('bcryptjs');
const path     = require('path');
const crypto   = require('crypto');

const cfg        = require('./config');
const { sqlite, stmts } = require('./db');
const { getIP, rateLimit, authMw, adminMw, revokeToken } = require('./middleware');
const { init: initHelpers, checkDailyQuest, validateSubmission,
        getLeaderboard, broadcastLeaderboard } = require('./helpers');
const { sendEmail }  = require('./mailer');
const { analyzeGame } = require(path.resolve(__dirname, 'accuracyEngine'));
const { calcRatingChange, factorsFromConfig } = require('./ratingEngine');

// ── Utility ────────────────────────────────────────────────────

function tryParse(str) {
  try { return JSON.parse(str); } catch { return str; }
}

// ── Init ───────────────────────────────────────────────────────

cfg.init(sqlite);
cfg.reload();

const { PORT, IS_PROD, JWT_SECRET, ALLOWED_ORIGINS, SITE_URL, log } = cfg;

// ── Express & Socket.io ────────────────────────────────────────

const app    = express();
const server = http.createServer(app);
if (IS_PROD) app.set('trust proxy', 1);

const io = new Server(server, {
  cors: { origin: IS_PROD ? ALLOWED_ORIGINS : '*', methods: ['GET', 'POST'] },
});

initHelpers(io);

// ── Express Middleware ─────────────────────────────────────────

app.use((req, res, next) => {
  // Security headers
  res.setHeader('X-Content-Type-Options',          'nosniff');
  res.setHeader('X-Frame-Options',                 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection',               '1; mode=block');
  res.setHeader('Referrer-Policy',                 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy',      'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy',    'require-corp');
  // [NEW] Content-Security-Policy
  // PENTING: 'unsafe-eval' WAJIB ada di script-src — Stockfish.js menggunakan
  // WebAssembly.instantiate() yang memerlukan eval saat kompilasi WASM di browser.
  // Tanpa 'unsafe-eval', engine langsung crash dengan RuntimeError: Aborted(CompileError).
  // 'worker-src blob:' juga wajib karena Stockfish dijalankan sebagai Web Worker via blob URL.
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://pagead2.googlesyndication.com https://www.googletagservices.com; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src 'self' https://fonts.gstatic.com; " +
    "img-src 'self' data: https:; " +
    "connect-src 'self' ws: wss:; " +
    "worker-src 'self' blob:; " +
    "frame-src https://googleads.g.doubleclick.net https://tpc.googlesyndication.com;"
  );
  next();
});
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, '../public')));
app.get('/',          (_, res) => res.sendFile(path.join(__dirname, '../public/index.html')));
app.get('/game.html', (_, res) => res.sendFile(path.join(__dirname, '../public/game.html')));
app.use('/engines', (_, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(path.join(__dirname, '../engines')));

// ── Seed default users ─────────────────────────────────────────

function seedUser(username, email, password, role) {
  const exists = stmts.getUserByName.get(username);
  if (!exists) {
    const hash = bcrypt.hashSync(password, 10);
    stmts.insertUser.run(username, email, hash, role, '');
    log.info(`Seeded user: ${username} (${role})`);
  }
}

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const DEMO_PASSWORD  = process.env.DEMO_PASSWORD  || 'demo123';

if (!IS_PROD) {
  log.warn('Dev mode — change ADMIN_PASSWORD & DEMO_PASSWORD before deploying!');
}

seedUser('admin', process.env.ADMIN_EMAIL || 'admin@beattheengine.com', ADMIN_PASSWORD, 'admin');
seedUser('demo',  process.env.DEMO_EMAIL  || 'demo@beattheengine.com',  DEMO_PASSWORD,  'user');

function seedPage(name, content) {
  const exists = stmts.getPage.get(name);
  if (!exists) stmts.upsertPage.run(name, JSON.stringify(content), null, 'system');
}
seedPage('about',   { hero: { title:'About Beat The Engine', subtitle:'AI-powered chess platform.' }, sections:[] });
seedPage('privacy', { title:'Privacy Policy', sections:[] });
seedPage('terms',   { title:'Terms of Service', sections:[] });

// ════════════════════════════════════════════════════════════════
// AUTH ROUTES
// ════════════════════════════════════════════════════════════════

// [FIX] Tambah validasi format email sederhana
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.post('/api/auth/register', rateLimit(10, 60_000), async (req, res) => {
  const { username, email, password } = req.body || {};
  if (!username || !email || !password)
    return res.status(400).json({ error: 'username, email, password required' });
  if (username.length < 3 || username.length > 24 || !/^[a-zA-Z0-9_]+$/.test(username))
    return res.status(400).json({ error: 'Username: 3–24 chars, letters/numbers/underscore only' });
  if (!EMAIL_RE.test(email) || email.length > 254)
    return res.status(400).json({ error: 'Invalid email address' });
  if (password.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const ip = getIP(req);
  if (cfg.CONFIG.maxAccountsPerIp > 0 && stmts.getUsersByIP.get(ip).cnt >= cfg.CONFIG.maxAccountsPerIp)
    return res.status(429).json({ error: 'Too many accounts from this IP' });

  try {
    // [FIX] Gunakan async hash() agar tidak memblokir event loop (~100ms per call di bcrypt cost=10)
    const hash = await bcrypt.hash(password, 10);
    const info = stmts.insertUser.run(username, email, hash, 'user', ip);
    const token = jwt.sign(
      { id: info.lastInsertRowid, username, role: 'user' },
      JWT_SECRET, { expiresIn: '30d' }
    );
    res.json({ token, username, role: 'user' });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Username or email already taken' });
    throw e;
  }
});

app.post('/api/auth/login', rateLimit(10, 60_000), async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });

  const user = stmts.getUserByName.get(username);
  // [FIX] Async compareSync → compare() agar tidak memblokir event loop
  if (!user || !(await bcrypt.compare(password, user.password)))
    return res.status(401).json({ error: 'Invalid credentials' });
  if (user.banned) return res.status(403).json({ error: 'Account banned' });

  stmts.updateUserIP.run(getIP(req), user.id);
  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET, { expiresIn: '30d' }
  );
  res.json({ token, username: user.username, role: user.role });
});

app.get('/api/auth/me', authMw, (req, res) => {
  const user = stmts.getUserById.get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({
    id: user.id, username: user.username,
    email: user.email, role: user.role,
    dailyGames: user.daily_games, lastGameDate: user.last_game_date,
    createdAt: user.created_at,
  });
});

app.post('/api/auth/logout', authMw, (req, res) => {
  try {
    const decoded = jwt.decode(req.token);
    if (decoded?.exp) revokeToken(req.token, decoded.exp * 1000);
  } catch (_) {}
  res.json({ success: true });
});

// ── Password Reset ─────────────────────────────────────────────

app.post('/api/auth/forgot-password', rateLimit(5, 3_600_000), async (req, res) => {
  const { email } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email required' });
  const user = stmts.getUserByEmail.get(email);
  if (!user) return res.json({ success: true }); // Don't leak existence

  const token   = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + 3_600_000; // 1 hour
  stmts.deleteUserTokens.run(user.id);
  stmts.insertResetToken.run(token, user.id, expires);

  // [FIX] Gunakan SITE_URL dari config, bukan hardcode localhost
  const resetUrl = `${SITE_URL}/index.html?reset=${token}`;
  await sendEmail({
    to: email, subject: 'Reset your Beat The Engine password',
    text: `Click to reset: ${resetUrl}\n\nExpires in 1 hour.`,
    html: `<p>Click to reset your password:</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>Expires in 1 hour.</p>`,
  });
  res.json({ success: true });
});

app.get('/api/auth/reset-token/:token', (req, res) => {
  if (!/^[a-f0-9]{64}$/.test(req.params.token))
    return res.status(400).json({ error: 'Invalid token format' });
  const row = stmts.getResetToken.get(req.params.token);
  if (!row || row.expires_at < Date.now())
    return res.status(404).json({ error: 'Token invalid or expired' });
  res.json({ valid: true });
});

app.post('/api/auth/reset-password', rateLimit(10, 3_600_000), async (req, res) => {
  const { token, password } = req.body || {};
  if (!token || !password) return res.status(400).json({ error: 'token and password required' });
  if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ error: 'Invalid token format' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const row = stmts.getResetToken.get(token);
  if (!row || row.expires_at < Date.now())
    return res.status(404).json({ error: 'Token invalid or expired' });

  const hash = await bcrypt.hash(password, 10);
  stmts.updatePassword.run(hash, row.user_id);
  stmts.deleteResetToken.run(token);
  res.json({ success: true });
});

// ════════════════════════════════════════════════════════════════
// GAME ROUTES
// ════════════════════════════════════════════════════════════════

app.post('/api/game/submit', authMw, rateLimit(20, 3_600_000), (req, res) => {
  try {
    const user = stmts.getUserById.get(req.user.id);
    if (!user || user.banned) return res.status(403).json({ error: 'Access denied' });

    const { evals, moves, result, timeControl, initialTime,
            timeLeft, moveTimes, tabSwitched, playerColor } = req.body;

    const errs = validateSubmission({ evals, moves, result, moveTimes });
    if (errs.length) return res.status(400).json({ error: 'Invalid submission', details: errs });

    const analysis = analyzeGame({
      evals, moves, result,
      timeControl:  timeControl || 'rapid',
      initialTime:  initialTime || 300_000,
      timeLeft:     timeLeft    || 0,
      moveTimes:    moveTimes   || [],
      tabSwitched:  tabSwitched || false,
      overrideWeights: cfg.CONFIG.weights,
      overrideThresholds: {
        flagPsAbove:     cfg.CONFIG.flagPsAbove,
        instantMovesMs:  cfg.CONFIG.instantMovesMs,
        inhumanTimingMs: cfg.CONFIG.inhumanTimingMs,
        inhumanStdDevMs: cfg.CONFIG.inhumanStdDevMs,
      },
    });
    if (analysis.error) return res.status(400).json(analysis);

    // Daily quest — atomic update (lihat helpers.js)
    const questResult = checkDailyQuest(user, cfg.CONFIG);

    stmts.insertGame.run(
      user.id, user.username, timeControl || 'rapid', result,
      analysis.performance_score, analysis.pure_accuracy,
      analysis.quality_label, analysis.quality_color,
      JSON.stringify(analysis.breakdown), analysis.book_moves,
      analysis.post_book_moves, JSON.stringify(analysis.anomaly),
      analysis.eval_suspicious ? 1 : 0,
      JSON.stringify(analysis.eval_warnings || []),
      questResult.questBonus, tabSwitched ? 1 : 0,
      playerColor === 'black' ? 'black' : 'white',
      JSON.stringify(moves), JSON.stringify(evals), user.ip,
    );
    stmts.pruneGameLogs.run(user.id, user.id);

    let pointsChange = 0, pointsBefore = 0, pointsAfter = 0;

    if (questResult.countsForLeaderboard) {
      const ws    = stmts.getWeeklyScore.get(user.id);
      const games = (ws?.games || 0) + 1;

      const rating = calcRatingChange({
        performanceScore: analysis.performance_score,
        result,
        ratingBefore: Math.round((ws?.total_points || 0) * 10) / 10,
        questBonus:   questResult.questBonus,
        factors:      factorsFromConfig(cfg.CONFIG),
      });

      pointsChange = rating.pointsChange;
      pointsBefore = rating.pointsBefore;
      pointsAfter  = rating.pointsAfter;

      const bestPS = Math.max(ws?.best_ps || 0, analysis.performance_score);
      // [FIX] avg_ps = incremental average of raw performance_score values.
      // SEBELUMNYA: avgPS = pointsAfter / games — SALAH karena pointsAfter adalah
      // akumulasi rating poin, bukan jumlah PS scores. Hasilnya bisa jauh lebih kecil
      // dari PS sebenarnya (mis. PS=80 → pointsAfter=40 → avg_ps=40, padahal harusnya 80).
      // SEKARANG: avg_ps = ((prevAvg * prevGames) + ps) / games — benar secara matematis.
      const prevGames = ws?.games || 0;
      const prevAvgPS = ws?.avg_ps || 0;
      const avgPS = games > 0
        ? Math.round(((prevAvgPS * prevGames + analysis.performance_score) / games) * 10) / 10
        : 0;
      stmts.upsertWeekly.run(user.id, user.username, pointsAfter, games, bestPS, avgPS);
    }

    if (analysis.anomaly?.suspected) {
      log.warn(`Anomaly: ${user.username} flags=${analysis.anomaly.flags.join(',')}`);
      io.to('admin-room').emit('admin_alert', {
        type: 'anomaly', userId: user.id,
        username: user.username, flags: analysis.anomaly.flags,
      });
    }

    broadcastLeaderboard();
    res.json({
      ...analysis,
      questResult,
      displayScore: Math.round(analysis.performance_score * 10) / 10,
      pointsChange, pointsBefore, pointsAfter,
      countsForLeaderboard: questResult.countsForLeaderboard,
    });
  } catch (err) {
    log.error('Game submit error:', err.message, err.stack);
    res.status(500).json({ error: 'Failed to process game submission' });
  }
});

app.get('/api/leaderboard', rateLimit(120, 60_000), (_, res) => res.json(getLeaderboard()));

// ── User Dashboard ─────────────────────────────────────────────

app.get('/api/user/games', authMw, (req, res) => {
  const page    = Math.max(1, parseInt(req.query.page) || 1);
  // Naikkan batas max 200 agar dashboard bisa fetch semua game untuk statistik
  const perPage = Math.min(200, parseInt(req.query.per) || 20);
  const offset  = (page - 1) * perPage;
  const total   = stmts.countGamesByUser.get(req.user.id).cnt;
  const games   = stmts.getGamesByUser.all(req.user.id, perPage, offset);
  const weekly  = stmts.getWeeklyScore.get(req.user.id);

  // Hitung stats agregat dari semua game user (bukan hanya halaman ini)
  // agar dashboard mendapat angka akurat meski pakai paginasi
  const allUserGames = total > perPage
    ? sqlite.prepare('SELECT result, performance_score, pure_accuracy FROM game_logs WHERE user_id = ?').all(req.user.id)
    : games;

  const totalGames = allUserGames.length;
  const wins   = allUserGames.filter(g => g.result === 1).length;
  const draws  = allUserGames.filter(g => g.result === 0.5).length;
  const losses = allUserGames.filter(g => g.result === 0).length;
  const avgPS  = totalGames
    ? Math.round(allUserGames.reduce((s, g) => s + (g.performance_score || 0), 0) / totalGames * 10) / 10
    : null;
  const accGames = allUserGames.filter(g => g.pure_accuracy != null);
  const avgAcc = accGames.length
    ? Math.round(accGames.reduce((s, g) => s + g.pure_accuracy, 0) / accGames.length * 10) / 10
    : null;
  const bestPS = totalGames
    ? Math.max(...allUserGames.map(g => g.performance_score || 0))
    : null;

  res.json({
    games: games.map(g => ({
      ...g,
      breakdown: tryParse(g.breakdown),
      anomaly:   tryParse(g.anomaly),
    })),
    pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) },
    weekly,
    stats: { totalGames, wins, draws, losses, avgPS, avgAcc, bestPS },
  });
});

app.get('/api/user/games/:id', authMw, (req, res) => {
  const game = stmts.getGameById.get(parseInt(req.params.id), req.user.id);
  if (!game) return res.status(404).json({ error: 'Game not found' });
  res.json({
    ...game,
    moves:    tryParse(game.moves),
    evals:    tryParse(game.evals),
    breakdown: tryParse(game.breakdown),
    anomaly:   tryParse(game.anomaly),
  });
});

// ════════════════════════════════════════════════════════════════
// ADMIN ROUTES
// ════════════════════════════════════════════════════════════════

app.get('/api/admin/users', adminMw, (_, res) => {
  const users = stmts.getAllUsers.all();
  res.json(users.map(u => ({ ...u, password: undefined })));
});

app.post('/api/admin/users/:id/ban', adminMw, (req, res) => {
  const id   = parseInt(req.params.id);
  const user = stmts.getUserById.get(id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'Cannot ban yourself' });
  const banned = user.banned ? 0 : 1;
  stmts.updateUserBanned.run(banned, id);
  if (banned) {
    io.emit('force_logout', { userId: id });
    log.warn(`User banned: ${user.username} [${id}] by ${req.user.username}`);
  }
  res.json({ banned: !!banned });
});

// ── Create User (admin) ────────────────────────────────────────

app.post('/api/admin/users', adminMw, async (req, res) => {
  const { username, email, password, role } = req.body || {};

  // Validasi sama persis dengan register
  if (!username || !email || !password)
    return res.status(400).json({ error: 'username, email, password required' });
  if (username.length < 3 || username.length > 24 || !/^[a-zA-Z0-9_]+$/.test(username))
    return res.status(400).json({ error: 'Username: 3–24 chars, letters/numbers/underscore only' });
  if (!EMAIL_RE.test(email) || email.length > 254)
    return res.status(400).json({ error: 'Invalid email address' });
  if (password.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  if (role && !['user', 'admin'].includes(role))
    return res.status(400).json({ error: 'Role must be "user" or "admin"' });

  try {
    const hash = await bcrypt.hash(password, 10);
    const info = stmts.insertUser.run(username, email, hash, role || 'user', '');
    log.info(`Admin ${req.user.username} created user: ${username} (${role || 'user'})`);
    res.json({ id: info.lastInsertRowid, username, role: role || 'user' });
  } catch (e) {
    if (e.message.includes('UNIQUE'))
      return res.status(409).json({ error: 'Username or email already taken' });
    throw e;
  }
});

// ── Edit User (admin) ──────────────────────────────────────────

app.put('/api/admin/users/:id', adminMw, async (req, res) => {
  const id   = parseInt(req.params.id);
  const user = stmts.getUserById.get(id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const { email, newPassword, role } = req.body || {};

  // Cegah admin downgrade diri sendiri
  if (user.id === req.user.id && role && role !== 'admin')
    return res.status(400).json({ error: 'Cannot change your own role' });

  if (email) {
    if (!EMAIL_RE.test(email) || email.length > 254)
      return res.status(400).json({ error: 'Invalid email address' });
    try {
      sqlite.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, id);
    } catch (e) {
      if (e.message.includes('UNIQUE'))
        return res.status(409).json({ error: 'Email already taken' });
      throw e;
    }
  }
  if (newPassword) {
    if (newPassword.length < 6)
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    const hash = await bcrypt.hash(newPassword, 10);
    stmts.updatePassword.run(hash, id);
  }
  if (role && ['user', 'admin'].includes(role)) {
    sqlite.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  }

  log.info(`Admin ${req.user.username} edited user #${id} (${user.username})`);
  res.json({ success: true });
});

// ── Delete User (admin) — cascade hapus semua data ─────────────

app.delete('/api/admin/users/:id', adminMw, (req, res) => {
  const id   = parseInt(req.params.id);
  const user = stmts.getUserById.get(id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  // Cegah admin hapus diri sendiri
  if (user.id === req.user.id)
    return res.status(400).json({ error: 'Cannot delete your own account' });

  // Cascade delete semua data user — urutan penting karena foreign keys
  const deleteAll = sqlite.transaction(() => {
    // 1. Kick dari socket jika sedang online
    io.emit('force_logout', { userId: id });

    // 2. Hapus reset tokens dan force logout via socket sudah dilakukan di atas.
    //    Revoked tokens tidak bisa dihapus per-user karena tidak ada kolom user_id
    //    di tabel revoked_tokens (hanya menyimpan token string & expiry).
    //    Token user akan expire secara alami, dan force_logout via socket sudah
    //    menghapus token dari localStorage client-side.
    sqlite.prepare('DELETE FROM reset_tokens WHERE user_id = ?').run(id);

    // 3. Hapus data game & leaderboard
    sqlite.prepare('DELETE FROM game_logs      WHERE user_id = ?').run(id);
    sqlite.prepare('DELETE FROM weekly_scores  WHERE user_id = ?').run(id);

    // 4. Hapus chat
    const sessions = sqlite.prepare('SELECT session_id FROM chat_sessions WHERE user_id = ?').all(id);
    for (const s of sessions) {
      sqlite.prepare('DELETE FROM chat_messages WHERE session_id = ?').run(s.session_id);
      sqlite.prepare('DELETE FROM chat_reads    WHERE session_id = ?').run(s.session_id);
    }
    sqlite.prepare('DELETE FROM chat_sessions  WHERE user_id = ?').run(id);

    // 5. Hapus user itu sendiri
    sqlite.prepare('DELETE FROM users WHERE id = ?').run(id);
  });

  deleteAll();

  log.warn(`Admin ${req.user.username} DELETED user #${id} (${user.username}) — all data removed`);
  broadcastLeaderboard();
  res.json({ success: true, deleted: user.username });
});

app.get('/api/admin/gamelogs', adminMw, (req, res) => {
  const page    = Math.max(1, parseInt(req.query.page) || 1);
  const perPage = Math.min(100, parseInt(req.query.per) || 50);
  const offset  = (page - 1) * perPage;
  const total   = stmts.countAllGames.get().cnt;
  const games   = stmts.getAllGames.all(perPage, offset);
  res.json({
    games: games.map(g => ({ ...g, anomaly: tryParse(g.anomaly) })),
    pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) },
  });
});

app.get('/api/admin/anomalies', adminMw, (_, res) => {
  const games = stmts.getFlaggedGames.all();
  res.json(games.map(g => ({
    ...g,
    anomaly:   tryParse(g.anomaly),
    breakdown: tryParse(g.breakdown),
  })));
});

// ── Articles ───────────────────────────────────────────────────

app.get('/api/articles', rateLimit(200, 60_000), (_, res) => res.json(stmts.getArticles.all()));

app.get('/api/articles/:slug', rateLimit(200, 60_000), (req, res) => {
  const slug = req.params.slug.replace(/[^a-z0-9-]/gi, '').slice(0, 100);
  const art  = stmts.getArticleBySlug.get(slug);
  if (!art) return res.status(404).json({ error: 'Article not found' });
  res.json(art);
});

app.get('/api/admin/articles', adminMw, (_, res) => res.json(stmts.getAllArticles.all()));

// Ambil satu artikel by ID untuk edit — lebih efisien dari fetch semua
app.get('/api/admin/articles/:id', adminMw, (req, res) => {
  const art = stmts.getArticleById.get(parseInt(req.params.id));
  if (!art) return res.status(404).json({ error: 'Article not found' });
  res.json(art);
});

app.post('/api/admin/articles', adminMw, (req, res) => {
  const { title, slug, content, category, published } = req.body || {};
  if (!title || !slug || !content) return res.status(400).json({ error: 'title, slug, content required' });
  const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 100);
  try {
    const info = stmts.insertArticle.run(title, cleanSlug, content, category || 'general', published ? 1 : 0);
    res.json({ id: info.lastInsertRowid, slug: cleanSlug });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Slug already exists' });
    throw e;
  }
});

app.put('/api/admin/articles/:id', adminMw, (req, res) => {
  const { title, content, category, published } = req.body || {};
  const art = stmts.getArticleById.get(parseInt(req.params.id));
  if (!art) return res.status(404).json({ error: 'Article not found' });
  // Gunakan nilai dari request jika ada (termasuk string kosong), fallback ke nilai lama
  stmts.updateArticle.run(
    title    != null ? title    : art.title,
    content  != null ? content  : art.content,
    category != null ? category : art.category,
    published != null ? (published ? 1 : 0) : art.published,
    art.id,
  );
  res.json({ success: true });
});

app.delete('/api/admin/articles/:id', adminMw, (req, res) => {
  const art = stmts.getArticleById.get(parseInt(req.params.id));
  if (!art) return res.status(404).json({ error: 'Article not found' });
  stmts.deleteArticle.run(art.id);
  res.json({ success: true });
});

// ── Config ─────────────────────────────────────────────────────

// [FIX] /api/config tidak butuh auth — dibutuhkan oleh halaman publik (adsense, siteName).
// Adsense config (publisherId, slotId) bukan data sensitif karena tampil di HTML publik.
app.get('/api/config', rateLimit(120, 60_000), (_, res) => {
  res.json({
    stockfishDepth:       cfg.CONFIG.stockfishDepth,
    stockfishDepthBullet: cfg.CONFIG.stockfishDepthBullet,
    stockfishDepthBlitz:  cfg.CONFIG.stockfishDepthBlitz,
    stockfishDepthRapid:  cfg.CONFIG.stockfishDepthRapid,
    stockfishEvalDepthBullet: cfg.CONFIG.stockfishEvalDepthBullet,
    stockfishEvalDepthBlitz:  cfg.CONFIG.stockfishEvalDepthBlitz,
    stockfishEvalDepthRapid:  cfg.CONFIG.stockfishEvalDepthRapid,
    adsense:              cfg.CONFIG.adsense,
    siteName:             cfg.CONFIG.siteName,
    siteTagline:          cfg.CONFIG.siteTagline,
    questBonusAmount:     cfg.CONFIG.questBonusAmount,
    questGameTarget:      cfg.CONFIG.questGameTarget,
  });
});

app.get('/api/admin/config', adminMw, (_, res) => res.json(cfg.CONFIG));

app.put('/api/admin/config', adminMw, (req, res) => {
  // CONFIG adalah frozen object — buat mutable copy dulu
  const b = req.body || {};
  const C = { ...cfg.CONFIG };

  for (const f of [
    'maxDailyScoredGames','flagPsAbove','instantMovesMs','inhumanTimingMs',
    'inhumanStdDevMs','maxAccountsPerIp','stockfishDepth',
    'stockfishDepthBullet','stockfishDepthBlitz','stockfishDepthRapid',
    'stockfishEvalDepthBullet','stockfishEvalDepthBlitz','stockfishEvalDepthRapid',
    'questBonusAmount','questGameTarget',
    'ratingKFactor','ratingDrawFactor','ratingLossFactor',
  ]) {
    if (b[f] != null) C[f] = parseFloat(b[f]);
  }

  if (b.weights && typeof b.weights === 'object') {
    C.weights = { ...C.weights };
    for (const tc of ['bullet','blitz','rapid']) {
      const w = b.weights[tc];
      if (!w) continue;
      const sum = (w.result||0) + (w.accuracy||0) + (w.time||0);
      if (Math.abs(sum - 1) > 0.001)
        return res.status(400).json({ error: `Weights for ${tc} must sum to 1.0 (got ${sum})` });
      C.weights[tc] = w;
    }
  }

  if (b.adsense && typeof b.adsense === 'object') C.adsense = { ...C.adsense, ...b.adsense };
  if (b.siteName)    C.siteName    = String(b.siteName).slice(0, 80);
  if (b.siteTagline) C.siteTagline = String(b.siteTagline).slice(0, 120);

  C.updatedAt = new Date().toISOString();
  C.updatedBy = req.user.username;

  cfg.saveConfig(C);
  cfg.reload();
  // Broadcast ke semua client agar live update depth/ads tanpa reload halaman
  io.emit('config_update', {
    stockfishDepth:           cfg.CONFIG.stockfishDepth,
    stockfishDepthBullet:     cfg.CONFIG.stockfishDepthBullet,
    stockfishDepthBlitz:      cfg.CONFIG.stockfishDepthBlitz,
    stockfishDepthRapid:      cfg.CONFIG.stockfishDepthRapid,
    stockfishEvalDepthBullet: cfg.CONFIG.stockfishEvalDepthBullet,
    stockfishEvalDepthBlitz:  cfg.CONFIG.stockfishEvalDepthBlitz,
    stockfishEvalDepthRapid:  cfg.CONFIG.stockfishEvalDepthRapid,
    adsense:                  cfg.CONFIG.adsense,
    siteName:                 cfg.CONFIG.siteName,
    siteTagline:              cfg.CONFIG.siteTagline,
  });
  res.json({ success: true, config: cfg.CONFIG });
});

// ── Pages ──────────────────────────────────────────────────────

app.get('/api/pages/:page', rateLimit(200, 60_000), (req, res) => {
  const row = stmts.getPage.get(req.params.page);
  if (!row) return res.status(404).json({ error: 'Page not found' });
  res.json({ name: row.name, content: tryParse(row.content) });
});

app.get('/api/admin/pages/:page', adminMw, (req, res) => {
  const row = stmts.getPage.get(req.params.page);
  if (!row) return res.status(404).json({ error: 'Page not found' });
  res.json({ ...row, content: tryParse(row.content) });
});

app.put('/api/admin/pages/:page', adminMw, (req, res) => {
  const { content } = req.body || {};
  if (!content) return res.status(400).json({ error: 'content required' });
  stmts.upsertPage.run(req.params.page, JSON.stringify(content), new Date().toISOString(), req.user.username);
  res.json({ success: true });
});

// ── Weekly Reset ───────────────────────────────────────────────

app.post('/api/admin/weekly-reset', adminMw, (_, res) => {
  const scores = stmts.getAllWeekly.all();
  stmts.insertArchive.run(new Date().toISOString(), JSON.stringify(scores));
  const cnt = stmts.countArchives.get().cnt;
  if (cnt > 52) stmts.deleteOldArchive.run(cnt - 52);
  stmts.clearWeekly.run();
  broadcastLeaderboard();
  log.info('Manual weekly reset by admin.');
  res.json({ success: true, archived: scores.length });
});

app.get('/api/admin/weekly-archive', adminMw, (_, res) => res.json(stmts.getArchives.all()));

// ── Chat ───────────────────────────────────────────────────────

app.post('/api/chat/session', authMw, (req, res) => {
  let session = stmts.getUserSession.get(req.user.id);
  if (!session) {
    const info = stmts.insertSession.run(req.user.id, req.user.username);
    session = stmts.getChatSession.get(info.lastInsertRowid);
    io.to('admin-room').emit('admin_new_chat', session);
  }
  res.json(session);
});

app.get('/api/chat/messages/:sessionId', authMw, (req, res) => {
  const sid     = parseInt(req.params.sessionId);
  if (isNaN(sid)) return res.status(400).json({ error: 'Invalid session ID' });
  const session = stmts.getChatSession.get(sid);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (req.user.role !== 'admin' && session.user_id !== req.user.id)
    return res.status(403).json({ error: 'Access denied' });
  res.json({ session, messages: stmts.getMessages.all(sid) });
});

app.post('/api/chat/messages/:sessionId', authMw, rateLimit(60, 60_000), (req, res) => {
  const sid     = parseInt(req.params.sessionId);
  if (isNaN(sid)) return res.status(400).json({ error: 'Invalid session ID' });
  const session = stmts.getChatSession.get(sid);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (req.user.role !== 'admin' && session.user_id !== req.user.id)
    return res.status(403).json({ error: 'Access denied' });
  if (session.status === 'closed')
    return res.status(400).json({ error: 'This chat session is closed' });

  const { message } = req.body || {};
  if (!message || typeof message !== 'string' || !message.trim())
    return res.status(400).json({ error: 'Message cannot be empty' });
  if (message.length > 1000)
    return res.status(400).json({ error: 'Message too long (max 1000 characters)' });

  const info = stmts.insertMessage.run(sid, req.user.id, req.user.username, req.user.role, message.trim());
  const msg  = {
    id: info.lastInsertRowid, sessionId: sid, userId: req.user.id,
    username: req.user.username, role: req.user.role,
    message: message.trim(), createdAt: new Date().toISOString(),
  };
  stmts.updateSessionMsg.run(msg.createdAt, sid);
  io.to('chat-' + sid).emit('chat_message', msg);
  io.to('admin-room').emit('admin_chat_update', { sessionId: sid, msg });
  res.json(msg);
});

app.get('/api/admin/chat/sessions', adminMw, (_, res) => {
  const sessions = stmts.getAllSessions.all().map(s => ({
    ...s, unread: stmts.countUnread.get(s.session_id, s.session_id).cnt,
  }));
  res.json(sessions);
});

app.post('/api/admin/chat/sessions/:sid/close', adminMw, (req, res) => {
  const sid     = parseInt(req.params.sid);
  const session = stmts.getChatSession.get(sid);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  stmts.closeSession.run(sid);
  io.to('chat-' + sid).emit('chat_closed', { sessionId: sid });
  io.to('admin-room').emit('admin_chat_update', { sessionId: sid, status: 'closed' });
  res.json({ success: true });
});

// ════════════════════════════════════════════════════════════════
// SOCKET.IO
// ════════════════════════════════════════════════════════════════

io.use((socket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;
  try { socket.user = token ? jwt.verify(token, JWT_SECRET) : null; } catch { socket.user = null; }
  next();
});

io.on('connection', socket => {
  socket.emit('leaderboard_update', getLeaderboard());
  if (socket.user?.role === 'admin') socket.join('admin-room');

  socket.on('tab_switch', ({ userId } = {}) => {
    if (!socket.user || socket.user.id !== userId) return;
    // [FIX] Hanya update game yang memang milik user ini
    sqlite.prepare(
      'UPDATE game_logs SET tab_switched = 1 WHERE user_id = ? AND id = (SELECT id FROM game_logs WHERE user_id = ? ORDER BY played_at DESC LIMIT 1)'
    ).run(userId, userId);
    io.to('admin-room').emit('admin_alert', { type: 'tab_switch', userId, username: socket.user.username });
  });

  socket.on('join_chat', ({ sessionId }) => {
    if (!socket.user) return;
    const session = stmts.getChatSession.get(sessionId);
    if (!session) return;
    if (socket.user.role !== 'admin' && session.user_id !== socket.user.id) return;
    socket.join('chat-' + sessionId);
    stmts.upsertRead.run(sessionId, socket.user.id, new Date().toISOString());
  });

  socket.on('disconnect', () => {});
});

// ── Global Error Handler ───────────────────────────────────────

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  log.error('Unhandled error:', err.message, err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

// ════════════════════════════════════════════════════════════════
// SCHEDULER & LIFECYCLE
// ════════════════════════════════════════════════════════════════

function scheduleWeeklyReset() {
  const now = new Date(), day = now.getDay();
  // [FIX] Sebelumnya: day === 1 ? 7 : ... → Jika server start hari Senin,
  // daysUntil = 7 sehingga reset selalu ditunda 7 hari penuh.
  // SEKARANG: selalu hitung ke Senin 00:00 BERIKUTNYA yang benar-benar di masa depan.
  const daysUntil = day === 1 ? 7 : (8 - day) % 7;
  const next = new Date(now);
  next.setDate(now.getDate() + daysUntil);
  next.setHours(0, 0, 0, 0);
  // Edge case: jika next masih sama atau lebih awal dari now (mis. tepat jam 00:00 Senin)
  if (next <= now) next.setDate(next.getDate() + 7);
  const ms = next - now;

  setTimeout(() => {
    const scores = stmts.getAllWeekly.all();
    stmts.insertArchive.run(new Date().toISOString(), JSON.stringify(scores));
    const cnt = stmts.countArchives.get().cnt;
    if (cnt > 52) stmts.deleteOldArchive.run(cnt - 52);
    stmts.clearWeekly.run();
    broadcastLeaderboard();
    log.info('Automatic weekly reset complete.');
    scheduleWeeklyReset();
  }, ms);

  log.info(`Next weekly reset in ${Math.round(ms / 3_600_000)} hours`);
}
scheduleWeeklyReset();

function shutdown() {
  log.info('Shutting down gracefully...');
  server.close(() => {
    sqlite.close();
    log.info('Database closed. Server stopped.');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000);
}
process.on('SIGINT',  shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, () => {
  log.info(`♟  Beat The Engine running at http://localhost:${PORT}`);
  log.info(`   Admin: http://localhost:${PORT}/admin.html`);
  if (!IS_PROD) log.warn('   Dev mode — change passwords before deploying!');
});