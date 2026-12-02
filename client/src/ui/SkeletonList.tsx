import './feedback.css';

export function SkeletonList({ count = 3, label = 'Loading…', grid = false }: {
  count?: number; label?: string; grid?: boolean;
}) {
  return <div class={`wc2-skeleton-list${grid ? ' wc2-skeleton-list--grid' : ''}`}
    role="status" aria-busy="true">
    <span class="wc2-skeleton__label">{label}</span>
    {Array.from({ length: Math.max(1, Math.min(12, count)) }, (_, index) =>
      <div class="wc2-skeleton" aria-hidden="true" key={index}>
        <span class="wc2-skeleton__art" />
        <span class="wc2-skeleton__lines"><i /><i /></span>
      </div>
    )}
  </div>;
}
