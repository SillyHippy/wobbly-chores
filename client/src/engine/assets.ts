import {
  Group, Mesh, SphereGeometry,
  type AnimationClip, type BufferGeometry, type Material, type Texture
} from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { disposeObject } from './dispose';
import { modelEntry } from './manifest';
import { addOutline, makeToon, outlineMaterial } from './materials';

export interface LoadedAsset { root: Group; animations: AnimationClip[]; fallback: boolean }
export type AssetLoader = (url: string) => Promise<GLTF>;

/** True only when the GLB JSON chunk declares meshopt compression. */
export function glbUsesMeshopt(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 20) return false;
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) return false;
  const length = view.getUint32(12, true);
  const type = view.getUint32(16, true);
  if (type !== 0x4e4f534a || length < 0 || 20 + length > buffer.byteLength) return false;
  return new TextDecoder().decode(new Uint8Array(buffer, 20, length)).includes('EXT_meshopt_compression');
}

async function loadGltf(url: string): Promise<GLTF> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Couldn't load model (${response.status})`);
  const buffer = await response.arrayBuffer();
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  if (glbUsesMeshopt(buffer)) {
    const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return loader.parseAsync(buffer, url.slice(0, url.lastIndexOf('/') + 1));
}

export function placeholder(): LoadedAsset {
  const root = new Group();
  root.name = 'Unavailable model';
  const mesh = new Mesh(new SphereGeometry(.45, 12, 8), makeToon(null, '#bab1c5'));
  mesh.position.y = .65;
  root.add(mesh);
  return { root, animations: [], fallback: true };
}

/** Cached source data is never rendered; each instance owns its GPU resources. */
export class AssetStore {
  private cache = new Map<string, Promise<GLTF>>();
  private closed = false;
  private loader: AssetLoader;
  constructor(private onError: (message: string) => void = () => {}, loader?: AssetLoader) {
    this.loader = loader ?? loadGltf;
  }
  async load(key: string): Promise<LoadedAsset> {
    if (this.closed) return placeholder();
    const entry = modelEntry(key);
    if (!entry) { this.onError(`Unknown model: ${key}`); return placeholder(); }
    try {
      if (!this.cache.has(entry.file)) this.cache.set(entry.file, this.loader(entry.file));
      const source = await this.cache.get(entry.file)!;
      if (this.closed) return placeholder();
      const root = clone(source.scene) as Group;
      const geometries = new Map<BufferGeometry, BufferGeometry>();
      const materials = new Map<Material, Material>();
      const textures = new Map<Texture, Texture>();
      const outline = outlineMaterial();
      const meshes: Mesh[] = [];
      root.traverse((node) => { if ((node as Mesh).isMesh) meshes.push(node as Mesh); });
      for (const mesh of meshes) {
        if (!geometries.has(mesh.geometry)) geometries.set(mesh.geometry, mesh.geometry.clone());
        mesh.geometry = geometries.get(mesh.geometry)!;
        const convert = (material: Material) => {
          if (materials.has(material)) return materials.get(material)!;
          const original = material as Material & { map?: Texture | null; color?: string; vertexColors?: boolean; transparent?: boolean; opacity?: number; side?: number };
          const sourceMap = original.map ?? null;
          if (sourceMap && !textures.has(sourceMap)) {
            const texture = sourceMap.clone();
            texture.needsUpdate = true;
            textures.set(sourceMap, texture);
          }
          const converted = makeToon(sourceMap ? textures.get(sourceMap)! : null, original.color ?? '#fff', original.vertexColors);
          converted.transparent = original.transparent;
          converted.opacity = original.opacity;
          converted.side = original.side;
          materials.set(material, converted);
          return converted;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
        mesh.castShadow = mesh.receiveShadow = true;
        if (!(mesh as any).isSkinnedMesh) addOutline(mesh, outline);
      }
      if (!meshes.length) outline.dispose();
      return { root, animations: source.animations, fallback: false };
    } catch {
      this.onError(`Couldn't load model: ${key}`);
      return placeholder();
    }
  }
  clear() {
    if (this.closed) return;
    this.closed = true;
    for (const promise of this.cache.values()) void promise.then((gltf) => { disposeObject(gltf.scene); }).catch(() => {});
    this.cache.clear();
  }
}
