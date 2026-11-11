import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { AdminApi } from './api';
import type { AdminUser, QueuePayload, RuntimeSettings, StepUpRequest } from './types';

export interface ToastOptions {
  body?: string;
  tone?: 'success' | 'error' | 'info';
  /** ms; defaults to 4200 */
  duration?: number;
}

export interface AdminRuntime {
  api: AdminApi;
  user: AdminUser;
  role: 'admin' | 'coadmin';
  /** True when every loader is showing fixtures (no server reachable). */
  demo: boolean;
  settings: RuntimeSettings;
  users: AdminUser[];
  counts: QueuePayload['counts'];
  /**
   * Resolves to a single-use step-up token, or null when the parent backs out.
   * Admin self-approves with PIN + hold; co-admin routes to Joseph's phone.
   */
  requestStepUp: (request: StepUpRequest) => Promise<string | null>;
  toast: (message: string, options?: ToastOptions) => void;
  refreshCounts: () => void;
  setDemo: (demo: boolean) => void;
}

export const AdminContext = createContext<AdminRuntime | null>(null);

export function useAdmin(): AdminRuntime {
  const runtime = useContext(AdminContext);
  if (!runtime) throw new Error('useAdmin must be used inside <AdminDashboard>');
  return runtime;
}

/** Kids only — used by nudges, points adjust, chat logs and AI opt-in. */
export function kidsOf(users: AdminUser[]): AdminUser[] {
  return users.filter((user) => user.role === 'member');
}
