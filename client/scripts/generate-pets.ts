/** Reproducible original assets; no downloaded models, credentials, or paid tools. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildPetModel, modelKeys } from '../src/engine/pet/models';
import { disposeObject } from '../src/engine/dispose';

// Three's exporter uses this browser API for binary buffers, not for rendering.
if (typeof globalThis.FileReader === 'undefined') {
  (globalThis as any).FileReader = class {
    result: string | ArrayBuffer | null = null;
    onloadend: null | (() => void) = null;
    async readAsArrayBuffer(blob: Blob) { this.result = await blob.arrayBuffer(); this.onloadend?.(); }
    async readAsDataURL(blob: Blob) {
      this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
      this.onloadend?.();
    }
  };
}
const output = resolve(import.meta.dir, '../public/assets/3d/pets');
mkdirSync(output, { recursive: true });
for (const key of modelKeys) {
  const { root, animations } = buildPetModel(key);
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, animations, onlyVisible: true }) as ArrayBuffer;
  writeFileSync(resolve(output, key + '.glb'), Buffer.from(glb));
  disposeObject(root);
  console.log(`Generated ${key}.glb: ${glb.byteLength} bytes, ${animations.length} clips`);
}
