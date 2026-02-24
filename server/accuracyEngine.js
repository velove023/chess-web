/**
 * accuracyEngine.js
 * Core Performance Score & Accuracy Calculation Engine
 * Formula: 100 * e^(-0.0035 * |delta_cp|)
 *
 * FIXES v1.5.0:
 * - Input validation di analyzeGame (null evals, invalid result, unknown timeControl)
 * - Weight validation dipindah ke engine sendiri via validateWeights()
 * - cpLoss di-cap SEBELUM masuk moves_detail (bukan hanya di cpToAccuracy)
 * - rawCpLoss tetap disimpan untuk keperluan debugging
 * - Magic numbers di validateEvals dijadikan konstanta bernama
 * - SUSPICIOUS_ZERO_LOSS_PCT turun dari 0.85 → 0.70 (lebih sensitif)
 * - calcWeightedScore diintegrasikan ke pipeline analyzeGame (param opsional)
 * - calcWeightedScore juga bisa dipanggil standalone seperti sebelumnya
 * - moves_detail hanya dikembalikan jika includeDetail: true (hemat memori)
 * - Semua edge case pada initialTime/timeLeft ditangani dengan aman
 */

'use strict';

// ─── KONSTANTA UTAMA ────────────────────────────────────────────────────────

/** Jumlah half-moves awal yang dianggap sebagai opening book (diabaikan dari kalkulasi) */
const BOOK_MOVE_LIMIT = 20;

/** Cap centipawn loss per move — mencegah satu blunder merusak seluruh metrik */
const MAX_CP_LOSS = 1000;

/** Minimum post-book moves agar kalkulasi dianggap valid */
const MIN_POST_BOOK_MOVES = 5;

// ─── KONSTANTA VALIDASI EVAL ─────────────────────────────────────────────────

/** Persentase minimum zero-cp-loss moves untuk dianggap suspicious (0.70 = 70%) */
const SUSPICIOUS_ZERO_LOSS_PCT = 0.70;

/** Rata-rata cp loss di bawah nilai ini dianggap inhuman (satuan centipawn) */
const INHUMAN_AVG_LOSS_THRESHOLD = 2;

/** Jumlah minimum moves sebelum cek inhuman accuracy dijalankan */
const MIN_MOVES_FOR_INHUMAN_CHECK = 15;

/** Nilai absolut eval di luar range ini dianggap out-of-range / corrupt */
const MAX_SANE_EVAL = 30000;

// ─── TIME CONTROLS & WEIGHTS ─────────────────────────────────────────────────

/**
 * Bobot komponen Performance Score per time control.
 * Setiap entry HARUS menjumlahkan ke 1.0 — divalidasi saat startup
 * dan saat override diterima dari luar melalui validateWeights().
 */
const TIME_CONTROLS = {
  bullet: { result: 0.60, accuracy: 0.10, time: 0.30 },
  blitz:  { result: 0.50, accuracy: 0.30, time: 0.20 },
  rapid:  { result: 0.40, accuracy: 0.50, time: 0.10 },
};

// ─── QUALITY THRESHOLDS ───────────────────────────────────────────────────────

const QUALITY_THRESHOLDS = [
  { min: 95, label: 'Legendary',  color: '#ff6b6b' },
  { min: 85, label: 'Brilliant',  color: '#00bcd4' },
  { min: 75, label: 'Excellent',  color: '#4caf50' },
  { min: 65, label: 'Good',       color: '#8bc34a' },
  { min: 50, label: 'Average',    color: '#ffeb3b' },
  { min: 35, label: 'Inaccurate', color: '#ff9800' },
  { min: 0,  label: 'Poor',       color: '#f44336' },
];

// ─── STARTUP VALIDATION ───────────────────────────────────────────────────────

// Validasi default TIME_CONTROLS saat modul pertama kali diload.
// Jika ada yang salah di kode ini, akan langsung crash saat startup —
// jauh lebih baik daripada silent miscalculation.
(function _validateBuiltinWeights() {
  for (const [tc, w] of Object.entries(TIME_CONTROLS)) {
    const sum = +(w.result + w.accuracy + w.time).toFixed(5);
    if (Math.abs(sum - 1.0) > 0.001) {
      throw new Error(
        `[accuracyEngine] TIME_CONTROLS["${tc}"] weights must sum to 1.0, got ${sum}`
      );
    }
  }
})();

// ─── HELPERS ──────────────────────────────────────────────────────────────────

/**
 * Validasi bahwa object weights memiliki tiga komponen yang menjumlah ke 1.0.
 * Lempar Error jika tidak valid — dipakai oleh server saat menerima override.
 *
 * @param {Object} w - { result, accuracy, time }
 * @param {string} [label] - Label untuk pesan error (opsional)
 * @throws {Error} jika weights tidak valid
 */
function validateWeights(w, label = 'weights') {
  if (!w || typeof w !== 'object') {
    throw new Error(`[accuracyEngine] ${label}: weights harus berupa object`);
  }
  const fields = ['result', 'accuracy', 'time'];
  for (const f of fields) {
    if (typeof w[f] !== 'number' || isNaN(w[f]) || w[f] < 0) {
      throw new Error(`[accuracyEngine] ${label}.${f} harus berupa angka >= 0`);
    }
  }
  const sum = +(w.result + w.accuracy + w.time).toFixed(5);
  if (Math.abs(sum - 1.0) > 0.001) {
    throw new Error(`[accuracyEngine] ${label} weights harus berjumlah 1.0, dapat: ${sum}`);
  }
}

/**
 * Konversi centipawn loss ke akurasi menggunakan formula eksponensial.
 * Input sudah di-cap di MAX_CP_LOSS sebelum dipanggil, tapi fungsi ini
 * juga defensif dengan Math.min untuk keamanan ekstra.
 *
 * @param {number} cpLoss - centipawn loss (angka positif, sudah di-cap)
 * @returns {number} akurasi 0–100
 */
function cpToAccuracy(cpLoss) {
  const capped = Math.min(Math.abs(cpLoss), MAX_CP_LOSS);
  return 100 * Math.exp(-0.0035 * capped);
}

/**
 * Kembalikan quality label berdasarkan performance score.
 *
 * @param {number} score - Performance score 0–100
 * @returns {{ min: number, label: string, color: string }}
 */
function getQuality(score) {
  return (
    QUALITY_THRESHOLDS.find(q => score >= q.min) ||
    QUALITY_THRESHOLDS[QUALITY_THRESHOLDS.length - 1]
  );
}

// ─── VALIDASI EVAL ────────────────────────────────────────────────────────────

/**
 * Validasi array eval untuk mendeteksi manipulasi atau bug client-side.
 * Fungsi ini dijalankan terhadap post-book evals (bukan seluruh game).
 *
 * @param {Array<{before:number, after:number}>} evals
 * @returns {string[]} Array warning strings (kosong = bersih)
 */
function validateEvals(evals) {
  const warnings = [];

  if (!Array.isArray(evals) || evals.length < MIN_POST_BOOK_MOVES) {
    warnings.push('TOO_FEW_EVALS');
    return warnings;
  }

  // Cek persentase moves dengan zero cp loss
  // Gejala utama bug client-side di mana after = before karena
  // tidak menunggu respons Stockfish selesum sebelum push eval.
  const zeroCpLoss = evals.filter(e => e.before === e.after).length;
  const zeroPct = zeroCpLoss / evals.length;
  if (zeroPct > SUSPICIOUS_ZERO_LOSS_PCT) {
    warnings.push(`SUSPICIOUS_EVALS: ${Math.round(zeroPct * 100)}% of moves have zero cp loss`);
  }

  // Cek rata-rata cp loss inhuman (indikasi engine assistance)
  // Hanya dijalankan jika ada cukup moves untuk analisis yang bermakna
  if (evals.length >= MIN_MOVES_FOR_INHUMAN_CHECK) {
    // Hitung avg loss dari perspektif masing-masing sisi sudah di-handle
    // di calcPureAccuracy. Di sini kita pakai selisih mentah (tanpa perspektif)
    // hanya sebagai sanity check kasar.
    const avgLoss =
      evals.reduce((s, e) => s + Math.abs(e.before - e.after), 0) / evals.length;
    if (avgLoss < INHUMAN_AVG_LOSS_THRESHOLD) {
      warnings.push('INHUMAN_ACCURACY: average cp loss < 2 across entire game');
    }
  }

  // Cek nilai eval di luar range wajar Stockfish
  const outOfRange = evals.some(
    e => Math.abs(e.before) > MAX_SANE_EVAL || Math.abs(e.after) > MAX_SANE_EVAL
  );
  if (outOfRange) warnings.push('EVAL_OUT_OF_RANGE');

  return warnings;
}

// ─── KALKULASI AKURASI ────────────────────────────────────────────────────────

/**
 * Hitung pure accuracy dari array eval.
 *
 * KONVENSI EVAL (dari client game.html):
 * Semua nilai before/after dikirim dalam WHITE POV (positif = White unggul).
 *
 * cp_loss dihitung identik untuk KEDUA sisi: max(0, before − after)
 *   → White: eval turun setelah bergerak = kehilangan keuntungan.
 *   → Black: eval NAIK setelah bergerak = Black bermain buruk (White diuntungkan).
 *            eval TURUN = Black bermain bagus → cp_loss = 0.
 * Karena data selalu dalam White POV, rumus yang sama berlaku untuk keduanya.
 *
 * cp_loss kemudian di-cap di MAX_CP_LOSS sebelum disimpan ke moves_detail
 * maupun sebelum diteruskan ke cpToAccuracy. rawCpLoss menyimpan
 * nilai asli sebelum capping untuk keperluan debugging.
 *
 * @param {Array<{before:number, after:number, move?:string, side?:string}>} evals
 * @param {Object} [options]
 * @param {boolean} [options.includeDetail=false] - Sertakan moves_detail di output
 * @returns {Object}
 */
function calcPureAccuracy(evals, { includeDetail = false } = {}) {
  // Pastikan input berupa array sebelum melakukan slice
  if (!Array.isArray(evals)) {
    return {
      pure_accuracy:   null,
      post_book_count: 0,
      book_count:      0,
      insufficient:    true,
      error:           'evals_not_array',
    };
  }

  const postBook = evals.slice(BOOK_MOVE_LIMIT);

  if (postBook.length < MIN_POST_BOOK_MOVES) {
    return {
      pure_accuracy:   null,
      post_book_count: postBook.length,
      book_count:      Math.min(evals.length, BOOK_MOVE_LIMIT),
      insufficient:    true,
    };
  }

  const warnings  = validateEvals(postBook);
  const suspicious = warnings.length > 0;

  const moveDetails = postBook.map((e, idx) => {
    // Inferensi sisi dari posisi global dalam array eval penuh (book + postBook)
    const globalIdx = BOOK_MOVE_LIMIT + idx;
    const side = e.side || (globalIdx % 2 === 0 ? 'w' : 'b');

    // PENTING — Konvensi eval dari client (game.html):
    // Semua nilai before/after dikirim dalam WHITE POV (positif = White unggul).
    //
    // Untuk WHITE: cp_loss = max(0, before - after)
    //   → Eval turun setelah White bergerak = White kehilangan keuntungan.
    //
    // Untuk BLACK: cp_loss = max(0, before - after) — SAMA dengan White, bukan after-before!
    //   → Eval NAIK setelah Black bergerak = Black bermain buruk (White diuntungkan).
    //   → Eval TURUN = Black bermain bagus → cp_loss = 0.
    //   Karena data selalu dalam White POV, rumusnya identik untuk kedua sisi.
    const rawCpLoss = Math.max(0, e.before - e.after);

    // Cap SEBELUM masuk moves_detail agar data yang tersimpan konsisten
    // dengan nilai yang digunakan dalam perhitungan akurasi
    const cappedCpLoss = Math.min(rawCpLoss, MAX_CP_LOSS);

    return {
      acc:        cpToAccuracy(cappedCpLoss),
      cpLoss:     cappedCpLoss,   // nilai yang dipakai dalam kalkulasi
      rawCpLoss,                  // nilai asli sebelum capping (untuk debugging)
      move:       e.move || null,
      side,
    };
  });

  const avgAcc = moveDetails.reduce((s, m) => s + m.acc, 0) / moveDetails.length;

  const result = {
    pure_accuracy:   Math.round(avgAcc * 10) / 10,
    post_book_count: postBook.length,
    book_count:      Math.min(evals.length, BOOK_MOVE_LIMIT),
    insufficient:    false,
    eval_warnings:   warnings,
    eval_suspicious: suspicious,
  };

  // moves_detail hanya disertakan jika diminta — game panjang bisa ratusan entry
  if (includeDetail) {
    result.moves_detail = moveDetails;
  }

  return result;
}

// ─── PERFORMANCE SCORE ────────────────────────────────────────────────────────

/**
 * Hitung Performance Score dari tiga komponen:
 * result (W/D/L), pure accuracy, dan sisa waktu.
 *
 * Jika overrideWeights disediakan, weights-nya divalidasi di sini
 * sehingga server tidak perlu melakukan validasi terpisah.
 *
 * @param {Object} params
 * @param {number} params.result        - 0 (kalah), 0.5 (seri), 1 (menang)
 * @param {number} params.pureAccuracy  - 0–100
 * @param {number} params.timeLeftPct   - 0–100 (persentase waktu tersisa)
 * @param {string} params.timeControl   - 'bullet' | 'blitz' | 'rapid'
 * @param {Object} [params.overrideWeights] - Override weights per time control
 * @returns {Object}
 */
function calcPerformanceScore({ result, pureAccuracy, timeLeftPct, timeControl, overrideWeights }) {
  let w;

  if (overrideWeights && overrideWeights[timeControl]) {
    // Validasi override sebelum digunakan
    validateWeights(overrideWeights[timeControl], `overrideWeights["${timeControl}"]`);
    w = overrideWeights[timeControl];
  } else {
    w = TIME_CONTROLS[timeControl] || TIME_CONTROLS.blitz;
  }

  const resultScore   = result * 100;
  const accuracyScore = pureAccuracy;
  const timeScore     = Math.min(100, Math.max(0, timeLeftPct));

  const ps =
    resultScore   * w.result   +
    accuracyScore * w.accuracy +
    timeScore     * w.time;

  return {
    performance_score: Math.round(ps * 10) / 10,
    breakdown: {
      result_component:   +(resultScore   * w.result).toFixed(1),
      accuracy_component: +(accuracyScore * w.accuracy).toFixed(1),
      time_component:     +(timeScore     * w.time).toFixed(1),
    },
    weights: w,
  };
}

// ─── ANOMALY DETECTION ────────────────────────────────────────────────────────

/**
 * Deteksi anomali cheating berdasarkan performance score, pola waktu, dan eval flags.
 *
 * @param {number}   performanceScore
 * @param {number[]} [moveTimes=[]]     - Array waktu per move dalam millisecond
 * @param {boolean}  [tabSwitched=false]
 * @param {Object}   [thresholds={}]    - Override threshold deteksi
 * @param {string[]} [evalWarnings=[]]  - Dari validateEvals / calcPureAccuracy
 * @returns {{ flags: string[], suspected: boolean, risk_level: string }}
 */
function detectAnomaly(
  performanceScore,
  moveTimes     = [],
  tabSwitched   = false,
  thresholds    = {},
  evalWarnings  = []
) {
  const flagPsAbove     = thresholds.flagPsAbove     ?? 95;
  const instantMovesMs  = thresholds.instantMovesMs  ?? 150;
  const inhumanTimingMs = thresholds.inhumanTimingMs ?? 300;
  const inhumanStdDevMs = thresholds.inhumanStdDevMs ?? 100;

  const flags = [];

  if (performanceScore > flagPsAbove) flags.push('HIGH_PS');
  if (tabSwitched) flags.push('TAB_SWITCH');

  // Teruskan eval warnings sebagai anomaly flags
  for (const w of evalWarnings) {
    if (w.startsWith('SUSPICIOUS_EVALS') && !flags.includes('SUSPICIOUS_EVALS')) {
      flags.push('SUSPICIOUS_EVALS');
    }
    if (w.startsWith('INHUMAN_ACCURACY') && !flags.includes('INHUMAN_ACCURACY')) {
      flags.push('INHUMAN_ACCURACY');
    }
    if (w.startsWith('EVAL_OUT_OF_RANGE') && !flags.includes('EVAL_OUT_OF_RANGE')) {
      flags.push('EVAL_OUT_OF_RANGE');
    }
  }

  // Analisis pola waktu
  if (Array.isArray(moveTimes) && moveTimes.length > 5) {
    const validTimes = moveTimes.filter(t => typeof t === 'number' && t >= 0);
    if (validTimes.length > 5) {
      const avg = validTimes.reduce((a, b) => a + b, 0) / validTimes.length;
      const variance =
        validTimes.map(t => Math.pow(t - avg, 2)).reduce((a, b) => a + b, 0) / validTimes.length;
      const stdDev = Math.sqrt(variance);

      if (avg < instantMovesMs) {
        flags.push('INSTANT_MOVES');
      } else if (avg < inhumanTimingMs && stdDev < inhumanStdDevMs) {
        flags.push('INHUMAN_TIMING');
      }
    }
  }

  const riskLevel =
    flags.length === 0 ? 'clean'  :
    flags.length === 1 ? 'low'    :
    flags.length === 2 ? 'medium' :
                         'high';

  return { flags, suspected: flags.length >= 2, risk_level: riskLevel };
}

// ─── WEIGHTED LEADERBOARD SCORE ───────────────────────────────────────────────

/**
 * Hitung weighted leaderboard score menggunakan Bayesian prior.
 *
 * Pemain baru dengan 1 game sempurna tidak langsung ke puncak leaderboard.
 * Score mendekati avg_ps seiring bertambahnya jumlah game.
 *
 * Formula:
 *   weighted = avg_ps * (games / (games + BASE)) + PRIOR * (BASE / (games + BASE))
 *
 * Contoh dengan BASE=5, PRIOR=50:
 *   1 game  → ~0.17 * avg_ps + 0.83 * 50  (berat ke prior)
 *   5 game  → 0.50 * avg_ps + 0.50 * 50   (seimbang)
 *   20 game → 0.80 * avg_ps + 0.20 * 50   (mendekati avg_ps)
 *   50+ game → effectively avg_ps
 *
 * @param {number} avgPs  - Rata-rata performance score pemain
 * @param {number} games  - Jumlah game yang sudah dimainkan
 * @returns {number} Weighted score 0–100
 */
function calcWeightedScore(avgPs, games) {
  if (typeof avgPs !== 'number' || isNaN(avgPs)) return 0;
  if (typeof games !== 'number' || games < 0)    return 0;

  const CONFIDENCE_BASE = 5;
  const PRIOR           = 50;

  const weight = games / (games + CONFIDENCE_BASE);
  const score  = avgPs * weight + PRIOR * (1 - weight);
  return Math.round(score * 10) / 10;
}

// ─── PIPELINE UTAMA ───────────────────────────────────────────────────────────

/**
 * Full game analysis pipeline.
 *
 * Menerima semua data satu game dan mengembalikan objek hasil lengkap
 * yang siap disimpan ke database maupun dikirim ke client.
 *
 * @param {Object} params
 * @param {Array}   params.evals            - Array eval per half-move
 * @param {Array}   [params.moves]          - Array notasi move (opsional, untuk logging)
 * @param {number}  params.result           - 0 | 0.5 | 1
 * @param {string}  params.timeControl      - 'bullet' | 'blitz' | 'rapid'
 * @param {number}  params.initialTime      - Waktu awal dalam millisecond (ms)
 * @param {number}  params.timeLeft         - Sisa waktu dalam millisecond (ms)
 * @param {number[]} [params.moveTimes]     - Array waktu per move (ms)
 * @param {boolean}  [params.tabSwitched]   - Apakah terjadi tab switch
 * @param {Object}   [params.overrideWeights]    - Override weights per time control
 * @param {Object}   [params.overrideThresholds] - Override threshold anomaly detection
 * @param {number}   [params.gamesPlayed]   - Jumlah game pemain (untuk weighted score)
 * @param {number}   [params.currentAvgPs]  - Avg PS pemain saat ini (untuk weighted score)
 * @param {boolean}  [params.includeDetail=false] - Sertakan moves_detail di output
 * @returns {Object}
 */
function analyzeGame({
  evals,
  moves,
  result,
  timeControl,
  initialTime,
  timeLeft,
  moveTimes,
  tabSwitched,
  overrideWeights,
  overrideThresholds,
  gamesPlayed,
  currentAvgPs,
  includeDetail = false,
}) {
  // ── 1. Validasi input ──────────────────────────────────────────────────────

  if (!Array.isArray(evals)) {
    return { error: 'invalid_input', detail: 'evals harus berupa array' };
  }

  if (typeof result !== 'number' || result < 0 || result > 1) {
    return { error: 'invalid_input', detail: 'result harus bernilai 0, 0.5, atau 1' };
  }

  // Fallback timeControl jika tidak dikenal & tidak ada override
  const knownTimeControl = TIME_CONTROLS[timeControl];
  const hasOverrideForTc = overrideWeights && overrideWeights[timeControl];
  if (!knownTimeControl && !hasOverrideForTc) {
    // Fallback ke blitz daripada crash — log peringatan
    console.warn(
      `[accuracyEngine] timeControl "${timeControl}" tidak dikenal, fallback ke "blitz"`
    );
    timeControl = 'blitz';
  }

  // Sanitasi initialTime & timeLeft (keduanya dalam millisecond) — pastikan berupa angka non-negatif
  const safeInitialTime = (typeof initialTime === 'number' && initialTime > 0) ? initialTime : 0;
  const safeTimeLeft    = (typeof timeLeft    === 'number' && timeLeft    >= 0) ? timeLeft    : 0;

  // ── 2. Hitung akurasi ──────────────────────────────────────────────────────

  const accResult = calcPureAccuracy(evals, { includeDetail });
  if (accResult.insufficient) {
    return { error: 'insufficient_moves', ...accResult };
  }

  // ── 3. Hitung persentase sisa waktu ───────────────────────────────────────

  const timeLeftPct = safeInitialTime > 0
    ? Math.min(100, (safeTimeLeft / safeInitialTime) * 100)
    : 0;

  // ── 4. Hitung Performance Score ───────────────────────────────────────────

  const psResult = calcPerformanceScore({
    result,
    pureAccuracy: accResult.pure_accuracy,
    timeLeftPct,
    timeControl,
    overrideWeights,
  });

  // ── 5. Quality label & Anomaly detection ──────────────────────────────────

  const quality = getQuality(psResult.performance_score);
  const anomaly = detectAnomaly(
    psResult.performance_score,
    moveTimes,
    tabSwitched,
    overrideThresholds,
    accResult.eval_warnings || [],
  );

  // ── 6. Weighted leaderboard score (opsional) ──────────────────────────────

  // Hanya dihitung jika caller menyediakan data pemain.
  // new_avg_ps = rata-rata baru setelah game ini ditambahkan.
  let weightedScore = null;
  if (typeof gamesPlayed === 'number' && typeof currentAvgPs === 'number') {
    const newGamesCount = gamesPlayed + 1;
    const newAvgPs =
      (currentAvgPs * gamesPlayed + psResult.performance_score) / newGamesCount;
    weightedScore = calcWeightedScore(Math.round(newAvgPs * 10) / 10, newGamesCount);
  }

  // ── 7. Susun hasil akhir ───────────────────────────────────────────────────

  const output = {
    pure_accuracy:     accResult.pure_accuracy,
    performance_score: psResult.performance_score,
    quality_label:     quality.label,
    quality_color:     quality.color,
    breakdown:         psResult.breakdown,
    weights_used:      psResult.weights,
    book_moves:        accResult.book_count,
    post_book_moves:   accResult.post_book_count,
    eval_suspicious:   accResult.eval_suspicious,
    eval_warnings:     accResult.eval_warnings,
    anomaly,
  };

  if (weightedScore !== null) {
    output.weighted_leaderboard_score = weightedScore;
  }

  if (includeDetail && accResult.moves_detail) {
    output.moves_detail = accResult.moves_detail;
  }

  return output;
}

// ─── EXPORTS ──────────────────────────────────────────────────────────────────

module.exports = {
  // Pipeline utama
  analyzeGame,

  // Sub-fungsi (bisa dipakai standalone atau untuk unit testing)
  calcPureAccuracy,
  calcPerformanceScore,
  calcWeightedScore,
  cpToAccuracy,
  detectAnomaly,
  getQuality,
  validateEvals,
  validateWeights,

  // Konstanta yang mungkin dibutuhkan server atau test
  BOOK_MOVE_LIMIT,
  MAX_CP_LOSS,
  TIME_CONTROLS,
  QUALITY_THRESHOLDS,
};