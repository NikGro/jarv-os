#!/usr/bin/env bash
# Liest Text aus einem Bild oder einer PDF-Seite mit Tesseract.
set -euo pipefail
cd "$HOME"
if [[ ! -f "$JARVOS_INPUT_PATH" ]]; then
  echo "No file at $JARVOS_INPUT_PATH" >&2
  exit 1
fi
path="$JARVOS_INPUT_PATH"
[[ "$path" = /* ]] || path="$PWD/$path"
if [[ "${path,,}" == *.pdf ]]; then
  page="${JARVOS_INPUT_PAGE:-1}"
  if [[ ! "$page" =~ ^[1-9][0-9]{0,4}$ ]]; then
    echo "PDF page must be a positive whole number up to 99999." >&2
    exit 1
  fi
  raster=$(mktemp -d)
  trap 'rm -rf -- "$raster"' EXIT
  pdftoppm -f "$page" -l "$page" -r 200 -png -singlefile "$path" "$raster/page"
  path="$raster/page.png"
fi
tesseract "$path" - -l "${JARVOS_INPUT_LANGUAGES:-deu+eng}" 2>/dev/null
