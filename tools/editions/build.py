"""Rigenera `src/content/editions.ts` e `tests/editions/*.json` dalle edizioni del Mutopia Project.

Uso (dalla radice del progetto):

    git clone --depth 1 https://github.com/MutopiaProject/MutopiaProject tools/editions/MutopiaProject
    pip install lilypond
    python tools/editions/build.py
    npm run content:build

La copia di Mutopia può stare anche altrove: MUTOPIA_DIR=/percorso/MutopiaProject/ftp.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mutopia as ed  # noqa: E402
import pieces as cfg_all  # noqa: E402

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
q = lambda s: json.dumps(s, ensure_ascii=False)
out = []
os.makedirs(REPO + '/tests/editions', exist_ok=True)
for c in cfg_all.PIECES:
    o = ed.build(c)
    spec = {'title': c['title'], 'composer': c['author'], 'tempo': c['tempo']}
    if c['key'] != (0, 'major'): spec['key'] = {'fifths': c['key'][0], 'mode': c['key'][1]}
    if tuple(c['time']) != (4, 4): spec['time'] = list(c['time'])
    if o['pickup']: spec['pickup'] = o['pickup']
    for k in ('rh', 'rh2', 'lh', 'lh2'):
        if k in o: spec[k] = o[k]
    if o['form']: spec['form'] = o['form']
    if c.get('post'): c['post'](spec, o)
    # dove l'edizione ha note di abbellimento, la scheda del brano lo dice
    arr = cfg_all.ARR_GRACE if o['dropped'] and c['arrangement'] == cfg_all.ARR else c['arrangement']
    print(o['info'][:230])
    lines = ['  {', f"    id: {q(c['id'])},", f"    level: {c['level']},", f"    skills: {q(c['skills'])},", f"    author: {q(c['author'])},",
             f"    source: {q(c['source'])},", f"    license: {q(c['license'])},", f"    arrangement: {q(arr)},", f"    description: {q(c['description'])},", '    spec: {']
    for k, v in spec.items():
        lines.append(f'      {k}: {q(v)},')
    lines += ['    },', '  },']
    out.append('\n'.join(lines))
    data = {'ly': c['ly'], 'graceNotesOmitted': o['dropped'], 'rh': o['ref']['rh'], 'lh': o['ref']['lh']}
    if c.get('filter'): data['edition'] = o['full']
    json.dump(data, open(f"{REPO}/tests/editions/{c['id']}.json", 'w'), separators=(',', ':'))
head = '''import type { PieceSource } from './pieces';

/**
 * Brani d'autore presi dalle edizioni di pubblico dominio del Mutopia Project
 * (https://www.mutopiaproject.org), che i curatori hanno rilasciato con licenza CC0.
 *
 * Questo file non si scrive a mano: le note, le diteggiature, gli archi e la dinamica vengono
 * dall'edizione LilyPond, compilata e letta nota per nota. `tests/editions/` conserva per ogni
 * brano l'elenco delle note dell'edizione, e `tests/editions.test.ts` verifica che il brano
 * costruito da qui sia identico (o, dove è dichiarato, una sua riduzione senza note aggiunte).
 */
export const EDITION_PIECES: PieceSource[] = [
'''
# il brano che c'era già: le prime otto battute di «Per Elisa», da confrontare con la stessa edizione
o = ed.build(dict(id='per-elisa', ly='BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly', time=(3,8), pickup=0.5, first=0, last=8, form={}))
json.dump({'ly': 'BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly', 'graceNotesOmitted': o['dropped'], 'lastMeasureFree': True, 'rh': o['ref']['rh'], 'lh': o['ref']['lh']}, open(f"{REPO}/tests/editions/per-elisa.json", 'w'), separators=(',', ':'))
open(REPO + '/src/content/editions.ts', 'w', encoding='utf8').write(head + '\n'.join(out) + '\n];\n')
print('scritti', len(out), 'brani')
