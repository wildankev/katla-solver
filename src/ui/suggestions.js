/**
 * Suggestions View: updates the inline status/quick-pick bar AND the collapsible side tab.
 */

const MAX_RENDERED_CANDIDATES = 180;

function matchesWildcard(word, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (q.includes('_') || q.includes('?') || q.includes('.')) {
    const pattern = q.replace(/[_.?]/g, '.');
    try {
      const re = new RegExp(pattern.length === 5 ? `^${pattern}$` : pattern);
      return re.test(word);
    } catch {
      return word.includes(q);
    }
  }
  return word.includes(q);
}

export function createSuggestionsView({
  panelToggleCountEl,
  quickSuggestionsEl,
  summaryCountEl,
  summaryLabelEl,
  dictStatusBadgeEl,
  tabCandidatesBadgeEl,
  suggestionsListEl,
  candidatesGridEl,
  onPickWord,
  onReset,
}) {
  function render({ result, solved, solving, dictMeta, candidateQuery, mode }) {
    if (dictStatusBadgeEl && dictMeta) {
      const countText = dictMeta.answerCount
        ? `${dictMeta.answerCount.toLocaleString('id-ID')} kata`
        : 'Siap';
      dictStatusBadgeEl.textContent = dictMeta.isFullSync
        ? `Resmi · ${countText}`
        : `Offline · ${countText}`;
      dictStatusBadgeEl.classList.toggle('is-synced', Boolean(dictMeta.isFullSync));
    }

    if (solving && !result) {
      panelToggleCountEl.textContent = '...';
      summaryCountEl.textContent = '...';
      quickSuggestionsEl.innerHTML = '';
      suggestionsListEl.innerHTML = `<div class="state-banner"><p>Menyiapkan saran kata...</p></div>`;
      return;
    }

    if (!result) return;

    const { remainingCount, suggestions, candidates, impossible, usedFallbackAllowed } = result;

    // 1. Update toggle badge & side panel counters
    panelToggleCountEl.textContent = solved
      ? '✓'
      : remainingCount.toLocaleString('id-ID');
    summaryCountEl.textContent = remainingCount.toLocaleString('id-ID');
    summaryLabelEl.textContent =
      remainingCount === 1 ? 'kata yang cocok (ketemu!)' : 'kemungkinan kata cocok';
    tabCandidatesBadgeEl.textContent = remainingCount.toLocaleString('id-ID');

    // 2. Render quick clickable pills right in the inline bar (so works even when side tab is hidden!)
    quickSuggestionsEl.innerHTML = '';
    if (!solved && !impossible && suggestions.length > 0) {
      suggestions.slice(0, 4).forEach((item, idx) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = idx === 0 ? 'chip-word is-top' : 'chip-word';
        chip.textContent = item.word;
        chip.title = `Klik untuk isi "${item.word.toUpperCase()}"`;
        chip.addEventListener('click', () => onPickWord(item.word));
        quickSuggestionsEl.appendChild(chip);
      });
    }

    // 3. Render Full Suggestions List in the Side Tab
    suggestionsListEl.innerHTML = '';

    if (solved) {
      const banner = document.createElement('div');
      banner.className = 'state-banner is-win';
      banner.innerHTML = `
        <h3>Kata Ditemukan! 🎉</h3>
        <p>Semua 5 huruf sudah hijau. Klik Mulai Ulang untuk ronde baru.</p>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary btn-sm';
      btn.textContent = 'Mulai Ulang';
      btn.addEventListener('click', onReset);
      banner.appendChild(btn);
      suggestionsListEl.appendChild(banner);
    } else if (impossible) {
      const banner = document.createElement('div');
      banner.className = 'state-banner is-error';
      banner.innerHTML = `
        <h3>Tidak Ada Kata yang Cocok</h3>
        <p>Periksa ulang warna di kotak sebelumnya (klik kotak untuk ubah warna), atau buka Pengaturan lalu klik <b>Sinkronkan Kamus Resmi Online</b>.</p>
      `;
      suggestionsListEl.appendChild(banner);
    } else {
      if (usedFallbackAllowed && remainingCount > 0) {
        const fallbackNote = document.createElement('div');
        fallbackNote.className = 'fallback-note';
        fallbackNote.textContent = 'Kandidat dari kamus tambahan (kata jarang).';
        suggestionsListEl.appendChild(fallbackNote);
      }

      if (remainingCount === 1) {
        const solvedHint = document.createElement('div');
        solvedHint.className = 'state-banner is-win';
        solvedHint.innerHTML = `<h3>Pasti Ini Jawabannya!</h3><p>Klik kata di bawah untuk langsung memasukkannya.</p>`;
        suggestionsListEl.appendChild(solvedHint);
      }

      suggestions.slice(0, 15).forEach((item, idx) => {
        const rowEl = document.createElement('div');
        rowEl.setAttribute('role', 'button');
        rowEl.tabIndex = 0;
        rowEl.className = idx === 0 ? 'sugg-item is-top' : 'sugg-item';

        const tagText =
          remainingCount <= 2
            ? 'Jawaban'
            : item.isAnswer
              ? 'Bisa jadi jawaban'
              : 'Saring huruf';
        const tagClass = item.isAnswer ? 'badge-answer' : 'badge-elim';
        const hintText =
          remainingCount <= 2
            ? 'Klik untuk isi'
            : idx === 0
              ? 'Rekomendasi #1'
              : `Sisa ~${Math.max(1, Math.round(item.expectedRemaining))}`;

        const kbbiHtml =
          mode === 'katla'
            ? `<a class="kbbi-link" href="https://kbbi.web.id/${encodeURIComponent(item.word)}" target="_blank" rel="noopener noreferrer" title="Cek arti di KBBI">KBBI</a>`
            : '';

        rowEl.innerHTML = `
          <div class="sugg-row-top">
            <div class="sugg-left">
              <span class="sugg-rank">${idx + 1}.</span>
              <span class="sugg-word">${item.word}</span>
              <span class="badge-inline ${tagClass}">${tagText}</span>
            </div>
            <div class="sugg-right">
              ${kbbiHtml}
              <span class="sugg-stats">${hintText}</span>
            </div>
          </div>
        `;

        const kbbiAnchor = rowEl.querySelector('.kbbi-link');
        if (kbbiAnchor) {
          kbbiAnchor.addEventListener('click', (e) => e.stopPropagation());
          kbbiAnchor.addEventListener('keydown', (e) => e.stopPropagation());
        }

        rowEl.addEventListener('click', () => onPickWord(item.word));
        rowEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onPickWord(item.word);
          }
        });
        suggestionsListEl.appendChild(rowEl);
      });
    }

    // 4. Render All Remaining Candidates Grid
    candidatesGridEl.innerHTML = '';
    const filtered = candidateQuery
      ? candidates.filter((w) => matchesWildcard(w, candidateQuery))
      : candidates;

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'cand-more-note';
      empty.textContent = candidateQuery
        ? `Tidak ada kata cocok dengan "${candidateQuery}".`
        : 'Tidak ada kata tersisa.';
      candidatesGridEl.appendChild(empty);
      return;
    }

    const slice = filtered.slice(0, MAX_RENDERED_CANDIDATES);
    const frag = document.createDocumentFragment();
    for (const w of slice) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cand-btn';
      btn.textContent = w;
      btn.addEventListener('click', () => onPickWord(w));
      frag.appendChild(btn);
    }

    if (filtered.length > MAX_RENDERED_CANDIDATES) {
      const note = document.createElement('div');
      note.className = 'cand-more-note';
      note.textContent = `Menampilkan ${MAX_RENDERED_CANDIDATES} dari ${filtered.length.toLocaleString('id-ID')} kata — ketik di kolom filter untuk mencari.`;
      frag.appendChild(note);
    }

    candidatesGridEl.appendChild(frag);
  }

  return { render };
}
