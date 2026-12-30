export const BASE = `${import.meta.env.BASE_URL || '/'}module2`;
export const date = (iso) => new Date(typeof iso === 'string' ? `${iso}T00:00:00Z` : iso)
  .toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const amount = (v) => (v >= 10 ? Math.round(v).toLocaleString('en-IN') : String(Number(v.toFixed(1))));
export const unit = (v) => (amount(v) === '1' ? 'hectare' : 'hectares');
export const ha = (v) => `${amount(v)} ${unit(v)}`;
export const metres = (v) => `${Math.round(v).toLocaleString('en-IN')} m`;
export const pct = (v) => `${Math.round(v * 100)}%`;
const FIELD_HA = 0.714;                       // a 105 x 68 m football field
export function fields(v) {
  const n = v / FIELD_HA;
  if (n < 0.75) return 'Under 1 football field';
  return n < 1.5 ? 'About 1 football field' : `About ${Math.round(n).toLocaleString('en-IN')} football fields`;
}
export const calm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
