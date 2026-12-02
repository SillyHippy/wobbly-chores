import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Engine } from '../engine';
import type { RenderStats } from '../engine/renderer';
import type { Quality } from '../engine/quality';
import type { PetView } from '../engine/types';
import './scene3d.css';

interface Props {
  label: string;
  emoji?: string;
  quality?: Quality;
  fallback?: ComponentChildren;
  pet?: PetView;
  onPetTap?: () => void;
  onPetRub?: () => void;
  onReady?: (engine: Engine) => void;
  onStats?: (stats: RenderStats) => void;
  onDisposed?: (stats: RenderStats) => void;
}

export function Scene3D(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const revision = useRef(0);
  const renderedModel = useRef('');
  const latest = useRef(props);
  latest.current = props;
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false;
    const unsubscribes: (() => void)[] = [];
    void import('../engine').then(async ({ createEngine }) => {
      if (cancelled || !canvas.current) return;
      const instance = createEngine(canvas.current);
      engine.current = instance;
      instance.setQuality(latest.current.quality ?? 'high');
      unsubscribes.push(
        instance.on('fps', (stats) => latest.current.onStats?.(stats)),
        instance.on('pet:tapped', () => latest.current.onPetTap?.()),
        instance.on('pet:petted', () => latest.current.onPetRub?.())
      );
      latest.current.onReady?.(instance);
      const version = ++revision.current;
      const pet = latest.current.pet;
      const success = pet ? await instance.showPetStage({ pets: [pet], focusPetId: pet.id }) : true;
      if (!cancelled && version === revision.current) {
        renderedModel.current = pet?.model ?? 'test';
        setState(success ? 'ready' : 'error');
      }
    }).catch(() => {
      for (const unsubscribe of unsubscribes) unsubscribe();
      engine.current?.dispose();
      engine.current = null;
      if (!cancelled) setState('error');
    });
    return () => {
      cancelled = true;
      revision.current++;
      for (const unsubscribe of unsubscribes) unsubscribe();
      const instance = engine.current;
      engine.current = null;
      if (instance) latest.current.onDisposed?.(instance.dispose());
    };
  }, []);
  useEffect(() => { engine.current?.setQuality(props.quality ?? 'high'); }, [props.quality]);
  useEffect(() => {
    const instance = engine.current, pet = props.pet;
    if (!instance || !pet) return;
    if (pet.model !== renderedModel.current) setState('loading');
    const version = ++revision.current;
    void instance.showPetStage({ pets: [pet], focusPetId: pet.id }).then((success) => {
      if (engine.current === instance && version === revision.current) {
        renderedModel.current = pet.model;
        setState(success ? 'ready' : 'error');
      }
    }).catch(() => { if (engine.current === instance && version === revision.current) setState('error'); });
  }, [props.pet]);
  return <div class="wc-scene3d" data-testid="scene3d" data-state={state} data-rendered-model={renderedModel.current}>
    <canvas ref={canvas} role="img" aria-label={props.label} hidden={state === 'error'} />
    {state === 'loading' && <div class="wc-scene3d__loading" role="status" aria-label="Loading 3D scene">
      <span aria-hidden="true">{props.emoji ?? '🐾'}</span><span>Getting cozy…</span>
    </div>}
    {state === 'error' && <div class="wc-scene3d__fallback">
      {props.fallback ?? <p>3D isn’t available here. Your pet is safe—try another browser.</p>}
    </div>}
  </div>;
}
