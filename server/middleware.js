'use strict';

/**
 * middleware.js — BTE | Beat The Engine
 * 
 * CHANGELOG v1.1.0:
 * - [FIX] getIP: validasi x-forwarded-for header, hanya percaya jika
 *         server di-set trust proxy (IS_PROD) — cegah IP spoofing
 * - [FIX] rateLimit: tambah cleanup berkala agar Map tidak tumbuh tak terbatas
 * - [FIX] authMw: cek user.banned langsung di middleware (bukan hanya di route)
 * - [IMPROVEMENT] revokeToken: validasi token string sebelum insert DB
 */

const jwt = require('jsonwebtoken');
const { JWT_SECRET, IS_PROD, log } = require('./config');

// ── IP Detection ───────────────────────────────────────────────
//
// SECURITY:
// x-forwarded-for hanya dipercaya di production (IS_PROD = trust proxy).
// Di development, header ini bisa di-spoof siapapun.
// Di production, pastikan Express diset `app.set('trust proxy', 1)`
// sehingga req.ip sudah benar dari Express itu sendiri.
//
// Fallback chain: x-forwarded-for (prod only) → socket remote addr → ''

function getIP(req) {
  if (IS_PROD) {
    // Di production dengan `trust proxy`, Express sudah meng-handle ini
    // via req.ip. Tapi untuk kompatibilitas dengan socket connection
    // yang tidak punya req.ip, kita tetap fallback ke header.
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) {
      // Ambil IP pertama (client asli) — strip whitespace
      const first = forwarded.split(',')[0].trim();
      // Validasi format IPv4/IPv6 sederhana
      if (/^[\d.:a-fA-F]+$/.test(first)) return first;
    }
  }
  // Di development atau jika header tidak ada/tidak valid, gunakan socket addr
  return req.socket?.remoteAddress || req.ip || '';
}

// ── Rate Limiter ───────────────────────────────────────────────
//
// In-memory rate limiter. Cukup untuk single-instance deployment.
// Untuk multi-instance (cluster/PM2), gunakan Redis-backed limiter.
//
// IMPROVEMENT: cleanup berkala agar Map tidak leak memori
// di server yang berjalan lama dengan banyak IP unik.

function rateLimit(max, windowMs) {
  const hits = new Map();

  // Bersihkan entri expired setiap 5 menit
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, data] of hits.entries()) {
      if (now - data.start > windowMs) hits.delete(key);
    }
  }, 5 * 60 * 1000);

  // Pastikan interval tidak mencegah proses exit
  if (cleanupInterval.unref) cleanupInterval.unref();

  return (req, res, next) => {
    const key  = getIP(req);
    const now  = Date.now();
    const data = hits.get(key) || { count: 0, start: now };

    if (now - data.start > windowMs) {
      data.count = 0;
      data.start = now;
    }
    data.count++;
    hits.set(key, data);

    if (data.count > max) {
      // Tambah header standar untuk rate limiting
      res.set('Retry-After', Math.ceil(windowMs / 1000));
      return res.status(429).json({ error: 'Too many requests, slow down.' });
    }
    next();
  };
}

// ── Auth Middleware ────────────────────────────────────────────

/**
 * authMw: wajib login.
 * Inject req.user dari JWT token di header Authorization.
 * 
 * IMPROVEMENT: cek user.banned di sini sehingga banned user
 * tidak perlu sampai ke route handler.
 */
function authMw(req, res, next) {
  const { stmts } = require('./db');
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });

  try {
    const payload = jwt.verify(token, JWT_SECRET);

    // Cek apakah token sudah di-revoke (logout)
    if (stmts.checkRevoked.get(token)) {
      return res.status(401).json({ error: 'Token revoked' });
    }

    // [FIX] Cek banned status langsung di DB — jangan hanya percaya JWT payload
    // karena admin bisa ban user kapan saja tanpa token expiry
    const user = stmts.getUserById.get(payload.id);
    if (!user) return res.status(401).json({ error: 'User not found' });
    if (user.banned) return res.status(403).json({ error: 'Account banned' });

    req.user  = payload;
    req.token = token;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }
}

/**
 * adminMw: wajib login + role admin.
 */
function adminMw(req, res, next) {
  authMw(req, res, () => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin only' });
    }
    next();
  });
}

// ── JWT Revocation ─────────────────────────────────────────────

/**
 * Simpan token ke daftar revoked (dipakai saat logout).
 * 
 * [FIX] Validasi bahwa token adalah string sebelum insert ke DB.
 * 
 * @param {string} token     - JWT token string
 * @param {number} expiresAt - Timestamp (ms) kapan token expire
 */
function revokeToken(token, expiresAt) {
  if (typeof token !== 'string' || !token) return;
  if (typeof expiresAt !== 'number' || isNaN(expiresAt)) return;

  const { stmts } = require('./db');
  try {
    stmts.insertRevoked.run(token, expiresAt);
  } catch (e) {
    log.error('revokeToken error:', e.message);
  }
}

module.exports = { getIP, rateLimit, authMw, adminMw, revokeToken };
