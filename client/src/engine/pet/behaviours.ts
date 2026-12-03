export type Behaviour = 'idle' | 'wander' | 'sit' | 'sleep' | 'eat' | 'happy' | 'pet_react' | 'play' | 'held' | 'sad' | 'skeleton';
export type PetAction = 'pet' | 'play' | 'feed' | 'spin' | 'celebrate' | 'evolve' | 'revive';
export interface PetNeeds { hunger: number; happiness: number; skeleton: boolean; bedtime?: boolean }

export class PetBehaviour {
  state: Behaviour = 'idle';
  private until = 0;
  private lastInteraction: number;
  private lastWakeTap = -Infinity;
  private bedtimeSleep = false;
  private needs: PetNeeds = { hunger: 80, happiness: 80, skeleton: false };
  constructor(private clock: () => number, private random: () => number = Math.random) {
    this.lastInteraction = clock();
    this.enter('idle');
  }
  private enter(state: Behaviour) {
    this.state = state;
    const duration: Partial<Record<Behaviour, number>> = {
      idle: 4000 + this.random() * 6000, wander: 5000, sit: 5000 + this.random() * 7000,
      eat: 1400, happy: 1200, pet_react: 1800, play: 1800
    };
    this.until = this.clock() + (duration[state] ?? Infinity);
  }
  update(needs: PetNeeds) {
    this.needs = needs;
    if (needs.skeleton) { if (this.state !== 'skeleton') this.enter('skeleton'); return; }
    if (this.state === 'skeleton') { this.enter('happy'); return; }
    const low = needs.hunger < 15 || needs.happiness < 20;
    if (low && ['idle', 'wander', 'sit'].includes(this.state)) this.enter('sad');
    else if (!low && this.state === 'sad') this.enter('idle');
  }
  step() {
    if (this.state === 'skeleton' || this.state === 'held') return this.state;
    if (this.state === 'sleep' && this.bedtimeSleep && !this.needs.bedtime) { this.bedtimeSleep = false; this.enter('idle'); }
    if (['idle', 'sad', 'sit'].includes(this.state)
      && (this.needs.bedtime || (this.needs.hunger < 15 && this.clock() - this.lastInteraction >= 60000))) {
      this.bedtimeSleep = Boolean(this.needs.bedtime);
      this.enter('sleep');
    } else if (this.clock() >= this.until) {
      if (this.state === 'idle') this.enter(this.random() < .4 ? 'sit' : 'wander');
      else this.enter(this.needs.hunger < 15 || this.needs.happiness < 20 ? 'sad' : 'idle');
    }
    return this.state;
  }
  action(action: PetAction) {
    const now = this.clock();
    this.lastInteraction = now;
    if (action === 'spin') return;
    if (this.needs.skeleton) return;
    if (this.state === 'sleep' && action === 'pet') {
      if (now - this.lastWakeTap <= 1000) { this.lastWakeTap = -Infinity; this.enter('happy'); }
      else this.lastWakeTap = now;
      return;
    }
    this.enter(action === 'feed' ? 'eat' : action === 'play' ? 'play' : 'happy');
  }
  rub() { this.lastInteraction = this.clock(); if (!this.needs.skeleton) this.enter('pet_react'); }
  hold() { this.lastInteraction = this.clock(); if (!this.needs.skeleton) this.enter('held'); }
  drop() { if (this.state === 'held') this.enter('idle'); }
  arrived() { if (this.state === 'wander') this.enter('idle'); }
}
