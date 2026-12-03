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

`jobs-430.png` was 0.8928% on the GitHub runner and 0.0000% here, with the same
Playwright Chromium. Replacing the runner's Noto Color Emoji 2.051 with the
2.047 file these baselines used (sha256
`93cdc4ee9aa40e2afceecc63da0ca05ec7aab4bec991ece51a6b52389f48a477`) did not move
that number. The changed pixels are only the two visible bounty pills. U+26A1
is a text glyph, and Ubuntu 26.04 gives it a different width than 24.04, so
"Bounty" shifts. The snapshot draw replaces that one character with a fixed
bolt before the screenshot. The three jobs baselines were refreshed after that
substitution; the cards, titles, and points are the same. The 0.5% limit was
not raised. `scripts/pin-visual-emoji.sh` still installs emoji font 2.047 so the
color emoji that remain are the same file on both sides.

Review changed images before accepting an update. Never regenerate baselines
just to hide a regression. The original 0.5% limit has not been increased.
