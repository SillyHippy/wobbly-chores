// Signed-out home (login-simplification.md §6.7 / §9): no family list, no names, no faces.
// Four doors: I have an invite | I'm the household owner | I already have a login |
// owner recovery. Each person does this once per device and then stays signed in.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { api, errorMessage, type InviteInfo, type LoginResult } from '../../lib/api';
import { rememberPinLength, setSession } from '../../lib/session';
import { AVATARS, isJoinHash, parseInviteCode, pinProblem } from '../../lib/roles';

type Mode = 'home' | 'invite' | 'owner' | 'login' | 'recover' | 'codes' | 'welcome';

/** D4: the server picks the login name; show it once at the end of claim / invite so nobody is locked out later. */
export function loginNameLine(result: { user?: { username?: string } } | null): string | null {
  const u = result?.user?.username?.trim();
  return u ? `Your login name is ${u}` : null;
}

export interface SignedOutScreenProps {
  onSuccess: (result: LoginResult) => void;
}

const CSS = `
.au { min-height: 100dvh; display: grid; place-items: start center; padding: max(24px, env(safe-area-inset-top)) 16px 40px;
  background: radial-gradient(120% 60% at 50% -10%, var(--kc-brand-soft, #ece9ff) 0%, transparent 62%), var(--kc-bg, #fbfaff);
  color: var(--kc-text, #1d1b2c); font: 500 16px/1.45 var(--kc-font-body, system-ui, sans-serif); box-sizing: border-box; }
.au *, .au *::before, .au *::after { box-sizing: border-box; }
.au__card { width: 100%; max-width: 440px; }
.au__brand { text-align: center; margin: 8px 0 20px; }
.au__mark { font-size: 52px; line-height: 1; }
.au__brand h1 { margin: 8px 0 4px; font-size: 28px; }
.au__brand p { margin: 0; color: var(--kc-text-muted, #5b5873); }
.au__doors { display: grid; gap: 12px; }
.au__door { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 64px; padding: 14px 16px; border-radius: 18px;
  border: 1px solid var(--kc-border, #e4e1f0); background: var(--kc-surface, #fff); color: inherit; font: inherit; text-align: left; cursor: pointer;
  box-shadow: 0 1px 2px rgba(20, 10, 60, .06); }
.au__door:focus-visible, .au__btn:focus-visible, .au input:focus-visible, .au__avatar:focus-visible { outline: 3px solid var(--kc-brand, #6c5ce7); outline-offset: 2px; }
.au__door-emoji { font-size: 28px; }
.au__door strong { display: block; font-size: 17px; }
.au__door span { color: var(--kc-text-muted, #5b5873); font-size: 14px; }
.au__panel { background: var(--kc-surface, #fff); border: 1px solid var(--kc-border, #e4e1f0); border-radius: 22px; padding: 20px 18px; }
.au__panel h2 { margin: 0 0 4px; font-size: 22px; }
.au__panel > p { margin: 0 0 16px; color: var(--kc-text-muted, #5b5873); }
.au__field { display: grid; gap: 6px; margin-bottom: 14px; }
.au__field label, .au__legend { font-weight: 700; font-size: 15px; }
.au input { width: 100%; min-height: 52px; padding: 12px 14px; font-size: 20px; border-radius: 14px; border: 1.5px solid var(--kc-border, #d9d5ea);
  background: var(--kc-surface, #fff); color: inherit; }
.au input.au__code { letter-spacing: .08em; text-transform: uppercase; font-family: ui-monospace, Menlo, monospace; }
.au__hint { font-size: 13px; color: var(--kc-text-muted, #5b5873); }
.au__avatars { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 6px 0 14px; padding: 0; border: 0; }
.au__avatar { min-height: 56px; border-radius: 14px; border: 2px solid var(--kc-border, #e4e1f0); background: var(--kc-surface, #fff); font-size: 28px; cursor: pointer; }
.au__avatar[aria-checked='true'] { border-color: var(--kc-brand, #6c5ce7); background: var(--kc-brand-soft, #ece9ff); }
.au__btn { width: 100%; min-height: 56px; border: 0; border-radius: 16px; background: var(--kc-brand, #6c5ce7); color: #fff; font: 800 18px/1 var(--kc-font-body, system-ui, sans-serif); cursor: pointer; }
.au__btn[disabled] { opacity: .6; cursor: progress; }
.au__btn--ghost { background: transparent; color: var(--kc-brand-strong, #4b3dc9); min-height: 48px; font-size: 16px; margin-top: 8px; }
.au__error { margin: 0 0 12px; padding: 10px 12px; border-radius: 12px; background: #fff0f0; color: #a3122a; font-weight: 700; }
.au__codes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0 16px; padding: 0; list-style: none; }
.au__codes li { font: 700 15px/1.2 ui-monospace, Menlo, monospace; padding: 10px; border-radius: 10px; background: var(--kc-surface-sunk, #f3f1fa); text-align: center; word-break: break-all; }
.au__links { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 12px; margin-top: 18px; }
.au__link { background: none; border: 0; color: var(--kc-brand-strong, #4b3dc9); font: 700 15px/1 var(--kc-font-body, system-ui, sans-serif); min-height: 44px; padding: 0 6px; cursor: pointer; text-decoration: underline; }
`;

function Field(props: { id: string; label: string; hint?: string; children: ComponentChildren }) {
  return (
    <div class="au__field">
      <label for={props.id}>{props.label}</label>
      {props.children}
      {props.hint && <span class="au__hint" id={`${props.id}-hint`}>{props.hint}</span>}
    </div>
  );
}

function PinFields(props: { pin: string; confirm: string; setPin: (v: string) => void; setConfirm: (v: string) => void; label?: string }) {
  const clean = (v: string) => v.replace(/\D/g, '').slice(0, 12);
  return (
    <>
      <Field id="au-pin" label={props.label ?? 'Pick a PIN only you know'} hint="6 to 12 numbers. Nobody else sees it.">
        <input id="au-pin" type="password" inputMode="numeric" autoComplete="new-password" value={props.pin}
          aria-describedby="au-pin-hint" onInput={(e) => props.setPin(clean((e.target as HTMLInputElement).value))} />
      </Field>
      <Field id="au-pin2" label="Type it again">
        <input id="au-pin2" type="password" inputMode="numeric" autoComplete="new-password" value={props.confirm}
          onInput={(e) => props.setConfirm(clean((e.target as HTMLInputElement).value))} />
      </Field>
    </>
  );
}

export function SignedOutScreen(props: SignedOutScreenProps) {
  const initialCode = parseInviteCode(typeof window !== 'undefined' ? window.location.hash : '');
  const [mode, setMode] = useState<Mode>(initialCode || isJoinHash(typeof window !== 'undefined' ? window.location.hash : '') ? 'invite' : 'home');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // shared form state
  const [code, setCode] = useState(initialCode ?? '');
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [username, setUsername] = useState('');
  const [pending, setPending] = useState<LoginResult | null>(null);
  const errRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) errRef.current?.focus();
  }, [error]);

  const go = (next: Mode) => {
    setError(null);
    setPin('');
    setConfirm('');
    setMode(next);
    if (next !== 'invite' && isJoinHash(window.location.hash)) window.history.replaceState(null, '', '#/home');
  };

  const finish = (result: LoginResult, pinLen: number) => {
    rememberPinLength(pinLen);
    setSession(result);
    if (isJoinHash(window.location.hash)) window.history.replaceState(null, '', '#/home');
    props.onSuccess(result);
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // An invite link opened on the child's device checks itself straight away.
  useEffect(() => {
    if (initialCode) void checkInvite(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkInvite = (raw: string) =>
    run(async () => {
      const info = await api.checkInvite(raw.trim());
      setInvite(info);
      setName(info.suggestedName ?? '');
      setAvatar(info.avatarKey && AVATARS.some((a) => a.key === info.avatarKey) ? info.avatarKey : null);
    });

  const acceptInvite = () =>
    run(async () => {
      const problem = !name.trim() ? 'Type the name you want in the app.' : pinProblem(pin, confirm);
      if (problem) throw new Error(problem);
      const result = await api.acceptInvite({ code: code.trim(), displayName: name.trim(), avatarKey: avatar, pin });
      rememberPinLength(pin.length);
      setPending(result);
      setMode('welcome');
    });

  const claim = () =>
    run(async () => {
      const problem = !code.trim() ? 'Type the setup code.' : !name.trim() ? 'Type your name.' : pinProblem(pin, confirm);
      if (problem) throw new Error(problem);
      const result = await api.claim({ setupCode: code.trim(), displayName: name.trim(), pin });
      rememberPinLength(pin.length);
      setPending(result);
      setMode('codes');
    });

  const login = () =>
    run(async () => {
      if (!username.trim() || !/^\d{4,12}$/.test(pin)) throw new Error('Type your login name and PIN.');
      const result = await api.login(username.trim().toLowerCase(), pin);
      finish(result, pin.length);
    });

  const recover = () =>
    run(async () => {
      const problem = !code.trim() ? 'Type one of your recovery codes.' : pinProblem(pin, confirm);
      if (problem) throw new Error(problem);
      const result = await api.recover({ recoveryCode: code.trim(), pin });
      finish(result, pin.length);
    });

  const errorBox = error ? (
    <p class="au__error" role="alert" tabIndex={-1} ref={errRef}>{error}</p>
  ) : null;

  const back = (
    <button type="button" class="au__btn au__btn--ghost" onClick={() => { setCode(''); setInvite(null); go('home'); }}>
      Back
    </button>
  );

  let body: ComponentChildren;
  if (mode === 'home') {
    body = (
      <>
        <div class="au__doors">
          <button type="button" class="au__door" onClick={() => go('invite')} data-testid="door-invite">
            <span class="au__door-emoji" aria-hidden="true">🎟️</span>
            <div><strong>I have an invite</strong><span>A parent gave me a code or a link</span></div>
          </button>
          <button type="button" class="au__door" onClick={() => go('login')} data-testid="door-login">
            <span class="au__door-emoji" aria-hidden="true">🔑</span>
            <div><strong>I already have a login</strong><span>Signing in on another phone or browser</span></div>
          </button>
          <button type="button" class="au__door" onClick={() => { setCode(''); go('owner'); }} data-testid="door-owner">
            <span class="au__door-emoji" aria-hidden="true">🏠</span>
            <div><strong>I'm the household owner</strong><span>First-time setup with the private setup code</span></div>
          </button>
        </div>
        <div class="au__links">
          <button type="button" class="au__link" onClick={() => { setCode(''); go('recover'); }}>Owner lost their phone?</button>
        </div>
      </>
    );
  } else if (mode === 'invite' && !invite) {
    body = (
      <form class="au__panel" onSubmit={(e) => { e.preventDefault(); void checkInvite(code); }}>
        <h2>Join with an invite</h2>
        <p>Enter the code a parent showed you.</p>
        {errorBox}
        <Field id="au-code" label="Invite code">
          <input id="au-code" class="au__code" autoComplete="one-time-code" autoCapitalize="characters" value={code}
            onInput={(e) => setCode((e.target as HTMLInputElement).value)} />
        </Field>
        <button type="submit" class="au__btn" disabled={busy}>{busy ? 'Checking…' : 'Next'}</button>
        {back}
      </form>
    );
  } else if (mode === 'invite' && invite) {
    body = (
      <form class="au__panel" onSubmit={(e) => { e.preventDefault(); void acceptInvite(); }}>
        <h2>{invite.role === 'coadmin' ? 'Welcome, grown-up helper!' : invite.purpose === 'replace' ? 'Welcome back!' : 'Welcome!'}</h2>
        <p>Choose the name you want in the app, an avatar, and your own PIN.</p>
        {errorBox}
        <Field id="au-name" label="Your name in the app">
          <input id="au-name" autoComplete="nickname" maxLength={32} value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </Field>
        <span class="au__legend" id="au-av-label">Pick an avatar</span>
        <div class="au__avatars" role="radiogroup" aria-labelledby="au-av-label">
          {AVATARS.map((a) => (
            <button key={a.key} type="button" role="radio" aria-checked={avatar === a.key} aria-label={a.label}
              class="au__avatar" onClick={() => setAvatar(a.key)}>
              <span aria-hidden="true">{a.emoji}</span>
            </button>
          ))}
        </div>
        <PinFields pin={pin} confirm={confirm} setPin={setPin} setConfirm={setConfirm} />
        <button type="submit" class="au__btn" disabled={busy}>{busy ? 'Setting up…' : "Let's go"}</button>
        {back}
      </form>
    );
  } else if (mode === 'owner') {
    body = (
      <form class="au__panel" onSubmit={(e) => { e.preventDefault(); void claim(); }}>
        <h2>Household owner setup</h2>
        <p>Type the private setup code from your server, then choose your own name and PIN.</p>
        {errorBox}
        <Field id="au-setup" label="Setup code" hint="It is in the HOUSEHOLD-BOOTSTRAP.txt file on your server. It works once.">
          <input id="au-setup" class="au__code" autoComplete="one-time-code" autoCapitalize="characters" value={code}
            aria-describedby="au-setup-hint" onInput={(e) => setCode((e.target as HTMLInputElement).value)} />
        </Field>
        <Field id="au-oname" label="Your name">
          <input id="au-oname" autoComplete="name" maxLength={32} value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </Field>
        <PinFields pin={pin} confirm={confirm} setPin={setPin} setConfirm={setConfirm} label="Choose your parent PIN" />
        <button type="submit" class="au__btn" disabled={busy}>{busy ? 'Setting up…' : 'Claim my household'}</button>
        {back}
      </form>
    );
  } else if (mode === 'codes' && pending) {
    body = (
      <div class="au__panel">
        <h2>Save your recovery codes</h2>
        {loginNameLine(pending) ? (
          <p class="au__loginname" data-testid="login-name"><strong>{loginNameLine(pending)}</strong>. You need it with your PIN to sign in on another phone.</p>
        ) : null}
        <p>If you lose this phone, one of these lets you back in. Each works once. Write them down or print this screen now; they are not shown again.</p>
        <ul class="au__codes" aria-label="Recovery codes">
          {(pending.recoveryCodes ?? []).map((c) => <li key={c}>{c}</li>)}
        </ul>
        <button type="button" class="au__btn" onClick={() => { const r = { ...pending, recoveryCodes: undefined }; setPending(null); finish(r, pin.length || 6); }}>
          I saved them
        </button>
      </div>
    );
  } else if (mode === 'welcome' && pending) {
    body = (
      <div class="au__panel">
        <h2>You're in, {pending.user.displayName}!</h2>
        {loginNameLine(pending) ? (
          <p class="au__loginname" data-testid="login-name"><strong>{loginNameLine(pending)}</strong>. Remember it: you need it with your PIN to sign in on another phone.</p>
        ) : null}
        <button type="button" class="au__btn" onClick={() => { const r = pending; setPending(null); finish(r, pin.length || 6); }}>
          Got it
        </button>
      </div>
    );
  } else if (mode === 'login') {
    body = (
      <form class="au__panel" onSubmit={(e) => { e.preventDefault(); void login(); }}>
        <h2>Sign in</h2>
        <p>Use the login name and PIN you chose when you joined.</p>
        {errorBox}
        <Field id="au-user" label="Login name">
          <input id="au-user" autoComplete="username" autoCapitalize="none" value={username} onInput={(e) => setUsername((e.target as HTMLInputElement).value)} />
        </Field>
        <Field id="au-lpin" label="PIN">
          <input id="au-lpin" type="password" inputMode="numeric" autoComplete="current-password" value={pin}
            onInput={(e) => setPin((e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 12))} />
        </Field>
        <button type="submit" class="au__btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {back}
      </form>
    );
  } else {
    body = (
      <form class="au__panel" onSubmit={(e) => { e.preventDefault(); void recover(); }}>
        <h2>Owner recovery</h2>
        <p>Type one of the recovery codes you saved at setup and choose a new PIN. Your other devices will be signed out.</p>
        {errorBox}
        <Field id="au-rc" label="Recovery code" hint="No codes left? Someone with server access can make a new setup code.">
          <input id="au-rc" class="au__code" autoComplete="one-time-code" autoCapitalize="characters" value={code}
            aria-describedby="au-rc-hint" onInput={(e) => setCode((e.target as HTMLInputElement).value)} />
        </Field>
        <PinFields pin={pin} confirm={confirm} setPin={setPin} setConfirm={setConfirm} label="New parent PIN" />
        <button type="submit" class="au__btn" disabled={busy}>{busy ? 'Checking…' : 'Recover'}</button>
        {back}
      </form>
    );
  }

  return (
    <div class="au">
      <style>{CSS}</style>
      <main class="au__card">
        <header class="au__brand">
          <div class="au__mark" aria-hidden="true">🐾</div>
          <h1>Wobbly Chores</h1>
          <p>Family-only app</p>
        </header>
        {body}
      </main>
    </div>
  );
}

export default SignedOutScreen;
