import { expect, test } from 'bun:test';
import { Box3, Mesh, Vector3 } from 'three';
import { buildPetModel } from './engine/pet/models';
import { PetActor } from './engine/pet/PetActor';
import { createOutfit, outfitSocket } from './engine/pet/outfits';
import { disposeObject } from './engine/dispose';
import type { Outfit3D, PetView } from './engine/types';
const pet: PetView = { id: 'fixture', name: 'Buddy', model: 'capybara', stage: 'adult', hunger: 80, happiness: 80 };
const hat: Outfit3D = { id: 'hat', key: 'acc_crown', slot: 'head' };
const glasses: Outfit3D = { id: 'glasses', key: 'acc_nerd_glasses', slot: 'face' };
const cape: Outfit3D = { id: 'cape', key: 'acc_cape', slot: 'back' };
function actor(loadout = [hat, glasses, cape]) {
  const model = buildPetModel('capybara');
  return new PetActor({ root: model.root, animations: model.animations, fallback: false }, { ...pet, loadout });
}
const mounted = (pet: PetActor, socket: string) => pet.asset.root.getObjectByName(socket)!.children;
test('hat, glasses and cape mount simultaneously on their own sockets', () => {
  const p = actor();
  expect(mounted(p, 'socket_head')[0].userData.outfitId).toBe('hat');
  expect(mounted(p, 'socket_face')[0].userData.outfitId).toBe('glasses');
  expect(mounted(p, 'socket_back')[0].userData.outfitId).toBe('cape');
  p.dispose();
});
test('changing only the hat preserves the exact glasses and cape objects', () => {
  const p = actor(), face = mounted(p, 'socket_face')[0], back = mounted(p, 'socket_back')[0];
  p.update({ ...pet, loadout: [{ ...hat, id: 'cap', key: 'acc_cap' }, glasses, cape] });
  expect(mounted(p, 'socket_face')[0]).toBe(face);
  expect(mounted(p, 'socket_back')[0]).toBe(back);
  expect(mounted(p, 'socket_head')[0].userData.outfitId).toBe('cap');
  p.dispose();
});
test('stat and tab-prop updates do not rebuild the outfit stack', () => {
  const p = actor(), head = mounted(p, 'socket_head')[0];
  p.update({ ...pet, hunger: 90, loadout: [{ ...hat }, { ...glasses }, { ...cape }] });
  expect(mounted(p, 'socket_head')[0]).toBe(head);
  p.dispose();
});
test('removing one item does not remove items on other slots', () => {
  const p = actor();
  p.update({ ...pet, loadout: [glasses, cape] });
  expect(mounted(p, 'socket_head')).toHaveLength(0);
  expect(mounted(p, 'socket_face')).toHaveLength(1);
  p.dispose();
});
test('slot aliases do not create two hats, prototype names are rejected', () => {
  expect(outfitSocket('__proto__')).toBeNull();
  const p = actor([hat, { id: 'new-hat', key: 'acc_wizard', slot: 'hat' }]);
  expect(mounted(p, 'socket_head')).toHaveLength(1);
  expect(mounted(p, 'socket_head')[0].userData.outfitId).toBe('new-hat');
  p.dispose();
});
test('distinct hat models satisfy the outfit triangle budget', () => {
  const signatures = new Set<string>();
  for (const key of ['cap', 'cowboy', 'crown', 'wizard', 'chef_hat', 'miner_hat', 'cheese_hat', 'disco_hat', 'jelly_hat']) {
    const model = createOutfit({ id: key, key: 'acc_' + key, slot: 'head' });
    let triangles = 0;
    model.traverse((node) => {
      const mesh = node as Mesh;
      if (mesh.isMesh) triangles += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
    });
    expect(triangles).toBeLessThanOrEqual(1500);
    const size = new Box3().setFromObject(model).getSize(new Vector3());
    signatures.add([triangles, size.x.toFixed(3), size.y.toFixed(3), size.z.toFixed(3)].join(','));
    disposeObject(model);
  }
  expect(signatures.size).toBe(9);
});
test('the capybara eyes are in front of its box-shaped face', () => {
  const { root } = buildPetModel('capybara');
  expect(root.getObjectByName('Eye_left')!.position.z).toBeGreaterThan(.41);
  expect(root.getObjectByName('Eye_right')!.position.z).toBeGreaterThan(.41);
  disposeObject(root);
});
