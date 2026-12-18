#!/usr/bin/env bash
# Liest den Text eines Bildes mit Tesseract.
set -euo pipefail
cd "$HOME"
if [[ ! -f "$JARVOS_INPUT_PATH" ]]; then
  echo "No file at $JARVOS_INPUT_PATH" >&2
  exit 1
fi
tesseract "$JARVOS_INPUT_PATH" - -l "${JARVOS_INPUT_LANGUAGES:-deu+eng}" 2>/dev/null
