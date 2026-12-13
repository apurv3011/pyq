"""
Parse the ForumIAS "PYQ Workbook" PDFs (2nd edition) into question records for apps/api/scripts/import.mjs.

usage: python -I tools/forumias.py <folder with the workbook PDFs> <out.json>

Each workbook is two-column. Every unit has "N.1. UPSC CSE Previous Years' Questions", "N.2. Other Examination ..."
then a SOLUTIONS part with the same two headings and "K. Solution: (x)" + "Exp) ..." per question.
Question numbers run on through both sections of a unit, so (unit, number) keys a solution to its question.
Output records use the legacy short keys (q, o, a, aa, ex, kind, s, m, ar, hd, tl, pc, op) that the importer reads.
"""
import json, os, re, sys, glob
import pymupdf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import qstruct  # noqa: E402

# book folder -> subject per unit, topic group per unit, unit titles
BOOKS = {
    'Polity': dict(subject='polity', group=lambda u: 'Indian Polity', units=[
        'Introduction to the Constitution', 'Foundations of the Constitution', 'System of Government', 'Judiciary',
        'Centre and State Executives', 'Union and State Legislature', 'Local Government, Union Territories and Special Status Areas',
        'Constitutional and Non-Constitutional Bodies', 'Miscellaneous']),
    'Modern History': dict(subject='history', group=lambda u: 'Modern History', units=[
        'Advent of Europeans and Consolidation of British Power', 'Rebellions and Reform Movements',
        'Emergence of Indian Nationalism (1857-1919)', 'Era of Mass Nationalism (1919-1947)', 'Governance and Other Aspects',
        'Miscellaneous']),
    'Ancient + Medieval and Art & Culture': dict(subject='history',
        group=lambda u: 'Ancient History' if u <= 2 else 'Medieval History' if u <= 4 else 'Art & Culture', units=[
        'Prehistoric to Mauryan', 'Post Mauryan to Post Guptas', 'Earlier Medieval History and Delhi Sultanate',
        'Mughals and Regional States', 'Architecture and Paintings', 'Indian Literature and Performing Arts', 'Philosophies',
        'Miscellaneous']),
    'Economy': dict(subject='economy', group=lambda u: 'Agriculture' if u == 7 else 'Indian Economy', units=[
        'Basics of Economics', 'Public Finance', 'Banking and Capital Market', 'Developmental Economics', 'Sectors of Economy',
        'External Sector and International Institutions', 'Agriculture']),
    'Geography': dict(subject='geography', group=lambda u: 'Indian Geography' if u == 5 else 'Physical & World', units=[
        'Universe & the Evolution of Earth', 'Geomorphology', 'Oceanography', 'Climatology', 'India Physical Environment',
        'Economic & Human Geography (India and World)', 'Miscellaneous']),
    'Science + Tech and Environment': dict(subject=lambda u: 'science' if u <= 2 else 'environment',
        group=lambda u: 'Science & Technology' if u <= 2 else 'Environment', units=[
        'General Science', 'Applied Science', 'Environment and Ecology', 'Environmental Pollution', 'Biodiversity',
        'Climate Change', 'National and International Efforts to Combat Climate Change']),
    'CSAT': dict(subject='mental-ability', group=lambda u: 'CSAT', units=[
        'Reading Comprehension', 'Quantitative Aptitude', 'Logical Reasoning and Analytical Ability']),
}

SKIPPED = []
SEC_RX = re.compile(r'^(\d{1,2})\.([12])\.\s*(UPSC|Other)', re.I)
QNUM_RX = re.compile(r'^(\d{1,3})\s*\.\s+(?=\S)')
SOL_RX = re.compile(r'^(\d{1,3})\s*\.\s*Solution\s*[:;]?\s*(.*)$', re.I)
OPT_RX = re.compile(r'(?:^|(?<=\s))\(([a-e])\)\s*', re.I)
YEAR = r'(?:19[89]\d|20[0-2]\d)'
TAG_RX = re.compile(r'\[\s*([^\[\]]{2,90}?' + YEAR + r'[^\[\]]{0,15}?)\s*\]|(?<!\w)((?:UPSC|UPPCS|U\.P|CDS|CAPF|M\.P|R\.A\.S|BPSC|B\.P\.S\.C|\d+(?:st|nd|rd|th)\s+B)[^\[\]]{0,60}?' + YEAR + r'[^\[\]]{0,12}?)\]')
PASSAGE_RX = re.compile(r'^Passage\s*[-–—]?\s*\d+', re.I)
DIRECTIONS_RX = re.compile(r'^Directions?\b', re.I)


def norm_space(s):
    s = s.replace(' ', ' ').replace('ﬁ', 'fi').replace('ﬂ', 'fl')
    return re.sub(r'\s+', ' ', s).strip()


def page_lines(doc, page_running):
    """yield dict(page, col, x, y, text, bold, segs) in reading order: full-width, left column, right column"""
    for pno, page in enumerate(doc, 1):
        W = page.rect.width; H = page.rect.height
        mid = W / 2
        items = []
        for b in page.get_text('dict')['blocks']:
            if b['type'] != 0:
                continue
            for l in b['lines']:
                spans = [s for s in l['spans'] if s['text'].strip()]
                if not spans:
                    continue
                x0, y0, x1, y1 = l['bbox']
                if y0 < 32 or y0 > H - 30:          # running header band / footer band
                    pass
                items.append(dict(page=pno, x=x0, x1=x1, y=y0, y1=y1, spans=spans))
        out = []
        for it in items:
            col = 'F' if (it['x'] < mid - 20 and it['x1'] > mid + 20) else ('L' if it['x'] < mid - 5 else 'R')
            it['col'] = col
        for col in ('F', 'L', 'R'):
            cl = sorted([i for i in items if i['col'] == col], key=lambda i: (round(i['y']), i['x']))
            merged = []
            for it in cl:
                if merged and abs(it['y'] - merged[-1]['y']) < 2.5:
                    merged[-1]['spans'] += it['spans']; merged[-1]['x1'] = max(merged[-1]['x1'], it['x1'])
                else:
                    merged.append(dict(it, spans=list(it['spans'])))
            for m in merged:
                sp = sorted(m['spans'], key=lambda s: s['bbox'][0])
                # segments: spans separated by a wide horizontal gap (table cells)
                segs = []
                for s in sp:
                    if segs and s['bbox'][0] - segs[-1]['x1'] < 12:
                        segs[-1]['t'] += s['text']; segs[-1]['x1'] = s['bbox'][2]
                    else:
                        segs.append(dict(x=s['bbox'][0], x1=s['bbox'][2], t=s['text']))
                text = norm_space(' '.join(g['t'] for g in segs))
                bold = sum(len(s['text']) for s in sp if s['flags'] & 16) > 0.5 * sum(len(s['text']) for s in sp)
                size = max(s['size'] for s in sp)
                bold0 = bool(sp[0]['flags'] & 16)
                out.append(dict(page=m['page'], col=col, x=m['x'], y=m['y'], text=text, bold=bold, bold0=bold0, size=size,
                                segs=[dict(x=g['x'], t=norm_space(g['t'])) for g in segs]))
        yield pno, out, page


def is_noise(l, running):
    t = l['text']
    if not t:
        return True
    if t in running:
        return True
    if re.fullmatch(r'\d{1,3}', t) and l['bold']:
        return True                                   # page number
    if re.fullmatch(r'(PYQ Workbook|CSAT PYQ|Forum Learning Centre.*)', t, re.I):
        return True
    return False


def extract_tags(text):
    tags = []
    def grab(m):
        tags.append(norm_space(m.group(1) or m.group(2)))
        return ' '
    text = TAG_RX.sub(grab, text)
    return norm_space(text), tags


def split_options(lines):
    """option text -> (letters, options); splits only on the next expected lowercase marker (a), (b), ... so
    "(A)" / "(R)" inside Assertion-Reason options and stray "(c)" inside an option's text are left alone"""
    blob = ' ' + ' '.join(lines)
    letters, cuts, pos = [], [], 0
    for c in 'abcde':
        m = re.compile(r'(?:(?<=\s)|^)\(' + c + r'\)\s*').search(blob, pos)
        if not m:
            break
        letters.append(c); cuts.append((m.start(), m.end())); pos = m.end()
    opts = [norm_space(blob[cuts[i][1]:(cuts[i + 1][0] if i + 1 < len(cuts) else len(blob))]) for i in range(len(cuts))]
    return letters, opts


def rows_from_table(qlines):
    """match-the-following tables: route continuation segments to the left or right cell by x"""
    # right column start = x of segments starting with 1./i./(1) etc. that are not the first segment
    rx = [s['x'] for l in qlines for k, s in enumerate(l['segs']) if k > 0 and re.match(r'^\(?(?:[1-6]|i{1,3}|iv|v|vi)\)?[.)]?\s', s['t'], re.I)]
    if len(rx) < 2:
        return None
    split = min(rx) - 4
    out, cur = [], None
    for l in qlines:
        left = ' '.join(s['t'] for s in l['segs'] if s['x'] < split).strip()
        right = ' '.join(s['t'] for s in l['segs'] if s['x'] >= split).strip()
        if re.match(r'^\(?[A-Fa-f]\)?[.)]\s', left) or re.match(r'^\(?(?:[1-6]|i{1,3}|iv|v|vi)\)?[.)]?\s', right, re.I):
            cur = [left, right]; out.append(cur)
        elif cur is not None:
            if left: cur[0] = (cur[0] + ' ' + left).strip()
            if right: cur[1] = (cur[1] + ' ' + right).strip()
        else:
            out.append([left, right])
    return out


def build_question_text(qlines):
    """qlines: lines of one question before the options. Returns flat text for qstruct (table rows re-assembled)."""
    texts = [l['text'] for l in qlines]
    low = ' '.join(texts).lower()
    if re.search(r'list\s*[-–]?\s*(i|1)\b|column\s*[-–]?\s*(i|1)\b|\bmatch\b', low):
        # find where the table starts: first line with 2+ segments whose first seg looks like "A." / header row
        start = next((k for k, l in enumerate(qlines) if len(l['segs']) >= 2 and (
            re.match(r'^\(?[A-Fa-f]\)?[.)]\s', l['segs'][0]['t']) or re.search(r'list|column', l['text'], re.I))), None)
        if start is not None:
            # table ends at a line that is a single segment and starts at the stem margin and is not a continuation
            end = len(qlines)
            for k in range(start + 1, len(qlines)):
                t = qlines[k]['text']
                if re.match(r'^(codes?|select|choose|which|how many|in which)\b', t, re.I):
                    end = k; break
            rows = rows_from_table(qlines[start:end])
            if rows:
                pre = ' '.join(texts[:start]); post = ' '.join(texts[end:])
                body = ' '.join((a + ' ' + b).strip() for a, b in rows)
                return norm_space(pre + ' ' + body + ' ' + post)
    return norm_space(' '.join(texts))


ANS_RX = re.compile(r'\(([a-e])\)', re.I)


def parse_answer(s):
    letters = [c.lower() for c in ANS_RX.findall(s)]
    if not letters:
        m = re.match(r'^\s*([a-e])\b', s, re.I)
        letters = [m.group(1).lower()] if m else []
    return ['abcde'.index(c) for c in letters]


def clean_expl(lines):
    txt = '\n'.join(lines).strip()
    txt = re.sub(r'^Exp\)\s*', '', txt)
    txt = re.sub(r'^Option\s+\(?[a-e]\)?\s+is\s+the\s+correct\s+answer\.?\s*', '', txt, flags=re.I)
    # re-flow: join wrapped lines, keep breaks before bullets / numbered points / headings
    out = []
    for ln in txt.split('\n'):
        ln = ln.strip()
        if not ln:
            continue
        brk = (not out or re.match(r'^(•|•||-|\d+[.)]\s|\(?[a-z]\)\s|[A-Z][\w &/-]{0,40}:|Important Tips|Statement|Option|Pair|Assertion|Reason|Hence|Therefore)', ln)
               or out[-1].endswith(('.', ':', '?')) and len(out[-1]) < 60)
        if brk:
            out.append(ln)
        else:
            out[-1] = out[-1] + ' ' + ln
    return '\n'.join(out).replace('', '•').strip() or None


SOURCE_RULES = [
    (r'^(?:UPSC\s*)?CSE|^UPSC\s*CSE|^IAS', 'UPSC CSE'),
]


def parse_tag(tag):
    """'[UPSC CSE Pre. 2021]' -> dict(board, stage, year, label)"""
    label = norm_space(tag)
    ys = re.findall(YEAR, label)
    year = int(ys[-1]) if ys else None
    stage = 'Mains' if re.search(r'mains', label, re.I) else 'Pre' if re.search(r'\bpre\b|\(pre', label, re.I) else ''
    b = label
    up = re.sub(r'[^A-Z]', '', b.upper())
    if re.match(r'^UPSCCSE|^CSE|^IAS|^UPSCCIVIL', up):
        board, stage = 'UPSC CSE', stage or 'Pre'
    elif 'CDS' in up:
        board, stage = 'UPSC CDS', ''
    elif 'CAPF' in up:
        board, stage = 'UPSC CAPF', ''
    else:
        # strip year, roman paper numbers, stage words and ordinal prefix noise; keep the commission name as written
        board = re.sub(r'\(?\b(Pre|Mains|Pre\.)\b\)?\.?', '', b, flags=re.I)
        board = re.sub(YEAR, '', board)
        board = norm_space(re.sub(r'\(\s*\)', '', board)).strip(' -.,')
        board = re.sub(r'^\d+(?:st|nd|rd|th)(?:\s*(?:to|-|&)\s*\d+(?:st|nd|rd|th))?\s*', '', board)
        if not board:
            board = 'Unknown'
    return dict(board=board, stage=stage, year=year, label=label)


def parse_book(path, conf):
    doc = pymupdf.open(path)
    running = set()
    # running headers: full-width bold lines that repeat on many pages
    from collections import Counter
    cnt = Counter()
    import pickle, hashlib
    cache = os.path.join(os.environ.get('FORUMIAS_CACHE', os.path.dirname(path)), '.cache-' + hashlib.md5(path.encode()).hexdigest() + '.pkl')
    if os.path.exists(cache):
        pages = pickle.load(open(cache, 'rb'))
    else:
        pages = [(pno, lines, None) for pno, lines, _ in page_lines(doc, None)]
        pickle.dump(pages, open(cache, 'wb'))
    for _, lines, _ in pages:
        for l in set(x['text'] for x in lines if x['col'] == 'F' or x['bold']):
            cnt[l] += 1
    running = {t for t, n in cnt.items() if n >= 8 and not QNUM_RX.match(t) and not SEC_RX.match(t) and t.upper() == t and t != "SOLUTIONS"}

    seen_units = {}                 # unit -> times its N.1 header was seen (1: questions, 2: solutions)
    mode = None; unit = None; section = None
    questions = {}                  # (unit, num) -> dict
    order = []
    cur = None; sol = None
    passage = None; passage_lines = None; in_directions = False; passage_left = None
    pending_sol_lines = []

    def close_q():
        nonlocal cur
        if cur is None:
            return
        questions[(cur['unit'], cur['num'])] = cur
        order.append((cur['unit'], cur['num']))
        cur = None

    def close_sol():
        nonlocal sol
        if sol is None:
            return
        q = questions.get((sol['unit'], sol['num']))
        if q is not None and 'ans' not in q:
            q['ans'] = sol['ans']; q['ans_raw'] = sol['raw']; q['expl'] = clean_expl(sol['lines'])
        sol = None

    for pno, lines, page in pages:
        for l in lines:
            t = l['text']
            if is_noise(l, running):
                continue
            if t.startswith('*This unit') or t.startswith('This unit consist'):
                continue
            ms = SEC_RX.match(t)
            if ms:
                u, s = int(ms.group(1)), int(ms.group(2))
                if s == 1:
                    mode = 'sol' if mode == 'sol_wait' else 'q'
                elif mode not in ('q', 'sol'):
                    mode = 'q'
                close_q(); close_sol()
                unit, section = u, ('upsc' if s == 1 else 'other')
                passage = None; passage_left = None
                continue
            if t in ('Questions',) and l['bold']:
                continue
            if re.fullmatch(r'SOLUTIONS', t) and l['col'] == 'F':
                close_q(); close_sol(); mode = 'sol_wait'
                continue
            if mode == 'q':
                if conf.get('csat') or True:
                    if PASSAGE_RX.match(t) and l['bold']:
                        close_q(); passage = [] if not in_directions or passage is None or passage_left is not None else passage; passage_left = None; in_directions = False
                        continue
                    if DIRECTIONS_RX.match(t) and l['bold']:
                        close_q(); passage = []; passage_left = None; in_directions = True
                        continue
                m = QNUM_RX.match(t)
                is_start = m and l['bold0'] and not re.match(r'^\d+\.\d', t)
                # mid-stem (no options yet), a wrapped line can begin with a number ("... is\n195. The torn page");
                # a real question number is no further right than where the current question started
                if is_start and cur is not None and cur['opt_lines'] is None and cur['lines'][0]['col'] == l['col'] \
                        and l['x'] > cur['lines'][0]['x'] + 8:
                    is_start = False
                if is_start:
                    n = int(m.group(1))
                    expected = (cur['num'] + 1) if cur else None
                    last = order[-1][1] if order and order[-1][0] == unit else 0
                    if cur is None and n != last + 1 and last:
                        is_start = n > last and n - last <= 3
                    elif cur is not None and n != cur['num'] + 1:
                        is_start = n > cur['num'] and n - cur['num'] <= 3
                if is_start:
                    close_q()
                    rest = t[m.end():]
                    seg0 = dict(l, text=rest, segs=[dict(s) for s in l['segs']])
                    if seg0['segs']:
                        seg0['segs'][0]['t'] = re.sub(r'^\d{1,3}\s*\.\s*', '', seg0['segs'][0]['t'])
                    ptxt = norm_space(' '.join(passage)) if passage else None
                    if ptxt and passage_left is None:
                        nums = {'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6}
                        mm = re.search(r'(\d+|one|two|three|four|five|six)\s*(?:\((?:\w+)\))?\s*(?:items|questions)', ptxt, re.I)
                        passage_left = (int(mm.group(1)) if mm.group(1).isdigit() else nums[mm.group(1).lower()]) if mm else (10 ** 6 if unit == 1 else 1)
                    if ptxt and passage_left is not None and passage_left <= 0:
                        ptxt = None; passage = None
                    if ptxt:
                        passage_left -= 1
                    cur = dict(unit=unit, num=int(m.group(1)), section=section, page=pno, lines=[seg0], opt_lines=None,
                               passage=ptxt)
                    continue
                if cur is None:
                    if passage is not None:
                        passage.append(t)
                    continue
                if cur['opt_lines'] is None and re.match(r'^\(a\)\s*', t):
                    cur['opt_lines'] = [t]
                    continue
                if cur['opt_lines'] is not None:
                    # a bold passage/direction line ends the options (handled above); new non-option prose after (d)
                    letters, _ = split_options(cur['opt_lines'])
                    if len(letters) >= 4 and letters[-1] in 'de' and not re.match(r'^\([a-e]\)', t, re.I) and (l['bold'] or passage is not None and False):
                        close_q()
                        continue
                    cur['opt_lines'].append(t)
                    continue
                cur['lines'].append(l)
            elif mode in ('sol', 'sol_wait'):
                ms = SOL_RX.match(t)
                if ms and l['bold0']:
                    close_sol()
                    sol = dict(unit=unit, num=int(ms.group(1)), ans=parse_answer(ms.group(2)), raw=ms.group(2), lines=[])
                    continue
                if sol is not None:
                    sol['lines'].append(t)
    close_q(); close_sol()

    recs = []
    skipped = 0
    for key in order:
        q = questions[key]
        qtext = build_question_text(q['lines'])
        qtext, tags = extract_tags(qtext)
        opt_lines = q['opt_lines'] or []
        ob = ' '.join(opt_lines)
        ob, tags2 = extract_tags(ob)
        tags += tags2
        letters, opts = split_options([ob])
        # trailing tag/rubbish after (d): drop anything after a line break-ish "Directions"/"Passage"
        bad = False
        if letters[:4] != ['a', 'b', 'c', 'd'] or len(opts) < 4 or len(opts) > 5 or any(not o for o in opts):
            bad = True
        if (len(opts) >= 4 and sum(1 for o in opts if not o) >= 2) or sum(1 for o in opts if o) < 2:
            skipped += 1          # answer choices are pictures (figure puzzles) or an unreadable table: unusable as text
            SKIPPED.append([os.path.basename(os.path.dirname(path)), key[0], key[1]])
            continue
        recs.append(dict(unit=key[0], num=key[1], section=q['section'], page=q['page'], text=qtext, options=opts,
                         letters=letters, tags=tags, ans=q.get('ans'), ans_raw=q.get('ans_raw'), expl=q.get('expl'),
                         passage=q['passage'], bad=bad))
    print(f'  skipped {skipped} questions without usable options in {os.path.basename(path)}')
    return recs


def to_record(r, conf, book):
    subj = conf['subject'](r['unit']) if callable(conf['subject']) else conf['subject']
    units = conf['units']
    topic = units[r['unit'] - 1] if 0 < r['unit'] <= len(units) else 'Miscellaneous'
    q = {'q': r['text'], 'o': r['options']}
    st, status = qstruct.structure(q)
    rec = dict(st)
    rec.setdefault('o', q['o'])
    if r['passage']:
        rec['q'] = 'Passage:\n' + r['passage'] + '\n\n' + rec['q']
    ans = r['ans'] or []
    rec['a'] = ans[0] if ans else -1
    if len(ans) > 1:
        rec['aa'] = ans
    rec['ex'] = r['expl']
    rec['pg'] = r['page']
    if r['bad'] or (rec['a'] is not None and rec['a'] >= len(rec['o'])):
        rec['bad'] = 1
    srcs = [parse_tag(t) for t in r['tags']] or ([dict(board='UPSC CSE', stage='Pre', year=None, label='UPSC CSE')] if r['section'] == 'upsc' else [])
    return dict(subject=subj, group=conf['group'](r['unit']), topic=topic, book=book, unit=r['unit'], num=r['num'],
                sources=srcs, status=status, **rec)


def main(folder, out):
    allrecs = []
    for book, conf in BOOKS.items():
        pdfs = glob.glob(os.path.join(folder, book, 'A PYQ*.pdf'))
        if not pdfs:
            print('missing', book); continue
        recs = parse_book(pdfs[0], conf)
        rr = [to_record(r, conf, book) for r in recs]
        allrecs += rr
        n = len(rr)
        print(f'{book:40s} {n:5d} q  ans {sum(r["a"] >= 0 for r in rr):5d}  expl {sum(bool(r["ex"]) for r in rr):5d}  '
              f'bad {sum(r.get("bad", 0) for r in rr):4d}  untagged {sum(not r["sources"] for r in rr):4d}  '
              f'kinds {dict(__import__("collections").Counter(r.get("kind", "plain") for r in rr))}')
    with open(out, 'w', encoding='utf-8') as f:
        json.dump({'questions': allrecs, 'skipped_no_options': SKIPPED}, f, ensure_ascii=False)
    print('total', len(allrecs))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
