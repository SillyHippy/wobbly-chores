import { useEffect, useState } from 'preact/hooks';
import { api, getToken, type FeatureFlags } from './api';
import { has3D } from '../engine/speciesMap';

const STORAGE_KEY = 'kc.featureFlags';

const DEFAULT_FLAGS: FeatureFlags = {
  'ui.gallery': false,
  'ui.v2': false,
  'engine3d.enabled': false,
  'engine3d.species': '',
  'house.v2': false,
  'chores.steps_v2': false,
  'push.enabled': false,
  'pets.social': false,
  'avatar.ragdoll': false
};

let currentFlags = readCache();
let inFlight: Promise<FeatureFlags> | null = null;
let inFlightToken: string | null = null;
const listeners = new Set<(flags: FeatureFlags) => void>();

function readCache(): FeatureFlags {
  if (!getToken()) return { ...DEFAULT_FLAGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULT_FLAGS, ...(JSON.parse(raw) as Partial<FeatureFlags>) };
  } catch {
    // Storage can be disabled in private browsing; defaults remain safe.
  }
  return { ...DEFAULT_FLAGS };
}

function publish(flags: FeatureFlags): void {
  currentFlags = { ...DEFAULT_FLAGS, ...flags };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentFlags));
  } catch {
    // The in-memory value still serves this page.
  }
  for (const listener of listeners) listener(currentFlags);
}

export function getFeatureFlags(): FeatureFlags {
  return { ...currentFlags };
}

export function isFeatureEnabled(key: Exclude<keyof FeatureFlags, 'engine3d.species'>): boolean {
  return currentFlags[key];
}

export function refreshFeatureFlags(): Promise<FeatureFlags> {
  const token = getToken();
  if (!token) {
    publish({ ...DEFAULT_FLAGS });
    return Promise.resolve(getFeatureFlags());
  }
  if (!inFlight || inFlightToken !== token) {
    inFlightToken = token;
    inFlight = api.featureFlags()
      .then((flags) => {
        if (getToken() === token) publish(flags);
        return getFeatureFlags();
      })
      .catch(() => getFeatureFlags())
      .finally(() => {
        if (inFlightToken === token) {
          inFlight = null;
          inFlightToken = null;
        }
      });
  }
  return inFlight;
}

export function useFlag(key: Exclude<keyof FeatureFlags, 'engine3d.species'>): boolean {
  const [enabled, setEnabled] = useState(() => currentFlags[key]);
  useEffect(() => {
    const update = (flags: FeatureFlags) => setEnabled(flags[key]);
    listeners.add(update);
    void refreshFeatureFlags();
    update(currentFlags);
    return () => {
      listeners.delete(update);
    };
  }, [key]);
  return enabled;
}

export function useEngine3D(speciesId: string | undefined): boolean {
  const evaluate = (flags: FeatureFlags) => has3D(speciesId ?? '', flags['engine3d.enabled'], flags['engine3d.species']);
  const [enabled, setEnabled] = useState(() => evaluate(currentFlags));
  useEffect(() => {
    const update = (flags: FeatureFlags) => setEnabled(evaluate(flags));
    listeners.add(update);
    update(currentFlags);
    void refreshFeatureFlags();
    return () => { listeners.delete(update); };
  }, [speciesId]);
  return enabled;
}

