import { AnimationMixer, Color, Group, LoopOnce, LoopRepeat, Mesh, Vector3, type AnimationAction } from 'three';
import type { LoadedAsset } from '../assets';
import { disposeObject } from '../dispose';
import { modelEntry } from '../manifest';
import type { PetView, PetAction, Outfit3D } from '../types';
import { PetBehaviour, type Behaviour } from './behaviours';
import { createOutfit, outfitSocket } from './outfits';
import { createSkeleton } from './skeleton';

const clipFor: Record<Behaviour, string> = {
  idle: 'idle', wander: 'walk', sit: 'sit', sleep: 'sleep', eat: 'eat', happy: 'happy',
  pet_react: 'pet_react', play: 'play', held: 'idle', sad: 'sad', skeleton: 'idle'
};
export class PetActor {
  readonly group = new Group();
  readonly behaviour: PetBehaviour;
  private mixer: AnimationMixer;
  private actions = new Map<string, AnimationAction>();
  private current: Behaviour | null = null;
  private currentAction?: AnimationAction;
  private time = 0;
  private spinTime = -1;
  private spinStart = 0;
  private interactionAt = -Infinity;
  private yawVelocity = 0;
  private target = new Vector3();
  private eyes: Group[];
  private blinkAt = 3;
  private worn = new Map<string, { signature: string; object: Group }>();
  private baseColors = new Map<Mesh, Float32Array>();
  private skeleton: Group | null = null;
  constructor(readonly asset: LoadedAsset, public pet: PetView) {
    this.group.name = pet.id;
    this.group.userData.hit = 'pet'; this.group.userData.id = pet.id;
    this.group.add(asset.root);
    this.mixer = new AnimationMixer(asset.root);
    for (const clip of asset.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.behaviour = new PetBehaviour(() => this.time * 1000);
    this.eyes = ['Eye_left', 'Eye_right'].map((name) => asset.root.getObjectByName(name)).filter(Boolean) as Group[];
    asset.root.traverse((node) => {
      const mesh = node as Mesh, colors = mesh.geometry?.getAttribute('color');
      if (!mesh.userData.coat || !colors) return;
      const original = new Float32Array(colors.count * 3);
      for (let i = 0; i < colors.count; i++) { original[i * 3] = colors.getX(i); original[i * 3 + 1] = colors.getY(i); original[i * 3 + 2] = colors.getZ(i); }
      this.baseColors.set(mesh, original);
    });
    this.update(pet);
  }
  update(pet: PetView) {
    const stageChanged = this.pet.stage !== pet.stage;
    this.pet = pet;
    this.group.scale.setScalar(modelEntry(pet.model)?.stageScale[pet.stage] ?? 1);
    this.behaviour.update({ hunger: pet.hunger, happiness: pet.happiness, skeleton: Boolean(pet.skeleton), bedtime: pet.bedtime });
    if (pet.skeleton && !this.skeleton) { this.skeleton = createSkeleton(); this.group.add(this.skeleton); }
    this.asset.root.visible = !pet.skeleton;
    if (this.skeleton) this.skeleton.visible = Boolean(pet.skeleton);
    const changed = this.setLoadout(pet.loadout ?? []);
    const tint = pet.tint ?? pet.loadout?.find((item) => item.slot === 'skin')?.color;
    const color = tint && /^#[0-9a-f]{6}$/i.test(tint) ? new Color(tint) : null;
    for (const [mesh, original] of this.baseColors) {
      const attribute = mesh.geometry.getAttribute('color');
      for (let i = 0; i < attribute.count; i++) attribute.setXYZ(i, color?.r ?? original[i * 3], color?.g ?? original[i * 3 + 1], color?.b ?? original[i * 3 + 2]);
      attribute.needsUpdate = true;
    }
    return stageChanged || changed;
  }
  setLoadout(items: Outfit3D[]) {
    const desired = new Map<string, Outfit3D>();
    for (const item of items) { const socket = outfitSocket(item.slot); if (socket) desired.set(socket, item); }
    let changed = false;
    for (const [slot, old] of this.worn) {
      const item = desired.get(slot);
      const signature = item ? JSON.stringify([item.id, item.key, item.color]) : '';
      if (old.signature !== signature) { disposeObject(old.object); this.worn.delete(slot); changed = true; }
    }
    for (const [slot, item] of desired) {
      if (this.worn.has(slot)) continue;
      const anchor = this.asset.root.getObjectByName(slot);
      if (!anchor) continue;
      const object = createOutfit(item);
      anchor.add(object);
      this.worn.set(slot, { signature: JSON.stringify([item.id, item.key, item.color]), object });
      changed = true;
    }
    return changed;
  }
  action(action: PetAction) {
    this.interactionAt = this.time;
    if (action === 'spin') { this.spinTime = 0; this.spinStart = this.group.rotation.y; }
    else this.behaviour.action(action);
  }
  rotate(pixels: number) {
    this.interactionAt = this.time;
    const delta = pixels * Math.PI / 300;
    this.group.rotation.y += delta;
    this.yawVelocity = delta * 30;
  }
  rub() { this.interactionAt = this.time; this.behaviour.rub(); }
  hold() { this.interactionAt = this.time; this.yawVelocity = 0; this.behaviour.hold(); }
  move(point: { x: number; z: number }) {
    this.group.position.x = Math.max(-.7, Math.min(.7, point.x));
    this.group.position.z = Math.max(-.5, Math.min(.5, point.z));
  }
  drop() { this.behaviour.drop(); }
  tick(delta: number, reducedMotion: boolean) {
    this.time += delta;
    const state = this.behaviour.step();
    if (state !== this.current) {
      if (state === 'wander') this.target.set((Math.random() - .5) * 1.1, 0, (Math.random() - .5) * .7);
      const action = this.actions.get(clipFor[state]) ?? this.actions.get('idle');
      if (action) {
        action.reset();
        const once = ['eat', 'happy', 'play'].includes(state);
        action.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
        action.clampWhenFinished = once;
        action.play();
        if (this.currentAction && action !== this.currentAction) this.currentAction.crossFadeTo(action, .25, true);
        this.currentAction = action;
      }
      this.current = state;
    }
    if (!reducedMotion && state !== 'skeleton') this.mixer.update(delta);
    if (!reducedMotion) for (const item of this.worn.values()) if (item.object.userData.aura) item.object.rotation.y += delta * .4;
    if (!reducedMotion && state === 'wander') {
      const direction = this.target.clone().sub(this.group.position); direction.y = 0;
      if (direction.length() < .035) this.behaviour.arrived();
      else {
        this.group.rotation.y = Math.atan2(direction.x, direction.z);
        this.group.position.addScaledVector(direction.normalize(), Math.min(delta * .4, this.target.distanceTo(this.group.position)));
      }
    }
    if (this.spinTime >= 0) {
      this.spinTime += delta;
      const t = Math.min(1, this.spinTime / .9);
      this.group.rotation.y = this.spinStart + Math.PI * 2 * (1 - Math.pow(1 - t, 3));
      this.group.position.y = reducedMotion ? 0 : Math.sin(t * Math.PI) * .16;
      if (t === 1) { this.spinTime = -1; this.group.rotation.y %= Math.PI * 2; this.group.position.y = 0; }
    } else if (state !== 'wander' && state !== 'held') {
      if (this.time - this.interactionAt < 4) {
        this.group.rotation.y += this.yawVelocity * delta;
        this.yawVelocity *= Math.pow(.92, delta * 60);
      } else this.group.rotation.y *= Math.exp(-delta * 5);
    }
    const blinkAge = this.time - this.blinkAt;
    const closed = state === 'sleep' || (blinkAge >= 0 && blinkAge < .13);
    for (const eye of this.eyes) eye.scale.y = closed ? .08 : 1;
    if (blinkAge >= .13) this.blinkAt = this.time + 2 + Math.random() * 4;
  }
  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.asset.root);
    this.actions.clear();
    this.worn.clear();
    this.baseColors.clear();
    disposeObject(this.group);
  }
}
