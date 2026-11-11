# Design Annex — Pet Abilities, Outfits, Visual Target
**Date:** 2026-11-11 · Companion to SPEC.md v1 · These are PROPOSALS — Joseph approves/edits.

## A. Per-creature powers (each creature = one gameplay flavor)

Powers are small, tied to chore behavior — never required, always nice. Each pet keeps its power through evolution; power gets stronger at Elite/Mega stage.

### Starters (pick 1 at onboarding — white/common draw pool also yields these)
| Creature | Power name | Effect |
|---|---|---|
| Capybara | **Chill Boss** | +5% Store Coins on room-bundle chores (everyone's friend, calm under pressure) |
| Axolotl | **Regenerate** | Once a month: restores points lost to a recheck penalty (or free streak repair) |
| T-Rex | **Stomp** | +10% Evolution Points on deep-clean chores (the big stuff is its thing) |
| Dragon | **Hoard Fire** | +bonus coins on the single highest-point chore of the day (it collects treasure) |
| Wolf | **Pack Leader** | Household bonus: +10% when EVERY user completes their daily chores the same day |
| Fox | **Sly Saver** | Shop items cost 10% less on Sundays (rotating discount day) |
| Shark | **Feeding Frenzy** | Complete 3+ chores in one day → frenzy bonus chest (random small SC/EP) |
| Frog | **Lucky Leap** | One card draw per week gets boosted rarity odds |

### Card-draw pool (blue/rare)
| Creature | Power |
|---|---|
| Triceratops | **Shield** — absorbs ONE recheck penalty (claim protected once) |
| Stegosaurus | **Thorns** — deep-clean bonus applies to normal chores once a week |
| Sloth | **Slow & Steady** — freezes the streak for 2 days/month (like Finch's pause) |
| Penguin | **Slippery** — one missed check-in per week doesn't count |
| Cat | **Nine Lives** — one free streak repair per week |
| Hamster | **Hoarder** — weekly SC interest (+2% of balance) |
| Corgi | **Herder** — room-bundle bonus +5% |
| Blobfish | **Deep Sea** — chores claimed on the LAST day of the month earn +15% |

### Mythics (gold/purple draws — the hype pulls)
| Creature | Power |
|---|---|
| Phoenix | **Rebirth** — instantly revives a skeleton pet, full streak intact |
| Dire Wolf | **Pack of Two** — Pack Leader effect doubled (works even if you're solo that day) |
| Kraken | **Eight Arms** — hold up to 2 extra claims in review at once (queue two rooms in a day) |
| Void Axolotl | **Between Worlds** — random surprise events (mystery chests appear on check-in) |
| Golden Capybara | **Pure Aura** — +5% on ALL Store Coins earned, always |

**Avatar (Wobbly character)** is not a creature — no power, but it's the dress-up doll: wears any outfit, does a happy dance on level-up, holds the loot chest open animation, stands next to the pet on home screen.

## B. Outfit / cosmetic catalog (one layer system fits pets AND avatar)

| Category | Examples | Source |
|---|---|---|
| **Hats** | cowboy hat, propeller cap, crown, halo, wizard hat, headphones, backwards cap | Store (SC), card-draw exclusives |
| **Face** | sunglasses, nerd glasses, eye patch, mustache, blush, face paint | Store |
| **Outfits** | hoodie, superhero cape, ninja suit, pajamas, karate gi, lab coat, jersey (customize number) | Store |
| **Back/held** | backpack, wings, jetpack, sword, balloon, skateboard | Store / tier rewards |
| **Color skins** | neon, galaxy, rainbow, gold, glitch | Higher tiers / mythic draws |
| **Auras & effects** | fire trail, sparkles, lightning, snow, void particles | Gold/Purple only |
| **Stickers** | earned achievements → sticker book (collect page) | Room bundles, streak milestones |
| **Room/home decor** | pet house themes: castle, spaceship, treehouse, gamer setup | Store |
| **Powers (consumable/equippable)** | double-XP hour, coin magnet day, free recheck shield | Bundle rewards |

Economy: every outfit = one SVG accessory layer → a new outfit is one drawing session that fits ALL 20+ creatures. This is why the catalog can be big without exploding art cost.

## C. Visual target — "how modern will it look"

**Honest positioning:** polished modern indie-kid-app (Finch / Wobbly Life level), NOT AAA 3D.
- Rounded 24px+ cards, soft shadows, gradient tier badges (bronze→diamond metallic gradients)
- Springy tap physics (squash & stretch on every button), confetti burst on approval, loot-chest open animation on rewards, spin-wheel card draw
- Sound bites on level-up/draw/skeleton (mutable)
- Dark mode day one; pets glow slightly in dark mode
- Wobbly idle animation (CSS transform wobble) on avatar + pets; skeleton pets sway
- Large tap targets (kid-safe 44pt+), icon-first UI for the 10-year-old, bold rounded font (e.g. Baloo 2 / Fredoka class)
- Skeleton mode styled FUN not scary — cartoon bones, X eyes, wobble; comeback = lightning revive + confetti

**What makes it feel modern to a 10-16yo in 2026:** gacha card pulls with rarity colors, collection book with completion %, daily streak flames, seasonal event slot (monthly theme), and the pet TALKING back via AI chat. Those four are the retention hooks kids recognize from the apps they already use.
