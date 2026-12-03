# UI v2 visual baselines

These images use a disposable synthetic household, a fixed clock, a stable pet
ID, self-hosted fonts, reduced motion, and 360 / 390 / 430 × 844 viewports.
No family data or production service is used.

After building the client:

```sh
node scripts/screens.mjs --update
node scripts/screens.mjs
```

The second command renders the screens again. It does not compare a screenshot
to itself. A pixel counts as changed when any RGBA channel differs by more than
20; more than **0.5% changed pixels fails**. Dimension changes also fail. Current
images and JSON results go to the ignored `client/.tmp/visual-actual/` directory.

Coverage: Home, Jobs, House, Shop, Closet, Reminders, Collection, Settings, Town,
the More sheet, and the admin-only component gallery. Closet captures additionally
check that names and prices stay inside their cards.

The visual test does not replace the unit, functional browser, contrast, security,
or real-phone acceptance checks. It is renderer-dependent. The comparison always
launches Playwright's pinned Chromium from this repo (`playwright` 1.65.2,
Chrome for Testing 159.0.8154.6) and ignores `CHROME`. Launch args include
`--font-render-hinting=none`. A system Chrome build is not a valid baseline
browser for these images.

Emoji still come from the operating system. The jobs screens differ by emoji
pixels only. GitHub's Ubuntu 26.04 image has Noto Color Emoji 2.051. These
baselines were drawn with 2.047, which is what this machine has. The same
Playwright Chromium then reports `jobs-430.png` at 0.8928%, `jobs-390.png` at
0.4508%, and `jobs-360.png` at 0.4884%. Installing the runner's own
`fonts-noto-color-emoji` package does not change that, because 2.051 is already
installed. `scripts/pin-visual-emoji.sh` downloads the Ubuntu 24.04 package
`fonts-noto-color-emoji_2.047-0ubuntu0.24.04.1` (sha256
`93cdc4ee9aa40e2afceecc63da0ca05ec7aab4bec991ece51a6b52389f48a477`). Pointing
fontconfig at that file did not change the hosted pixels, so CI also copies
those bytes over the system Noto Color Emoji files before the comparison. That
is a font mismatch, not a layout change, and the 0.5% limit was not raised.

Review changed images before accepting an update. Never regenerate baselines
just to hide a regression. The original 0.5% limit has not been increased.
