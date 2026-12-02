import { describe, expect, test } from 'bun:test';
import { FrameMonitor, pixelRatio } from './engine/quality';
import { disposeObject } from './engine/dispose';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Texture } from 'three';

describe('3D quality decisions', () => {
  test('caps DPR without reducing a low-DPR device', () => {
    expect(pixelRatio(3, 'high')).toBe(2);
    expect(pixelRatio(2, 'low')).toBe(1.25);
    expect(pixelRatio(1, 'low')).toBe(1);
  });
  test('invalid DPR does not create an invalid render buffer', () => {
    expect(pixelRatio(NaN, 'high')).toBe(1);
    expect(pixelRatio(-1, 'low')).toBe(1);
  });
  test('does not downgrade on a single slow second', () => {
    const m = new FrameMonitor();
    let sample;
    for (let i = 0; i < 20; i++) sample = m.frame(50, 'high');
    expect(sample).toEqual({ fps: 20, downgrade: false });
  });
  test('sustained slow rendering downgrades after three seconds', () => {
    const m = new FrameMonitor();
    let sample;
    for (let i = 0; i < 60; i++) sample = m.frame(50, 'high');
    expect(sample).toEqual({ fps: 20, downgrade: true });
  });
  test('healthy rendering resets the slow streak', () => {
    const m = new FrameMonitor();
    for (let i = 0; i < 40; i++) m.frame(50, 'high');
    for (let i = 0; i < 50; i++) m.frame(20, 'high');
    let sample;
    for (let i = 0; i < 20; i++) sample = m.frame(50, 'high');
    expect(sample?.downgrade).toBe(false);
  });
  test('does not repeatedly downgrade an already-low scene', () => {
    const m = new FrameMonitor();
    let sample;
    for (let i = 0; i < 80; i++) sample = m.frame(50, 'low');
    expect(sample?.downgrade).toBe(false);
  });
  test('pause/resume reset ignores background gaps', () => {
    const m = new FrameMonitor();
    for (let i = 0; i < 40; i++) m.frame(50, 'high');
    m.reset();
    expect(m.frame(16, 'high')).toBeNull();
    expect(m.frame(Infinity, 'high')).toBeNull();
    expect(m.frame(-2, 'high')).toBeNull();
  });
});

test('shared geometries, materials and textures are each disposed once', () => {
  const group = new Group();
  const geometry = new BoxGeometry();
  const texture = new Texture();
  const material = new MeshBasicMaterial({ map: texture });
  const calls = { geometry: 0, material: 0, texture: 0 };
  geometry.addEventListener('dispose', () => calls.geometry++);
  material.addEventListener('dispose', () => calls.material++);
  texture.addEventListener('dispose', () => calls.texture++);
  group.add(new Mesh(geometry, material), new Mesh(geometry, material));
  expect(disposeObject(group)).toEqual({ geometries: 1, materials: 1, textures: 1 });
  expect(calls).toEqual({ geometry: 1, material: 1, texture: 1 });
  expect(group.children).toHaveLength(0);
  expect(disposeObject(group)).toEqual({ geometries: 0, materials: 0, textures: 0 });
});
