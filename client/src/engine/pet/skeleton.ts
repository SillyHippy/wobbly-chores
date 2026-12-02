import { BoxGeometry, CylinderGeometry, Group, Mesh, SphereGeometry, TorusGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeToon } from '../materials';

/** A single friendly 3D skeleton, deliberately identical for every species. */
export function createSkeleton() {
  const root = new Group(); root.name = 'SharedSkeleton';
  const bone = makeToon(null, '#f5e8ce'), ink = makeToon(null, '#6c5b73');
  const skull = new Mesh(new RoundedBoxGeometry(.86, .66, .64, 2, .18), bone);
  skull.position.set(0, 1.38, 0); root.add(skull);
  const spine = new Mesh(new CylinderGeometry(.06, .06, .85, 8), bone);
  spine.position.y = .69; root.add(spine);
  for (const side of [-1, 1]) {
    for (const tilt of [-1, 1]) {
      const eye = new Mesh(new BoxGeometry(.18, .035, .025), ink);
      eye.position.set(side * .23, 1.41, .333); eye.rotation.z = tilt * Math.PI / 4; root.add(eye);
    }
    for (const z of [-.22, .22]) {
      const paw = new Mesh(new SphereGeometry(1, 10, 6), bone);
      paw.scale.set(.13, .12, .18); paw.position.set(side * .28, .12, z); root.add(paw);
    }
  }
  for (let i = 0; i < 4; i++) {
    const rib = new Mesh(new TorusGeometry(.3 - i * .025, .035, 5, 14), bone);
    rib.rotation.x = Math.PI / 2; rib.scale.y = .8; rib.position.y = .45 + i * .15; root.add(rib);
  }
  const smile = new Mesh(new TorusGeometry(.09, .014, 4, 10, Math.PI), ink);
  smile.rotation.z = Math.PI; smile.position.set(0, 1.24, .334); root.add(smile);
  root.traverse((node) => { const mesh = node as Mesh; if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true; });
  return root;
}
