/**
 * Dedicated Web Worker for Wordle & Katla solving.
 * Keeps all dictionary indexing and Shannon Entropy / Minimax computation
 * strictly off the UI main thread for butter-smooth mobile & desktop UX.
 */
import { prepareDictionary, solveStep } from './engine.js';

const dicts = new Map();

self.onmessage = (event) => {
  const msg = event.data;
  if (!msg || !msg.type) return;

  try {
    if (msg.type === 'LOAD_DICT') {
      const prepared = prepareDictionary(msg.dictionary);
      dicts.set(msg.mode, prepared);
      self.postMessage({
        type: 'DICT_LOADED',
        requestId: msg.requestId,
        mode: msg.mode,
        meta: {
          id: prepared.id,
          name: prepared.name,
          source: prepared.source,
          answerCount: prepared.answers.length,
          allowedCount: prepared.allowed.length,
        },
      });
      return;
    }

    if (msg.type === 'SOLVE') {
      const dict = dicts.get(msg.mode);
      if (!dict) {
        self.postMessage({
          type: 'ERROR',
          requestId: msg.requestId,
          error: `Dictionary "${msg.mode}" belum dimuat.`,
        });
        return;
      }

      const result = solveStep(dict, msg.constraints, msg.options);
      self.postMessage({
        type: 'SOLVE_RESULT',
        requestId: msg.requestId,
        mode: msg.mode,
        result,
      });
    }
  } catch (err) {
    self.postMessage({
      type: 'ERROR',
      requestId: msg.requestId,
      error: err?.message || String(err),
    });
  }
};
