/**
 * Clean state management for Wordle (EN) & Katla (ID) Solver.
 * Maintains independent board sessions per mode and persists user preferences.
 */
import { ABSENT, CORRECT } from './solver/engine.js';

export const MAX_ROWS = 6;
export const WORD_LEN = 5;

const PREFS_KEY = 'wordle_katla_solver_prefs_v2';
const BOARDS_KEY = 'wordle_katla_solver_boards_v1';

function createEmptyBoardState() {
  return {
    rows: Array.from({ length: MAX_ROWS }, () => ({
      letters: ['', '', '', '', ''],
      states: [ABSENT, ABSENT, ABSENT, ABSENT, ABSENT],
      locked: false,
    })),
    activeRow: 0,
    solved: false,
  };
}

function isValidBoard(board) {
  if (!board || typeof board !== 'object') return false;
  if (!Array.isArray(board.rows) || board.rows.length !== MAX_ROWS) return false;
  if (typeof board.activeRow !== 'number' || board.activeRow < 0 || board.activeRow > MAX_ROWS) {
    return false;
  }
  if (typeof board.solved !== 'boolean') return false;

  for (let r = 0; r < MAX_ROWS; r++) {
    const row = board.rows[r];
    if (!row || typeof row !== 'object') return false;
    if (!Array.isArray(row.letters) || row.letters.length !== WORD_LEN) return false;
    if (!Array.isArray(row.states) || row.states.length !== WORD_LEN) return false;
    if (typeof row.locked !== 'boolean') return false;
    for (let c = 0; c < WORD_LEN; c++) {
      const ch = row.letters[c];
      const st = row.states[c];
      if (typeof ch !== 'string' || (ch !== '' && !/^[a-z]$/.test(ch))) return false;
      if (st !== 0 && st !== 1 && st !== 2) return false;
    }
  }
  return true;
}

function loadBoards() {
  const defaults = {
    wordle: createEmptyBoardState(),
    katla: createEmptyBoardState(),
  };
  if (typeof localStorage === 'undefined') return defaults;

  try {
    const raw = localStorage.getItem(BOARDS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      wordle: isValidBoard(parsed?.wordle) ? parsed.wordle : defaults.wordle,
      katla: isValidBoard(parsed?.katla) ? parsed.katla : defaults.katla,
    };
  } catch {
    return defaults;
  }
}

export function saveBoards(boards) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(BOARDS_KEY, JSON.stringify(boards));
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

function loadPrefs() {
  const defaults = {
    mode: 'wordle',
    theme: 'dark',
    highContrast: false,
    hardMode: false,
    strategy: 'entropy',
    autoGreen: true,
    panelOpen: false,
  };

  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function savePrefs(prefs) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

export function createStore() {
  const prefs = loadPrefs();
  return {
    prefs,
    boards: loadBoards(),
    dictMeta: {
      wordle: null,
      katla: null,
    },
    results: {
      wordle: null,
      katla: null,
    },
    solving: false,
    activeTab: 'suggestions',
    candidateQuery: '',
  };
}

export function getActiveBoard(store) {
  return store.boards[store.prefs.mode];
}

export function resetActiveBoard(store) {
  store.boards[store.prefs.mode] = createEmptyBoardState();
  saveBoards(store.boards);
}

export function getLockedConstraints(board) {
  const out = [];
  for (let r = 0; r < MAX_ROWS; r++) {
    const row = board.rows[r];
    if (!row.locked) continue;
    const word = row.letters.join('').toLowerCase();
    if (word.length === WORD_LEN) {
      out.push({ word, pattern: [...row.states] });
    }
  }
  return out;
}

export function getConfirmedGreens(board) {
  const greens = ['', '', '', '', ''];
  for (let r = 0; r < MAX_ROWS; r++) {
    const row = board.rows[r];
    if (!row.locked) continue;
    for (let c = 0; c < WORD_LEN; c++) {
      if (row.states[c] === CORRECT && row.letters[c]) {
        greens[c] = row.letters[c].toLowerCase();
      }
    }
  }
  return greens;
}

export function getActiveRowLength(board) {
  if (board.activeRow >= MAX_ROWS) return 0;
  const letters = board.rows[board.activeRow].letters;
  let len = 0;
  for (let i = 0; i < WORD_LEN; i++) {
    if (letters[i]) len++;
  }
  return len;
}

export function appendLetter(store, letter) {
  const board = getActiveBoard(store);
  if (board.solved || board.activeRow >= MAX_ROWS) return -1;

  const row = board.rows[board.activeRow];
  const col = row.letters.findIndex((ch) => ch === '');
  if (col === -1) return -1;

  const ch = letter.toLowerCase();
  row.letters[col] = ch;

  if (store.prefs.autoGreen) {
    const greens = getConfirmedGreens(board);
    row.states[col] = greens[col] === ch ? CORRECT : ABSENT;
  } else {
    row.states[col] = ABSENT;
  }
  saveBoards(store.boards);
  return col;
}

export function backspaceLetter(store) {
  const board = getActiveBoard(store);
  if (board.solved || board.activeRow >= MAX_ROWS) return -1;

  const row = board.rows[board.activeRow];
  for (let c = WORD_LEN - 1; c >= 0; c--) {
    if (row.letters[c] !== '') {
      row.letters[c] = '';
      row.states[c] = ABSENT;
      saveBoards(store.boards);
      return c;
    }
  }
  return -1;
}

export function fillActiveWord(store, word) {
  const board = getActiveBoard(store);
  if (board.solved || board.activeRow >= MAX_ROWS) return false;

  const clean = word.trim().toLowerCase();
  if (clean.length !== WORD_LEN) return false;

  const row = board.rows[board.activeRow];
  const greens = store.prefs.autoGreen ? getConfirmedGreens(board) : ['', '', '', '', ''];

  for (let c = 0; c < WORD_LEN; c++) {
    row.letters[c] = clean[c];
    row.states[c] = greens[c] === clean[c] ? CORRECT : ABSENT;
  }
  saveBoards(store.boards);
  return true;
}

export function cycleTileState(store, rowIdx, colIdx, direction = 1) {
  const board = getActiveBoard(store);
  const row = board.rows[rowIdx];
  if (!row || !row.letters[colIdx]) return null;

  const next = (row.states[colIdx] + direction + 3) % 3;
  row.states[colIdx] = next;

  if (row.locked) {
    board.solved = board.rows.some(
      (r) => r.locked && r.states.every((s) => s === CORRECT)
    );
  }
  saveBoards(store.boards);
  return { rowIdx, colIdx, state: next, wasLocked: row.locked };
}

export function commitActiveRow(store) {
  const board = getActiveBoard(store);
  if (board.solved || board.activeRow >= MAX_ROWS) {
    return { ok: false, reason: 'done' };
  }

  const row = board.rows[board.activeRow];
  if (row.letters.some((ch) => ch === '')) {
    return { ok: false, reason: 'incomplete', rowIdx: board.activeRow };
  }

  row.locked = true;
  const committedRowIdx = board.activeRow;
  const isWin = row.states.every((s) => s === CORRECT);

  if (isWin) {
    board.solved = true;
  } else {
    board.activeRow = Math.min(MAX_ROWS, board.activeRow + 1);
  }

  saveBoards(store.boards);
  return { ok: true, rowIdx: committedRowIdx, isWin, word: row.letters.join('') };
}

export function undoLastLockedRow(store) {
  const board = getActiveBoard(store);

  let lastLocked = -1;
  for (let r = MAX_ROWS - 1; r >= 0; r--) {
    if (board.rows[r].locked) {
      lastLocked = r;
      break;
    }
  }
  if (lastLocked === -1) return false;

  if (board.activeRow < MAX_ROWS && board.activeRow !== lastLocked) {
    board.rows[board.activeRow] = {
      letters: ['', '', '', '', ''],
      states: [ABSENT, ABSENT, ABSENT, ABSENT, ABSENT],
      locked: false,
    };
  }

  board.rows[lastLocked].locked = false;
  board.activeRow = lastLocked;
  board.solved = false;
  saveBoards(store.boards);
  return true;
}
