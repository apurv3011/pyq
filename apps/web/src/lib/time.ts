export function ago(utc: string) {
  const s = Math.max(1, (Date.now() - Date.parse(utc.replace(' ', 'T') + (utc.includes('Z') ? '' : 'Z'))) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 60) return `${Math.round(s / 86400)}d ago`;
  return `${Math.round(s / 86400 / 30)}mo ago`;
}
export const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(' : ');
};
export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
export const daysUntil = (iso: string) => {
  const t = Date.parse(iso + 'T00:00:00');
  return Number.isNaN(t) ? null : Math.ceil((t - new Date().setHours(0, 0, 0, 0)) / 864e5);
};
