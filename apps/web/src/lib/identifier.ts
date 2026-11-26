/** same rules as the server (apps/api/src/auth.js), used for instant feedback only */
export function parseIdentifier(raw: string): { type: 'email' | 'mobile'; value: string } | null {
  const s = raw.trim();
  if (!s) return null;
  if (s.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? { type: 'email', value: s.toLowerCase() } : null;
  let d = s.replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(d)) return null;
  d = d.replace(/^\+/, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? { type: 'mobile', value: d } : null;
}
export const looksLikeNumber = (s: string) => /^[+\d][\d\s\-().]*$/.test(s.trim()) && s.trim().length > 0;

export const passwordRules = (pw: string) => [
  { ok: pw.length >= 8, label: 'At least 8 characters' },
  { ok: /[A-Za-z]/.test(pw) && /\d/.test(pw), label: 'A letter and a number' },
  { ok: pw.length >= 12 || (pw.length >= 8 && /[^A-Za-z0-9]/.test(pw) && /[A-Z]/.test(pw)), label: 'Longer, or mixed case with a symbol (stronger)' },
];
