/**
 * NYT Wordle 6x5 Grid component.
 * Creates the 30 tile buttons once and updates attributes in-place for zero flicker.
 */
import { MAX_ROWS, WORD_LEN } from '../state.js';

const STATE_NAMES = ['Abu-abu (tidak ada)', 'Kuning (salah posisi)', 'Hijau (tepat)'];

export function createBoard(container, { onTileCycle }) {
  container.innerHTML = '';
  const rowEls = [];
  const tileEls = [];

  for (let r = 0; r < MAX_ROWS; r++) {
    const rowEl = document.createElement('div');
    rowEl.className = 'board-row';
    rowEl.setAttribute('role', 'row');
    rowEl.dataset.row = String(r);

    const rowTiles = [];
    for (let c = 0; c < WORD_LEN; c++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tile';
      btn.setAttribute('role', 'gridcell');
      btn.dataset.row = String(r);
      btn.dataset.col = String(c);

      btn.addEventListener('click', () => onTileCycle(r, c, 1));
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        onTileCycle(r, c, -1);
      });

      rowEl.appendChild(btn);
      rowTiles.push(btn);
    }

    container.appendChild(rowEl);
    rowEls.push(rowEl);
    tileEls.push(rowTiles);
  }

  function render(board) {
    const activeRow = board.solved ? -1 : board.activeRow;
    const cursorCol =
      activeRow >= 0 && activeRow < MAX_ROWS
        ? board.rows[activeRow].letters.findIndex((ch) => ch === '')
        : -1;

    for (let r = 0; r < MAX_ROWS; r++) {
      const rowData = board.rows[r];
      const isRowActive = r === activeRow;
      rowEls[r].classList.toggle('is-active', isRowActive);

      for (let c = 0; c < WORD_LEN; c++) {
        const el = tileEls[r][c];
        const ch = rowData.letters[c];
        const st = rowData.states[c];
        const filled = ch !== '';

        el.textContent = ch.toUpperCase();
        el.classList.toggle('is-filled', filled);
        el.classList.toggle('state-0', filled && st === 0);
        el.classList.toggle('state-1', filled && st === 1);
        el.classList.toggle('state-2', filled && st === 2);
        el.classList.toggle('is-cursor', isRowActive && c === cursorCol);
        if (!filled) {
          el.classList.remove('anim-win', 'anim-pop', 'anim-tap');
          el.style.animationDelay = '';
        }

        if (filled) {
          el.setAttribute(
            'aria-label',
            `Baris ${r + 1} kolom ${c + 1}: huruf ${ch.toUpperCase()}, ${STATE_NAMES[st]}. Klik untuk ganti warna.`
          );
        } else {
          el.setAttribute('aria-label', `Baris ${r + 1} kolom ${c + 1}: kosong`);
        }
      }
    }
  }

  function animatePop(r, c) {
    const el = tileEls[r]?.[c];
    if (!el) return;
    el.classList.remove('anim-pop');
    void el.offsetWidth;
    el.classList.add('anim-pop');
  }

  function animateTap(r, c) {
    const el = tileEls[r]?.[c];
    if (!el) return;
    el.classList.remove('anim-tap');
    void el.offsetWidth;
    el.classList.add('anim-tap');
  }

  function animateShake(r) {
    const el = rowEls[r];
    if (!el) return;
    el.classList.remove('anim-shake');
    void el.offsetWidth;
    el.classList.add('anim-shake');
  }

  function animateWin(r) {
    const row = tileEls[r];
    if (!row) return;
    row.forEach((el, idx) => {
      el.classList.remove('anim-win');
      el.style.animationDelay = `${idx * 70}ms`;
      void el.offsetWidth;
      el.classList.add('anim-win');
    });
  }

  return { render, animatePop, animateTap, animateShake, animateWin };
}
