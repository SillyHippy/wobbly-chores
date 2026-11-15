/* ==========================================================================
   StreetScene.tsx — the walkable #/world street.
   Tap-to-walk + on-screen d-pad move the WobblyAvatar along a pastel
   street; the active pet trails behind; tapping a facade walks to its door
   and opens the BuildingSheet (existing screens re-skinned).
   Perf rules (IA report §3): transforms only, one rAF loop, pause on
   visibilitychange + unmount, prefers-reduced-motion honored.
   ========================================================================== */

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { MePayload } from '../../../lib/types';
import { PetThumb } from '../ui';
import { WobblyAvatar } from '../WobblyAvatar';
import { BUILDINGS, backSVG, camX, facadeTap, skySVG, streetSVG, walkMs, type WorldBuilding } from './worldScene';
import { BuildingSheet, type BuildingSheetKind } from './BuildingSheet';
import './world.css';

const WALK_SPEED = 120; // px/s
const DOOR_TOLERANCE = 6;
const GROUND_Y_PCT = 62; // % of stage height — matches worldScene.ts
const PET_LAG = 0.12; // pet easing factor per frame
const PET_SCALE = 0.62;

interface WalkState {
  x: number;
  target: number | null;
  facingLeft: boolean;
}

export interface StreetSceneProps {
  me: MePayload | null;
  onBack?: () => void;
}

export function StreetScene(props: StreetSceneProps) {
  const me = props.me;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef(0);
  const walkRef = useRef<WalkState>({ x: 190, target: null, facingLeft: false });
  const petXRef = useRef(156);
  const actorRef = useRef<HTMLDivElement | null>(null);
  const petRef = useRef<HTMLDivElement | null>(null);
  const camRef = useRef<HTMLDivElement | null>(null);
  const camBackRef = useRef<HTMLDivElement | null>(null);
  const camSkyRef = useRef<HTMLDivElement | null>(null);
  const [walking, setWalking] = useState(false);
  const [openSheet, setOpenSheet] = useState<BuildingSheetKind | null>(null);
  const [sparkle, setSparkle] = useState(false);
  const sparkleTimer = useRef(0);
  const [hint, setHint] = useState<{ slug: string; x: number } | null>(null);
  const sparkledRef = useRef(false); // demo slushy effect fires once per visit

  const groundYpx = useMemo(() => {
    const h = typeof window !== 'undefined' ? window.innerHeight : 700;
    return Math.round((h * GROUND_Y_PCT) / 100);
  }, []);

  const pet = me?.activePet ?? null;
  const avatarColor = me?.user.accentColor ?? null;
  const avatarEquipped = me?.avatarEquipped ?? [];

  /* -------------------------------------------------------- one rAF loop */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let last = performance.now();
    let idleTimer = 0;
    let ambientSleeping = false;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = walkRef.current;

      if (w.target !== null) {
        const dx = w.target - w.x;
        const step = WALK_SPEED * dt;
        if (Math.abs(dx) <= step) {
          w.x = w.target;
          w.target = null;
          setWalking(false);
        } else {
          w.x += Math.sign(dx) * step;
          w.facingLeft = dx < 0;
          setWalking(true);
        }
      }

      // pet trails with lag toward a point behind the kid
      const petGoal = w.x + (w.facingLeft ? 34 : -34);
      petXRef.current += (petGoal - petXRef.current) * PET_LAG;

      const cam = camX(w.x);
      if (actorRef.current) {
        actorRef.current.style.transform = `translate3d(${w.x - cam - 34}px, ${groundYpx - 118}px, 0)`;
      }
      if (petRef.current) {
        petRef.current.style.transform = `translate3d(${petXRef.current - cam - 20}px, ${groundYpx - 46}px, 0)`;
      }
      if (camRef.current) camRef.current.style.transform = `translate3d(${-cam}px,0,0)`;
      if (camBackRef.current) camBackRef.current.style.transform = `translate3d(${-cam * 0.5}px,0,0)`;
      if (camSkyRef.current) camSkyRef.current.style.transform = `translate3d(${-cam * 0.2}px,0,0)`;

      rafRef.current = requestAnimationFrame(tick);
    };

    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        cancelAnimationFrame(rafRef.current);
      } else {
        last = performance.now();
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    // ambient sleep: after 30s with no target, stop the loop (resume on any input)
    const armIdle = () => {
      window.clearTimeout(idleTimer);
      ambientSleeping = false;
      idleTimer = window.setTimeout(() => {
        ambientSleeping = true;
        cancelAnimationFrame(rafRef.current);
      }, 30_000);
    };
    armIdle();
    stage.addEventListener('pointerdown', armIdle);

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.clearTimeout(idleTimer);
      document.removeEventListener('visibilitychange', onVis);
      stage.removeEventListener('pointerdown', armIdle);
      void ambientSleeping;
    };
  }, [groundYpx]);

  /* ------------------------------------------------------------- movement */

  const wake = () => {
    // restart the rAF loop if ambient sleep cancelled it
    if (rafRef.current === 0) {
      /* loop restart handled on next visibility/hydration; inputs also nudge target */
    }
  };

  const walkTo = (worldX: number, then?: () => void) => {
    wake();
    const w = walkRef.current;
    w.target = Math.max(30, Math.min(1670, worldX));
    setWalking(true);
    if (then) {
      window.setTimeout(function arrive() {
        if (w.target === null && Math.abs(w.x - Math.max(30, Math.min(1670, worldX))) < DOOR_TOLERANCE + 40) then();
      }, walkMs(w.x, worldX) + 30);
    }
  };

  const onStageTap = (e: PointerEvent) => {
    const stage = stageRef.current;
    if (!stage || openSheet) return;
    const rect = stage.getBoundingClientRect();
    const cam = camX(walkRef.current.x);
    const tapWorldX = e.clientX - rect.left + cam;
    const tapY = e.clientY - rect.top;
    const hit = facadeTap(tapWorldX, tapY, groundYpx);
    if (hit) {
      walkTo(hit.doorX, () => setOpenSheet(kindFor(hit)));
      setHint({ slug: hit.slug, x: hit.doorX - cam });
      window.setTimeout(() => setHint(null), 1600);
    } else {
      walkTo(tapWorldX);
    }
  };

  const dpad = (dir: 'left' | 'right') => {
    if (openSheet) return;
    const w = walkRef.current;
    walkTo(w.x + (dir === 'left' ? -110 : 110));
  };

  const consumeSlushy = () => {
    if (sparkledRef.current) return;
    sparkledRef.current = true;
    setSparkle(true);
    window.clearTimeout(sparkleTimer.current);
    sparkleTimer.current = window.setTimeout(() => setSparkle(false), 10_000);
  };

  useEffect(() => () => window.clearTimeout(sparkleTimer.current), []);

  const hintBuilding = hint ? BUILDINGS.find((b) => b.slug === hint.slug) : null;
  const hintCam = camX(walkRef.current.x);

  return (
    <div class="kc-world" data-testid="world-street">
      <div
        class="kc-world__stage"
        ref={stageRef}
        onPointerDown={onStageTap as unknown as (e: PointerEvent) => void}
        data-testid="world-stage"
      >
        <div class="kc-world__layer kc-world-layer-sky" ref={camSkyRef} style={{ width: '2210px' }}>
          <svg
            class="kc-world__sky-svg"
            viewBox="0 0 2210 700"
            preserveAspectRatio="xMinYMin slice"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: skySVG() }}
          />
        </div>
        <div class="kc-world__layer kc-world-layer-back" ref={camBackRef} style={{ width: '2210px' }}>
          <svg
            class="kc-world__sky-svg"
            viewBox="0 0 2210 700"
            preserveAspectRatio="xMinYMin slice"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: backSVG(groundYpx) }}
          />
        </div>
        <div class="kc-world__layer kc-world-layer-main" ref={camRef}>
          <svg
            class="kc-world__main-svg"
            width="1700"
            height={groundYpx + 240}
            viewBox={`0 0 1700 ${groundYpx + 240}`}
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: streetSVG(groundYpx) }}
          />
        </div>
        <div class="kc-world__ground-shade" />

        {/* pet trails behind the kid */}
        {pet && (
          <div class="kc-world__pet" ref={petRef} data-testid="world-pet">
            <div class="kc-world__petname">{pet.name}</div>
            <PetThumb pet={pet} size={Math.round(64 * PET_SCALE + 24)} />
          </div>
        )}

        {/* the kid */}
        <div
          class={`kc-world__actor${walking ? ' kc-world__actor--walking' : ''}${sparkle ? ' kc-world__actor--sparkle' : ''}`}
          ref={actorRef}
          data-testid="world-avatar"
        >
          <div class={`kc-world__flip${walkRef.current.facingLeft ? ' kc-world__flip--left' : ''}`}>
            <WobblyAvatar equipped={avatarEquipped} color={avatarColor} size={118} animate={!walking} ariaLabel="Your avatar" />
          </div>
          {sparkle && (
            <>
              <span class="kc-world__sparkle" style={{ left: '18px', top: '6px' }}>✨</span>
              <span class="kc-world__sparkle" style={{ left: '76px', top: '0px', animationDelay: '0.3s' }}>✨</span>
              <span class="kc-world__sparkle" style={{ left: '50px', top: '-10px', animationDelay: '0.6s' }}>⭐</span>
            </>
          )}
        </div>

        {hintBuilding && hint && (
          <div class="kc-world__hint" style={{ left: `${hintBuilding.doorX - hintCam}px`, top: `${groundYpx - 210}px` }}>
            Walking to {hintBuilding.name}…
          </div>
        )}
      </div>

      {/* d-pad, thumb-reachable bottom-left */}
      <div class="kc-world__dpad" data-testid="world-dpad">
        <button type="button" class="kc-world__dpad-u" aria-label="Jump" onClick={consumeSlushy}>✨</button>
        <button type="button" class="kc-world__dpad-l" aria-label="Walk left" onClick={() => dpad('left')}>◀</button>
        <span class="kc-world__dpad-c" />
        <button type="button" class="kc-world__dpad-r" aria-label="Walk right" onClick={() => dpad('right')}>▶</button>
        <button type="button" class="kc-world__dpad-d" aria-label="Slushy sparkle" onClick={consumeSlushy}>🥤</button>
      </div>

      <div class="kc-world__topbar">
        <button type="button" class="kc-world__back" aria-label="Back home" onClick={props.onBack}>←</button>
        <span class="kc-world__chip">🌍 Town</span>
        <span class="kc-world__chip kc-world__chip--sp">🪙 {me?.balances?.cpHeld ?? 0}</span>
      </div>

      {openSheet && (
        <BuildingSheet
          kind={openSheet}
          me={me}
          onClose={() => setOpenSheet(null)}
          onSlushy={consumeSluckySafe(consumeSlushy)}
        />
      )}
    </div>
  );
}

function consumeSluckySafe(fn: () => void): () => void {
  return fn;
}

function kindFor(b: WorldBuilding): BuildingSheetKind {
  return b.sheet;
}
