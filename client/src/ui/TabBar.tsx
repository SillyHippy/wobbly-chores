import { useState } from 'preact/hooks';
import type { AppTab } from '../lib/roles';
import { canSeeAdmin } from '../lib/roles';
import { Sheet } from './Sheet';
import { House, ListChecks, Sofa, ShoppingBag, Menu } from 'lucide-preact';
import './ui.css';

const PRIMARY = [
  { key: 'home', label: 'Home', icon: House },
  { key: 'jobs', label: 'Jobs', icon: ListChecks },
  { key: 'house', label: 'House', icon: Sofa },
  { key: 'store', label: 'Shop', icon: ShoppingBag }
] as const;
const MORE = [
  { key: 'closet', label: 'Closet', icon: '👕', detail: 'Dress your pet and avatar' },
  { key: 'world', label: 'World (Town)', icon: '🌍', detail: 'Visit the neighborhood' },
  { key: 'reminders', label: 'Reminders', icon: '⏰', detail: 'Small nudges for your day' },
  { key: 'collection', label: 'Collection', icon: '🐾', detail: 'Your creatures, all together' },
  { key: 'settings', label: 'Settings', icon: '⚙️', detail: 'Appearance and sound' }
] as const;

export function TabBar(props: {
  active: AppTab;
  role?: string;
  onNavigate: (tab: AppTab) => void;
  onLock: () => void;
}) {
  const [open, setOpen] = useState(false);
  const go = (tab: AppTab) => {
    setOpen(false);
    props.onNavigate(tab);
  };
  const moreActive = !PRIMARY.some((item) => item.key === props.active);
  return <>
    <nav class="wc2-tabbar" aria-label="Main">
      {PRIMARY.map((item) => <button type="button" key={item.key}
        aria-current={props.active === item.key ? 'page' : undefined}
        onClick={() => go(item.key)}>
        <span aria-hidden="true" class="wc2-tabbar__icon"><item.icon size={23} strokeWidth={2} /></span>
        <span>{item.label}</span>
      </button>)}
      <button type="button" aria-haspopup="dialog" aria-expanded={open}
        aria-current={moreActive ? 'page' : undefined} onClick={() => setOpen(true)}>
        <span aria-hidden="true" class="wc2-tabbar__icon"><Menu size={23} strokeWidth={2} /></span><span>More</span>
      </button>
    </nav>
    <Sheet open={open} onClose={() => setOpen(false)} title="More" subtitle="Your little world">
      <div class="wc2-more">
        {MORE.map((item) => <button key={item.key} type="button" onClick={() => go(item.key)}>
          <span aria-hidden="true" class="wc2-more__icon">{item.icon}</span>
          <span><strong>{item.label}</strong><small>{item.detail}</small></span>
          <span aria-hidden="true">›</span>
        </button>)}
        {canSeeAdmin(props.role) && <button type="button" onClick={() => go('admin')}>
          <span aria-hidden="true" class="wc2-more__icon">🔒</span>
          <span><strong>Grown-ups</strong><small>Manage your household</small></span><span aria-hidden="true">›</span>
        </button>}
        <button type="button" onClick={() => { setOpen(false); props.onLock(); }}>
          <span aria-hidden="true" class="wc2-more__icon">🔐</span>
          <span><strong>Lock the screen</strong><small>Keep your account private</small></span><span aria-hidden="true">›</span>
        </button>
      </div>
    </Sheet>
  </>;
}
