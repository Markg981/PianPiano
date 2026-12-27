"""I brani d'autore del pacchetto base: da quale edizione Mutopia vengono e come si presentano nell'app.

Per ogni brano: `ly` è il file dentro la cartella `ftp/` del Mutopia Project; `first`/`last` scelgono le
battute (indici sulle stanghette dell'edizione, anacrusi = 0); `merge` toglie una stanghetta di
impaginazione; `form` sostituisce la forma ricavata da ritornelli e volte; `filter` alleggerisce le note
(solo per le versioni facilitate, dichiarate nel campo `arrangement`); `post` rifinisce il risultato.
"""
import mutopia as ed

B = 'BurgmullerJFF/O100/'
BURG = 'Friedrich Burgmüller'
BURG_LIC = 'Pubblico dominio: Burgmüller è morto nel 1874.'
BURG_SRC = lambda title, n: f'«{title}», n. {n} dei 25 Studi facili e progressivi op. 100. Edizione: Mutopia Project, dalla Collection Litolff (XIX secolo).'
TCH = 'Pëtr Il’ič Čajkovskij'
TCH_LIC = 'Pubblico dominio: Čajkovskij è morto nel 1893.'
TCH_SRC = lambda title, n: f'«{title}», n. {n} dell’Album per la gioventù op. 39 (1878). Edizione: Mutopia Project, da Schirmer (1904).'
BACH_LIC = 'Pubblico dominio: Bach è morto nel 1750.'
PETZ_LIC = 'Pubblico dominio: Petzold è morto nel 1733.'
AMB = 'Dal Quaderno per Anna Magdalena Bach (1725). Edizione: Mutopia Project, dalla Bach-Gesellschaft.'
MOZ_LIC = 'Pubblico dominio: Mozart è morto nel 1791.'
ARR = 'Il testo è quello dell’edizione di pubblico dominio del Mutopia Project, nota per nota, con le sue dita, le sue legature e la sua dinamica.'
ARR_GRACE = 'Il testo è quello dell’edizione di pubblico dominio del Mutopia Project, nota per nota; mancano solo le note di abbellimento, che qui non si scrivono.'

def elisa_end(spec, o):
    # chiusa: la battuta 8 (La minore) ripetuta in fondo, com'è l'ultima battuta del brano originale
    a, b = o['starts'][8], o['starts'][9]
    end = o['starts'][-1]
    for k in ('rh', 'lh'):
        ms = spec[k].split(' | '); ms.append(ms[8].replace('^pp ', '').replace('^p ', '')); spec[k] = ' | '.join(ms)
        o['ref'][k] += [[round(s - a + end, 6), d, p] for s, d, p in o['ref'][k] if a <= s < b]

PIECES = [
 # ---- livello 5: ritmo
 dict(id='innocenza', ly=B+'25EF-05/25EF-05.ly', time=(3,4), key=(-1,'major'), flats=True, tempo=84, level=6,
      title='Innocenza', author=BURG, license=BURG_LIC, source=BURG_SRC('Innocence', 5), arrangement=ARR,
      skills=['due-mani','semicrome','legato','tasti-neri','ritornelli'],
      description='Semicrome che scendono come gocce: quattro per battito, leggere e uguali. Studia prima le mani separate, poi lentamente insieme.'),
 dict(id='arabesca', ly=B+'25EF-02/25EF-02.ly', time=(2,4), key=(0,'minor'), tempo=92, level=7,
      title='Arabesca', author=BURG, license=BURG_LIC, source=BURG_SRC('L’Arabesque', 2), arrangement=ARR,
      skills=['due-mani','semicrome','minore','staccato','ritornelli'],
      description='Lo studio più amato di Burgmüller: cinque semicrome che corrono verso una croma staccata, sopra accordi corti. Prima la destra e poi la sinistra hanno la corsa.'),
 dict(id='the-entertainer', ly='JoplinS/entertainer/entertainer.ly', time=(2,4), key=(0,'major'), tempo=66, level=6, first=0, last=20,
      filter={'rh': [ed.top_only], 'lh': [ed.light_left]},
      title='The Entertainer (inizio)', author='Scott Joplin', license='Pubblico dominio: Joplin è morto nel 1917.',
      source='«The Entertainer. A Ragtime Two Step» (1902): introduzione e primo tema. Edizione: Mutopia Project, dalla prima edizione.',
      arrangement='Versione alleggerita scritta per PianPiano sull’edizione di pubblico dominio del Mutopia Project: la melodia senza i raddoppi d’ottava e l’accompagnamento con meno note. Nessuna nota è stata aggiunta o spostata.',
      skills=['due-mani','sincope','semicrome','tasti-neri','ritornelli'],
      description='Il ragtime più famoso: la destra arriva sempre un attimo prima o un attimo dopo il battito, mentre la sinistra tiene il passo. È la sincope: contala a voce alta prima di suonarla.'),
 dict(id='pastorale', ly=B+'25EF-03/25EF-03.ly', time=(6,8), key=(1,'major'), tempo=90, level=6,
      title='Pastorale', author=BURG, license=BURG_LIC, source=BURG_SRC('La Pastorale', 3), arrangement=ARR_GRACE,
      skills=['due-mani','sei-ottavi','legato','tasti-neri','dinamica','ritornelli'],
      description='Un canto di pastori in sei ottavi: due battiti larghi per battuta, ognuno di tre crome. La sinistra dondola, la destra canta.'),
 dict(id='corrente-limpida', ly=B+'25EF-07/25EF-07.ly', time=(4,4), key=(1,'major'), tempo=92, level=6, fine=8,
      title='La limpida corrente', author=BURG, license=BURG_LIC, source=BURG_SRC('Le Courant limpide', 7), arrangement=ARR,
      skills=['due-mani','terzine','due-voci','legato','tasti-neri','da-capo'],
      description='L’acqua che scorre in terzine: tre note per battito, sempre uguali. La prima di ogni terzina è la melodia e va tenuta. In fondo si torna da capo e ci si ferma al «Fine».'),
 # ---- livello 6: tonalità nuove
 dict(id='musette', ly='BachJS/BWVAnh126/anna-magdalena-22/anna-magdalena-22.ly', time=(2,4), key=(2,'major'), tempo=84, level=7,
      title='Musette in Re', author='Anonimo', license='Pubblico dominio: dal Quaderno per Anna Magdalena Bach del 1725.',
      source='Musette in Re maggiore BWV Anh. 126. ' + AMB, arrangement=ARR,
      skills=['due-mani','tasti-neri','salti','semicrome','ritornelli'],
      description='La musette è la cornamusa: la sinistra salta d’ottava sul Re come un bordone, la destra danza sopra. Due diesis in chiave, Fa e Do.'),
 dict(id='tenero-fiore', ly=B+'25EF-10/25EF-10.ly', time=(4,4), key=(2,'major'), tempo=96, level=6,
      title='Tenero fiore', author=BURG, license=BURG_LIC, source=BURG_SRC('Tendre fleur', 10), arrangement=ARR_GRACE,
      skills=['due-mani','tasti-neri','legato','dinamica','ritornelli'],
      description='Re maggiore, delicato: piccoli sospiri di due note legate, la seconda più leggera della prima.'),
 dict(id='soldatini-di-legno', ly='TchaikovskyPI/O39/05MarchOfTheWoodenSoldiers/05MarchOfTheWoodenSoldiers.ly', time=(2,4), key=(2,'major'), tempo=100, level=6,
      title='Marcia dei soldatini di legno', author=TCH, license=TCH_LIC, source=TCH_SRC('Marcia dei soldatini di legno', 5), arrangement=ARR,
      skills=['due-mani','punto-corto','staccato','accordi','tasti-neri'],
      description='Una marcia in miniatura: il ritmo «lungo-corto» della croma col punto e della semicroma, secco come un tamburo. Tutto leggero e staccato.'),
 dict(id='canzone-francese', ly='TchaikovskyPI/O39/16OldFrenchSong/16OldFrenchSong.ly', time=(2,4), pickup=0.5, key=(-2,'minor'), flats=True, tempo=63, level=5,
      title='Vecchia canzone francese', author=TCH, license=TCH_LIC, source=TCH_SRC('Vecchia canzone francese', 16), arrangement=ARR,
      skills=['due-mani','minore','legato','tasti-neri','levare','dinamica'],
      description='Una melodia malinconica in Sol minore, da cantare con la destra sopra un basso che cammina. Due bemolli in chiave, Si e Mi; il Fa diesis è la sensibile.'),
 dict(id='minuetto-sol-minore', ly='BachJS/BWVAnh115/anna-magdalena-05/anna-magdalena-05.ly', time=(3,4), key=(-2,'minor'), flats=True, tempo=100, level=5,
      title='Minuetto in Sol minore', author='Christian Petzold', license=PETZ_LIC,
      source='Minuetto in Sol minore BWV Anh. 115, il compagno del celebre Minuetto in Sol. ' + AMB, arrangement=ARR,
      skills=['due-mani','minore','tre-quarti','tasti-neri','ritornelli'],
      description='Il gemello in minore del Minuetto in Sol: stessa danza, colore più scuro. Le due parti si ripetono.'),
 # ---- livello 7: due voci e forma
 dict(id='minuetto-in-sol-completo', ly='BachJS/BWVAnh114/anna-magdalena-04/anna-magdalena-04.ly', time=(3,4), key=(1,'major'), tempo=104, level=5,
      title='Minuetto in Sol (completo)', author='Christian Petzold', license=PETZ_LIC,
      source='Minuetto in Sol maggiore BWV Anh. 114. ' + AMB, arrangement=ARR,
      skills=['due-mani','tre-quarti','crome','tasti-neri','ritornelli'],
      description='Il Minuetto tutto intero, con i suoi due ritornelli: ogni parte si suona due volte. Sullo spartito il cursore torna indietro insieme a te.'),
 dict(id='minuetto-k2', ly='MozartWA/KV2/menuet_k2/menuet_k2.ly', time=(3,4), key=(-1,'major'), flats=True, tempo=100, level=5,
      title='Minuetto in Fa (K. 2)', author='Wolfgang Amadeus Mozart', license=MOZ_LIC,
      source='Minuetto in Fa maggiore K. 2 (1762), scritto a sei anni. Edizione: Mutopia Project, da Breitkopf & Härtel.', arrangement=ARR,
      skills=['due-mani','tre-quarti','tasti-neri','legato','ritornelli'],
      description='Un minuetto scritto da Mozart bambino: frasi di due battute che si rispondono. La prima parte ha il ritornello.'),
 dict(id='preludio-in-do', ly='BachJS/BWV846/wtk1-prelude1/wtk1-prelude1.ly', time=(4,4), key=(0,'major'), tempo=56, level=6,
      title='Preludio in Do maggiore', author='Johann Sebastian Bach', license=BACH_LIC,
      source='Preludio n. 1 in Do maggiore BWV 846, dal Clavicembalo ben temperato, libro I (1722). Edizione: Mutopia Project.', arrangement=ARR,
      skills=['due-mani','semicrome','due-voci','legature','tasti-neri'],
      description='Un solo disegno ripetuto per trentacinque battute: la sinistra tiene due note, la destra ne aggiunge tre e le ripete. Cambia solo l’armonia, ed è tutta lì la musica. Tieni giù le due note della sinistra.'),
 dict(id='bourree-in-mi-minore', ly='BachJS/BWV996/bourree/bourree.ly', time=(2,2), pickup=1, key=(1,'minor'), tempo=100, level=6,
      title='Bourrée in Mi minore', author='Johann Sebastian Bach', license=BACH_LIC,
      source='Bourrée dalla Suite in Mi minore BWV 996, scritta per liuto. Edizione: Mutopia Project.', arrangement=ARR,
      skills=['due-mani','due-voci','minore','levare','tasti-neri','ritornelli'],
      description='Due voci che camminano insieme, nota contro nota: nessuna accompagna, tutte e due cantano. Ogni parte comincia in levare e si ripete.'),
 dict(id='candore', ly=B+'25EF-01/25EF-01.ly', time=(4,4), key=(0,'major'), tempo=100, level=6,
      title='Candore', author=BURG, license=BURG_LIC, source=BURG_SRC('La Candeur', 1), arrangement=ARR,
      skills=['due-mani','legato','dinamica','crome','accordi','ritornelli'],
      description='Crome legate che scendono a onde, con i loro piano, crescendo e diminuendo scritti sotto: è il brano per imparare a seguire la dinamica.'),
 dict(id='per-elisa-prima-parte', ly='BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly', time=(3,8), pickup=0.5, key=(0,'minor'), tempo=46, level=6, first=0, last=24, merge=[10],
      form={'repeat': [[0, 8], [10, 23]], 'endings': [{'first': [8, 8], 'second': [9, 9]}, {'first': [23, 23], 'second': [24, 24]}]}, post=elisa_end,
      title='Per Elisa (prima parte)', author='Ludwig van Beethoven', license='Pubblico dominio: Beethoven è morto nel 1827.',
      source='«Für Elise», bagatella in La minore WoO 59 (1810): le prime due parti, con i loro ritornelli. Edizione: Mutopia Project, da Breitkopf & Härtel (1888).',
      arrangement='Il testo è quello dell’edizione di pubblico dominio del Mutopia Project, nota per nota; in fondo, per chiudere, torna la battuta di La minore con cui finisce anche l’originale.',
      skills=['due-mani','minore','semicrome','tasti-neri','levare','ritornelli'],
      description='Il tema e la sua risposta in Do maggiore, con prima e seconda volta: la prima volta torni indietro, la seconda prosegui. Il metronomo batte le crome: tre per battuta.'),
 # ---- livello 8: velocità e stile
 dict(id='sonatina-clementi', ly='ClementiM/O36/sonatina-1/sonatina-1.ly', time=(2,2), key=(0,'major'), tempo=100, level=6,
      title='Sonatina in Do (primo tempo)', author='Muzio Clementi', license='Pubblico dominio: Clementi è morto nel 1832.',
      source='Sonatina in Do maggiore op. 36 n. 1 (1797), primo tempo. Edizione: Mutopia Project, da Schirmer (1893).', arrangement=ARR,
      skills=['due-mani','scale','crome','tasti-neri','salti','ritornelli'],
      description='La prima sonatina di ogni pianista: un tema che sale sull’accordo di Do, scale che corrono, e le due parti con il ritornello. Il metronomo batte le minime: due per battuta.'),
 dict(id='marcia-alla-turca', ly='MozartWA/KV331/KV331_3_RondoAllaTurca/KV331_3_RondoAllaTurca-lys/KV331_3_RondoAllaTurca.ly', time=(2,4), pickup=1, key=(0,'minor'), tempo=76, level=7, first=0, last=25,
      title='Marcia alla turca (inizio)', author='Wolfgang Amadeus Mozart', license=MOZ_LIC,
      source='«Alla turca», rondò dalla Sonata in La maggiore K. 331: le prime due parti. Edizione: Mutopia Project.', arrangement=ARR_GRACE,
      skills=['due-mani','semicrome','minore','staccato','levare','ritornelli'],
      description='Quattro semicrome che girano attorno a una nota e scattano in alto: il tema che tutti riconoscono. La sinistra batte crome staccate, come un tamburo.'),
 dict(id='ballata', ly=B+'25EF-15/25EF-15.ly', time=(3,8), key=(-3,'minor'), flats=True, tempo=63, level=8,
      title='Ballata', author=BURG, license=BURG_LIC, source=BURG_SRC('Ballade', 15), arrangement=ARR,
      skills=['due-mani','semicrome','minore','staccato','tasti-neri','ritornelli'],
      description='Un racconto misterioso in Do minore, con tre bemolli in chiave: accordi staccati e sussurrati, poi la sinistra che corre in semicrome. Al centro si apre una melodia serena in Do maggiore.'),
]
