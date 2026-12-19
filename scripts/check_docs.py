#!/usr/bin/env python3
"""Prüft alle Markdown-Dateien des Repos auf kaputte Links und Anker.

Aufruf: python3 scripts/check_docs.py   (Exit-Code 1 bei Fehlern)
"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LINK = re.compile(r"\[[^\]]*\]\(([^)\s]+)\)")
HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*$")
FENCE = re.compile(r"^(```|~~~)")


def slug(text: str) -> str:
    """Anker wie GitHub: klein, Satzzeichen weg, Leerzeichen zu Bindestrichen."""
    text = re.sub(r"[`*_]", "", text).strip().lower()
    text = re.sub(r"[^\w\- ]", "", text)
    return text.replace(" ", "-")


def anchors(path: Path) -> set[str]:
    seen: dict[str, int] = {}
    result = set()
    in_fence = False
    for line in path.read_text(encoding="utf-8").splitlines():
        if FENCE.match(line):
            in_fence = not in_fence
            continue
        m = None if in_fence else HEADING.match(line)
        if m:
            base = slug(m.group(2))
            n = seen.get(base, 0)
            seen[base] = n + 1
            result.add(base if n == 0 else f"{base}-{n}")
    return result


def markdown_files() -> list[Path]:
    """Alle Markdown-Dateien des Repos, die Git kennt oder kennen würde (ohne Ignoriertes).

    `parked/` bleibt außen vor: Dort liegt Code auf Halde, dessen Doku den Stand von damals zeigt.
    """
    output = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "*.md", ":!parked/"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    return [ROOT / line for line in output.splitlines() if (ROOT / line).exists()]


def main() -> int:
    errors = []
    files = markdown_files()
    for md in files:
        for target in LINK.findall(md.read_text(encoding="utf-8")):
            if re.match(r"^[a-z]+:", target):
                continue  # externe Links (http:, mailto:) werden nicht geprüft
            file_part, _, anchor = target.partition("#")
            dest = (md.parent / file_part).resolve() if file_part else md
            rel = md.relative_to(ROOT)
            if not dest.exists():
                errors.append(f"{rel}: Datei fehlt: {target}")
            elif anchor and dest.suffix == ".md" and anchor not in anchors(dest):
                errors.append(f"{rel}: Anker fehlt: {target}")
    for e in errors:
        print(e)
    print(f"{len(files)} Dateien geprüft, {len(errors)} Fehler.")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
