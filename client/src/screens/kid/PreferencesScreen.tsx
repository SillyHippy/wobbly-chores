import { useState } from 'preact/hooks';
import { clearSession } from '../../lib/session';
import { isMuted, setMuted } from '../../lib/sound';
import type { MePayload } from '../../lib/types';
import { Card, Button, Stack } from '../../ui/layout';

export type ThemeChoice = 'system' | 'light' | 'dark';
export function PreferencesScreen(props: {
  me: MePayload | null;
  theme: ThemeChoice;
  onThemeChange: (theme: ThemeChoice) => void;
}) {
  const [muted, changeMuted] = useState(isMuted);
  return <div class="kc-screen"><div class="kc-screen__inner wc2-page">
    <header class="wc2-page__head"><span class="wc2-eyebrow">MAKE IT YOURS</span><h1>Settings</h1><p>A few comforts for your day.</p></header>
    <Stack>
      <Card><h2>Appearance</h2><p>Choose what feels comfortable. These settings stay on this device.</p>
        <label class="wc2-preference"><span>Theme</span>
          <select aria-label="Theme" value={props.theme} onChange={(e) => props.onThemeChange(e.currentTarget.value as ThemeChoice)}>
            <option value="system">Match my device</option><option value="light">Light</option><option value="dark">Dark</option>
          </select>
        </label>
      </Card>
      <Card><h2>Sound</h2><label class="wc2-preference"><span>Little sound effects</span>
        <input type="checkbox" role="switch" aria-label="Little sound effects" checked={!muted}
          onChange={(e) => { const next = !e.currentTarget.checked; setMuted(next); changeMuted(next); }} />
      </label><p>Motion follows your device’s reduced-motion setting.</p></Card>
      <Card><h2>Your account</h2><p>Signed in as {props.me?.user.displayName ?? 'you'}.</p>
        <Button onClick={() => clearSession({ revoke: true })}>Sign out on this device</Button>
      </Card>
    </Stack>
  </div></div>;
}
