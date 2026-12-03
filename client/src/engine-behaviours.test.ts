import { beforeEach, expect, test } from 'bun:test';
import { PetBehaviour } from './engine/pet/behaviours';
let now: number;
let pet: PetBehaviour;
const needs = (overrides = {}) => ({ hunger: 80, happiness: 80, skeleton: false, ...overrides });
beforeEach(() => { now = 0; pet = new PetBehaviour(() => now, () => .8); });
test('starts idle', () => expect(pet.state).toBe('idle'));
test('idle eventually wanders', () => { now = 10000; expect(pet.step()).toBe('wander'); });
test('arriving stops wandering', () => { now = 10000; pet.step(); pet.arrived(); expect(pet.state).toBe('idle'); });
test('sitting is another idle choice', () => {
  const calm = new PetBehaviour(() => now, () => .1); now = 10000; expect(calm.step()).toBe('sit');
});
test('sit returns to idle', () => {
  const calm = new PetBehaviour(() => now, () => .1); now = 10000; calm.step(); now = 22000; expect(calm.step()).toBe('idle');
});
test('feeding plays eating then returns to idle', () => {
  pet.action('feed'); expect(pet.state).toBe('eat'); now = 1500; expect(pet.step()).toBe('idle');
});
test('play has a finite duration', () => {
  pet.action('play'); expect(pet.state).toBe('play'); now = 2000; expect(pet.step()).toBe('idle');
});
test('pet and celebration make the pet happy', () => {
  pet.action('pet'); expect(pet.state).toBe('happy'); pet.action('celebrate'); expect(pet.state).toBe('happy');
});
test('rubbing enters reaction and then settles', () => {
  pet.rub(); expect(pet.state).toBe('pet_react'); now = 2000; expect(pet.step()).toBe('idle');
});
test('held persists until dropped', () => {
  pet.hold(); now = 100000; expect(pet.step()).toBe('held'); pet.drop(); expect(pet.state).toBe('idle');
});
test('low hunger enters sad', () => { pet.update(needs({ hunger: 10 })); expect(pet.state).toBe('sad'); });
test('low happiness also enters sad', () => { pet.update(needs({ happiness: 10 })); expect(pet.state).toBe('sad'); });
test('improved needs restore idle', () => {
  pet.update(needs({ hunger: 10 })); pet.update(needs()); expect(pet.state).toBe('idle');
});
test('bedtime produces sleep and wake time ends it', () => {
  pet.update(needs({ bedtime: true })); expect(pet.step()).toBe('sleep');
  pet.update(needs({ bedtime: false })); expect(pet.step()).toBe('idle');
});
test('two taps wake a sleeping pet', () => {
  pet.update(needs({ bedtime: true })); pet.step();
  pet.action('pet'); expect(pet.state).toBe('sleep');
  now = 500; pet.action('pet'); expect(pet.state).toBe('happy');
});
test('two slow taps do not accidentally wake a sleeping pet', () => {
  pet.update(needs({ bedtime: true })); pet.step(); pet.action('pet');
  now = 1500; pet.action('pet'); expect(pet.state).toBe('sleep');
});
test('hungry inactivity can sleep after a full minute', () => {
  pet.update(needs({ hunger: 10 })); now = 59000; expect(pet.step()).toBe('sad');
  now = 60000; expect(pet.step()).toBe('sleep');
});
test('skeleton overrides care and cannot be visually revived without confirmed state', () => {
  pet.update(needs({ skeleton: true })); expect(pet.state).toBe('skeleton');
  pet.action('feed'); pet.rub(); pet.hold(); pet.action('revive'); expect(pet.state).toBe('skeleton');
});
test('confirmed revival transitions to happy', () => {
  pet.update(needs({ skeleton: true })); pet.update(needs({ skeleton: false })); expect(pet.state).toBe('happy');
});
test('a spin does not mutate needs or interrupt the care state', () => {
  pet.action('feed'); pet.action('spin'); expect(pet.state).toBe('eat');
});
