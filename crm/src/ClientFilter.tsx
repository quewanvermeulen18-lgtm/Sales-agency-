import type { Client } from './types';

export function ClientFilter({ clients, value, onChange }: {
  clients: Client[]; value: string; onChange: (v: string) => void;
}) {
  if (clients.length <= 1) return null;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All clients</option>
      {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}
