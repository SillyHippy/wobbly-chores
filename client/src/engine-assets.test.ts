import { describe, expect, test } from 'bun:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AssetStore, glbUsesMeshopt } from './engine/assets';
import { disposeObject } from './engine/dispose';
import { modelEntry } from './engine/manifest';

function source() {
  const scene = new Group();
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: new Texture() }));
  mesh.name = 'body';
  scene.add(mesh);
  return { scene, animations: [] } as unknown as GLTF;
}
describe('asset lifetime and failure safety', () => {
  test('meshopt is detected from the glb json chunk only', () => {
    const json = JSON.stringify({ extensionsUsed: ['EXT_meshopt_compression'] });
    const encoded = new TextEncoder().encode(json);
    const buffer = new ArrayBuffer(20 + encoded.length);
    const view = new DataView(buffer);
    view.setUint32(0, 0x46546c67, true);
    view.setUint32(12, encoded.length, true);
    view.setUint32(16, 0x4e4f534a, true);
    new Uint8Array(buffer, 20).set(encoded);
    expect(glbUsesMeshopt(buffer)).toBe(true);
    expect(glbUsesMeshopt(new ArrayBuffer(8))).toBe(false);
    const plain = new ArrayBuffer(20 + encoded.length);
    const plainView = new DataView(plain);
    plainView.setUint32(0, 0x46546c67, true);
    plainView.setUint32(12, encoded.length, true);
    plainView.setUint32(16, 0x4e4f534a, true);
    new Uint8Array(plain, 20).set(new TextEncoder().encode('{"asset":{"version":"2.0"}}'));
    expect(glbUsesMeshopt(plain)).toBe(false);
  });
  test('two concurrent requests fetch once and return independent objects', async () => {
    let fetched = 0;
    const store = new AssetStore(() => {}, async () => { fetched++; return source(); });
    const [a, b] = await Promise.all([store.load('capybara'), store.load('capybara')]);
    expect(fetched).toBe(1);
    expect(a.root).not.toBe(b.root);
    const am = a.root.getObjectByName('body') as Mesh;
    const bm = b.root.getObjectByName('body') as Mesh;
    expect(am.geometry).not.toBe(bm.geometry);
    expect(am.material).not.toBe(bm.material);
    expect((am.material as any).map).not.toBe((bm.material as any).map);
    disposeObject(a.root); disposeObject(b.root); store.clear();
  });
  test('disposing one clone does not dispose another clone geometry', async () => {
    const store = new AssetStore(() => {}, async () => source());
    const a = await store.load('capybara'), b = await store.load('capybara');
    let disposed = false;
    (b.root.getObjectByName('body') as Mesh).geometry.addEventListener('dispose', () => { disposed = true; });
    disposeObject(a.root);
    expect(disposed).toBe(false);
    disposeObject(b.root); store.clear();
  });
  test('fetch failure returns a grey capsule, not a rejected promise', async () => {
    const errors: string[] = [];
    const store = new AssetStore((message) => errors.push(message), async () => { throw Error('HTTP 404'); });
    const asset = await store.load('capybara');
    expect(asset.fallback).toBe(true);
    expect(asset.root.children).toHaveLength(1);
    expect(errors).toHaveLength(1);
    disposeObject(asset.root); store.clear();
  });
  test('unknown and prototype property names are not model entries', async () => {
    expect(modelEntry('toString')).toBeNull();
    const store = new AssetStore(() => {}, async () => { throw Error('must not fetch'); });
    const asset = await store.load('unavailable');
    expect(asset.fallback).toBe(true);
    disposeObject(asset.root); store.clear();
  });
  test('clearing while a load is pending never returns a live cached instance', async () => {
    const data = source();
    let resolve!: (value: GLTF) => void;
    const store = new AssetStore(() => {}, () => new Promise<GLTF>((done) => { resolve = done; }));
    const pending = store.load('capybara');
    store.clear();
    resolve(data);
    const asset = await pending;
    expect(asset.fallback).toBe(true);
    disposeObject(asset.root);
  });
});
