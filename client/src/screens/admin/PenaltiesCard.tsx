// Red-team H2: open recheck penalties, with a Waive control (settled_via = 'waived', no ledger write).
// A penalty only blocks re-claiming that chore today; waiving gives the kid a fresh start now.
import { useState } from 'preact/hooks';
import { useAdmin } from './context';
import { useAsync } from './hooks';
import { Badge, Btn, Card } from './ui';

export interface OpenPenalty {
  id: string;
  userId: string;
  userName: string;
  choreId: string;
  choreTitle: string;
  localDay: string;
  sendbackCount: number;
  outstanding: { cp: number; ep: number; sc: number };
  blocksReclaimToday: boolean;
}

export function PenaltiesCard() {
  const admin = useAdmin();
  const state = useAsync<OpenPenalty[]>(() => admin.api.get<OpenPenalty[]>('/admin/penalties'), [admin.api]);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = state.data ?? [];
  if (!rows.length) return null;

  const waive = async (p: OpenPenalty) => {
    if (busy) return;
    setBusy(p.id);
    try {
      const token = await admin.requestStepUp({
        action: 'penalty.waive',
        entityType: 'recheck_penalty',
        entityId: p.id,
        summary: `Waive ${p.userName}'s recheck on \u201c${p.choreTitle}\u201d (${p.outstanding.cp} pts)`,
        detail: 'Nothing is taken from their balance and they can claim the chore again right away.'
      });
      if (!token) return;
      await admin.api.post(`/admin/penalties/${p.id}/waive`, { reason: 'waived from the review queue' }, { stepUp: token });
      admin.toast('Penalty waived', { tone: 'success', body: `${p.userName} \u00b7 ${p.choreTitle}` });
      state.reload();
    } catch (err) {
      admin.toast('Could not waive that penalty', { tone: 'error', body: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card class="wc-penalties">
      <div data-testid="open-penalties">
        <h2 style={{ margin: '0 0 6px', fontSize: '16px' }}>Open rechecks</h2>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '6px' }}>
          {rows.map((p) => (
            <li key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '14px' }}>
              <span>
                {`${p.userName} \u00b7 ${p.choreTitle} \u00b7 ${p.outstanding.cp} pts `}
                {p.blocksReclaimToday ? <Badge tone="amber">blocks today</Badge> : <Badge tone="neutral">{p.localDay}</Badge>}
              </span>
              <Btn size="sm" variant="secondary" loading={busy === p.id} onClick={() => void waive(p)}>Waive</Btn>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

export default PenaltiesCard;
