import type { Document } from '@gltf-transform/core';
export type AssetKind = 'pet' | 'outfit' | 'furniture';
export const sockets = ['socket_head', 'socket_face', 'socket_neck', 'socket_back', 'socket_body', 'socket_hand_r', 'socket_feet', 'socket_aura', 'socket_bubble', 'socket_eyes'];
export const clips = ['idle', 'walk', 'run', 'sit', 'sleep', 'eat', 'happy', 'pet_react', 'play', 'sad', 'wave'];
export function validateAsset(document: Document, options: { kind: AssetKind; bytes: number; licensed: boolean }) {
  const root = document.getRoot();
  const nodes = new Set(root.listNodes().map((node) => node.getName()));
  const animations = new Set(root.listAnimations().map((animation) => animation.getName()));
  let triangles = 0;
  for (const node of root.listNodes()) for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    const count = (primitive.getIndices() ?? primitive.getAttribute('POSITION'))?.getCount() ?? 0;
    if (primitive.getMode() === 4) triangles += count / 3;
    else if (primitive.getMode() === 5 || primitive.getMode() === 6) triangles += Math.max(0, count - 2);
  }
  const errors: string[] = [];
  const maxTriangles = { pet: 8000, outfit: 1500, furniture: 3000 }[options.kind];
  const maxBytes = { pet: 1.2 * 1024 * 1024, outfit: 200 * 1024, furniture: 300 * 1024 }[options.kind];
  if (!triangles) errors.push('no renderable triangles');
  if (triangles > maxTriangles) errors.push(`triangle budget exceeded: ${triangles} > ${maxTriangles}`);
  if (options.bytes > maxBytes) errors.push(`file size budget exceeded: ${options.bytes} bytes`);
  if (!options.licensed) errors.push('missing ASSETS-LICENSES.md entry');
  if (options.kind === 'pet') {
    for (const name of sockets) if (!nodes.has(name)) errors.push('missing ' + name);
    for (const name of clips) if (!animations.has(name)) errors.push('missing clip ' + name);
    if (root.listMaterials().length > 1) errors.push('pet uses more than one material');
    if (root.listTextures().length > 1) errors.push('pet uses more than one texture');
  }
  return { triangles, errors, materials: root.listMaterials().length, textures: root.listTextures().length };
}
