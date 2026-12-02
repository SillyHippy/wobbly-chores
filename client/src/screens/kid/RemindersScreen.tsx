// Reminders — every member makes their own daily reminders; a parent can also make one FOR any
// member and edit or delete any of them. Reminders show on Home (RemindersCard).

import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import './kid.css';
import { api, errorMessage, type HouseholdMember, type Reminder } from '../../lib/api';
import { cn } from '../../lib/format';
import type { MePayload } from '../../lib/types';
import { useOnline, useToasts } from '../../lib/use-kid-data';
import { Button, Card, EmptyState, Glyph, OfflineChip, Sheet, ToastStack } from './ui';

export function formatTimeOfDay(hhmm: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${suffix}`;
}

interface ChoreOption {
  id: string;
  title: string;
  emoji: string;
}

interface FormState {
  title: string;
  timeOfDay: string;
  choreId: string;
  forUserId: string;
}

export interface RemindersScreenProps {
  me?: MePayload | null;
  isParent?: boolean;
  onBack?: () => void;
  class?: string;
}

export function RemindersScreen(props: RemindersScreenProps) {
  const online = useOnline();
  const { toasts, push, dismiss } = useToasts();
  const selfId = props.me?.user.id ?? '';
  const isParent = Boolean(props.isParent);

  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [chores, setChores] = useState<ChoreOption[]>([]);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [errorText, setErrorText] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<FormState>({ title: '', timeOfDay: '08:00', choreId: '', forUserId: selfId });
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [editForm, setEditForm] = useState<FormState>({ title: '', timeOfDay: '08:00', choreId: '', forUserId: selfId });

  useEffect(() => {
    if (selfId && !form.forUserId) setForm((f) => ({ ...f, forUserId: selfId }));
  }, [selfId]);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const list = isParent ? await api.householdReminders() : await api.reminders();
      setReminders(list);
      setStatus('ok');
      setErrorText('');
    } catch (err) {
      setStatus('error');
      setErrorText(errorMessage(err));
    }
    // Pickers are best-effort: a failure only hides the optional pieces, never invents data.
    try {
      const res = await api.chores({ due: 'all', limit: 100 });
      setChores(res.chores.map((c) => ({ id: c.id, title: c.title, emoji: c.emoji ?? '🧹' })));
    } catch {
      setChores([]);
    }
    if (isParent) {
      try {
        setMembers(await api.householdMembers());
      } catch {
        setMembers([]);
      }
    }
  }, [isParent]);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; rows: Reminder[] }>();
    for (const r of reminders) {
      const key = r.userId;
      if (!map.has(key)) map.set(key, { name: r.userId === selfId ? 'Me' : r.userName ?? 'Member', rows: [] });
      map.get(key)!.rows.push(r);
    }
    for (const g of map.values()) g.rows.sort((a, b) => a.timeOfDay.localeCompare(b.timeOfDay));
    const entries = [...map.entries()];
    entries.sort((a, b) => (a[0] === selfId ? -1 : b[0] === selfId ? 1 : a[1].name.localeCompare(b[1].name)));
    return entries.map(([id, g]) => ({ id, ...g }));
  }, [reminders, selfId]);

  const toggleDone = async (r: Reminder) => {
    if (!online) {
      push('Ticking a reminder needs the internet.', 'warn');
      return;
    }
    try {
      const next = await api.setReminderDone(r.id, !r.doneToday);
      setReminders((list) => list.map((x) => (x.id === r.id ? next : x)));
    } catch (err) {
      push(errorMessage(err), 'warn');
    }
  };

  const valid = (f: FormState) => f.title.trim().length > 0 && /^([01]\d|2[0-3]):[0-5]\d$/.test(f.timeOfDay);

  const submit = async (e?: Event) => {
    e?.preventDefault();
    if (!valid(form) || busy) return;
    if (!online) {
      push('Reminders need the internet to save. Try again with signal.', 'warn');
      return;
    }
    setBusy(true);
    try {
      const input = { title: form.title.trim(), timeOfDay: form.timeOfDay, choreId: form.choreId || null };
      if (isParent && form.forUserId && form.forUserId !== selfId) await api.createReminderFor(form.forUserId, input);
      else if (isParent) await api.createReminderFor(selfId, input);
      else await api.createReminder(input);
      push('Reminder added ⏰', 'success');
      setForm((f) => ({ ...f, title: '', choreId: '' }));
      await load();
    } catch (err) {
      push(errorMessage(err), 'warn');
    } finally {
      setBusy(false);
    }
  };

  const canChange = (r: Reminder) => isParent || (r.userId === selfId && !r.createdByParent);

  const openEdit = (r: Reminder) => {
    setEditing(r);
    setEditForm({ title: r.title, timeOfDay: r.timeOfDay, choreId: r.choreId ?? '', forUserId: r.userId });
  };

  const saveEdit = async () => {
    if (!editing || !valid(editForm) || busy) return;
    setBusy(true);
    try {
      const input = { title: editForm.title.trim(), timeOfDay: editForm.timeOfDay, choreId: editForm.choreId || null };
      if (isParent) await api.updateHouseholdReminder(editing.id, input);
      else await api.updateReminder(editing.id, input);
      push('Reminder saved', 'success');
      setEditing(null);
      await load();
    } catch (err) {
      push(errorMessage(err), 'warn');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r: Reminder) => {
    if (busy) return;
    setBusy(true);
    try {
      if (isParent) await api.deleteHouseholdReminder(r.id);
      else await api.deleteReminder(r.id);
      push('Reminder deleted', 'info');
      setEditing(null);
      await load();
    } catch (err) {
      push(errorMessage(err), 'warn');
    } finally {
      setBusy(false);
    }
  };

  const fields = (f: FormState, set: (next: FormState) => void, idp: string, showFor: boolean) => (
    <div class="kc-rem-form">
      <label class="kc-rem-field">
        <span>What should we remind you about?</span>
        <input
          id={`${idp}-title`}
          class="kc-rem-input"
          type="text"
          maxLength={80}
          placeholder="Feed the fish"
          value={f.title}
          onInput={(e) => set({ ...f, title: (e.currentTarget as HTMLInputElement).value })}
        />
      </label>
      <div class="kc-rem-row">
        <label class="kc-rem-field">
          <span>Time every day</span>
          <input
            id={`${idp}-time`}
            class="kc-rem-input"
            type="time"
            value={f.timeOfDay}
            onInput={(e) => set({ ...f, timeOfDay: (e.currentTarget as HTMLInputElement).value })}
          />
        </label>
        {showFor && (
          <label class="kc-rem-field">
            <span>For</span>
            <select
              id={`${idp}-for`}
              class="kc-rem-input"
              value={f.forUserId}
              onChange={(e) => set({ ...f, forUserId: (e.currentTarget as HTMLSelectElement).value })}
            >
              {members.length === 0 && <option value={selfId}>Me</option>}
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.id === selfId ? `Me (${m.displayName})` : m.displayName}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label class="kc-rem-field">
        <span>Link a chore (optional)</span>
        <select
          id={`${idp}-chore`}
          class="kc-rem-input"
          value={f.choreId}
          onChange={(e) => set({ ...f, choreId: (e.currentTarget as HTMLSelectElement).value })}
        >
          <option value="">No chore</option>
          {chores.map((c) => (
            <option key={c.id} value={c.id}>{c.emoji} {c.title}</option>
          ))}
        </select>
      </label>
    </div>
  );

  return (
    <div class={cn('kc-screen', props.class)}>
      <div class="kc-screen__inner">
        <header class="kc-topbar">
          {props.onBack && (
            <button type="button" class="kc-icon-btn" aria-label="Back" onClick={props.onBack}>
              <Glyph name="back" />
            </button>
          )}
          <div class="kc-topbar__title">
            <h1>Reminders</h1>
            <p>{isParent ? 'Daily reminders for you and the family.' : 'Your own daily reminders.'}</p>
          </div>
          <div class="kc-topbar__right">
            <OfflineChip online={online} />
          </div>
        </header>

        <div class="kc-content">
          <Card tone="grape">
            <form onSubmit={submit} aria-label="New reminder">
              <strong class="kc-rem-heading">New reminder</strong>
              {fields(form, setForm, 'rem-new', isParent)}
              <Button type="submit" full size="md" loading={busy} disabled={!valid(form)}>Add reminder</Button>
            </form>
          </Card>

          {status === 'loading' && reminders.length === 0 && <p class="kc-rem-note">Loading your reminders…</p>}

          {status === 'error' && (
            <div class="kc-banner kc-banner--nudge" role="alert" data-testid="reminders-error">
              <span class="kc-banner__emoji" aria-hidden="true">⚠️</span>
              <div>
                <strong>Couldn't load reminders</strong>
                <p>{errorText || 'Check your connection.'}</p>
                <Button variant="secondary" size="sm" onClick={() => void load()}>Try again</Button>
              </div>
            </div>
          )}

          {status === 'ok' && reminders.length === 0 && (
            <EmptyState emoji="⏰" title="No reminders yet" body="Add one above and it will show up on Home." />
          )}

          {grouped.map((g) => (
            <section key={g.id} class="kc-rem-group" aria-label={`${g.name}'s reminders`}>
              {isParent && <h2 class="kc-rem-group__title">{g.name}</h2>}
              <ul class="kc-rem-list">
                {g.rows.map((r) => (
                  <li key={r.id} class="kc-rem-item" data-testid="reminder-row">
                    <span class="kc-rem-item__time">{formatTimeOfDay(r.timeOfDay)}</span>
                    <span class="kc-rem-item__main">
                      <strong>{r.title}</strong>
                      {r.choreTitle && <small>{r.choreEmoji ?? '🧹'} {r.choreTitle}</small>}
                      {r.createdByParent && <small>👨‍👩‍👧 Set by {r.createdByName ?? 'a grown-up'}</small>}
                      {r.quiet && <small>🔕 Quiet hours — shows here, no buzz</small>}
                    </span>
                    {r.userId === selfId ? (
                      <button
                        type="button"
                        class={cn('kc-rem-btn kc-rem-done', r.doneToday && 'is-done')}
                        aria-pressed={r.doneToday}
                        data-testid="reminder-done"
                        aria-label={r.doneToday ? `Undo done for ${r.title}` : `Mark ${r.title} done`}
                        onClick={() => void toggleDone(r)}
                      >
                        {r.doneToday ? 'Done ✓' : 'Done?'}
                      </button>
                    ) : (
                      r.doneToday && <span class="kc-rem-chip">Done today ✓</span>
                    )}
                    {canChange(r) && (
                      <span class="kc-rem-item__actions">
                        <button type="button" class="kc-rem-btn" aria-label={`Edit ${r.title}`} onClick={() => openEdit(r)}>Edit</button>
                        <button type="button" class="kc-rem-btn kc-rem-btn--danger" aria-label={`Delete ${r.title}`} onClick={() => void remove(r)}>Delete</button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>

      <Sheet
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit reminder"
        subtitle={editing && isParent ? `For ${editing.userId === selfId ? 'me' : editing.userName ?? 'a member'}` : undefined}
        footer={
          <div class="kc-row" style={{ gap: '8px' }}>
            <Button variant="ghost" size="md" onClick={() => setEditing(null)}>Cancel</Button>
            <Button full size="md" onClick={() => void saveEdit()} loading={busy} disabled={!valid(editForm)}>Save</Button>
          </div>
        }
      >
        {fields(editForm, setEditForm, 'rem-edit', false)}
      </Sheet>

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

/* Home card: today's reminders with per-day done ticks. dueState comes from the server's family clock,
   never the phone clock. Honest states only: loading shows nothing, a failure says so (no invented reminders). */
export function RemindersCard(props: { onOpen?: () => void; limit?: number }) {
  const [rows, setRows] = useState<Reminder[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .reminders()
      .then((list) => {
        setRows(list);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sorted = useMemo(() => [...(rows ?? [])].sort((a, b) => a.timeOfDay.localeCompare(b.timeOfDay)), [rows]);
  const total = sorted.length;
  const doneCount = sorted.filter((r) => r.doneToday).length;
  const nextId = sorted.find((r) => !r.doneToday && r.dueState !== 'upcoming')?.id ?? sorted.find((r) => !r.doneToday)?.id ?? null;
  // Compact Home shows the next unfinished reminders, not already-completed rows.
  // The default remains unchanged for legacy Home and its existing regressions.
  const visible = props.limit == null ? sorted :
    sorted.filter((r) => !r.doneToday).slice(0, Math.max(0, props.limit));

  const tick = async (r: Reminder) => {
    setBusyId(r.id);
    try {
      const next = await api.setReminderDone(r.id, !r.doneToday);
      setRows((list) => (list ?? []).map((x) => (x.id === r.id ? next : x)));
    } catch {
      setFailed(true);
    } finally {
      setBusyId(null);
    }
  };

  if (failed) {
    return (
      <Card>
        <p class="kc-rem-note" data-testid="home-reminders-error">Couldn't load your reminders right now.</p>
        <button type="button" class="kc-rem-btn" onClick={load}>Try again</button>
      </Card>
    );
  }
  if (rows === null) return null;

  const dueLabel = (r: Reminder) =>
    r.doneToday ? 'Done' : r.dueState === 'upcoming' && r.minutesUntil != null ? (r.minutesUntil < 60 ? `in ${r.minutesUntil} min` : `in ${Math.round(r.minutesUntil / 60)} h`) : r.dueState === 'now' ? 'now' : r.dueState === 'overdue' ? 'earlier today' : '';

  return (
    <Card tone="grape" class="kc-rem-card">
      <div class="kc-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <strong class="kc-rem-heading" data-testid="home-reminders">⏰ Reminders</strong>
        {props.onOpen && (
          <button type="button" class="kc-rem-btn" onClick={props.onOpen}>{total ? 'See all' : 'Add one'}</button>
        )}
      </div>
      {total === 0 ? (
        <p class="kc-rem-note">No reminders yet. Make one so you never forget a job.</p>
      ) : (
        <>
          {doneCount === total && (
            <p class="kc-rem-note" data-testid="home-reminders-alldone">
              {total === 1 ? 'Your reminder is done today. 🎉' : `All ${total} reminders done today. 🎉`}
            </p>
          )}
          <ul class="kc-rem-list">
            {visible.map((r) => (
              <li key={r.id} class={cn('kc-rem-item', r.id === nextId && 'is-next', r.doneToday && 'is-done')} data-testid="home-reminder-row">
                <span class="kc-rem-item__time">{formatTimeOfDay(r.timeOfDay)}</span>
                <span class="kc-rem-item__main">
                  <strong>{r.title}</strong>
                  {dueLabel(r) && <small>{dueLabel(r)}</small>}
                  {r.choreTitle && <small>{r.choreEmoji ?? '🧹'} {r.choreTitle}</small>}
                  {r.createdByParent && <small>👨‍👩‍👧 Set by {r.createdByName ?? 'a grown-up'}</small>}
                  {r.quiet && <small>🔕 Quiet hours — no buzz</small>}
                </span>
                <button
                  type="button"
                  class={cn('kc-rem-btn kc-rem-done', r.doneToday && 'is-done')}
                  aria-pressed={r.doneToday}
                  disabled={busyId === r.id}
                  data-testid="home-reminder-done"
                  aria-label={r.doneToday ? `Undo done for ${r.title}` : `Mark ${r.title} done`}
                  onClick={() => void tick(r)}
                >
                  {r.doneToday ? 'Done ✓' : 'Done?'}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
