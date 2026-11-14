// Pet catalog metadata used by first-run onboarding, the closet, and the card machine.
// Species ids/slugs mirror design/SCHEMA.sql so `POST /pets/adopt` lines up with the DB.

import type { Rarity } from './types';

export type SpeciesFamily = 'squishy' | 'brainrot' | 'funny_ugly' | 'dino' | 'draw_pool' | 'mythic';

export interface SpeciesInfo {
  id: string;
  slug: string;
  name: string;
  family: SpeciesFamily;
  rarity: Rarity;
  emoji: string;
  /** One short kid-facing line. */
  blurb: string;
  power: string | null;
}

export const STARTERS: SpeciesInfo[] = [
  {
    id: 'sp_capybara', slug: 'capybara', name: 'Capybara', family: 'squishy', rarity: 'white',
    emoji: '🦫', blurb: 'The chillest potato in the house.', power: '+5% coins on room bundles'
  },
  {
    id: 'sp_axolotl', slug: 'axolotl', name: 'Axolotl', family: 'squishy', rarity: 'white',
    emoji: '🦎', blurb: 'Smiles with its whole gills.', power: 'Once a month: undoes a recheck penalty'
  },
  {
    id: 'sp_frog', slug: 'frog', name: 'Frog', family: 'squishy', rarity: 'white',
    emoji: '🐸', blurb: 'Small, damp, extremely polite.', power: 'One boosted draw per week'
  },
  {
    id: 'sp_cat', slug: 'cat', name: 'Cat', family: 'squishy', rarity: 'white',
    emoji: '🐱', blurb: 'Judges your sweeping technique.', power: 'One free streak repair per week'
  },
  {
    id: 'sp_corgi', slug: 'corgi', name: 'Corgi', family: 'squishy', rarity: 'white',
    emoji: '🐶', blurb: 'All legs. No brakes.', power: 'Room bundle bonus +5%'
  },
  {
    id: 'sp_penguin', slug: 'penguin', name: 'Penguin', family: 'squishy', rarity: 'white',
    emoji: '🐧', blurb: 'Waddles with purpose.', power: 'One missed check-in per week is forgiven'
  },
  {
    id: 'sp_bunny', slug: 'bunny', name: 'Bunny', family: 'squishy', rarity: 'white',
    emoji: '🐰', blurb: 'Soft. Suspiciously fast.', power: null
  },
  {
    id: 'sp_sneaker_shark', slug: 'sneaker-shark', name: 'Sneaker Shark', family: 'brainrot', rarity: 'white',
    emoji: '🦈', blurb: 'A shark. In sneakers. Very fast.', power: '3+ chores in a day = frenzy chest'
  },
  {
    id: 'sp_ballerina_mocha', slug: 'ballerina-mocha', name: 'Ballerina Mocha', family: 'brainrot', rarity: 'white',
    emoji: '🩰', blurb: 'A latte with perfect posture.', power: null
  },
  {
    id: 'sp_bananzi_chimp', slug: 'bananzi-chimp', name: 'Bananzi Chimp', family: 'brainrot', rarity: 'white',
    emoji: '🐵', blurb: 'Mostly banana. A little chaos.', power: null
  },
  {
    id: 'sp_ugly_pug', slug: 'ugly-pug', name: 'Ugly Pug', family: 'funny_ugly', rarity: 'white',
    emoji: '🐕', blurb: 'So ugly it wrapped back to cute.', power: null
  },
  {
    id: 'sp_t_rex', slug: 't-rex', name: 'T-Rex', family: 'dino', rarity: 'white',
    emoji: '🦖', blurb: 'Tiny arms. Huge ambition.', power: '+10% EP on deep-clean chores'
  }
];

/** Card-machine pool (drawable species shown on the odds / teaser art). */
export const DRAW_POOL: SpeciesInfo[] = [
  { id: 'sp_sloth', slug: 'sloth', name: 'Sloth', family: 'draw_pool', rarity: 'blue', emoji: '🦥', blurb: 'Gets there eventually.', power: 'Freezes the streak 2 days a month' },
  { id: 'sp_hamster', slug: 'hamster', name: 'Hamster', family: 'draw_pool', rarity: 'blue', emoji: '🐹', blurb: 'Cheeks full of savings.', power: 'Weekly coin interest' },
  { id: 'sp_starfish', slug: 'starfish', name: 'Starfish', family: 'draw_pool', rarity: 'blue', emoji: '⭐', blurb: 'Five arms, zero worries.', power: null },
  { id: 'sp_snail', slug: 'snail', name: 'Snail', family: 'draw_pool', rarity: 'blue', emoji: '🐌', blurb: 'Brings its own house.', power: null },
  { id: 'sp_snake', slug: 'snake', name: 'Snake', family: 'draw_pool', rarity: 'blue', emoji: '🐍', blurb: 'A very long noodle.', power: null },
  { id: 'sp_blobfish', slug: 'blobfish', name: 'Blobfish', family: 'draw_pool', rarity: 'blue', emoji: '🐟', blurb: 'Deep-sea legend.', power: '+15% on last-day-of-month chores' },
  { id: 'sp_googly_ghost', slug: 'googly-ghost', name: 'Googly Ghost', family: 'draw_pool', rarity: 'blue', emoji: '👻', blurb: 'Boo, but friendly.', power: null },
  { id: 'sp_slime_monster', slug: 'slime-monster', name: 'Slime Monster', family: 'draw_pool', rarity: 'blue', emoji: '🟢', blurb: 'Leaves no crumbs. Is crumbs.', power: null },
  { id: 'sp_top_hat_legs', slug: 'top-hat-legs', name: 'Top Hat With Legs', family: 'draw_pool', rarity: 'blue', emoji: '🎩', blurb: 'Formal. Unnecessary. Perfect.', power: null },
  { id: 'sp_triceratops', slug: 'triceratops', name: 'Triceratops', family: 'draw_pool', rarity: 'blue', emoji: '🦕', blurb: 'Three horns, one job.', power: 'Absorbs one recheck penalty' },
  { id: 'sp_stegosaurus', slug: 'stegosaurus', name: 'Stegosaurus', family: 'draw_pool', rarity: 'blue', emoji: '🦎', blurb: 'Built-in spikes.', power: 'One free deep-clean bonus a week' },
  { id: 'sp_wolf', slug: 'wolf', name: 'Wolf', family: 'draw_pool', rarity: 'gold', emoji: '🐺', blurb: 'Pack leader energy.', power: 'Household all-dailies bonus' },
  { id: 'sp_fox', slug: 'fox', name: 'Fox', family: 'draw_pool', rarity: 'gold', emoji: '🦊', blurb: 'Sly little saver.', power: '10% off on Sundays' },
  { id: 'sp_dragon', slug: 'dragon', name: 'Dragon', family: 'mythic', rarity: 'gold', emoji: '🐲', blurb: 'Hoarder of points.', power: 'Bonus coins on your biggest chore' },
  { id: 'sp_shadow_dragon', slug: 'shadow-dragon', name: 'Shadow Dragon', family: 'mythic', rarity: 'purple', emoji: '🐉', blurb: 'Dragon, but nocturnal.', power: 'Bonus coins on your biggest chore' },
  { id: 'sp_frost_dragon', slug: 'frost-dragon', name: 'Frost Dragon', family: 'mythic', rarity: 'purple', emoji: '❄️', blurb: 'Cold-blooded, warm-hearted.', power: 'Bonus coins on your biggest chore' },
  { id: 'sp_gold_dragon', slug: 'gold-dragon', name: 'Gold Dragon', family: 'mythic', rarity: 'purple', emoji: '🏆', blurb: 'The flex. The legend.', power: 'Bonus coins on your biggest chore' },
  { id: 'sp_phoenix', slug: 'phoenix', name: 'Phoenix', family: 'mythic', rarity: 'purple', emoji: '🔥', blurb: 'Comes back every time.', power: 'Revives with a bonus' },
  { id: 'sp_kraken', slug: 'kraken', name: 'Kraken', family: 'mythic', rarity: 'purple', emoji: '🐙', blurb: 'Eight arms, eight jobs done.', power: 'Extra draw ticket' },
  { id: 'sp_kitsune', slug: 'kitsune', name: 'Kitsune Fox', family: 'mythic', rarity: 'purple', emoji: '🦊', blurb: 'Nine tails of mischief.', power: 'Lucky draws' },
  /* wave 2 (roster-wave2.ts): farm, arctic, jungle, desert, fantasy-light */
  { id: 'sp_duck', slug: 'duck', name: 'Duck', family: 'draw_pool', rarity: 'white', emoji: '🦆', blurb: 'Waddles to every chore and quacks about it afterwards.', power: 'Quack-boosts one chore per day' },
  { id: 'sp_goat', slug: 'goat', name: 'Goat', family: 'draw_pool', rarity: 'white', emoji: '🐐', blurb: 'Climbs the laundry mountain. Headbutts the messy ones.', power: '+10% on big chores' },
  { id: 'sp_puffin', slug: 'puffin', name: 'Puffin', family: 'draw_pool', rarity: 'blue', emoji: '🐧', blurb: 'Formal little sea-parrot.', power: 'One extra deep-clean window per month' },
  { id: 'sp_toucan', slug: 'toucan', name: 'Toucan', family: 'draw_pool', rarity: 'blue', emoji: '🦜', blurb: 'Carries a very big to-do list.', power: null },
  { id: 'sp_fennec', slug: 'fennec', name: 'Fennec Fox', family: 'draw_pool', rarity: 'blue', emoji: '🦊', blurb: 'All ears, all the time.', power: '+1 free snack on 5-day streaks' },
  { id: 'sp_scorpion', slug: 'scorpion', name: 'Scorpion', family: 'draw_pool', rarity: 'blue', emoji: '🦂', blurb: 'Pinch-proof. Mostly.', power: 'Blocks one send-back per week' },
  { id: 'sp_narwhal', slug: 'narwhal', name: 'Narwhal', family: 'draw_pool', rarity: 'gold', emoji: '🐋', blurb: 'The unicorn of the sea, but real.', power: '+25% deep-clean bonus' },
  { id: 'sp_unicorn', slug: 'unicorn', name: 'Unicorn Foal', family: 'draw_pool', rarity: 'gold', emoji: '🦄', blurb: 'Sparkle trail included.', power: 'One boosted draw per week' }
];

const BY_SLUG = new Map<string, SpeciesInfo>();
[...STARTERS, ...DRAW_POOL].forEach((s) => BY_SLUG.set(s.slug, s));

const EMOJI_BY_SLUG: Record<string, string> = {
  capybara: '🦫', axolotl: '🦎', frog: '🐸', cat: '🐱', corgi: '🐶', penguin: '🐧', bunny: '🐰',
  'sneaker-shark': '🦈', 'ballerina-mocha': '🩰', 'bananzi-chimp': '🐵', 'ugly-pug': '🐕', 't-rex': '🦖',
  sloth: '🦥', hamster: '🐹', starfish: '⭐', snail: '🐌', snake: '🐍', blobfish: '🐟',
  'googly-ghost': '👻', 'slime-monster': '🟢', 'top-hat-legs': '🎩', triceratops: '🦕',
  stegosaurus: '🦎', wolf: '🐺', fox: '🦊', dragon: '🐲', 'shadow-dragon': '🐉',
  'frost-dragon': '❄️', 'gold-dragon': '🏆', phoenix: '🔥', kraken: '🐙', kitsune: '🦊',
  'dire-wolf': '🐺', 'void-axolotl': '🦎', 'golden-capybara': '🦫', 'skele-t-rex': '💀',
  duck: '🦆', goat: '🐐', puffin: '🐧', toucan: '🦜', fennec: '🦊', scorpion: '🦂',
  narwhal: '🐋', unicorn: '🦄'
};

/** Never returns undefined — unknown species still get a friendly glyph. */
export function speciesEmoji(slug: string | null | undefined): string {
  if (!slug) return '🥚';
  return EMOJI_BY_SLUG[slug] ?? BY_SLUG.get(slug)?.emoji ?? '🥚';
}

export function speciesInfo(slug: string | null | undefined): SpeciesInfo | null {
  if (!slug) return null;
  return BY_SLUG.get(slug) ?? null;
}

export function speciesName(slug: string | null | undefined, fallback = 'Mystery Pet'): string {
  return speciesInfo(slug)?.name ?? (slug ? slug.replace(/-/g, ' ') : fallback);
}

export const STARTER_COUNT = STARTERS.length;
