// Probe: does composePet render equipped items into the SVG?
import { composePet } from '../src/pet/compose';
import { getOutfit } from '../src/pet/outfits';

const cheese = getOutfit('acc_cheese_hat');
const shades = getOutfit('acc_sunglasses');
console.log('cheese art found:', Boolean(cheese), cheese?.slot);
console.log('shades art found:', Boolean(shades), shades?.slot);

const equipped = [
  { slug: 'acc_cheese_hat', slot: 'hat', svgKey: 'acc_cheese_hat' },
  { slug: 'acc_sunglasses', slot: 'eyewear', svgKey: 'acc_sunglasses' }
];

const composed = composePet({
  speciesSlug: 'capybara',
  stage: 'adult',
  mood: 'idle',
  equipped,
  houseSlug: null,
  showHouse: true,
  shadow: true
});

const svg = composed.svg;
console.log('svg length:', svg.length);
console.log('has kc-outfit-hat:', svg.includes('kc-outfit-hat'));
console.log('has kc-outfit-eyewear:', svg.includes('kc-outfit-eyewear'));
console.log('has data-item=acc_cheese_hat:', svg.includes('data-item="acc_cheese_hat"'));
console.log('has data-item=acc_sunglasses:', svg.includes('data-item="acc_sunglasses"'));
console.log('has kc-room:', svg.includes('kc-room'));

// bare pet (no equipped)
const bare = composePet({ speciesSlug: 'capybara', stage: 'adult', equipped: [] });
console.log('bare has hat:', bare.svg.includes('kc-outfit-hat'));

// wobbly avatar species with the same items
const wobbly = composePet({
  speciesSlug: 'wobbly-avatar',
  stage: 'adult',
  equipped,
  showHouse: true
});
console.log('wobbly svg has hat:', wobbly.svg.includes('kc-outfit-hat'), 'eyewear:', wobbly.svg.includes('kc-outfit-eyewear'));

// house equipped
const housed = composePet({ speciesSlug: 'capybara', stage: 'adult', equipped: [], houseSlug: 'house_castle', showHouse: true, shadow: true });
console.log('housed has kc-room content:', housed.svg.includes('kc-room'), 'len>', 1000, housed.svg.length > 1000);
