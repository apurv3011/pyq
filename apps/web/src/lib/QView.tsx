import type { Question } from '../types';

type Pair = [string, string];

function ListItems({ items }: { items: Pair[] }) {
  return (
    <ol className="stmts">
      {items.map(([k, t]) => {
        const wide = k.length > 3;
        return (
          <li key={k + t.slice(0, 12)} className={wide ? 'wide' : undefined}>
            <span className="lab">{wide ? k : k + '.'}</span>
            <span>{t}</span>
          </li>
        );
      })}
    </ol>
  );
}

function splitPair(t: string): Pair | null {
  const p = t.split(/\s[-\u2013\u2014:]\s/);
  return p.length === 2 && p[0].trim() && p[1].trim() ? [p[0].trim(), p[1].trim()] : null;
}

function PairRows({ items }: { items: Pair[] }) {
  const sp = items.map(([, t]) => splitPair(t));
  if (sp.some((x) => !x)) return <ListItems items={items} />;
  return (
    <table className="mtable ptable">
      <tbody>
        {items.map(([k], i) => (
          <tr key={k}><td className="pk"><b>{k}.</b></td><td>{sp[i]![0]}</td><td>{sp[i]![1]}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

function MatchTable({ m }: { m: NonNullable<Question['payload']['m']> }) {
  const n = Math.max(m.l.length, m.r.length);
  const cap = m.hc ?? ['', ''];
  const cell = (c?: Pair) => (c ? <><b>{c[0]}.</b>{c[1]}</> : null);
  return (
    <table className="mtable">
      <thead>
        <tr>{[0, 1].map((i) => <th key={i}>{m.h[i]}{cap[i] ? <small>{cap[i]}</small> : null}</th>)}</tr>
      </thead>
      <tbody>
        {Array.from({ length: n }, (_, i) => <tr key={i}><td>{cell(m.l[i])}</td><td>{cell(m.r[i])}</td></tr>)}
      </tbody>
    </table>
  );
}

export function Stem({ q }: { q: Question }) {
  const p = q.payload;
  return (
    <div className="q-text">
      {q.quality === 'corrupt' && (
        <div className="q-bad">⚠ The source text of this question is corrupted (PDF extraction). Verify it against the original paper.</div>
      )}
      <p className="q-intro">{q.stem}</p>
      {p.ar && (
        <div className="ar-box">
          <div><span className="ar-tag">Assertion (A)</span>{p.ar.a}</div>
          <div><span className="ar-tag">Reason (R)</span>{p.ar.r}</div>
        </div>
      )}
      {p.pc && <div className="q-hd">{p.pc[0]} → {p.pc[1]}</div>}
      {p.hd && <div className="q-hd">{p.hd}</div>}
      {p.s && (q.kind === 'pairs' ? <PairRows items={p.s} /> : <ListItems items={p.s} />)}
      {p.m && <MatchTable m={p.m} />}
      {p.tl && <p className="q-tail">{p.tl}</p>}
    </div>
  );
}

/** "A-2 B-1" / "2 1 4 3" / "(ii) (iv)" / "C D A B"  ->  [[leftKey, rightKey], ...] */
export function parseCode(text: string, m: NonNullable<Question['payload']['m']>): Pair[] | null {
  const n = m.l.length;
  const out: Pair[] = [];
  for (const x of text.matchAll(/([A-E1-5])\s*[-\u2013:]\s*\(?([ivxIVX]{1,4}|\d|[A-E])\)?/g)) out.push([x[1].toUpperCase(), x[2].toUpperCase()]);
  if (out.length === n) return out;
  const toks = (text.match(/\(?(?:[ivxIVX]{1,4}|\d|[A-E])\)?(?=[\s,)]|$)/g) ?? []).map((t) => t.replace(/[()]/g, '').toUpperCase());
  return toks.length === n ? m.l.map((l, i) => [l[0].toUpperCase(), toks[i]] as Pair) : null;
}

export function OptionBody({ q, i }: { q: Question; i: number }) {
  const text = q.options[i];
  if (q.payload.m) {
    const c = parseCode(text, q.payload.m);
    if (c) return <span className="chips">{c.map(([a, b]) => <span className="chip" key={a}>{a}–{b}</span>)}</span>;
  }
  const op = q.payload.op?.[i];
  if (op) return <><span className="pl">{op[0]}</span><span className="pa">→</span><span className="pr">{op[1]}</span></>;
  return <>{text}</>;
}

export function Resolved({ q }: { q: Question }) {
  const m = q.payload.m;
  if (!m || q.answer == null) return null;
  const c = parseCode(q.options[q.answer], m);
  if (!c) return null;
  const rows = c.map(([a, b]) => {
    const L = m.l.find((x) => x[0].toUpperCase() === a);
    const R = m.r.find((x) => x[0].toUpperCase() === b);
    return L && R ? (
      <li key={a}><b>{L[0]}</b> {L[1]} <span className="pa">→</span> <b>{R[0]}</b> {R[1]}</li>
    ) : null;
  });
  return <div className="resolved"><h4>Correct matching (revise)</h4><ul>{rows}</ul></div>;
}
