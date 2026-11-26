/* qview.js - one renderer for every subject page.
   Needs structured fields produced by the data pipeline (m, s, ar, hd, tl, pc, op, kind, bad). */
(function(root){
  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  var ROM = {i:1,ii:2,iii:3,iv:4,v:5,vi:6};

  function listHTML(items){
    return '<ol class="stmts">' + items.map(function(it){
      var wide = it[0].length > 3, lab = wide ? it[0] : it[0] + '.';
      return '<li' + (wide ? ' class="wide"' : '') + '><span class="lab">' + esc(lab) + '</span><span>' + esc(it[1]) + '</span></li>';
    }).join('') + '</ol>';
  }

  function splitPair(t){
    var m = t.split(/\s[-\u2013\u2014:]\s/);
    return m.length === 2 && m[0].trim() && m[1].trim() ? [m[0].trim(), m[1].trim()] : null;
  }

  function pairsHTML(items){
    var sp = items.map(function(it){ return splitPair(it[1]); });
    if (sp.some(function(p){ return !p; })) return listHTML(items);
    return '<table class="mtable ptable"><tbody>' + items.map(function(it, i){
      return '<tr><td class="pk"><b>' + esc(it[0]) + '.</b></td><td>' + esc(sp[i][0]) + '</td><td>' + esc(sp[i][1]) + '</td></tr>';
    }).join('') + '</tbody></table>';
  }

  function matchHTML(m){
    var n = Math.max(m.l.length, m.r.length), rows = '';
    for (var i = 0; i < n; i++){
      var L = m.l[i], R = m.r[i];
      rows += '<tr><td>' + (L ? '<b>' + esc(L[0]) + '.</b>' + esc(L[1]) : '') + '</td><td>' + (R ? '<b>' + esc(R[0]) + '.</b>' + esc(R[1]) : '') + '</td></tr>';
    }
    var cap = m.hc || ['', ''];
    function th(i){ return esc(m.h[i]) + (cap[i] ? '<small>' + esc(cap[i]) + '</small>' : ''); }
    return '<table class="mtable"><thead><tr><th>' + th(0) + '</th><th>' + th(1) + '</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function stem(q){
    var h = '';
    if (q.bad) h += '<div class="q-bad">\u26a0 The source text of this question is corrupted (PDF extraction). Verify it against the original paper.</div>';
    h += '<p class="q-intro">' + esc(q.q) + '</p>';
    if (q.ar){
      h += '<div class="ar-box"><div><span class="ar-tag">Assertion (A)</span>' + esc(q.ar.a) + '</div>' +
           '<div><span class="ar-tag">Reason (R)</span>' + esc(q.ar.r) + '</div></div>';
    }
    if (q.pc) h += '<div class="q-hd">' + esc(q.pc[0]) + ' \u2192 ' + esc(q.pc[1]) + '</div>';
    if (q.hd) h += '<div class="q-hd">' + esc(q.hd) + '</div>';
    if (q.s) h += q.kind === 'pairs' ? pairsHTML(q.s) : listHTML(q.s);
    if (q.m) h += matchHTML(q.m);
    if (q.tl) h += '<p class="q-tail">' + esc(q.tl) + '</p>';
    return h;
  }

  /* "A-2 B-1 ..." / "2 1 4 3" / "(ii) (iv) ..." / "C D A B"  ->  [[leftKey, rightKey], ...] */
  function parseCode(text, m){
    var n = m.l.length, out = [], re = /([A-E1-5])\s*[-\u2013:]\s*\(?([ivxIVX]{1,4}|\d|[A-E])\)?/g, x;
    while ((x = re.exec(text))) out.push([x[1].toUpperCase(), x[2].toUpperCase()]);
    if (out.length === n) return out;
    var toks = text.match(/\(?(?:[ivxIVX]{1,4}|\d|[A-E])\)?(?=[\s,)]|$)/g) || [];
    toks = toks.map(function(t){ return t.replace(/[()]/g, '').toUpperCase(); });
    if (toks.length !== n) return null;
    return m.l.map(function(l, i){ return [l[0].toUpperCase(), toks[i]]; });
  }

  function opt(q, i, text){
    if (q.m){
      var c = parseCode(text, q.m);
      if (c) return '<span class="chips">' + c.map(function(p){ return '<span class="chip">' + esc(p[0]) + '\u2013' + esc(p[1]) + '</span>'; }).join('') + '</span>';
    }
    if (q.op && q.op[i]) return '<span class="pl">' + esc(q.op[i][0]) + '</span><span class="pa">\u2192</span><span class="pr">' + esc(q.op[i][1]) + '</span>';
    return esc(text);
  }

  /* correct matching spelled out, shown after "Show answer" */
  function resolved(q){
    if (!q.m || q.a == null || q.a < 0) return '';
    var c = parseCode(q.o[q.a], q.m); if (!c) return '';
    var rows = c.map(function(p){
      var L = q.m.l.filter(function(x){ return x[0].toUpperCase() === p[0]; })[0];
      var R = q.m.r.filter(function(x){ return x[0].toUpperCase() === p[1]; })[0];
      return L && R ? '<li><b>' + esc(L[0]) + '</b> ' + esc(L[1]) + ' <span class="pa">\u2192</span> <b>' + esc(R[0]) + '</b> ' + esc(R[1]) + '</li>' : '';
    }).join('');
    return rows ? '<div class="resolved"><h4>Correct matching (revise)</h4><ul>' + rows + '</ul></div>' : '';
  }

  /* for pages that keep their own reveal code */
  function reveal(q, host){
    var old = host.querySelector('.resolved'); if (old) old.remove();
    var h = resolved(q); if (h) host.insertAdjacentHTML('beforeend', h);
  }

  root.QView = { stem: stem, opt: opt, resolved: resolved, reveal: reveal, parseCode: parseCode, _esc: esc };
  if (typeof module !== 'undefined') module.exports = root.QView;
})(typeof window !== 'undefined' ? window : globalThis);
