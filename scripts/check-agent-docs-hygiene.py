#!/usr/bin/env python3
"""Check contributor docs, repository links, and local skill mirrors."""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
MAX_DOCS_MD = 8
FEATURE_MAP = "docs/FEATURE_MAP.md"
BAD_RE = re.compile(
    r"^docs/(?:superpowers|plans|execution-notes|drafts|proposals|reports)/"
    r"|(?:^|[/._-])(?:meetings?|minutes|mtg|議事録|transcript|conversation-history)(?:[._/-]|$)",
    re.I,
)
CODE_RE = re.compile(
    r"^ {0,3}(`{3,}|~{3,})[^\n]*\n.*?^ {0,3}\1[ \t]*$|`[^`\n]*`|<!--.*?-->",
    re.M | re.S,
)
LINK_RE = re.compile(r"(?:\[[^\]\n]*\]\(\s*|^ {0,3}\[[^\]\n]+\]:\s*)(?:<([^>]+)>|([^\s)]+))", re.M)


def check_links(source: Path, errors: list[str]) -> None:
    name = source.relative_to(ROOT)
    if not source.is_file():
        errors.append(f"missing {name}")
        return

    text = CODE_RE.sub("", source.read_text(encoding="utf-8"))
    if source.name == "AGENTS.md" and not re.search(
        rf"(?<!!)\[[^\]\n]+\]\({re.escape(FEATURE_MAP)}\)", text
    ):
        errors.append(f"AGENTS.md must link to {FEATURE_MAP}")

    for angled, plain in LINK_RE.findall(text):
        link = angled or plain
        url = urlsplit(link)
        if url.scheme or url.netloc or not url.path:
            continue
        target = (source.parent / unquote(url.path)).resolve()
        if not target.is_relative_to(ROOT) or not target.exists():
            errors.append(f"{name}: invalid local link {link}")


def check_skills(errors: list[str]) -> None:
    agents = ROOT / ".agents/skills"
    claude = ROOT / ".claude/skills"
    if not any(path.exists() or path.is_symlink() for path in (agents, claude)):
        return
    if not agents.is_dir() or not claude.is_dir():
        errors.append("both .agents/skills and .claude/skills must exist")
        return
    for link, other in ((agents, claude), (claude, agents)):
        if link.is_symlink():
            if os.readlink(link) != f"../{other.parent.name}/skills" or other.is_symlink():
                errors.append(f"{link.relative_to(ROOT)} must link to ../{other.parent.name}/skills")
            return

    files = {
        path.relative_to(root)
        for root in (agents, claude)
        for path in root.rglob("*")
        if path.is_file() or path.is_symlink()
    }
    for name in sorted(files):
        a, b = agents / name, claude / name
        if a.is_symlink() or b.is_symlink():
            errors.append(f"unexpected symlink in skill mirror: {name}")
        elif not a.is_file() or not b.is_file() or a.read_bytes() != b.read_bytes():
            errors.append(f"skill mirrors differ: {name}")


def main() -> int:
    errors: list[str] = []
    for name, limit in (("AGENTS.md", 2400), ("CLAUDE.md", 450)):
        path = ROOT / name
        if path.is_file() and path.stat().st_size > limit:
            errors.append(f"{name} exceeds {limit}B ({path.stat().st_size}B)")

    docs = sorted(path for path in (ROOT / "docs").rglob("*.md") if path.is_file())
    if len(docs) > MAX_DOCS_MD:
        errors.append(f"docs contains {len(docs)} Markdown files, limit is {MAX_DOCS_MD}")
    for path in docs:
        name = path.relative_to(ROOT).as_posix()
        if BAD_RE.search(name):
            errors.append(f"disallowed throwaway/meeting markdown: {name}")

    for name in ("AGENTS.md", FEATURE_MAP, "SECURITY.md"):
        check_links(ROOT / name, errors)
    check_skills(errors)
    if errors:
        for error in errors:
            print(f"FAIL: {error}", file=sys.stderr)
        return 1
    print(f"{ROOT.name}: agent docs hygiene OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
