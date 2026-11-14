/* ==========================================================================
   av_wobbly.test.ts — the kid avatar's contract tests.

   The one regression this suite exists to prevent: a computed rect slipping
   through with height < 2 (it happened once — the rect rendered as a hairline
   and the item looked broken). Every rect in every build must be >= 2 tall.
   ========================================================================== */

import { describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import {
  AVATAR_RIG,
  AV_CANVAS,
  AV_DEFAULT_SKIN,
  WOBBLY_ANIM_CSS,
  WOBBLY_MARKERS,
  buildWobblyAvatar
} from './av_wobbly';

const parser = new Window().DOMParser;

/** Parse and fail LOUDLY on malformed markup (happy-dom reports parsererror). */
function parse(svg: string) {
  const doc = new parser().parseFromString(svg, 'image/svg+xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  expect(doc.documentElement?.tagName).toBe('svg');
  return doc;
}

const build = (opts = {}) => buildWobblyAvatar(opts);

describe('buildWobblyAvatar — base body', () => {
  test('returns a valid 200x200 svg string', () => {
    const svg = build();
    expect(typeof svg).toBe('string');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain(`viewBox="0 0 ${AV_CANVAS} ${AV_CANVAS}"`);
    parse(svg);
  });

  test('body markers present: torso, head, arms, legs', () => {
    const svg = build();
    for (const marker of [
      WOBBLY_MARKERS.torso,
      WOBBLY_MARKERS.head,
      WOBBLY_MARKERS.armL,
      WOBBLY_MARKERS.armR,
      WOBBLY_MARKERS.legL,
      WOBBLY_MARKERS.legR,
      WOBBLY_MARKERS.pants,
      WOBBLY_MARKERS.shadow
    ]) {
      expect(svg).toContain(marker);
    }
  });

  test('face is a decal: dot eyes + smile, front view only', () => {
    const front = build();
    expect(front).toContain(WOBBLY_MARKERS.eyes);
    expect(front).toContain(WOBBLY_MARKERS.mouth);

    const back = build({ view: 'back' });
    expect(back).not.toContain(WOBBLY_MARKERS.eyes);
    expect(back).not.toContain(WOBBLY_MARKERS.mouth);
  });

  test('skin colour is the flat kid-chosen colour', () => {
    const svg = build({ color: '#7BD389' });
    expect(svg).toContain('#7BD389');
    expect(svg).not.toContain(AV_DEFAULT_SKIN);
  });

  test('dark ink outline on the bean torso', () => {
    const svg = build();
    expect(svg).toMatch(/stroke="#241533"/);
  });
});

describe('buildWobblyAvatar — equipped slots', () => {
  test('hat slot renders catalogue art (acc_crown)', () => {
    const svg = build({ equipped: [{ slug: 'acc_crown', slot: 'hat' }] });
    expect(svg).toContain('kc-outfit-hat');
    expect(svg).toContain('data-item="acc_crown"');
  });

  test('top slot renders catalogue art (acc_hoodie)', () => {
    const svg = build({ equipped: [{ slug: 'acc_hoodie', slot: 'body' }] });
    expect(svg).toContain('kc-outfit-body');
    expect(svg).toContain('data-item="acc_hoodie"');
  });

  test('pants slot renders the avatar-only shorts', () => {
    const svg = build({ equipped: [{ slug: 'pants_blue', slot: 'pants' }] });
    expect(svg).toContain(WOBBLY_MARKERS.pants);
    expect(svg).toContain('data-item="pants_blue"');
  });

  test('face slot renders catalogue art (acc_blush)', () => {
    const svg = build({ equipped: [{ slug: 'acc_blush', slot: 'face' }] });
    expect(svg).toContain('kc-outfit-face');
    expect(svg).toContain('data-item="acc_blush"');
  });

  test('eyewear slot renders catalogue art (acc_sunglasses)', () => {
    const svg = build({ equipped: [{ slug: 'acc_sunglasses', slot: 'eyewear' }] });
    expect(svg).toContain('kc-outfit-eyewear');
    expect(svg).toContain('data-item="acc_sunglasses"');
  });

  test('back slot renders catalogue art (acc_cape) behind the body', () => {
    const svg = build({ equipped: [{ slug: 'acc_cape', slot: 'back' }] });
    expect(svg).toContain('kc-outfit-back');
    expect(svg).toContain('data-item="acc_cape"');
  });

  test('feet slot renders catalogue art on both ankles (acc_moon_boots)', () => {
    const svg = build({ equipped: [{ slug: 'acc_moon_boots', slot: 'feet' }] });
    expect(svg).toContain('kc-outfit-feet');
    expect((svg.match(/kc-outfit-feet/g) ?? []).length).toBe(2);
  });

  test('aura slot renders twice (back + front layers)', () => {
    const svg = build({ equipped: [{ slug: 'fx_sparkle', slot: 'aura' }] });
    expect((svg.match(/kc-outfit-aura/g) ?? []).length).toBe(2);
  });

  test('unknown slugs are ignored, not drawn', () => {
    const svg = build({ equipped: [{ slug: 'acc_nonexistent', slot: 'hat' }] });
    expect(svg).not.toContain('kc-outfit-hat');
  });

  test('unknown slots are ignored, not drawn', () => {
    const svg = build({ equipped: [{ slug: 'acc_crown', slot: 'wings' }] });
    expect(svg).not.toContain('kc-outfit-hat');
    expect(svg).not.toContain('data-item="acc_crown"');
  });

  test('face/eyewear are dropped on the back view (compose.ts rule)', () => {
    const svg = build({
      equipped: [
        { slug: 'acc_sunglasses', slot: 'eyewear' },
        { slug: 'acc_blush', slot: 'face' }
      ],
      view: 'back'
    });
    expect(svg).not.toContain('kc-outfit-eyewear');
    expect(svg).not.toContain('kc-outfit-face');
  });

  test('every equipped slot marker is present at once (full loadout)', () => {
    const svg = build({
      equipped: [
        { slug: 'acc_crown', slot: 'hat' },
        { slug: 'acc_hoodie', slot: 'body' },
        { slug: 'pants_blue', slot: 'pants' },
        { slug: 'acc_blush', slot: 'face' },
        { slug: 'acc_sunglasses', slot: 'eyewear' },
        { slug: 'acc_cape', slot: 'back' },
        { slug: 'fx_sparkle', slot: 'aura' },
        { slug: 'acc_moon_boots', slot: 'feet' }
      ]
    });
    for (const marker of [
      'kc-outfit-hat',
      'kc-outfit-body',
      WOBBLY_MARKERS.pants,
      'kc-outfit-face',
      'kc-outfit-eyewear',
      'kc-outfit-back',
      'kc-outfit-aura',
      'kc-outfit-feet'
    ]) {
      expect(svg).toContain(marker);
    }
  });

  test('item tint recolours the ${A} var (colorHex)', () => {
    const svg = build({ equipped: [{ slug: 'acc_crown', slot: 'hat', colorHex: '#FF00FF' }] });
    expect(svg).toContain('--kc-item-a:#FF00FF');
  });
});

describe('buildWobblyAvatar — geometry invariants', () => {
  /** Rect attrs via regex — no DOM types needed for the height/width checks. */
  const rectAttrs = (svg: string) =>
    [...svg.matchAll(/<rect\b[^>]*>/g)].map((m) => {
      const attrs: Record<string, number> = {};
      for (const [, k, v] of m[0].matchAll(/(x|y|width|height)="(-?[\d.]+)"/g)) attrs[k] = Number(v);
      return attrs;
    });

  test('every rect height >= 2 (the regression that slipped through before)', () => {
    for (const opts of [
      {},
      { color: '#7BD389' },
      { view: 'back' as const },
      {
        equipped: [
          { slug: 'acc_crown', slot: 'hat' },
          { slug: 'acc_hoodie', slot: 'body' },
          { slug: 'pants_blue', slot: 'pants' },
          { slug: 'acc_blush', slot: 'face' },
          { slug: 'acc_sunglasses', slot: 'eyewear' },
          { slug: 'acc_cape', slot: 'back' },
          { slug: 'fx_sparkle', slot: 'aura' },
          { slug: 'acc_moon_boots', slot: 'feet' }
        ]
      }
    ]) {
      const svg = build(opts);
      const rects = rectAttrs(svg);
      expect(rects.length).toBeGreaterThan(0);
      for (const r of rects) {
        if (!Number.isFinite(r.height)) continue;
        expect(r.height).toBeGreaterThanOrEqual(2);
      }
    }
  });

  test('every rect width >= 2 and rects stay inside the canvas', () => {
    for (const opts of [{}, { view: 'back' as const }]) {
      const svg = build(opts);
      for (const r of rectAttrs(svg)) {
        if (!Number.isFinite(r.width)) continue;
        expect(r.width).toBeGreaterThanOrEqual(2);
        if (r.x != null && r.y != null) {
          expect(r.x + r.width).toBeLessThanOrEqual(AV_CANVAS + 0.51);
          expect(r.y + r.height).toBeLessThanOrEqual(AV_CANVAS + 0.51);
        }
      }
    }
  });

  test('feet end on the ground line', () => {
    const doc = parse(build());
    // bare feet ellipses: cy 169 + ry 8.5 = 177.5 ≈ GROUND_Y (178)
    const feet = [...doc.querySelectorAll('ellipse')].filter(
      (e) => Math.abs(Number(e.getAttribute('cy')) - 169) < 0.01
    );
    expect(feet.length).toBe(2);
    for (const foot of feet) {
      const sole = Number(foot.getAttribute('cy')) + Number(foot.getAttribute('ry'));
      expect(Math.abs(sole - (AVATAR_RIG.footL![1] - 0.5))).toBeLessThan(0.01);
    }
  });

  test('limb strokes use round caps (no flat tube ends)', () => {
    const svg = build();
    const strokes = svg.match(/stroke-linecap="round"/g) ?? [];
    expect(strokes.length).toBeGreaterThanOrEqual(4); // 4 tube paths + mouth
  });

  test('no defs/gradients — instances can share a page without id collisions', () => {
    const svg = build({
      equipped: [
        { slug: 'acc_crown', slot: 'hat' },
        { slug: 'fx_sparkle', slot: 'aura' }
      ]
    });
    expect(svg).not.toContain('<defs');
    expect(svg).not.toContain('url(#');
  });

  test('animation CSS block follows the ANIM_CSS pattern', () => {
    expect(WOBBLY_ANIM_CSS).toContain('@keyframes kc-wob-bob');
    expect(WOBBLY_ANIM_CSS).toContain('@keyframes kc-wob-breathe');
    expect(WOBBLY_ANIM_CSS).toContain('@keyframes kc-wob-head-lag');
    expect(WOBBLY_ANIM_CSS).toContain('prefers-reduced-motion');
  });
});
