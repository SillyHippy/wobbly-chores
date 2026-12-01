import type { ComponentChildren } from 'preact';
import './ui.css';

type ChildrenProps = { children: ComponentChildren; class?: string };
export function Stack({ children, class: className = '' }: ChildrenProps) {
  return <div class={`wc2-stack ${className}`}>{children}</div>;
}
export function Grid({ children, min = 150, class: className = '' }: ChildrenProps & { min?: number }) {
  return <div class={`wc2-grid ${className}`} style={{ '--wc2-grid-min': `${Math.max(80, min)}px` }}>{children}</div>;
}
export function Card({ children, footer, class: className = '' }: ChildrenProps & { footer?: ComponentChildren }) {
  return <article class={`wc2-card ${className}`}>
    <div class="wc2-card__body">{children}</div>
    {footer ? <footer class="wc2-card__footer">{footer}</footer> : null}
  </article>;
}
export function Chip({ children }: ChildrenProps) {
  return <span class="wc2-chip">{children}</span>;
}
export function Button({ children, onClick, disabled = false }: ChildrenProps & { onClick?: () => void; disabled?: boolean }) {
  return <button type="button" class="wc2-button" onClick={onClick} disabled={disabled}>{children}</button>;
}
export function SectionHeader({ children, description }: ChildrenProps & { description?: string }) {
  return <header class="wc2-section-header"><h2>{children}</h2>{description ? <p>{description}</p> : null}</header>;
}
