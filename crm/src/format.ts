const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
export const money = (n: number | null | undefined) => (n == null ? '—' : gbp.format(Number(n)));
export const day = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const month = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '—';
export const today = () => new Date().toISOString().slice(0, 10);
/** Turn empty strings from forms into nulls before saving. */
export function clean<T extends Record<string, unknown>>(o: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = v === '' ? null : v;
  return out as T;
}
