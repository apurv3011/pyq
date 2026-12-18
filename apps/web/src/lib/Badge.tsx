import { useId } from 'react';

/**
 * Achievement and level badges, drawn as SVG medallions.
 * The frame (shape + metal) shows the tier, the emblem shows what it is for, the accent tells variants apart.
 */

export type Frame = 'hex' | 'ring' | 'bloom' | 'sun';
export type Emblem = 'flag' | 'book' | 'flame' | 'trophy' | 'crown' | 'star' | 'scroll' | 'compass';
export interface BadgeLook { frame: Frame; emblem: Emblem; accent: number; label: string }

/** metal per frame: [light, mid, dark] */
const METAL: Record<Frame, [string, string, string]> = {
  hex: ['#eef2fa', '#aab4c8', '#5f6a80'],    // silver
  ring: ['#ffd9bf', '#d9967a', '#8a5240'],   // bronze / rose
  bloom: ['#e2d6ff', '#a58bff', '#5b43c9'],  // violet
  sun: ['#fff1b8', '#f2c14e', '#a8731c'],    // gold
};
/** emblem gradients: [top, bottom, highlight] */
const ACCENT: [string, string, string][] = [
  ['#7aa2ff', '#9b5cf6', '#c9b8ff'],  // blue to violet
  ['#ffc35a', '#ff5a36', '#ffe2a8'],  // amber to orange
  ['#ff6fa0', '#e5173f', '#ffc2d4'],  // pink to crimson
  ['#4de8c8', '#2a86f0', '#b8fff0'],  // mint to blue
];
const FACE = '#1a1d3a';

const ACHIEVEMENTS: Record<string, BadgeLook> = {
  'first-step': { frame: 'hex', emblem: 'flag', accent: 0, label: 'START' },
  'note-taker': { frame: 'hex', emblem: 'book', accent: 1, label: '25 NOTES' },
  'streak-7': { frame: 'ring', emblem: 'flame', accent: 1, label: '7 DAYS' },
  'streak-30': { frame: 'ring', emblem: 'flame', accent: 2, label: '30 DAYS' },
  century: { frame: 'bloom', emblem: 'trophy', accent: 0, label: '100' },
  'five-hundred': { frame: 'bloom', emblem: 'trophy', accent: 1, label: '500' },
  thousand: { frame: 'sun', emblem: 'crown', accent: 2, label: '1000' },
};
/** levels, lowest first, as the API names them */
export const LEVEL_LOOKS: BadgeLook[] = [
  { frame: 'hex', emblem: 'compass', accent: 3, label: 'LV.1' },
  { frame: 'ring', emblem: 'scroll', accent: 0, label: 'LV.2' },
  { frame: 'bloom', emblem: 'trophy', accent: 3, label: 'LV.3' },
  { frame: 'sun', emblem: 'star', accent: 1, label: 'LV.4' },
  { frame: 'sun', emblem: 'crown', accent: 2, label: 'LV.5' },
];
export const LEVEL_NAMES = ['Aspirant', 'Prelims Starter', 'Practitioner', 'Prelims Ready', 'Topper Track'];

export function badgeLook(id: string, name = ''): BadgeLook {
  if (ACHIEVEMENTS[id]) return ACHIEVEMENTS[id];
  if (id.startsWith('pro-')) {
    // subject mastery: gold star, accent picked from the subject so each subject looks different
    const slug = id.slice(4);
    const accent = [...slug].reduce((a, c) => a + c.charCodeAt(0), 0) % ACCENT.length;
    return { frame: 'sun', emblem: 'star', accent, label: (name.split(/[\s&]+/)[0] || slug).toUpperCase().slice(0, 9) };
  }
  return { frame: 'hex', emblem: 'star', accent: 0, label: name.toUpperCase().slice(0, 9) };
}
export function levelLook(levelName: string): BadgeLook {
  const i = LEVEL_NAMES.indexOf(levelName);
  return LEVEL_LOOKS[Math.max(0, i)];
}

/* ---------- shapes (viewBox 0 0 120 130, medallion centred on 60,58) ---------- */
const CX = 60, CY = 58;
const poly = (pts: [number, number][]) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') + 'Z';
const hexPts = (r: number): [number, number][] => [0, 1, 2, 3, 4, 5].map((k) => {
  const a = (Math.PI / 3) * k - Math.PI / 2;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
});
/** wavy outline: n lobes between radii r±amp */
function wavy(r: number, amp: number, n: number) {
  const pts: [number, number][] = [];
  for (let i = 0; i < 96; i++) {
    const a = (2 * Math.PI * i) / 96 - Math.PI / 2;
    const rr = r + amp * Math.cos(n * a);
    pts.push([CX + rr * Math.cos(a), CY + rr * Math.sin(a)]);
  }
  return poly(pts);
}
/** sunburst outline: n sharp-ish points */
function burst(r: number, amp: number, n: number) {
  const pts: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const rr = i % 2 ? r - amp : r + amp;
    pts.push([CX + rr * Math.cos(a), CY + rr * Math.sin(a)]);
  }
  return poly(pts);
}
const circle = (r: number) => `M${CX - r} ${CY}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

function outer(frame: Frame) {
  switch (frame) {
    case 'hex': return poly(hexPts(50));
    case 'ring': return circle(47);
    case 'bloom': return wavy(47, 3.2, 10);
    case 'sun': return burst(49, 3.4, 16);
  }
}
function inner(frame: Frame) {
  switch (frame) {
    case 'hex': return poly(hexPts(43));
    case 'ring': return circle(40);
    case 'bloom': return poly([0, 1, 2, 3, 4, 5, 6].map((k) => {
      const a = ((2 * Math.PI) / 7) * k - Math.PI / 2;
      return [CX + 41 * Math.cos(a), CY + 41 * Math.sin(a)] as [number, number];
    }));
    case 'sun': return circle(40);
  }
}

const EMBLEM: Record<Emblem, { body: string; shine: string }> = {
  flag: {
    body: 'M44 32v42M46 34c8-4 14 3 22 0s12-4 14-2v20c-4-2-8 0-14 2s-14-3-22 1z',
    shine: 'M48 37c6-2 11 3 18 1v8c-7 2-12-3-18-1z',
  },
  book: {
    body: 'M38 38c8-3 16-2 22 3 6-5 14-6 22-3v34c-8-3-16-2-22 3-6-5-14-6-22-3z',
    shine: 'M42 42c5-1.5 10-1 14 2v6c-4-3-9-3.5-14-2z',
  },
  flame: {
    body: 'M60 28c4 10 16 15 16 30a16 16 0 0 1-32 0c0-7 4-11 7-14 0 5 2 8 5 9-2-9 0-18 4-25z',
    shine: 'M60 58c3 4 6 6 6 10a6 6 0 0 1-12 0c0-4 3-6 6-10z',
  },
  trophy: {
    body: 'M44 32h32v14c0 10-7 17-16 17s-16-7-16-17zM56 63h8v7h7v6H49v-6h7zM44 36h-7v5c0 6 4 10 9 10M76 36h7v5c0 6-4 10-9 10',
    shine: 'M60 33l14 0v12c0 4-1 7-3 9z',
  },
  crown: {
    body: 'M36 70l-4-32 14 12 14-20 14 20 14-12-4 32z',
    shine: 'M60 34l10 15-10 9-10-9z',
  },
  star: {
    body: 'M60 28l8.8 17.8 19.6 2.9-14.2 13.8 3.4 19.6L60 72.9l-17.6 9.2 3.4-19.6-14.2-13.8 19.6-2.9z',
    shine: 'M60 28l8.8 17.8L60 56z',
  },
  scroll: {
    body: 'M42 36h30a6 6 0 0 1 6 6v30H48a6 6 0 0 1-6-6zM42 36a6 6 0 0 0-6 6h12a6 6 0 0 0-6-6z',
    shine: 'M50 46h20M50 54h20M50 62h12',
  },
  compass: {
    body: 'M60 30a24 24 0 1 1 0 48 24 24 0 0 1 0-48zM60 38l6 16-6 16-6-16z',
    shine: 'M60 38l6 16H54z',
  },
};
const OUTLINE_ONLY = new Set<Emblem>(['flag', 'trophy', 'scroll']);

function sparkle(x: number, y: number, s: number) {
  return `M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`;
}

/** the medallion; `locked` draws it greyed out with a padlock */
export function Badge({ look, size = 96, locked = false, title }: { look: BadgeLook; size?: number; locked?: boolean; title?: string }) {
  const uid = useId().replace(/:/g, '');
  const [ml, mm, md] = METAL[look.frame];
  const [a1, a2, hi] = ACCENT[look.accent % ACCENT.length];
  const em = EMBLEM[look.emblem];
  const id = (s: string) => `${s}${uid}`;
  const url = (s: string) => `url(#${id(s)})`;
  const labelSize = look.label.length > 7 ? 7.4 : look.label.length > 5 ? 8.6 : 10;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className={'badge-svg' + (locked ? ' locked' : '')} width={size} height={(size * 130) / 120} viewBox="0 0 120 130" role="img" aria-label={title}>
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={id('m')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={ml} /><stop offset=".45" stopColor={mm} /><stop offset=".7" stopColor={ml} /><stop offset="1" stopColor={md} />
        </linearGradient>
        <linearGradient id={id('a')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={a1} /><stop offset="1" stopColor={a2} />
        </linearGradient>
        <radialGradient id={id('f')} cx=".5" cy=".35" r=".7">
          <stop offset="0" stopColor="#2b3060" /><stop offset="1" stopColor={FACE} />
        </radialGradient>
        <clipPath id={id('c')}><path d={inner(look.frame)} /></clipPath>
      </defs>

      {/* hanger loop / ribbon tails behind the medallion */}
      {look.frame === 'sun' && <circle cx={CX} cy="6" r="3.6" fill="none" stroke={url('m')} strokeWidth="2" />}
      {look.frame === 'ring' && <g strokeLinejoin="round"><path d="M34 0h13l14 22H48z" fill={url('a')} /><path d="M86 0H73L59 22h13z" fill={a2} /><path d="M34 0h13l14 22H48z" fill="#000" opacity=".15" /></g>}
      {look.frame === 'hex' && <path d="M42 96l-6 26 12-7 8 9 2-26zM78 96l6 26-12-7-8 9-2-26z" fill={md} stroke={url('m')} strokeWidth="1.5" strokeLinejoin="round" />}

      {/* metal frame and dark face */}
      <path d={outer(look.frame)} fill={url('m')} stroke={md} strokeWidth=".8" strokeLinejoin="round" />
      <path d={inner(look.frame)} fill={url('f')} stroke={md} strokeWidth="1.2" strokeLinejoin="round" />

      {/* face decoration: arcs, inner rule, sparkles */}
      <g clipPath={url('c')} fill="none" stroke={ml} strokeOpacity=".22" strokeWidth="1.2">
        <circle cx="96" cy="84" r="18" /><circle cx="96" cy="84" r="26" /><circle cx="22" cy="30" r="16" />
        <path d={inner(look.frame)} transform={`translate(${CX} ${CY}) scale(.86) translate(${-CX} ${-CY})`} strokeOpacity=".35" />
      </g>
      <g fill={ml} opacity=".9">
        <path d={sparkle(40, 26, 2.6)} /><path d={sparkle(84, 34, 2)} /><path d={sparkle(30, 62, 1.6)} />
      </g>

      {/* emblem */}
      {OUTLINE_ONLY.has(look.emblem)
        ? <g fill="none" stroke={url('a')} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
            <path d={em.body} fill={url('a')} fillOpacity={look.emblem === 'scroll' ? 1 : 0.95} strokeWidth={look.emblem === 'flag' ? 4 : 3} />
            <path d={em.shine} stroke={hi} strokeWidth={look.emblem === 'scroll' ? 2.6 : 0} fill={look.emblem === 'scroll' ? 'none' : hi} fillOpacity=".55" />
          </g>
        : <g>
            <path d={em.body} fill={url('a')} fillRule="evenodd" />
            <path d={em.shine} fill={hi} opacity=".6" />
          </g>}

      {/* ribbon with the label */}
      <path d="M22 86h76l-5 8 5 8H22l5-8z" fill={md} />
      <path d="M28 84h64v20H28z" fill={FACE} stroke={url('m')} strokeWidth="2" strokeLinejoin="round" />
      <text x={CX} y="97.6" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontWeight="800" fontStyle="italic" fontSize={labelSize} fill="#fff" letterSpacing=".3">{look.label}</text>

      {locked && (
        <g>
          <circle cx="94" cy="20" r="11" fill="#2a2e45" stroke="#8a90a8" strokeWidth="1.5" />
          <path d="M89.5 19.5h9v7h-9zM91 19.5v-2.5a3 3 0 0 1 6 0v2.5" fill="none" stroke="#e6e8f0" strokeWidth="1.6" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
}
