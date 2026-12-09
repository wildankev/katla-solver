/**
 * On-Screen NYT Wordle QWERTY Keyboard.
 * Prevents mobile native virtual keyboard from covering the board and
 * reflects locked letter verdicts (Green > Yellow > Gray).
 */

const ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['ENTER', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'BACKSPACE'],
];

export function createKeyboard(container, { onKey }) {
  container.innerHTML = '';
  const keyMap = new Map();

  ROWS.forEach((keys, idx) => {
    const rowEl = document.createElement('div');
    rowEl.className = idx === 1 ? 'kb-row kb-row-mid' : 'kb-row';

    keys.forEach((key) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.key = key;

      if (key === 'ENTER') {
        btn.className = 'kb-key kb-key-wide';
        btn.textContent = 'CARI';
        btn.setAttribute('aria-label', 'Cari saran (Enter)');
      } else if (key === 'BACKSPACE') {
        btn.className = 'kb-key kb-key-wide';
        btn.innerHTML =
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>';
        btn.setAttribute('aria-label', 'Hapus huruf');
      } else {
        btn.className = 'kb-key';
        btn.textContent = key;
        btn.setAttribute('aria-label', `Huruf ${key.toUpperCase()}`);
      }

      btn.addEventListener('click', () => onKey(key));
      rowEl.appendChild(btn);
      keyMap.set(key, btn);
    });

    container.appendChild(rowEl);
  });

  function updateStates(letterStateMap) {
    for (const [key, btn] of keyMap.entries()) {
      if (key.length !== 1) continue;
      const st = letterStateMap[key];
      btn.classList.toggle('state-0', st === 0);
      btn.classList.toggle('state-1', st === 1);
      btn.classList.toggle('state-2', st === 2);
    }
  }

  return { updateStates };
}
