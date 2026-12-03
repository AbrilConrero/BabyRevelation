export async function api<T = any>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const response = await fetch(`/api${path}`, { credentials: 'same-origin', ...(body !== undefined ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'No pudimos conectar. Intentá nuevamente.');
  return data;
}
export function voteToken(): string {
  const existing = localStorage.getItem('baby-vote-token');
  if (existing && /^[a-f0-9]{64}$/.test(existing)) return existing;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('baby-vote-token', token); return token;
}
