/**
 * Wordle & Katla Solver — Main Application Controller
 * Minimal dark-first UI, toggleable side suggestion tab, mobile + desktop responsive.
 */
import {
  clearCachedDictionary,
  fetchFullRemoteDictionary,
  getCachedDictionary,
  setCachedDictionary,
} from './dictSync.js';
import {
  computeKeyboardStates,
  parseCustomWordlist,
  prepareDictionary,
  solveStep,
} from './solver/engine.js';
import {
  MAX_ROWS,
  WORD_LEN,
  appendLetter,
  backspaceLetter,
  commitActiveRow,
  createStore,
  cycleTileState,
  fillActiveWord,
  getActiveBoard,
  getActiveRowLength,
  getLockedConstraints,
  resetActiveBoard,
  savePrefs,
  undoLastLockedRow,
} from './state.js';
import { createBoard } from './ui/board.js';
import { createKeyboard } from './ui/keyboard.js';
import { createSuggestionsView } from './ui/suggestions.js';

const DICT_URLS = {
  wordle: './data/wordle.json?v=3',
  katla: './data/katla.json?v=3',
};

function createSolverClient() {
  let worker = null;
  let seq = 0;
  const pending = new Map();
  const fallbackDicts = new Map();

  try {
    worker = new Worker(new URL('./solver/worker.js', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event) => {
      const msg = event.data;
      if (!msg || !msg.requestId) return;
      const entry = pending.get(msg.requestId);
      if (!entry) return;
      pending.delete(msg.requestId);
      if (msg.type === 'ERROR') {
        entry.reject(new Error(msg.error));
      } else {
        entry.resolve(msg);
      }
    };
    worker.onerror = () => {
      worker = null;
      for (const [, entry] of pending) {
        entry.reject(new Error('Worker fallback'));
      }
      pending.clear();
    };
  } catch {
    worker = null;
  }

  function callWorker(payload) {
    return new Promise((resolve, reject) => {
      const requestId = ++seq;
      pending.set(requestId, { resolve, reject });
      worker.postMessage({ ...payload, requestId });
    });
  }

  async function loadDictionary(mode, rawDict) {
    if (worker) {
      try {
        const res = await callWorker({ type: 'LOAD_DICT', mode, dictionary: rawDict });
        return { ...res.meta, isFullSync: Boolean(rawDict.isFullSync) };
      } catch {
        worker = null;
      }
    }
    const prepared = prepareDictionary(rawDict);
    fallbackDicts.set(mode, prepared);
    return {
      id: prepared.id,
      name: prepared.name,
      source: prepared.source,
      answerCount: prepared.answers.length,
      allowedCount: prepared.allowed.length,
      isFullSync: Boolean(rawDict.isFullSync),
    };
  }

  async function solve(mode, constraints, options) {
    if (worker) {
      try {
        const res = await callWorker({ type: 'SOLVE', mode, constraints, options });
        return res.result;
      } catch {
        worker = null;
      }
    }
    const dict = fallbackDicts.get(mode);
    if (!dict) throw new Error(`Kamus "${mode}" belum dimuat.`);
    return solveStep(dict, constraints, options);
  }

  return { loadDictionary, solve };
}

function initApp() {
  const store = createStore();
  const solver = createSolverClient();
  const loadedModes = new Set();
  const syncedModes = new Set();
  const rawDictCache = new Map();
  let latestSolveToken = 0;
  let lastWarnedUnknownKey = '';

  const el = {
    metaTheme: document.getElementById('meta-theme-color'),
    langCheckbox: document.getElementById('lang-checkbox'),
    langLabels: document.querySelectorAll('.lang-label'),
    headerTitle: document.getElementById('header-title'),
    headerSubtitle: document.getElementById('header-subtitle'),

    btnTogglePanel: document.getElementById('btn-toggle-panel'),
    panelToggleLabel: document.getElementById('panel-toggle-label'),
    panelToggleCount: document.getElementById('panel-toggle-count'),
    btnClosePanel: document.getElementById('btn-close-panel'),
    sheetBackdrop: document.getElementById('sheet-backdrop'),
    suggestionsPanel: document.getElementById('suggestions-panel'),

    btnReset: document.getElementById('btn-reset'),
    btnTheme: document.getElementById('btn-theme'),
    iconMoon: document.getElementById('icon-moon'),
    iconSun: document.getElementById('icon-sun'),
    btnSettings: document.getElementById('btn-settings'),
    btnHelp: document.getElementById('btn-help'),

    board: document.getElementById('board'),
    keyboard: document.getElementById('keyboard'),
    actionHint: document.getElementById('action-hint'),
    quickSuggestions: document.getElementById('quick-suggestions'),
    btnUndo: document.getElementById('btn-undo'),
    btnSubmit: document.getElementById('btn-submit'),

    summaryCount: document.getElementById('summary-count'),
    summaryLabel: document.getElementById('summary-label'),
    dictStatusBadge: document.getElementById('dict-status-badge'),
    stratEntropy: document.getElementById('strat-entropy'),
    stratMinimax: document.getElementById('strat-minimax'),

    tabSuggestions: document.getElementById('tab-suggestions'),
    tabCandidates: document.getElementById('tab-candidates'),
    tabCandidatesBadge: document.getElementById('tab-candidates-badge'),
    paneSuggestions: document.getElementById('pane-suggestions'),
    paneCandidates: document.getElementById('pane-candidates'),
    suggestionsList: document.getElementById('suggestions-list'),
    candidateSearch: document.getElementById('candidate-search'),
    candidatesGrid: document.getElementById('candidates-grid'),

    toastContainer: document.getElementById('toast-container'),
    modalHelp: document.getElementById('modal-help'),
    modalSettings: document.getElementById('modal-settings'),

    settingDark: document.getElementById('setting-dark'),
    settingContrast: document.getElementById('setting-contrast'),
    settingHard: document.getElementById('setting-hard'),
    settingAutoGreen: document.getElementById('setting-autogreen'),
    dictInfoText: document.getElementById('dict-info-text'),
    btnSyncDict: document.getElementById('btn-sync-dict'),
    customDictInput: document.getElementById('custom-dict-input'),
    btnImportDict: document.getElementById('btn-import-dict'),
    btnRestoreDict: document.getElementById('btn-restore-dict'),
  };

  function showToast(message, duration = 2200) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, duration);
  }

  const boardView = createBoard(el.board, {
    onTileCycle(rowIdx, colIdx, direction) {
      const changed = cycleTileState(store, rowIdx, colIdx, direction);
      if (!changed) return;
      boardView.animateTap(rowIdx, colIdx);
      renderBoardAndControls();
      if (changed.wasLocked) {
        triggerSolve();
      }
    },
  });

  const keyboardView = createKeyboard(el.keyboard, {
    onKey(key) {
      if (key === 'ENTER') {
        handleSubmitRow();
      } else if (key === 'BACKSPACE') {
        handleBackspace();
      } else {
        handleLetter(key);
      }
    },
  });

  const suggestionsView = createSuggestionsView({
    panelToggleCountEl: el.panelToggleCount,
    quickSuggestionsEl: el.quickSuggestions,
    summaryCountEl: el.summaryCount,
    summaryLabelEl: el.summaryLabel,
    dictStatusBadgeEl: el.dictStatusBadge,
    tabCandidatesBadgeEl: el.tabCandidatesBadge,
    suggestionsListEl: el.suggestionsList,
    candidatesGridEl: el.candidatesGrid,
    onPickWord(word) {
      const board = getActiveBoard(store);
      if (board.solved || board.activeRow >= MAX_ROWS) {
        showToast('Papan sudah selesai. Klik Mulai Ulang dulu.');
        return;
      }
      if (fillActiveWord(store, word)) {
        const r = board.activeRow;
        for (let c = 0; c < WORD_LEN; c++) {
          boardView.animatePop(r, c);
        }
        // Close mobile overlay drawer after picking a word on small screens
        if (window.innerWidth < 900 && store.prefs.panelOpen) {
          setPanelOpen(false);
        }
        renderBoardAndControls();
      }
    },
    onReset() {
      handleReset();
    },
  });

  function setPanelOpen(open) {
    store.prefs.panelOpen = open;
    savePrefs(store.prefs);
    el.suggestionsPanel.classList.toggle('is-open', open);
    el.sheetBackdrop.classList.toggle('is-open', open);
    el.btnTogglePanel.classList.toggle('is-active', open);
    el.btnTogglePanel.setAttribute('aria-expanded', String(open));
    el.panelToggleLabel.textContent = open ? 'Tutup Saran' : 'Saran';
  }

  function applyPrefsToDom() {
    const { theme, highContrast, hardMode, strategy, autoGreen, mode, panelOpen } = store.prefs;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.contrast = highContrast ? 'high' : 'normal';
    el.metaTheme.setAttribute('content', theme === 'dark' ? '#121213' : '#ffffff');

    el.iconMoon.classList.toggle('hidden', theme === 'dark');
    el.iconSun.classList.toggle('hidden', theme !== 'dark');

    el.settingDark.checked = theme === 'dark';
    el.settingContrast.checked = highContrast;
    el.settingHard.checked = hardMode;
    el.settingAutoGreen.checked = autoGreen;

    el.stratEntropy.classList.toggle('is-active', strategy === 'entropy');
    el.stratMinimax.classList.toggle('is-active', strategy === 'minimax');

    el.langCheckbox.checked = mode === 'katla';
    el.langLabels.forEach((lbl) => {
      lbl.classList.toggle('is-active', lbl.dataset.lang === mode);
    });

    el.headerTitle.textContent = mode === 'katla' ? 'Katla Solver' : 'Wordle Solver';
    el.headerSubtitle.textContent =
      mode === 'katla'
        ? 'Masukkan kata Katla, klik kotak untuk ubah warna verdict, lalu lihat saran.'
        : 'Masukkan kata Wordle, klik kotak untuk ubah warna verdict, lalu lihat saran.';

    el.suggestionsPanel.classList.toggle('is-open', panelOpen);
    el.sheetBackdrop.classList.toggle('is-open', panelOpen);
    el.btnTogglePanel.classList.toggle('is-active', panelOpen);
    el.btnTogglePanel.setAttribute('aria-expanded', String(panelOpen));
    el.panelToggleLabel.textContent = panelOpen ? 'Tutup Saran' : 'Saran';

    updateDictInfoText();
  }

  function updateDictInfoText() {
    const meta = store.dictMeta[store.prefs.mode];
    if (!meta) {
      el.dictInfoText.textContent = 'Memuat info kamus...';
      return;
    }
    el.dictInfoText.textContent = `${meta.name}: ${meta.answerCount.toLocaleString('id-ID')} kata jawaban · ${meta.allowedCount.toLocaleString('id-ID')} kata valid. (${meta.source})`;
  }

  function renderBoardAndControls() {
    const board = getActiveBoard(store);
    boardView.render(board);

    const constraints = getLockedConstraints(board);
    keyboardView.updateStates(computeKeyboardStates(constraints));

    const filledLen = getActiveRowLength(board);
    const hasLocked = constraints.length > 0;
    const res = store.results[store.prefs.mode];

    el.btnUndo.classList.toggle('hidden', !hasLocked);
    el.btnSubmit.disabled = board.solved || board.activeRow >= MAX_ROWS || filledLen < WORD_LEN;

    if (board.solved) {
      el.actionHint.innerHTML = '<strong>Kata ditemukan! 🎉</strong>';
    } else if (res?.impossible) {
      el.actionHint.innerHTML = '<strong>0 kata cocok</strong> — cek warna di kotak.';
    } else if (filledLen > 0 && filledLen < WORD_LEN) {
      el.actionHint.textContent = `Ketik ${WORD_LEN - filledLen} huruf lagi...`;
    } else if (filledLen === WORD_LEN) {
      el.actionHint.innerHTML = 'Klik kotak atur warna → tekan <strong>Cari Saran</strong>.';
    } else if (res) {
      el.actionHint.textContent =
        res.remainingCount === 1
          ? '1 kata cocok:'
          : `${res.remainingCount.toLocaleString('id-ID')} cocok · Saran:`;
    } else {
      el.actionHint.textContent = 'Ketik kata pertamamu atau pilih saran →';
    }
  }

  function renderSuggestions() {
    const mode = store.prefs.mode;
    const board = getActiveBoard(store);
    suggestionsView.render({
      result: store.results[mode],
      solved: board.solved,
      solving: store.solving,
      dictMeta: store.dictMeta[mode],
      candidateQuery: store.candidateQuery,
      mode,
    });
    renderBoardAndControls();
  }

  async function upgradeDictionaryInBackground(mode, baseDict, notifyUser = false) {
    if (syncedModes.has(mode) && !notifyUser) return false;
    try {
      const fullDict = await fetchFullRemoteDictionary(mode, baseDict);
      await setCachedDictionary(mode, fullDict);
      rawDictCache.set(mode, fullDict);
      const meta = await solver.loadDictionary(mode, fullDict);
      store.dictMeta[mode] = meta;
      loadedModes.add(mode);
      syncedModes.add(mode);
      updateDictInfoText();
      if (store.prefs.mode === mode) {
        await triggerSolve();
      }
      if (notifyUser) {
        showToast(`${meta.name} lengkap dimuat (${meta.allowedCount.toLocaleString('id-ID')} kata)!`);
      }
      return true;
    } catch {
      if (notifyUser) {
        showToast('Gagal mengunduh kamus online. Menggunakan kamus offline.', 3200);
      }
      return false;
    }
  }

  async function ensureDictionaryLoaded(mode) {
    if (loadedModes.has(mode)) return;

    store.solving = true;
    renderSuggestions();

    try {
      const cached = await getCachedDictionary(mode);
      if (cached && cached.answers?.length) {
        rawDictCache.set(mode, cached);
        const meta = await solver.loadDictionary(mode, cached);
        store.dictMeta[mode] = meta;
        loadedModes.add(mode);
        if (cached.isFullSync) syncedModes.add(mode);
        updateDictInfoText();
        return;
      }

      let rawDict = rawDictCache.get(mode);
      if (!rawDict) {
        const resp = await fetch(DICT_URLS[mode]);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        rawDict = await resp.json();
        rawDictCache.set(mode, rawDict);
      }
      const isAlreadyFull =
        (mode === 'wordle' && rawDict.allowed?.length >= 10000) ||
        (mode === 'katla' && rawDict.answers?.length >= 8000);
      rawDict.isFullSync = isAlreadyFull;

      const meta = await solver.loadDictionary(mode, rawDict);
      store.dictMeta[mode] = meta;
      loadedModes.add(mode);
      if (isAlreadyFull) syncedModes.add(mode);
      updateDictInfoText();

      if (!isAlreadyFull) {
        upgradeDictionaryInBackground(mode, rawDict, false);
      }
    } catch (err) {
      const hint =
        window.location.protocol === 'file:'
          ? 'Jalankan lewat server lokal (npm run dev) agar kamus bisa dimuat.'
          : `Gagal memuat kamus: ${err.message}`;
      showToast(hint, 4500);
      el.actionHint.textContent = 'Gagal memuat kamus.';
      el.suggestionsList.innerHTML = `<div class="state-banner is-error"><h3>Gagal Memuat Kamus</h3><p>${hint}</p></div>`;
      throw err;
    } finally {
      store.solving = false;
    }
  }

  async function triggerSolve() {
    const mode = store.prefs.mode;
    const token = ++latestSolveToken;

    if (!loadedModes.has(mode)) {
      await ensureDictionaryLoaded(mode);
      if (token !== latestSolveToken) return;
    }

    const board = getActiveBoard(store);
    const constraints = getLockedConstraints(board);
    store.solving = true;

    try {
      const result = await solver.solve(mode, constraints, {
        strategy: store.prefs.strategy,
        hardMode: store.prefs.hardMode,
        limit: 25,
      });
      if (token !== latestSolveToken) return;
      store.results[mode] = result;

      if (constraints.length > 0 && result.unknownWords?.length) {
        const lastWord = constraints[constraints.length - 1].word;
        const warnKey = `${mode}:${constraints.length}:${lastWord}`;
        if (result.unknownWords.includes(lastWord) && warnKey !== lastWarnedUnknownKey) {
          lastWarnedUnknownKey = warnKey;
          showToast(
            `Kata "${lastWord.toUpperCase()}" tidak ada di kamus aktif — cek apakah ada typo.`,
            3400
          );
        }
      }
    } catch (err) {
      if (token !== latestSolveToken) return;
      showToast(`Error solver: ${err.message}`);
    } finally {
      if (token === latestSolveToken) {
        store.solving = false;
        renderSuggestions();
      }
    }
  }

  function handleLetter(letter) {
    const board = getActiveBoard(store);
    const col = appendLetter(store, letter);
    if (col !== -1) {
      boardView.animatePop(board.activeRow, col);
      renderBoardAndControls();
    }
  }

  function handleBackspace() {
    const col = backspaceLetter(store);
    if (col !== -1) {
      renderBoardAndControls();
    }
  }

  function handleSubmitRow() {
    const res = commitActiveRow(store);
    if (!res.ok) {
      if (res.reason === 'incomplete') {
        boardView.animateShake(res.rowIdx);
        showToast('Masukkan 5 huruf terlebih dahulu.');
      }
      return;
    }

    renderBoardAndControls();
    if (res.isWin) {
      boardView.animateWin(res.rowIdx);
      showToast(`Mantap! "${res.word.toUpperCase()}" ketemu! 🎉`, 3000);
    }
    triggerSolve();
  }

  function handleUndo() {
    if (undoLastLockedRow(store)) {
      lastWarnedUnknownKey = '';
      renderBoardAndControls();
      triggerSolve();
    }
  }

  function handleReset() {
    resetActiveBoard(store);
    lastWarnedUnknownKey = '';
    store.candidateQuery = '';
    el.candidateSearch.value = '';
    renderBoardAndControls();
    triggerSolve();
  }

  async function switchMode(newMode) {
    if (store.prefs.mode === newMode) return;
    store.prefs.mode = newMode;
    store.candidateQuery = '';
    el.candidateSearch.value = '';
    savePrefs(store.prefs);
    applyPrefsToDom();
    renderBoardAndControls();
    await triggerSolve();
  }

  function setActiveTab(tab) {
    store.activeTab = tab;
    const isSugg = tab === 'suggestions';
    el.tabSuggestions.classList.toggle('is-active', isSugg);
    el.tabSuggestions.setAttribute('aria-selected', String(isSugg));
    el.tabCandidates.classList.toggle('is-active', !isSugg);
    el.tabCandidates.setAttribute('aria-selected', String(!isSugg));
    el.paneSuggestions.classList.toggle('hidden', !isSugg);
    el.paneCandidates.classList.toggle('hidden', isSugg);
  }

  function openModal(modalEl) {
    modalEl.classList.remove('hidden');
  }

  function closeModal(modalEl) {
    modalEl.classList.add('hidden');
  }

  function anyModalOpen() {
    return (
      !el.modalHelp.classList.contains('hidden') ||
      !el.modalSettings.classList.contains('hidden')
    );
  }

  // Event Listeners
  el.langCheckbox.addEventListener('change', () => {
    switchMode(el.langCheckbox.checked ? 'katla' : 'wordle');
  });

  el.langLabels.forEach((lbl) => {
    lbl.addEventListener('click', () => {
      switchMode(lbl.dataset.lang);
    });
  });

  el.btnTogglePanel.addEventListener('click', () => {
    setPanelOpen(!store.prefs.panelOpen);
  });
  el.btnClosePanel.addEventListener('click', () => setPanelOpen(false));
  el.sheetBackdrop.addEventListener('click', () => setPanelOpen(false));

  el.btnReset.addEventListener('click', handleReset);
  el.btnUndo.addEventListener('click', handleUndo);
  el.btnSubmit.addEventListener('click', handleSubmitRow);

  el.btnTheme.addEventListener('click', () => {
    store.prefs.theme = store.prefs.theme === 'dark' ? 'light' : 'dark';
    savePrefs(store.prefs);
    applyPrefsToDom();
  });

  el.btnHelp.addEventListener('click', () => openModal(el.modalHelp));
  el.btnSettings.addEventListener('click', () => openModal(el.modalSettings));

  document.querySelectorAll('[data-close-modal]').forEach((node) => {
    node.addEventListener('click', () => {
      const id = node.getAttribute('data-close-modal');
      const target = document.getElementById(id);
      if (target) closeModal(target);
    });
  });

  el.tabSuggestions.addEventListener('click', () => setActiveTab('suggestions'));
  el.tabCandidates.addEventListener('click', () => setActiveTab('candidates'));

  el.candidateSearch.addEventListener('input', (e) => {
    store.candidateQuery = e.target.value;
    renderSuggestions();
  });

  [el.stratEntropy, el.stratMinimax].forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.strategy;
      if (store.prefs.strategy === next) return;
      store.prefs.strategy = next;
      savePrefs(store.prefs);
      applyPrefsToDom();
      triggerSolve();
    });
  });

  el.settingHard.addEventListener('change', (e) => {
    store.prefs.hardMode = e.target.checked;
    savePrefs(store.prefs);
    applyPrefsToDom();
    triggerSolve();
  });

  el.settingDark.addEventListener('change', (e) => {
    store.prefs.theme = e.target.checked ? 'dark' : 'light';
    savePrefs(store.prefs);
    applyPrefsToDom();
  });

  el.settingContrast.addEventListener('change', (e) => {
    store.prefs.highContrast = e.target.checked;
    savePrefs(store.prefs);
    applyPrefsToDom();
  });

  el.settingAutoGreen.addEventListener('change', (e) => {
    store.prefs.autoGreen = e.target.checked;
    savePrefs(store.prefs);
    applyPrefsToDom();
  });

  el.btnSyncDict.addEventListener('click', async () => {
    const mode = store.prefs.mode;
    const raw = rawDictCache.get(mode);
    el.btnSyncDict.disabled = true;
    el.btnSyncDict.textContent = 'Mengunduh...';
    await upgradeDictionaryInBackground(mode, raw || null, true);
    el.btnSyncDict.disabled = false;
    el.btnSyncDict.textContent = 'Sinkronkan Kamus Resmi Online';
  });

  el.btnImportDict.addEventListener('click', async () => {
    const words = parseCustomWordlist(el.customDictInput.value);
    if (words.length < 2) {
      showToast('Masukkan minimal 2 kata 5 huruf (a–z).');
      return;
    }
    const mode = store.prefs.mode;
    const customDict = {
      id: `${mode}-custom`,
      name: `${mode === 'katla' ? 'Katla' : 'Wordle'} (Custom)`,
      source: 'Custom imported wordlist',
      isFullSync: true,
      answers: words,
      allowed: words,
      openers: null,
    };
    const meta = await solver.loadDictionary(mode, customDict);
    store.dictMeta[mode] = meta;
    loadedModes.add(mode);
    syncedModes.add(mode);
    updateDictInfoText();
    closeModal(el.modalSettings);
    await triggerSolve();
    showToast(`Kamus custom dimuat (${words.length.toLocaleString('id-ID')} kata)!`);
  });

  el.btnRestoreDict.addEventListener('click', async () => {
    const mode = store.prefs.mode;
    loadedModes.delete(mode);
    syncedModes.delete(mode);
    rawDictCache.delete(mode);
    await clearCachedDictionary(mode);
    el.customDictInput.value = '';
    await ensureDictionaryLoaded(mode);
    await triggerSolve();
    showToast('Kamus default dikembalikan.');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal(el.modalHelp);
      closeModal(el.modalSettings);
      if (window.innerWidth < 900) setPanelOpen(false);
      return;
    }

    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || anyModalOpen()) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      handleUndo();
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmitRow();
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      handleBackspace();
    } else if (/^[a-zA-Z]$/.test(e.key)) {
      e.preventDefault();
      handleLetter(e.key.toLowerCase());
    } else if (/^[1-5]$/.test(e.key)) {
      const board = getActiveBoard(store);
      if (!board.solved && board.activeRow < MAX_ROWS) {
        const col = Number(e.key) - 1;
        const changed = cycleTileState(store, board.activeRow, col, 1);
        if (changed) {
          e.preventDefault();
          boardView.animateTap(board.activeRow, col);
          renderBoardAndControls();
        }
      }
    }
  });

  applyPrefsToDom();
  renderBoardAndControls();
  triggerSolve();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

initApp();
