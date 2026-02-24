'use strict';

/**
 * helpers.js — BTE | Beat The Engine
 *
 * CHANGELOG v1.1.0:
 * - [FIX] checkDailyQuest: race condition diatasi dengan atomic DB update
 *         menggunakan UPDATE ... WHERE ... RETURNING pattern.
 *         Tidak lagi baca daily_games dari memori lalu tulis — semua
 *         dilakukan dalam satu operasi DB yang atomik.
 * - [FIX] validateSubmission: tambah validasi panjang moves array (max 500)
 *         untuk mencegah payload raksasa melewati validasi awal
 */

let _io = null;

function init(io) {
  _io = io;
}

// ── Daily Quest ────────────────────────────────────────────────

/**
 * Cek dan update daily quest progress untuk user — ATOMIC.
 *
 * SEBELUMNYA (bermasalah):
 *   const dailyGames = isNewDay ? 1 : user.daily_games + 1;
 *   stmts.updateDailyGames.run(dailyGames, today, user.id);
 *   → Jika 2 request masuk bersamaan, keduanya baca daily_games = 3
 *     lalu keduanya update ke 4, padahal seharusnya 5.
 *
 * SEKARANG (fix):
 *   Gunakan UPDATE dengan kondisi atomik di DB:
 *   - Jika hari ini sama → INCREMENT daily_games + 1
 *   - Jika hari baru → RESET ke 1
 *   Lalu baca nilai hasil update.
 *   SQLite serializes writes — tidak ada race condition.
 *
 * @param {object} user    - row dari tabel users
 * @param {object} CONFIG  - live config
 * @returns {{ dailyGames, questBonus, questComplete, countsForLeaderboard }}
 */
function checkDailyQuest(user, CONFIG) {
  const { sqlite } = require('./db');

  const today = new Date().toISOString().slice(0, 10);

  // Atomic update: satu SQL statement, tidak ada read-then-write
  // SQLite guarantees serialized writes, so this is race-condition-free
  sqlite.prepare(`
    UPDATE users SET
      daily_games    = CASE WHEN last_game_date = ? THEN daily_games + 1 ELSE 1 END,
      last_game_date = ?
    WHERE id = ?
  `).run(today, today, user.id);

  // Baca nilai yang baru setelah update
  const updated    = sqlite.prepare('SELECT daily_games FROM users WHERE id = ?').get(user.id);
  const dailyGames = updated ? updated.daily_games : 1;

  const questBonus = dailyGames === CONFIG.questGameTarget
    ? CONFIG.questBonusAmount
    : 0;

  return {
    dailyGames,
    questBonus,
    questComplete:        dailyGames >= CONFIG.questGameTarget,
    countsForLeaderboard: dailyGames <= CONFIG.maxDailyScoredGames,
  };
}

// ── Submission Validation ──────────────────────────────────────

/**
 * Validasi data game yang dikirim client.
 *
 * IMPROVEMENT: tambah batas max moves (500) untuk cegah payload abuse.
 *
 * @returns {string[]} - array error messages (kosong = valid)
 */
function validateSubmission({ evals, moves, result, moveTimes }) {
  const errors = [];

  if (!Array.isArray(moves) || moves.length < 5)
    errors.push('Minimum 5 moves required');
  if (Array.isArray(moves) && moves.length > 500)
    errors.push('Too many moves (max 500)');

  if (!Array.isArray(evals) || evals.length < 5)
    errors.push('Minimum 5 eval entries required');
  if (Array.isArray(evals) && Array.isArray(moves) && evals.length !== moves.length)
    errors.push('Eval count must match move count');
  if (![0, 0.5, 1].includes(result))
    errors.push('Result must be 0, 0.5, or 1');

  const uciRe = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
  if (Array.isArray(moves)) {
    const bad = moves.find(m => typeof m !== 'string' || !uciRe.test(m));
    if (bad) errors.push(`Invalid UCI move: "${bad}"`);
  }

  if (Array.isArray(evals)) {
    for (const e of evals) {
      if (typeof e.before !== 'number' || typeof e.after !== 'number') {
        errors.push('Eval entries need numeric before/after'); break;
      }
      if (Math.abs(e.before) > 30000 || Math.abs(e.after) > 30000) {
        errors.push('Eval values out of range'); break;
      }
    }
    if (evals.length >= 10) {
      const zeroCpCount = evals.filter(e => e.before === e.after).length;
      if (zeroCpCount / evals.length > 0.95)
        errors.push('Suspicious eval data: all moves have identical before/after values');
    }
  }

  if (Array.isArray(moveTimes)) {
    const badT = moveTimes.find(t => typeof t !== 'number' || t < 0 || t > 600_000);
    if (badT !== undefined) errors.push('Invalid move timing data');
  }

  return errors;
}

// ── Leaderboard ────────────────────────────────────────────────

function getLeaderboard() {
  const { stmts } = require('./db');
  return stmts.getLeaderboard.all();
}

function broadcastLeaderboard() {
  if (_io) _io.emit('leaderboard_update', getLeaderboard());
}

module.exports = {
  init,
  checkDailyQuest,
  validateSubmission,
  getLeaderboard,
  broadcastLeaderboard,
};
