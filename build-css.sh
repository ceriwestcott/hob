#!/bin/sh
# Rebuild static/app.css from src/app.css (Tailwind v4 standalone CLI, no Node needed).
# Run after changing classes in static/; add --watch while working on the frontend.
cd "$(dirname "$0")" || exit 1
TW=./tools/tailwindcss
if [ ! -x "$TW" ]; then
  mkdir -p tools
  case "$(uname -m)" in aarch64|arm64) arch=arm64 ;; *) arch=x64 ;; esac
  echo "Downloading Tailwind CLI v4.3.5 ($arch)…"
  curl -fsSL -o "$TW" "https://github.com/tailwindlabs/tailwindcss/releases/download/v4.3.5/tailwindcss-linux-$arch" && chmod +x "$TW" || exit 1
fi
exec "$TW" -i src/app.css -o static/app.css --minify "$@"
