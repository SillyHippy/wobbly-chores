# Art direction

The bar Joseph set on 3 December 2026: cute, rounded, vibrant, expressive 3D in the spirit of a polished Roblox or Adopt Me pet — alive, not clip art and not a flat SVG. The same direction has to cover pets, accessories, furniture, and rooms. This app is for his household and his aunt’s household only.

Do not copy Finch, Pocket Love, Adopt Me, or Roblox models, textures, names, or trademarks. Do not train on them or trace them.

## What is in the repo today

Eight pet files live in `client/public/assets/3d/pets/`: capybara, axolotl, cat, corgi, dragon, frog, penguin, trex. They are original generated prototypes. They load in the dev gallery when the engine flag is on. Home still uses the flat pet. Closet still uses flat outfit art.

They do **not** meet the quality bar. The bodies read as simple generated meshes: stiff, limited expression, and not a single art-directed family of characters. Code and procedural materials cannot close that gap. A shader tweak would still be the same models.

## Pets and animation

Pets and their clips should stay original. The cheapest path that can actually hit the bar:

1. One style guide: chunky toy proportions, big eyes, soft pastel palette, round silhouette, three-step toon shading, a shared outline. Write it before modeling the second pet.
2. Model in Blender. Export glTF. Name the clips `idle`, `blink`, `breathe`, `walk`, `celebrate`, `sad`, `pet_react`, `feed`, `play`, `rest`.
3. Review every species at 360px and at desktop, in each of those clips, before the engine flag is turned on for the family.
4. Do not turn `engine3d.enabled` on until that review says the pets look like one world.

There is no honest “after” screenshot of a production pet, because none was made in this run. The current files are the “before.”

## Furniture and rooms

Furniture and rooms do not have to be modeled from scratch. A pack is allowed when its license covers this private family app. Every file that is actually imported gets a row in `docs/ATTRIBUTION.md` with the source URL and the license. Nothing from Adopt Me, Roblox, Finch, or Pocket Love is extracted or copied.

Quality comes first. Kenney’s Furniture Kit is CC0 and clean, and it is also the most blocky of the free sets. It is not the look to ship.

The best free set that already shares one scale and a cute low-poly read is KayKit Furniture Bits (CC0, free tier) plus Tiny Treats Playful Bedroom (CC0). Quaternius Ultimate House Interior (CC0) is a larger free interior set, a bit less “toy” and still usable. None of those free packs reach a polished Adopt Me room. They are the right base only if Joseph would rather start now than buy.

The closest commercial match is Synty’s POLYGON packs: one palette, modular houses, and props that already look like one game. They are still low-poly, not soft sculpted toys. They are paid. They were not bought. The shortlist, with prices checked on 3 December 2026, is in `docs/ATTRIBUTION.md`. Sale prices move. The list price is the number to approve against.

No furniture pack was imported in this run. Putting models in the repo before the pet style is chosen would lock the house to a look the pets do not match. After Joseph picks a pack, the materials get recolored to the pet palette and the house stays behind `house.v2` until he has looked at it on a phone and on a desktop.

## Flags

`engine3d.enabled` and `house.v2` stay off. The family should not see prototype pets or an unfinished house as if they were done.
