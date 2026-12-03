import { Box3, BoxGeometry, Group, Mesh, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { createRenderer, type RenderStats } from './renderer';
import { disposeObject } from './dispose';
import type { Quality } from './quality';
import { AssetStore } from './assets';
import { attachInput } from './input';
import { makeToon } from './materials';
import type { PetActor } from './pet/PetActor';
import type { PetView, PetAction, RayHit, Outfit3D } from './types';

export type EngineEvent = 'fps' | 'error' | 'pet:tapped' | 'pet:petted' | 'pet:moved' | 'pet:state';
export interface Engine {
  setQuality(quality: Quality): void;
  spin(): void;
  resetView(): void;
  stats(): RenderStats;
  showPetStage(options: { pets: PetView[]; focusPetId: string }): Promise<boolean>;
  updatePet(pet: PetView): void;
  playPetAction(petId: string, action: PetAction): void;
  raycast(point: { x: number; y: number }): RayHit;
  previewOutfit(targetId: string, loadout: Outfit3D[]): void;
  on(event: EngineEvent, callback: (payload: any) => void): () => void;
  dispose(): RenderStats;
}

/** No Preact, fetch, auth, balances, or API calls are permitted in this module. */
export function createEngine(canvas: HTMLCanvasElement): Engine {
  const listeners = new Map<EngineEvent, Set<(payload: any) => void>>();
  const emit = (event: EngineEvent, payload: any) => { for (const listener of listeners.get(event) ?? []) listener(payload); };
  const root = new Group();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let turn = 0;
  let actor: PetActor | null = null;
  let lastState = '';
  let revision = 0;
  let disposed = false;
  const assets = new AssetStore((message) => emit('error', { message }));
  const runtime = createRenderer(canvas, (_time, delta) => {
    if (actor) {
      actor.tick(delta, reducedMotion.matches);
      if (lastState !== actor.behaviour.state) {
        lastState = actor.behaviour.state;
        emit('pet:state', { petId: actor.pet.id, state: lastState });
      }
    } else root.rotation.y += delta * (turn > 0 ? 5 : reducedMotion.matches ? 0 : .28);
    turn = Math.max(0, turn - delta);
  }, (stats) => emit('fps', { ...stats, petState: actor?.behaviour.state, yaw: actor?.group.rotation.y }));
  const cube = new Mesh(new BoxGeometry(1.15, 1.15, 1.15, 2, 2, 2), makeToon(null, '#b8a3e8'));
  cube.position.y = .82;
  cube.rotation.z = .08;
  cube.castShadow = true;
  root.add(cube);
  runtime.scene.add(root);
  const raycaster = new Raycaster();
  const focus = new Vector3(0, .8, 0);
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  const fitPet = () => {
    if (!actor) return;
    const box = new Box3().setFromObject(actor.group);
    const size = box.getSize(new Vector3());
    focus.set(0, (box.min.y + box.max.y) / 2, 0);
    const angle = Math.tan(runtime.camera.fov * Math.PI / 360);
    const distance = Math.max(3.2, size.y / (2 * angle), size.x / (2 * angle * runtime.camera.aspect)) * 1.16;
    runtime.camera.position.copy(new Vector3(1.8, 1.1, 3.4).normalize().multiplyScalar(distance).add(focus));
    runtime.camera.lookAt(focus);
  };
  function setRay(point: { x: number; y: number }) {
    const box = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new Vector2(point.x / Math.max(1, box.width) * 2 - 1, -point.y / Math.max(1, box.height) * 2 + 1), runtime.camera);
  }
  function raycast(point: { x: number; y: number }): RayHit {
    setRay(point);
    for (const intersection of raycaster.intersectObjects(runtime.scene.children, true)) {
      if (intersection.object.userData.outline) continue;
      let object = intersection.object;
      while (object.parent && !object.userData.hit) object = object.parent;
      if (object.userData.hit && object.userData.hit !== 'none') return {
        hit: object.userData.hit, id: object.userData.id ?? null,
        point: { x: intersection.point.x, y: intersection.point.y, z: intersection.point.z }
      };
    }
    return { hit: 'none', id: null, point: null };
  }
  let draggingPet = false;
  let moved = false;
  let pinchStart = 0;
  let orbitStart: { yaw: number; elevation: number; y: number } | null = null;
  const releaseInput = () => {
    if (actor?.behaviour.state === 'held') {
      actor.drop();
      if (moved) emit('pet:moved', { petId: actor.pet.id, position: { x: actor.group.position.x, z: actor.group.position.z } });
    }
    draggingPet = moved = false;
    pinchStart = 0; orbitStart = null;
  };
  const detachInput = attachInput(canvas, (gesture) => {
    if (!actor) return;
    if (gesture.type === 'tap' && raycast(gesture.point).hit === 'pet') {
      actor.action('pet'); emit('pet:tapped', { petId: actor.pet.id });
    } else if (gesture.type === 'long-press' && raycast(gesture.point).hit === 'pet') {
      actor.hold(); draggingPet = true;
    } else if (gesture.type === 'drag-start') draggingPet = raycast(gesture.point).hit === 'pet';
    else if (gesture.type === 'drag' && draggingPet) {
      if (actor.behaviour.state === 'held') {
        setRay(gesture.point);
        const point = raycaster.ray.intersectPlane(ground, new Vector3());
        if (point) { actor.move(point); moved = true; }
      } else actor.rotate(gesture.delta.x);
    } else if (gesture.type === 'rub' && draggingPet) {
      actor.rub(); emit('pet:petted', { petId: actor.pet.id });
    } else if (gesture.type === 'pinch') {
      if (!pinchStart) pinchStart = runtime.camera.position.distanceTo(focus);
      const distance = Math.max(2.6, Math.min(8, pinchStart / Math.max(.2, gesture.scale)));
      runtime.camera.position.sub(focus).normalize().multiplyScalar(distance).add(focus);
      runtime.camera.lookAt(focus);
    } else if (gesture.type === 'rotate') {
      const relative = runtime.camera.position.clone().sub(focus);
      orbitStart ??= { yaw: Math.atan2(relative.x, relative.z), elevation: Math.asin(relative.y / relative.length()), y: gesture.point.y };
      const yaw = orbitStart.yaw + gesture.radians;
      const elevation = Math.max(-Math.PI / 5.15, Math.min(Math.PI / 5.15, orbitStart.elevation + (gesture.point.y - orbitStart.y) * .003));
      const distance = relative.length();
      runtime.camera.position.set(Math.sin(yaw) * Math.cos(elevation) * distance, Math.sin(elevation) * distance, Math.cos(yaw) * Math.cos(elevation) * distance).add(focus);
      runtime.camera.lookAt(focus);
    }
  }, releaseInput);
  return {
    setQuality: runtime.setQuality,
    stats: () => ({ ...runtime.stats(), petState: actor?.behaviour.state, yaw: actor?.group.rotation.y }),
    async showPetStage(options) {
      const pet = options.pets.find((pet) => pet.id === options.focusPetId) ?? options.pets[0];
      if (!pet || disposed) return false;
      if (actor?.pet.id === pet.id && actor.pet.model === pet.model) { if (actor.update(pet)) fitPet(); return !actor.asset.fallback; }
      const version = ++revision;
      const loaded = await assets.load(pet.model);
      if (disposed || version !== revision) { disposeObject(loaded.root); return false; }
      actor?.dispose();
      disposeObject(root);
      root.rotation.set(0, 0, 0);
      runtime.scene.add(root);
      const { PetActor } = await import('./pet/PetActor');
      actor = new PetActor(loaded, pet);
      root.add(actor.group);
      lastState = '';
      fitPet();
      runtime.setQuality(runtime.stats().quality);
      return !loaded.fallback;
    },
    updatePet(pet) { if (actor?.pet.id === pet.id && actor.update(pet)) fitPet(); },
    previewOutfit(targetId, loadout) { if (actor?.pet.id === targetId && actor.update({ ...actor.pet, loadout })) fitPet(); },
    playPetAction(petId, action) { if (actor?.pet.id === petId) actor.action(action); },
    raycast,
    spin() { if (actor) actor.action('spin'); else turn = 1.2; },
    resetView() {
      root.rotation.set(0, 0, 0);
      if (actor) { actor.group.rotation.set(0, 0, 0); actor.group.position.set(0, 0, 0); }
      fitPet();
    },
    on(event, callback) {
      if (disposed) return () => {};
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(callback);
      return () => { listeners.get(event)?.delete(callback); };
    },
    dispose() {
      if (disposed) return runtime.stats();
      disposed = true;
      revision++;
      detachInput();
      actor?.dispose();
      actor = null;
      assets.clear();
      disposeObject(root);
      const result = runtime.dispose();
      listeners.clear();
      return result;
    }
  };
}
