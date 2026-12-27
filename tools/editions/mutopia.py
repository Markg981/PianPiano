"""Dalle edizioni LilyPond del Mutopia Project alla notazione dei contenuti di PianPiano.

Ogni edizione viene compilata con LilyPond insieme a `barlog.ily`, che registra ciò che LilyPond
impagina: stanghette e volte, note a tempo (con la loro durata), legature di valore, dita, archi,
staccati e dinamica. Da quel registro si ricavano le battute, i ritornelli e le stringhe rh/lh.
Gli abbellimenti non entrano tra le note: vengono solo contati.

Servono: Python 3, il pacchetto `lilypond` (pip install lilypond) e una copia del repository
https://github.com/MutopiaProject/MutopiaProject (variabile MUTOPIA_DIR = la sua cartella `ftp/`).
"""
import glob, json, os, re, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('MUTOPIA_DIR', os.path.join(HERE, 'MutopiaProject', 'ftp')).rstrip('/') + '/'
WORK = os.environ.get('EDITIONS_WORK', os.path.join(tempfile.gettempdir(), 'pianpiano-editions'))


def lilypond_bin():
    try:
        import lilypond  # pacchetto PyPI con i binari di LilyPond
        return str(lilypond.executable())
    except ImportError:
        return shutil.which('lilypond') or 'lilypond'


LILY = lilypond_bin()
TPQ = 384
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
ATOMS = [(1536, 'w'), (1152, 'h.'), (768, 'h'), (576, 'q.'), (384, 'q'), (288, 'e.'), (192, 'e'), (144, 's.'), (96, 's'), (48, 'z')]
TRIP = {512: 'ht', 256: 'qt', 128: 'et', 64: 'st'}

def compile_ly(ly, tag, index=0):
    """Compila e restituisce (elenco MIDI, eventi BAR/VOLTA)."""
    src = os.path.dirname(ROOT + ly); name = os.path.basename(ly)
    work = os.path.join(WORK, tag)
    cache = work + f'/done{index}.json'
    if os.path.exists(cache): return json.load(open(cache))
    if os.path.exists(work): shutil.rmtree(work)
    shutil.copytree(src, work)
    p = os.path.join(work, name); s = open(p, encoding='utf8', errors='replace').read()
    if '\\midi' not in s: s = s.replace('\\layout', '\\midi { }\n  \\layout', 1)
    m = re.search(r'\\version\s+"[^"]+"\s*', s); i = m.end() if m else 0
    s = s[:i] + '\n\\include "' + os.path.join(HERE, 'barlog.ily').replace('\\', '/') + '"\n' + s[i:]
    open(p, 'w', encoding='utf8').write(s)
    r = subprocess.run([LILY, '-dno-print-pages', '-dmidi-extension=mid', name], cwd=work, capture_output=True, text=True, timeout=600)
    base = os.path.splitext(name)[0]
    mids = sorted(glob.glob(os.path.join(work, '*.mid')), key=lambda m: (os.path.basename(m) != base + '.mid', m))
    if not mids: raise SystemExit(f'{ly}: nessun MIDI\n' + r.stderr[-800:])
    ev = []
    allbars = []
    ann = {'fing': [], 'art': [], 'slur': [], 'pslur': [], 'dyn': [], 'hair': [], 'notes': [], 'ties': [], 'graces': []}
    last = {}
    def mom(x):
        a, _, b = x.partition('/')
        return int(round(int(a) / int(b or 1) * 4 * TPQ))
    logp = os.path.join(work, 'pplog.txt')
    text = open(logp).read() if os.path.exists(logp) else ''
    # un file può contenere più brani (i tempi di una sonatina): ognuno ha il suo tratto di registro
    parts = text.split('SCORE\n')[1:] or [text]
    for line in parts[min(index, len(parts) - 1)].splitlines():
        m = re.match(r'BAR (\S+) (\S+) ', line)
        if m:
            allbars.append(mom(m.group(1)))
            if m.group(2) not in ('()', '|'): ev.append(['bar', mom(m.group(1)), m.group(2)])
        m = re.match(r'VOLTA (\S+)', line)
        if m: ev.append(['volta', mom(m.group(1))])
        m = re.match(r'NOTE (\d+) (\S+) (-?\d+) (\S+)', line)
        if m:
            last[int(m.group(1))] = (mom(m.group(2)), int(m.group(3)))
            ann['notes'].append([mom(m.group(2)), int(m.group(3)), int(m.group(1)), mom(m.group(4))])
        m = re.match(r'GRACE (\d+) (\S+)', line)
        if m: ann['graces'].append(mom(m.group(2)))
        m = re.match(r'TIE (\d+) (\S+)', line)
        if m: ann['ties'].append([int(m.group(1)), mom(m.group(2))])
        m = re.match(r'FING (\d+) (\S+) (\d+)', line)
        if m and int(m.group(1)) in last and last[int(m.group(1))][0] == mom(m.group(2)):
            ann['fing'].append([int(m.group(1)), mom(m.group(2)), last[int(m.group(1))][1], int(m.group(3))])
        m = re.match(r'ART (\d+) (\S+) (\S+)', line)
        if m: ann['art'].append([int(m.group(1)), mom(m.group(2)), m.group(3)])
        m = re.match(r'(P?)SLUR (\d+) (\S+) (-?\d+)', line)
        if m: ann['pslur' if m.group(1) else 'slur'].append([int(m.group(2)), mom(m.group(3)), int(m.group(4))])
        m = re.match(r'DYN (\S+) (\S+)', line)
        if m: ann['dyn'].append([mom(m.group(1)), m.group(2)])
        m = re.match(r'HAIR (\S+) ([<>]) (-?\d+)', line)
        if m: ann['hair'].append([mom(m.group(1)), m.group(2), int(m.group(3))])
    uniq = []
    for e in ev:
        if e not in uniq: uniq.append(e)
    out = {'mids': mids, 'events': uniq, 'ann': ann, 'bars': sorted(set(allbars))}
    json.dump(out, open(cache, 'w'))
    return out

def name_of(m, flats): return (FLAT if flats else NAMES)[m % 12] + str(m // 12 - 1)

def split_dur(pos, dur):
    if dur in TRIP: return [(dur, TRIP[dur])]
    out = []
    while dur > 0:
        for t, s in ATOMS:
            base = t * 2 // 3 if s.endswith('.') else t
            if t <= dur and pos % (base // 2 if base >= 96 else base) == 0 and (not s.endswith('.') or pos % base == 0 or dur == t):
                out.append((t, s)); pos += t; dur -= t; break
        else:
            if dur in TRIP: out.append((dur, TRIP[dur])); break
            raise ValueError(f'durata non scrivibile: {dur} tick a {pos}')
    return out

def build(c, log=sys.stderr):
    """c: configurazione di un brano. Restituisce dict con rh, rh2, lh, lh2, form, pickup, ref, info."""
    comp = compile_ly(c['ly'], c['id'], c.get('midi', 0))
    use_log = c.get('notes_from', 'log') == 'log'
    if not use_log:
        import pretty_midi  # solo come ripiego, se un'edizione non si lascia registrare
        pm = pretty_midi.PrettyMIDI(comp['mids'][c.get('midi', 0)])
        scale = TPQ / pm.resolution
        tick = lambda t: int(round(pm.time_to_tick(t) * scale))
    num, den = c['time']
    bar = TPQ * 4 * num // den
    pick = int(round(c.get('pickup', 0) * TPQ))
    flats = c.get('flats', False)
    # griglia regolare dell'edizione: numero di battuta → tick
    def ed_start(n):  # n = numero di battuta dell'edizione (0 = anacrusi)
        if pick: return 0 if n == 0 else pick + (n - 1) * bar
        return (n - 1) * bar
    notes_by_hand = {}
    dropped_at = []
    real = set((n[0], n[1]) for n in comp['ann'].get('notes', []))
    def from_log(staves):
        """Note dell'impaginazione: già nell'ordine scritto e senza abbellimenti; le legature di valore si fondono."""
        items = [dict(s=t, e=t + d, p=p, last=t, st=st) for t, p, st, d in comp['ann']['notes'] if st in staves and d > 0]
        items.sort(key=lambda n: (n['s'], n['p']))
        for st, t in sorted(comp['ann']['ties'], key=lambda x: x[1]):
            if st not in staves: continue
            for n in [x for x in items if x['st'] == st and x['last'] == t and not x.get('gone')]:
                f = next((x for x in items if x['st'] == st and not x.get('gone') and x is not n and x['p'] == n['p'] and x['s'] == n['e']), None)
                if f: n['e'] = f['e']; n['last'] = f['s']; f['gone'] = True
        return [(n['s'], n['e'] - n['s'], n['p']) for n in items if not n.get('gone')]
    for hand in ('rh', 'lh'):
        notes = []
        dropped_hand = []
        if use_log:
            notes_by_hand[hand] = sorted(set(from_log(c.get(hand, [0] if hand == 'rh' else [1]))), key=lambda n: (n[0], -n[2]))
            continue
        for k in c.get(hand, [0] if hand == 'rh' else [1]):
            for n in pm.instruments[k].notes:
                s, e = tick(n.start), tick(n.end)
                sr = int(round(s / 16)) * 16
                # abbellimento: una nota che LilyPond non ha contato tra quelle a tempo (oppure brevissima)
                if e - s < 40 or (real and (sr, n.pitch) not in real):
                    dropped_at.append(s); dropped_hand.append(sr); continue
                s, e = sr, int(round(e / 16)) * 16
                notes.append((s, e - s, n.pitch))
        # un abbellimento toglie tempo alla nota che lo precede: tolto l'abbellimento, quella nota torna intera
        graces = sorted(g for g in dropped_hand)
        if graces:
            starts_sorted = sorted(set(n[0] for n in notes))
            healed = []
            for s, d, p in notes:
                e = s + d
                g = next((g for g in graces if -32 <= g - e <= 32 and g > s), None)
                if g is not None:
                    nxt = next((x for x in starts_sorted if x > g - 8 and x > s), None)
                    if nxt is not None and nxt - e <= 96: d = nxt - s
                healed.append((s, d, p))
            notes = healed
        uniq = {}
        for s, d, p in notes:
            if (s, p) not in uniq or uniq[(s, p)] < d: uniq[(s, p)] = d
        notes_by_hand[hand] = sorted(((s, d, p) for (s, p), d in uniq.items()), key=lambda n: (n[0], -n[2]))
    total = max(n[0] + n[1] for h in notes_by_hand.values() for n in h)
    # confini delle battute come li ha disegnati LilyPond (comprese le stanghette a metà battuta)
    B = sorted(set([0] + comp['bars']))
    if B[-1] < total: B.append(total)
    first = c.get('first', 0); last = c.get('last', len(B) - 2)
    t0 = B[first]; t1 = B[min(last + 1, len(B) - 1)]
    # stanghette di ritornello
    reps = []
    for e in comp['events']:
        if e[0] == 'bar' and e[2] in ('.|:', ':|.', ':..:', ':|.|:'):
            t = e[1]
            if t0 < t <= t1 or (t == t0 and '.|:' in e[2]): reps.append((t, e[2]))
    voltas = sorted(e[1] for e in comp['events'] if e[0] == 'volta' and t0 <= e[1] < t1)
    bounds = [t for t in B if t0 <= t <= t1]
    # stanghette da togliere (indice della battuta che comincia lì): due mezze battute tornano una
    for i in sorted(c.get('merge', []), reverse=True): del bounds[i]
    measures = [(bounds[i], bounds[i + 1]) for i in range(len(bounds) - 1)]
    has_pickup = (measures[0][1] - measures[0][0]) < bar
    number = lambda i: i if has_pickup else i + 1
    index_at = {m[0]: i for i, m in enumerate(measures)}
    index_end = {m[1]: i for i, m in enumerate(measures)}
    # forma
    form = {}
    starts = []; repeat = []; endings = []
    open_start = 0
    for t, g in sorted(reps):
        if g in (':|.', ':..:', ':|.|:') and t in index_end:
            repeat.append([number(open_start), number(index_end[t])])
            open_start = index_end[t] + 1
        if g in ('.|:', ':..:', ':|.|:') and t in index_at:
            open_start = index_at[t]
    # volte: a coppie attorno a una fine di ritornello
    rep_ends = sorted(t for t, g in reps if g in (':|.', ':..:', ':|.|:'))
    for te in rep_ends:
        v1 = [v for v in voltas if v < te]
        v2 = [v for v in voltas if v >= te]
        if v1 and v2 and v2[0] == te and all(not (v1[-1] < x < te) for x in rep_ends):
            a = index_at[v1[-1]]; b = index_end[te]; ln = b - a + 1
            # la prima volta appartiene a questo ritornello solo se è l'ultima prima della sua fine
            endings.append({'first': [number(a), number(b)], 'second': [number(b + 1), number(b + ln)]})
    if repeat: form['repeat'] = repeat
    if endings: form['endings'] = endings
    if c.get('fine'): form['fine'] = c['fine']
    if c.get('form') is not None: form = c['form']
    # voci e gettoni
    out = {}
    stats = {'tre_voci': 0, 'durate': 0}
    ref = {}
    full = {}
    for hand in ('rh', 'lh'):
        notes = [n for n in notes_by_hand[hand] if t0 <= n[0] < t1]
        # note fuori intervallo che finiscono oltre: tronca
        notes = [(s, min(d, t1 - s), p) for s, d, p in notes]
        full[hand] = list(notes)
        for f in c.get('filter', {}).get(hand, []): notes = f(notes)
        ref[hand] = notes
        novoices = c.get('novoices', {}).get(hand, False) if isinstance(c.get('novoices'), dict) else c.get('novoices', False)
        v = {1: [], 2: []}; end = {1: 0, 2: 0}
        by = {}
        for n in notes: by.setdefault(n[0], []).append(list(n))
        onsets = sorted(by)
        for i, s in enumerate(onsets):
            groups = {}
            for n in by[s]: groups.setdefault(n[1], []).append(n)
            order = sorted(groups.values(), key=lambda g: -max(x[2] for x in g))
            if novoices:
                nxt = onsets[i + 1] if i + 1 < len(onsets) else None
                d = min(g[0][1] for g in order)
                if nxt is not None: d = min(d, nxt - s) if novoices == 'cut' else d
                # una sola voce: se le note durano oltre l'attacco successivo si accorciano
                if nxt is not None and s + d > nxt: d = nxt - s
                v[1].append([[s, d, x[2]] for x in by[s]]); continue
            for g in order[:2]:
                free = [k for k in (1, 2) if end[k] <= s]
                if not free: stats['tre_voci'] += len(g); continue
                k = free[0]; v[k].append(g); end[k] = s + g[0][1]
            for g in order[2:]: stats['durate'] += len(g)
        avg = lambda gs: sum(x[2] for g in gs for x in g) / max(1, sum(len(g) for g in gs))
        if v[2] and ((avg(v[2]) > avg(v[1])) if hand == 'rh' or c.get('lh_upper_first', True) else False): v[1], v[2] = v[2], v[1]
        staff = 0 if hand == 'rh' else 1
        ann = comp['ann'] if c.get('marks', True) else {'fing': [], 'art': [], 'slur': [], 'pslur': [], 'dyn': [], 'hair': []}
        # un solo livello di archi: quelli di legato; gli archi di frase solo se non ce ne sono altri
        slur_events = [x for x in ann['slur'] if x[0] == staff] or [x for x in ann.get('pslur', []) if x[0] == staff]
        fing = {(t, p): d for st, t, p, d in ann['fing'] if st == staff and 1 <= d <= 5}
        stacc = {t for st, t, kind in ann['art'] if st == staff and kind in ('staccato', 'staccatissimo')}
        # archi: a quale voce appartiene ogni inizio e ogni fine
        starts = {k: {g[0][0]: g for g in v[k]} for k in (1, 2)}
        def holder(t, k):
            cand = [g for g in v[k] if g[0][0] <= t < g[0][0] + g[0][1]] or [g for g in v[k] if g[0][0] <= t]
            return cand[-1] if cand else None
        marks = {1: {}, 2: {}}; is_open = {1: False, 2: False}
        for st, t, d in sorted((x for x in slur_events if t0 <= x[1] <= t1), key=lambda x: (x[1], -x[2])):
            if d == -1:
                k = 1 if t in starts[1] else 2 if t in starts[2] else None
                if k is None or is_open[k]: continue
                marks[k].setdefault(t, set()).add('('); is_open[k] = True
            else:
                k = 1 if is_open[1] and (t in starts[1] or not is_open[2]) else 2 if is_open[2] else None
                if k is None: continue
                g = holder(t, k)
                if g is None: continue
                key = g[0][0]
                if '(' in marks[k].get(key, set()): marks[k][key].discard('('); is_open[k] = False; continue
                marks[k].setdefault(key, set()).add(')'); is_open[k] = False
        for k in (1, 2):
            if is_open[k] and v[k]:
                key = v[k][-1][0][0]
                if '(' in marks[k].get(key, set()): marks[k][key].discard('(')
                else: marks[k].setdefault(key, set()).add(')')
        # un arco che finisce e uno che comincia sulla stessa nota diventano un arco solo
        for k in (1, 2):
            for key in list(marks[k]):
                if marks[k][key] >= {'(', ')'}: marks[k][key] = set()
        LEVELS = {'ppp': 'pp', 'pp': 'pp', 'p': 'p', 'mp': 'mp', 'mf': 'mf', 'f': 'f', 'ff': 'ff', 'fff': 'ff'}
        dyn = []
        if hand == 'rh' and c.get('dynamics', True):
            for t, text in ann['dyn']:
                if text in LEVELS and t0 <= t < t1: dyn.append((t, 1, '^' + LEVELS[text]))
            open_h = False
            for t, kind, d in sorted(ann['hair'], key=lambda x: (x[0], -x[2])):
                if not (t0 <= t <= t1): continue
                if d == -1: dyn.append((t, 2, '^' + kind)); open_h = True
                elif open_h: dyn.append((t, 0, '^!')); open_h = False
            dyn.sort()
        def tokens(groups, voice):
            res = []
            pending = list(dyn) if voice == 1 else []
            def flush(upto, toks):
                while pending and pending[0][0] <= upto: toks.append(pending.pop(0)[2])
            for (b0, b1) in measures:
                bl = b1 - b0
                segs = []
                for g in groups:
                    s, d = g[0][0], g[0][1]
                    if s < b0 < s + d: segs.append((b0, min(b1, s + d) - b0, g, s + d > b1, True))
                    elif b0 <= s < b1: segs.append((s, min(d, b1 - s), g, s + d > b1, False))
                segs.sort(key=lambda x: x[0])
                toks = []
                if not segs:
                    if voice == 2: res.append('_'); continue
                    flush(b0, toks)
                    toks += ['r:' + sym for _, sym in split_dur(0, bl)]
                    flush(b1 - 1, toks); res.append(' '.join(toks)); continue
                pos = b0
                for s, d, g, over, carried in segs:
                    if s > pos:
                        flush(pos, toks)
                        toks += [('x' if voice == 2 else 'r') + ':' + sym for _, sym in split_dur(pos - b0, s - pos)]; pos = s
                    if s < pos: stats['tre_voci'] += 1; continue
                    flush(s, toks)
                    parts = split_dur(s - b0, d)
                    key = g[0][0]
                    chord = '+'.join(name_of(x[2], flats) + (f'@{fing[(key, x[2])]}' if (key, x[2]) in fing and not carried else '') for x in sorted(g, key=lambda x: x[2]))
                    mk = marks[voice].get(key, set())
                    for j, (_, sym) in enumerate(parts):
                        first = j == 0 and not carried; lastpart = j == len(parts) - 1 and not over
                        tok = ('(' if '(' in mk and first else '') + f'{chord}:{sym}'
                        if key in stacc and first and lastpart and sym[-1] != 't' or (key in stacc and first and lastpart): tok += '!'
                        tok += '~' if (j < len(parts) - 1 or over) else ''
                        tok += ')' if ')' in mk and lastpart else ''
                        toks.append(tok)
                    pos = s + d
                if pos < b1:
                    flush(pos, toks)
                    toks += [('x' if voice == 2 else 'r') + ':' + sym for _, sym in split_dur(pos - b0, b1 - pos)]
                if voice == 1 and (b0, b1) == measures[-1]: flush(b1, toks)
                res.append(' '.join(toks))
            return ' | '.join(res)
        out[hand] = tokens(v[1], 1)
        if v[2]:
            t2 = tokens(v[2], 2)
            if set(t2.split(' | ')) != {'_'}: out[hand + '2'] = t2
    out['form'] = form
    out['pickup'] = (measures[0][1] - measures[0][0]) / TPQ if has_pickup else 0
    out['measures'] = len(measures)
    out['starts'] = [(m[0] - t0) / TPQ for m in measures] + [(t1 - t0) / TPQ]
    out['ref'] = {h: [[round((s - t0) / TPQ, 6), round(d / TPQ, 6), p] for s, d, p in ref[h]] for h in ref}
    out['full'] = {h: [[round((s - t0) / TPQ, 6), round(d / TPQ, 6), p] for s, d, p in full[h]] for h in full}
    dropped = sum(1 for x in dropped_at if t0 <= x < t1) + sum(1 for x in comp['ann'].get('graces', []) if t0 < x <= t1)
    out['dropped'] = dropped
    out['info'] = f"{c['id']}: {len(measures)} battute scritte, note {len(ref['rh'])}+{len(ref['lh'])}, abbellimenti scartati {dropped}, terze voci {stats['tre_voci']}, durate miste {stats['durate']}, forma {json.dumps(form)}"
    return out


# ---- alleggerimenti per gli arrangiamenti semplificati: lavorano sull'elenco (attacco, durata, altezza)
def top_only(notes):
    """Di ogni attacco tiene solo la nota più acuta (la melodia senza raddoppi)."""
    best = {}
    for s_, d, p in notes:
        if s_ not in best or p > best[s_][2]: best[s_] = (s_, d, p)
    return sorted(best.values(), key=lambda n: (n[0], -n[2]))

def light_left(notes):
    """Bassi senza ottava (resta la nota più acuta dell'ottava) e accordi ridotti alle due note più acute."""
    by = {}
    for n in notes: by.setdefault(n[0], []).append(n)
    out = []
    for s_ in sorted(by):
        g = sorted(by[s_], key=lambda n: n[2])
        if len(g) == 2 and g[1][2] - g[0][2] == 12: g = [g[1]]
        elif len(g) >= 3: g = g[-2:]
        out += g
    return sorted(out, key=lambda n: (n[0], -n[2]))
