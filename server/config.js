'use strict';

/**
 * config.js — BTE | Beat The Engine
 *
 * CHANGELOG v1.1.0:
 * - [FIX] CONFIG reload sekarang atomik: object baru di-assign sekaligus,
 *         bukan memodifikasi object lama yang sedang dibaca request lain.
 *         Ini menghilangkan window race condition saat admin trigger reload.
 * - [FIX] JWT_SECRET error message lebih jelas
 * - [IMPROVEMENT] Tambah SITE_URL env var ke exports
 */

const path = require('path');

// ── Environment ────────────────────────────────────────────────

const PORT     = parseInt(process.env.PORT) || 3000;
const IS_PROD  = process.env.NODE_ENV === 'production';
const DB_PATH  = process.env.DB_PATH || path.join(__dirname, '../chess-arena.db');
const SITE_URL = process.env.SITE_URL || process.env.BASE_URL || `http://localhost:${PORT}`;

const JWT_SECRET = process.env.JWT_SECRET || (IS_PROD
  ? (() => {
      throw new Error(
        'JWT_SECRET environment variable is required in production!\n' +
        'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))"'
      );
    })()
  : 'chess_arena_dev_secret_NOT_FOR_PROD'
);

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim())
  : ['http://localhost:3000'];

// ── Logger ─────────────────────────────────────────────────────

const log = {
  info:  (...a) => console.log('[INFO] ',  new Date().toISOString(), ...a),
  warn:  (...a) => console.warn('[WARN] ',  new Date().toISOString(), ...a),
  error: (...a) => console.error('[ERROR]', new Date().toISOString(), ...a),
};

// ── Live Config (load/save dari DB) ───────────────────────────

let _sqlite = null;

function init(sqlite) {
  _sqlite = sqlite;
}

function loadConfig() {
  // Default values — di-override oleh nilai di DB jika ada
  const defaults = {
    // Rating engine
    ratingKFactor:    0.5,
    ratingDrawFactor: 0.25,
    ratingLossFactor: 0.8,
    // Anti-cheat
    maxDailyScoredGames: 10,
    flagPsAbove:         95,
    instantMovesMs:      150,
    inhumanTimingMs:     300,
    inhumanStdDevMs:     100,
    maxAccountsPerIp:    3,
    // Game — Stockfish depth per time control
    // Bullet: cepat tapi tetap kuat | Blitz: seimbang | Rapid: maksimal
    stockfishDepth:      14, // fallback global (backward compat)
    stockfishDepthBullet: 14,
    stockfishDepthBlitz:  16,
    stockfishDepthRapid:  18,
    // Eval worker depth — worker terpisah khusus eval/akurasi
    // Bisa lebih tinggi dari engine karena tidak mengganggu engine bermain
    // 0 = ikuti engine depth
    stockfishEvalDepthBullet: 16,
    stockfishEvalDepthBlitz:  18,
    stockfishEvalDepthRapid:  20,
    // Quest
    questBonusAmount:    50,
    questGameTarget:     3,
    // PS weights per time control
    weights: {
      bullet: { result: 0.60, accuracy: 0.10, time: 0.30 },
      blitz:  { result: 0.50, accuracy: 0.30, time: 0.20 },
      rapid:  { result: 0.40, accuracy: 0.50, time: 0.10 },
    },
    // Ads & branding
    adsense:     { publisherId:'', bannerSlot:'', infeedSlot:'', anchorSlot:'' },
    siteName:    'Beat The Engine',
    siteTagline: 'Play, Compete & Improve',
    updatedAt:   new Date().toISOString(),
    updatedBy:   'system',
  };

  if (_sqlite) {
    try {
      const rows = _sqlite.prepare('SELECT key, value FROM config').all();
      for (const { key, value } of rows) {
        try { defaults[key] = JSON.parse(value); } catch { defaults[key] = value; }
      }
    } catch (e) {
      log.warn('Failed to load config from DB, using defaults:', e.message);
    }
  }

  return defaults;
}

function saveConfig(cfg) {
  if (!_sqlite) throw new Error('config.init(sqlite) belum dipanggil');
  const upsert = _sqlite.prepare('INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)');
  const save   = _sqlite.transaction((c) => {
    for (const [k, v] of Object.entries(c)) {
      upsert.run(k, JSON.stringify(v));
    }
  });
  save(cfg);
}

// [FIX] CONFIG adalah reference ke object yang di-assign secara atomik.
// Setiap reload() membuat object BARU lalu assign ke _configRef.current.
// Request yang sedang berjalan akan selesai dengan snapshot lama (ok),
// request baru akan dapat snapshot baru.
// Tidak ada lagi window di mana object lama dimodifikasi sebagian.

const _configRef = { current: {} };

function reload() {
  // Buat object baru — tidak memodifikasi object lama
  _configRef.current = Object.freeze(loadConfig());
  return _configRef.current;
}

// Getter: selalu kembalikan reference terbaru
// Pakai sebagai: cfg.CONFIG (bukan const CONFIG = cfg.CONFIG di module level)
Object.defineProperty(module.exports ?? {}, '_placeholder', {}); // for hoisting
const configExports = {
  PORT, IS_PROD, DB_PATH, JWT_SECRET, ALLOWED_ORIGINS, SITE_URL,
  log,
  init, reload, saveConfig,
  get CONFIG() { return _configRef.current; },
};

module.exports = configExports;