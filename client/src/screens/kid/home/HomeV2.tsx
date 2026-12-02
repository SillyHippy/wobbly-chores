import { isValidElement, toChildArray, type ComponentChildren, type VNode } from 'preact';
import type { Chore } from '../../../lib/api';
import type { PetSummary } from '../../../lib/types';
import { formatNumber, minutesLabel } from '../../../lib/format';
import { Button, Card } from '../ui';
import './home-v2.css';

type BlockName = 'hud' | 'pending' | 'inbox' | 'reset' | 'tier' | 'hero' | 'checkin' |
  'care' | 'parade' | 'draw' | 'reminders' | 'jobs' | 'secret' | 'error' | 'next';
type BlockProps = { name: BlockName; children?: ComponentChildren };

/**
 * Named presentation slots only. Both layouts use the SAME Home controller,
 * so outfits, care, offline replay, houses, rename, and rewards retain their fixes.
 * In the legacy layout these markers add no DOM.
 */
export function HomeBlock({ children }: BlockProps) {
  return <>{children}</>;
}

export function LegacyHomeContent({ children }: { children?: ComponentChildren }) {
  return <div class="kc-content">{children}</div>;
}

export function HomeV2({ children }: { children?: ComponentChildren }) {
  const blocks: Partial<Record<BlockName, ComponentChildren>> = {};
  for (const child of toChildArray(children)) {
    if (isValidElement(child) && child.type === HomeBlock) {
      const block = child as VNode<BlockProps>;
      blocks[block.props.name] = block.props.children;
    }
  }
  return <div class="kc-content wc2-home" data-testid="home-v2">
    {blocks.hero}
    {blocks.care}
    {blocks.next}
    <div class="wc2-home__daily" aria-label="Your daily moments">
      <div class="wc2-home__checkin">{blocks.checkin}</div>
      {blocks.draw}
    </div>
    {blocks.parade}
    {blocks.reminders}
    {blocks.secret}
    <section class="wc2-home__progress" aria-label="Your rewards and notes">
      {blocks.hud}
      {blocks.pending}
      {blocks.inbox}
      {blocks.reset}
      {blocks.tier}
    </section>
    {blocks.error}
  </div>;
}

export function NextStepCard(props: {
  chore: Chore | null;
  loading: boolean;
  error: string | null;
  stale: boolean;
  onRetry: () => void;
  onStart: (chore: Chore) => void;
  onBrowse?: () => void;
}) {
  const { chore } = props;
  return <section aria-label="Your next small step" data-testid="home-next-step">
    <Card class="wc2-home__next">
      <span class="wc2-home__eyebrow">ONE THING AT A TIME</span>
      <h2>Your next small step</h2>
      {props.loading && !chore ? <p role="status">Finding a job for you…</p> :
        props.error && !chore ? <>
          <p>We couldn't load your jobs. You can try again.</p>
          <Button size="md" variant="secondary" onClick={props.onRetry}>Try again</Button>
        </> : chore ? <>
          <div class="wc2-home__job">
            <span class="wc2-home__job-art" aria-hidden="true">{chore.emoji}</span>
            <div>
              <h3>{chore.title}</h3>
              <p>{chore.roomName}{chore.estimatedMinutes ? ` · about ${minutesLabel(chore.estimatedMinutes)}` : ''}</p>
            </div>
          </div>
          {chore.myClaimStatus === 'sent_back' && <p>A grown-up left a note. Let's take a look.</p>}
          {chore.focusHint && <p class="wc2-home__hint">{chore.focusHint}</p>}
          <div class="wc2-home__next-footer">
            <span class="kc-pill kc-pill--sc">{formatNumber(chore.pointsBase)} pts</span>
            <Button size="lg" onClick={() => props.onStart(chore)} ariaLabel={`Start ${chore.title}`}>Start →</Button>
          </div>
          {props.stale && <p class="wc2-home__hint">Saved jobs. A grown-up will check when you're back online.</p>}
        </> : <>
          <p>No open jobs right now. You can rest or spend time with your pet.</p>
          {props.onBrowse && <Button size="md" variant="secondary" onClick={props.onBrowse}>See all jobs</Button>}
        </>}
    </Card>
  </section>;
}

export function HomeStatus({ pet, happiness }: { pet: PetSummary; happiness: number }) {
  const full = pet.full || pet.hunger >= 100;
  const growthMax = Math.max(1, pet.growthEp + (pet.epToNextStage ?? 0));
  const meters = [
    { key: 'food', label: 'Food', value: pet.hunger, max: 100, text: full ? 'Full!' : `${Math.round(pet.hunger)}%`, icon: '🍎' },
    { key: 'happy', label: 'Happy', value: happiness, max: 100, text: `${happiness}%`, icon: '💛' },
    { key: 'growth', label: 'Growth', value: pet.epToNextStage === null ? growthMax : pet.growthEp, max: growthMax,
      text: pet.epToNextStage === null ? 'Max stage' : `${formatNumber(pet.growthEp)} EP`, icon: '✨' }
  ];
  return <div class="wc2-home__meters" data-testid="home-meters">
    {meters.map((meter) => <div class="wc2-home__meter" key={meter.key}
      data-testid={meter.key === 'food' ? 'hunger-meter' : meter.key === 'growth' ? 'home-ep' : undefined}
      data-full={meter.key === 'food' ? String(full) : undefined}>
      <span class={`wc2-home__ring wc2-home__ring--${meter.key}`} role="meter"
        aria-label={meter.label} aria-valuemin={0} aria-valuemax={meter.max}
        aria-valuenow={Math.max(0, Math.min(meter.max, meter.value))}
        aria-valuetext={`${meter.label}: ${meter.text}`}
        style={{ '--ring-value': `${Math.max(0, Math.min(100, meter.value / meter.max * 100))}%` }}>
        <span aria-hidden="true">{meter.icon}</span>
      </span>
      <span><strong>{meter.label}</strong><small data-testid={meter.key === 'food' && full ? 'hunger-full' : undefined}>{meter.text}</small></span>
    </div>)}
  </div>;
}
