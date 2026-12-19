#!/usr/bin/env python3
"""Schreibt die SideStore-Quelle für eine Veröffentlichung der iOS-App.

Aufruf: python3 scripts/sidestore_source.py <ipa> <owner/repo> <tag> > sidestore-source.json

SideStore liest die Quelle unter
https://github.com/<owner/repo>/releases/latest/download/sidestore-source.json
und lädt die .ipa aus derselben Veröffentlichung.
"""
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = json.loads((ROOT / "apps/mobile/app.json").read_text(encoding="utf-8"))["expo"]


def source(ipa: Path, repo: str, tag: str) -> dict:
    release = f"https://github.com/{repo}/releases/download/{tag}"
    return {
        "name": "Jarv-OS",
        "identifier": f"{APP['ios']['bundleIdentifier']}.source",
        "sourceURL": f"https://github.com/{repo}/releases/latest/download/sidestore-source.json",
        "apps": [
            {
                "name": APP["name"],
                "bundleIdentifier": APP["ios"]["bundleIdentifier"],
                "developerName": "Jarv-OS",
                "localizedDescription": "Dein persönlicher Agent unterwegs: Chat, Aufgaben und "
                "Benachrichtigungen von deinem Jarv-OS-Gerät.",
                "iconURL": f"https://raw.githubusercontent.com/{repo}/{tag}/apps/mobile/assets/icon.png",
                "tintColor": "f2780c",
                "versions": [
                    {
                        "version": APP["version"],
                        "date": date.today().isoformat(),
                        "downloadURL": f"{release}/{ipa.name}",
                        "size": ipa.stat().st_size,
                        "minOSVersion": "16.4",
                    }
                ],
            }
        ],
        "news": [],
    }


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    ipa, repo, tag = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    json.dump(source(ipa, repo, tag), sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")
