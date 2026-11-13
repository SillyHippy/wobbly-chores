// Hash deep links that carry an intent, not just a tab.

/** `#/store?draw=daily` (Home's Daily draw card): open the Card Machine and run the free daily draw there. */
export function wantsDailyDraw(hash: string): boolean {
  const [path, query = ''] = (hash || '').replace(/^#\/?/, '').split('?');
  return path.toLowerCase() === 'store' && new URLSearchParams(query).get('draw') === 'daily';
}
