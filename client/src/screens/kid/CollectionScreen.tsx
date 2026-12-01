import { useState } from 'preact/hooks';
import { api, errorMessage } from '../../lib/api';
import type { MePayload } from '../../lib/types';
import { Card, Grid, Chip, Button } from '../../ui/layout';
import { PetView } from './ui';

export function CollectionScreen(props: {
  me: MePayload | null;
  onMeChange: (me: MePayload) => void;
  onAdopt: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const pets = props.me?.pets?.length ? props.me.pets : props.me?.activePet ? [props.me.activePet] : [];
  const activate = async (id: string) => {
    setBusy(id);
    setError('');
    try {
      await api.activatePet(id);
      props.onMeChange(await api.me());
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(null); }
  };
  return <div class="kc-screen"><div class="kc-screen__inner wc2-page">
    <header class="wc2-page__head"><span class="wc2-eyebrow">A LITTLE COMPANY</span>
      <h1>Your creatures</h1><p>{pets.length} {pets.length === 1 ? 'friend' : 'friends'} to grow alongside you.</p>
    </header>
    {error && <p role="alert">{error}</p>}
    {!props.me ? <p role="status">Finding your creatures…</p> : <Grid min={150}>
      {pets.map((pet) => <Card key={pet.id} footer={<Button disabled={Boolean(busy) || pet.isActive} onClick={() => void activate(pet.id)}>
        {busy === pet.id ? 'Switching…' : pet.isActive ? 'By your side' : 'Choose this friend'}
      </Button>}>
        <div class="wc2-collection-art"><PetView pet={pet} size={150} /></div>
        <h3>{pet.name}</h3><Chip>{pet.speciesName} · {pet.stage}</Chip>
        <p>{pet.isSkeleton ? 'Ready for a little care and a fresh start.' : 'Little moments. A growing friendship.'}</p>
      </Card>)}
      <Card footer={<Button onClick={props.onAdopt}>Meet a new friend</Button>}>
        <div class="wc2-collection-art wc2-collection-art--empty" aria-hidden="true">＋</div>
        <h3>More room for friends</h3><p>Find the next member of your crew.</p>
      </Card>
    </Grid>}
  </div></div>;
}
