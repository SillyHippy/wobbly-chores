import {
  BackSide, DataTexture, Mesh, MeshBasicMaterial, MeshToonMaterial,
  NearestFilter, RedFormat, type ColorRepresentation, type Texture
} from 'three';

export function makeToon(map: Texture | null = null, color: ColorRepresentation = '#ffffff', vertexColors = false) {
  const gradientMap = new DataTexture(new Uint8Array([90, 180, 255]), 3, 1, RedFormat);
  gradientMap.minFilter = gradientMap.magFilter = NearestFilter;
  gradientMap.generateMipmaps = false;
  gradientMap.needsUpdate = true;
  return new MeshToonMaterial({ map, color, gradientMap, vertexColors });
}

export function addOutline(mesh: Mesh, material: MeshBasicMaterial) {
  const outline = new Mesh(mesh.geometry, material);
  outline.name = mesh.name + '_outline';
  outline.scale.setScalar(1.025);
  outline.userData.outline = true;
  outline.userData.hit = 'none';
  mesh.add(outline);
}

export function outlineMaterial() {
  return new MeshBasicMaterial({ color: '#6b5269', side: BackSide });
}
