export interface PressEnvironment {
  enabled: boolean;
  reducedMotion: boolean;
  vibrate?: (duration: number) => boolean;
}

/** Best-effort feedback. Unsupported/blocked vibration must never break an action. */
export function pressFeedback(environment?: PressEnvironment): boolean {
  try {
    const env = environment ?? {
      enabled: typeof document !== 'undefined' && document.documentElement.dataset.ui === 'v2',
      reducedMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
      vibrate: typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
        ? (duration: number) => navigator.vibrate(duration) : undefined
    };
    if (!env.enabled || env.reducedMotion || !env.vibrate) return false;
    return env.vibrate(10);
  } catch {
    return false;
  }
}

/** Delegation covers native and shared buttons, including keyboard activation. */
export function installPressFeedback(root: Document): () => void {
  const onClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return;
    pressFeedback();
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
