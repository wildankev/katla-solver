#!/usr/bin/env python3
"""
Syncs full official open-source Wordle (EN) and Katla (ID) dictionaries from GitHub
and regenerates data/wordle.json & data/katla.json with precomputed openers.

Usage:
  python scripts/sync_wordlists.py
"""

from __future__ import annotations

import json
import re
import urllib.request
from pathlib import Path

from build_offline_dicts import DATA_DIR, WORD_RE, precompute_openers

WORDLE_ANSWERS_URL = (
    "https://gist.githubusercontent.com/cfreshman/a03ef2cba789d8cf00c08f767e0fad7b/raw/"
    "wordle-answers-alphabetical.txt"
)
WORDLE_ALLOWED_URL = (
    "https://gist.githubusercontent.com/cfreshman/cdcdf777450c5b5301e439061d29694c/raw/"
    "wordle-allowed-guesses.txt"
)
KATLA_WORDS_URLS = [
    "https://raw.githubusercontent.com/pveyes/katla/main/public/words.json",
    "https://raw.githubusercontent.com/pveyes/katla/master/public/words.json",
    "https://raw.githubusercontent.com/pveyes/katla/main/assets/words.json",
    "https://raw.githubusercontent.com/pveyes/katla/main/words.json",
]


def fetch_text(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "WordleKatlaSolver/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read().decode("utf-8")


def clean_words(items: list[str]) -> list[str]:
    return sorted({w.strip().lower() for w in items if WORD_RE.match(w.strip().lower())})


def sync_wordle() -> dict:
    print("Fetching official Wordle (EN) lists...")
    answers = clean_words(fetch_text(WORDLE_ANSWERS_URL).splitlines())
    extra_allowed = clean_words(fetch_text(WORDLE_ALLOWED_URL).splitlines())
    allowed = sorted(set(answers) | set(extra_allowed))
    print(f"  Wordle EN synced: answers={len(answers)}, allowed={len(allowed)}")
    openers = precompute_openers(answers, allowed)
    return {
        "id": "wordle",
        "name": "Wordle (EN)",
        "language": "en",
        "source": "Official Wordle wordlists (cfreshman gist)",
        "answers": answers,
        "allowed": allowed,
        "openers": openers,
    }


def sync_katla() -> dict:
    print("Fetching official Katla (ID) KBBI list from pveyes/katla...")
    raw_words = None
    last_err = None
    for url in KATLA_WORDS_URLS:
        try:
            text = fetch_text(url)
            parsed = json.loads(text)
            if isinstance(parsed, list):
                raw_words = parsed
                break
        except Exception as err:
            last_err = err
            continue

    if not raw_words:
        raise RuntimeError(f"Could not fetch Katla words.json from GitHub: {last_err}")

    words = clean_words([str(x) for x in raw_words])
    print(f"  Katla ID synced: words={len(words)}")
    openers = precompute_openers(words, words)
    return {
        "id": "katla",
        "name": "Katla (ID)",
        "language": "id",
        "source": "Official Katla KBBI 5-letter list (github.com/pveyes/katla)",
        "answers": words,
        "allowed": words,
        "openers": openers,
    }


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    wordle_data = sync_wordle()
    (DATA_DIR / "wordle.json").write_text(
        json.dumps(wordle_data, separators=(",", ":")),
        encoding="utf-8",
    )

    katla_data = sync_katla()
    (DATA_DIR / "katla.json").write_text(
        json.dumps(katla_data, separators=(",", ":")),
        encoding="utf-8",
    )

    print("Sync complete!")


if __name__ == "__main__":
    main()
