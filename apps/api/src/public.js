/**
 * Public, logged-out pages for search engines and shared links:
 *   /q/:id-slug                     one question, with its answer and explanation
 *   /pyq, /pyq/:subject, /pyq/:subject/:topicId-slug   browse subjects, topics and their questions
 * JSON for the web app under /api/public/..., the same pages pre-filled as HTML for crawlers (seoPage),
 * and sitemaps listing every question and topic.
 */

const j = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const PAGE = 50;            // questions per topic page
const SITEMAP_TTL = 60 * 60 * 1000;

/** "Which Article of the Constitution..." -> "which-article-of-the-constitution" */
export function slugify(text, words = 9) {
  return String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ').trim().split(/[\s-]+/).filter(Boolean).slice(0, words).join('-').slice(0, 80) || 'question';
}
export const questionPath = (id, stem) => `/q/${id}-${slugify(stem)}`;
export const topicPath = (subject, id, name) => `/pyq/${subject}/${id}-${slugify(name, 8)}`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const LETTER = 'ABCDE';
const srcLabel = (s) => [s.board, s.year, s.stage].filter(Boolean).join(' ');

export function mountPublic(app, db) {
  const q = (sql) => db.prepare(sql);

  async function question(id) {
    const r = await q(`SELECT q.*, s.slug AS subject_slug, s.name AS subject_name, t.name AS topic_name
                       FROM questions q JOIN subjects s ON s.id = q.subject_id LEFT JOIN topics t ON t.id = q.topic_id
                       WHERE q.id = ?`).get(id);
    if (!r) return null;
    const sources = await q('SELECT board, stage, year, label FROM question_sources WHERE question_id = ? ORDER BY year DESC').all(id);
    // neighbours in the same topic (or subject, when the question has no topic), for "related" links and prev / next
    const scope = r.topic_id ? 'topic_id = ?' : 'subject_id = ?';
    const sv = r.topic_id ?? r.subject_id;
    const [prev, next, related, count] = await Promise.all([
      q(`SELECT id, stem FROM questions WHERE ${scope} AND id < ? ORDER BY id DESC LIMIT 1`).get(sv, id),
      q(`SELECT id, stem FROM questions WHERE ${scope} AND id > ? ORDER BY id LIMIT 1`).get(sv, id),
      q(`SELECT id, stem FROM questions WHERE ${scope} AND id <> ? ORDER BY ABS(id - ?) LIMIT 8`).all(sv, id, id),
      q(`SELECT COUNT(*) AS n FROM questions WHERE subject_id = ?`).get(r.subject_id),
    ]);
    const link = (x) => (x ? { id: x.id, stem: clip(x.stem, 140), path: questionPath(x.id, x.stem) } : null);
    return {
      question: {
        id: r.id, subject: r.subject_slug, subjectName: r.subject_name, topicId: r.topic_id, topic: r.topic_name,
        stem: r.stem, kind: r.kind, payload: j(r.payload, {}), options: j(r.options, []),
        answer: r.answer, accepted: j(r.accepted, []), explanation: r.explanation, notes: j(r.notes, []),
        quality: r.quality, bookmarked: false, sources,
      },
      path: questionPath(r.id, r.stem),
      subjectCount: Number(count.n),
      topicPath: r.topic_id ? topicPath(r.subject_slug, r.topic_id, r.topic_name) : null,
      prev: link(prev), next: link(next), related: related.map(link),
    };
  }

  async function subjects() {
    return q(`SELECT s.slug, s.name, COUNT(q.id) AS count FROM subjects s JOIN questions q ON q.subject_id = s.id
              GROUP BY s.id, s.slug, s.name, s.position ORDER BY s.position`).all();
  }
  async function subject(slug) {
    const s = await q('SELECT id, slug, name FROM subjects WHERE slug = ?').get(slug);
    if (!s) return null;
    const topics = await q(`SELECT t.id, t.group_name AS "group", t.name, COUNT(q.id) AS count FROM topics t
                            JOIN questions q ON q.topic_id = t.id WHERE t.subject_id = ?
                            GROUP BY t.id, t.group_name, t.name ORDER BY t.group_name, t.id`).all(s.id);
    return {
      subject: { slug: s.slug, name: s.name, count: topics.reduce((a, t) => a + Number(t.count), 0) },
      topics: topics.map((t) => ({ ...t, count: Number(t.count), path: topicPath(s.slug, t.id, t.name) })),
    };
  }
  async function topic(slug, topicId, page) {
    const t = await q(`SELECT t.id, t.name, s.slug, s.name AS subject_name FROM topics t JOIN subjects s ON s.id = t.subject_id
                       WHERE t.id = ? AND s.slug = ?`).get(topicId, slug);
    if (!t) return null;
    const total = Number((await q('SELECT COUNT(*) AS n FROM questions WHERE topic_id = ?').get(t.id)).n);
    const rows = await q(`SELECT id, stem FROM questions WHERE topic_id = ? ORDER BY id LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`).all(t.id);
    const yrs = rows.length ? await q(`SELECT question_id, board, year FROM question_sources
                                       WHERE question_id IN (${rows.map(() => '?').join(',')}) ORDER BY year DESC`).all(...rows.map((r) => r.id)) : [];
    const src = new Map();
    for (const y of yrs) if (!src.has(y.question_id)) src.set(y.question_id, [y.board, y.year].filter(Boolean).join(' '));
    return {
      subject: { slug: t.slug, name: t.subject_name }, topic: { id: t.id, name: t.name },
      path: topicPath(t.slug, t.id, t.name), page, pages: Math.max(1, Math.ceil(total / PAGE)), total,
      questions: rows.map((r) => ({ id: r.id, stem: clip(r.stem, 220), source: src.get(r.id) ?? '', path: questionPath(r.id, r.stem) })),
    };
  }

  // ---- JSON for the web app (open to everyone; see the auth middleware). Cached briefly by browsers and the CDN.
  const cache = (res) => res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  app.get('/api/public/q/:id', async (req, res) => {
    const id = parseInt(req.params.id);
    const d = Number.isInteger(id) && id > 0 ? await question(id) : null;
    if (!d) return res.status(404).json({ error: 'not found' });
    cache(res); res.json(d);
  });
  app.get('/api/public/subjects', async (_req, res) => { cache(res); res.json(await subjects()); });
  app.get('/api/public/subjects/:slug', async (req, res) => {
    const d = await subject(req.params.slug);
    if (!d) return res.status(404).json({ error: 'not found' });
    cache(res); res.json(d);
  });
  app.get('/api/public/subjects/:slug/topics/:id', async (req, res) => {
    const id = parseInt(req.params.id);
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const d = Number.isInteger(id) ? await topic(req.params.slug, id, page) : null;
    if (!d) return res.status(404).json({ error: 'not found' });
    cache(res); res.json(d);
  });

  // ---- sitemaps (robots.txt points here). Corrupt questions are left out.
  const maps = new Map();
  async function sitemap(kind, siteUrl) {
    const hit = maps.get(kind + siteUrl);
    if (hit && Date.now() - hit.at < SITEMAP_TTL) return hit.xml;
    let paths;
    if (kind === 'questions') {
      paths = (await q(`SELECT id, stem FROM questions WHERE quality <> 'corrupt' ORDER BY id`).all()).map((r) => questionPath(r.id, r.stem));
    } else {
      const topics = await q(`SELECT t.id, t.name, s.slug FROM topics t JOIN subjects s ON s.id = t.subject_id
                              WHERE EXISTS (SELECT 1 FROM questions q WHERE q.topic_id = t.id) ORDER BY s.position, t.id`).all();
      paths = ['/pyq', ...(await subjects()).map((s) => `/pyq/${s.slug}`), ...topics.map((t) => topicPath(t.slug, t.id, t.name))];
    }
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + paths.map((p) => `<url><loc>${esc(siteUrl + p)}</loc></url>`).join('\n') + '\n</urlset>\n';
    maps.set(kind + siteUrl, { at: Date.now(), xml });
    return xml;
  }
  for (const kind of ['questions', 'topics']) {
    app.get(`/sitemap-${kind}.xml`, async (req, res, next) => {
      try {
        res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
        res.send(await sitemap(kind, siteOf(req)));
      } catch (e) { next(e); }
    });
  }

  return { question, subjects, subject, topic };
}

/** the site's public address: SITE_URL, or else the address this request came to */
let SITE = (process.env.SITE_URL || '').replace(/\/+$/, '');
export function siteOf(req) {
  if (SITE) return SITE;
  const proto = String(req.headers['x-forwarded-proto'] ?? req.protocol ?? 'https').split(',')[0];
  return `${proto}://${req.headers['x-forwarded-host'] ?? req.headers.host}`;
}
export const setSiteUrl = (u) => { SITE = String(u ?? '').replace(/\/+$/, ''); };

/* ---------- pre-filled HTML for crawlers ---------- */

function questionHtml(d) {
  const x = d.question;
  const p = x.payload ?? {};
  const parts = [`<p>${esc(x.stem)}</p>`];
  if (p.ar) parts.push(`<p><b>Assertion (A):</b> ${esc(p.ar.a)}</p><p><b>Reason (R):</b> ${esc(p.ar.r)}</p>`);
  if (p.hd) parts.push(`<p>${esc(p.hd)}</p>`);
  if (p.s) parts.push(`<ol>${p.s.map(([k, t]) => `<li>${esc(k)}. ${esc(t)}</li>`).join('')}</ol>`);
  if (p.m) {
    const n = Math.max(p.m.l.length, p.m.r.length);
    const cell = (c) => (c ? `${esc(c[0])}. ${esc(c[1])}` : '');
    parts.push(`<table><thead><tr><th>${esc(p.m.h?.[0])}</th><th>${esc(p.m.h?.[1])}</th></tr></thead><tbody>`
      + Array.from({ length: n }, (_, i) => `<tr><td>${cell(p.m.l[i])}</td><td>${cell(p.m.r[i])}</td></tr>`).join('') + '</tbody></table>');
  }
  if (p.tl) parts.push(`<p>${esc(p.tl)}</p>`);
  parts.push(`<ol type="A">${x.options.map((o) => `<li>${esc(o)}</li>`).join('')}</ol>`);
  const ans = x.answer != null && x.options[x.answer] != null ? `${LETTER[x.answer]}. ${esc(x.options[x.answer])}` : 'Not available';
  parts.push(`<details><summary>Show answer</summary><p><b>Answer:</b> ${ans}</p>${x.explanation ? `<p>${esc(x.explanation)}</p>` : ''}</details>`);
  return parts.join('\n');
}

const shell = (crumbs, h1, body, cta) => `<main style="max-width:760px;margin:40px auto;padding:0 20px;font-family:system-ui,sans-serif;color:#131b2b;line-height:1.55">
<nav><a href="/">QuestionHour</a> › ${crumbs.map(([href, t]) => (href ? `<a href="${esc(href)}">${esc(t)}</a>` : esc(t))).join(' › ')}</nav>
<h1>${esc(h1)}</h1>
${body}
<p><a href="/signup">${esc(cta)}</a></p>
</main>`;

/**
 * For a public page: { title, description, canonical, html, jsonLd, noindex } to put into index.html,
 * { notFound: true } for a public address that does not exist, or null for any other page.
 */
export async function seoPage(api, pathname, query, siteUrl) {
  let m = pathname.match(/^\/q\/(\d+)(?:-[a-z0-9-]*)?\/?$/);
  if (m) {
    const d = await api.question(Number(m[1]));
    if (!d) return { notFound: true };
    const x = d.question;
    const src = x.sources.map(srcLabel).filter(Boolean);
    // many stems start the same way ("Match List-I and List-II…"), so the topic keeps titles apart
    const title = `${clip(x.stem, 60)} – ${x.topic || x.subjectName} PYQ${src[0] ? ` (${src[0]})` : ''}`;
    const ans = x.answer != null && x.options[x.answer] != null ? x.options[x.answer] : null;
    const p = x.payload ?? {};
    const detail = [p.ar?.a, ...(p.s ?? []).map((s) => s[1]), ...(p.m?.l ?? []).map((l) => l[1])].filter(Boolean).join('; ');
    // a bare option ("A-2 B-1…", "1 and 3 only") means nothing on its own, so only plain questions show it
    const description = clip(`${x.stem} ${detail} ${ans && x.kind === 'plain' ? `Answer: ${ans}.` : ''} ${x.explanation ?? ''}`, 155);
    const related = d.related.length ? `<h2>Related questions</h2><ul>${d.related.map((r) => `<li><a href="${esc(r.path)}">${esc(r.stem)}</a></li>`).join('')}</ul>` : '';
    const crumbs = [['/pyq', 'PYQs'], [`/pyq/${x.subject}`, x.subjectName], ...(d.topicPath ? [[d.topicPath, x.topic]] : [])];
    const body = (src.length ? `<p>Asked in: ${esc(src.join(', '))}</p>` : '') + questionHtml(d) + related;
    return {
      title, description, canonical: siteUrl + d.path, noindex: x.quality === 'corrupt',
      html: shell(crumbs, `${x.subjectName} previous-year question`, body, `Practise ${d.subjectCount.toLocaleString('en-IN')} more ${x.subjectName} questions free`),
      jsonLd: {
        '@context': 'https://schema.org', '@type': 'Quiz', name: clip(x.stem, 110), about: { '@type': 'Thing', name: x.topic || x.subjectName },
        educationalLevel: 'State PCS', hasPart: [{
          '@type': 'Question', eduQuestionType: 'Multiple choice', text: x.stem,
          ...(ans ? { acceptedAnswer: { '@type': 'Answer', text: ans + (x.explanation ? ` — ${x.explanation}` : '') } } : {}),
        }],
      },
    };
  }
  if (/^\/pyq\/?$/.test(pathname)) {
    const list = await api.subjects();
    const n = list.reduce((a, s) => a + Number(s.count), 0);
    return {
      title: 'Previous-year questions by subject | UPPCS, BPSC & State PCS PYQs',
      description: clip(`Browse ${n.toLocaleString('en-IN')} previous-year questions from UPPCS, BPSC and other State PCS exams by subject and topic, with answers and explanations.`, 155),
      canonical: siteUrl + '/pyq',
      html: shell([[null, 'PYQs']], 'Previous-year questions by subject',
        `<ul>${list.map((s) => `<li><a href="/pyq/${esc(s.slug)}">${esc(s.name)}</a> — ${Number(s.count).toLocaleString('en-IN')} questions</li>`).join('')}</ul>`,
        'Practise them all free'),
    };
  }
  m = pathname.match(/^\/pyq\/([a-z0-9-]+)\/?$/);
  if (m) {
    const d = await api.subject(m[1]);
    if (!d) return { notFound: true };
    const { subject: s, topics } = d;
    return {
      title: `${s.name} previous-year questions (PYQs) by topic | UPPCS, BPSC`,
      description: clip(`${s.count.toLocaleString('en-IN')} ${s.name} previous-year questions from UPPCS, BPSC and other State PCS exams, sorted into ${topics.length} topics, with answers.`, 155),
      canonical: `${siteUrl}/pyq/${s.slug}`,
      html: shell([['/pyq', 'PYQs'], [null, s.name]], `${s.name} previous-year questions`,
        `<ul>${topics.map((t) => `<li><a href="${esc(t.path)}">${esc(t.name)}</a> — ${t.count} questions</li>`).join('')}</ul>`,
        `Practise ${s.name} questions free`),
    };
  }
  m = pathname.match(/^\/pyq\/([a-z0-9-]+)\/(\d+)(?:-[a-z0-9-]*)?\/?$/);
  if (m) {
    const page = Math.max(1, parseInt(query.page) || 1);
    const d = await api.topic(m[1], Number(m[2]), page);
    if (!d || (page > d.pages)) return { notFound: true };
    const pg = page > 1 ? ` – page ${page}` : '';
    const link = (p) => `${d.path}${p > 1 ? `?page=${p}` : ''}`;
    const pager = d.pages > 1 ? `<p>${page > 1 ? `<a href="${link(page - 1)}">← Previous</a> ` : ''}Page ${page} of ${d.pages}${page < d.pages ? ` <a href="${link(page + 1)}">Next →</a>` : ''}</p>` : '';
    return {
      title: `${d.topic.name} – ${d.subject.name} PYQs${pg} | UPPCS, BPSC`,
      description: clip(`${d.total} previous-year questions on ${d.topic.name} (${d.subject.name}) from UPPCS, BPSC and other State PCS exams, with answers and explanations.`, 155),
      canonical: siteUrl + link(page),
      html: shell([['/pyq', 'PYQs'], [`/pyq/${d.subject.slug}`, d.subject.name], [null, d.topic.name]], `${d.topic.name} – ${d.subject.name} previous-year questions${pg}`,
        `<ol start="${(page - 1) * PAGE + 1}">${d.questions.map((x) => `<li><a href="${esc(x.path)}">${esc(x.stem)}</a>${x.source ? ` (${esc(x.source)})` : ''}</li>`).join('')}</ol>${pager}`,
        `Practise ${d.topic.name} questions free`),
    };
  }
  return null;
}

/** puts a page's title, description, canonical, previews and content into the built index.html */
export function fillIndex(index, p) {
  const attr = (s) => esc(s);
  let h = index
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(p.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${attr(p.description)}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${attr(p.canonical)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${attr(p.title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${attr(p.description)}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${attr(p.canonical)}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${attr(p.title)}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${attr(p.description)}$2`)
    .replace(/<div id="root">[\s\S]*?<\/main>\s*<\/div>/, `<div id="root">\n${p.html}\n</div>`);
  const extra = (p.noindex ? '<meta name="robots" content="noindex" />\n' : '')
    + (p.jsonLd ? `<script type="application/ld+json">${JSON.stringify(p.jsonLd).replace(/</g, '\\u003c')}</script>\n` : '');
  if (extra) h = h.replace('</head>', `${extra}</head>`);
  return h;
}
