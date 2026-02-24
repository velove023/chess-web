/**
 * chess-pieces.js — BTE | Beat The Engine
 * Universal chess piece renderer — import sekali, pakai di mana saja.
 *
 * CARA PAKAI DI HTML:
 *   <script src="/chess-pieces.js"></script>
 *
 * EXPORTS (global namespace `BteChess`):
 *
 *   BteChess.CHARS           — map kode piece → karakter unicode
 *   BteChess.fenToBoard(fen) — parse FEN → array 8×8
 *   BteChess.makePieceEl(code) → <div class="piece"><span ...></span></div>
 *     code: 'wK','wQ','wR','wB','wN','wP' / 'bK','bQ','bR','bB','bN','bP'
 *
 *   BteChess.renderSpan(fenChar) → <span class="mpc white-piece|black-piece">♔</span>
 *     fenChar: 'K','Q','R','B','N','P' (putih) / 'k','q','r','b','n','p' (hitam)
 *     → cocok untuk mini-board (dashboard, preview)
 *
 *   BteChess.renderBoardFromFen(elId, fen, opts)
 *     → render papan mini langsung ke element #elId
 *     opts: { lastFrom, lastTo, flipped, sqClass, pieceSize }
 *
 *   BteChess.renderPreviewBoard(elId, pieces8x8)
 *     → render static preview board (index.html hero)
 *     pieces8x8: array 8×8 unicode chars
 *       uppercase = putih (♔♕♖♗♘♙)
 *       lowercase/black unicode = hitam (♚♛♜♝♞♟)
 *
 * CONTOH PENGGUNAAN:
 *
 *   // Mini board dari FEN (dashboard analysis)
 *   BteChess.renderBoardFromFen('amBoard', fenString, {
 *     lastFrom: 'e2', lastTo: 'e4', flipped: false, sqClass: 'msq'
 *   });
 *
 *   // Static preview board (index.html)
 *   BteChess.renderPreviewBoard('previewBoard', PIECES_2D_ARRAY);
 *
 *   // Buat piece element manual (game.html)
 *   const el = BteChess.makePieceEl('wK');
 *   sq.appendChild(el);
 */

(function(global) {
  'use strict';

  /* ── KARAKTER UNICODE ── */
  const CHARS = {
    wK:'♔', wQ:'♕', wR:'♖', wB:'♗', wN:'♘', wP:'♙',
    bK:'♚', bQ:'♛', bR:'♜', bB:'♝', bN:'♞', bP:'♟',
  };

  /* FEN char → CHARS key */
  const FEN_TO_CODE = {
    K:'wK', Q:'wQ', R:'wR', B:'wB', N:'wN', P:'wP',
    k:'bK', q:'bQ', r:'bR', b:'bB', n:'bN', p:'bP',
  };

  /* ── FEN PARSER → 8×8 array ── */
  function fenToBoard(fen) {
    const placement = (fen || '').split(' ')[0];
    const board = [];
    for (const rankStr of placement.split('/')) {
      const rank = [];
      for (const ch of rankStr) {
        if (/\d/.test(ch)) {
          for (let i = 0; i < parseInt(ch); i++) rank.push(null);
        } else {
          rank.push(ch);
        }
      }
      board.push(rank);
    }
    return board;
  }

  /* ── BUAT ELEMENT PIECE (untuk game board full-size) ──
   * code: 'wK', 'bP', dst.
   * Returns: <div class="piece"><span class="piece-chr white-piece|black-piece">♔</span></div>
   */
  function makePieceEl(code) {
    const isWhite = code[0] === 'w';
    const wrap = document.createElement('div');
    wrap.className = 'piece';
    const span = document.createElement('span');
    span.className = 'piece-chr ' + (isWhite ? 'white-piece' : 'black-piece');
    span.textContent = CHARS[code] || '';
    wrap.appendChild(span);
    return wrap;
  }

  /* ── BUAT SPAN PIECE (untuk mini-board FEN-based) ──
   * fenChar: 'K' (putih), 'k' (hitam), 'P', 'p', dst.
   * Returns: <span class="mpc white-piece|black-piece">♔</span>
   */
  function renderSpan(fenChar, extraClass) {
    const code = FEN_TO_CODE[fenChar];
    if (!code) return '';
    const isWhite = fenChar === fenChar.toUpperCase();
    const cls = (extraClass || 'mpc') + ' ' + (isWhite ? 'white-piece' : 'black-piece');
    const char = CHARS[code] || fenChar;
    return `<span class="${cls}">${char}</span>`;
  }

  /* ── RENDER MINI BOARD DARI FEN (dashboard, analysis) ──
   * elId   : ID element target
   * fen    : FEN string
   * opts   : {
   *   lastFrom : square string mis 'e2'
   *   lastTo   : square string mis 'e4'
   *   flipped  : boolean — flip untuk sisi hitam
   *   sqClass  : CSS class untuk kotak (default: 'msq')
   *   onSqClick: function(sq) — callback klik kotak (opsional)
   * }
   */
  function renderBoardFromFen(elId, fen, opts) {
    const el = document.getElementById(elId);
    if (!el) return;

    const o = opts || {};
    const sqClass = o.sqClass || 'msq';
    const flipped = !!o.flipped;
    const board = fenToBoard(fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

    let html = '';
    for (let vi = 0; vi < 64; vi++) {
      const r = flipped ? 7 - Math.floor(vi / 8) : Math.floor(vi / 8);
      const c = flipped ? 7 - (vi % 8) : vi % 8;
      const light = (r + c) % 2 !== 0;
      const sq = String.fromCharCode(97 + c) + (8 - r);
      const isLast = sq === o.lastFrom || sq === o.lastTo;
      const piece = board[r] && board[r][c];

      html += `<div class="${sqClass} ${light ? 'light' : 'dark'}${isLast ? ' last-move' : ''}" data-sq="${sq}">`;
      if (piece) html += renderSpan(piece, 'mpc');
      html += '</div>';
    }
    el.innerHTML = html;

    /* Pasang event click jika ada callback */
    if (typeof o.onSqClick === 'function') {
      el.querySelectorAll('[data-sq]').forEach(sqEl => {
        sqEl.addEventListener('click', () => o.onSqClick(sqEl.dataset.sq));
      });
    }
  }

  /* ── RENDER PREVIEW BOARD (index.html hero) ──
   * elId      : ID element target
   * pieces8x8 : array 8×8 unicode string
   *   Uppercase unicode (♔♕♖♗♘♙) = putih
   *   Lowercase  unicode (♚♛♜♝♞♟) = hitam
   *
   * Deteksi warna: ♔♕♖♗♘♙ → white-piece, ♚♛♜♝♞♟ → black-piece
   */
  function renderPreviewBoard(elId, pieces8x8) {
    const el = document.getElementById(elId);
    if (!el) return;

    /* Map unicode → class warna */
    const WHITE_CHARS = new Set(['♔','♕','♖','♗','♘','♙']);
    const BLACK_CHARS = new Set(['♚','♛','♜','♝','♞','♟']);

    let html = '';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const light = (r + c) % 2 !== 0;
        const char = pieces8x8[r] && pieces8x8[r][c];
        html += `<div class="sq ${light ? 'light' : 'dark'}">`;
        if (char) {
          const colorCls = WHITE_CHARS.has(char) ? 'white-piece'
                         : BLACK_CHARS.has(char) ? 'black-piece'
                         : '';
          html += `<span class="pc ${colorCls}">${char}</span>`;
        }
        html += '</div>';
      }
    }
    el.innerHTML = html;
  }

  /* ── EXPORT ── */
  global.BteChess = {
    CHARS,
    FEN_TO_CODE,
    fenToBoard,
    makePieceEl,
    renderSpan,
    renderBoardFromFen,
    renderPreviewBoard,
  };

})(window);
