'use strict';

/**
 * ratingEngine.js — BTE | Beat The Engine
 *
 * CHANGELOG v1.1.0:
 * - [FIX] Pembulatan ganda dihilangkan: `change` tidak lagi dibulatkan
 *         sebelum ditambahkan ke ratingBefore. Hanya hasil akhir
 *         (pointsAfter & pointsChange) yang dibulatkan sekali.
 *         Ini mencegah akumulasi floating point error seiring waktu.
 * - [IMPROVEMENT] Komentar diperjelas dengan contoh nyata
 */

/**
 * Hitung perubahan rating untuk satu game.
 *
 * Rumus:
 *   base  = performanceScore × K_FACTOR
 *   win:  +base + questBonus
 *   draw: +base × DRAW_FACTOR + questBonus
 *   loss: -base × LOSS_FACTOR + questBonus
 *
 * Contoh (PS=80, menang, K=0.5):
 *   base   = 80 × 0.5 = 40
 *   change = 40 + questBonus
 *
 * Rating minimum dikunci di 0 (tidak bisa negatif).
 *
 * @param {object} params
 * @param {number} params.performanceScore  - PS hasil analyzeGame (0–100)
 * @param {number} params.result            - 1=menang, 0.5=draw, 0=kalah
 * @param {number} params.ratingBefore      - total_points sebelum game
 * @param {number} params.questBonus        - bonus poin dari daily quest (default 0)
 * @param {object} params.factors           - { kFactor, drawFactor, lossFactor }
 *
 * @returns {{ pointsChange: number, pointsBefore: number, pointsAfter: number }}
 */
function calcRatingChange({
  performanceScore,
  result,
  ratingBefore,
  questBonus = 0,
  factors    = {},
}) {
  const K    = factors.kFactor    ?? 0.5;
  const DRAW = factors.drawFactor ?? 0.25;
  const LOSS = factors.lossFactor ?? 0.8;

  const base = performanceScore * K;
  let change;

  if (result === 1) {
    change = base + questBonus;
  } else if (result === 0.5) {
    change = base * DRAW + questBonus;
  } else {
    change = -(base * LOSS) + questBonus;
  }

  // [FIX] Tidak ada pembulatan di sini — cegah akumulasi error.
  // Pembulatan hanya dilakukan SEKALI di bawah pada hasil akhir.

  const rawTotal = ratingBefore + change;

  // Floor di 0: rating tidak bisa negatif
  // Jika rawTotal negatif, change disesuaikan agar pointsAfter = 0
  const pointsAfter  = Math.round(Math.max(0, rawTotal) * 10) / 10;
  const pointsChange = Math.round((pointsAfter - ratingBefore) * 10) / 10;

  return {
    pointsChange,
    pointsBefore: ratingBefore,
    pointsAfter,
  };
}

/**
 * Ambil faktor rating dari CONFIG yang aktif.
 *
 * @param {object} CONFIG - live config dari config.js
 * @returns {{ kFactor, drawFactor, lossFactor }}
 */
function factorsFromConfig(CONFIG) {
  return {
    kFactor:    CONFIG.ratingKFactor    ?? 0.5,
    drawFactor: CONFIG.ratingDrawFactor ?? 0.25,
    lossFactor: CONFIG.ratingLossFactor ?? 0.8,
  };
}

module.exports = { calcRatingChange, factorsFromConfig };
