import {
  ACESFilmicToneMapping, DirectionalLight, HemisphereLight, PCFSoftShadowMap,
  PerspectiveCamera, PlaneGeometry, Mesh, Scene, ShadowMaterial, SRGBColorSpace,
  WebGLRenderer
} from 'three';
import { disposeObject } from './dispose';
import { FrameMonitor, pixelRatio, type Quality } from './quality';

export interface RenderStats {
  fps: number;
  quality: Quality;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  petState?: string;
  yaw?: number;
}

export function createRenderer(
  canvas: HTMLCanvasElement,
  onFrame: (elapsed: number, delta: number) => void,
  onStats: (stats: RenderStats) => void,
  initialQuality: Quality = 'high'
) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.setClearColor(0xffffff, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, .1, 80);
  camera.position.set(3.6, 2.9, 6);
  camera.lookAt(0, .9, 0);
  const sky = new HemisphereLight(0xffffff, 0xf3d9c4, 1.2);
  const sun = new DirectionalLight(0xffffff, 1.4);
  sun.position.set(-3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: .1, far: 20 });
  sun.shadow.bias = -.0005;
  sun.shadow.normalBias = .015;
  sun.shadow.radius = 3;
  const shadow = new Mesh(new PlaneGeometry(12, 12), new ShadowMaterial({ opacity: .2 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -.025;
  shadow.receiveShadow = true;
  shadow.userData.hit = 'floor';
  scene.add(sky, sun, shadow);
  let quality = initialQuality;
  let disposed = false;
  let visible = true;
  let last: number | null = null;
  let elapsed = 0;
  let fps = 0;
  const monitor = new FrameMonitor();
  const stats = (): RenderStats => ({
    fps, quality, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures
  });
  const resize = () => {
    if (disposed) return;
    const box = canvas.parentElement?.getBoundingClientRect();
    const width = Math.max(1, box?.width ?? canvas.clientWidth);
    const height = Math.max(1, box?.height ?? canvas.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(pixelRatio(window.devicePixelRatio, quality));
  };
  const setQuality = (next: Quality) => {
    quality = next;
    renderer.shadowMap.enabled = next !== 'low';
    scene.traverse((node) => { if (node.userData.outline) node.visible = next !== 'low'; });
    resize();
  };
  const tick = (now: number) => {
    if (disposed || !visible || document.hidden) return;
    const raw = last === null ? 1000 / 60 : now - last;
    last = now;
    const delta = Math.min(Math.max(raw / 1000, 0), .05);
    elapsed += delta;
    onFrame(elapsed, delta);
    renderer.render(scene, camera);
    const sample = monitor.frame(raw, quality);
    if (sample) {
      fps = sample.fps;
      if (sample.downgrade) setQuality('low');
      onStats(stats());
    }
  };
  const syncLoop = () => {
    last = null;
    monitor.reset();
    renderer.setAnimationLoop(!disposed && visible && !document.hidden ? tick : null);
  };
  const resizeObserver = new ResizeObserver(resize);
  const parent = canvas.parentElement ?? canvas;
  resizeObserver.observe(parent);
  const intersection = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
    visible = entries[0]?.isIntersecting ?? true;
    syncLoop();
  });
  intersection?.observe(parent);
  document.addEventListener('visibilitychange', syncLoop);
  setQuality(initialQuality);
  syncLoop();
  return {
    scene, camera, renderer, stats, setQuality,
    resize,
    dispose() {
      if (disposed) return stats();
      disposed = true;
      renderer.setAnimationLoop(null);
      intersection?.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', syncLoop);
      disposeObject(scene);
      sun.shadow.map?.dispose();
      sun.shadow.mapPass?.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      return stats();
    }
  };
}
