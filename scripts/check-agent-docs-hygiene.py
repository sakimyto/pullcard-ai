#!/usr/bin/env python3
"""Recurrence prevention guard: blocks throwaway plans, raw meetings, and duplicated CLAUDE.md."""
from __future__ import annotations
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ALLOWED = set([])
BAD_RE = re.compile(r"^docs/(?:superpowers|plans|execution-notes|drafts|proposals|reports)/|(?:^|[/._-])(?:meetings?|minutes|mtg|議事録|transcript|conversation-history)(?:[._/-]|$)", re.I)

def main() -> int:
    errs: list[str] = []
    agents, claude = ROOT / "AGENTS.md", ROOT / "CLAUDE.md"
    if agents.is_file() and claude.is_file() and claude.stat().st_size > 450:
        errs.append(f"CLAUDE.md exceeds 450B pointer budget ({claude.stat().st_size}B)")
    docs = ROOT / "docs"
    if docs.is_dir():
        for md in sorted(docs.rglob("*.md")):
            rel = md.relative_to(ROOT).as_posix()
            if rel in ALLOWED:
                continue
            if BAD_RE.search(rel):
                errs.append(f"disallowed throwaway/meeting markdown: {rel}")
    if agents.exists() and agents.stat().st_size > 2400:
        errs.append(f"AGENTS.md exceeds 2400B ({agents.stat().st_size}B)")
    if errs:
        for e in errs:
            print(f"FAIL: {e}", file=sys.stderr)
        return 1
    print(f"{ROOT.name}: agent docs hygiene OK")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
