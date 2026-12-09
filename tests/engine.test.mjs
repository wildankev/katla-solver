import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ABSENT,
  PRESENT,
  CORRECT,
  computePattern,
  encodePattern,
  decodePattern,
  prepareDictionary,
  solveStep,
  computeKeyboardStates,
  parseCustomWordlist,
} from '../src/solver/engine.js';

import {
  createStore,
  getActiveBoard,
  appendLetter,
  backspaceLetter,
  fillActiveWord,
  cycleTileState,
  commitActiveRow,
  undoLastLockedRow,
  getLockedConstraints,
  resetActiveBoard,
} from '../src/state.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('encodePattern and decodePattern round-trip for all 243 patterns', () => {
  for (let code = 0; code < 243; code++) {
    const arr = decodePattern(code);
    assert.equal(arr.length, 5);
    assert.equal(encodePattern(arr), code);
  }
});

test('computePattern handles exact duplicate-letter Wordle/Katla rules', () => {
  assert.deepEqual(decodePattern(computePattern('speed', 'abide')), [0, 0, 1, 0, 1]);
  assert.deepEqual(decodePattern(computePattern('speed', 'erase')), [1, 0, 1, 1, 0]);
  assert.deepEqual(decodePattern(computePattern('speed', 'steal')), [2, 0, 2, 0, 0]);
  assert.deepEqual(decodePattern(computePattern('geese', 'crepe')), [0, 0, 2, 0, 2]);
  assert.deepEqual(decodePattern(computePattern('katak', 'karta')), [2, 2, 1, 1, 0]);
  assert.deepEqual(decodePattern(computePattern('surat', 'surat')), [2, 2, 2, 2, 2]);
});

test('solver eliminates trap words using an eliminator in normal mode vs respects hard mode', () => {
  const rawDict = {
    id: 'mini',
    name: 'Mini',
    answers: ['batch', 'catch', 'hatch', 'match', 'watch'],
    allowed: ['batch', 'catch', 'hatch', 'match', 'watch', 'cwmbh', 'chimp'],
  };
  const dict = prepareDictionary(rawDict);

  const constraints = [{ word: 'latch', pattern: [0, 2, 2, 2, 2] }];

  const normal = solveStep(dict, constraints, { strategy: 'entropy', hardMode: false });
  assert.equal(normal.remainingCount, 5);
  assert.equal(normal.suggestions[0].word, 'cwmbh');
  assert.ok(normal.suggestions[0].entropy > 2.3);
  assert.equal(normal.suggestions[0].isAnswer, false);

  const hard = solveStep(dict, constraints, { strategy: 'entropy', hardMode: true });
  assert.equal(hard.remainingCount, 5);
  assert.ok(rawDict.answers.includes(hard.suggestions[0].word));
  assert.notEqual(hard.suggestions[0].word, 'cwmbh');
});

test('solver runs fast and solves real Wordle (EN) & Katla (ID) games end-to-end', () => {
  const wordleRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/wordle.json'), 'utf8'));
  const katlaRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/katla.json'), 'utf8'));

  const wordleDict = prepareDictionary(wordleRaw);
  const katlaDict = prepareDictionary(katlaRaw);

  let constraints = [];
  for (let turn = 0; turn < 6; turn++) {
    const res = solveStep(wordleDict, constraints, { strategy: 'entropy' });
    assert.ok(res.suggestions.length > 0);
    const guess = res.suggestions[0].word;
    const pat = decodePattern(computePattern(guess, 'crane'));
    if (pat.every((v) => v === CORRECT)) {
      assert.ok(turn < 6);
      break;
    }
    constraints.push({ word: guess, pattern: pat });
    assert.ok(turn < 5, 'Should solve Wordle within 6 turns');
  }

  constraints = [];
  for (let turn = 0; turn < 6; turn++) {
    const res = solveStep(katlaDict, constraints, { strategy: 'entropy' });
    assert.ok(res.suggestions.length > 0);
    const guess = res.suggestions[0].word;
    const pat = decodePattern(computePattern(guess, 'hujan'));
    if (pat.every((v) => v === CORRECT)) {
      assert.ok(turn < 6);
      break;
    }
    constraints.push({ word: guess, pattern: pat });
    assert.ok(turn < 5, 'Should solve Katla within 6 turns');
  }
});

test('minimax strategy minimizes worst-case bucket size', () => {
  const katlaRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/katla.json'), 'utf8'));
  const katlaDict = prepareDictionary(katlaRaw);

  const res = solveStep(katlaDict, [{ word: 'tarik', pattern: [0, 1, 0, 0, 0] }], {
    strategy: 'minimax',
  });
  assert.ok(res.remainingCount > 10);
  assert.ok(res.suggestions.length > 0);
  for (let i = 1; i < res.suggestions.length; i++) {
    assert.ok(res.suggestions[i - 1].maxBucket <= res.suggestions[i].maxBucket);
  }
});

test('impossible constraints return remainingCount = 0 and impossible = true', () => {
  const katlaRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/katla.json'), 'utf8'));
  const katlaDict = prepareDictionary(katlaRaw);

  const res = solveStep(katlaDict, [
    { word: 'surat', pattern: [2, 2, 2, 2, 2] },
    { word: 'makan', pattern: [2, 2, 2, 2, 2] },
  ]);
  assert.equal(res.remainingCount, 0);
  assert.equal(res.impossible, true);
});

test('computeKeyboardStates respects CORRECT > PRESENT > ABSENT priority', () => {
  const states = computeKeyboardStates([
    { word: 'speed', pattern: [ABSENT, ABSENT, PRESENT, ABSENT, PRESENT] },
    { word: 'steal', pattern: [CORRECT, ABSENT, CORRECT, ABSENT, ABSENT] },
  ]);
  assert.equal(states.s, CORRECT);
  assert.equal(states.e, CORRECT);
  assert.equal(states.d, PRESENT);
  assert.equal(states.p, ABSENT);
});

test('parseCustomWordlist cleans JSON and plain text cleanly', () => {
  assert.deepEqual(parseCustomWordlist('Surat, MAKAN\nhujan; 12345 kata panjang'), [
    'hujan',
    'makan',
    'surat',
  ]);
  assert.deepEqual(parseCustomWordlist('["Karta", "karta", "ab", "serat"]'), [
    'karta',
    'serat',
  ]);
});

test('state store supports typing, color cycling, auto-green, editing locked rows, undo, and per-mode isolation', () => {
  const store = createStore();
  store.prefs.mode = 'katla';
  store.prefs.autoGreen = true;

  // Type "surat" with backspace test
  for (const ch of 'surax') appendLetter(store, ch);
  backspaceLetter(store);
  appendLetter(store, 't');

  // Cycle tile 0 -> yellow -> green, tile 3 -> yellow
  cycleTileState(store, 0, 0, 1);
  cycleTileState(store, 0, 0, 1);
  cycleTileState(store, 0, 3, 1);

  const commit1 = commitActiveRow(store);
  assert.equal(commit1.ok, true);
  assert.equal(commit1.isWin, false);
  assert.equal(getActiveBoard(store).activeRow, 1);

  // Auto-green should pre-mark col 0 as CORRECT when filling "sikat"
  fillActiveWord(store, 'sikat');
  assert.equal(getActiveBoard(store).rows[1].states[0], CORRECT);
  assert.equal(getActiveBoard(store).rows[1].states[1], ABSENT);

  // Edit previously locked row 0 col 3 backwards (yellow -> absent)
  const edited = cycleTileState(store, 0, 3, -1);
  assert.equal(edited.wasLocked, true);
  assert.equal(edited.state, ABSENT);

  // Switch to Wordle mode -> Katla board stays intact, Wordle is fresh
  store.prefs.mode = 'wordle';
  assert.equal(getLockedConstraints(getActiveBoard(store)).length, 0);
  store.prefs.mode = 'katla';
  assert.equal(getLockedConstraints(getActiveBoard(store)).length, 1);

  // Undo re-opens row 0 and clears draft row 1
  assert.equal(undoLastLockedRow(store), true);
  assert.equal(getActiveBoard(store).activeRow, 0);
  assert.equal(getActiveBoard(store).rows[0].locked, false);
  assert.equal(getActiveBoard(store).rows[1].letters.join(''), '');

  // Reset clears board
  resetActiveBoard(store);
  assert.equal(getActiveBoard(store).rows[0].letters.join(''), '');
});

test('solver flags unknownWords, usedFallbackAllowed, and ranks commonSet words higher on ties', () => {
  const mini = prepareDictionary({
    id: 'mini-features',
    name: 'Mini Features',
    answers: ['abaka', 'umara'],
    allowed: ['abaka', 'umara', 'xyzzy'],
    common: ['umara'],
  });

  // Unknown word warning
  const unk = solveStep(mini, [{ word: 'zzzzz', pattern: [0, 0, 0, 0, 0] }]);
  assert.deepEqual(unk.unknownWords, ['zzzzz']);

  // Fallback to allowed when answers has 0 matches
  const fb = solveStep(mini, [{ word: 'xyzzy', pattern: [2, 2, 2, 2, 2] }]);
  assert.equal(fb.usedFallbackAllowed, true);
  assert.deepEqual(fb.candidates, ['xyzzy']);

  // Common tie-breaker when remainingCount === 2 and both have equal entropy
  const tie = solveStep(mini, [{ word: 'sedih', pattern: [0, 0, 0, 0, 0] }]);
  assert.equal(tie.remainingCount, 2);
  assert.equal(tie.candidates[0], 'umara');
});

test('bundled dictionaries satisfy quality invariants and solve DORKY + UMBRA quickly', () => {
  const wordleRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/wordle.json'), 'utf8'));
  const katlaRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/katla.json'), 'utf8'));

  // No slurs/profanity in wordle.json
  const blocklist = ['nigga', 'cunts', 'fucks', 'shits', 'assed', 'faggy', 'kikes', 'spics', 'chink', 'gooks'];
  for (const bad of blocklist) {
    assert.equal(wordleRaw.answers.includes(bad), false, `answers should not include ${bad}`);
    assert.equal(wordleRaw.allowed.includes(bad), false, `allowed should not include ${bad}`);
  }
  assert.equal(wordleRaw.answers.includes('dorky'), true);

  // Katla MUSIK + JARUM resolves cleanly
  const katlaDict = prepareDictionary(katlaRaw);
  const katlaRes = solveStep(katlaDict, [
    { word: 'musik', pattern: [1, 1, 0, 0, 0] },
    { word: 'jarum', pattern: [0, 1, 1, 1, 1] },
  ]);
  assert.deepEqual([...katlaRes.candidates].sort(), ['umara', 'umbar', 'umbra']);

  // Turn-0 solve without precomputed openers completes quickly
  const noOpenersKatla = prepareDictionary({ ...katlaRaw, openers: null });
  const t0Res = solveStep(noOpenersKatla, [], { strategy: 'entropy' });
  assert.ok(t0Res.suggestions.length > 0);
  assert.ok(t0Res.elapsedMs < 500, `Turn-0 took ${t0Res.elapsedMs}ms`);
});
