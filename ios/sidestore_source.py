#!/usr/bin/env python3
"""Schreibt die SideStore-Quelle der App.

Aufruf: python3 ios/sidestore_source.py <ipa> <owner/repo> > sidestore-source.json

SideStore liest sie unter https://github.com/<owner/repo>/releases/download/ios/sidestore-source.json
und lädt die .ipa und die Bilder (ios/start.sh) aus derselben Veröffentlichung.
"""

import json
import sys
from datetime import date
from pathlib import Path

VERSION = json.loads((Path(__file__).parent / "version.json").read_text(encoding="utf-8"))["version"]


def source(ipa: Path, repo: str) -> dict:
    release = f"https://github.com/{repo}/releases/download/ios"
    icon = f"https://raw.githubusercontent.com/{repo}/main/web/public/icon-512.png"
    return {
        "name": "Jarv-OS",
        "identifier": "org.jarvos.source",
        "sourceURL": f"{release}/sidestore-source.json",
        "iconURL": icon,
        "apps": [
            {
                "name": "Jarv-OS",
                "bundleIdentifier": "org.jarvos.app",
                "developerName": "Jarv-OS",
                "localizedDescription": "Dein persönlicher Agent auf dem iPhone, zuhause und unterwegs.",
                "iconURL": icon,
                "tintColor": "e4540b",
                "screenshots": [f"{release}/start-{mode}.png" for mode in ("light", "dark")],
                "versions": [
                    {
                        "version": VERSION,
                        "date": date.today().isoformat(),
                        "downloadURL": f"{release}/{ipa.name}",
                        "size": ipa.stat().st_size,
                        "minOSVersion": "17.0",
                    }
                ],
            }
        ],
        "news": [],
    }


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    json.dump(source(Path(sys.argv[1]), sys.argv[2]), sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")
