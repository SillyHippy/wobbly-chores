import { describe, expect, test } from 'bun:test';
import { composePet } from './pet/compose';
import { getSpecies, AVATAR_SLUG } from './pet/creatures';
import { rigForStage } from './pet/rig';
import { WOBBLY_RIG, WOBBLY_PALETTE } from './pet/wobbly';

/**
 * The brief was "a soft Wobbly Life toy, not a generic avatar and not a flat
 * sticker". Proportions and light are what decide that, so both are asserted
 * instead of eyeballed.
 */
describe('wobbly character: toy proportions', () => {
  const species = getSpecies(AVATAR_SLUG);
  const rig = species.base;

  test('the avatar is the character, and it can turn around', () => {
    expect(species.slug).toBe('wobbly-avatar');
    expect(species.family).toBe('avatar');
    expect(species.hasBackView).toBe(true);
    expect(rig).toBe(WOBBLY_RIG);
  });

  test('big head, short legs: ~2.3 heads tall, head wider than the shoulders', () => {
    const headW = rig.head.r * 2;
    expect(headW / rig.h).toBeGreaterThan(0.42); // a toy, not a person
    expect(headW / rig.h).toBeLessThan(0.55);
    expect(headW).toBeGreaterThan(rig.torso.topW); // shoulders narrower than head
    expect(rig.torso.bottomW).toBeGreaterThan(rig.torso.topW); // hips wider (pear)
    expect(rig.h - rig.torso.bottom[1]).toBeLessThan(rig.head.r); // legs are stubs
  });

  test('the head sits ON the body — no neck, they overlap', () => {
    const headBottom = rig.head.cy + rig.head.r;
    expect(headBottom).toBeGreaterThan(rig.torso.top[1]);
    expect(headBottom - rig.torso.top[1]).toBeGreaterThan(6);
  });

  test('the feet stay on the ground line at every stage', () => {
    for (const stage of ['baby', 'teen', 'adult', 'elite'] as const) {
      const r = rigForStage(rig, stage);
      expect(r.footL?.[1]).toBe(178);
      expect(r.footR?.[1]).toBe(178);
    }
  });

  test('a tall hat still fits inside the 200x200 canvas', () => {
    // the cheese wedge is the tallest Starter Pack hat; if the head sits too
    // high the brim-relative art clips at the top of the viewBox
    const k = ((2 * rig.head.r) / 100) * 1.02;
    const brim = rig.head.cy - 0.8 * rig.head.r;
    const hatTop = brim - (70 - 8) * k; // cheese art spans slot y 8..70
    expect(hatTop).toBeGreaterThan(-2);
  });
});

describe('wobbly character: the shared material.ts light model', () => {
  const svg = composePet({ speciesSlug: AVATAR_SLUG, stage: 'adult', uid: 'kid', showHouse: false }).svg;

  test('four-stop ramps for fur, head, belly and accent — the same kit as the roster', () => {
    for (const part of ['fur', 'head', 'belly', 'accent']) {
      const g = svg.match(new RegExp(`<radialGradient id="kid-${part}"[\\s\\S]*?</radialGradient>`));
      expect(g).toBeTruthy();
      expect((g![0].match(/<stop /g) ?? []).length).toBe(4);
    }
    expect(svg).toContain(WOBBLY_PALETTE.base);
  });

  test('occlusion, rim, specular and the plush weave all fire', () => {
    expect(svg).toContain('id="kid-clip-head"');
    expect(svg).toContain('id="kid-clip-body"');
    expect(svg).toContain('id="kid-b8"'); // soft occlusion / contact blur
    expect(svg).toContain('filter="url(#kid-b2)"'); // the rim light rides a blur
    expect(svg).toContain('kc-wob-head');
  });

  test('soft face: bead eyes with catchlights, one smile, blush — no realistic features', () => {
    expect(svg).toContain('class="kc-eyes"');
    // material.eyes() = shadowed socket + bead + 3 ranked catchlights per eye
    expect((svg.match(/opacity="\.16"/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect((svg.match(/fill="#FFFFFF"/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(svg).toContain('q7 8 14 0'); // the smile arc
    expect(svg).toContain(WOBBLY_PALETTE.cheek); // blush
    expect(svg).not.toContain('toothyGrin');
    expect(svg).not.toContain('cuteEyes'); // the old generic avatar face is gone
  });

  test('chunky limbs: sausage arms with mitten hands, stubby legs with round feet', () => {
    const armW = Number((svg.match(/kc-wob-arm[^"]*">[\s\S]*?<path[^>]*stroke-width="([\d.]+)"/) ?? [])[1]);
    const legW = Number((svg.match(/kc-wob-leg-l"><path[^>]*stroke-width="([\d.]+)"/) ?? [])[1]);
    expect(armW).toBeGreaterThan(15); // an 18pt sausage at adult scale
    expect(legW).toBeGreaterThan(armW); // legs are chunkier than arms
    expect(legW).toBeLessThan(24);
    expect(svg.match(/class="kc-wob-arm kc-wob-arm-r is-front"/)).toBeTruthy();
    expect(svg.match(/class="kc-wob-arm kc-wob-arm-l is-far"/)).toBeTruthy();
    expect(svg).toContain('kc-wob-leg-l');
    expect(svg).toContain('kc-wob-leg-r');
  });

  test('hair is a cap with a fringe, not a tuft on top', () => {
    expect(svg).toContain('M67 61C67 40 80 36 100 36');
    expect(svg).not.toContain('M86 27q-1 -14');
  });
});

describe('wobbly character: the real 180', () => {
  const front = composePet({ speciesSlug: AVATAR_SLUG, uid: 'kid', showHouse: false }).svg;
  const back = composePet({ speciesSlug: AVATAR_SLUG, uid: 'kid-b', showHouse: false, view: 'back' }).svg;

  test('the back is a different painting, not the front mirrored', () => {
    expect(back).toContain('data-view="back"');
    expect(front).toContain('data-view="front"');
    expect(back).not.toContain('class="kc-eyes"'); // no face on the back of the head
    expect(back).not.toContain('q7 8 14 0'); // no smile
    expect(front).toContain('class="kc-eyes"');
  });

  test('hair wraps the crown, near/far arm swap', () => {
    expect(back).toContain('kc-wob-arm-l is-front');
    expect(back).toContain('kc-wob-arm-r is-far');
    expect(front).toContain('kc-wob-arm-r is-front');
    // same silhouette from behind: same head + body outline
    expect(back).toContain('M61 56C61 28 76 18 100 18');
    expect(back).toContain('M100 84C116 84 126 95 128 111');
  });

  test('ids are namespaced per view so both can live in the DOM at once', () => {
    expect(front).toContain('id="kid-clip-head"');
    expect(back).toContain('id="kid-b-clip-head"');
    const ids = [...front.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    const backIds = [...back.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.some((i) => backIds.includes(i))).toBe(false);
  });
});

describe('wobbly character: every layer carries a fake Z for the spin', () => {
  const svg = composePet({ speciesSlug: AVATAR_SLUG, uid: 'kid', showHouse: false }).svg;

  test('depths exist and are ordered face > head > body > far arm', () => {
    const depths = [...svg.matchAll(/--kc-depth:([\d.]+)/g)].map((m) => Number(m[1]));
    expect(depths.length).toBeGreaterThan(8);
    expect(svg).toMatch(/--kc-depth:1\.2"[^>]*data-z="70"/); // head
    expect(svg).toMatch(/--kc-depth:1\.34"[^>]*data-z="76"/); // eyes
    expect(svg).toMatch(/--kc-depth:1"[^>]*data-z="50"/); // body
    expect(svg).toMatch(/--kc-depth:0\.6"[^>]*data-z="40"/); // far arm travels the other way
    expect(depths.some((d) => d < 1)).toBe(true);
  });
});

describe('wobbly character: the Starter Pack fits', () => {
  const pack = [
    { slug: 'acc_cheese_hat', slot: 'hat' },
    { slug: 'acc_jetpack', slot: 'back' },
    { slug: 'acc_moon_boots', slot: 'feet' },
    { slug: 'acc_sunglasses', slot: 'eyewear' }
  ];

  test('hat, jetpack and moon boots all land on the toy rig', () => {
    const svg = composePet({ speciesSlug: AVATAR_SLUG, uid: 'kid', equipped: pack, showHouse: false }).svg;
    expect(svg).toContain('data-item="acc_cheese_hat"');
    expect(svg).toContain('data-item="acc_jetpack"');
    expect(svg).toContain('data-item="acc_sunglasses"');
    expect(svg).toContain('kc-outfit-hat');
    expect(svg).toContain('kc-outfit-back');
    expect(svg).toContain('kc-outfit-feet');
    expect(svg).toContain('kc-outfit-eyewear');
  });

  test('the hat is scaled to the big head', () => {
    const svg = composePet({ speciesSlug: AVATAR_SLUG, uid: 'kid', equipped: [pack[0]], showHouse: false }).svg;
    // (2 * 32 / 100) * 1.02 = 0.6528
    expect(svg).toMatch(/data-item="acc_cheese_hat"[^>]*scale\(0\.6528\)/);
  });

  test('glasses are dropped from the back pass so the 180 stays honest', () => {
    const back = composePet({ speciesSlug: AVATAR_SLUG, uid: 'kid-b', equipped: pack, showHouse: false, view: 'back' }).svg;
    expect(back).not.toContain('data-item="acc_sunglasses"');
    expect(back).toContain('data-item="acc_cheese_hat"'); // a hat stays on the head
  });
});

describe('other species are unchanged by the avatar work', () => {
  test('a capybara has no back view and asks for one harmlessly', () => {
    const capy = getSpecies('capybara');
    expect(capy.hasBackView).toBeUndefined();
    const svg = composePet({ speciesSlug: 'capybara', uid: 'c1', showHouse: false }).svg;
    expect(svg).toContain('data-view="front"');
    expect(svg).toContain('--kc-depth:');
    const asked = composePet({ speciesSlug: 'capybara', uid: 'c1', showHouse: false, view: 'back' }).svg;
    expect(asked).toContain('data-view="front"');
  });
});
