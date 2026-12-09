/**
 * Pure, high-performance Wordle (EN) & Katla (ID) solver engine.
 *
 * Feedback encoding (matches official NYT Wordle & Katla rules):
 *   0 = Absent  (Abu-abu)
 *   1 = Present (Kuning)
 *   2 = Correct (Hijau)
 *
 * A 5-tile verdict is packed into base-3 integer [0..242]:
 *   code = p0 + 3*p1 + 9*p2 + 27*p3 + 81*p4
 */

export const ABSENT = 0;
export const PRESENT = 1;
export const CORRECT = 2;
export const WORD_LENGTH = 5;
export const PATTERN_SPACE = 243; // 3^5

const LOG2 = Math.log(2);
const WORD_REGEX = /^[a-z]{5}$/;

/**
 * Encode a 5-element verdict array [0|1|2, ...] into base-3 integer [0..242].
 */
export function encodePattern(states) {
  return (
    states[0] +
    states[1] * 3 +
    states[2] * 9 +
    states[3] * 27 +
    states[4] * 81
  );
}

/**
 * Decode base-3 integer [0..242] into 5-element array [0|1|2, ...].
 */
export function decodePattern(code) {
  const out = new Array(5);
  let n = code;
  for (let i = 0; i < 5; i++) {
    out[i] = n % 3;
    n = (n - out[i]) / 3;
  }
  return out;
}

/**
 * Compute exact Wordle/Katla feedback code (0..242) for (guess, target).
 * Properly handles duplicate letters (Green pass first, then left-to-right Yellow pass).
 */
export function computePattern(guess, target) {
  let r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0;
  const rem = new Uint8Array(26);

  const g0 = guess.charCodeAt(0) - 97;
  const g1 = guess.charCodeAt(1) - 97;
  const g2 = guess.charCodeAt(2) - 97;
  const g3 = guess.charCodeAt(3) - 97;
  const g4 = guess.charCodeAt(4) - 97;

  const t0 = target.charCodeAt(0) - 97;
  const t1 = target.charCodeAt(1) - 97;
  const t2 = target.charCodeAt(2) - 97;
  const t3 = target.charCodeAt(3) - 97;
  const t4 = target.charCodeAt(4) - 97;

  if (g0 === t0) r0 = 2; else rem[t0]++;
  if (g1 === t1) r1 = 2; else rem[t1]++;
  if (g2 === t2) r2 = 2; else rem[t2]++;
  if (g3 === t3) r3 = 2; else rem[t3]++;
  if (g4 === t4) r4 = 2; else rem[t4]++;

  if (r0 === 0 && rem[g0] > 0) { r0 = 1; rem[g0]--; }
  if (r1 === 0 && rem[g1] > 0) { r1 = 1; rem[g1]--; }
  if (r2 === 0 && rem[g2] > 0) { r2 = 1; rem[g2]--; }
  if (r3 === 0 && rem[g3] > 0) { r3 = 1; rem[g3]--; }
  if (r4 === 0 && rem[g4] > 0) { r4 = 1; rem[g4]--; }

  return r0 + r1 * 3 + r2 * 9 + r3 * 27 + r4 * 81;
}

/**
 * Pre-encode dictionary words into compact Uint8Arrays for blazing-fast inner loops.
 */
export function prepareDictionary(rawDict) {
  const answers = rawDict.answers || [];
  const allowed = rawDict.allowed && rawDict.allowed.length ? rawDict.allowed : answers;

  const answerCodes = new Uint8Array(answers.length * 5);
  const answerSet = new Set();
  for (let i = 0; i < answers.length; i++) {
    const w = answers[i];
    answerSet.add(w);
    const off = i * 5;
    answerCodes[off] = w.charCodeAt(0) - 97;
    answerCodes[off + 1] = w.charCodeAt(1) - 97;
    answerCodes[off + 2] = w.charCodeAt(2) - 97;
    answerCodes[off + 3] = w.charCodeAt(3) - 97;
    answerCodes[off + 4] = w.charCodeAt(4) - 97;
  }

  const allowedCodes = new Uint8Array(allowed.length * 5);
  const allowedIsAnswer = new Uint8Array(allowed.length);
  const allowedSet = new Set();
  for (let i = 0; i < allowed.length; i++) {
    const w = allowed[i];
    allowedSet.add(w);
    if (answerSet.has(w)) allowedIsAnswer[i] = 1;
    const off = i * 5;
    allowedCodes[off] = w.charCodeAt(0) - 97;
    allowedCodes[off + 1] = w.charCodeAt(1) - 97;
    allowedCodes[off + 2] = w.charCodeAt(2) - 97;
    allowedCodes[off + 3] = w.charCodeAt(3) - 97;
    allowedCodes[off + 4] = w.charCodeAt(4) - 97;
  }

  const commonSet = new Set(rawDict.common || []);

  return {
    id: rawDict.id || 'custom',
    name: rawDict.name || 'Custom',
    source: rawDict.source || '',
    answers,
    allowed,
    answerCodes,
    allowedCodes,
    allowedIsAnswer,
    answerSet,
    allowedSet,
    commonSet,
    openers: rawDict.openers || null,
  };
}

function filterListIndices(words, wordCodes, constraints) {
  const n = words.length;
  if (!constraints || constraints.length === 0) {
    const all = new Int32Array(n);
    for (let i = 0; i < n; i++) all[i] = i;
    return all;
  }

  // Pre-encode constraints
  const cLen = constraints.length;
  const cCodes = new Uint8Array(cLen * 5);
  const cPatterns = new Uint8Array(cLen);
  for (let c = 0; c < cLen; c++) {
    const w = constraints[c].word.toLowerCase();
    const off = c * 5;
    cCodes[off] = w.charCodeAt(0) - 97;
    cCodes[off + 1] = w.charCodeAt(1) - 97;
    cCodes[off + 2] = w.charCodeAt(2) - 97;
    cCodes[off + 3] = w.charCodeAt(3) - 97;
    cCodes[off + 4] = w.charCodeAt(4) - 97;
    cPatterns[c] =
      typeof constraints[c].pattern === 'number'
        ? constraints[c].pattern
        : encodePattern(constraints[c].pattern);
  }

  const matches = [];
  const rem = new Uint8Array(26);

  for (let i = 0; i < n; i++) {
    const aOff = i * 5;
    const t0 = wordCodes[aOff];
    const t1 = wordCodes[aOff + 1];
    const t2 = wordCodes[aOff + 2];
    const t3 = wordCodes[aOff + 3];
    const t4 = wordCodes[aOff + 4];

    let ok = true;
    for (let c = 0; c < cLen; c++) {
      const cOff = c * 5;
      const g0 = cCodes[cOff];
      const g1 = cCodes[cOff + 1];
      const g2 = cCodes[cOff + 2];
      const g3 = cCodes[cOff + 3];
      const g4 = cCodes[cOff + 4];

      let r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0;
      if (g0 === t0) r0 = 2; else rem[t0]++;
      if (g1 === t1) r1 = 2; else rem[t1]++;
      if (g2 === t2) r2 = 2; else rem[t2]++;
      if (g3 === t3) r3 = 2; else rem[t3]++;
      if (g4 === t4) r4 = 2; else rem[t4]++;

      if (r0 === 0 && rem[g0] > 0) { r0 = 1; rem[g0]--; }
      if (r1 === 0 && rem[g1] > 0) { r1 = 1; rem[g1]--; }
      if (r2 === 0 && rem[g2] > 0) { r2 = 1; rem[g2]--; }
      if (r3 === 0 && rem[g3] > 0) { r3 = 1; rem[g3]--; }
      if (r4 === 0 && rem[g4] > 0) { r4 = 1; rem[g4]--; }

      // Fast cleanup of only the 5 target slots
      rem[t0] = 0; rem[t1] = 0; rem[t2] = 0; rem[t3] = 0; rem[t4] = 0;

      const pat = r0 + r1 * 3 + r2 * 9 + r3 * 27 + r4 * 81;
      if (pat !== cPatterns[c]) {
        ok = false;
        break;
      }
    }
    if (ok) matches.push(i);
  }

  return Int32Array.from(matches);
}

/**
 * Filter remaining valid answers matching ALL user constraints.
 * Returns array of indices into preparedDict.answers.
 */
export function filterCandidateIndices(dict, constraints) {
  return filterListIndices(dict.answers, dict.answerCodes, constraints);
}

/**
 * Build Hard Mode requirements from previous constraints:
 *  - exactGreen[pos] = letter code (0..25) or -1
 *  - minCounts[letter] = max revealed (green+yellow) occurrences in any single prior turn
 */
export function buildHardModeRules(constraints) {
  const exactGreen = new Int8Array(5).fill(-1);
  const minCounts = new Uint8Array(26);
  const turnCounts = new Uint8Array(26);

  for (let c = 0; c < constraints.length; c++) {
    const w = constraints[c].word.toLowerCase();
    const states =
      typeof constraints[c].pattern === 'number'
        ? decodePattern(constraints[c].pattern)
        : constraints[c].pattern;

    turnCounts.fill(0);
    for (let i = 0; i < 5; i++) {
      const code = w.charCodeAt(i) - 97;
      if (states[i] === CORRECT) {
        exactGreen[i] = code;
        turnCounts[code]++;
      } else if (states[i] === PRESENT) {
        turnCounts[code]++;
      }
    }
    for (let ch = 0; ch < 26; ch++) {
      if (turnCounts[ch] > minCounts[ch]) {
        minCounts[ch] = turnCounts[ch];
      }
    }
  }

  const requiredLetters = [];
  for (let ch = 0; ch < 26; ch++) {
    if (minCounts[ch] > 0) {
      requiredLetters.push([ch, minCounts[ch]]);
    }
  }

  return { exactGreen, minCounts, requiredLetters };
}

/**
 * Filter allowed guess indices that satisfy official Hard Mode rules.
 */
function filterHardModeGuessIndices(dict, constraints) {
  const { allowed, allowedCodes } = dict;
  const { exactGreen, requiredLetters } = buildHardModeRules(constraints);
  const indices = [];
  const counts = new Uint8Array(26);

  for (let i = 0; i < allowed.length; i++) {
    const off = i * 5;
    const c0 = allowedCodes[off];
    const c1 = allowedCodes[off + 1];
    const c2 = allowedCodes[off + 2];
    const c3 = allowedCodes[off + 3];
    const c4 = allowedCodes[off + 4];

    if (exactGreen[0] !== -1 && c0 !== exactGreen[0]) continue;
    if (exactGreen[1] !== -1 && c1 !== exactGreen[1]) continue;
    if (exactGreen[2] !== -1 && c2 !== exactGreen[2]) continue;
    if (exactGreen[3] !== -1 && c3 !== exactGreen[3]) continue;
    if (exactGreen[4] !== -1 && c4 !== exactGreen[4]) continue;

    if (requiredLetters.length > 0) {
      counts[c0]++; counts[c1]++; counts[c2]++; counts[c3]++; counts[c4]++;
      let ok = true;
      for (let r = 0; r < requiredLetters.length; r++) {
        if (counts[requiredLetters[r][0]] < requiredLetters[r][1]) {
          ok = false;
          break;
        }
      }
      counts[c0] = 0; counts[c1] = 0; counts[c2] = 0; counts[c3] = 0; counts[c4] = 0;
      if (!ok) continue;
    }

    indices.push(i);
  }

  return Int32Array.from(indices);
}

/**
 * Fast frequency-based shortlist when allowed * candidates is huge (e.g. > 3.5M pairs),
 * guaranteeing sub-50ms responsiveness even on mobile devices while keeping all remaining answers.
 */
function shortlistGuessIndices(dict, candidateIndices, guessPoolIndices, maxGuesses) {
  if (guessPoolIndices.length <= maxGuesses) return guessPoolIndices;

  const { answerCodes, allowedCodes, allowed } = dict;
  const charFreq = new Int32Array(26);
  const posFreq = new Int32Array(5 * 26);
  const seen = new Uint8Array(26);

  const candSet = new Set();
  for (let k = 0; k < candidateIndices.length; k++) {
    const idx = candidateIndices[k];
    candSet.add(dict.answers[idx]);
    const off = idx * 5;
    for (let p = 0; p < 5; p++) {
      const ch = answerCodes[off + p];
      posFreq[p * 26 + ch]++;
      if (!seen[ch]) {
        seen[ch] = 1;
        charFreq[ch]++;
      }
    }
    seen[answerCodes[off]] = 0;
    seen[answerCodes[off + 1]] = 0;
    seen[answerCodes[off + 2]] = 0;
    seen[answerCodes[off + 3]] = 0;
    seen[answerCodes[off + 4]] = 0;
  }

  const scored = new Array(guessPoolIndices.length);
  for (let i = 0; i < guessPoolIndices.length; i++) {
    const gIdx = guessPoolIndices[i];
    const off = gIdx * 5;
    let score = 0;
    for (let p = 0; p < 5; p++) {
      const ch = allowedCodes[off + p];
      score += posFreq[p * 26 + ch];
      if (!seen[ch]) {
        seen[ch] = 1;
        score += charFreq[ch] * 2;
      }
    }
    seen[allowedCodes[off]] = 0;
    seen[allowedCodes[off + 1]] = 0;
    seen[allowedCodes[off + 2]] = 0;
    seen[allowedCodes[off + 3]] = 0;
    seen[allowedCodes[off + 4]] = 0;

    // Always prioritize keeping actual remaining answers in the shortlist
    if (candSet.has(allowed[gIdx])) score += 1e9;
    scored[i] = { gIdx, score };
  }

  scored.sort((a, b) => b.score - a.score);
  const limit = Math.min(maxGuesses, scored.length);
  const out = new Int32Array(limit);
  for (let i = 0; i < limit; i++) out[i] = scored[i].gIdx;
  return out;
}

/**
 * Main solve function: filters remaining answers and ranks best next guesses.
 */
export function solveStep(dict, constraints, options = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const strategy = options.strategy === 'minimax' ? 'minimax' : 'entropy';
  const hardMode = Boolean(options.hardMode);
  const limit = options.limit || 20;

  const validConstraints = (constraints || []).filter(
    (c) => c && typeof c.word === 'string' && WORD_REGEX.test(c.word.toLowerCase())
  );

  const unknownWordsSet = new Set();
  for (let c = 0; c < validConstraints.length; c++) {
    const w = validConstraints[c].word.toLowerCase();
    if (!dict.allowedSet.has(w)) unknownWordsSet.add(w);
  }
  const unknownWords = Array.from(unknownWordsSet);

  let sourceWords = dict.answers;
  let sourceCodes = dict.answerCodes;
  let candidateIndices = filterListIndices(sourceWords, sourceCodes, validConstraints);
  let usedFallbackAllowed = false;

  // Fallback to full allowed wordlist if curated answers list has 0 matches
  if (candidateIndices.length === 0 && validConstraints.length > 0 && dict.allowed.length > dict.answers.length) {
    sourceWords = dict.allowed;
    sourceCodes = dict.allowedCodes;
    candidateIndices = filterListIndices(sourceWords, sourceCodes, validConstraints);
    if (candidateIndices.length > 0) usedFallbackAllowed = true;
  }

  const remainingCount = candidateIndices.length;
  const remainingEntropyBits = remainingCount > 0 ? Math.log2(remainingCount) : 0;

  // Build candidate word list (all remaining answers)
  const candidates = new Array(remainingCount);
  const remainingAnswerSet = new Set();
  for (let i = 0; i < remainingCount; i++) {
    const w = sourceWords[candidateIndices[i]];
    candidates[i] = w;
    remainingAnswerSet.add(w);
  }

  // Turn 0 shortcut: use precomputed exact openers if available!
  if (validConstraints.length === 0 && dict.openers && dict.openers[strategy]) {
    const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      remainingCount,
      remainingEntropyBits,
      candidates,
      suggestions: dict.openers[strategy].slice(0, limit),
      solved: false,
      impossible: false,
      usedFallbackAllowed: false,
      unknownWords,
      elapsedMs,
    };
  }

  // Impossible state (contradictory verdicts or word not in dictionary)
  if (remainingCount === 0) {
    const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      remainingCount: 0,
      remainingEntropyBits: 0,
      candidates: [],
      suggestions: [],
      solved: false,
      impossible: true,
      usedFallbackAllowed: false,
      unknownWords,
      elapsedMs,
    };
  }

  // Already narrowed down to 1 or 2 exact answers -> always guess the answer directly!
  if (remainingCount <= 2) {
    const hasCommon = dict.commonSet && dict.commonSet.size > 0;
    const orderedCandidates =
      remainingCount === 2 && hasCommon
        ? [...candidates].sort((a, b) => {
            const ac = dict.commonSet.has(a) ? 1 : 0;
            const bc = dict.commonSet.has(b) ? 1 : 0;
            if (ac !== bc) return bc - ac;
            return a.localeCompare(b);
          })
        : candidates;

    const suggestions = orderedCandidates.map((word) => ({
      word,
      entropy: remainingCount === 2 ? 1.0 : 0.0,
      expectedRemaining: 1.0,
      maxBucket: 1,
      isAnswer: true,
    }));
    const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      remainingCount,
      remainingEntropyBits,
      candidates: orderedCandidates,
      suggestions,
      solved: remainingCount === 1,
      impossible: false,
      usedFallbackAllowed,
      unknownWords,
      elapsedMs,
    };
  }

  // Determine guess pool
  let guessPool;
  if (hardMode && validConstraints.length > 0) {
    guessPool = filterHardModeGuessIndices(dict, validConstraints);
    // Fallback to remaining candidates if hard mode filter somehow emptied due to custom word
    if (guessPool.length === 0) {
      guessPool = new Int32Array(remainingCount);
      // Map remaining candidates back to allowed indices if present
      const allowedIdxMap = new Map();
      for (let i = 0; i < dict.allowed.length; i++) allowedIdxMap.set(dict.allowed[i], i);
      const fallback = [];
      for (let i = 0; i < remainingCount; i++) {
        const ai = allowedIdxMap.get(candidates[i]);
        if (ai !== undefined) fallback.push(ai);
      }
      guessPool = Int32Array.from(fallback);
    }
  } else {
    guessPool = new Int32Array(dict.allowed.length);
    for (let i = 0; i < dict.allowed.length; i++) guessPool[i] = i;
  }

  // Keep worst-case runtime snappy on mobile phones (< ~40ms)
  const PAIR_BUDGET = 2_200_000;
  if (guessPool.length * remainingCount > PAIR_BUDGET) {
    const maxG =
      remainingCount <= 400
        ? Math.max(remainingCount, Math.floor(PAIR_BUDGET / remainingCount), 350)
        : Math.max(300, Math.min(guessPool.length, Math.floor(PAIR_BUDGET / remainingCount)));
    guessPool = shortlistGuessIndices(
      { ...dict, answers: sourceWords, answerCodes: sourceCodes },
      candidateIndices,
      guessPool,
      maxG
    );
  }

  // Pack remaining candidate codes contiguously for CPU cache locality
  const { allowedCodes, allowed } = dict;
  const candCodes = new Uint8Array(remainingCount * 5);
  for (let i = 0; i < remainingCount; i++) {
    const srcOff = candidateIndices[i] * 5;
    const dstOff = i * 5;
    candCodes[dstOff] = sourceCodes[srcOff];
    candCodes[dstOff + 1] = sourceCodes[srcOff + 1];
    candCodes[dstOff + 2] = sourceCodes[srcOff + 2];
    candCodes[dstOff + 3] = sourceCodes[srcOff + 3];
    candCodes[dstOff + 4] = sourceCodes[srcOff + 4];
  }

  const buckets = new Int32Array(PATTERN_SPACE);
  const rem = new Uint8Array(26);
  const invN = 1 / remainingCount;
  const invLog2 = 1 / LOG2;
  const scored = new Array(guessPool.length);

  for (let gi = 0; gi < guessPool.length; gi++) {
    const gIdx = guessPool[gi];
    const gOff = gIdx * 5;
    const g0 = allowedCodes[gOff];
    const g1 = allowedCodes[gOff + 1];
    const g2 = allowedCodes[gOff + 2];
    const g3 = allowedCodes[gOff + 3];
    const g4 = allowedCodes[gOff + 4];

    buckets.fill(0);

    for (let ci = 0; ci < remainingCount; ci++) {
      const tOff = ci * 5;
      const t0 = candCodes[tOff];
      const t1 = candCodes[tOff + 1];
      const t2 = candCodes[tOff + 2];
      const t3 = candCodes[tOff + 3];
      const t4 = candCodes[tOff + 4];

      let r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0;
      if (g0 === t0) r0 = 2; else rem[t0]++;
      if (g1 === t1) r1 = 2; else rem[t1]++;
      if (g2 === t2) r2 = 2; else rem[t2]++;
      if (g3 === t3) r3 = 2; else rem[t3]++;
      if (g4 === t4) r4 = 2; else rem[t4]++;

      if (r0 === 0 && rem[g0] > 0) { r0 = 1; rem[g0]--; }
      if (r1 === 0 && rem[g1] > 0) { r1 = 1; rem[g1]--; }
      if (r2 === 0 && rem[g2] > 0) { r2 = 1; rem[g2]--; }
      if (r3 === 0 && rem[g3] > 0) { r3 = 1; rem[g3]--; }
      if (r4 === 0 && rem[g4] > 0) { r4 = 1; rem[g4]--; }

      rem[t0] = 0; rem[t1] = 0; rem[t2] = 0; rem[t3] = 0; rem[t4] = 0;

      buckets[r0 + r1 * 3 + r2 * 9 + r3 * 27 + r4 * 81]++;
    }

    let entropy = 0;
    let sumSq = 0;
    let maxBucket = 0;
    for (let b = 0; b < PATTERN_SPACE; b++) {
      const cnt = buckets[b];
      if (cnt > 0) {
        const p = cnt * invN;
        entropy -= p * Math.log(p) * invLog2;
        sumSq += cnt * cnt;
        if (cnt > maxBucket) maxBucket = cnt;
      }
    }

    const word = allowed[gIdx];
    const isAnswer = remainingAnswerSet.has(word);
    const isCommon = Boolean(dict.commonSet && dict.commonSet.size > 0 && dict.commonSet.has(word));
    // Tiny tie-breakers preferring valid remaining answers and common everyday words
    const rankScore =
      entropy +
      (isAnswer ? 0.04 / Math.sqrt(remainingCount) : 0) +
      (isCommon ? 0.015 : 0);

    scored[gi] = {
      word,
      entropy: Math.round(entropy * 1000) / 1000,
      expectedRemaining: Math.round(sumSq * invN * 100) / 100,
      maxBucket,
      isAnswer,
      _isCommon: isCommon,
      _rankScore: rankScore,
    };
  }

  if (strategy === 'minimax') {
    scored.sort((a, b) => {
      if (a.maxBucket !== b.maxBucket) return a.maxBucket - b.maxBucket;
      if (a.isAnswer !== b.isAnswer) return a.isAnswer ? -1 : 1;
      if (a._isCommon !== b._isCommon) return a._isCommon ? -1 : 1;
      if (b.entropy !== a.entropy) return b.entropy - a.entropy;
      return a.word.localeCompare(b.word);
    });
  } else {
    scored.sort((a, b) => {
      if (Math.abs(b._rankScore - a._rankScore) > 1e-6) return b._rankScore - a._rankScore;
      if (a.isAnswer !== b.isAnswer) return a.isAnswer ? -1 : 1;
      if (a._isCommon !== b._isCommon) return a._isCommon ? -1 : 1;
      if (a.maxBucket !== b.maxBucket) return a.maxBucket - b.maxBucket;
      return a.word.localeCompare(b.word);
    });
  }

  const cleanAll = scored.map(({ _rankScore, _isCommon, ...item }) => item);
  if (validConstraints.length === 0 && !hardMode) {
    if (!dict.openers) dict.openers = {};
    dict.openers[strategy] = cleanAll.slice(0, Math.max(25, limit));
  }

  const suggestions = cleanAll.slice(0, limit);
  const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  return {
    remainingCount,
    remainingEntropyBits,
    candidates,
    suggestions,
    solved: false,
    impossible: false,
    usedFallbackAllowed,
    unknownWords,
    elapsedMs,
  };
}

/**
 * Compute per-letter best verdict state for coloring the on-screen keyboard.
 * Priority: CORRECT (2) > PRESENT (1) > ABSENT (0).
 */
export function computeKeyboardStates(constraints) {
  const map = {};
  for (let c = 0; c < constraints.length; c++) {
    const word = constraints[c].word.toLowerCase();
    const states = constraints[c].pattern;
    for (let i = 0; i < 5; i++) {
      const ch = word[i];
      const st = states[i];
      if (map[ch] === undefined || st > map[ch]) {
        map[ch] = st;
      }
    }
  }
  return map;
}

/**
 * Parse a user-supplied wordlist (.txt lines, comma/space separated, or JSON array).
 */
export function parseCustomWordlist(rawText) {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return [];

  let rawItems = [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) rawItems = parsed.map(String);
    } catch {
      rawItems = trimmed.split(/[\s,;"'[\]]+/);
    }
  } else {
    rawItems = trimmed.split(/[\s,;]+/);
  }

  const unique = new Set();
  for (let i = 0; i < rawItems.length; i++) {
    const w = rawItems[i].trim().toLowerCase();
    if (WORD_REGEX.test(w)) unique.add(w);
  }
  return Array.from(unique).sort();
}
