import { useEffect, useRef, useState } from 'react';
import { useAuth } from './auth';
import { Badge, badgeLook, levelLook } from './Badge';
import { ShareSheet } from './ShareSheet';
import { badgeCardImage, svgIn } from './shareCards';
import type { Summary } from '../types';

export interface BadgeShareInfo { kind: 'badge' | 'level'; name: string; description: string; svg: string }

/** The share sheet for one badge or level. */
export function BadgeShareSheet({ info, onClose }: { info: BadgeShareInfo; onClose: () => void }) {
  const { user } = useAuth();
  const url = window.location.origin + '/';
  const text = info.kind === 'level'
    ? `I reached the "${info.name}" level on QuestionHour, practising UPPCS, BPSC & State PCS previous-year questions.`
    : `I earned the "${info.name}" badge on QuestionHour: ${info.description}.`;
  return (
    <ShareSheet
      heading={info.kind === 'level' ? 'Share your level' : 'Share your badge'}
      make={() => badgeCardImage({ name: user?.name ?? '', badge: info.name, description: info.description, svg: info.svg, kind: info.kind })}
      text={text} url={url} fileName={`questionhour-${info.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`}
      onClose={onClose}
    />
  );
}

/** A small share button. */
export function ShareButton({ onClick, label = 'Share' }: { onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; label?: string }) {
  return (
    <button type="button" className="share-btn" onClick={onClick} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
      </svg>
      <span>{label}</span>
    </button>
  );
}

type Seen = { badges: string[]; level: string };
const key = (id: number) => `qh-seen-badges-${id}`;

/**
 * Pops up once for each badge (or level) earned since the last visit, with a share button.
 * The first time it runs for a user it only remembers what they already have.
 */
export function NewBadgePopup({ summary }: { summary: Summary | null | undefined }) {
  const { user } = useAuth();
  const [queue, setQueue] = useState<BadgeShareInfo[]>([]);
  const [sharing, setSharing] = useState<BadgeShareInfo | null>(null);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!summary || !user) return;
    const earned = summary.badges.filter((b) => b.earned);
    const now: Seen = { badges: earned.map((b) => b.id), level: summary.level.name };
    let before: Seen | null = null;
    try { before = JSON.parse(localStorage.getItem(key(user.id)) || 'null'); } catch { /* start fresh */ }
    localStorage.setItem(key(user.id), JSON.stringify(now));
    if (!before) return;
    const fresh: BadgeShareInfo[] = earned.filter((b) => !before!.badges.includes(b.id))
      .map((b) => ({ kind: 'badge', name: b.name, description: b.description, svg: '' }));
    if (before.level !== now.level) fresh.unshift({ kind: 'level', name: now.level, description: summary.level.next ? `Next up: ${summary.level.next.name}` : 'The top level', svg: '' });
    if (fresh.length) setQueue((q) => [...q, ...fresh]);
  }, [summary, user]);

  const cur = queue[0];
  if (sharing) return <BadgeShareSheet info={sharing} onClose={() => { setSharing(null); setQueue((q) => q.slice(1)); }} />;
  if (!cur) return null;
  const look = cur.kind === 'level' ? levelLook(cur.name) : badgeLook(summary!.badges.find((b) => b.name === cur.name)?.id ?? cur.name, cur.name);
  const close = () => setQueue((q) => q.slice(1));
  return (
    <div className="sh-back" onClick={close}>
      <div className="sh nb" role="dialog" aria-modal="true" aria-label="New badge" onClick={(e) => e.stopPropagation()}>
        <div className="nb-kick">{cur.kind === 'level' ? 'New level!' : 'New badge!'}</div>
        <div ref={holder} className="nb-badge"><Badge look={look} size={150} title={cur.name} /></div>
        <h3>{cur.name}</h3>
        <p className="muted">{cur.description}</p>
        <div className="sh-acts nb-acts">
          <button className="btn primary" onClick={() => setSharing({ ...cur, svg: svgIn(holder.current) })}>Share it</button>
          <button className="btn" onClick={close}>{queue.length > 1 ? 'Next' : 'Close'}</button>
        </div>
      </div>
    </div>
  );
}
