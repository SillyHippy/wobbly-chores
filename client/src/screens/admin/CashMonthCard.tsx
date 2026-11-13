// Cash safety (red-team B2): "how much real money have we promised this month?" in one card.
// Reads GET /admin/cash (promised = requested + approved, fulfilled = handed over), per child and
// against the household budget, plus the open payout batches (owner can settle a fully-paid batch).
import { useState } from 'preact/hooks';
import { useAdmin } from './context';
import { useAsync } from './hooks';
import { Badge, Btn, Card } from './ui';
import { money } from './utils';

export interface CashSummary {
  month: string;
  budgetCents: number;
  promisedCents: number;
  fulfilledCents: number;
  totalCommittedCents: number;
  remainingBudgetCents: number;
  perChildDefaultCapCents: number;
  children: Array<{ userId: string; displayName: string; rewardMode: string; capCents: number; promisedCents: number; fulfilledCents: number }>;
  batches: Array<{ id: string; mode: string; periodStart: string; periodEnd: string; status: string; totalCents: number; itemCount: number; openItems: number }>;
}

/** Percent of the household budget already committed (promised + fulfilled), 0..100. */
export function budgetUsedPct(s: Pick<CashSummary, 'budgetCents' | 'totalCommittedCents'>): number {
  if (!s.budgetCents) return s.totalCommittedCents > 0 ? 100 : 0;
  return Math.min(100, Math.round((s.totalCommittedCents / s.budgetCents) * 100));
}

export function CashMonthCard() {
  const admin = useAdmin();
  const state = useAsync<CashSummary>(() => admin.api.get<CashSummary>('/admin/cash'), [admin.api]);
  const [busy, setBusy] = useState<string | null>(null);
  const s = state.data;
  if (!s) return state.error ? <p class="wc-muted wc-small" data-testid="cash-month-error">Cash totals could not load: {state.error}</p> : null;

  const settle = async (batchId: string) => {
    if (busy) return;
    setBusy(batchId);
    try {
      const token = await admin.requestStepUp({ action: 'cash.settle', entityType: 'cashout_batch', entityId: batchId, summary: 'Close this payout batch (everything in it is paid or declined)' });
      if (!token) return;
      await admin.api.post(`/admin/cash/batches/${batchId}/settle`, {}, { stepUp: token });
      admin.toast('Batch settled', { tone: 'success' });
      state.reload();
    } catch (err) {
      admin.toast('Could not settle the batch', { tone: 'error', body: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const pct = budgetUsedPct(s);
  return (
    <Card class="wc-cashmonth">
      <div data-testid="cash-month">
        <h2 style={{ margin: 0, fontSize: '17px' }}>Real money this month</h2>
        <p class="wc-muted wc-small" style={{ margin: '2px 0 8px' }}>
          <strong data-testid="cash-promised">{money(s.promisedCents)}</strong> promised ·{' '}
          <strong data-testid="cash-fulfilled">{money(s.fulfilledCents)}</strong> handed over · budget {money(s.budgetCents)} ({pct}% used)
        </p>
        <div role="progressbar" aria-label="Monthly cash budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ height: '8px', borderRadius: '4px', background: 'var(--wc-surface-sunk, #f3f1fa)', overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: pct >= 90 ? 'var(--wc-red, #e5484d)' : 'var(--wc-mint, #2fd3b4)' }} />
        </div>
        <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: '4px' }}>
          {s.children.map((c) => (
            <li key={c.userId} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '14px', minHeight: '28px' }} data-testid={`cash-child-${c.userId}`}>
              <span>{c.displayName}{c.rewardMode === 'internal' ? ' · in-app only' : ''}</span>
              <span>{money(c.promisedCents + c.fulfilledCents)} of {money(c.capCents)} cap</span>
            </li>
          ))}
        </ul>
        {s.batches.filter((b) => b.status === 'open').map((b) => (
          <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginTop: '8px', fontSize: '14px' }}>
            <span>
              <Badge tone="neutral">{b.mode}</Badge> {b.periodStart}{b.periodEnd !== b.periodStart ? ` → ${b.periodEnd}` : ''} · {money(b.totalCents)} · {b.itemCount} item{b.itemCount === 1 ? '' : 's'}
              {b.openItems ? ` · ${b.openItems} to hand over` : ''}
            </span>
            {admin.role === 'admin' && b.openItems === 0 && b.itemCount > 0 ? (
              <Btn size="sm" variant="secondary" loading={busy === b.id} onClick={() => void settle(b.id)}>Settle</Btn>
            ) : null}
          </div>
        ))}
      </div>
    </Card>
  );
}

export default CashMonthCard;
