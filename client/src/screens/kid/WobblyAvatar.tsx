/* ==========================================================================
   WobblyAvatar.tsx — DOM adapter for the kid avatar in av_wobbly.ts.

   Same shape as PetStage/PetView: the string builder is the source of truth,
   this component memoises its output per (color, loadout, view) and drops it
   into the page. No data fetching, no persistence, no layout beyond the
   square the caller asks for.
   ========================================================================== */

import { useMemo } from 'preact/hooks';
import {
  WOBBLY_ANIM_CSS,
  WOBBLY_MARKERS,
  buildWobblyAvatar,
  type WobblyAvatarItem
} from '../../pet/av_wobbly';

export interface WobblyAvatarProps {
  /** Equipped cosmetics (slug/svgKey/slot/colorHex) — closet EquippedItems fit directly. */
  equipped?: WobblyAvatarItem[];
  /** The kid's flat skin colour. */
  color?: string | null;
  /** Square size in px (default 150 — the closet preview's size). */
  size?: number;
  /** Idle bob + breathe. Off while a "whoa" beat plays, like PetStage. */
  animate?: boolean;
  /** Back view for turntables; default front. */
  view?: 'front' | 'back';
  className?: string;
  ariaLabel?: string;
  onClick?: () => void;
}

/** Stable memo key: every field that changes the rendered markup. */
function loadoutKey(items: WobblyAvatarItem[], color: string, view: string): string {
  const worn = items
    .map((i) => `${i.slot ?? ''}:${i.svgKey ?? i.slug}:${i.colorHex ?? ''}`)
    .sort()
    .join('|');
  return `${color}|${view}|${worn}`;
}

export function WobblyAvatar(props: WobblyAvatarProps) {
  const size = props.size ?? 150;
  const equipped = props.equipped ?? [];
  const color = props.color || '';
  const view = props.view === 'back' ? 'back' : 'front';
  const animate = props.animate !== false;

  const markup = useMemo(
    () =>
      buildWobblyAvatar({
        color,
        equipped,
        view,
        label: props.ariaLabel
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadoutKey(equipped, color, view), props.ariaLabel]
  );

  const classes = [
    WOBBLY_MARKERS.stage,
    animate ? WOBBLY_MARKERS.anim : '',
    props.className ?? ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      class={classes}
      style={{ width: `${size}px`, height: `${size}px`, '--kc-i': '0' } as Record<string, string>}
      role="img"
      aria-label={props.ariaLabel ?? 'Your Wobbly avatar'}
      onClick={props.onClick}
      data-testid="wobbly-avatar"
    >
      <style>{WOBBLY_ANIM_CSS}</style>
      <div style={{ width: `${size}px`, height: `${size}px` }} dangerouslySetInnerHTML={{ __html: markup }} />
    </div>
  );
}
