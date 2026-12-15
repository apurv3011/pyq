/**
 * Built-in avatars. An avatar is saved in the profile's avatarUrl as a short code such as
 * "avatar:b2s1h3c0e1m2a0t4" (one letter per part, then the option number) and drawn here as an SVG.
 * The server accepts that form next to http(s) image URLs.
 */

export interface AvatarSpec { b: number; s: number; h: number; c: number; e: number; m: number; a: number; t: number }
export type AvatarPart = keyof AvatarSpec;

export const BG = ['#cfeae0', '#d6e4ff', '#ffe1d6', '#fff1c2', '#ead9ff', '#ffd6e7', '#d9f2ff', '#2f4a63'];
export const SKIN = ['#fde0c5', '#f3c9a4', '#e0ac7e', '#c68642', '#8d5524', '#5c3a21'];
export const HAIR_COLOR = ['#2b2118', '#5a3825', '#a0522d', '#d6b370', '#9aa0a6', '#6c5ce7'];
export const SHIRT = ['#2f4a63', '#16a34a', '#dc2626', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#475569'];

/** labels for the option pickers; the number of options per part comes from these */
export const PARTS: { key: AvatarPart; label: string; kind: 'color' | 'shape'; options: string[] }[] = [
  { key: 'h', label: 'Hair', kind: 'shape', options: ['None', 'Short', 'Long', 'Bun', 'Curly', 'Side part', 'Ponytail'] },
  { key: 'c', label: 'Hair colour', kind: 'color', options: HAIR_COLOR },
  { key: 's', label: 'Skin', kind: 'color', options: SKIN },
  { key: 'e', label: 'Eyes', kind: 'shape', options: ['Open', 'Happy', 'Wink', 'Calm'] },
  { key: 'm', label: 'Mouth', kind: 'shape', options: ['Smile', 'Grin', 'Straight', 'Surprised'] },
  { key: 'a', label: 'Extras', kind: 'shape', options: ['None', 'Glasses', 'Sunglasses', 'Bindi', 'Earrings', 'Beard'] },
  { key: 't', label: 'Top', kind: 'color', options: SHIRT },
  { key: 'b', label: 'Background', kind: 'color', options: BG },
];
const COUNT = Object.fromEntries(PARTS.map((p) => [p.key, p.options.length])) as Record<AvatarPart, number>;
const ORDER: AvatarPart[] = ['b', 's', 'h', 'c', 'e', 'm', 'a', 't'];

export const DEFAULT_AVATAR: AvatarSpec = { b: 0, s: 1, h: 1, c: 0, e: 0, m: 0, a: 0, t: 0 };

export const isAvatarCode = (u: string | null | undefined): u is string => !!u && /^avatar:([a-z]\d{1,2}){1,12}$/.test(u);

export function encodeAvatar(a: AvatarSpec) {
  return 'avatar:' + ORDER.map((k) => k + a[k]).join('');
}
export function decodeAvatar(code: string): AvatarSpec {
  const out = { ...DEFAULT_AVATAR };
  for (const [, k, n] of code.slice(7).matchAll(/([a-z])(\d{1,2})/g)) {
    if (k in COUNT) out[k as AvatarPart] = Math.min(Number(n), COUNT[k as AvatarPart] - 1);
  }
  return out;
}
export function randomAvatar(): AvatarSpec {
  const r = (k: AvatarPart) => Math.floor(Math.random() * COUNT[k]);
  // keep extras rare-ish so most random faces are plain
  return { b: r('b'), s: r('s'), h: r('h'), c: r('c'), e: r('e'), m: r('m'), a: Math.random() < 0.5 ? 0 : r('a'), t: r('t') };
}

const INK = '#2d2a32';

function backHair(a: AvatarSpec, col: string) {
  if (a.h === 2) return `<path d="M30 56C28 28 44 19 60 19s32 9 30 37l2 40c-7 5-14 4-18-1V60H46v35c-4 5-11 6-18 1z" fill="${col}"/>`;
  if (a.h === 3) return `<circle cx="60" cy="17" r="11" fill="${col}"/>`;
  if (a.h === 6) return `<path d="M80 38c18 4 22 30 12 50-4-12-8-24-14-32z" fill="${col}"/>`;
  return '';
}
function frontHair(a: AvatarSpec, col: string) {
  switch (a.h) {
    case 1: case 3: case 6: return `<path d="M33 54C31 30 45 22 60 22s29 8 27 32c-4-12-12-19-27-19S37 42 33 54z" fill="${col}"/>`;
    case 2: return `<path d="M33 58C31 32 45 22 60 22s29 10 27 36c-6-14-14-21-27-21S39 44 33 58z" fill="${col}"/>`;
    case 4: return [[38, 40, 9], [46, 30, 10], [58, 26, 11], [70, 28, 10], [80, 36, 10], [84, 47, 7], [35, 50, 7]]
      .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${col}"/>`).join('');
    case 5: return `<path d="M33 55C30 30 46 21 62 22c18 1 28 12 25 32-3-11-9-17-17-20-8 6-24 8-37 21z" fill="${col}"/>`;
    default: return '';
  }
}
function eyes(a: AvatarSpec) {
  const dot = (x: number) => `<circle cx="${x}" cy="56" r="3.2" fill="${INK}"/>`;
  const arc = (x: number) => `<path d="M${x - 4} 57q4-5 8 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
  const line = (x: number) => `<path d="M${x - 4} 56h8" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
  switch (a.e) {
    case 1: return arc(50) + arc(70);
    case 2: return dot(50) + arc(70);
    case 3: return line(50) + line(70);
    default: return dot(50) + dot(70);
  }
}
function mouth(a: AvatarSpec) {
  switch (a.m) {
    case 1: return `<path d="M51 68h18q-1 10-9 10t-9-10z" fill="${INK}"/><path d="M53 69h14v2H53z" fill="#fff"/>`;
    case 2: return `<path d="M54 71h12" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
    case 3: return `<ellipse cx="60" cy="72" rx="4" ry="5" fill="${INK}"/>`;
    default: return `<path d="M52 69q8 8 16 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
  }
}
function extras(a: AvatarSpec, hair: string) {
  switch (a.a) {
    case 1: return `<g stroke="${INK}" stroke-width="2" fill="none"><circle cx="50" cy="56" r="7"/><circle cx="70" cy="56" r="7"/><path d="M57 56h6M43 55l-8-2M77 55l8-2"/></g>`;
    case 2: return `<g fill="${INK}"><rect x="41" y="51" width="16" height="10" rx="4"/><rect x="63" y="51" width="16" height="10" rx="4"/></g><path d="M57 55h6M41 54l-6-2M79 54l6-2" stroke="${INK}" stroke-width="2"/>`;
    case 3: return `<circle cx="60" cy="45" r="2.4" fill="#dc2626"/>`;
    case 4: return `<circle cx="34" cy="64" r="2.6" fill="#f5b700"/><circle cx="86" cy="64" r="2.6" fill="#f5b700"/>`;
    case 5: return `<path d="M35 58c2 16 12 25 25 25s23-9 25-25c-4 8-8 10-12 9-4 4-9 5-13 5s-9-1-13-5c-4 1-8-1-12-9z" fill="${hair}"/>${mouth(a)}`;
    default: return '';
  }
}

export function avatarSvg(a: AvatarSpec) {
  const skin = SKIN[a.s], hair = HAIR_COLOR[a.c];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">`
    + `<rect width="120" height="120" fill="${BG[a.b]}"/>`
    + backHair(a, hair)
    + `<path d="M18 120c0-24 18-36 42-36s42 12 42 36z" fill="${SHIRT[a.t]}"/>`
    + `<path d="M50 72h20v14q-10 8-20 0z" fill="${skin}"/><path d="M50 78q10 6 20 0v-4H50z" fill="#000" opacity=".1"/>`
    + `<circle cx="34" cy="57" r="5.5" fill="${skin}"/><circle cx="86" cy="57" r="5.5" fill="${skin}"/>`
    + `<ellipse cx="60" cy="54" rx="26" ry="29" fill="${skin}"/>`
    + `<circle cx="45" cy="65" r="4" fill="#ff7a7a" opacity=".18"/><circle cx="75" cy="65" r="4" fill="#ff7a7a" opacity=".18"/>`
    + frontHair(a, hair) + eyes(a) + mouth(a) + extras(a, hair)
    + `</svg>`;
}

const dataUri = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
export const avatarDataUri = (a: AvatarSpec) => dataUri(avatarSvg(a));

/** what to put in an <img src>: an avatar code becomes an inline SVG, anything else passes through */
export function avatarSrc(url: string | null | undefined): string {
  if (!url) return '';
  return isAvatarCode(url) ? avatarDataUri(decodeAvatar(url)) : url;
}
