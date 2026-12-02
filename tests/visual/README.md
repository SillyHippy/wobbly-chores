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
or real-phone acceptance checks. It is renderer-dependent: update and compare
using the same Chromium build. Initial baselines used Chromium 157.0.8103.38 on
this Linux environment. Hosted CI's functional browser checks are separate; a
passing local visual comparison does not claim a hosted pixel comparison.

Review changed images before accepting an update. Never regenerate baselines
just to hide a regression. The original 0.5% limit has not been increased.
