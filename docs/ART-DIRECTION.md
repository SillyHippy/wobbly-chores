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

These do not have to be modeled from scratch. A coherent CC0 or CC-BY set is allowed if every file is listed in `docs/ATTRIBUTION.md` with the source URL and license. No paid pack without Joseph’s yes.

None were added in this run. The house families use today is still the flat room. Dropping a furniture kit into the repo without fitting its materials, scale, and colors to the pets would look like two games. The next art step, after the pet style guide exists, is to pick one CC0 kit (Kenney’s Furniture Kit is CC0 and is the obvious candidate), recolor it to the pet palette, and only then show it in a flagged 3D house.

## Flags

`engine3d.enabled` and `house.v2` stay off. The family should not see prototype pets or an unfinished house as if they were done.
