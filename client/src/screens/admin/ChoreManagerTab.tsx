import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  FileJson,
  LayoutGrid,
  Plus,
  Sparkles,
  Trash2,
  Wand2
} from 'lucide-preact';
import { errorMessage } from './api';
import { useAdmin } from './context';
import { demoChores, HOUSEHOLD_EMOJIS } from './demo';
import { useAsync, useRooms } from './hooks';
import type { AdminChore, RepeatPolicy, RoomOption } from './types';
import {
  Badge,
  Btn,
  Card,
  Chip,
  EmptyState,
  Field,
  IconBtn,
  SearchInput,
  SectionLabel,
  Segmented,
  Select,
  Sheet,
  Stepper,
  TextArea,
  TextField,
  Toggle,
  useToast,
  LoadError,
  RoomsStatus
} from './ui';
import { cls, uid } from './utils';

const REPEAT_OPTIONS: Array<{ value: RepeatPolicy; label: string }> = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'once', label: 'One time' },
  { value: 'always', label: 'Always available' }
];

interface ValidationIssue {
  field?: string;
  message: string;
  severity: 'error' | 'warning';
}

function blankChore(rooms: RoomOption[]): AdminChore {
  // Rooms come from GET /api/v1/rooms; until they load the draft has no room yet.
  const room = rooms[0];
  return {
    id: '',
    title: '',
    emoji: '🧹',
    roomTag: room?.roomTag ?? '',
    roomName: room?.name ?? '',
    pointsBase: 20,
    deepCleanBonus: 0,
    deepCleanEnabled: false,
    deepCleanTasks: [],
    detailedInstructions: '',
    steps: [''],
    checklist: [''],
    isDaily: true,
    bigChore: false,
    repeatPolicy: 'daily',
    estimatedMinutes: 10,
    focusHint: null,
    active: true,
    version: 0
  };
}

export function validateChore(chore: AdminChore, existing: AdminChore[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!chore.title.trim()) issues.push({ field: 'title', message: 'A chore needs a title kids can read.', severity: 'error' });
  if (chore.pointsBase < 1) issues.push({ field: 'pointsBase', message: 'Points must be at least 1.', severity: 'error' });
  if (chore.pointsBase > 500) issues.push({ field: 'pointsBase', message: 'Keep a single chore under 500 points — split it instead.', severity: 'error' });
  if (!chore.steps.filter((step) => step.trim()).length) {
    issues.push({ field: 'steps', message: 'No micro-steps yet — Focus Mode will show an empty screen.', severity: 'warning' });
  }
  if (!chore.checklist.filter((line) => line.trim()).length) {
    issues.push({ field: 'checklist', message: 'No observable checklist lines — the reviewer has nothing to verify.', severity: 'warning' });
  }
  if (chore.deepCleanBonus > 0 && !chore.deepCleanTasks.filter((task) => task.trim()).length) {
    issues.push({ field: 'deepCleanTasks', message: 'A deep-clean bonus needs at least one deep-clean task.', severity: 'error' });
  }
  const duplicate = existing.find(
    (other) =>
      other.id !== chore.id &&
      other.roomTag === chore.roomTag &&
      other.title.trim().toLowerCase() === chore.title.trim().toLowerCase()
  );
  if (duplicate) {
    issues.push({ message: `“${duplicate.title.trim()}” already exists in ${chore.roomName}. This would create a second one.`, severity: 'warning' });
  }
  return issues;
}

export function ChoreManagerTab({ query }: { query: string }) {
  const { api, demo, requestStepUp } = useAdmin();
  const toast = useToast();

  const { data, loading, error: loadError, demo: demoMode, reload, setData } = useAsync(
    () => api.get<AdminChore[]>('/chores', { due: 'all', limit: 100 }),
    [],
    demoChores
  );

  const roomsState = useRooms(api);
  const rooms = roomsState.rooms;
  const [roomFilter, setRoomFilter] = useState('all');
  const [localQuery, setLocalQuery] = useState('');
  const [editor, setEditor] = useState<{ mode: 'new' | 'edit'; draft: AdminChore } | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templates, setTemplates] = useState<Array<{
    id: string; title: string; emoji: string; roomTag: string; pointsBase: number; minutes: number;
    steps: string[]; checklist: string[]; deepCleanTasks: string[]; deepCleanBonus: number;
  }>>([]);
  const [calendar, setCalendar] = useState<Array<{ day: string; kid: string; chore: string; status: string; points: number }> | null>(null);
  const [archiveFor, setArchiveFor] = useState<AdminChore | null>(null);

  /* A draft opened before the rooms arrived gets the first real room once they do. */
  useEffect(() => {
    if (!editor || editor.draft.roomTag || !rooms.length) return;
    setEditor({ ...editor, draft: { ...editor.draft, roomTag: rooms[0].roomTag, roomName: rooms[0].name } });
  }, [editor, rooms]);

  const isDemo = demo || demoMode;
  const chores = data ?? [];
  const search = `${query} ${localQuery}`.trim().toLowerCase();

  const filtered = useMemo(
    () =>
      chores.filter((chore) => {
        if (roomFilter !== 'all' && chore.roomTag !== roomFilter) return false;
        if (!search) return true;
        return `${chore.title} ${chore.roomName} ${chore.emoji}`.toLowerCase().includes(search);
      }),
    [chores, roomFilter, search]
  );

  const grouped = useMemo(() => {
    const map = new Map<string, { room: RoomOption; chores: AdminChore[] }>();
    filtered.forEach((chore) => {
      const room = rooms.find((candidate) => candidate.roomTag === chore.roomTag) ?? {
        roomTag: chore.roomTag,
        name: chore.roomName || chore.roomTag,
        emoji: '🏠'
      };
      const entry = map.get(chore.roomTag) ?? { room, chores: [] };
      entry.chores.push(chore);
      map.set(chore.roomTag, entry);
    });
    return Array.from(map.values()).sort((a, b) => a.room.name.localeCompare(b.room.name));
  }, [filtered, rooms]);

  const totalPoints = filtered.reduce((sum, chore) => sum + chore.pointsBase, 0);

  const openNew = useCallback(() => {
    setEditor({ mode: 'new', draft: blankChore(rooms) });
  }, [rooms]);

  const openTemplates = useCallback(async () => {
    setTemplateOpen(true);
    if (demo) return;
    try {
      setTemplates(await api.get('/admin/chore-templates'));
    } catch (caught) {
      toast('Could not load templates', { body: errorMessage(caught), tone: 'error' });
    }
  }, [api, demo, toast]);

  const useTemplate = (template: (typeof templates)[number]) => {
    const room = rooms.find((item) => item.roomTag === template.roomTag) ?? rooms[0];
    setEditor({
      mode: 'new',
      draft: {
        ...blankChore(rooms),
        title: template.title,
        emoji: template.emoji,
        roomTag: room?.roomTag ?? template.roomTag,
        roomName: room?.name ?? template.roomTag,
        pointsBase: template.pointsBase,
        estimatedMinutes: template.minutes,
        steps: template.steps,
        checklist: template.checklist,
        deepCleanTasks: template.deepCleanTasks,
        deepCleanBonus: template.deepCleanBonus,
        deepCleanEnabled: template.deepCleanTasks.length > 0,
      },
    });
    setTemplateOpen(false);
  };

  const renewChore = async (chore: AdminChore) => {
    const today = new Date().toISOString().slice(0, 10);
    const end = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const stepUp = await requestStepUp({
      action: 'chore.renew',
      entityType: 'chore',
      entityId: chore.id,
      summary: `Renew “${chore.title}”`,
      detail: `Open it again from ${today} to ${end}. Old claims stay as they are.`,
      fast: false,
    });
    if (!stepUp) return;
    try {
      await api.post(`/chores/${chore.id}/renew`, { availableFrom: today, availableTo: end }, { stepUp });
      toast(`Renewed ${chore.title}`, { tone: 'success' });
      reload();
    } catch (caught) {
      toast('Could not renew that chore', { body: errorMessage(caught), tone: 'error' });
    }
  };

  const openCalendar = async () => {
    try {
      setCalendar(demo ? [] : await api.get('/admin/calendar'));
    } catch (caught) {
      toast('Could not load the calendar', { body: errorMessage(caught), tone: 'error' });
    }
  };

  const openEdit = useCallback(async (chore: AdminChore) => {
    if (isDemo) {
      setEditor({ mode: 'edit', draft: { ...chore } });
      return;
    }
    try {
      const detail = await api.get<{
        id: string;
        title: string;
        emoji: string;
        roomTag: string;
        roomName?: string;
        pointsBase: number;
        deepCleanBonus: number;
        deepClean?: { enabled: boolean; tasks: string[] };
        detailedInstructions: string;
        steps: string[];
        checklist: Array<{ id: string; text: string }>;
        isDaily: boolean;
        bigChore: boolean;
        repeatPolicy: RepeatPolicy;
        estimatedMinutes: number | null;
        focusHint: string | null;
        version: number;
      }>(`/chores/${chore.id}`);
      setEditor({
        mode: 'edit',
        draft: {
          ...chore,
          ...detail,
          roomName: detail.roomName ?? chore.roomName,
          deepCleanEnabled: detail.deepClean?.enabled ?? chore.deepCleanEnabled,
          deepCleanTasks: detail.deepClean?.tasks ?? chore.deepCleanTasks,
          checklist: (detail.checklist ?? []).map((line) => line.text),
          version: detail.version ?? chore.version
        }
      });
    } catch {
      setEditor({ mode: 'edit', draft: { ...chore } });
    }
  }, [api, isDemo]);

  const saveChore = useCallback(async (draft: AdminChore) => {
    const issues = validateChore(draft, chores);
    if (issues.some((issue) => issue.severity === 'error')) return;

    const stepUp = await requestStepUp({
      action: draft.id ? 'chore.update' : 'chore.create',
      entityType: 'chore',
      entityId: draft.id || null,
      summary: draft.id ? `Update “${draft.title}”` : `Publish “${draft.title}” to ${draft.roomName}`,
      detail: `${draft.pointsBase} base points${draft.deepCleanBonus ? ` + ${draft.deepCleanBonus} deep clean` : ''} · ${
        draft.steps.filter(Boolean).length
      } focus steps · ${draft.checklist.filter(Boolean).length} checklist lines.`,
      fast: false
    });
    if (!stepUp) return;

    const payload = {
      title: draft.title.trim(),
      emoji: draft.emoji,
      roomTag: draft.roomTag,
      pointsBase: draft.pointsBase,
      deepCleanBonus: draft.deepCleanBonus,
      detailedInstructions: draft.detailedInstructions,
      steps: draft.steps.map((step) => step.trim()).filter(Boolean),
      deepCleanTasks: draft.deepCleanTasks.map((task) => task.trim()).filter(Boolean),
      checklist: draft.checklist.map((line) => line.trim()).filter(Boolean).map((text) => ({ text, required: true })),
      isDaily: draft.isDaily,
      bigChore: draft.bigChore,
      repeatPolicy: draft.repeatPolicy,
      shared: draft.shared === true,
      deepCleanEnabled: draft.deepCleanEnabled,
      estimatedMinutes: draft.estimatedMinutes,
      focusHint: draft.focusHint,
      sortOrder: 10
    };

    try {
      if (!isDemo) {
        if (draft.id) {
          await api.patch(`/chores/${draft.id}`, payload, { stepUp, headers: { 'If-Match': String(draft.version) } });
        } else {
          await api.post('/chores', payload, { stepUp });
        }
      }
      if (draft.id) {
        setData((current) => current?.map((chore) => (chore.id === draft.id ? { ...chore, ...draft, version: chore.version + 1 } : chore)));
      } else {
        setData((current) => [
          ...(current ?? []),
          { ...draft, id: `ch_${uid().slice(0, 8)}`, version: 1, roomName: rooms.find((room) => room.roomTag === draft.roomTag)?.name ?? draft.roomTag }
        ]);
      }
      setEditor(null);
      toast(draft.id ? 'Chore updated' : 'Chore published', {
        body: `${draft.title} · ${draft.pointsBase} pts · live on the job board`,
        tone: 'success'
      });
    } catch (caught) {
      toast('Could not save that chore', { body: errorMessage(caught), tone: 'error', duration: 6000 });
    }
  }, [api, chores, isDemo, requestStepUp, rooms, setData, toast]);

  const archiveChore = useCallback(async (chore: AdminChore) => {
    const stepUp = await requestStepUp({
      action: 'chore.archive',
      entityType: 'chore',
      entityId: chore.id,
      summary: `Archive “${chore.title}”`,
      detail: 'It disappears from the job board. Pending claims survive and can still be reviewed.',
      danger: true
    });
    if (!stepUp) return;
    try {
      if (!isDemo) await api.del(`/chores/${chore.id}`, undefined, { stepUp });
      setData((current) => current?.map((item) => (item.id === chore.id ? { ...item, active: false } : item)));
      setArchiveFor(null);
      toast('Chore archived', { body: chore.title, tone: 'info' });
    } catch (caught) {
      toast('Could not archive', { body: errorMessage(caught), tone: 'error' });
    }
  }, [api, isDemo, requestStepUp, setData, toast]);

  const createBatch = useCallback(async (drafts: AdminChore[]) => {
    if (!drafts.length) return;
    const total = drafts.reduce((sum, draft) => sum + draft.pointsBase, 0);
    const stepUp = await requestStepUp({
      action: 'chore.batch.create',
      entityType: 'chore',
      entityId: null,
      summary: `Publish ${drafts.length} chore${drafts.length === 1 ? '' : 's'} → ${total} points total`,
      detail: 'One transaction. Rooms are created if they do not exist. Every row is written to the audit log with the full payload.'
    });
    if (!stepUp) return;

    try {
      if (!isDemo) {
        await api.post(
          '/chores:batch',
          {
            dryRun: false,
            rooms: rooms
              .filter((room) => drafts.some((draft) => draft.roomTag === room.roomTag))
              .map((room) => ({ roomTag: room.roomTag, name: room.name, emoji: room.emoji })),
            chores: drafts.map((draft, index) => ({
              clientRef: `paste-${index + 1}`,
              title: draft.title,
              emoji: draft.emoji,
              roomTag: draft.roomTag,
              pointsBase: draft.pointsBase,
              deepCleanBonus: draft.deepCleanBonus,
              detailedInstructions: draft.detailedInstructions,
              steps: draft.steps.filter(Boolean),
              deepCleanTasks: draft.deepCleanTasks.filter(Boolean),
              checklist: draft.checklist.filter(Boolean),
              isDaily: draft.isDaily,
              bigChore: draft.bigChore,
              repeatPolicy: draft.repeatPolicy
            }))
          },
          { stepUp }
        );
      }
      setData((current) => [
        ...(current ?? []),
        ...drafts.map((draft) => ({
          ...draft,
          id: `ch_${uid().slice(0, 8)}`,
          version: 1,
          roomName: rooms.find((room) => room.roomTag === draft.roomTag)?.name ?? draft.roomTag
        }))
      ]);
      setBatchOpen(false);
      toast(`${drafts.length} chores published`, { body: `${total} points added to the board`, tone: 'success' });
    } catch (caught) {
      toast('Batch failed — nothing was created', { body: errorMessage(caught), tone: 'error', duration: 7000 });
    }
  }, [api, isDemo, requestStepUp, rooms, setData, toast]);

  return (
    <div class="wc-page">
      <div class="wc-pagehead">
        <div class="wc-pagehead__text">
          <div class="wc-pagehead__eyebrow">Job board · {chores.length} chores</div>
          <h1 class="wc-h1">Chores</h1>
          <p class="wc-pagehead__sub">
            {filtered.length} shown · {totalPoints} base points · kids pick their own work from this board.
          </p>
        </div>
        <div class="wc-pagehead__actions">
          <Btn variant="secondary" icon={<LayoutGrid size={16} />} onClick={() => void openTemplates()}>
            Add from template
          </Btn>
          <Btn variant="secondary" onClick={() => void openCalendar()}>
            Calendar
          </Btn>
          <Btn variant="secondary" icon={<ClipboardPaste size={16} />} onClick={() => setBatchOpen(true)}>
            Batch add
          </Btn>
          <Btn variant="ink" icon={<Plus size={16} />} onClick={openNew}>
            New chore
          </Btn>
        </div>
      </div>

      {isDemo ? (
        <div class="wc-note wc-note--preview">
          <Sparkles size={16} />
          <p><strong>Preview data.</strong> Edits are simulated locally until the chores API is reachable.</p>
        </div>
      ) : null}

      <div class="wc-toolbar">
        <div class="wc-filters">
          <Chip selected={roomFilter === 'all'} onClick={() => setRoomFilter('all')}>
            All rooms <span class="wc-chip__count wc-num">{chores.length}</span>
          </Chip>
          {rooms.map((room) => {
            const count = chores.filter((chore) => chore.roomTag === room.roomTag).length;
            if (!count) return null;
            return (
              <Chip key={room.roomTag} selected={roomFilter === room.roomTag} onClick={() => setRoomFilter(room.roomTag)}>
                <span aria-hidden="true">{room.emoji}</span> {room.name}
                <span class="wc-chip__count wc-num">{count}</span>
              </Chip>
            );
          })}
        </div>
        <SearchInput value={localQuery} onInput={setLocalQuery} placeholder="Find a chore" />
      </div>

      <RoomsStatus fallback={roomsState.fallback} error={roomsState.error} onRetry={roomsState.reload} />
      {loadError ? <LoadError what="chores" message={loadError} onRetry={reload} /> : null}

      {loading && !chores.length ? <div class="wc-skeleton wc-skeleton--list" /> : null}

      {!loading && !filtered.length ? (
        <EmptyState
          emoji="🧹"
          title="No chores here yet"
          body="Add one by hand, or paste a whole room list in one shot."
          action={<Btn variant="ink" icon={<ClipboardPaste size={16} />} onClick={() => setBatchOpen(true)}>Batch add</Btn>}
        />
      ) : null}

      <div class="wc-stack">
        {grouped.map((group) => (
          <Card key={group.room.roomTag} class="wc-roomcard">
            <div class="wc-roomcard__head">
              <span class="wc-roomcard__emoji" aria-hidden="true">{group.room.emoji}</span>
              <div>
                <h2 class="wc-roomcard__title">{group.room.name}</h2>
                <p class="wc-roomcard__sub">
                  {group.chores.length} chore{group.chores.length === 1 ? '' : 's'} ·{' '}
                  {group.chores.reduce((sum, chore) => sum + chore.pointsBase, 0)} pts
                </p>
              </div>
              <div class="wc-roomcard__actions">
                <Btn size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => {
                  const room = group.room;
                  setEditor({
                    mode: 'new',
                    draft: { ...blankChore(rooms), roomTag: room.roomTag, roomName: room.name }
                  });
                }}>
                  Add here
                </Btn>
              </div>
            </div>
            <ul class="wc-chorelist">
              {group.chores.map((chore) => (
                <li key={chore.id}>
                  <Btn size="sm" variant="ghost" onClick={(event) => { event.stopPropagation(); void renewChore(chore); }}>Renew</Btn>
                  <button type="button" class={cls('wc-chorerow', !chore.active && 'is-archived')} onClick={() => void openEdit(chore)}>
                    <span class="wc-chorerow__emoji" aria-hidden="true">{chore.emoji}</span>
                    <span class="wc-chorerow__main">
                      <span class="wc-chorerow__title">
                        {chore.title}
                        {!chore.active ? <Badge tone="neutral">archived</Badge> : null}
                      </span>
                      <span class="wc-chorerow__tags">
                        {chore.isDaily ? <Badge tone="blue">daily</Badge> : null}
                        {chore.bigChore ? <Badge tone="gold" icon={<Sparkles size={11} />}>big chore</Badge> : null}
                        {chore.deepCleanEnabled || chore.deepCleanBonus > 0 ? (
                          <Badge tone="violet">deep clean{chore.deepCleanBonus ? ` +${chore.deepCleanBonus}` : ''}</Badge>
                        ) : null}
                        <span class="wc-muted wc-small">
                          {chore.steps.filter(Boolean).length} steps · {chore.checklist.filter(Boolean).length} checks
                          {chore.openClaims ? ` · ${chore.openClaims} waiting` : ''}
                        </span>
                      </span>
                    </span>
                    <span class="wc-chorerow__points wc-num">{chore.pointsBase}<small>pts</small></span>
                    <span class="wc-chorerow__chev" aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      {editor ? (
        <ChoreEditorSheet
          mode={editor.mode}
          initial={editor.draft}
          rooms={rooms}
          existing={chores}
          onClose={() => setEditor(null)}
          onSave={(draft) => void saveChore(draft)}
          onArchive={(draft) => { setEditor(null); setArchiveFor(draft); }}
        />
      ) : null}

      <Sheet
        open={templateOpen}
        onClose={() => setTemplateOpen(false)}
        title="Add from template"
        subtitle="Pick one, then change the words before you publish."
        width={560}
      >
        <div class="wc-chorelist">
          {templates.map((template) => (
            <button key={template.id} type="button" class="wc-chorerow" onClick={() => useTemplate(template)}>
              <span class="wc-chorerow__emoji" aria-hidden="true">{template.emoji}</span>
              <span class="wc-chorerow__main">
                <span class="wc-chorerow__title">{template.title}</span>
                <span class="wc-chorerow__tags">
                  <span class="wc-muted wc-small">{template.steps.length} steps · {template.pointsBase} pts · {template.minutes} min</span>
                </span>
              </span>
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet
        open={calendar !== null}
        onClose={() => setCalendar(null)}
        title="Who did what"
        subtitle="The last 14 days. This is a list, not a wall calendar."
        width={560}
      >
        {calendar && calendar.length === 0 ? <p class="wc-prose">No claims in the last 14 days.</p> : null}
        <ul class="wc-chorelist">
          {(calendar ?? []).map((row, index) => (
            <li key={`${row.day}-${row.kid}-${row.chore}-${index}`} class="wc-prose">
              <strong>{row.day}</strong> · {row.kid} · {row.chore} · {row.status} · {row.points} pts
            </li>
          ))}
        </ul>
      </Sheet>

      <BatchSheet
        open={batchOpen}
        rooms={rooms}
        existing={chores}
        onClose={() => setBatchOpen(false)}
        onCreate={(drafts) => void createBatch(drafts)}
      />

      <Sheet
        open={Boolean(archiveFor)}
        onClose={() => setArchiveFor(null)}
        title="Archive this chore?"
        subtitle={archiveFor?.title}
        width={420}
        side="center"
        footer={
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={() => setArchiveFor(null)}>Keep it</Btn>
            <Btn variant="danger" onClick={() => archiveFor && void archiveChore(archiveFor)}>Archive</Btn>
          </div>
        }
      >
        <p class="wc-prose">
          It leaves the job board immediately. Pending claims survive and can still be approved or sent back. Nothing is deleted
          from the points or audit history.
        </p>
      </Sheet>
    </div>
  );
}

/* ------------------------------------------------------------------- editor */

function ChoreEditorSheet({
  mode,
  initial,
  rooms,
  existing,
  onClose,
  onSave,
  onArchive
}: {
  mode: 'new' | 'edit';
  initial: AdminChore;
  rooms: RoomOption[];
  existing: AdminChore[];
  onClose: () => void;
  onSave: (draft: AdminChore) => void;
  onArchive: (draft: AdminChore) => void;
}) {
  const [draft, setDraft] = useState<AdminChore>({ ...initial, steps: [...initial.steps], checklist: [...initial.checklist], deepCleanTasks: [...initial.deepCleanTasks] });
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [previewFocus, setPreviewFocus] = useState(false);
  const issues = validateChore(draft, existing);
  const blocking = issues.filter((issue) => issue.severity === 'error');
  const warnings = issues.filter((issue) => issue.severity === 'warning');

  const update = <K extends keyof AdminChore>(key: K, value: AdminChore[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const derivedChecklist = () => {
    const steps = draft.steps.map((step) => step.trim()).filter(Boolean);
    update('checklist', steps.length ? steps : draft.checklist);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={mode === 'new' ? 'New chore' : draft.title || 'Edit chore'}
      subtitle={mode === 'new' ? 'Published straight to the job board after approval.' : `v${draft.version} · ${draft.roomName}`}
      width={760}
      footer={
        <div class="wc-sheet__actions wc-sheet__actions--split">
          <div>
            {mode === 'edit' ? (
              <Btn variant="ghost" icon={<Trash2 size={15} />} onClick={() => onArchive(draft)}>Archive</Btn>
            ) : null}
          </div>
          <div class="wc-row-actions">
            <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
            <Btn variant="ink" onClick={() => onSave(draft)} disabled={blocking.length > 0}>
              {mode === 'new' ? 'Publish chore' : 'Save changes'}
            </Btn>
            <p class="wc-stepup-hint">You'll confirm with your parent PIN</p>
          </div>
        </div>
      }
    >
      <div class="wc-editor">
        <div class="wc-editor__form">
          <div class="wc-editor__hero">
            <div class="wc-emoji-field">
              <button type="button" class="wc-emoji-btn" onClick={() => setEmojiOpen((open) => !open)} aria-label="Choose an emoji">
                {draft.emoji}
              </button>
              {emojiOpen ? (
                <div class="wc-emoji-pop">
                  {HOUSEHOLD_EMOJIS.map((emoji) => (
                    <button
                      type="button"
                      key={emoji}
                      class={cls('wc-emoji-option', draft.emoji === emoji && 'is-active')}
                      onClick={() => { update('emoji', emoji); setEmojiOpen(false); }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <TextField
              label="Title"
              value={draft.title}
              onInput={(value) => update('title', value)}
              placeholder="Vacuum living room"
              maxLength={60}
              required
              class="wc-grow"
            />
          </div>

          <div class="wc-grid wc-grid--3">
            <Select
              label="Room"
              value={draft.roomTag}
              onChange={(value) => {
                const room = rooms.find((candidate) => candidate.roomTag === value);
                setDraft((current) => ({ ...current, roomTag: value, roomName: room?.name ?? value }));
              }}
              options={rooms.map((room) => ({ value: room.roomTag, label: `${room.emoji} ${room.name}` }))}
            />
            <Stepper label="Base points" value={draft.pointsBase} onChange={(value) => update('pointsBase', value)} min={1} max={500} step={5} />
            <Stepper
              label="Est. minutes"
              value={draft.estimatedMinutes ?? 0}
              onChange={(value) => update('estimatedMinutes', value || null)}
              min={0}
              max={240}
              step={5}
              suffix="min"
            />
          </div>

          <div class="wc-editor__toggles">
            <Toggle
              checked={draft.isDaily}
              onChange={(value) => update('isDaily', value)}
              label="Daily chore"
              hint="Resets every day and feeds the all-dailies bonus."
            />
            <Toggle
              checked={draft.bigChore}
              onChange={(value) => update('bigChore', value)}
              label="Big chore · bonus card draw"
              hint="Earns one bonus draw ticket when approved (SPEC §5)."
            />
            <Toggle
              checked={draft.shared === true}
              onChange={(value) => update('shared', value)}
              label="Shared chore"
              hint="Off: once one kid takes it, it shows as taken for the others. On: every kid can do it and get paid."
            />
            <Toggle
              checked={draft.deepCleanEnabled}
              onChange={(value) => update('deepCleanEnabled', value)}
              label="Weekend deep-clean special"
              hint="Only claimable inside a window you open. Extra points when verified."
            />
          </div>

          {draft.deepCleanEnabled ? (
            <div class="wc-subcard">
              <SectionLabel right={<Badge tone="violet">weekend only</Badge>}>Deep clean</SectionLabel>
              <Stepper
                label="Deep-clean bonus"
                value={draft.deepCleanBonus}
                onChange={(value) => update('deepCleanBonus', value)}
                min={0}
                max={200}
                step={5}
                suffix="pts"
              />
              <ListEditor
                label="Deep-clean tasks"
                hint="What turns the normal chore into a deep clean. Shown only when the window is open."
                items={draft.deepCleanTasks}
                onChange={(items) => update('deepCleanTasks', items)}
                placeholder="vacuum under the couch cushions"
                addLabel="Add deep-clean task"
              />
            </div>
          ) : null}

          <div class="wc-subcard">
            <SectionLabel right={<Badge tone="blue">Tristan-friendly</Badge>}>Focus Mode micro-steps</SectionLabel>
            <ListEditor
              items={draft.steps}
              onChange={(items) => update('steps', items)}
              placeholder="Clear items off the table"
              addLabel="Add step"
              numbered
              hint="One action per line, ≤ 10 words. Kids in Focus Mode see one step at a time."
            />
            <TextField
              label="Focus hint"
              value={draft.focusHint ?? ''}
              onInput={(value) => update('focusHint', value || null)}
              placeholder="Start with the couch. Just the couch."
              maxLength={90}
              hint="Optional gentle opener shown above step 1."
            />
          </div>

          <div class="wc-subcard">
            <SectionLabel
              right={
                <Btn size="sm" variant="ghost" icon={<Wand2 size={13} />} onClick={derivedChecklist}>
                  Derive from steps
                </Btn>
              }
            >
              Observable checklist
            </SectionLabel>
            <ListEditor
              items={draft.checklist}
              onChange={(items) => update('checklist', items)}
              placeholder="couch moved out, floor visible under it"
              addLabel="Add checklist line"
              hint="Each line must be something a parent can see in one glance. This is the review contract."
            />
          </div>

          <TextArea
            label="Detailed instructions"
            value={draft.detailedInstructions}
            onInput={(value) => update('detailedInstructions', value)}
            rows={3}
            maxLength={600}
            placeholder="Move the couch out, vacuum the whole floor including the corners, then put everything back."
            hint="The full “how to do it properly” text. Collapsed behind “show more” on the kid screen."
          />

          <div class="wc-grid wc-grid--2">
            <Select
              label="Repeat policy"
              value={draft.repeatPolicy}
              onChange={(value) => update('repeatPolicy', value)}
              options={REPEAT_OPTIONS}
              hint="Controls the pay period: daily, weekly, once, or always available."
            />
            <div class="wc-editor__inline-toggle">
              <Toggle
                checked={draft.active}
                onChange={(value) => update('active', value)}
                label="Active on the board"
                hint="Paused chores stay editable but kids cannot claim them."
              />
            </div>
          </div>

          {blocking.length || warnings.length ? (
            <div class="wc-issues">
              {[...blocking, ...warnings].map((issue, index) => (
                <div class={cls('wc-issue', `is-${issue.severity}`)} key={`${issue.message}_${index}`}>
                  <span class="wc-issue__dot" />
                  <span>{issue.message}</span>
                </div>
              ))}
            </div>
          ) : (
            <div class="wc-issues is-ok">
              <div class="wc-issue is-ok"><span class="wc-issue__dot" />Everything checks out.</div>
            </div>
          )}
        </div>

        <aside class="wc-editor__preview">
          <div class="wc-preview__bar">
            <span>Kid preview</span>
            <button type="button" class={cls('wc-preview__toggle', previewFocus && 'is-on')} onClick={() => setPreviewFocus((value) => !value)}>
              <LayoutGrid size={13} /> {previewFocus ? 'Focus mode' : 'Full view'}
            </button>
          </div>
          <div class="wc-kidpreview">
            <div class="wc-kidpreview__top">
              <span class="wc-kidpreview__emoji" aria-hidden="true">{draft.emoji}</span>
              <div>
                <p class="wc-kidpreview__room">{draft.roomName}{draft.isDaily ? ' · daily' : ''}</p>
                <h3 class="wc-kidpreview__title">{draft.title || 'Your chore title'}</h3>
              </div>
              <span class="wc-kidpreview__points wc-num">+{draft.pointsBase}</span>
            </div>
            {previewFocus ? (
              <div class="wc-focuspreview">
                <p class="wc-focuspreview__step">Step 1 of {Math.max(1, draft.steps.filter(Boolean).length)}</p>
                <p class="wc-focuspreview__label">{draft.steps.filter(Boolean)[0] ?? 'Add a micro-step first'}</p>
                {draft.focusHint ? <p class="wc-focuspreview__hint">“{draft.focusHint}”</p> : null}
                <div class="wc-focuspreview__bar"><span style={{ width: `${100 / Math.max(1, draft.steps.filter(Boolean).length)}%` }} /></div>
                <button type="button" class="wc-focuspreview__btn">Done · next step</button>
              </div>
            ) : (
              <>
                <p class="wc-kidpreview__section">You need to check</p>
                <ul class="wc-kidpreview__list">
                  {(draft.checklist.filter(Boolean).length ? draft.checklist.filter(Boolean) : ['Checklist line appears here']).map((line, index) => (
                    <li key={`${line}_${index}`}>
                      <span class="wc-kidpreview__box">✓</span>
                      {line}
                    </li>
                  ))}
                </ul>
                {draft.deepCleanEnabled && draft.deepCleanBonus ? (
                  <p class="wc-kidpreview__deep">✨ Deep clean available · +{draft.deepCleanBonus}</p>
                ) : null}
                <div class="wc-kidpreview__cta">Claim this chore</div>
              </>
            )}
          </div>
          <p class="wc-preview__note">
            This is what a kid sees. Focus Mode shows one step at a time with a calm progress bar.
          </p>
        </aside>
      </div>
    </Sheet>
  );
}

function ListEditor({
  label,
  hint,
  items,
  onChange,
  placeholder,
  addLabel,
  numbered
}: {
  label?: string;
  hint?: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
  addLabel: string;
  numbered?: boolean;
}) {
  const setAt = (index: number, value: string) => onChange(items.map((item, position) => (position === index ? value : item)));
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  return (
    <div class="wc-listeditor">
      {label ? <span class="wc-field__label">{label}</span> : null}
      <ul>
        {items.map((item, index) => (
          <li key={index} class="wc-listeditor__row">
            {numbered ? <span class="wc-listeditor__num wc-num">{index + 1}</span> : <span class="wc-listeditor__dot" />}
            <input
              class="wc-input wc-listeditor__input"
              value={item}
              placeholder={placeholder}
              maxLength={120}
              onInput={(event) => setAt(index, (event.target as HTMLInputElement).value)}
            />
            <span class="wc-listeditor__actions">
              <IconBtn label="Move up" onClick={() => move(index, -1)} disabled={index === 0}><ArrowUp size={13} /></IconBtn>
              <IconBtn label="Move down" onClick={() => move(index, 1)} disabled={index === items.length - 1}><ArrowDown size={13} /></IconBtn>
              <IconBtn label="Remove" onClick={() => onChange(items.filter((_, position) => position !== index))} disabled={items.length === 1}><Trash2 size={13} /></IconBtn>
            </span>
          </li>
        ))}
      </ul>
      <Btn size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => onChange([...items, ''])}>{addLabel}</Btn>
      {hint ? <p class="wc-field__hint">{hint}</p> : null}
    </div>
  );
}

/* --------------------------------------------------------------- batch adder */

interface ParsedRow {
  draft: AdminChore;
  errors: string[];
  warnings: string[];
  raw: string;
}

const ROOM_ALIASES: Record<string, string> = {
  living: 'living_room',
  lounge: 'living_room',
  'living room': 'living_room',
  kitchen: 'kitchen',
  bath: 'bathroom',
  bathroom: 'bathroom',
  bed: 'bedroom',
  bedroom: 'bedroom',
  laundry: 'laundry',
  yard: 'backyard',
  backyard: 'backyard',
  garage: 'garage',
  office: 'office'
};

function resolveRoom(value: string, rooms: RoomOption[]): RoomOption | null {
  const needle = value.trim().toLowerCase();
  const direct = rooms.find((room) => room.roomTag === needle || room.name.toLowerCase() === needle);
  if (direct) return direct;
  const alias = ROOM_ALIASES[needle];
  if (alias) return rooms.find((room) => room.roomTag === alias) ?? null;
  const partial = rooms.find((room) => room.name.toLowerCase().startsWith(needle) || room.roomTag.startsWith(needle));
  return partial ?? null;
}

function parseQuickPaste(text: string, rooms: RoomOption[], existing: AdminChore[]): ParsedRow[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const parts = line.split('|').map((part) => part.trim());
      let emoji = '🧹';
      let fields = parts;

      if (fields.length && fields[0] && !/[\p{L}\p{N}]/u.test(fields[0])) {
        emoji = fields[0];
        fields = fields.slice(1);
      }

      let room: RoomOption | null = null;
      let title = '';
      let pointsRaw = '';
      let flags: string[] = [];

      const roomFirst = fields.length >= 3 && resolveRoom(fields[0], rooms);
      if (roomFirst) {
        room = resolveRoom(fields[0], rooms);
        title = fields[1] ?? '';
        pointsRaw = fields[2] ?? '';
        flags = fields.slice(3);
      } else {
        title = fields[0] ?? '';
        room = resolveRoom(fields[1] ?? '', rooms);
        pointsRaw = fields[2] ?? '';
        flags = fields.slice(3);
      }

      if (!title) errors.push('Missing title');
      if (!room) errors.push(`Unknown room “${fields[roomFirst ? 0 : 1] ?? ''}”`);
      const points = Number.parseInt(pointsRaw.replace(/[^\d-]/g, ''), 10);
      if (!Number.isFinite(points)) errors.push('Missing points');

      let isDaily = false;
      let bigChore = false;
      let deepCleanBonus = 0;
      let deepCleanEnabled = false;
      flags.forEach((flag) => {
        const normalized = flag.toLowerCase();
        if (normalized === 'daily') isDaily = true;
        else if (normalized === 'big') bigChore = true;
        else if (normalized.startsWith('deep')) {
          deepCleanEnabled = true;
          const value = Number.parseInt(normalized.replace(/[^\d]/g, ''), 10);
          deepCleanBonus = Number.isFinite(value) ? value : 10;
        } else if (normalized && normalized !== 'weekly' && normalized !== 'once') {
          warnings.push(`Ignored flag “${flag}”`);
        }
      });

      const roomMeta = room ?? rooms[0];
      const draft = {
        ...blankChore(rooms),
        emoji,
        title: title.trim(),
        roomTag: roomMeta.roomTag,
        roomName: roomMeta.name,
        pointsBase: Number.isFinite(points) ? points : 0,
        deepCleanBonus,
        deepCleanEnabled,
        isDaily,
        bigChore,
        repeatPolicy: (isDaily ? 'daily' : 'weekly') as RepeatPolicy,
        steps: [title.trim() ? `Do ${title.trim().toLowerCase()}` : ''],
        checklist: [title.trim() ? `${title.trim().toLowerCase()} done and checked` : ''],
        active: true
      } satisfies AdminChore;

      const duplicate = existing.find(
        (chore) => chore.roomTag === draft.roomTag && chore.title.toLowerCase() === draft.title.toLowerCase()
      );
      if (duplicate) warnings.push('Duplicate title in this room');

      return { draft, errors, warnings, raw: line };
    });
}

function parseJsonBatch(text: string, rooms: RoomOption[], existing: AdminChore[]): { rows: ParsedRow[]; error: string | null } {
  if (!text.trim()) return { rows: [], error: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { rows: [], error: error instanceof Error ? error.message : 'Invalid JSON' };
  }
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { chores?: unknown[] }).chores)
      ? (parsed as { chores: unknown[] }).chores
      : null;
  if (!list) return { rows: [], error: 'Expected an array of chores, or an object with a “chores” array.' };

  const rows: ParsedRow[] = list.map((entry, index) => {
    const item = entry as Record<string, unknown>;
    const errors: string[] = [];
    const warnings: string[] = [];
    const title = typeof item.title === 'string' ? item.title : '';
    if (!title) errors.push('Missing “title”');
    const roomValue = typeof item.roomTag === 'string' ? item.roomTag : typeof item.room === 'string' ? item.room : '';
    const room = resolveRoom(roomValue, rooms);
    if (!room) errors.push(`Unknown room “${roomValue}”`);
    const points = Number(item.pointsBase ?? item.points ?? 0);
    if (!Number.isFinite(points) || points < 1) errors.push('“pointsBase” must be at least 1');
    const steps = Array.isArray(item.steps) ? (item.steps as unknown[]).map(String) : [];
    if (!steps.length) warnings.push('No focus steps — Focus Mode will be empty');
    const checklistRaw = item.checklist;
    const checklist = Array.isArray(checklistRaw)
      ? checklistRaw.map((line) => (typeof line === 'string' ? line : String((line as { text?: string }).text ?? ''))).filter(Boolean)
      : [];
    if (!checklist.length) warnings.push('No observable checklist');
    const roomMeta = room ?? rooms[0];
    const draft: AdminChore = {
      ...blankChore(rooms),
      id: '',
      title,
      emoji: typeof item.emoji === 'string' ? item.emoji : '🧹',
      roomTag: roomMeta.roomTag,
      roomName: roomMeta.name,
      pointsBase: Number.isFinite(points) ? points : 0,
      deepCleanBonus: Number(item.deepCleanBonus ?? 0) || 0,
      deepCleanEnabled: Boolean(item.deepCleanEnabled ?? item.deepClean ?? false),
      deepCleanTasks: Array.isArray(item.deepCleanTasks) ? (item.deepCleanTasks as unknown[]).map(String) : [],
      detailedInstructions: typeof item.detailedInstructions === 'string' ? item.detailedInstructions : '',
      steps: steps.length ? steps : [''],
      checklist: checklist.length ? checklist : [''],
      isDaily: Boolean(item.isDaily ?? item.daily ?? false),
      bigChore: Boolean(item.bigChore ?? false),
      repeatPolicy: (item.repeatPolicy as RepeatPolicy) ?? (item.isDaily ? 'daily' : 'weekly'),
      estimatedMinutes: typeof item.estimatedMinutes === 'number' ? item.estimatedMinutes : null,
      focusHint: typeof item.focusHint === 'string' ? item.focusHint : null,
      active: true,
      version: 0
    };
    return { draft, errors, warnings, raw: `#${index + 1} ${title || '(untitled)'}` };
  });
  return { rows, error: null };
}

function BatchSheet({
  open,
  rooms,
  existing,
  onClose,
  onCreate
}: {
  open: boolean;
  rooms: RoomOption[];
  existing: AdminChore[];
  onClose: () => void;
  onCreate: (drafts: AdminChore[]) => void;
}) {
  const [mode, setMode] = useState<'quick' | 'json'>('quick');
  const [quick, setQuick] = useState('');
  const [json, setJson] = useState('');
  const [jsonTouched, setJsonTouched] = useState(false);

  const quickRows = useMemo(() => parseQuickPaste(quick, rooms, existing), [quick, rooms, existing]);
  const jsonParsed = useMemo(() => parseJsonBatch(json, rooms, existing), [json, rooms, existing]);
  const rows = mode === 'quick' ? quickRows : jsonParsed.rows;
  const error = mode === 'json' ? jsonParsed.error : null;
  const blocking = rows.flatMap((row) => row.errors);
  const warnings = rows.flatMap((row) => row.warnings);
  const total = rows.reduce((sum, row) => sum + row.draft.pointsBase, 0);

  const exampleQuick = [
    '🛋️ Living room | Vacuum living room | 25 | daily | deep 15',
    'Living room | Couch deep clean | 30 | weekly | deep 20',
    '🪟 Windows + sills | living | 35 | weekly',
    '🍳 Kitchen | Wipe counters | 15 | daily',
    'Bathroom | Scrub sink | 20 | weekly'
  ].join('\n');

  const exampleJson = `[
  {
    "title": "Vacuum living room",
    "emoji": "🧹",
    "room": "living",
    "pointsBase": 25,
    "deepCleanBonus": 15,
    "detailedInstructions": "Move the couch out, vacuum the whole floor.",
    "steps": ["Move the couch out", "Vacuum the floor", "Push the couch back"],
    "checklist": ["couch moved out, floor visible under it", "no crumbs along the baseboards"],
    "isDaily": true
  }
]`;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Batch add chores"
      subtitle="One POST to /api/v1/chores:batch — the whole house in one sitting."
      width={720}
      footer={
        <div class="wc-sheet__actions wc-sheet__actions--split">
          <span class="wc-batch__summary wc-small">
            {rows.length} chore{rows.length === 1 ? '' : 's'} · {total} pts
            {blocking.length ? ` · ${blocking.length} blocking` : ''}
          </span>
          <div class="wc-row-actions">
            <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
            <Btn variant="ink" disabled={!rows.length || blocking.length > 0} onClick={() => onCreate(rows.map((row) => row.draft))}>
              Publish {rows.length || ''} chore{rows.length === 1 ? '' : 's'}
            </Btn>
            <p class="wc-stepup-hint">You'll confirm with your parent PIN</p>
          </div>
        </div>
      }
    >
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'quick', label: 'Quick paste', icon: <ClipboardPaste size={15} /> },
          { value: 'json', label: 'JSON', icon: <FileJson size={15} /> }
        ]}
        ariaLabel="Batch mode"
      />

      {mode === 'quick' ? (
        <>
          <div class="wc-batch__help">
            <p>
              One chore per line: <code>title | room | points | flags</code>. Emoji in front is optional. Flags:{' '}
              <code>daily</code>, <code>big</code>, <code>deep 15</code>.
            </p>
            <div class="wc-row-actions">
              <Btn size="sm" variant="ghost" icon={<Copy size={13} />} onClick={() => setQuick(exampleQuick)}>Load example</Btn>
            </div>
          </div>
          <TextArea
            value={quick}
            onInput={setQuick}
            rows={8}
            monospace
            placeholder={exampleQuick}
            class="wc-batch__input"
          />
        </>
      ) : (
        <>
          <div class="wc-batch__help">
            <p>
              Accepts a chore array or <code>{'{ rooms, chores }'}</code>. Server validates every index and rejects the whole
              batch if one row is invalid.
            </p>
            <div class="wc-row-actions">
              <Btn size="sm" variant="ghost" icon={<Copy size={13} />} onClick={() => { setJson(exampleJson); setJsonTouched(true); }}>
                Load example
              </Btn>
            </div>
          </div>
          <TextArea
            value={json}
            onInput={(value) => { setJson(value); setJsonTouched(true); }}
            rows={10}
            monospace
            placeholder={exampleJson}
            class="wc-batch__input"
            error={jsonTouched ? error : null}
          />
        </>
      )}

      {rows.length ? (
        <div class="wc-batch__preview">
          <SectionLabel right={<span class="wc-muted wc-small">{warnings.length} warning{warnings.length === 1 ? '' : 's'}</span>}>
            Preview
          </SectionLabel>
          <div class="wc-batchtable">
            <div class="wc-batchtable__head">
              <span>Chore</span><span>Room</span><span>Pts</span><span>Flags</span><span />
            </div>
            {rows.map((row, index) => (
              <div class={cls('wc-batchtable__row', Boolean(row.errors.length) && 'has-error')} key={`${row.raw}_${index}`}>
                <span class="wc-batchtable__title">
                  <span aria-hidden="true">{row.draft.emoji}</span> {row.draft.title || '(untitled)'}
                </span>
                <span>{row.draft.roomName}</span>
                <span class="wc-num">{row.draft.pointsBase}</span>
                <span class="wc-batchtable__flags">
                  {row.draft.isDaily ? <Badge tone="blue">daily</Badge> : null}
                  {row.draft.bigChore ? <Badge tone="gold">big</Badge> : null}
                  {row.draft.deepCleanEnabled ? <Badge tone="violet">deep</Badge> : null}
                </span>
                <span class="wc-batchtable__state">
                  {row.errors.length ? <Badge tone="red">{row.errors[0]}</Badge> : row.warnings.length ? <Badge tone="amber">warn</Badge> : <Badge tone="mint">ok</Badge>}
                </span>
              </div>
            ))}
          </div>
          {warnings.length ? (
            <div class="wc-issues">
              {warnings.slice(0, 6).map((warning, index) => (
                <div class="wc-issue is-warning" key={`${warning}_${index}`}><span class="wc-issue__dot" />{warning}</div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}
