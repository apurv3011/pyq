"""
qstruct.py - turn flat PDF-extracted question text into structured fields.

Output fields added to a question dict (all optional, same names the UPPCS
page already uses so one renderer can serve every subject page):

  q    cleaned intro sentence(s)
  m    {"h":[h1,h2], "hc":[cap1,cap2], "l":[[key,text],..], "r":[[key,text],..]}
  s    [[label,text],..]            numbered / roman / "Statement I" items
  hd   caption line (table header words that could not be split further)
  tl   trailing instruction ("Which of the above is/are correct?")
  ar   {"a": assertion, "r": reason}
  op   [[left,right],..]            option text split into two columns (pair questions)
  kind one of: match | statements | pairs | order | assertion | pairopts
"""
import re

# ---------------------------------------------------------------- cleaning
FOOTER = re.compile(
    r'\s*[A-Z]{1,2}\s?[\u2013\u2014-]\s?\d{1,4}\s+General Studies\s+'
    r'(?:Indian History|General Science|Indian Polity(?: (?:and|&) Governance)?|'
    r'General Geography|Geography|Indian Economy|Economy|Environment(?: (?:and|&) Ecology)?|'
    r'Art (?:and|&) Culture|Current Affairs|Indian National Movement|Uttar Pradesh)?',
    re.I)

EXAM_TAG = re.compile(
    r'(?:\s+(?:\[)?(?:\d+(?:st|nd|rd|th)(?:\s+to\s+\d+(?:st|nd|rd|th))?\s+)?'
    r'(?:U\.\s?P\.\s?[A-Z.\s/]*|M\.\s?P\.\s?[A-Z.\s/]*|B\.\s?P\.\s?S\.\s?C\.|R\.\s?A\.\s?S\.[A-Z./\s]*|'
    r'I\.\s?A\.\s?S\.|Uttarakhand\s+[A-Za-z.\s/()]*?|Jharkhand\s+[A-Za-z.\s/()]*?|'
    r'Chhattisgarh\s+[A-Za-z.\s/()]*?|Chattisgarh\s+[A-Za-z.\s/()]*?|Rajasthan\s+[A-Za-z.\s/()]*?|'
    r'Raj\.\s+[A-Za-z.\s/()]*?|[A-Z][A-Za-z.]*\s+P\.C\.S\.?)'
    r'\s*\((?:Pre|Mains|Spl|Re\.?\s?Exam|J|Main)[^)]*\)'
    r'(?:\s*\((?:Pre|Mains|Spl|Re\.?\s?Exam)[^)]*\))*'
    r'[\s\-\u2013]*\d{4}\]?)+\s*$')

# runs of single characters separated by single spaces ("S e l e c t  t h e ...")
_TOK = r'(?:fi|fl|ff|ffi|ffl|[\ufb00-\ufb06]|[A-Za-z0-9.:()\-\u2013,\'\u2018\u2019"])'
SPACED = re.compile(r'(?<![\w])((?:' + _TOK + r' ){7,}' + _TOK + r')(?![\w])')
# boilerplate sentences that PDF extraction spaced out letter-by-letter
BOILER = [
    'Select the correct answer using the codes given below',
    'Select the correct answer from the codes given below',
    'Select the correct answer from the code given below',
    'Select the correct answer using the code given below',
    'Select the correct answer from the options given below',
    'Choose the correct answer from the codes given below',
    'Choose the correct answer from the options given below',
    'Choose the correct answer from the code given below',
    'Select the correct answer by using the codes given below',
    'Select the correct answer by using codes given below',
    'Select the correct answer using the codes given below the lists',
    'Select the correct answer from the codes given below the lists',
    'Which of the above pairs are correctly matched',
    'Which of the above statements are correct',
    'Which of the statements given above is are correct',
    'Which of the statements given above are correct',
    'Which of the above statements is are correct',
    'Select the correct chronological order',
    'Select the correct answer',
    'Choose the correct answer',
]
BOILER_KEYS = {re.sub(r'[^a-z]', '', b.lower()): b for b in BOILER}


try:
    import wordninja as _wn
except Exception:                      # optional dependency
    _wn = None


def _respace(glued):
    """re-insert spaces into a glued run: keys, camelCase joins, lowercase words."""
    s = glued
    s = re.sub(r'(?<=[a-z])(?=[A-E]\.)', ' ', s)            # ...GandakB.  -> Gandak B.
    s = re.sub(r'(?<=[A-Za-z)])(?=\d\.)', ' ', s)           # ...Kubha1.   -> Kubha 1.
    s = re.sub(r'(?<=\b[A-E]\.)(?=[A-Za-z(])', ' ', s)      # A.Kubha      -> A. Kubha
    s = re.sub(r'(?<=\d\.)(?=[A-Za-z(])', ' ', s)           # 1.Gandak     -> 1. Gandak
    s = re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', s)               # HariPrasad   -> Hari Prasad
    s = re.sub(r'(?<=[.:)])(?=[A-Z][a-z])', ' ', s)
    s = re.sub(r'(?<=[a-z])(?=\()', ' ', s)
    s = re.sub(r'(?<=\))(?=[A-Za-z(])', ' ', s)
    if _wn:
        parts = []
        for tok in s.split(' '):
            if tok.islower() and tok.isalpha() and len(tok) >= 7:
                tok = ' '.join(_wn.split(tok))
            elif tok.isalpha() and tok[0].isupper() and len(tok) > 14 and tok[1:].islower():
                frag = _wn.split(tok)
                cost = _wn.DEFAULT_LANGUAGE_MODEL._wordcost
                j = next((i for i, f in enumerate(frag) if i > 0 and cost.get(f.lower(), 99) < 8.3), None)
                if j:                       # glue leading unknown fragments back into one proper noun
                    tok = ''.join(frag[:j]) + ' ' + ' '.join(frag[j:])
            parts.append(tok)
        s = ' '.join(parts)
    return s


def _unspace(m):
    run = m.group(1)
    toks = run.split(' ')
    letters = sum(c.isalpha() for c in toks)
    if letters < 5:
        return run                      # digits / math / code rows: leave alone
    glued = ''.join(toks)
    key = re.sub(r'[^a-z]', '', glued.lower())
    for bk, text in BOILER_KEYS.items():
        if key.startswith(bk):
            return text + ' ' + _respace(glued[len(bk):]) if len(key) > len(bk) else text
    return _respace(glued)


def clean(text):
    t = text.replace('\u00a0', ' ')
    t = FOOTER.sub(' ', t)
    t = SPACED.sub(lambda m: ' ' + _unspace(m) + ' ', t)
    t = re.sub(r'\s+', ' ', t).strip()
    return t


def clean_option(o):
    o = FOOTER.sub(' ', o)
    o = EXAM_TAG.sub('', o)
    return re.sub(r'\s+', ' ', o).strip()


# ---------------------------------------------------------------- keys
ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii']
TAIL_MARK = re.compile(
    r'(?:(?<=[.?!:;)])\s+|\s+)'
    r'(?:(?:Select|Choose|Mark|Tick|Pick|Give|Using|Use)\s+(?:the\s+)?(?:correct|right|your|answer|codes?|code|option)\b'
    r'|Codes?\s*[:\-\u2013\u2014]'
    r'|Codes?\s*$'
    r'|Which\s+(?:one\s+)?of\s+the\s+(?:above|following|statements?|given)\b'
    r'|Which\s+of\s+these\b'
    r'|Of\s+(?:the\s+)?(?:above|these|the\s+above)\b'
    r'|How\s+many\s+of\s+the\b'
    r'|In\s+the\s+(?:above|context\s+of\s+the\s+above)\b'
    r'|What\s+is\s+the\s+correct\b'
    r'|The\s+correct\s+(?:answer|combination|order|sequence|chronolog)\b'
    r'|Answer\s*[:\-]'
    r'|Identify\s+the\b)',
    re.I)
CODE_HEAD_TAIL = re.compile(r'\s*(?:Codes?\s*[:\-\u2013\u2014]?\s*)?(?:\(?[A-Ea-e]\)?(?:[\s,]+|$)){2,5}\s*$')


def split_tail(text, min_pos=12):
    """split `text` into (body, tail) at the first instruction clause."""
    for m in TAIL_MARK.finditer(text):
        if m.start() >= min_pos:
            return text[:m.start()].strip(' ;,'), text[m.start():].strip()
    return text.strip(' ;,'), ''


def strip_code_row(tail):
    t = CODE_HEAD_TAIL.sub('', tail).strip()
    t = re.sub(r'\s*Codes?\s*[:\-\u2013\u2014]?\s*$', '', t, flags=re.I).strip()
    return t


RELAX = {'on': False}


def _pre(extra=''):
    # lookbehind in front of a key; relaxed mode also accepts a key glued to the previous word ("Darshan2.")
    return r'(?<![\w(.' + extra + r'])' if not RELAX['on'] else r'(?<![(.\d' + extra + r'])'


def lkey(i, fam):
    """regex for the i-th LEFT key (0-based)."""
    if fam == 'letter':
        c = chr(65 + i)
        return (r'(?<![\w(])(?:\(' + c + r'\)|' + c + r'\s?[.)]|' + c.lower() + r'\s?[.)]|\(' + c.lower() + r'\))(?=\s|$)')
    if fam == 'digit':
        d = str(i + 1)
        return _pre() + r'(?:\(' + d + r'\)|' + d + r'\s?[.)])(?![\d])(?=\s|[A-Za-z(\u0900-\u097f])'
    raise ValueError(fam)


def rkey(i, fam):
    if fam == 'digit':
        d = str(i + 1)
        return (_pre() + r'(?:\(' + d + r'\)|' + d + r'\s?[.)])(?![\d])'
                r'(?=\s|[A-Za-z(\u0900-\u097f"\'\u2018\u2019\u201c])')
    if fam == 'roman':
        r_ = ROMAN[i]
        return (r'(?<![\w(])(?:\(' + r_ + r'\)|' + r_ + r'\s?[.)]|\(' + r_.upper() + r'\)|' + r_.upper() + r'\s?[.)])(?=\s|[A-Za-z(])')
    if fam == 'letter':
        return lkey(i, 'letter')
    raise ValueError(fam)


def _scan(text, specs, start=0):
    pos, hits = start, []
    for rx in specs:
        m = re.compile(rx).search(text, pos)
        if not m:
            return None
        hits.append(m)
        pos = m.end()
    return hits


HDR = re.compile(r'(?:List|Column|Group)\s*[-\u2013\u2014]?\s*(?:\(?\s*)(I{1,3}|1|2|II)\b\s*\)?', re.I)


def _norm_head(tok):
    t = tok.strip().upper()
    return 'List-' + ('I' if t in ('I', '1') else 'II')


def _parse_match(text, n_hint):
    """-> (intro, m, tail) or None"""
    families = [('letter', 'digit'), ('letter', 'roman'), ('digit', 'digit'), ('digit', 'letter')]
    best = None
    hdrs = list(HDR.finditer(text))
    if n_hint and 3 <= n_hint <= 6:
        n_list = [n_hint]                      # options say exactly how many items there are
    else:
        n_list = [4, 5, 3, 6]
    for n in n_list:
        for lf, rf in families:
            for layout in ('inter', 'seq'):
                if layout == 'inter':
                    specs = []
                    for i in range(n):
                        specs += [lkey(i, lf), rkey(i, rf)]
                else:
                    specs = [lkey(i, lf) for i in range(n)] + [rkey(i, rf) for i in range(n)]
                if layout == 'inter':
                    start = hdrs[-1].end() if hdrs and hdrs[-1].end() < len(text) - 12 else 0
                else:
                    start = hdrs[-2].end() if len(hdrs) >= 2 else 0
                hits = _scan(text, specs, start)
                if not hits:
                    continue
                best = (n, lf, rf, layout, hits)
                break
            if best:
                break
        if best:
            break
    if not best:
        return None
    n, lf, rf, layout, hits = best
    first = hits[0].start()
    # ---- tail + last item end
    last_end_search = hits[-1].end()
    body_tail = text[last_end_search:]
    tm = None
    for m in TAIL_MARK.finditer(body_tail):
        tm = m
        break
    if tm:
        last_text = body_tail[:tm.start()]
        tail = body_tail[tm.start():].strip()
    else:
        last_text, tail = body_tail, ''
    tail = strip_code_row(tail)
    # ---- header + captions + intro
    pre = text[:first]
    hmatches = list(HDR.finditer(pre))
    h = ['List-I', 'List-II']
    cap = ['', '']
    hd = ''
    intro = pre.strip()
    if len(hmatches) >= 2:
        # last I / II pair = the table header
        i2 = len(hmatches) - 1
        i1 = i2 - 1
        h1, h2 = hmatches[i1], hmatches[i2]
        intro = pre[:h1.start()].strip()
        c1 = pre[h1.end():h2.start()].strip()
        c2 = pre[h2.end():].strip()
        h = [_norm_head(h1.group(1)), _norm_head(h2.group(1))]
        pm = re.match(r'^\(([^)]*)\)\s*\(([^)]*)\)$', c2)
        if pm and not c1:
            cap = [pm.group(1).strip(), pm.group(2).strip()]
        else:
            pa = re.match(r'^\(([^)]*)\)$', c1) if c1 else None
            pb = re.match(r'^\(([^)]*)\)$', c2) if c2 else None
            if (pa or not c1) and (pb or not c2):
                cap = [pa.group(1).strip() if pa else '', pb.group(1).strip() if pb else '']
            else:
                hd = (c1 + ' ' + c2).strip()
        intro = re.sub(r'[\s:\-\u2013]+$', '', intro)
    else:
        intro = re.sub(r'[\s:\-\u2013]+$', '', intro)
    if lf == 'letter' and layout == 'inter' and not hmatches and re.match(r'^\s*$', intro):
        intro = 'Match the following:'
    # ---- items
    L, R = [], []
    if layout == 'inter':
        for i in range(n):
            ks, kr = hits[2 * i], hits[2 * i + 1]
            nxt = hits[2 * i + 2].start() if i + 1 < n else None
            ltxt = text[ks.end():kr.start()]
            rtxt = text[kr.end():nxt] if nxt is not None else last_text
            L.append([_key_label(ks.group(0), lf == 'roman'), ltxt.strip(' ;,')])
            R.append([_key_label(kr.group(0), rf == 'roman'), rtxt.strip(' ;,')])
    else:
        # sequential: L1..Ln then R1..Rn (List-II header sits between them)
        for i in range(n):
            ks = hits[i]
            nxt = hits[i + 1].start() if i + 1 < n else hits[n].start()
            ltxt = text[ks.end():nxt]
            ltxt = HDR.sub('', ltxt) if i + 1 == n else ltxt
            L.append([_key_label(ks.group(0), lf == 'roman'), ltxt.strip(' ;,')])
        for i in range(n):
            kr = hits[n + i]
            nxt = hits[n + i + 1].start() if i + 1 < n else None
            rtxt = text[kr.end():nxt] if nxt is not None else last_text
            R.append([_key_label(kr.group(0), rf == 'roman'), rtxt.strip(' ;,')])
    # ---- sanity
    for key, t in L + R:
        if not t or len(t) > 170:
            return None
    m = {'h': h, 'hc': cap, 'l': L, 'r': R}
    return intro, m, hd, tail


def _key_label(s, roman=False):
    s = re.sub(r'[\s().]', '', s)
    if roman or (s.isalpha() and len(s) == 1):
        return s.upper()
    return s.upper() if s.isalpha() and all(c in 'ivxIVX' for c in s) and len(s) > 1 else s


# ---------------------------------------------------------------- statements
STMT_WORD = re.compile(
    r'(?:Statement|Statements|Pair|Event|Fact|Item)s?\s*[-\u2013]?\s*', re.I)


def _parse_list(text):
    """numbered/roman/lettered list inside a question -> (intro, hd, items, tail) or None"""
    # 'Statement I :' style labels first
    sm = list(re.finditer(
        r'(?<![\w])Statement\s*[-\u2013]?\s*\(?(I{1,3}|IV|V|1|2|3|4)\)?\s*[:.\-\u2013]?\s*', text))
    if len(sm) >= 2:
        pos = [m for m in sm]
        items = []
        for i, m in enumerate(pos):
            end = pos[i + 1].start() if i + 1 < len(pos) else len(text)
            items.append(['Statement ' + m.group(1), text[m.end():end].strip(' ;,')])
        intro = text[:pos[0].start()].strip(' :')
        body, tail = split_tail(items[-1][1], 6)
        items[-1][1] = body
        return intro, '', items, tail
    for fam in ('digit', 'roman', 'paren_letter', 'letter'):
        n_found = 0
        hits = []
        for n in range(2, 9):
            if fam == 'digit':
                specs = [rkey(i, 'digit') for i in range(n)]
            elif fam == 'letter':
                specs = [lkey(i, 'letter') for i in range(n)]
            elif fam == 'roman':
                specs = [rkey(i, 'roman') for i in range(n)]
            else:
                specs = [r'(?<![\w])\(' + chr(97 + i) + r'\)(?=\s)' for i in range(n)]
            h = _scan(text, specs)
            if not h:
                break
            n_found, hits = n, h
        if n_found >= 2:
            first = hits[0].start()
            pre = text[:first]
            if len(pre.strip()) < 6 and fam != 'digit':
                continue
            if fam == 'letter' and (n_found < 3 or not re.search(r'pair|following|statement|match', pre, re.I)):
                continue
            items = []
            for i, m in enumerate(hits):
                end = hits[i + 1].start() if i + 1 < len(hits) else len(text)
                items.append([_key_label(m.group(0), fam == 'roman'), text[m.end():end].strip(' ;,')])
            body, tail = split_tail(items[-1][1], 1)
            items[-1][1] = body
            if not all(it[1] for it in items):
                continue
            # caption between ':' and first label
            intro, hd = pre.strip(), ''
            cm = re.match(r'^(.*?[:?])\s+([A-Z][^:?]{2,70})$', intro)
            if cm and re.search(r'pairs?|following|matched|columns?', cm.group(1), re.I) and len(cm.group(2).split()) <= 9:
                intro, hd = cm.group(1), cm.group(2)
            intro = intro.rstrip(' :-\u2013')
            return intro, hd, items, tail
    return None


def parse_match(text, n_hint):
    RELAX['on'] = False
    r = _parse_match(text, n_hint)
    if r is None:
        RELAX['on'] = True
        try:
            r = _parse_match(text, n_hint)
        finally:
            RELAX['on'] = False
    return r


def parse_list(text):
    RELAX['on'] = False
    r = _parse_list(text)
    if r is None:
        RELAX['on'] = True
        try:
            r = _parse_list(text)
        finally:
            RELAX['on'] = False
    return r


AR_RX = re.compile(
    r'(?P<intro>.*?)\b(?:Assertion|Statement)\s*(?:\(\s*[Aa]\s*\))?\s*[:\-\u2013.]?\s*(?P<a>.+?)\s+'
    r'Reason\s*(?:\(\s*[Rr]\s*\))?\s*[:\-\u2013.]?\s*(?P<r>.+)$', re.I | re.S)


def parse_ar(text):
    """Assertion (A) : ... Reason (R) : ...  -> (intro, a, r, tail). Prefers the labelled 'X (A) :' occurrences,
    because the intro sentence also mentions the words Assertion/Reason."""
    A = list(re.finditer(r'(?:Assertion|Statement)\s*\(\s*[Aa]\s*\)\s*[:\-\u2013.]?\s*', text, re.I))
    if not A:
        A = list(re.finditer(r'Assertion\s*[:\-\u2013.]\s*', text, re.I))
    for am in reversed(A):
        R = list(re.finditer(r'Reason\s*(?:\(\s*[Rr]\s*\))?\s*[:\-\u2013.]?\s*', text[am.end():], re.I))
        if not R:
            continue
        rm = R[-1] if len(R) > 1 and R[-1].group(0).count('(') else R[0]
        a = text[am.end():am.end() + rm.start()].strip(' ;,')
        body, tail = split_tail(text[am.end() + rm.end():], 6)
        if len(a) < 5 or len(body) < 5:
            continue
        return text[:am.start()].strip(' :-\u2013'), a, body, tail
    return None


# ---------------------------------------------------------------- pair options
SEPS = [' \u2013 ', ' - ', ' \u2014 ', ' : ', ': ', ' = ', ' \u2192 ']
STOP_END = re.compile(r'\b(of|and|the|for|in|on|to|with|by|at|a|an|&)$', re.I)


def split_pair_option(o):
    for s in SEPS:
        if s in o:
            parts = o.split(s)
            if len(parts) == 2 and all(p.strip() for p in parts):
                return [parts[0].strip(), parts[1].strip()], s
    return None, None


def parse_pair_options(opts):
    """all four options must split cleanly with the same separator and not look PDF-wrapped."""
    res, seps = [], set()
    for o in opts:
        p, s = split_pair_option(o)
        if not p:
            return None
        res.append(p)
        seps.add(s.strip())
    if len(seps) != 1:
        return None
    import collections as _c
    last = _c.Counter(r.split()[-1].lower().strip('.,)(') for _, r in res)
    if len(res) >= 4 and last.most_common(1)[0][1] >= 3:
        return None                          # shared trailing word => wrapped PDF column, ambiguous
    for l, r in res:
        if STOP_END.search(l) or len(l) > 70 or len(r) > 70:
            return None                      # wrapped column: ambiguous, leave raw
    return res


PAIRQ = re.compile(
    r'correctly\s+matched|not\s+matched|incorrectly\s+matched|wrongly\s+matched|mismatched|'
    r'properly\s+matched|correctly\s+paired|not\s+correctly\s+match|correct(?:ly)?\s+match', re.I)


# ---------------------------------------------------------------- orchestration
def option_count_hint(opts):
    cnts = []
    for o in opts:
        t = o.strip()
        n = len(re.findall(r'\(?\b[ivx]{1,4}\b\)?|\b\d\b|[A-E]\s*[-\u2013:]\s*\(?\w+', t, re.I))
        if re.fullmatch(r'(?:\(?[ivx]{1,4}\)?|\d|[A-Ea-e]\s*[-\u2013]\s*\(?[\divx]+\)?)(?:[\s,]+(?:\(?[ivx]{1,4}\)?|\d|[A-Ea-e]\s*[-\u2013]\s*\(?[\divx]+\)?))+', t, re.I):
            cnts.append(n)
    if not cnts:
        return None
    return max(set(cnts), key=cnts.count)


def structure(q):
    """returns (new_fields:dict, status:str). status in ok | none | failed:<why>"""
    text = clean(q['q'])
    opts = [clean_option(o) for o in q['o']]
    out = {'q': text}
    low = text.lower()

    is_match_like = bool(re.search(r'\blist\s*[-\u2013]?\s*\(?\s*(?:i|1)\b|\bmatch\b|\bcolumn\s*[-\u2013]?\s*(?:i|1)\b', low))
    # 1. assertion / reason
    if re.search(r'\bassertion\b', low) and re.search(r'\breason\b', low):
        ar = parse_ar(text)
        if ar:
            intro, a, r, tail = ar
            out.update({'q': intro or 'Given below are two statements, one labelled Assertion (A) and the other Reason (R).',
                        'ar': {'a': a, 'r': r}, 'kind': 'assertion'})
            if tail:
                out['tl'] = strip_code_row(tail)
            out['o'] = opts
            return out, 'ok'
    # 2. match the following (two columns)
    if is_match_like:
        res = parse_match(text, option_count_hint(opts))
        if res:
            intro, m, hd, tail = res
            out.update({'q': intro or 'Match the following:', 'm': m, 'kind': 'match', 'o': opts})
            if hd:
                out['hd'] = hd
            if tail:
                out['tl'] = tail
            return out, 'ok'
    # 3. numbered statements / pairs / ordering
    lst = parse_list(text)
    if lst:
        intro, hd, items, tail = lst
        kind = 'statements'
        if re.search(r'pairs?\b', intro, re.I):
            kind = 'pairs'
        if re.search(r'arrange|chronolog|sequence|ascending|descending|order', intro + ' ' + tail, re.I):
            kind = 'order'
        if re.search(r'match', low) and not re.search(r'pairs?\b.*matched|matched', low):
            kind = 'statements'
        out.update({'q': intro, 's': items, 'kind': kind, 'o': opts})
        if hd:
            out['hd'] = hd
        tail = strip_code_row(tail)
        if tail:
            out['tl'] = tail
        return out, 'ok'
    # 4. pair-style options "X - Y"
    if PAIRQ.search(text) and not re.search(r'consider the following', low):
        qq, cap = text, ''
        mm = re.match(r'^(.*?\?)\s*(.*)$', text)
        if mm:
            qq, cap = mm.group(1), mm.group(2).strip()
        pairs = parse_pair_options(opts)
        out.update({'q': qq, 'o': opts})
        if cap:
            pc = re.match(r'^\(([^)]*)\)\s*\(([^)]*)\)$', cap)
            if pc:
                out['pc'] = [pc.group(1).strip(), pc.group(2).strip()]
            elif len(cap) < 90:
                out['hd'] = cap
        if pairs:
            out['op'] = pairs
            out['kind'] = 'pairopts'
            return out, 'ok'
        out['kind'] = 'pairopts_raw'
        return out, 'raw'
    out['o'] = opts
    if is_match_like and re.search(r'\bmatch\b', low) and re.search(r'\blist\b', low):
        return out, 'failed:match'
    if re.search(r'consider the following (statements?|pairs)', low):
        return out, 'failed:stmt'
    return out, 'none'
