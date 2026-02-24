'use strict';

/**
 * mailer.js — BTE | Beat The Engine
 *
 * CHANGELOG v1.1.0:
 * - [FIX] Tambah retry logic dengan exponential backoff (3x coba)
 *         sehingga email reset password tidak hilang karena gangguan
 *         sementara pada SMTP server.
 * - [IMPROVEMENT] Timeout per attempt (10 detik) agar tidak hang selamanya
 * - [IMPROVEMENT] Log lebih detail: attempt ke-berapa, error apa
 */

const { log } = require('./config');

let transporter = null;

try {
  const nodemailer = require('nodemailer');
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host:             process.env.SMTP_HOST,
      port:             parseInt(process.env.SMTP_PORT) || 587,
      secure:           process.env.SMTP_SECURE === 'true',
      auth:             { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10_000, // 10 detik timeout koneksi
      greetingTimeout:   5_000,
      socketTimeout:     10_000,
    });
    log.info('SMTP configured:', process.env.SMTP_HOST);
  } else {
    log.info('No SMTP configured — reset links will be printed to console.');
  }
} catch {
  log.warn('nodemailer not installed — run: npm install nodemailer');
}

// ── Retry helper ───────────────────────────────────────────────

/**
 * Jalankan fn dengan retry eksponensial.
 *
 * @param {Function} fn         - async function yang mungkin throw
 * @param {number}   maxRetries - jumlah maksimal percobaan ulang (default 3)
 * @param {number}   baseDelayMs- delay awal dalam ms (default 1000)
 * @returns {Promise<any>}
 */
async function withRetry(fn, maxRetries = 3, baseDelayMs = 1000) {
  let lastError;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        const delay = baseDelayMs * Math.pow(2, attempt - 1); // 1s, 2s, 4s
        log.warn(`Mail attempt ${attempt}/${maxRetries} failed: ${err.message}. Retrying in ${delay}ms...`);
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }
  throw lastError;
}

// ── sendEmail ──────────────────────────────────────────────────

/**
 * Kirim email.
 *
 * Jika SMTP dikonfigurasi, akan mencoba sampai 3 kali dengan backoff.
 * Jika tidak ada SMTP (dev mode), print ke console.
 *
 * @param {{ to, subject, text, html }} opts
 * @returns {Promise<boolean>} true jika berhasil (atau dev mode)
 */
async function sendEmail({ to, subject, text, html }) {
  if (transporter) {
    try {
      await withRetry(async () => {
        await transporter.sendMail({
          from: process.env.SMTP_FROM || '"Beat The Engine" <noreply@beattheengine.com>',
          to, subject, text, html,
        });
        log.info(`Email sent to: ${to} | Subject: ${subject}`);
      }, 3, 1000);
      return true;
    } catch (e) {
      log.error(`Mail failed after all retries: ${e.message}`);
      // Fallback ke console log agar tidak silent fail di production
      log.info(`\n📧 [EMAIL FALLBACK — SMTP FAILED]\n  To: ${to}\n  Subject: ${subject}\n  ${text || '(html only)'}\n`);
      return false;
    }
  }

  // Dev mode: print ke console
  log.info(`\n📧 [EMAIL LOG — NO SMTP]\n  To: ${to}\n  Subject: ${subject}\n  ${text || '(html only)'}\n`);
  return true;
}

module.exports = { sendEmail };
