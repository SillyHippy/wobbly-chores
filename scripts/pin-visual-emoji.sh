#!/bin/bash
# Pin the color emoji font used by the visual snapshots.
# GitHub-hosted Ubuntu 26.04 ships Noto Color Emoji 2.051. These baselines were
# drawn with 2.047. The same Playwright Chromium then misses jobs-430.png by
# 0.8928%. Installing the distro package does not help, because 2.051 is already
# the newest package there. This downloads the Ubuntu 24.04 font and hides the
# system copy for the visual test process only.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/client/.tmp/visual-emoji"
ttf="$dest/NotoColorEmoji.ttf"
sum="93cdc4ee9aa40e2afceecc63da0ca05ec7aab4bec991ece51a6b52389f48a477"
mkdir -p "$dest"
if [[ ! -f "$ttf" ]] || ! echo "$sum  $ttf" | sha256sum -c --status; then
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/emoji.deb" \
    "http://archive.ubuntu.com/ubuntu/pool/main/f/fonts-noto-color-emoji/fonts-noto-color-emoji_2.047-0ubuntu0.24.04.1_all.deb"
  dpkg-deb -x "$tmp/emoji.deb" "$tmp/extracted"
  cp "$tmp/extracted/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf" "$ttf"
  rm -rf "$tmp"
  echo "$sum  $ttf" | sha256sum -c --status
fi
cat > "$dest/fonts.conf" <<EOF
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
  <selectfont>
    <rejectfont>
      <glob>/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf</glob>
      <glob>/usr/share/fonts/*/NotoColorEmoji.ttf</glob>
      <glob>/usr/share/fonts/*/*/NotoColorEmoji.ttf</glob>
    </rejectfont>
  </selectfont>
  <dir>$dest</dir>
</fontconfig>
EOF
fc-cache -f "$dest" >/dev/null
printf '%s\n' "$dest/fonts.conf"
