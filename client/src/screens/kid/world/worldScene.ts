// Walkable World street — constants + pure helpers (unit-testable, no DOM).
//
// The town is a single 1700px-wide strip: a pastel sky, a sandy path, and
// five building facades (my house, pet shop, clothes shop, furniture tree,
// snack bar). The kid walks along one ground line; tapping a facade walks
// to its door and opens the BuildingSheet. Pure math only — the React/Preact
// side lives in StreetScene.tsx.

export const WORLD_WIDTH = 1700;
/** Street viewport is a phone; the camera clamps inside the world. */
export const VIEW_W = 390;

/** y of the walking ground line (px from top of the 100%-height stage). */
export const GROUND_Y = 62; // percent of stage height

export interface WorldBuilding {
  slug: 'house' | 'pet' | 'clothes' | 'furniture' | 'snack';
  name: string;
  emoji: string;
  /** door center X in world px */
  doorX: number;
  /** facade left x + width, for the tap hit rect */
  x: number;
  w: number;
  /** which shop section the BuildingSheet opens */
  sheet: 'closet' | 'pet-shop' | 'clothes' | 'furniture' | 'snack';
  body: string;
  roof: string;
  roofDark: string;
  trim: string;
}

const B = (
  slug: WorldBuilding['slug'],
  name: string,
  emoji: string,
  x: number,
  w: number,
  sheet: WorldBuilding['sheet'],
  body: string,
  roof: string,
  roofDark: string,
  trim: string
): WorldBuilding => ({
  slug,
  name,
  emoji,
  x,
  w,
  doorX: x + w / 2,
  sheet,
  body,
  roof,
  roofDark,
  trim
});

export const BUILDINGS: WorldBuilding[] = [
  B('house', 'My House', '🏠', 40, 300, 'closet', '#FFE3B3', '#F2A65A', '#D97E3E', '#FFEFD6'),
  B('pet', 'Pet Shop', '🐾', 400, 290, 'pet-shop', '#FFD1DC', '#E884A3', '#C96385', '#FFEBF1'),
  B('clothes', 'Clothes Shop', '👕', 750, 290, 'clothes', '#CDEBFF', '#6FA8DC', '#5688B5', '#EAF6FF'),
  B('furniture', 'Furniture Tree', '🪑', 1100, 290, 'furniture', '#D8F3C8', '#7FB069', '#63904F', '#EFFAE6'),
  B('snack', 'Snack Bar', '🥤', 1450, 250, 'snack', '#FFF3B8', '#F4D35E', '#D9B83B', '#FFFBDD')
];

export const BUILDING_BY_SLUG: Record<string, WorldBuilding> = Object.fromEntries(
  BUILDINGS.map((b) => [b.slug, b])
);

/** Camera: keep the avatar centered, clamped to the world edges. */
export function camX(avatarX: number, viewW: number = VIEW_W): number {
  const raw = avatarX - viewW / 2;
  return Math.max(0, Math.min(WORLD_WIDTH - viewW, raw));
}

/** Screen-space x for a world x at the current camera. */
export function screenX(worldX: number, cam: number): number {
  return worldX - cam;
}

/** True when a street tap hit a facade rect (door band = lower ~260px above ground). */
export function facadeTap(tapWorldX: number, tapY: number, groundYpx: number): WorldBuilding | null {
  if (tapY > groundYpx + 6) return null; // taps on the path just walk
  const rel = groundYpx - tapY; // how high above the ground line
  if (rel > 260) return null; // sky taps walk, too
  for (const b of BUILDINGS) {
    if (tapWorldX >= b.x && tapWorldX <= b.x + b.w) return b;
  }
  return null;
}

/** Walk time in ms between two world x positions at the walk speed. */
export function walkMs(fromX: number, toX: number, speed = 120): number {
  return Math.round((Math.abs(toX - fromX) / speed) * 1000);
}

/** Lagging pet follow: pet eases toward a point 34px behind the kid. */
export function petTarget(avatarX: number, facingLeft: boolean): number {
  return avatarX + (facingLeft ? 34 : -34);
}

/* --------------------------------------------------------------- facade art */

/**
 * One pastel facade as SVG markup (gradient-shaded, soft shadow). The street
 * svg paints one <g> per building via this, plus path + lawn deco.
 */
export function facadeSVG(b: WorldBuilding, groundY: number): string {
  const h = 190; // facade height above the ground line
  const top = groundY - h;
  const doorW = 44;
  const doorH = 66;
  const doorX = b.doorX - doorW / 2;
  const doorY = groundY - doorH;
  const uid = `wg-${b.slug}`;
  return `
  <g data-testid="world-building-${b.slug}" data-building="${b.slug}" data-door-x="${b.doorX}">
    <ellipse cx="${b.doorX}" cy="${groundY + 3}" rx="${b.w * 0.56}" ry="9" fill="#4b3a2f" opacity="0.10"/>
    <defs>
      <linearGradient id="${uid}-wall" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${b.trim}"/>
        <stop offset="1" stop-color="${b.body}"/>
      </linearGradient>
      <linearGradient id="${uid}-roof" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${b.roof}"/>
        <stop offset="1" stop-color="${b.roofDark}"/>
      </linearGradient>
    </defs>
    <rect x="${b.x}" y="${top}" width="${b.w}" height="${h}" rx="14" fill="url(#${uid}-wall)" stroke="#4b3a2f" stroke-opacity="0.35" stroke-width="2.5"/>
    <path d="M${b.x - 14} ${top + 4} L${b.doorX} ${top - 46} L${b.x + b.w + 14} ${top + 4} Z" fill="url(#${uid}-roof)" stroke="#4b3a2f" stroke-opacity="0.35" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="${b.x + 16}" y="${top + 26}" width="${b.w - 32}" height="16" rx="8" fill="${b.trim}" opacity="0.85"/>
    <text x="${b.doorX}" y="${top + 39}" text-anchor="middle" font-size="13" font-weight="800" fill="#4b3a2f" font-family="system-ui, sans-serif">${b.name}</text>
    <text x="${b.doorX}" y="${top - 12}" text-anchor="middle" font-size="26">${b.emoji}</text>
    <rect x="${doorX}" y="${doorY}" width="${doorW}" height="${doorH}" rx="8" fill="#fff" stroke="#4b3a2f" stroke-opacity="0.4" stroke-width="2.5"/>
    <rect x="${doorX + 7}" y="${doorY + 8}" width="${doorW - 14}" height="${doorH - 16}" rx="6" fill="url(#${uid}-wall)"/>
    <circle cx="${doorX + doorW - 9}" cy="${doorY + doorH / 2}" r="3" fill="#4b3a2f" opacity="0.7"/>
    ${b.slug === 'pet' ? `<circle cx="${b.x + 26}" cy="${top + 62}" r="11" fill="#fff" opacity="0.92"/><circle cx="${b.x + 22}" cy="${top + 56}" r="3" fill="#4b3a2f"/><circle cx="${b.x + 30}" cy="${56 + top}" r="3" fill="#4b3a2f"/><ellipse cx="${b.x + 26}" cy="${64 + top}" rx="3.4" ry="2.6" fill="#4b3a2f"/>` : ''}
    ${b.slug === 'snack' ? `<rect x="${b.x + b.w - 62}" y="${top + 54}" width="46" height="30" rx="8" fill="#fff" opacity="0.92"/><text x="${b.x + b.w - 39}" y="${top + 75}" text-anchor="middle" font-size="17">🥤</text>` : ''}
  </g>`;
}

/** Full street SVG contents: sky deco is separate; this is the main layer. */
export function streetSVG(groundY: number): string {
  const parts: string[] = [];
  // grass base
  parts.push(`<rect x="0" y="${groundY}" width="${WORLD_WIDTH}" height="${400 - groundY}" fill="var(--w-ground)"/>`);
  parts.push(`<rect x="0" y="${groundY}" width="${WORLD_WIDTH}" height="6" fill="var(--w-ground-deep)" opacity="0.5"/>`);
  // sandy walking path
  parts.push(
    `<rect x="0" y="${groundY + 18}" width="${WORLD_WIDTH}" height="34" rx="17" fill="var(--w-path)"/>` +
    `<rect x="0" y="${groundY + 48}" width="${WORLD_WIDTH}" height="4" fill="var(--w-path-edge)" opacity="0.8"/>`
  );
  // little bushes between buildings
  for (const bx of [355, 705, 1055, 1405, 1660]) {
    parts.push(
      `<circle cx="${bx}" cy="${groundY - 4}" r="13" fill="#8FCF7A" stroke="#4b3a2f" stroke-opacity="0.25" stroke-width="2"/>` +
      `<circle cx="${bx + 14}" cy="${groundY + 2}" r="9" fill="#A5DB92" stroke="#4b3a2f" stroke-opacity="0.25" stroke-width="2"/>`
    );
  }
  for (const b of BUILDINGS) parts.push(facadeSVG(b, groundY));
  return parts.join('');
}

/** Back parallax layer: soft hills + distant houses + trees. */
export function backSVG(groundY: number): string {
  const w = 2210; // 130% of world width
  const hills =
    `<path d="M0 ${groundY} Q ${w * 0.18} ${groundY - 90} ${w * 0.36} ${groundY} T ${w * 0.72} ${groundY} T ${w} ${groundY}" fill="#CBE8B0" opacity="0.9"/>` +
    `<path d="M0 ${groundY + 6} Q ${w * 0.28} ${groundY - 54} ${w * 0.56} ${groundY + 6} T ${w} ${groundY + 6}" fill="#BFE0A4" opacity="0.9"/>`;
  let deco = '';
  for (let i = 0; i < 9; i++) {
    const tx = 90 + i * 240;
    deco +=
      `<g opacity="0.75"><rect x="${tx - 3}" y="${groundY - 46}" width="6" height="46" fill="#B78B5E" rx="3"/>` +
      `<circle cx="${tx}" cy="${groundY - 58}" r="20" fill="#9CCF86"/></g>`;
  }
  return hills + deco;
}

/** Sky layer: gradient is CSS; clouds + sun live here (slowest parallax). */
export function skySVG(): string {
  let clouds = '';
  const cl = (cx: number, cy: number, s: number) =>
    `<g opacity="0.9" transform="translate(${cx},${cy}) scale(${s})">` +
    `<ellipse cx="0" cy="0" rx="42" ry="17" fill="#fff"/>` +
    `<circle cx="-18" cy="-8" r="15" fill="#fff"/>` +
    `<circle cx="8" cy="-12" r="19" fill="#fff"/>` +
    `<circle cx="26" cy="-4" r="13" fill="#fff"/></g>`;
  for (let i = 0; i < 7; i++) clouds += cl(70 + i * 300, 40 + (i % 3) * 34, 0.8 + (i % 2) * 0.35);
  const sun = `<circle cx="1980" cy="60" r="40" fill="#FFE9A8"/><circle cx="1980" cy="60" r="54" fill="#FFE9A8" opacity="0.35"/>`;
  return clouds + sun;
}
