/* ==========================================================================
   WorldScreen.tsx — route shell for the walkable town.
   Owns the /me data hook (the street scene itself stays data-free) and the
   empty state for a kid who somehow reaches World with no session payload.
   ========================================================================== */

import type { MePayload } from '../../../lib/types';
import { StreetScene } from './StreetScene';

export interface WorldScreenProps {
  me: MePayload | null;
  onBack?: () => void;
}

export function WorldScreen(props: WorldScreenProps) {
  if (!props.me) {
    return (
      <div class="kc-world">
        <div class="kc-world__empty" data-testid="world-empty">
          <div>
            <div style={{ fontSize: 40, marginBottom: 8 }}>🌍</div>
            Loading your town…
          </div>
        </div>
      </div>
    );
  }
  return <StreetScene me={props.me} onBack={props.onBack} />;
}
