/* ==========================================================================
   toy.ts — the Toy Render renderer.

   One function turns a declarative ToySpec + a rig into the same
   CreatureLayers contract the old hand-drawn roster used, so compose.ts,
   outfits.ts and every screen keep working. The difference is that every
   layer comes out of material.ts: four-stop ramp, clipped occlusion, rim
   light, specular, layered depth, two-part contact shadow.

   Silhouette is still species-specific — the spec's head/ear/muzzle/tail
   shape is the character. Material is shared. That split is the whole
   lesson from the spike (§4.1): shading alone gives you "generic toy".
   ========================================================================== */

import { GROUND_Y } from './rig';
import type { ArtCtx, CreatureLayers } from './species-types';
import {
  kit,
  eyes,
  contactShadow,
  rim,
  occl,
  spec,
  clip,
  clipPathId,
  f,
  shift,
  mix,
  noise,
  type MatKit,
} from './material';

/* ------------------------------------------------------------------ types */

export type BodyShape = 'blob' | 'wide' | 'tall' | 'pear' | 'egg';
export type HeadShape = 'round' | 'boxy' | 'wide' | 'egg' | 'wedge';
export type MuzzleKind = 'blunt' | 'feline' | 'beak' | 'snout' | 'tiny' | 'none' | 'grin' | 'flat';
export type EarKind = 'round' | 'tri' | 'tall' | 'flop' | 'fin' | 'none' | 'tuft';
export type TailKind = 'none' | 'stub' | 'curl' | 'long' | 'plume' | 'fin' | 'thin' | 'club';
export type LegKind = 'feet' | 'stub' | 'webbed' | 'hoof' | 'none';
export type ArmKind = 'paws' | 'flippers' | 'tiny' | 'none';
export type MarkKind = 'none' | 'belly' | 'blaze' | 'spots' | 'stripes' | 'mask';
export type MouthKind = 'smile' | 'cat' | 'open' | 'grin' | 'wide' | 'none';

export interface ToyCtx extends ArtCtx {
  k: MatKit;
  /** body geometry, already resolved for this stage */
  bx: number;
  by: number;
  brx: number;
  bry: number;
  /** head path, resolved */
  hd: string;
}

export type ToyOverlay = Partial<CreatureLayers>;

export interface ToySpec {
  body?: BodyShape;
  /** body width multiplier on top of the rig */
  bodySx?: number;
  height?: number;
  head?: HeadShape;
  headSx?: number;
  headSy?: number;
  muzzle?: MuzzleKind;
  ears?: EarKind;
  /** outward tilt in degrees */
  earRot?: number;
  earScale?: number;
  tail?: TailKind;
  legs?: LegKind;
  arms?: ArmKind;
  /** leg/feet width multiplier */
  legSx?: number;
  marks?: MarkKind;
  eyeStyle?: 'bead' | 'big' | 'none';
  eyeR?: number;
  eyeDy?: number;
  iris?: string;
  mouth?: MouthKind;
  /** extra blush / freckles */
  blush?: boolean;
  /** species-specific appendages appended into named layers */
  overlay?: (t: ToyCtx) => ToyOverlay;
}

/* --------------------------------------------------------------- geometry */

function bodyD(shape: BodyShape, cx: number, cy: number, rx: number, ry: number): string {
  const topW = shape === 'pear' ? 0.78 : shape === 'egg' ? 0.86 : shape === 'wide' ? 0.94 : 1;
  const botW = shape === 'tall' ? 0.9 : shape === 'wide' ? 1.06 : 1;
  const topH = shape === 'tall' ? 1.2 : shape === 'wide' ? 0.92 : 1.08;
  const botH = shape === 'tall' ? 1.02 : shape === 'wide' ? 1.05 : 1.02;
  return (
    `M${f(cx - rx * botW)} ${f(cy)}` +
    `C${f(cx - rx * botW)} ${f(cy - ry * botH)}, ${f(cx - rx * topW * 0.62)} ${f(cy - ry * topH)}, ${f(cx)} ${f(cy - ry * topH)}` +
    `C${f(cx + rx * topW * 0.62)} ${f(cy - ry * topH)}, ${f(cx + rx * topW)} ${f(cy - ry * botH)}, ${f(cx + rx * topW)} ${f(cy)}` +
    `C${f(cx + rx * botW)} ${f(cy + ry * botH * 0.9)}, ${f(cx + rx * 0.58)} ${f(cy + ry * 1.02)}, ${f(cx)} ${f(cy + ry * 1.02)}` +
    `C${f(cx - rx * 0.58)} ${f(cy + ry * 1.02)}, ${f(cx - rx * botW)} ${f(cy + ry * botH * 0.9)}, ${f(cx - rx * botW)} ${f(cy)} Z`
  );
}

function headD(shape: HeadShape, cx: number, cy: number, rx: number, ry: number): string {
  switch (shape) {
    case 'boxy':
      // capybara skull: flat crown, blunt square jaw, soft corners
      return (
        `M${f(cx - rx * 0.9)} ${f(cy - ry * 0.62)}` +
        `C${f(cx - rx * 0.96)} ${f(cy - ry * 1.04)}, ${f(cx - rx * 0.72)} ${f(cy - ry * 1.08)}, ${f(cx - rx * 0.34)} ${f(cy - ry * 1.08)}` +
        `L${f(cx + rx * 0.34)} ${f(cy - ry * 1.08)}` +
        `C${f(cx + rx * 0.72)} ${f(cy - ry * 1.08)}, ${f(cx + rx * 0.96)} ${f(cy - ry * 1.04)}, ${f(cx + rx * 0.9)} ${f(cy - ry * 0.62)}` +
        `C${f(cx + rx * 0.98)} ${f(cy - ry * 0.1)}, ${f(cx + rx * 0.86)} ${f(cy + ry * 0.62)}, ${f(cx + rx * 0.4)} ${f(cy + ry * 0.92)}` +
        `L${f(cx - rx * 0.4)} ${f(cy + ry * 0.92)}` +
        `C${f(cx - rx * 0.86)} ${f(cy + ry * 0.62)}, ${f(cx - rx * 0.98)} ${f(cy - ry * 0.1)}, ${f(cx - rx * 0.9)} ${f(cy - ry * 0.62)} Z`
      );
    case 'wide':
      return (
        `M${f(cx - rx)} ${f(cy)}` +
        `C${f(cx - rx)} ${f(cy - ry * 1.05)}, ${f(cx - rx * 0.6)} ${f(cy - ry * 1.12)}, ${f(cx)} ${f(cy - ry * 1.1)}` +
        `C${f(cx + rx * 0.6)} ${f(cy - ry * 1.12)}, ${f(cx + rx)} ${f(cy - ry * 1.05)}, ${f(cx + rx)} ${f(cy)}` +
        `C${f(cx + rx)} ${f(cy + ry * 0.94)}, ${f(cx + rx * 0.56)} ${f(cy + ry * 1.03)}, ${f(cx)} ${f(cy + ry * 1.03)}` +
        `C${f(cx - rx * 0.56)} ${f(cy + ry * 1.03)}, ${f(cx - rx)} ${f(cy + ry * 0.94)}, ${f(cx - rx)} ${f(cy)} Z`
      );
    case 'egg':
      return (
        `M${f(cx - rx * 0.86)} ${f(cy - ry * 0.3)}` +
        `C${f(cx - rx * 1.0)} ${f(cy - ry * 1.1)}, ${f(cx - rx * 0.44)} ${f(cy - ry * 1.14)}, ${f(cx)} ${f(cy - ry * 1.12)}` +
        `C${f(cx + rx * 0.44)} ${f(cy - ry * 1.14)}, ${f(cx + rx * 1.0)} ${f(cy - ry * 1.1)}, ${f(cx + rx * 0.86)} ${f(cy - ry * 0.3)}` +
        `C${f(cx + rx * 0.8)} ${f(cy + ry * 0.72)}, ${f(cx + rx * 0.5)} ${f(cy + ry * 1.02)}, ${f(cx)} ${f(cy + ry * 1.02)}` +
        `C${f(cx - rx * 0.5)} ${f(cy + ry * 1.02)}, ${f(cx - rx * 0.8)} ${f(cy + ry * 0.72)}, ${f(cx - rx * 0.86)} ${f(cy - ry * 0.3)} Z`
      );
    case 'wedge':
      return (
        `M${f(cx - rx * 0.94)} ${f(cy - ry * 0.28)}` +
        `C${f(cx - rx * 0.9)} ${f(cy - ry * 1.06)}, ${f(cx - rx * 0.5)} ${f(cy - ry * 1.12)}, ${f(cx)} ${f(cy - ry * 1.1)}` +
        `C${f(cx + rx * 0.5)} ${f(cy - ry * 1.12)}, ${f(cx + rx * 0.9)} ${f(cy - ry * 1.06)}, ${f(cx + rx * 0.94)} ${f(cy - ry * 0.28)}` +
        `C${f(cx + rx * 0.86)} ${f(cy + ry * 0.52)}, ${f(cx + rx * 0.3)} ${f(cy + ry * 0.92)}, ${f(cx)} ${f(cy + ry * 0.98)}` +
        `C${f(cx - rx * 0.3)} ${f(cy + ry * 0.92)}, ${f(cx - rx * 0.86)} ${f(cy + ry * 0.52)}, ${f(cx - rx * 0.94)} ${f(cy - ry * 0.28)} Z`
      );
    case 'round':
    default:
      return (
        `M${f(cx - rx)} ${f(cy)}` +
        `C${f(cx - rx)} ${f(cy - ry * 1.02)}, ${f(cx - rx * 0.56)} ${f(cy - ry * 1.1)}, ${f(cx)} ${f(cy - ry * 1.1)}` +
        `C${f(cx + rx * 0.56)} ${f(cy - ry * 1.1)}, ${f(cx + rx)} ${f(cy - ry * 1.02)}, ${f(cx + rx)} ${f(cy)}` +
        `C${f(cx + rx)} ${f(cy + ry * 1.0)}, ${f(cx + rx * 0.56)} ${f(cy + ry * 1.08)}, ${f(cx)} ${f(cy + ry * 1.08)}` +
        `C${f(cx - rx * 0.56)} ${f(cy + ry * 1.08)}, ${f(cx - rx)} ${f(cy + ry * 1.0)}, ${f(cx - rx)} ${f(cy)} Z`
      );
  }
}

/* ---------------------------------------------------------------- surfaces */

/** Fill + clipped AO/spec, then rim LAST so occlusion can't paint over it. */
function form(
  d: string,
  fill: string,
  clipId: string,
  k: MatKit,
  o: {
    rimW?: number;
    rimOp?: number;
    specAt?: [number, number, number, number, number];
    ao?: [number, number, number, number, number][];
    rimColor?: string;
    /** soft warm floor bounce at the bottom of the form */
    bounceAt?: [number, number, number, number, number];
  } = {}
): string {
  let out = `<path d="${d}" fill="${fill}"/>`;
  out += `<g clip-path="url(#${clipId})">`;
  for (const a of o.ao ?? []) out += occl(a[0], a[1], a[2], a[3], k.crease, k.b8, a[4]);
  if (o.bounceAt) {
    const [bcx, bcy, brx, bry, bop] = o.bounceAt;
    out += `<ellipse cx="${f(bcx)}" cy="${f(bcy)}" rx="${f(brx)}" ry="${f(bry)}" fill="${k.rim}" opacity="${f(bop)}" filter="url(#${String(k.b8).replace('url(#', '').replace(')', '')})"/>`;
  }
  if (o.specAt) {
    const [sx, sy, srx, sry, sop] = o.specAt;
    out += spec(sx, sy, srx, sry, { opacity: sop, blur: k.b5 });
  }
  // rim last: a bright edge that survives every layer above it in the clip
  if (o.rimW !== 0) out += rim(d, clipId, k, { w: o.rimW ?? 5.4, opacity: o.rimOp ?? 0.9, color: o.rimColor });
  out += `</g>`;
  return out;
}

/* ------------------------------------------------------------------ builder */

export function buildToy(a: ArtCtx, spec: ToySpec): CreatureLayers {
  const k = kit(a.uid, a.pal, { eye: spec.iris });
  const { head, torso, footL, footR, handL, handR } = a.rig;
  const cx = head.cx;
  const r = head.r;
  const cy = head.cy;
  const topY = torso.top[1];
  const botY = GROUND_Y;
  const len = Math.max(18, botY - topY);

  const hSx = (spec.headSx ?? 1) * r;
  const hSy = (spec.headSy ?? 0.94) * r;
  const hd = headD(spec.head ?? 'round', cx, cy, hSx, hSy);

  const brx = Math.max(torso.topW, torso.bottomW) * 0.5 * (spec.bodySx ?? 1);
  const bry = len * 0.56 * (spec.height ?? 1);
  const bx = cx;
  const by = botY - bry * 0.9;
  const bd = bodyD(spec.body ?? 'blob', bx, by, brx, bry);

  const t: ToyCtx = { ...a, k, bx, by, brx, bry, hd };
  const ov = spec.overlay?.(t) ?? {};

  const bodyClip = clipPathId(a.uid, 'body');
  const headClip = clipPathId(a.uid, 'head');

  /* ---------------------------------------------------------------- body */

  const bodyBase =
    clip(bodyClip, bd) +
    form(bd, k.fur, bodyClip, k, {
      rimW: 6,
      rimOp: 0.92,
      specAt: [bx - brx * 0.32, by - bry * 0.62, brx * 0.3, bry * 0.16, 0.3],
      bounceAt: [bx, by + bry * 0.78, brx * 0.58, bry * 0.2, 0.16],
      ao: [
        [bx, by + bry * 0.99, brx * 0.92, bry * 0.28, 0.34],
        [bx + brx * 0.84, by + bry * 0.05, brx * 0.24, bry * 0.62, 0.16],
        [bx - brx * 0.86, by - bry * 0.02, brx * 0.2, bry * 0.6, 0.12],
      ],
    });

  /* -------------------------------------------------------------- markings */

  let bodyMarkings = '';
  const markY = by + bry * 0.16;
  if ((spec.marks ?? 'belly') === 'belly') {
    bodyMarkings +=
      `<g clip-path="url(#${bodyClip})">` +
      `<ellipse cx="${f(bx)}" cy="${f(markY)}" rx="${f(brx * 0.55)}" ry="${f(bry * 0.5)}" fill="${k.belly}" opacity=".85" filter="url(#${k.b5.replace(/^url\(#/, '').replace(/\)$/, '')})"/>` +
      `</g>`;
  }
  if (spec.marks === 'spots') {
    const rnd = noise(a.uid + 'spots');
    bodyMarkings += `<g clip-path="url(#${bodyClip})" fill="${k.crease}" opacity=".22">`;
    for (let i = 0; i < 5; i++) {
      const sx = bx + (rnd() - 0.5) * brx * 1.3;
      const sy = by + (rnd() - 0.5) * bry * 1.1;
      bodyMarkings += `<ellipse cx="${f(sx)}" cy="${f(sy)}" rx="${f(brx * (0.07 + rnd() * 0.06))}" ry="${f(bry * (0.05 + rnd() * 0.05))}"/>`;
    }
    bodyMarkings += `</g>`;
  }
  if (spec.marks === 'mask') {
    bodyMarkings +=
      `<g clip-path="url(#${bodyClip})" fill="${shift(a.pal.shade, -4, 4, -10)}" opacity=".5">` +
      `<ellipse cx="${f(bx - brx * 0.55)}" cy="${f(by - bry * 0.55)}" rx="${f(brx * 0.34)}" ry="${f(bry * 0.3)}"/>` +
      `<ellipse cx="${f(bx + brx * 0.55)}" cy="${f(by - bry * 0.55)}" rx="${f(brx * 0.34)}" ry="${f(bry * 0.3)}"/>` +
      `</g>`;
  }

  /* --------------------------------------------------------------- legs */

  const legSx = spec.legSx ?? 1;
  const legW = Math.max(10, torso.bottomW * 0.19) * legSx;
  const fL = footL ?? [cx - torso.bottomW * 0.22, botY];
  const fR = footR ?? [cx + torso.bottomW * 0.22, botY];
  const legTop = by + bry * 0.62;
  const legFill = `url(#${k.uid}-accent)`;
  let legs = '';
  const drawLeg = (x: number, mirror: 1 | -1): string => {
    if ((spec.legs ?? 'feet') === 'none') return '';
    const w = legW * (mirror === -1 ? 1 : 0.96);
    if (spec.legs === 'hoof') {
      return (
        `<rect x="${f(x - w * 0.42)}" y="${f(legTop)}" width="${f(w * 0.84)}" height="${f(Math.max(2, botY - legTop - 4))}" rx="${f(w * 0.34)}" fill="${legFill}" opacity=".96"/>` +
        `<path d="M${f(x - w * 0.5)} ${f(botY - 8)} q0 8 ${f(w * 0.5)} 8 q${f(w * 0.5)} 0 ${f(w * 0.5)} -8 Z" fill="${shift(a.pal.ink, 0, 0, 6)}"/>` +
        `<ellipse cx="${f(x - w * 0.1)}" cy="${f(botY - 6)}" rx="${f(w * 0.14)}" ry="${f(2.4)}" fill="#FFF" opacity=".18"/>`
      );
    }
    if (spec.legs === 'webbed') {
      return (
        `<rect x="${f(x - w * 0.34)}" y="${f(legTop)}" width="${f(w * 0.68)}" height="${f(Math.max(2, botY - legTop - 6))}" rx="${f(w * 0.3)}" fill="${legFill}"/>` +
        `<path d="M${f(x - w * 0.72)} ${f(botY)} q${f(-2)} ${f(-9)} ${f(w * 0.5)} ${f(-8)} h${f(w * 0.44)} q${f(w * 0.5)} ${f(-1)} ${f(w * 0.5)} ${f(8)} q${f(-w * 0.5)} ${f(4)} ${f(-w * 0.72)} ${f(0)} q${f(-w * 0.2)} ${f(4)} ${f(-w * 0.72)} ${f(0)} Z" fill="url(#${k.uid}-accent)"/>` +
        `<path d="M${f(x - w * 0.4)} ${f(botY - 3)} h${f(w * 0.8)}" stroke="${k.ink}" stroke-width="1.1" opacity=".28" stroke-linecap="round"/>`
      );
    }
    // default feet: short leg + rounded paw
    return (
      `<rect x="${f(x - w * 0.38)}" y="${f(legTop - bry * 0.1)}" width="${f(w * 0.76)}" height="${f(Math.max(2, botY - legTop))}" rx="${f(w * 0.36)}" fill="url(#${k.uid}-accent)" opacity=".98"/>` +
      `<ellipse cx="${f(x)}" cy="${f(botY - 3)}" rx="${f(w * 0.66)}" ry="${f(w * 0.38)}" fill="url(#${k.uid}-accent)"/>` +
      `<ellipse cx="${f(x)}" cy="${f(botY - w * 0.42)}" rx="${f(w * 0.7)}" ry="${f(w * 0.48)}" fill="url(#${k.uid}-accent)"/>` +
      `<ellipse cx="${f(x - w * 0.16)}" cy="${f(botY - w * 0.72)}" rx="${f(w * 0.28)}" ry="${f(w * 0.13)}" fill="#FFF" opacity=".22"/>` +
      `<path d="M${f(x - w * 0.34)} ${f(botY - w * 0.1)} v${f(-w * 0.18)} M${f(x)} ${f(botY)} v${f(-w * 0.2)} M${f(x + w * 0.34)} ${f(botY - w * 0.1)} v${f(-w * 0.18)}" stroke="${k.ink}" stroke-width="1.2" stroke-linecap="round" opacity=".35"/>`
    );
  };
  right: {
    // draw both legs in one group; nearest leg slightly forward
    legs += drawLeg(fL[0], -1) + drawLeg(fR[0], 1);
  }

  /* --------------------------------------------------------------- head */

  const headBase =
    clip(headClip, hd) +
    `<ellipse cx="${f(cx)}" cy="${f(cy + hSy * 0.92)}" rx="${f(hSx * 0.86)}" ry="${f(hSy * 0.3)}" fill="${k.crease}" opacity=".3" filter="url(#${k.b5.replace(/^url\(#/, '').replace(/\)$/, '')})"/>` +
    form(hd, k.head, headClip, k, {
      rimW: 6,
      rimOp: 0.94,
      specAt: [cx - hSx * 0.34, cy - hSy * 0.56, hSx * 0.34, hSy * 0.14, 0.34],
      bounceAt: [cx + hSx * 0.1, cy + hSy * 0.9, hSx * 0.5, hSy * 0.14, 0.12],
      ao: [
        [cx, cy + hSy * 0.99, hSx * 0.76, hSy * 0.24, 0.36],
        [cx + hSx * 0.9, cy + hSy * 0.04, hSx * 0.16, hSy * 0.56, 0.13],
      ],
    });

  // cheek blush lives on the head, under the muzzle
  const blushY = cy + hSy * 0.36;
  const cheeks =
    spec.blush === false
      ? ''
      : `<ellipse cx="${f(cx - hSx * 0.62)}" cy="${f(blushY)}" rx="${f(hSx * 0.2)}" ry="${f(hSy * 0.12)}" fill="${a.pal.cheek}" opacity=".44" filter="url(#${k.b5.replace(/^url\(#/, '').replace(/\)$/, '')})"/>` +
        `<ellipse cx="${f(cx + hSx * 0.62)}" cy="${f(blushY)}" rx="${f(hSx * 0.2)}" ry="${f(hSy * 0.12)}" fill="${a.pal.cheek}" opacity=".44" filter="url(#${k.b5.replace(/^url\(#/, '').replace(/\)$/, '')})"/>`;

  if (spec.marks === 'mask') {
    headBase; // head mask drawn in muzzle layer for depth
  }

  /* --------------------------------------------------------------- ears */

  let ears = '';
  const earAnchors = a.rig.ears?.length
    ? a.rig.ears
    : [
        { x: cx - hSx * 0.72, y: cy - hSy * 0.82, r: hSx * 0.2 },
        { x: cx + hSx * 0.72, y: cy - hSy * 0.82, r: hSx * 0.2 },
      ];
  const earKind = spec.ears ?? 'round';
  const earScale = spec.earScale ?? 1;
  const earRot = spec.earRot ?? 0;
  const earPair = (draw: (x: number, y: number, rr: number, mirror: 1 | -1) => string): string =>
    (earKind === 'none' ? '' : draw(earAnchors[0].x, earAnchors[0].y, Math.max(5, earAnchors[0].r) * earScale, -1) +
      draw(earAnchors[1].x, earAnchors[1].y, Math.max(5, earAnchors[1].r) * earScale, 1));

  const inner = a.pal.inner;
  switch (earKind) {
    case 'tri':
      ears = earPair((x, y, rr, mir) => {
        const rot = mir === -1 ? -12 - earRot : 12 + earRot;
        return (
          `<g class="kc-sway" transform="rotate(${f(rot)} ${f(x)} ${f(y)})">` +
          `<path d="M${f(x - rr * 1.05)} ${f(y + rr * 0.55)} Q${f(x - rr * 0.5)} ${f(y - rr * 1.5)} ${f(x + rr * 0.1)} ${f(y - rr * 1.85)} Q${f(x + rr * 0.75)} ${f(y - rr * 1.2)} ${f(x + rr * 1.05)} ${f(y + rr * 0.55)} Q${f(x)} ${f(y + rr * 1.05)} ${f(x - rr * 1.05)} ${f(y + rr * 0.55)} Z" fill="${k.head}"/>` +
          `<path d="M${f(x - rr * 0.55)} ${f(y + rr * 0.42)} Q${f(x - rr * 0.15)} ${f(y - rr * 0.9)} ${f(x + rr * 0.12)} ${f(y - rr * 1.15)} Q${f(x + rr * 0.5)} ${f(y - rr * 0.7)} ${f(x + rr * 0.55)} ${f(y + rr * 0.42)} Q${f(x)} ${f(y + rr * 0.7)} ${f(x - rr * 0.55)} ${f(y + rr * 0.42)} Z" fill="${inner}" opacity=".85"/>` +
          `<path d="M${f(x - rr * 1.05)} ${f(y + rr * 0.5)} Q${f(x)} ${f(y + rr * 1.0)} ${f(x + rr * 1.05)} ${f(y + rr * 0.5)}" fill="none" stroke="${k.rim}" stroke-width="2" opacity=".4" stroke-linecap="round"/>` +
          `</g>`
        );
      });
      break;
    case 'tall':
      ears = earPair((x, y, rr, mir) => {
        const rot = mir === -1 ? -5 - earRot : 5 + earRot;
        const h = rr * 3.2;
        return (
          `<g class="kc-sway" transform="rotate(${f(rot)} ${f(x)} ${f(y + rr)})">` +
          `<rect x="${f(x - rr * 0.62)}" y="${f(y - h + rr * 0.4)}" width="${f(rr * 1.24)}" height="${f(h)}" rx="${f(rr * 0.62)}" fill="${k.head}"/>` +
          `<rect x="${f(x - rr * 0.32)}" y="${f(y - h + rr * 0.8)}" width="${f(rr * 0.64)}" height="${f(h * 0.72)}" rx="${f(rr * 0.32)}" fill="${inner}" opacity=".9"/>` +
          `<ellipse cx="${f(x - rr * 0.18)}" cy="${f(y - h * 0.72)}" rx="${f(rr * 0.24)}" ry="${f(h * 0.14)}" fill="#FFF" opacity=".25"/>` +
          `</g>`
        );
      });
      break;
    case 'flop':
      ears = earPair((x, y, rr, mir) => {
        const rot = mir === -1 ? 26 + earRot : -26 - earRot;
        return (
          `<g class="kc-sway" transform="rotate(${f(rot)} ${f(x)} ${f(y)})">` +
          `<ellipse cx="${f(x)}" cy="${f(y + rr * 0.5)}" rx="${f(rr * 0.78)}" ry="${f(rr * 1.5)}" fill="${k.head}"/>` +
          `<ellipse cx="${f(x + mir * rr * 0.1)}" cy="${f(y + rr * 0.55)}" rx="${f(rr * 0.42)}" ry="${f(rr * 1.05)}" fill="${inner}" opacity=".8"/>` +
          `<ellipse cx="${f(x - rr * 0.24)}" cy="${f(y + rr * 0.05)}" rx="${f(rr * 0.2)}" ry="${f(rr * 0.36)}" fill="#FFF" opacity=".2"/>` +
          `</g>`
        );
      });
      break;
    case 'fin':
      ears = earPair((x, y, rr, mir) => {
        const rot = mir === -1 ? -30 : 30;
        return (
          `<g class="kc-sway" transform="rotate(${f(rot)} ${f(x)} ${f(y)})">` +
          `<path d="M${f(x)} ${f(y + rr * 0.8)} L${f(x - mir * rr * 0.4)} ${f(y - rr * 1.7)} Q${f(x + mir * rr * 0.6)} ${f(y - rr * 0.4)} ${f(x + mir * rr * 0.7)} ${f(y + rr * 0.8)} Z" fill="${k.accent}"/>` +
          `<path d="M${f(x)} ${f(y + rr * 0.7)} L${f(x - mir * rr * 0.3)} ${f(y - rr * 1.3)}" stroke="${k.rim}" stroke-width="1.6" opacity=".4" fill="none"/>` +
          `</g>`
        );
      });
      break;
    case 'tuft':
      ears = earPair((x, y, rr) => {
        return (
          `<g class="kc-sway">` +
          `<path d="M${f(x - rr * 0.6)} ${f(y + rr * 0.4)} q${f(rr * 0.1)} ${f(-rr * 1.5)} ${f(rr * 0.3)} ${f(-rr * 1.9)} q${f(rr * 0.4)} ${f(rr * 0.7)} ${f(rr * 0.1)} ${f(rr * 1.9)} Z" fill="${k.head}"/>` +
          `<path d="M${f(x - rr * 0.1)} ${f(y + rr * 0.2)} q${f(rr * 0.3)} ${f(-rr * 1.2)} ${f(rr * 0.7)} ${f(-rr * 1.5)} q${f(rr * 0.2)} ${f(rr * 0.8)} ${f(-rr * 0.2)} ${f(rr * 1.6)} Z" fill="${k.head}"/>` +
          `</g>`
        );
      });
      break;
    case 'none':
      ears = '';
      break;
    case 'round':
    default:
      ears = earPair((x, y, rr, mir) => (
        `<g class="kc-sway">` +
        `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rr)}" fill="${k.head}"/>` +
        `<circle cx="${f(x)}" cy="${f(y + rr * 0.08)}" r="${f(rr * 0.58)}" fill="${inner}" opacity=".9"/>` +
        `<ellipse cx="${f(x - mir * rr * 0.3)}" cy="${f(y - rr * 0.34)}" rx="${f(rr * 0.3)}" ry="${f(rr * 0.2)}" fill="#FFF" opacity=".24"/>` +
        `</g>`
      ));
  }

  /* -------------------------------------------------------------- muzzle */

  const mz = muzzleLayer(spec.muzzle ?? 'blunt', t, k, hSx, hSy, cy);
  const mouth = mouthLayer(spec.mouth ?? 'smile', t, k, hSx, hSy, cy + hSy * 0.52);

  /* ---------------------------------------------------------------- eyes */

  const eyeY = a.rig.eyes[1] + (spec.eyeDy ?? 0);
  const eyeR = r * (spec.eyeR ?? 0.17);
  const eyeL = a.rig.eyes[0];
  const eyeRr = a.rig.eyes[2];
  const eyeLayer =
    spec.eyeStyle === 'none'
      ? ''
      : eyes(eyeL, eyeRr, eyeY, eyeR, k, {
          style: spec.eyeStyle ?? 'bead',
          iris: spec.iris,
          sparkle: a.elite,
          gaze: spec.eyeStyle === 'big' ? [0.1, -0.05] : [-0.06, 0.02],
        });

  // brow highlight + lid shadow give the eye a socket to sit in
  const eyeAO =
    spec.eyeStyle === 'none'
      ? ''
      : `<ellipse cx="${f(eyeL)}" cy="${f(eyeY - eyeR * 0.2)}" rx="${f(eyeR * 1.5)}" ry="${f(eyeR * 0.7)}" fill="${k.crease}" opacity=".18" filter="url(#${k.b5.replace(/^url\(#/, '').replace(/\)$/, '')})"/>` +
        `<ellipse cx="${f(eyeRr)}" cy="${f(eyeY - eyeR * 0.2)}" rx="${f(eyeR * 1.5)}" ry="${f(eyeR * 0.7)}" fill="${k.crease}" opacity=".18" filter="url(#${k.b5.replace(/^url\(#/, '').replace(/\)$/, '')})"/>`;

  /* --------------------------------------------------------------- tail */

  let tail = '';
  const tailCol = `url(#${k.uid}-accent)`;
  switch (spec.tail ?? 'none') {
    case 'stub':
      tail = `<circle cx="${f(bx + brx * 0.96)}" cy="${f(by + bry * 0.2)}" r="${f(brx * 0.16)}" fill="${tailCol}"/><ellipse cx="${f(bx + brx * 0.98)}" cy="${f(by + bry * 0.14)}" rx="${f(brx * 0.06)}" ry="${f(brx * 0.04)}" fill="#FFF" opacity=".25"/>`;
      break;
    case 'long':
      tail =
        `<path d="M${f(bx + brx * 0.9)} ${f(by + bry * 0.2)} C${f(bx + brx * 1.5)} ${f(by + bry * 0.4)}, ${f(bx + brx * 1.45)} ${f(by - bry * 0.2)}, ${f(bx + brx * 1.02)} ${f(by - bry * 0.5)}" fill="none" stroke="${tailCol}" stroke-width="${f(Math.max(9, brx * 0.2))}" stroke-linecap="round"/>` +
        `<path d="M${f(bx + brx * 0.95)} ${f(by + bry * 0.14)} C${f(bx + brx * 1.4)} ${f(by + bry * 0.32)}, ${f(bx + brx * 1.36)} ${f(by - bry * 0.14)}, ${f(bx + brx * 1.04)} ${f(by - bry * 0.4)}" fill="none" stroke="#FFF" stroke-width="${f(Math.max(2.4, brx * 0.05))}" stroke-linecap="round" opacity=".22"/>`;
      break;
    case 'plume':
      tail =
        `<g class="kc-sway"><path d="M${f(bx + brx * 0.82)} ${f(by + bry * 0.18)} C${f(bx + brx * 1.55)} ${f(by + bry * 0.5)}, ${f(bx + brx * 1.72)} ${f(by - bry * 0.6)}, ${f(bx + brx * 1.06)} ${f(by - bry * 0.86)} C${f(bx + brx * 1.2)} ${f(by - bry * 0.2)}, ${f(bx + brx * 1.1)} ${f(by + bry * 0.16)}, ${f(bx + brx * 0.82)} ${f(by + bry * 0.18)} Z" fill="${tailCol}"/>` +
        `<path d="M${f(bx + brx * 0.96)} ${f(by - bry * 0.62)} C${f(bx + brx * 1.3)} ${f(by - bry * 0.3)}, ${f(bx + brx * 1.28)} ${f(by + bry * 0.1)}, ${f(bx + brx * 0.9)} ${f(by + bry * 0.12)}" fill="none" stroke="#FFF" stroke-width="3" opacity=".35" stroke-linecap="round"/>` +
        `</g>`;
      break;
    case 'curl':
      tail = `<path d="M${f(bx + brx * 0.9)} ${f(by + bry * 0.3)} q${f(brx * 0.5)} ${f(bry * 0.1)} ${f(brx * 0.42)} ${f(-bry * 0.4)} q${f(-brx * 0.06)} ${f(-bry * 0.34)} ${f(-brx * 0.3)} ${f(-bry * 0.2)}" fill="none" stroke="${tailCol}" stroke-width="${f(Math.max(8, brx * 0.17))}" stroke-linecap="round"/>`;
      break;
    case 'fin':
      tail = `<path d="M${f(bx + brx * 0.8)} ${f(by + bry * 0.4)} L${f(bx + brx * 1.5)} ${f(by - bry * 0.5)} L${f(bx + brx * 0.98)} ${f(by - bry * 0.1)} Z" fill="${tailCol}"/>`;
      break;
    case 'thin':
      tail =
        `<path d="M${f(bx + brx * 0.86)} ${f(by + bry * 0.3)} q${f(brx * 0.7)} ${f(bry * 0.2)} ${f(brx * 0.62)} ${f(-bry * 0.9)} q${f(-brx * 0.1)} ${f(bry * 0.5)} ${f(-brx * 0.7)} ${f(-bry * 0.2)} Z" fill="${tailCol}" opacity=".95"/>`;
      break;
    case 'club':
      tail = `<path d="M${f(bx + brx * 0.7)} ${f(by + bry * 0.3)} C${f(bx + brx * 1.4)} ${f(by + bry * 0.2)}, ${f(bx + brx * 1.5)} ${f(by - bry * 0.4)}, ${f(bx + brx * 1.9)} ${f(by - bry * 0.42)} L${f(bx + brx * 1.9)} ${f(by - bry * 0.05)} C${f(bx + brx * 1.45)} ${f(by + bry * 0.05)}, ${f(bx + brx * 1.2)} ${f(by + bry * 0.5)}, ${f(bx + brx * 0.7)} ${f(by + bry * 0.55)} Z" fill="${tailCol}"/>`;
      break;
    case 'none':
    default:
      tail = '';
  }
  if (tail && spec.tail !== 'stub') tail = `<g class="kc-sway kc-tail">${tail}</g>`;

  /* --------------------------------------------------------------- arms */

  let arms = '';
  const shoulderY = topY + 6;
  const armW = Math.max(7, torso.topW * 0.15);
  const drawArm = (hx: number, hy: number, sx: number): string => {
    if ((spec.arms ?? 'paws') === 'none') return '';
    if (spec.arms === 'flippers') {
      const dx = hx - sx;
      return `<path d="M${f(sx)} ${f(shoulderY)} Q${f(sx + dx * 0.7)} ${f(shoulderY + 6)} ${f(hx)} ${f(hy)} Q${f(hx + dx * 0.2)} ${f(hy - armW * 0.6)} ${f(sx)} ${f(shoulderY - 4)} Z" fill="url(#${k.uid}-accent)"/>`;
    }
    const w = spec.arms === 'tiny' ? armW * 0.6 : armW;
    return (
      // a darker underside stroke first, then the lit stroke: a capsule with
      // a terminator instead of a flat tube
      `<path d="M${f(sx)} ${f(shoulderY + 1.6)} Q${f(sx + (hx - sx) * 0.5)} ${f(shoulderY + Math.abs(hx - sx) * 0.28 + 1.6)} ${f(hx)} ${f(hy + 1.6)}" fill="none" stroke="${k.crease}" stroke-width="${f(w + 1.4)}" stroke-linecap="round" opacity=".45"/>` +
      `<path d="M${f(sx)} ${f(shoulderY)} Q${f(sx + (hx - sx) * 0.5)} ${f(shoulderY + Math.abs(hx - sx) * 0.28)} ${f(hx)} ${f(hy)}" fill="none" stroke="url(#${k.uid}-accent)" stroke-width="${f(w)}" stroke-linecap="round"/>` +
      `<ellipse cx="${f(hx)}" cy="${f(hy)}" rx="${f(w * 0.78)}" ry="${f(w * 0.7)}" fill="url(#${k.uid}-accent)"/>` +
      `<ellipse cx="${f(hx - w * 0.18)}" cy="${f(hy - w * 0.22)}" rx="${f(w * 0.26)}" ry="${f(w * 0.18)}" fill="#FFF" opacity=".34"/>` +
      `<path d="M${f(hx + w * 0.42)} ${f(hy + w * 0.5)} a${f(w * 0.72)} ${f(w * 0.66)} 0 0 0 ${f(w * 0.44)} ${f(-w * 0.86)}" fill="none" stroke="${k.rim}" stroke-width="1.8" opacity=".55" stroke-linecap="round"/>`
    );
  };
  arms =
    `<g class="kc-arm kc-arm-l">${drawArm(handL[0], handL[1], cx - torso.topW * 0.44)}</g>` +
    `<g class="kc-arm kc-arm-r">${drawArm(handR[0], handR[1], cx + torso.topW * 0.44)}</g>`;

  // shoulder occlusion, drawn above the body but below the arms/head
  const bodyShading =
    `<ellipse cx="${f(cx - torso.topW * 0.44)}" cy="${f(shoulderY + 3)}" rx="${f(armW * 1.3)}" ry="${f(armW * 1.1)}" fill="${k.crease}" opacity=".2" filter="url(#${k.b5.replace(/^url\(#/, '').replace(/\)$/, '')})"/>` +
    `<ellipse cx="${f(cx + torso.topW * 0.44)}" cy="${f(shoulderY + 3)}" rx="${f(armW * 1.3)}" ry="${f(armW * 1.1)}" fill="${k.crease}" opacity=".2" filter="url(#${k.b5.replace(/^url\(#/, '').replace(/\)$/, '')})"/>`;

  return {
    defs: k.defs,
    tailBack: (tail + (ov.tailBack ?? '')).trim() ? tail + (ov.tailBack ?? '') : '',
    bodyBase: bodyBase + (ov.bodyBase ?? ''),
    bodyMarkings: bodyMarkings + (ov.bodyMarkings ?? ''),
    legs: legs + (ov.legs ?? ''),
    bodyShading: bodyShading + cheeks + (ov.bodyShading ?? ''),
    headBase: headBase + (ov.headBase ?? ''),
    ears: ears + (ov.ears ?? ''),
    muzzle: mz + (ov.muzzle ?? ''),
    eyes: eyeAO + eyeLayer + (ov.eyes ?? ''),
    mouth: mouth + (ov.mouth ?? ''),
    armFront: arms + (ov.armFront ?? ''),
    fx: ov.fx ?? '',
  };
}

/* --------------------------------------------------------------- features */

function muzzleLayer(
  kind: MuzzleKind,
  t: ToyCtx,
  k: MatKit,
  hSx: number,
  hSy: number,
  cy: number
): string {
  if (kind === 'none') return '';
  const cx = t.rig.head.cx;
  const w = hSx * 0.86;
  const h = hSy * 0.46;
  const y = cy + hSy * 0.44;
  const soft = `filter="url(#${k.b5.replace(/^url\(#/, '').replace(/\)$/, '')})"`;
  const mzClip = clipPathId(t.uid, 'muzzle');
  const d = `M${f(cx - w * 0.5)} ${f(y)} C${f(cx - w * 0.5)} ${f(y - h * 0.9)}, ${f(cx + w * 0.5)} ${f(y - h * 0.9)}, ${f(cx + w * 0.5)} ${f(y)} C${f(cx + w * 0.5)} ${f(y + h * 0.95)}, ${f(cx - w * 0.5)} ${f(y + h * 0.95)}, ${f(cx - w * 0.5)} ${f(y)} Z`;

  if (kind === 'beak') {
    const bw = hSx * 0.34;
    const by = cy + hSy * 0.34;
    return (
      `<g class="kc-beak">` +
      `<path d="M${f(cx - bw)} ${f(by)} Q${f(cx - bw * 0.9)} ${f(by + h * 0.9)} ${f(cx)} ${f(by + h * 1.05)} Q${f(cx + bw * 0.9)} ${f(by + h * 0.9)} ${f(cx + bw)} ${f(by)} Q${f(cx)} ${f(by - h * 0.42)} ${f(cx - bw)} ${f(by)} Z" fill="url(#${k.uid}-accent)"/>` +
      `<path d="M${f(cx - bw)} ${f(by + h * 0.24)} Q${f(cx)} ${f(by + h * 1.15)} ${f(cx + bw)} ${f(by + h * 0.24)} Q${f(cx)} ${f(by + h * 0.68)} ${f(cx - bw)} ${f(by + h * 0.24)} Z" fill="${shift(t.pal.accent, 6, 0, -22)}"/>` +
      `<ellipse cx="${f(cx - bw * 0.3)}" cy="${f(by + h * 0.1)}" rx="${f(bw * 0.22)}" ry="${f(h * 0.1)}" fill="#FFF" opacity=".32"/>` +
      `<ellipse cx="${f(cx)}" cy="${f(by + h * 0.1)}" rx="${f(bw * 0.12)}" ry="${f(h * 0.08)}" fill="${k.ink}" opacity=".35"/>` +
      `</g>`
    );
  }

  if (kind === 'tiny') {
    return (
      `<ellipse cx="${f(cx)}" cy="${f(y)}" rx="${f(w * 0.2)}" ry="${f(h * 0.24)}" fill="${k.nose}"/>` +
      `<ellipse cx="${f(cx - w * 0.06)}" cy="${f(y - h * 0.06)}" rx="${f(w * 0.05)}" ry="${f(h * 0.05)}" fill="#FFF" opacity=".45"/>`
    );
  }

  if (kind === 'grin') {
    return (
      `<clipPath id="${mzClip}"><path d="${d}"/></clipPath>` +
      `<path d="${d}" fill="${k.muz}"/>` +
      `<g clip-path="url(#${mzClip})">` +
      `<path d="M${f(cx - w * 0.42)} ${f(y + h * 0.1)} Q${f(cx)} ${f(y - h * 0.3)} ${f(cx + w * 0.42)} ${f(y + h * 0.1)} Q${f(cx)} ${f(y + h * 0.85)} ${f(cx - w * 0.42)} ${f(y + h * 0.1)} Z" fill="${k.ink}"/>` +
      `<path d="M${f(cx - w * 0.36)} ${f(y + h * 0.12)} L${f(cx + w * 0.36)} ${f(y + h * 0.12)} L${f(cx + w * 0.28)} ${f(y + h * 0.3)} L${f(cx - w * 0.28)} ${f(y + h * 0.3)} Z" fill="#FFFDF3"/>` +
      `<path d="M${f(cx - w * 0.3)} ${f(y + h * 0.3)} L${f(cx + w * 0.3)} ${f(y + h * 0.3)}" stroke="${k.ink}" stroke-width=".8" opacity=".5"/>` +
      `</g>` +
      `<path d="${d}" fill="none" stroke="${k.rim}" stroke-width="2" opacity=".35"/>`
    );
  }

  if (kind === 'feline') {
    const nw = hSx * 0.15;
    const ny = y - h * 0.14;
    const whisk = (mirror: 1 | -1): string => {
      const x0 = cx + mirror * w * 0.2;
      const yy = y + h * 0.14;
      return (
        `<path d="M${f(x0)} ${f(yy)} q${f(mirror * w * 0.3)} ${f(-4)} ${f(mirror * w * 0.52)} ${f(-3)} M${f(x0)} ${f(yy + 3.5)} q${f(mirror * w * 0.3)} ${f(-1)} ${f(mirror * w * 0.54)} ${f(2)}" stroke="${k.ink}" stroke-width="1.1" stroke-linecap="round" opacity=".45" fill="none"/>`
      );
    };
    return (
      `<g class="kc-muzzle">` +
      `<ellipse cx="${f(cx - w * 0.19)}" cy="${f(y + h * 0.06)}" rx="${f(w * 0.24)}" ry="${f(h * 0.52)}" fill="${k.muz}"/>` +
      `<ellipse cx="${f(cx + w * 0.19)}" cy="${f(y + h * 0.06)}" rx="${f(w * 0.24)}" ry="${f(h * 0.52)}" fill="${k.muz}"/>` +
      `<ellipse cx="${f(cx)}" cy="${f(y + h * 0.1)}" rx="${f(w * 0.3)}" ry="${f(h * 0.42)}" fill="${k.muz}"/>` +
      `<path d="M${f(cx - nw)} ${f(ny)} L${f(cx + nw)} ${f(ny)} L${f(cx)} ${f(ny + nw * 0.78)} Z" fill="${k.nose}"/>` +
      `<ellipse cx="${f(cx - nw * 0.3)}" cy="${f(ny + nw * 0.08)}" rx="${f(nw * 0.28)}" ry="${f(nw * 0.14)}" fill="#FFF" opacity=".5"/>` +
      `<path d="M${f(cx)} ${f(ny + nw * 0.78)} L${f(cx)} ${f(y + h * 0.28)} M${f(cx)} ${f(y + h * 0.28)} q${f(-w * 0.1)} ${f(h * 0.2)} ${f(-w * 0.2)} ${f(h * 0.02)} M${f(cx)} ${f(y + h * 0.28)} q${f(w * 0.1)} ${f(h * 0.2)} ${f(w * 0.2)} ${f(h * 0.02)}" stroke="${k.ink}" stroke-width="2" stroke-linecap="round" fill="none"/>` +
      whisk(-1) +
      whisk(1) +
      `</g>`
    );
  }

  if (kind === 'snout') {
    return (
      `<clipPath id="${mzClip}"><path d="${d}"/></clipPath>` +
      `<path d="${d}" fill="${k.muz}"/>` +
      `<g clip-path="url(#${mzClip})">` +
      `<ellipse cx="${f(cx)}" cy="${f(y - h * 0.5)}" rx="${f(w * 0.62)}" ry="${f(h * 0.5)}" fill="${k.crease}" opacity=".28" ${soft}/>` +
      `<ellipse cx="${f(cx - w * 0.18)}" cy="${f(y - h * 0.24)}" rx="${f(w * 0.26)}" ry="${f(h * 0.2)}" fill="#FFF" opacity=".22"/>` +
      `</g>` +
      `<ellipse cx="${f(cx)}" cy="${f(y + h * 0.12)}" rx="${f(w * 0.24)}" ry="${f(h * 0.2)}" fill="${k.nose}"/>` +
      `<ellipse cx="${f(cx - w * 0.07)}" cy="${f(y + h * 0.06)}" rx="${f(w * 0.06)}" ry="${f(h * 0.06)}" fill="#FFF" opacity=".5"/>`
    );
  }

  if (kind === 'flat') {
    return (
      `<clipPath id="${mzClip}"><path d="${d}"/></clipPath>` +
      `<path d="${d}" fill="${k.muz}" opacity=".9"/>` +
      `<g clip-path="url(#${mzClip})"><ellipse cx="${f(cx)}" cy="${f(y - h * 0.6)}" rx="${f(w * 0.6)}" ry="${f(h * 0.55)}" fill="${k.crease}" opacity=".32" ${soft}/></g>` +
      `<ellipse cx="${f(cx)}" cy="${f(y + h * 0.04)}" rx="${f(w * 0.26)}" ry="${f(h * 0.2)}" fill="${k.nose}"/>` +
      `<ellipse cx="${f(cx - w * 0.08)}" cy="${f(y - h * 0.02)}" rx="${f(w * 0.07)}" ry="${f(h * 0.055)}" fill="#FFF" opacity=".45"/>` +
      `<path d="M${f(cx)} ${f(y + h * 0.22)} L${f(cx)} ${f(y + h * 0.34)}" stroke="${k.ink}" stroke-width="1.8" stroke-linecap="round" opacity=".6"/>`
    );
  }

  // blunt (capybara / hamster / goat / fennec base)
  return (
    `<clipPath id="${mzClip}"><path d="${d}"/></clipPath>` +
    `<path d="${d}" fill="${k.muz}"/>` +
    `<g clip-path="url(#${mzClip})">` +
    `<ellipse cx="${f(cx)}" cy="${f(y - h * 0.66)}" rx="${f(w * 0.62)}" ry="${f(h * 0.6)}" fill="${k.crease}" opacity=".3" ${soft}/>` +
    `<ellipse cx="${f(cx - w * 0.16)}" cy="${f(y - h * 0.22)}" rx="${f(w * 0.3)}" ry="${f(h * 0.2)}" fill="#FFF" opacity=".26"/>` +
    `</g>` +
    `<ellipse cx="${f(cx - w * 0.12)}" cy="${f(y + h * 0.02)}" rx="${f(w * 0.07)}" ry="${f(h * 0.09)}" fill="${k.nose}" opacity=".85"/>` +
    `<ellipse cx="${f(cx + w * 0.12)}" cy="${f(y + h * 0.02)}" rx="${f(w * 0.07)}" ry="${f(h * 0.09)}" fill="${k.nose}" opacity=".85"/>` +
    `<path d="M${f(cx)} ${f(y + h * 0.14)} L${f(cx)} ${f(y + h * 0.32)}" stroke="${k.ink}" stroke-width="2" stroke-linecap="round" opacity=".55"/>`
  );
}

function mouthLayer(kind: MouthKind, t: ToyCtx, k: MatKit, hSx: number, _hSy: number, y: number): string {
  const cx = t.rig.head.cx;
  const w = hSx * 0.5;
  if (kind === 'none' || kind === 'wide') return '';
  if (kind === 'cat') {
    return `<path d="M${f(cx - w * 0.32)} ${f(y)} q${f(w * 0.16)} ${f(w * 0.16)} ${f(w * 0.32)} 0 q${f(w * 0.16)} ${f(w * 0.16)} ${f(w * 0.32)} 0" fill="none" stroke="${k.ink}" stroke-width="2.2" stroke-linecap="round"/>`;
  }
  if (kind === 'open') {
    return (
      `<path d="M${f(cx - w * 0.3)} ${f(y)} q${f(w * 0.3)} ${f(w * 0.5)} ${f(w * 0.6)} 0 q${f(-w * 0.3)} ${f(w * 0.22)} ${f(-w * 0.6)} 0 Z" fill="${k.ink}"/>` +
      `<path d="M${f(cx - w * 0.16)} ${f(y + w * 0.16)} q${f(w * 0.16)} ${f(w * 0.24)} ${f(w * 0.32)} 0 q${f(-w * 0.16)} ${f(w * 0.1)} ${f(-w * 0.32)} 0 Z" fill="#F07C93"/>`
    );
  }
  if (kind === 'grin') {
    return (
      `<path d="M${f(cx - w * 0.42)} ${f(y)} q${f(w * 0.42)} ${f(w * 0.44)} ${f(w * 0.84)} 0" fill="none" stroke="${k.ink}" stroke-width="2.4" stroke-linecap="round"/>` +
      `<path d="M${f(cx - w * 0.4)} ${f(y)} q${f(w * 0.4)} ${f(w * 0.5)} ${f(w * 0.8)} 0 q${f(-w * 0.4)} ${f(w * 0.16)} ${f(-w * 0.8)} 0 Z" fill="${k.ink}"/>`
    );
  }
  // smile
  return `<path d="M${f(cx - w * 0.34)} ${f(y)} q${f(w * 0.34)} ${f(w * 0.3)} ${f(w * 0.68)} 0" fill="none" stroke="${k.ink}" stroke-width="2.4" stroke-linecap="round"/>`;
}

/* -------------------------------------------------------------- shadow API */

/** Two-part blurred contact shadow for a rig, placed outside animated groups. */
export function toyShadow(
  uid: string,
  pal: Parameters<typeof kit>[1],
  bodyW: number
): string {
  const k = kit(uid, pal);
  return k.defs + contactShadow(k, 100, GROUND_Y + 4, Math.max(30, bodyW * 0.52), { opacity: 0.34 });
}

export { mix, shift };
