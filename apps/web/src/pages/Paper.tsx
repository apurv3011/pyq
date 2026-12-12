import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import '../paper.css';
import { api, ApiError } from '../api';
import { useAsync } from '../lib/useAsync';
import { TopicPicker } from '../lib/TopicPicker';
import { PaperSheet } from '../lib/PaperSheet';
import type { Paper } from '../types';

const SIZES = [10, 20, 30, 50, 100];
const MIN = 5, MAX = 200;
const KINDS: [string, string][] = [['', 'All types'], ['plain', 'Direct'], ['match', 'Match the following'], ['statements', 'Statements'], ['order', 'Arrange / chronology'], ['assertion', 'Assertion–Reason']];
const PICKS: ['random' | 'unattempted' | 'mistakes', string][] = [['random', 'Random mix'], ['unattempted', 'Unattempted first'], ['mistakes', 'My mistakes only']];
const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

export default function PaperPage() {
  const subjects = useAsync(() => api.subjects(), []);
  const [picked, setPicked] = useState<string[]>([]);
  const [topicsBy, setTopicsBy] = useState<Record<string, number[]>>({});
  const [size, setSize] = useState(20);
  const [kind, setKind] = useState('');
  const [pick, setPick] = useState<'random' | 'unattempted' | 'mistakes'>('random');
  const [available, setAvailable] = useState<number | null>(null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const topics = picked.flatMap((s) => topicsBy[s] ?? []);
  const n = Math.min(MAX, Math.max(MIN, Math.round(size) || 20));

  useEffect(() => {
    const p: Record<string, string> = { pick };
    if (picked.length) p.subjects = picked.join(',');
    if (topics.length) p.topics = topics.join(',');
    if (kind) p.kind = kind;
    let live = true;
    api.paperPreview(p).then((r) => live && setAvailable(r.available)).catch(() => live && setAvailable(null));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, JSON.stringify(topicsBy), kind, pick]);

  const setTopic = (slug: string, next: number[]) => setTopicsBy((m) => ({ ...m, [slug]: next }));

  const generate = async () => {
    setBusy(true); setErr('');
    try {
      const p = await api.createPaper({
        subjects: picked, topics, kind: kind || undefined, size: n, pick,
      });
      setPaper(p);
      window.scrollTo(0, 0);
    } catch (e) { setErr(e instanceof ApiError ? e.friendly : (e as Error).message); }
    finally { setBusy(false); }
  };

  /** the browser's print dialog saves the paper as a PDF; the page title becomes the suggested file name */
  const download = () => {
    if (!paper) return;
    const prev = document.title;
    document.title = `QuestionHour - ${paper.title}`.replace(/[\\/:*?"<>|]+/g, '-');
    const restore = () => { document.title = prev; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    window.print();
  };

  if (paper) {
    return (
      <>
        <div className="paper-actions no-print">
          <button className="btn" onClick={() => setPaper(null)}>← Change options</button>
          <button className="btn" onClick={generate} disabled={busy}>{busy ? 'Making…' : 'Make a different paper'}</button>
          <button className="btn light" onClick={download}>Download PDF</button>
        </div>
        {err && <p className="err no-print">{err}</p>}
        {paper.total < paper.requested && (
          <p className="muted no-print">Only {paper.total} question{paper.total === 1 ? '' : 's'} match your choices, so this paper has {paper.total} instead of {paper.requested}.</p>
        )}
        <p className="muted no-print">In the print window, set the destination to <b>Save as PDF</b>. Switch off “Headers and footers” for a clean page.</p>
        <PaperSheet paper={paper} />
      </>
    );
  }

  return (
    <>
      <p><Link to="/" className="back">← Overview</Link></p>
      <h2 className="h2">Question Paper</h2>
      <p className="muted">Make a printable paper of questions and options, with no answers, in two columns. Nothing here counts towards your quiz history.</p>

      <h3 className="h3">Subjects <span className="muted">(none selected = all)</span></h3>
      <div className="chip-row">
        {subjects.data?.filter((s) => s.count > 0).map((s) => (
          <button key={s.slug} className={'chipbtn' + (picked.includes(s.slug) ? ' on' : '')}
            onClick={() => setPicked(toggle(picked, s.slug))}>{s.name} <small>{s.count.toLocaleString()}</small></button>
        ))}
      </div>

      {picked.length > 0 && (
        <>
          <h3 className="h3">Topics <span className="muted">(none ticked in a subject = all its topics)</span></h3>
          {picked.map((slug) => (
            <TopicPicker key={slug} slug={slug} open={picked.length === 1} selected={topicsBy[slug] ?? []}
              onToggle={(id) => setTopic(slug, toggle(topicsBy[slug] ?? [], id))} onClear={() => setTopic(slug, [])} />
          ))}
        </>
      )}

      <h3 className="h3">Number of questions</h3>
      <div className="chip-row">
        {SIZES.map((x) => <button key={x} className={'chipbtn' + (n === x ? ' on' : '')} onClick={() => setSize(x)}>{x}</button>)}
      </div>
      <div className="filters">
        <label>Or type a number ({MIN} to {MAX})
          <input type="number" min={MIN} max={MAX} value={size} onChange={(e) => setSize(Number(e.target.value))}
            onBlur={() => setSize(n)} />
        </label>
        <label>Type
          <select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label>Pick
          <select value={pick} onChange={(e) => setPick(e.target.value as typeof pick)}>{PICKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
      </div>

      <p className="muted">{available == null ? '…' : `${available.toLocaleString()} questions match`}{available != null && available < n && available > 0 ? ` · the paper will have ${available}` : ''}</p>
      {err && <p className="err">{err}</p>}
      <button className="btn light big" disabled={busy || available === 0} onClick={generate}>
        {busy ? 'Making paper…' : `Make ${Math.min(n, available ?? n)}-question paper`}
      </button>
    </>
  );
}
