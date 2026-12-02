import { describe, expect, test } from 'bun:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AssetStore } from './engine/assets';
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
