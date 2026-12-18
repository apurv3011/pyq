/**
 * Square share images (1080×1080 PNG) for quiz results and badges, drawn on a canvas in the browser.
 * Square works everywhere: WhatsApp, Instagram feed, Telegram, X.
 */

const W = 1080;
const BG_TOP = '#131b2b', BG_BOTTOM = '#2f4a63';
const INK = '#e8f3ef', SOFT = '#9fb7c3', MINT = '#7ee0bd', TINT = '#cfeae0';
const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';

export const siteHost = () => window.location.host.replace(/^www\./, '');

async function canvas() {
  // make sure the page font is ready, so the canvas does not fall back mid-draw
  try { await Promise.all([document.fonts.load(`800 64px Inter`), document.fonts.load(`500 32px Inter`)]); } catch { /* use the fallback */ }
  const c = document.createElement('canvas');
  c.width = W; c.height = W;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, W, W);
  bg.addColorStop(0, BG_TOP); bg.addColorStop(1, BG_BOTTOM);
  g.fillStyle = bg; g.fillRect(0, 0, W, W);
  // soft rings in the corner, as on the link-preview image
  g.strokeStyle = 'rgba(207,234,224,.07)'; g.lineWidth = 2;
  for (const r of [260, 340, 420]) { g.beginPath(); g.arc(W - 40, W - 60, r, 0, Math.PI * 2); g.stroke(); }
  return { c, g };
}

function brand(g: CanvasRenderingContext2D) {
  // logo tile + name, top left
  g.fillStyle = TINT; roundRect(g, 72, 72, 72, 72, 18); g.fill();
  g.strokeStyle = BG_TOP; g.lineWidth = 6.5; g.lineCap = 'round';
  const s = 72 / 24, ox = 72, oy = 72;   // the bridge mark, drawn from its 24×24 path
  const P = (x: number, y: number) => [ox + x * s, oy + y * s] as const;
  g.beginPath(); g.moveTo(...P(2.5, 17)); g.lineTo(...P(21.5, 17)); g.stroke();
  g.beginPath(); g.moveTo(...P(5, 17)); g.bezierCurveTo(...P(5, 12), ...P(8, 9), ...P(12, 9)); g.bezierCurveTo(...P(16, 9), ...P(19, 12), ...P(19, 17)); g.stroke();
  for (const [x, top] of [[8, 13.5], [12, 12], [16, 13.5]]) { g.beginPath(); g.moveTo(...P(x, 17)); g.lineTo(...P(x, top)); g.stroke(); }
  g.fillStyle = INK; g.font = `700 40px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillText('QuestionHour', 166, 110);
}

function footer(g: CanvasRenderingContext2D, line: string) {
  g.fillStyle = 'rgba(207,234,224,.12)'; roundRect(g, 72, 920, W - 144, 96, 24); g.fill();
  g.textBaseline = 'middle';
  g.fillStyle = MINT; g.font = `700 30px ${FONT}`; g.textAlign = 'right';
  const host = siteHost();
  g.fillText(host, W - 104, 968);
  const room = W - 208 - g.measureText(host).width - 36;
  g.fillStyle = INK; g.font = `600 30px ${FONT}`; g.textAlign = 'left';
  g.fillText(fit(g, line, room), 104, 968);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
/** shortens text with … until it fits in `max` pixels */
function fit(g: CanvasRenderingContext2D, text: string, max: number) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}
/** centred text over at most `lines` lines */
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number, lines = 2) {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (g.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur);
  const shown = out.slice(0, lines);
  if (out.length > lines) shown[lines - 1] = fit(g, out.slice(lines - 1).join(' '), max);
  shown.forEach((l, i) => g.fillText(l, x, y + i * lh));
  return shown.length;
}
const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('image failed'))), 'image/png'));
const firstName = (n: string) => n.trim().split(/\s+/)[0] || 'I';

export interface QuizCard { name: string; title: string; correct: number; total: number; accuracy: number; marks?: number | null; maxMarks?: number | null; exam: boolean }

export async function quizCardImage(q: QuizCard) {
  const { c, g } = await canvas();
  brand(g);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = SOFT; g.font = `500 34px ${FONT}`;
  g.fillText(`${firstName(q.name)} scored`, W / 2, 236);

  // score ring
  const cx = W / 2, cy = 470, R = 170;
  const col = q.accuracy >= 75 ? MINT : q.accuracy >= 50 ? '#f2c14e' : '#ff8a7a';
  g.lineWidth = 30; g.lineCap = 'round';
  g.strokeStyle = 'rgba(207,234,224,.14)'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
  const frac = q.total ? q.correct / q.total : 0;
  if (frac > 0) { g.strokeStyle = col; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.max(frac, 0.02) * Math.PI * 2); g.stroke(); }
  g.fillStyle = INK; g.font = `800 120px ${FONT}`; g.textBaseline = 'middle';
  const big = String(q.correct), small = `/${q.total}`;
  g.font = `800 120px ${FONT}`; const bw = g.measureText(big).width;
  g.font = `700 56px ${FONT}`; const sw = g.measureText(small).width;
  const x0 = cx - (bw + sw) / 2;
  g.textAlign = 'left';
  g.font = `800 120px ${FONT}`; g.fillText(big, x0, cy - 8);
  g.fillStyle = SOFT; g.font = `700 56px ${FONT}`; g.fillText(small, x0 + bw, cy + 14);
  g.textAlign = 'center'; g.fillStyle = col; g.font = `700 34px ${FONT}`;
  g.fillText(`${q.accuracy}% correct`, cx, cy + 86);

  // what the quiz was
  g.textBaseline = 'alphabetic'; g.fillStyle = INK; g.font = `700 46px ${FONT}`;
  const n = wrap(g, q.title, W / 2, 728, W - 200, 58, 2);
  g.fillStyle = SOFT; g.font = `500 32px ${FONT}`;
  const meta = [`${q.total} previous-year questions`, q.exam ? 'timed exam' : null, q.marks != null && q.maxMarks ? `${q.marks}/${q.maxMarks} marks` : null].filter(Boolean).join(' · ');
  g.fillText(meta, W / 2, 728 + n * 58 + 14);

  footer(g, 'Can you beat it? Practise free');
  return toBlob(c);
}

export interface BadgeCard { name: string; badge: string; description: string; svg: string; kind: 'badge' | 'level' }

export async function badgeCardImage(b: BadgeCard) {
  const { c, g } = await canvas();
  brand(g);
  // the medallion, from its own SVG
  const img = new Image();
  // draw from a large copy so the medallion stays sharp
  const big = b.svg.replace(/width="[\d.]+"/, 'width="840"').replace(/height="[\d.]+"/, 'height="910"');
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(big);
  await img.decode();
  const h = 420, w = (h * 120) / 130;
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 40; g.shadowOffsetY = 16;
  g.drawImage(img, (W - w) / 2, 190, w, h);
  g.shadowColor = 'transparent';

  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = SOFT; g.font = `500 34px ${FONT}`;
  g.fillText(b.kind === 'level' ? `${firstName(b.name)} reached level` : `${firstName(b.name)} earned a badge`, W / 2, 676);
  g.fillStyle = INK; g.font = `800 68px ${FONT}`;
  g.fillText(fit(g, b.badge, W - 160), W / 2, 760);
  g.fillStyle = SOFT; g.font = `500 32px ${FONT}`;
  wrap(g, b.description, W / 2, 822, W - 240, 42, 2);

  footer(g, 'UPPCS, BPSC & State PCS PYQs');
  return toBlob(c);
}

/** the markup of the first badge SVG inside `el`, for badgeCardImage */
export const svgIn = (el: Element | null | undefined) => el?.querySelector('svg.badge-svg')?.outerHTML ?? '';
