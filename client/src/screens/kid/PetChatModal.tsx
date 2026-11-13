// P4 — AI pet chat. The pet is always labelled as an AI buddy, never a real creature,
// and the chat stays task-scoped (chores, pet, encouragement). Grown-ups can read it.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './kid.css';
import { api, ApiError, errorMessage, isOffline, type ChatMessage } from '../../lib/api';
import { cn, kidCopy } from '../../lib/format';
import { playSound, primeAudio } from '../../lib/sound';
import { useOnline } from '../../lib/use-kid-data';
import type { PetSummary } from '../../lib/types';
import { Button, Glyph, Sheet } from './ui';

const QUICK_STARTERS = [
  'What chore should I grab?',
  'Tell me a goofy story',
  'How close am I to Silver?',
  'Say something encouraging',
  'What should I clean first?'
];

const OFFLINE_LINES = [
  "My brain is offline, but my tail still works. Wag wag. 🐾",
  "No signal in my tank! Try me again when the wifi fish swims back.",
  "I'm on airplane mode. Pretend I said something hilarious.",
  "Can't reach the family server — but I still think you're doing great.",
  "Static! That's my brain buffering. Do a chore and come back?"
];

const FALLBACK_LINES = [
  "I'm an AI buddy, not a real creature! But I do know the living room vacuum is still open.",
  "Let's keep it chore-y: pick the smallest job on the board and I'll cheer.",
  "I can't do the cleaning, but I can do the moral support. Go team.",
  "If you're tired, grab a 5-minute job. Small counts."
];

export interface PetChatModalProps {
  open: boolean;
  onClose: () => void;
  pet?: PetSummary | null;
  /** Server says chat is configured + this child is opted in. */
  enabled?: boolean;
  class?: string;
}

export function PetChatModal(props: PetChatModalProps) {
  const { open, onClose, pet, enabled = true } = props;
  const online = useOnline();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [disabled, setDisabled] = useState(!enabled);
  const logRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const petName = pet?.name ?? 'your pet';

  useEffect(() => {
    if (!open) return;
    setNote(null);
    setDisabled(!enabled);
    let cancelled = false;
    (async () => {
      try {
        const history = await api.chatHistory();
        if (!cancelled) setMessages(history);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'AI_DISABLED') setDisabled(true);
        // Empty history is fine.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, enabled]);

  useEffect(() => {
    if (!open) return;
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, messages, typing]);

  const greeting = useMemo<ChatMessage>(() => {
    if (!pet) return { id: 'intro', role: 'pet', text: "Hi! I'm your AI pet buddy. Pick a job and I'll cheer you on.", createdAt: new Date().toISOString() };
    return {
      id: 'intro',
      role: 'pet',
      text: `Hi, I'm ${pet.name}! I'm an AI buddy, not a real creature — but I'm really good at cheering. What should we do first?`,
      createdAt: new Date().toISOString()
    };
  }, [pet?.id, pet?.name]);

  const shown = messages.length ? messages : [greeting];

  const send = async (text: string) => {
    const message = text.trim().slice(0, 240);
    if (!message || busy || disabled) return;
    primeAudio();
    playSound('tap');
    setDraft('');
    setNote(null);
    const mine: ChatMessage = {
      id: `local-${Date.now()}`,
      role: 'child',
      text: message,
      createdAt: new Date().toISOString()
    };
    setMessages((prev) => [...prev, mine]);

    if (!online) {
      setTyping(true);
      window.setTimeout(() => {
        setTyping(false);
        setMessages((prev) => [
          ...prev,
          {
            id: `offline-${Date.now()}`,
            role: 'pet',
            text: OFFLINE_LINES[Math.floor(Math.random() * OFFLINE_LINES.length)],
            createdAt: new Date().toISOString()
          }
        ]);
        setNote("You're offline — that was one of my saved lines, not a real AI reply.");
        playSound('step');
      }, 650);
      return;
    }

    setBusy(true);
    setTyping(true);
    try {
      const res = await api.chat(message);
      setTyping(false);
      setMessages((prev) => [
        ...prev,
        { id: res.messageId, role: 'pet', text: res.reply, createdAt: new Date().toISOString(), disclosure: res.disclosure }
      ]);
      playSound('coin');
    } catch (err) {
      setTyping(false);
      if (err instanceof ApiError) {
        if (err.code === 'AI_DISABLED') {
          setDisabled(true);
          setNote('Chat is turned off right now. Ask a grown-up to switch it on.');
        } else if (err.status === 429) {
          setNote('That was a lot of messages! Take a breather and try again in a bit.');
        } else if (err.code === 'AI_UPSTREAM_ERROR') {
          setNote("My brain lost the wifi. Try again in a minute?");
        } else if (err.code === 'AI_GUARDRAIL_BLOCKED') {
          setNote("Let's keep it to chores and pet stuff. Try asking about a job!");
        } else {
          setNote(kidCopy(errorMessage(err), "I didn't catch that. Try again?"));
        }
      } else if (isOffline(err)) {
        setNote("You're offline — try again when you have signal.");
      } else {
        setNote(kidCopy(errorMessage(err)));
      }
      // Keep the conversation warm even when the router hiccups.
      if (!disabled) {
        setMessages((prev) => [
          ...prev,
          {
            id: `fallback-${Date.now()}`,
            role: 'pet',
            text: FALLBACK_LINES[Math.floor(Math.random() * FALLBACK_LINES.length)],
            createdAt: new Date().toISOString()
          }
        ]);
      }
      playSound('error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Talk to ${petName}`}
      subtitle="Chores, pets, and pep talks only."
      footer={disabled ? undefined : (
        <div class="kc-chat__composer">
          <textarea
            ref={inputRef}
            class="kc-chat__input"
            value={draft}
            rows={1}
            maxLength={240}
            placeholder={disabled ? 'Chat is off right now' : `Say something to ${petName}…`}
            disabled={disabled || busy}
            aria-label="Message your pet"
            onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(draft);
              }
            }}
          />
          <button
            type="button"
            class="kc-chat__send"
            aria-label="Send message"
            disabled={disabled || busy || !draft.trim()}
            onClick={() => void send(draft)}
          >
            <Glyph name="arrow-right" size={22} />
          </button>
        </div>
      )}
    >
      <div class="kc-chat">
        {disabled ? (
          <div class="kc-empty" style={{ padding: '24px 16px' }} data-testid="pet-sleeping">
            <div class="kc-empty__emoji" aria-hidden="true">😴</div>
            <h3>My pet is sleeping</h3>
            <p>{petName} is taking a nap right now. Ask a grown-up to wake them up!</p>
            <Button variant="secondary" size="md" onClick={onClose}>Back</Button>
          </div>
        ) : (<>
        <div class="kc-chat__disclosure" role="note">
          🤖 AI Pet Companion
        </div>
        <p class="kc-chat__note">Grown-ups can read this chat. {petName} never asks for personal info.</p>

        <div class="kc-chat__log" ref={logRef} aria-live="polite">
          {shown.map((m) => (
            <div key={m.id} class={cn('kc-bubble', m.role === 'pet' ? 'kc-bubble--pet' : 'kc-bubble--child')}>
              {m.text}
            </div>
          ))}
          {typing && (
            <div class="kc-bubble kc-bubble--pet kc-bubble--typing" aria-label={`${petName} is typing`}>
              <span /><span /><span />
            </div>
          )}
        </div>

        {note && (
          <div class="kc-banner kc-banner--nudge" role="status">
            <span class="kc-banner__emoji" aria-hidden="true">ℹ️</span>
            <div><p style={{ margin: 0 }}>{note}</p></div>
          </div>
        )}

        <div class="kc-chat__quick" aria-label="Conversation starters">
          {QUICK_STARTERS.map((q) => (
            <button
              key={q}
              type="button"
              class="kc-chip"
              style={{ height: '38px', fontSize: 'var(--kc-text-caption)' }}
              disabled={disabled || busy}
              onClick={() => void send(q)}
            >
              {q}
            </button>
          ))}
        </div>

        </>)}
      </div>
    </Sheet>
  );
}

export default PetChatModal;
