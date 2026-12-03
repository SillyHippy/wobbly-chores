import { Button, Card, Chip, Grid, SectionHeader, Stack } from '../../ui/layout';
import { SkeletonList } from '../../ui/SkeletonList';
import { Toast } from '../../ui/Toast';
import { Scene3D } from '../../components/Scene3D';
import { useMemo, useRef, useState } from 'preact/hooks';
import type { Engine } from '../../engine';
import type { RenderStats } from '../../engine/renderer';
import type { PetView } from '../../engine/types';

export function Gallery() {
  const engine = useRef<Engine | null>(null);
  const [mounted, setMounted] = useState(true);
  const [stats, setStats] = useState<RenderStats | null>(null);
  const [disposed, setDisposed] = useState<RenderStats | null>(null);
  const [model, setModel] = useState('capybara');
  const [behaviour, setBehaviour] = useState('idle');
  const [moves, setMoves] = useState(0);
  const previewPet = useMemo<PetView>(() => ({
    id: 'gallery-pet', model, name: 'Buddy', stage: 'adult', hunger: 80, happiness: 80
  }), [model]);
  return <div style={{ maxWidth: '960px', margin: '0 auto', padding: '24px 16px 120px' }}>
    <Stack>
      <SectionHeader description="Alignment checks for short and long content.">Wobbly Chores · component gallery</SectionHeader>
      <Card>
        <h2>Living world · pet workshop</h2>
        <p>Original animated 3D pets. Preview controls do not spend coins or change care balances.</p>
        <label>Pet species <select aria-label="3D pet species" value={model} onChange={(event) => setModel(event.currentTarget.value)}>
          {['capybara', 'axolotl', 'cat', 'corgi', 'frog', 'trex', 'penguin', 'dragon'].map((key) => <option key={key} value={key}>{key === 'trex' ? 'T-Rex' : key.charAt(0).toUpperCase() + key.slice(1)}</option>)}
        </select></label>
        {mounted && <Scene3D label={`Buddy the ${model}, an animated 3D pet`} pet={previewPet} onReady={(value) => {
          engine.current = value;
          value.on('pet:state', ({ state }) => setBehaviour(state));
          value.on('pet:moved', () => setMoves((count) => count + 1));
        }} onStats={setStats} onDisposed={(value) => { engine.current = null; setDisposed(value); }} />}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '16px 0' }}>
          <Button onClick={() => engine.current?.spin()}>Spin 3D</Button>
          <Button onClick={() => engine.current?.resetView()}>Reset view</Button>
          <Button onClick={() => engine.current?.playPetAction('gallery-pet', 'pet')}>Pet preview</Button>
          <Button onClick={() => engine.current?.playPetAction('gallery-pet', 'feed')}>Feed preview</Button>
          <Button onClick={() => engine.current?.playPetAction('gallery-pet', 'play')}>Play preview</Button>
          <Button onClick={() => setMounted(!mounted)}>{mounted ? 'Unmount scene' : 'Mount scene'}</Button>
        </div>
        <output data-testid="engine-stats" data-yaw={stats?.yaw ?? 0}>{stats ? `${stats.fps} fps · ${stats.quality} · ${stats.triangles} triangles` : 'Waiting for renderer'}</output>
        <output data-testid="pet-state">Pet state: {behaviour}</output>
        <output data-testid="pet-moves">{moves} move events</output>
        {disposed && <output data-testid="engine-disposed">{disposed.geometries} geometries · {disposed.textures} textures after disposal</output>}
      </Card>
      <Grid min={150}>
        {['A short title', 'A title that wraps to two lines', 'A much longer title that should be clamped while its card footer stays aligned'].map((title, index) =>
          <Card key={title} footer={<Button>Choose item</Button>}>
            <div style={{ aspectRatio: '1', display: 'grid', placeItems: 'center', borderRadius: '12px', background: 'var(--kc-accent-grape-soft)', marginBottom: '16px', fontSize: '42px' }} aria-hidden="true">{['🐾', '🏡', '🧹'][index]}</div>
            <h3>{title}</h3>
            <Chip>{[40, 120, 300][index]} coins</Chip>
            <p>{index === 2 ? 'This longer description checks that the grid stretches every card and keeps the action buttons on the same baseline.' : 'A cozy addition to your collection.'}</p>
          </Card>
        )}
      </Grid>
      <SectionHeader description="Static when reduced motion is requested.">Loading and feedback</SectionHeader>
      <SkeletonList count={2} label="Example loading state" />
      <Toast toast={{ id: 'example', message: 'Saved! One small step at a time.', tone: 'success' }} onDismiss={() => {}} />
    </Stack>
  </div>;
}
