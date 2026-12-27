#!/usr/bin/env python3
"""Check contributor docs, repository links, and local skill mirrors."""
from __future__ import annotations

import argparse
import os
import re
import sys
import tempfile
from collections.abc import Callable
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
MAX_DOCS_MD = 8
FEATURE_MAP = "docs/FEATURE_MAP.md"
CHECKED_DOCS = ("AGENTS.md", FEATURE_MAP, "SECURITY.md", "README.md")
MIN_SECURITY_SECTIONS = 3
# Split so that searching the repository for the prefix finds only real leaks.
HOST_PATH = "/" + "Users/"
BAD_RE = re.compile(
    r"^docs/(?:superpowers|plans|execution-notes|drafts|proposals|reports)/"
    r"|(?:^|[/._-])(?:meetings?|minutes|mtg|\u8b70\u4e8b\u9332|transcript|conversation-history)(?:[._/-]|$)",
    re.I,
)
FENCE_MARKER_RE = re.compile(r"^ {0,3}(`{3,}|~{3,})")
CODE_RE = re.compile(r"`[^`\n]*`|<!--.*?-->", re.S)
LINK_RE = re.compile(r"(?:\]\(\s*|^ {0,3}\[[^\]\n]+\]:\s*)(?:<([^>]+)>|([^\s)]+))", re.M)


def strip_fenced_code(text: str) -> str:
    """Skip fenced blocks through a matching or longer closing fence, or EOF."""
    outside = []
    opening = None
    for line in text.splitlines(keepends=True):
        match = FENCE_MARKER_RE.match(line)
        if match:
            marker = match.group(1)
            rest = line[match.end():]
            if opening is not None:
                if marker.startswith(opening) and not rest.strip(" \t\r\n"):
                    opening = None
                continue
            if marker[0] == "~" or "`" not in rest:
                opening = marker
        if opening is None:
            outside.append(line)
    return "".join(outside)


def check_doc(root: Path, name: str, errors: list[str]) -> None:
    source = root / name
    if not source.is_file():
        errors.append(f"missing {name}")
        return

    raw = source.read_text(encoding="utf-8")
    if HOST_PATH in raw:
        errors.append(f"{name} contains a host-local {HOST_PATH} path")
    prose = strip_fenced_code(raw)
    if name == "SECURITY.md":
        sections = len(re.findall(r"^## \S", prose, re.M))
        if sections < MIN_SECURITY_SECTIONS:
            errors.append(
                f"{name} has {sections} level-2 headings, needs at least {MIN_SECURITY_SECTIONS}"
            )

    text = CODE_RE.sub("", prose)
    if name == "AGENTS.md" and not re.search(
        rf"(?<!!)\[[^\]\n]+\]\({re.escape(FEATURE_MAP)}\)", text
    ):
        errors.append(f"AGENTS.md must link to {FEATURE_MAP}")

    for angled, plain in LINK_RE.findall(text):
        link = angled or plain
        url = urlsplit(link)
        if url.scheme or url.netloc or not url.path:
            continue
        target = (source.parent / unquote(url.path)).resolve()
        if not target.is_relative_to(root) or not target.exists():
            errors.append(f"{name}: invalid local link {link}")


def check_skills(root: Path, errors: list[str]) -> None:
    agents = root / ".agents/skills"
    claude = root / ".claude/skills"
    if not any(path.exists() or path.is_symlink() for path in (agents, claude)):
        return
    if not agents.is_dir() or not claude.is_dir():
        errors.append("both .agents/skills and .claude/skills must exist")
        return
    for link, other in ((agents, claude), (claude, agents)):
        if link.is_symlink():
            if os.readlink(link) != f"../{other.parent.name}/skills" or other.is_symlink():
                errors.append(f"{link.relative_to(root)} must link to ../{other.parent.name}/skills")
            return

    files = {
        path.relative_to(mirror)
        for mirror in (agents, claude)
        for path in mirror.rglob("*")
        if path.is_file() or path.is_symlink()
    }
    for name in sorted(files):
        a, b = agents / name, claude / name
        if a.is_symlink() or b.is_symlink():
            errors.append(f"unexpected symlink in skill mirror: {name}")
        elif not a.is_file() or not b.is_file() or a.read_bytes() != b.read_bytes():
            errors.append(f"skill mirrors differ: {name}")


def collect_errors(root: Path) -> list[str]:
    errors: list[str] = []
    for name, limit in (("AGENTS.md", 2400), ("CLAUDE.md", 450)):
        path = root / name
        if path.is_file() and path.stat().st_size > limit:
            errors.append(f"{name} exceeds {limit}B ({path.stat().st_size}B)")

    docs = sorted(path for path in (root / "docs").rglob("*.md") if path.is_file())
    if len(docs) > MAX_DOCS_MD:
        errors.append(f"docs contains {len(docs)} Markdown files, limit is {MAX_DOCS_MD}")
    for path in docs:
        name = path.relative_to(root).as_posix()
        if BAD_RE.search(name):
            errors.append(f"disallowed throwaway/meeting markdown: {name}")

    for name in CHECKED_DOCS:
        check_doc(root, name, errors)
    check_skills(root, errors)
    return errors


def self_check() -> list[str]:
    """Break a valid sample tree one way at a time and compare the reported errors."""
    sample = {
        "AGENTS.md": f"[Feature map]({FEATURE_MAP})\n",
        FEATURE_MAP: "[Security](../SECURITY.md)\n",
        "SECURITY.md": "## Access\n\n## Storage\n\n## Deployment\n",
        "README.md": "[Security](SECURITY.md#access)\n",
    }

    def append(name: str, text: str) -> Callable[[Path], None]:
        def mutate(root: Path) -> None:
            with (root / name).open("a", encoding="utf-8") as file:
                file.write(text)

        return mutate

    def two_sections_with_example(fenced: str) -> Callable[[Path], None]:
        def mutate(root: Path) -> None:
            text = f"## Access\n\n## Storage\n\n{fenced}"
            (root / "SECURITY.md").write_text(text, encoding="utf-8")

        return mutate

    def fill_docs(root: Path) -> None:
        for index in range(MAX_DOCS_MD):
            (root / f"docs/extra-{index}.md").touch()

    fenced_path = f"\n```sh\ncd {HOST_PATH}someone/x\n```\n"
    cases: list[tuple[str, Callable[[Path], None], list[str]]] = [
        ("valid docs", lambda root: None, []),
        (
            "ignore fenced links and resume after a longer closing fence",
            append("README.md", "```\n[example](example.md)\n````\n[missing](missing.md)\n"),
            ["README.md: invalid local link missing.md"],
        ),
        (
            "too many docs",
            fill_docs,
            [f"docs contains {MAX_DOCS_MD + 1} Markdown files, limit is {MAX_DOCS_MD}"],
        ),
    ]
    for label, fenced in (
        ("matching backticks", "```markdown\n## Example\n```\n"),
        ("longer closing backticks", "```markdown\n## Example\n````\n"),
        ("unclosed backticks", "```markdown\n## Example\n"),
        ("longer closing tildes", "~~~markdown\n## Example\n~~~~\n"),
    ):
        cases.append(
            (
                f"too few security sections with {label}",
                two_sections_with_example(fenced),
                [f"SECURITY.md has 2 level-2 headings, needs at least {MIN_SECURITY_SECTIONS}"],
            )
        )

    for name in sample:
        cases += [
            (
                f"host path in {name}",
                append(name, fenced_path),
                [f"{name} contains a host-local {HOST_PATH} path"],
            ),
            (
                f"broken link in {name}",
                append(name, "\n[missing](missing.md)\n"),
                [f"{name}: invalid local link missing.md"],
            ),
            (
                f"broken badge link in {name}",
                append(name, "\n[![badge](https://example.com/badge.svg)](missing.md)\n"),
                [f"{name}: invalid local link missing.md"],
            ),
        ]

    failures: list[str] = []
    for label, mutate, expected in cases:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / "docs").mkdir()
            for name, text in sample.items():
                (root / name).write_text(text, encoding="utf-8")
            mutate(root)
            actual = collect_errors(root)
        if actual != expected:
            failures.append(f"self-check {label}: expected {expected}, got {actual}")
    return failures


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--self-check", action="store_true", help="test the checks against invalid sample docs"
    )
    args = parser.parse_args()
    errors = self_check() if args.self_check else collect_errors(ROOT)
    if errors:
        for error in errors:
            print(f"FAIL: {error}", file=sys.stderr)
        return 1
    label = "agent docs hygiene self-check" if args.self_check else "agent docs hygiene"
    print(f"{ROOT.name}: {label} OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
