import { NodeIO } from '@gltf-transform/core';
import { readFileSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { validateAsset, type AssetKind } from './asset-rules';

const file = process.argv[2];
const kindIndex = process.argv.indexOf('--kind');
const kind = process.argv[kindIndex + 1] as AssetKind;
if (!file || kindIndex < 0 || !['pet', 'outfit', 'furniture'].includes(kind)) {
  console.error('Usage: bun scripts/validate-asset.ts <file.glb> --kind pet|outfit|furniture');
  process.exit(1);
}
try {
  const document = await new NodeIO().read(resolve(file));
  const license = readFileSync(resolve(import.meta.dir, '../../ASSETS-LICENSES.md'), 'utf8');
  const result = validateAsset(document, { kind, bytes: statSync(file).size, licensed: license.includes('| ' + basename(file) + ' |') });
  if (result.errors.length) {
    for (const error of result.errors) console.error(`FAIL ${basename(file)}: ${error}`);
    process.exitCode = 1;
  } else console.log(`PASS ${basename(file)}: ${result.triangles} triangles, ${result.materials} material, ${result.textures} textures, sockets/clips/license verified`);
} catch (error) {
  console.error('FAIL asset could not be validated: ' + (error instanceof Error ? error.message : 'unknown error'));
  process.exitCode = 1;
}
