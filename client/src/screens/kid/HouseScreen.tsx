import type { MePayload } from '../../lib/types';
import { WorldRoomPane } from '../../world/WorldRoomPane';

/** The existing persisted room editor; the future 3D house renderer stays gated. */
export function HouseScreen(props: { me: MePayload | null; onOpenStore: () => void }) {
  return <div class="kc-screen"><div class="kc-screen__inner wc2-page">
    <header class="wc2-page__head"><span class="wc2-eyebrow">MAKE ROOM FOR YOU</span>
      <h1>Your house</h1><p>A cozy place to collect, decorate, and call home.</p>
    </header>
    <section class="wc2-house" aria-label="Decorate your house">
      <WorldRoomPane spendableCp={props.me?.balances.cpEarned ?? 0} onOpenStore={props.onOpenStore} />
    </section>
  </div></div>;
}
