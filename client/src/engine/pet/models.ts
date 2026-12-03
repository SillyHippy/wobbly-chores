import {
  AnimationClip, BufferGeometry, Color, ConeGeometry, Float32BufferAttribute,
  Group, Mesh, MeshStandardMaterial, Quaternion, QuaternionKeyframeTrack,
  SphereGeometry, Vector3, VectorKeyframeTrack
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const modelKeys = ['capybara', 'axolotl', 'cat', 'corgi', 'frog', 'trex', 'penguin', 'dragon'] as const;
export type ModelKey = typeof modelKeys[number];
export const requiredSockets = [
  'socket_head', 'socket_face', 'socket_neck', 'socket_back', 'socket_body',
  'socket_hand_r', 'socket_feet', 'socket_aura', 'socket_bubble', 'socket_eyes'
];
export const requiredClips = ['idle', 'walk', 'run', 'sit', 'sleep', 'eat', 'happy', 'pet_react', 'play', 'sad', 'wave'];
const palette: Record<ModelKey, [string, string, string]> = {
  capybara: ['#c89b71', '#e3bf93', '#9b7458'],
  axolotl: ['#f1b3c8', '#ffdeeb', '#e88cac'],
  cat: ['#c0b1dc', '#f5e4db', '#9b88c4'],
  corgi: ['#e3ad6b', '#fff1d5', '#c68b50'],
  frog: ['#a6ce88', '#e9ecb4', '#7cb174'],
  trex: ['#88bca1', '#e4e8b1', '#649d86'],
  penguin: ['#7986ae', '#fff5dc', '#f4b579'],
  dragon: ['#9ccbc1', '#e9d8b2', '#b8a3dd']
};
type XYZ = [number, number, number];

/** Original procedural toy models. Exported GLBs, not SVGs or billboard images. */
export function buildPetModel(kind: ModelKey) {
  const root = new Group(); root.name = 'PetRig';
  const torso = new Group(); torso.name = 'Torso'; root.add(torso);
  const head = new Group(); head.name = 'Head'; head.position.set(0, 1.38, .12); torso.add(head);
  const material = new MeshStandardMaterial({ color: '#fff', vertexColors: true, roughness: .8 });
  const [coat, cream, accent] = palette[kind];
  const paint = (geometry: BufferGeometry, color: string) => {
    const c = new Color(color), values = [];
    for (let i = 0; i < geometry.getAttribute('position').count; i++) values.push(c.r, c.g, c.b);
    geometry.setAttribute('color', new Float32BufferAttribute(values, 3));
    return geometry;
  };
  function part(parent: Group, name: string, color: string, at: XYZ, scale: XYZ, shape: 'ball' | 'box' | 'cone' = 'ball') {
    const geometry = shape === 'box' ? new RoundedBoxGeometry(1, 1, 1, 2, .16)
      : shape === 'cone' ? new ConeGeometry(1, 1, 10) : new SphereGeometry(1, 12, 8);
    const mesh = new Mesh(paint(geometry, color), material);
    mesh.name = name; mesh.position.set(...at); mesh.scale.set(...scale);
    if (color === coat) mesh.userData.coat = true;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  part(torso, 'Body', coat, [0, .77, 0], [.56, .65, .45]);
  part(torso, 'Belly', cream, [0, .78, .37], [.39, .43, .15]);
  part(head, 'HeadShape', coat, [0, 0, 0], kind === 'capybara' ? [.94, .74, .82] : [.48, .39, .4], kind === 'capybara' ? 'box' : 'ball');
  const muzzleColor = kind === 'frog' || kind === 'axolotl' ? coat : cream;
  part(head, 'Muzzle', muzzleColor, [0, -.13, .35], [.33, .2, .19]);
  for (const side of [-1, 1]) {
    const eye = new Group(); eye.name = side < 0 ? 'Eye_left' : 'Eye_right';
    eye.position.set(side * .265, .035, kind === 'capybara' ? .43 : .34); head.add(eye);
    part(eye, 'Eye', '#3b2e3a', [0, 0, 0], [.071, .094, .043]);
    part(eye, 'EyeSparkle', '#fffaf2', [-.018, .032, .036], [.021, .026, .013]);
    part(head, 'Cheek', '#e8a4aa', [side * .33, -.09, kind === 'capybara' ? .425 : .36], [.065, .032, .015]);
    part(head, 'Nostril', '#70504d', [side * .064, -.125, .527], [.025, .016, .014]);
    part(torso, side < 0 ? 'leg_fl' : 'leg_fr', accent, [side * .32, .16, .28], [.17, .15, .22]);
    part(torso, side < 0 ? 'leg_bl' : 'leg_br', accent, [side * .35, .16, -.28], [.16, .14, .2]);
    if (kind === 'capybara' || kind === 'cat' || kind === 'corgi' || kind === 'dragon') {
      const tall = kind === 'cat' || kind === 'corgi';
      part(head, 'Ear', coat, [side * .33, tall ? .34 : .3, -.04], tall ? [.14, .37, .14] : [.13, .13, .09], tall ? 'cone' : 'ball');
      part(head, 'EarInside', cream, [side * .33, tall ? .37 : .3, .045], tall ? [.072, .20, .04] : [.075, .075, .025], tall ? 'cone' : 'ball');
    }
    if (kind === 'axolotl') {
      for (let i = 0; i < 3; i++) {
        const gill = part(head, 'Gill', accent, [side * (.46 + i * .025), .15 - i * .16, 0], [.24, .055, .055]);
        gill.rotation.z = side * (.45 - i * .45);
        part(head, 'GillTip', '#d87d9f', [side * (.65 + i * .02), .22 - i * .22, 0], [.075, .08, .04]);
      }
    }
    if (kind === 'frog') part(head, 'EyeBump', coat, [side * .29, .23, .12], [.22, .23, .23]);
    if (kind === 'penguin') {
      const flipper = part(torso, 'Flipper', coat, [side * .5, .77, -.02], [.13, .4, .16]);
      flipper.rotation.z = side * .24;
    }
    if (kind === 'trex') {
      const arm = part(torso, 'TinyArm', coat, [side * .43, .84, .27], [.09, .17, .1]);
      arm.rotation.x = -.5;
    }
    if (kind === 'dragon') {
      part(head, 'Horn', cream, [side * .25, .42, -.1], [.09, .28, .09], 'cone');
      const wing = new Group(); wing.name = side < 0 ? 'wing_left' : 'wing_right';
      wing.position.set(side * .34, 1, -.23); torso.add(wing);
      const shape = new BufferGeometry();
      const vertices = [0, 0, 0, side * .65, .44, -.04, side * .52, -.3, -.02, 0, 0, 0, side * .52, -.3, -.02, side * .65, .44, -.04];
      shape.setAttribute('position', new Float32BufferAttribute(vertices, 3)); shape.computeVertexNormals();
      const membrane = new Mesh(paint(shape, accent), material); membrane.name = 'WingMembrane'; wing.add(membrane);
      const spar = part(wing, 'WingSpar', coat, [side * .3, .18, -.04], [.055, .43, .055]);
      spar.rotation.z = side * -.85;
    }
  }
  if (kind === 'penguin') {
    part(head, 'FacePatch', cream, [0, -.055, .27], [.37, .29, .12]);
    // Keep eyes and highlights in front of the face patch.
    for (const name of ['Eye_left', 'Eye_right']) head.getObjectByName(name)!.position.z = .38;
    const beak = part(head, 'Beak', accent, [0, -.13, .46], [.12, .25, .1], 'cone');
    beak.rotation.x = Math.PI / 2;
  }
  if (kind === 'cat' || kind === 'corgi' || kind === 'trex' || kind === 'dragon' || kind === 'axolotl') {
    const tail = part(torso, 'Tail', coat, [0, .47, -.54], [.16, .65, .16], kind === 'corgi' ? 'ball' : 'cone');
    tail.rotation.x = -1.1;
    if (kind === 'corgi') tail.scale.set(.16, .2, .16);
  }
  // A tiny smile is modeled geometry, so it remains visible from oblique angles.
  part(head, 'Smile', '#805b57', [0, -.245, .50], [.08, .012, .012]);
  const socket = (parent: Group, name: string, position: XYZ, size = 1) => {
    const node = new Group(); node.name = name; node.position.set(...position); node.scale.setScalar(size); parent.add(node);
  };
  socket(head, 'socket_head', [0, .34, 0], .8);
  socket(head, 'socket_face', [0, .04, kind === 'capybara' ? .48 : .4], .95);
  socket(torso, 'socket_neck', [0, 1.09, .23], .7);
  socket(torso, 'socket_back', [0, .95, -.4], .8);
  socket(torso, 'socket_body', [0, .76, 0], 1);
  socket(head, 'socket_hand_r', [.28, -.2, .42], .65);
  socket(root, 'socket_feet', [0, .14, .12], .8);
  socket(root, 'socket_aura', [0, .7, 0]);
  socket(head, 'socket_bubble', [0, .65, 0]);
  socket(head, 'socket_eyes', [0, .04, .4], .8);

  const animations = requiredClips.map((name) => {
    const duration = name === 'idle' || name === 'sleep' ? 3 : name === 'walk' ? .8 : 1.2;
    const times = [0, duration / 2, duration];
    const bounce = name === 'happy' ? .3 : name === 'run' || name === 'play' ? .14 : name === 'walk' ? .04 : 0;
    const tracks: (VectorKeyframeTrack | QuaternionKeyframeTrack)[] = [
      new VectorKeyframeTrack('Torso.position', times, [0, 0, 0, 0, bounce, 0, 0, 0, 0]),
      new VectorKeyframeTrack('Torso.scale', times, name === 'sit' || name === 'sad'
        ? [1, .9, 1.05, 1.01, .91, 1.05, 1, .9, 1.05] : [1, 1, 1, 1.01, 1.02, 1.01, 1, 1, 1])
    ];
    const rotate = (node: string, axis: Vector3, angles: number[]) => {
      const values = angles.flatMap((angle) => new Quaternion().setFromAxisAngle(axis, angle).toArray());
      tracks.push(new QuaternionKeyframeTrack(node + '.quaternion', times, values));
    };
    rotate('Head', new Vector3(1, 0, 0), name === 'eat' ? [0, .28, 0] : name === 'sad' ? [.12, .16, .12] : [-.015, .015, -.015]);
    if (name === 'walk' || name === 'run') {
      for (const [index, leg] of ['leg_fl', 'leg_fr', 'leg_bl', 'leg_br'].entries()) {
        const s = index === 0 || index === 3 ? 1 : -1;
        rotate(leg, new Vector3(1, 0, 0), [.28 * s, -.28 * s, .28 * s]);
      }
    }
    if (name === 'pet_react' || name === 'play') rotate('Head', new Vector3(0, 0, 1), [-.1, .1, -.1]);
    if (name === 'sleep') rotate('Torso', new Vector3(0, 0, 1), [.13, .14, .13]);
    if (name === 'wave') rotate('leg_fr', new Vector3(0, 0, 1), [-.7, -.3, -.7]);
    if (kind === 'dragon') {
      rotate('wing_left', new Vector3(0, 1, 0), [-.15, .25, -.15]);
      rotate('wing_right', new Vector3(0, 1, 0), [.15, -.25, .15]);
    }
    return new AnimationClip(name, duration, tracks);
  });
  return { root, animations };
}
