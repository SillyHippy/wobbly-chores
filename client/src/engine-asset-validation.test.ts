import { expect, test } from 'bun:test';
import { Document, NodeIO } from '@gltf-transform/core';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { clips, sockets, validateAsset } from '../scripts/asset-rules';

function triangle() {
  const document = new Document();
  const buffer = document.createBuffer();
  const position = document.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buffer);
  const primitive = document.createPrimitive().setAttribute('POSITION', position);
  const node = document.createNode().setMesh(document.createMesh().addPrimitive(primitive));
  document.createScene().addChild(node);
  return document;
}
test('a file without sockets fails with the specified socket name', () => {
  expect(validateAsset(triangle(), { kind: 'pet', bytes: 200, licensed: true }).errors).toContain('missing socket_head');
});
test('unlicensed files and oversized files are rejected', () => {
  const result = validateAsset(triangle(), { kind: 'furniture', bytes: 400000, licensed: false });
  expect(result.errors).toContain('missing ASSETS-LICENSES.md entry');
  expect(result.errors.some((error) => error.includes('file size'))).toBe(true);
});
test('outfit validation does not require pet clips or sockets', () => {
  expect(validateAsset(triangle(), { kind: 'outfit', bytes: 200, licensed: true }).errors).toEqual([]);
});
test('all eight exported pet models satisfy geometry, animation, sockets and provenance', async () => {
  const license = readFileSync(resolve(import.meta.dir, '../../ASSETS-LICENSES.md'), 'utf8');
  for (const key of ['capybara', 'axolotl', 'cat', 'corgi', 'frog', 'trex', 'penguin', 'dragon']) {
    const file = resolve(import.meta.dir, `../public/assets/3d/pets/${key}.glb`);
    const document = await new NodeIO().read(file);
    expect(validateAsset(document, { kind: 'pet', bytes: statSync(file).size, licensed: license.includes('| ' + key + '.glb |') }).errors).toEqual([]);
    expect(document.getRoot().listAnimations()).toHaveLength(clips.length);
    for (const name of sockets) expect(document.getRoot().listNodes().some((node) => node.getName() === name)).toBe(true);
  }
});
