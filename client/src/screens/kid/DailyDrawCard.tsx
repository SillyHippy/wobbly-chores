// Home "Daily draw" card. The FREE daily draw lives here; the Card Machine keeps the paid
// draw, bonus tickets, odds and pity. Tapping "Draw now" deep-links to the Card Machine,
// which runs the free draw and plays the reveal there. State comes from GET /draws/state.

import { useEffect, useState } from 'preact/hooks';
import { api, type DrawState } from '../../lib/api';
import { dailyDrawState } from '../../lib/daily-draw';
import { useOnline } from '../../lib/use-kid-data';
import { Button, Card, Pill } from './ui';


export function DailyDrawCard(props: { onDraw?: () => void }) {
  const online = useOnline();
  const [state, setState] = useState<DrawState | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!online) return;
    let cancelled = false;
    setFailed(false);
    api
      .drawState()
      .then((s) => {
        if (!cancelled) setState(s);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [online, tick]);

  const view = dailyDrawState(online, state, failed);

  return (
    <Card tone={view === 'available' ? 'grape' : undefined}>
      <div class="kc-row" style={{ gap: '12px', alignItems: 'center' }} data-testid="home-daily-draw" data-state={view}>
        <span style={{ fontSize: '34px' }} aria-hidden="true">🎴</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div class="kc-row" style={{ gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <strong style={{ fontFamily: 'var(--kc-font-ui)', fontSize: 'var(--kc-text-body-l)' }}>Daily draw</strong>
            {view === 'available' && <Pill tone="mint">Free · ready</Pill>}
            {view === 'used' && <Pill tone="pending">Used today</Pill>}
          </div>
          <p style={{ margin: '2px 0 0', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-muted)' }} data-testid="home-daily-draw-copy">
            {view === 'available' && 'One free card a day. Tap to draw it in the Card Machine.'}
            {view === 'used' && 'You used today’s free draw. It comes back at midnight.'}
            {view === 'offline' && 'The draw needs the internet. It will be here when you’re back online.'}
            {view === 'error' && 'Couldn’t check today’s draw.'}
            {view === 'loading' && 'Checking today’s draw…'}
          </p>
        </div>
        {view === 'available' && (
          <Button size="md" testId="home-daily-draw-go" onClick={() => props.onDraw?.()}>
            Draw now
          </Button>
        )}
        {view === 'error' && (
          <Button size="md" variant="secondary" onClick={() => setTick((n) => n + 1)}>
            Try again
          </Button>
        )}
      </div>
    </Card>
  );
}

export default DailyDrawCard;
