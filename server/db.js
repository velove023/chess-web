'use strict';

/**
 * db.js
 * SQLite setup: schema, migrations, dan semua prepared statements.
 * Export: { sqlite, stmts }
 */

const Database = require('better-sqlite3');
const { DB_PATH, log } = require('./config');

// ── Connect ────────────────────────────────────────────────────

const sqlite = new Database(DB_PATH);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

// ── Schema ─────────────────────────────────────────────────────

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    username        TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    email           TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    password        TEXT    NOT NULL,
    role            TEXT    NOT NULL DEFAULT 'user',
    banned          INTEGER NOT NULL DEFAULT 0,
    ip              TEXT    NOT NULL DEFAULT '',
    daily_games     INTEGER NOT NULL DEFAULT 0,
    last_game_date  TEXT    NOT NULL DEFAULT '',
    created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS game_logs (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id           INTEGER NOT NULL,
    username          TEXT    NOT NULL,
    time_control      TEXT    NOT NULL,
    result            REAL    NOT NULL,
    performance_score REAL    NOT NULL,
    pure_accuracy     REAL,
    quality_label     TEXT,
    quality_color     TEXT,
    breakdown         TEXT,
    book_moves        INTEGER,
    post_book_moves   INTEGER,
    anomaly           TEXT,
    eval_suspicious   INTEGER NOT NULL DEFAULT 0,
    eval_warnings     TEXT,
    quest_bonus       REAL    NOT NULL DEFAULT 0,
    tab_switched      INTEGER NOT NULL DEFAULT 0,
    player_color      TEXT    NOT NULL DEFAULT 'white',
    moves             TEXT,
    evals             TEXT,
    ip                TEXT,
    played_at         TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS weekly_scores (
    user_id       INTEGER PRIMARY KEY,
    username      TEXT    NOT NULL,
    total_points  REAL    NOT NULL DEFAULT 0,
    games         INTEGER NOT NULL DEFAULT 0,
    best_ps       REAL    NOT NULL DEFAULT 0,
    avg_ps        REAL    NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS weekly_archive (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    week     TEXT    NOT NULL,
    scores   TEXT    NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reset_tokens (
    token      TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS revoked_tokens (
    token      TEXT    PRIMARY KEY,
    revoked_at TEXT    NOT NULL DEFAULT (datetime('now')),
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS articles (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT    NOT NULL,
    slug       TEXT    NOT NULL UNIQUE,
    content    TEXT    NOT NULL,
    category   TEXT    NOT NULL DEFAULT 'general',
    published  INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS chat_sessions (
    session_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    username   TEXT    NOT NULL,
    status     TEXT    NOT NULL DEFAULT 'open',
    created_at TEXT    NOT NULL DEFAULT (datetime('now')),
    last_msg   TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    username   TEXT    NOT NULL,
    role       TEXT    NOT NULL,
    message    TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (session_id) REFERENCES chat_sessions(session_id)
  );

  CREATE TABLE IF NOT EXISTS chat_reads (
    session_id INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    read_at    TEXT    NOT NULL,
    PRIMARY KEY (session_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS config (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pages (
    name       TEXT PRIMARY KEY,
    content    TEXT NOT NULL,
    updated_at TEXT,
    updated_by TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_game_logs_user_id    ON game_logs(user_id);
  CREATE INDEX IF NOT EXISTS idx_game_logs_played_at  ON game_logs(played_at);
  CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id);
  CREATE INDEX IF NOT EXISTS idx_revoked_tokens_expires ON revoked_tokens(expires_at);
`);

// ── Migrations (idempotent) ────────────────────────────────────

for (const migration of [
  `ALTER TABLE game_logs ADD COLUMN eval_suspicious INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE game_logs ADD COLUMN eval_warnings TEXT`,
  `ALTER TABLE weekly_scores ADD COLUMN total_points REAL NOT NULL DEFAULT 0`,
  `ALTER TABLE weekly_scores ADD COLUMN avg_ps REAL NOT NULL DEFAULT 0`,
  `ALTER TABLE game_logs ADD COLUMN player_color TEXT NOT NULL DEFAULT 'white'`,
]) {
  try { sqlite.exec(migration); } catch (_) { /* column already exists */ }
}

log.info('SQLite database ready:', DB_PATH);

// ── Prepared Statements ────────────────────────────────────────

const stmts = {
  // Users
  getUserById:      sqlite.prepare('SELECT * FROM users WHERE id = ?'),
  getUserByName:    sqlite.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE'),
  getUserByEmail:   sqlite.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE'),
  getUsersByIP:     sqlite.prepare("SELECT COUNT(*) as cnt FROM users WHERE ip = ? AND ip NOT IN ('','::1','127.0.0.1','::ffff:127.0.0.1')"),
  insertUser:       sqlite.prepare('INSERT INTO users (username, email, password, role, ip) VALUES (?, ?, ?, ?, ?)'),
  updateUserIP:     sqlite.prepare('UPDATE users SET ip = ? WHERE id = ?'),
  updateUserBanned: sqlite.prepare('UPDATE users SET banned = ? WHERE id = ?'),
  updateDailyGames: sqlite.prepare('UPDATE users SET daily_games = ?, last_game_date = ? WHERE id = ?'),
  updatePassword:   sqlite.prepare('UPDATE users SET password = ? WHERE id = ?'),
  countAllUsers:    sqlite.prepare('SELECT COUNT(*) as cnt FROM users'),
  getAllUsers:       sqlite.prepare('SELECT * FROM users ORDER BY created_at DESC'),

  // Game logs
  insertGame: sqlite.prepare(`
    INSERT INTO game_logs
      (user_id, username, time_control, result, performance_score, pure_accuracy,
       quality_label, quality_color, breakdown, book_moves, post_book_moves,
       anomaly, eval_suspicious, eval_warnings, quest_bonus, tab_switched, player_color, moves, evals, ip)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  getGamesByUser:   sqlite.prepare('SELECT * FROM game_logs WHERE user_id = ? ORDER BY played_at DESC LIMIT ? OFFSET ?'),
  countGamesByUser: sqlite.prepare('SELECT COUNT(*) as cnt FROM game_logs WHERE user_id = ?'),
  getGameById:      sqlite.prepare('SELECT * FROM game_logs WHERE id = ? AND user_id = ?'),
  getAllGames:       sqlite.prepare('SELECT * FROM game_logs ORDER BY played_at DESC LIMIT ? OFFSET ?'),
  countAllGames:    sqlite.prepare('SELECT COUNT(*) as cnt FROM game_logs'),
  getFlaggedGames:  sqlite.prepare("SELECT * FROM game_logs WHERE json_extract(anomaly, '$.suspected') = 1 ORDER BY played_at DESC"),
  pruneGameLogs:    sqlite.prepare(`
    DELETE FROM game_logs
    WHERE user_id = ? AND id NOT IN (
      SELECT id FROM game_logs WHERE user_id = ? ORDER BY played_at DESC LIMIT 5000
    )
  `),

  // Leaderboard / weekly
  getWeeklyScore: sqlite.prepare('SELECT * FROM weekly_scores WHERE user_id = ?'),
  upsertWeekly:   sqlite.prepare(`
    INSERT INTO weekly_scores (user_id, username, total_points, games, best_ps, avg_ps)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      total_points = excluded.total_points,
      games        = excluded.games,
      best_ps      = excluded.best_ps,
      avg_ps       = excluded.avg_ps,
      username     = excluded.username
  `),
  getLeaderboard: sqlite.prepare(`
    SELECT *, ROW_NUMBER() OVER (ORDER BY total_points DESC) as rank
    FROM weekly_scores
    ORDER BY total_points DESC
    LIMIT 10
  `),
  clearWeekly:      sqlite.prepare('DELETE FROM weekly_scores'),
  getAllWeekly:      sqlite.prepare('SELECT * FROM weekly_scores'),

  // Archive
  insertArchive:    sqlite.prepare('INSERT INTO weekly_archive (week, scores) VALUES (?, ?)'),
  getArchives:      sqlite.prepare('SELECT * FROM weekly_archive ORDER BY week DESC LIMIT 52'),
  countArchives:    sqlite.prepare('SELECT COUNT(*) as cnt FROM weekly_archive'),
  deleteOldArchive: sqlite.prepare('DELETE FROM weekly_archive WHERE id IN (SELECT id FROM weekly_archive ORDER BY week ASC LIMIT ?)'),

  // Password reset
  insertResetToken:   sqlite.prepare('INSERT OR REPLACE INTO reset_tokens (token, user_id, expires_at) VALUES (?, ?, ?)'),
  getResetToken:      sqlite.prepare('SELECT * FROM reset_tokens WHERE token = ?'),
  deleteResetToken:   sqlite.prepare('DELETE FROM reset_tokens WHERE token = ?'),
  deleteUserTokens:   sqlite.prepare('DELETE FROM reset_tokens WHERE user_id = ?'),
  cleanExpiredTokens: sqlite.prepare('DELETE FROM reset_tokens WHERE expires_at < ?'),

  // Articles
  getArticles:      sqlite.prepare('SELECT id, title, slug, category, content, created_at FROM articles WHERE published = 1 ORDER BY created_at DESC'),
  getArticleBySlug: sqlite.prepare('SELECT * FROM articles WHERE slug = ? AND published = 1'),
  getAllArticles:    sqlite.prepare('SELECT * FROM articles ORDER BY created_at DESC'),
  getArticleById:   sqlite.prepare('SELECT * FROM articles WHERE id = ?'),
  insertArticle:    sqlite.prepare('INSERT INTO articles (title, slug, content, category, published) VALUES (?, ?, ?, ?, ?)'),
  updateArticle:    sqlite.prepare('UPDATE articles SET title=?, content=?, category=?, published=? WHERE id=?'),
  deleteArticle:    sqlite.prepare('DELETE FROM articles WHERE id = ?'),

  // Pages
  getPage:    sqlite.prepare('SELECT * FROM pages WHERE name = ?'),
  upsertPage: sqlite.prepare('INSERT OR REPLACE INTO pages (name, content, updated_at, updated_by) VALUES (?, ?, ?, ?)'),

  // Chat
  getChatSession:   sqlite.prepare('SELECT * FROM chat_sessions WHERE session_id = ?'),
  getUserSession:   sqlite.prepare("SELECT * FROM chat_sessions WHERE user_id = ? AND status != 'closed' LIMIT 1"),
  insertSession:    sqlite.prepare('INSERT INTO chat_sessions (user_id, username) VALUES (?, ?)'),
  closeSession:     sqlite.prepare("UPDATE chat_sessions SET status = 'closed' WHERE session_id = ?"),
  getAllSessions:    sqlite.prepare('SELECT * FROM chat_sessions ORDER BY created_at DESC'),
  updateSessionMsg: sqlite.prepare('UPDATE chat_sessions SET last_msg = ? WHERE session_id = ?'),
  getMessages:      sqlite.prepare('SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC'),
  insertMessage:    sqlite.prepare('INSERT INTO chat_messages (session_id, user_id, username, role, message) VALUES (?, ?, ?, ?, ?)'),
  countUnread:      sqlite.prepare(`
    SELECT COUNT(*) as cnt FROM chat_messages
    WHERE session_id = ?
      AND role != 'admin'
      AND created_at > COALESCE(
        (SELECT read_at FROM chat_reads WHERE session_id = ? AND user_id = 1),
        '1970-01-01'
      )
  `),
  upsertRead: sqlite.prepare('INSERT OR REPLACE INTO chat_reads (session_id, user_id, read_at) VALUES (?, ?, ?)'),

  // Revoked tokens
  insertRevoked:      sqlite.prepare('INSERT OR IGNORE INTO revoked_tokens (token, expires_at) VALUES (?, ?)'),
  checkRevoked:       sqlite.prepare('SELECT 1 FROM revoked_tokens WHERE token = ?'),
  cleanRevokedTokens: sqlite.prepare('DELETE FROM revoked_tokens WHERE expires_at < ?'),
};

// Bersihkan token expired setiap jam
setInterval(() => {
  stmts.cleanExpiredTokens.run(Date.now());
  stmts.cleanRevokedTokens.run(Date.now());
}, 3_600_000);

module.exports = { sqlite, stmts };