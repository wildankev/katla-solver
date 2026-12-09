/**
 * Browser-side dictionary cache (IndexedDB) & auto-sync for full official
 * Wordle (EN) and Katla (ID) wordlists.
 *
 * Ensures offline starter dictionaries load in 0ms, then seamlessly upgrades
 * to the complete official wordlists in the background (and caches them locally).
 */

const DB_NAME = 'wordle_katla_solver_db';
const DB_VERSION = 3;
const STORE_NAME = 'dictionaries_v3';
const WORD_RE = /^[a-z]{5}$/;

const WORDLE_ANSWERS_URL =
  'https://gist.githubusercontent.com/cfreshman/a03ef2cba789d8cf00c08f767e0fad7b/raw/wordle-answers-alphabetical.txt';
const WORDLE_ALLOWED_URL =
  'https://gist.githubusercontent.com/cfreshman/cdcdf777450c5b5301e439061d29694c/raw/wordle-allowed-guesses.txt';
const WORDLE_MIRROR_URL =
  'https://raw.githubusercontent.com/tabatkins/wordle-list/main/words';

const KATLA_URLS = [
  'https://raw.githubusercontent.com/pveyes/katla/main/public/words.json',
  'https://raw.githubusercontent.com/pveyes/katla/master/public/words.json',
  'https://raw.githubusercontent.com/pveyes/katla/main/assets/words.json',
  'https://raw.githubusercontent.com/pveyes/katla/main/words.json',
];

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const oldStore of ['dictionaries', 'dictionaries_v2']) {
        if (db.objectStoreNames.contains(oldStore)) {
          db.deleteObjectStore(oldStore);
        }
      }
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getCachedDictionary(mode) {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(mode);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setCachedDictionary(mode, dict) {
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dict, mode);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage errors in private browsing
  }
}

export async function clearCachedDictionary(mode) {
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(mode);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

function cleanLines(text) {
  const set = new Set();
  const parts = text.split(/\r?\n/);
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i].trim().toLowerCase();
    if (WORD_RE.test(w)) set.add(w);
  }
  return Array.from(set).sort();
}

async function fetchText(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchFullRemoteDictionary(mode, baseDict = null) {
  const baseAnswers = baseDict?.answers || [];
  const baseAllowed = baseDict?.allowed || baseAnswers;
  const baseCommon = baseDict?.common || [];

  if (mode === 'wordle') {
    try {
      const [ansTxt, allowTxt] = await Promise.all([
        fetchText(WORDLE_ANSWERS_URL),
        fetchText(WORDLE_ALLOWED_URL),
      ]);
      const answers = cleanLines(ansTxt);
      const extra = cleanLines(allowTxt);
      const allowed = Array.from(new Set([...answers, ...extra, ...baseAllowed])).sort();
      if (answers.length < 2000) throw new Error('Invalid Wordle list');
      return {
        id: 'wordle',
        name: 'Wordle (EN)',
        language: 'en',
        source: 'Kamus Resmi NYT Wordle (GitHub Sync)',
        isFullSync: true,
        answers,
        allowed,
        openers: null,
      };
    } catch {
      const mirrorTxt = await fetchText(WORDLE_MIRROR_URL);
      const remoteWords = cleanLines(mirrorTxt);
      if (remoteWords.length < 2000) throw new Error('Invalid mirror Wordle list');
      const merged = Array.from(new Set([...remoteWords, ...baseAnswers, ...baseAllowed])).sort();
      return {
        id: 'wordle',
        name: 'Wordle (EN)',
        language: 'en',
        source: 'Kamus Lengkap Wordle (GitHub Sync)',
        isFullSync: true,
        answers: merged,
        allowed: merged,
        openers: null,
      };
    }
  }

  if (mode === 'katla') {
    let lastErr = null;
    for (const url of KATLA_URLS) {
      try {
        const text = await fetchText(url);
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed) || parsed.length < 1000) {
          throw new Error('Invalid Katla list');
        }
        const set = new Set(baseAnswers);
        for (let i = 0; i < parsed.length; i++) {
          const w = String(parsed[i]).trim().toLowerCase();
          if (WORD_RE.test(w)) set.add(w);
        }
        const words = Array.from(set).sort();
        return {
          id: 'katla',
          name: 'Katla (ID)',
          language: 'id',
          source: 'Kamus Resmi Katla KBBI + Lokal',
          isFullSync: true,
          answers: words,
          allowed: words,
          common: baseCommon,
          openers: null,
        };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Gagal mengunduh kamus Katla.');
  }

  throw new Error(`Mode tidak dikenal: ${mode}`);
}
