import {
  BoxGeometry, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry,
  Group, IcosahedronGeometry, Mesh, Shape, SphereGeometry, TorusGeometry,
  type BufferGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeToon } from '../materials';
import type { Outfit3D } from '../types';

const slotNames: Record<string, string> = {
  head: 'socket_head', hat: 'socket_head', face: 'socket_face', eyewear: 'socket_face',
  neck: 'socket_neck', body: 'socket_body', outfit: 'socket_body', back: 'socket_back',
  feet: 'socket_feet', aura: 'socket_aura', held: 'socket_hand_r'
};
export function outfitSocket(slot: string) {
  return Object.prototype.hasOwnProperty.call(slotNames, slot) ? slotNames[slot] : null;
}
export function createOutfit(item: Outfit3D) {
  const root = new Group();
  root.name = 'outfit:' + item.id;
  root.userData.outfitId = item.id;
  root.userData.slot = item.slot;
  const key = item.key.toLowerCase();
  const color = item.color && /^#[0-9a-f]{6}$/i.test(item.color) ? item.color : '#b29ad5';
  const materials = new Map<string, ReturnType<typeof makeToon>>();
  const mat = (value: string) => {
    if (!materials.has(value)) materials.set(value, makeToon(null, value));
    return materials.get(value)!;
  };
  const part = (geometry: BufferGeometry, value: string, x: number, y: number, z: number) => {
    const mesh = new Mesh(geometry, mat(value));
    mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh); return mesh;
  };
  const ball = (value: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const mesh = part(new SphereGeometry(1, 10, 6), value, x, y, z); mesh.scale.set(sx, sy, sz); return mesh;
  };
  const box = (value: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) =>
    part(new RoundedBoxGeometry(sx, sy, sz, 1, Math.min(.04, sx / 4, sy / 4, sz / 4)), value, x, y, z);
  const band = (value: string, radius: number, y: number, height = .05) =>
    part(new CylinderGeometry(radius, radius, height, 16), value, 0, y, 0);

  const slot = outfitSocket(item.slot);
  if (slot === 'socket_head') {
    if (key.includes('crown')) {
      band('#e7ba57', .37, .08, .16);
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5;
        part(new ConeGeometry(.095, .28, 5), '#f5d77b', Math.sin(a) * .3, .28, Math.cos(a) * .3);
      }
      ball('#b69bd9', 0, .12, .38, .065, .08, .025);
    } else if (key.includes('cheese')) {
      const shape = new Shape(); shape.moveTo(0, .4); shape.lineTo(-.43, -.28); shape.lineTo(.43, -.28); shape.closePath();
      const wedge = part(new ExtrudeGeometry(shape, { depth: .2, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 1, steps: 1 }), '#f5cb64', 0, .02, 0);
      wedge.rotation.x = -Math.PI / 2;
      for (const [x, z] of [[-.18, .1], [.12, .05], [0, -.18]]) ball('#d99e42', x, .245, z, .06, .012, .05);
    } else if (key.includes('wizard')) {
      band(color, .49, 0);
      part(new ConeGeometry(.35, .8, 12), color, 0, .4, 0);
      ball('#f7d777', -.15, .34, .22, .055, .075, .022);
    } else if (key.includes('chef')) {
      band('#fff5e6', .35, .13, .26);
      for (let i = -1; i <= 1; i++) ball('#fff8ed', i * .21, .38, 0, .24, .23, .27);
    } else if (key.includes('cowboy')) {
      const brim = band('#ba845f', .56, 0); brim.scale.z = .8;
      box('#c99b72', 0, .19, 0, .58, .38, .42);
      band('#80604e', .31, .1, .07).scale.z = .75;
    } else if (key.includes('disco')) {
      part(new IcosahedronGeometry(.37, 1), '#bbc5dc', 0, .28, 0);
      for (let i = 0; i < 3; i++) {
        const ring = part(new TorusGeometry(.375, .014, 4, 16), ['#c09cdb', '#9dd4d5', '#edc5d6'][i], 0, .28, 0);
        ring.rotation.y = i * Math.PI / 3;
      }
    } else if (key.includes('jelly')) {
      const dome = part(new SphereGeometry(.4, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#d9a6d5', 0, .12, 0);
      dome.material.transparent = true; dome.material.opacity = .8;
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        part(new CylinderGeometry(.025, .015, .2, 5), '#c190ca', Math.sin(a) * .32, 0, Math.cos(a) * .32);
      }
    } else {
      const helmet = part(new SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), key.includes('miner') ? '#efcd6b' : color, 0, .02, 0);
      helmet.scale.set(.43, .29, .39);
      if (key.includes('miner')) {
        ball('#77677e', 0, .13, .38, .15, .13, .06);
        ball('#fff2bc', 0, .13, .44, .11, .09, .025);
      } else box(color, 0, .035, -.4, .5, .045, .34);
    }
  } else if (slot === 'socket_face') {
    if (key.includes('blush')) {
      for (const side of [-1, 1]) ball(color, side * .34, -.14, .01, .09, .045, .02);
    } else {
      for (const side of [-1, 1]) {
        const lens = part(new TorusGeometry(.125, .024, 5, 14), '#51425e', side * .27, 0, .025);
        if (!key.includes('nerd')) {
          const glass = ball('#605775', side * .27, 0, .025, .12, .12, .013);
          glass.material.transparent = true; glass.material.opacity = .7;
        }
        box('#51425e', side * .4, 0, -.08, .03, .035, .22);
        lens.castShadow = false;
      }
      box('#51425e', 0, 0, .025, .28, .035, .025);
    }
  } else if (slot === 'socket_back') {
    if (key.includes('jetpack')) {
      box('#a0abc5', 0, -.12, -.1, .45, .55, .24);
      for (const side of [-1, 1]) {
        part(new CylinderGeometry(.13, .13, .56, 10), '#c1c8d8', side * .26, -.15, -.12);
        ball('#9b87bc', side * .26, .14, -.12, .13, .1, .13);
        part(new ConeGeometry(.09, .23, 8), '#f0bb7a', side * .26, -.53, -.12).rotation.z = Math.PI;
      }
    } else if (key.includes('wing')) {
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const feather = ball('#fff1dd', side * (.25 + i * .12), -.05 - i * .08, -.1, .13, .44 - i * .04, .07);
        feather.rotation.z = side * -.5;
      }
    } else {
      const shape = new Shape(); shape.moveTo(-.24, 0); shape.lineTo(.24, 0); shape.lineTo(.48, -.86); shape.quadraticCurveTo(0, -.74, -.48, -.86); shape.closePath();
      const cape = part(new ExtrudeGeometry(shape, { depth: .025, bevelEnabled: false, curveSegments: 5 }), color, 0, 0, -.12);
      cape.material.side = DoubleSide;
    }
  } else if (slot === 'socket_body') {
    ball(key.includes('lab') ? '#fff5e8' : color, 0, 0, 0, .59, .49, .48);
    if (key.includes('hoodie')) {
      part(new TorusGeometry(.33, .09, 6, 12), color, 0, .42, -.07).rotation.x = Math.PI / 2;
      box('#f5e7da', 0, -.1, .46, .23, .1, .035);
    } else if (key.includes('ninja')) box('#d2b5c4', 0, .02, .48, .64, .09, .04);
    else for (let i = 0; i < 3; i++) ball('#b3a6c2', 0, .2 - i * .13, .48, .025, .025, .025);
  } else if (slot === 'socket_feet') {
    for (const side of [-1, 1]) box('#bdc6de', side * .38, .02, .16, .37, .25, .46);
  } else if (slot === 'socket_neck') {
    part(new TorusGeometry(.3, .075, 6, 12), color, 0, 0, 0).rotation.x = Math.PI / 2;
    box(color, .17, -.2, .24, .12, .4, .07);
  } else if (slot === 'socket_hand_r') {
    box('#c0cbdc', 0, .22, .07, .07, .55, .045);
    box('#d8b97b', 0, -.06, .07, .28, .05, .08);
    box('#907793', 0, -.18, .07, .06, .24, .06);
  } else if (slot === 'socket_aura') {
    root.userData.aura = true;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      part(new IcosahedronGeometry(.055, 0), color, Math.sin(a) * .77, Math.cos(a * 2) * .45, Math.cos(a) * .7);
    }
  }
  return root;
}
