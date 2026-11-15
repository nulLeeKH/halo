#!/bin/bash
set -u
export XDG_CACHE_HOME=/run/halo-browser
mkdir -p "$XDG_CACHE_HOME/profile"
while true; do
  until curl --silent --fail --max-time 3 http://127.0.0.1:8787/api/health >/dev/null; do sleep 1; done
  chromium --kiosk --no-first-run --no-default-browser-check --noerrdialogs \
    --disable-session-crashed-bubble --disable-translate --disable-features=Translate,TranslateUI --disable-pinch \
    --overscroll-history-navigation=0 --autoplay-policy=no-user-gesture-required \
    --ozone-platform=wayland --user-data-dir="$XDG_CACHE_HOME/profile" \
    --disk-cache-dir="$XDG_CACHE_HOME/cache" http://127.0.0.1:8787
  sleep 2
done
