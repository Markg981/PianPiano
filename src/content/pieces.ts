import type { PieceSpec } from './dsl';

/**
 * Sorgenti dei brani del pacchetto base. Da qui `npm run content:build` genera i file
 * MusicXML e il manifesto in `src/content/packs/base/`: l'app legge solo quelli,
 * passando dallo stesso importatore usato per i file dell'utente.
 *
 * Regole di provenienza: solo studi originali scritti per questa app oppure melodie
 * di pubblico dominio in un arrangiamento elementare scritto per questa app.
 * Nessuna edizione commerciale è stata copiata.
 */
export interface PieceSource {
  id: string;
  /** 1 = primissimi passi … 5 = fine del percorso base. */
  level: 1 | 2 | 3 | 4 | 5;
  skills: string[];
  /** Autore della melodia o "Piano Percorso" per gli studi originali. */
  author: string;
  /** Da dove viene la melodia. */
  source: string;
  /** Licenza o motivo del pubblico dominio. */
  license: string;
  /** Chi ha scritto questa versione. */
  arrangement: string;
  description: string;
  spec: PieceSpec;
}

const ORIGINAL_AUTHOR = 'Piano Percorso';
const ORIGINAL_SOURCE = 'Studio originale scritto per questa app.';
const ORIGINAL_LICENSE = 'Originale del progetto, messo a disposizione con licenza CC0 1.0.';
const ORIGINAL_ARR = 'Composizione originale di Piano Percorso.';
const OWN_ARR = 'Arrangiamento elementare scritto per Piano Percorso a partire dalla sola melodia tradizionale; nessuna edizione moderna è stata copiata.';

export const PIECE_SOURCES: PieceSource[] = [
  {
    id: 'studio-prova',
    level: 1,
    skills: ['ribattuti', 'pause', 'accordi', 'legature'],
    author: ORIGINAL_AUTHOR,
    source: ORIGINAL_SOURCE,
    license: ORIGINAL_LICENSE,
    arrangement: ORIGINAL_ARR,
    description: 'Il brano di prova dell\'app: in otto battute contiene una pausa, una nota ribattuta, un accordo e una legatura di valore.',
    spec: {
      title: 'Studio di prova: pausa, ribattuto e accordo',
      composer: ORIGINAL_AUTHOR,
      tempo: 66,
      rh: 'C4@1:q C4:q E4@3:q r:q | C4+E4+G4:h D4@2:q E4:q | G4@5:w~ | G4:h r:h | E4:q E4:q C4:q r:q | C4+E4:h D4:q D4:q | C4+E4+G4:w | C4:h r:h',
    },
  },
  {
    id: 'tre-note',
    level: 1,
    skills: ['note-vicine', 'ribattuti', 'pause'],
    author: ORIGINAL_AUTHOR,
    source: ORIGINAL_SOURCE,
    license: ORIGINAL_LICENSE,
    arrangement: ORIGINAL_ARR,
    description: 'Solo Do, Re e Mi con le prime tre dita della mano destra.',
    spec: {
      title: 'Tre note',
      composer: ORIGINAL_AUTHOR,
      tempo: 72,
      rh: 'C4@1:q D4@2:q E4@3:q r:q | E4:q D4:q C4:h | C4:q C4:q D4:q D4:q | E4:h r:h | E4:q D4:q C4:q D4:q | E4:q E4:q E4:h | D4:q D4:q E4:q D4:q | C4:w',
    },
  },
  {
    id: 'cinque-dita',
    level: 1,
    skills: ['note-vicine', 'pause'],
    author: ORIGINAL_AUTHOR,
    source: ORIGINAL_SOURCE,
    license: ORIGINAL_LICENSE,
    arrangement: ORIGINAL_ARR,
    description: 'La mano destra resta ferma su Do–Sol: un dito per tasto.',
    spec: {
      title: 'Cinque dita',
      composer: ORIGINAL_AUTHOR,
      tempo: 76,
      rh: 'C4@1:q D4@2:q E4@3:q F4@4:q | G4@5:h G4:h | F4:q E4:q D4:q C4:q | E4:h r:h | C4:q E4:q G4:q E4:q | F4:q D4:q F4:h | G4:q F4:q E4:q D4:q | C4:w',
    },
  },
  {
    id: 'passi-sinistra',
    level: 2,
    skills: ['mano-sinistra', 'note-vicine', 'pause'],
    author: ORIGINAL_AUTHOR,
    source: ORIGINAL_SOURCE,
    license: ORIGINAL_LICENSE,
    arrangement: ORIGINAL_ARR,
    description: 'Lo stesso lavoro delle cinque dita, affidato alla mano sinistra in chiave di basso.',
    spec: {
      title: 'Passi della sinistra',
      composer: ORIGINAL_AUTHOR,
      tempo: 72,
      lh: 'C3@5:q D3@4:q E3@3:q F3@2:q | G3@1:h r:h | G3:q F3:q E3:q D3:q | C3:h r:h | C3:q E3:q G3:h | F3:q D3:q C3:h | G3:q G3:q F3:q D3:q | C3:w',
    },
  },
  {
    id: 'battiti-silenzi',
    level: 2,
    skills: ['pause', 'crome', 'punto', 'ribattuti'],
    author: ORIGINAL_AUTHOR,
    source: ORIGINAL_SOURCE,
    license: ORIGINAL_LICENSE,
    arrangement: ORIGINAL_ARR,
    description: 'Poche note e molto ritmo: semiminime, crome, una minima col punto e pause da contare.',
    spec: {
      title: 'Battiti e silenzi',
      composer: ORIGINAL_AUTHOR,
      tempo: 72,
      rh: 'C4:q r:q C4:q r:q | E4:h r:h | G4:e G4:e G4:q r:q E4:q | C4:h. r:q | E4:e E4:e E4:q G4:q r:q | D4:q r:q D4:e D4:e D4:q | E4:q C4:q r:q E4:q | C4:w',
    },
  },
  {
    id: 'hot-cross-buns',
    level: 1,
    skills: ['note-vicine', 'ribattuti', 'crome'],
    author: 'Tradizionale inglese',
    source: 'Canto di strada inglese del Settecento ("Hot Cross Buns"), tramandato oralmente.',
    license: 'Pubblico dominio: melodia tradizionale anonima, stampata già nel XVIII secolo.',
    arrangement: OWN_ARR,
    description: 'Tre note che scendono: il primo brano vero per molte persone.',
    spec: {
      title: 'Hot Cross Buns',
      composer: 'Tradizionale inglese',
      tempo: 80,
      rh: 'E4@3:q D4@2:q C4@1:h | E4:q D4:q C4:h | C4:e C4:e C4:e C4:e D4:e D4:e D4:e D4:e | E4:q D4:q C4:h',
    },
  },
  {
    id: 'mary-lamb',
    level: 2,
    skills: ['note-vicine', 'ribattuti'],
    author: 'Tradizionale americana',
    source: 'Canzone per bambini statunitense dell\'Ottocento ("Mary Had a Little Lamb"), versi di Sarah Josepha Hale (1830).',
    license: 'Pubblico dominio: melodia e versi pubblicati nella prima metà dell\'Ottocento.',
    arrangement: OWN_ARR,
    description: 'Do, Re, Mi e un salto al Sol, con molte note ribattute.',
    spec: {
      title: 'Mary aveva un agnellino',
      composer: 'Tradizionale americana',
      tempo: 84,
      rh: 'E4@3:q D4@2:q C4@1:q D4:q | E4:q E4:q E4:h | D4:q D4:q D4:h | E4:q G4@5:q G4:h | E4:q D4:q C4:q D4:q | E4:q E4:q E4:q E4:q | D4:q D4:q E4:q D4:q | C4:w',
    },
  },
  {
    id: 'fra-martino',
    level: 3,
    skills: ['crome', 'note-vicine', 'salti'],
    author: 'Tradizionale francese',
    source: 'Canone popolare francese ("Frère Jacques"), attestato nel Settecento.',
    license: 'Pubblico dominio: melodia tradizionale anonima del XVIII secolo.',
    arrangement: OWN_ARR,
    description: 'Mano destra sola, con crome e un salto sotto il Do centrale.',
    spec: {
      title: 'Fra Martino',
      composer: 'Tradizionale francese',
      tempo: 88,
      rh: 'C4:q D4:q E4:q C4:q | C4:q D4:q E4:q C4:q | E4:q F4:q G4:h | E4:q F4:q G4:h | G4:e A4:e G4:e F4:e E4:q C4:q | G4:e A4:e G4:e F4:e E4:q C4:q | C4:q G3:q C4:h | C4:q G3:q C4:h',
    },
  },
  {
    id: 'due-mani-a-turno',
    level: 3,
    skills: ['due-mani', 'pause', 'note-vicine'],
    author: ORIGINAL_AUTHOR,
    source: ORIGINAL_SOURCE,
    license: ORIGINAL_LICENSE,
    arrangement: ORIGINAL_ARR,
    description: 'Prima una mano e poi l\'altra, e solo alla fine tutte e due insieme.',
    spec: {
      title: 'Due mani, a turno',
      composer: ORIGINAL_AUTHOR,
      tempo: 69,
      rh: 'C4@1:q D4:q E4:h | r:w | E4@3:q F4:q G4:h | r:w | G4@5:q F4:q E4:q D4:q | C4:h E4:h | D4:q E4:q D4:h | C4:w',
      lh: 'r:w | C3@5:q D3:q E3:h | r:w | G3@1:q F3:q E3:h | C3:w | C3:h G3:h | G3:w | C3:w',
    },
  },
  {
    id: 'au-clair-de-la-lune',
    level: 3,
    skills: ['due-mani', 'ribattuti'],
    author: 'Tradizionale francese',
    source: 'Canzone popolare francese del Settecento ("Au clair de la lune").',
    license: 'Pubblico dominio: melodia tradizionale anonima del XVIII secolo.',
    arrangement: OWN_ARR,
    description: 'Melodia a destra, note lunghe a sinistra: Do e Sol.',
    spec: {
      title: 'Au clair de la lune',
      composer: 'Tradizionale francese',
      tempo: 80,
      rh: 'C4@1:q C4:q C4:q D4:q | E4@3:h D4:h | C4:q E4:q D4:q D4:q | C4:w | C4:q C4:q C4:q D4:q | E4:h D4:h | C4:q E4:q D4:q D4:q | C4:w',
      lh: 'C3@5:w | C3:h G3@1:h | C3:h G3:h | C3:w | C3:w | C3:h G3:h | C3:h G3:h | C3:w',
    },
  },
  {
    id: 'inno-alla-gioia',
    level: 4,
    skills: ['due-mani', 'punto', 'note-vicine'],
    author: 'Ludwig van Beethoven',
    source: 'Tema del finale della Sinfonia n. 9 op. 125 (1824).',
    license: 'Pubblico dominio: l\'autore è morto nel 1827.',
    arrangement: 'Riduzione elementare in Do maggiore scritta per Piano Percorso dal solo tema; nessuna edizione moderna è stata copiata.',
    description: 'Il tema dell\'Inno alla gioia nella posizione delle cinque dita, con il basso su Do e Sol.',
    spec: {
      title: 'Inno alla gioia',
      composer: 'Ludwig van Beethoven',
      tempo: 92,
      rh: 'E4@3:q E4:q F4:q G4:q | G4:q F4:q E4:q D4:q | C4@1:q C4:q D4:q E4:q | E4:q. D4:e D4:h | E4:q E4:q F4:q G4:q | G4:q F4:q E4:q D4:q | C4:q C4:q D4:q E4:q | D4:q. C4:e C4:h',
      lh: 'C3@5:w | G3@1:w | C3:w | G3:w | C3:w | G3:w | C3:w | G3:h C3:h',
    },
  },
  {
    id: 'ah-vous-dirai-je',
    level: 4,
    skills: ['due-mani', 'ribattuti', 'salti'],
    author: 'Tradizionale francese',
    source: 'Melodia francese "Ah! vous dirai-je, maman", pubblicata nel 1761 (nota anche come "Brilla brilla la stellina").',
    license: 'Pubblico dominio: melodia anonima del XVIII secolo.',
    arrangement: OWN_ARR,
    description: 'Dodici battute con un salto di quinta in apertura e un basso che cambia a metà battuta.',
    spec: {
      title: 'Brilla brilla la stellina',
      composer: 'Tradizionale francese',
      tempo: 88,
      rh: 'C4:q C4:q G4:q G4:q | A4:q A4:q G4:h | F4:q F4:q E4:q E4:q | D4:q D4:q C4:h | G4:q G4:q F4:q F4:q | E4:q E4:q D4:h | G4:q G4:q F4:q F4:q | E4:q E4:q D4:h | C4:q C4:q G4:q G4:q | A4:q A4:q G4:h | F4:q F4:q E4:q E4:q | D4:q D4:q C4:h',
      lh: 'C3:w | F3:h C3:h | F3:h C3:h | G3:h C3:h | C3:h F3:h | C3:h G3:h | C3:h F3:h | C3:h G3:h | C3:w | F3:h C3:h | F3:h C3:h | G3:h C3:h',
    },
  },
  {
    id: 'primi-accordi',
    level: 4,
    skills: ['accordi', 'due-mani'],
    author: ORIGINAL_AUTHOR,
    source: ORIGINAL_SOURCE,
    license: ORIGINAL_LICENSE,
    arrangement: ORIGINAL_ARR,
    description: 'La sinistra tiene tre accordi (Do, Fa, Sol) mentre la destra canta.',
    spec: {
      title: 'Primi accordi',
      composer: ORIGINAL_AUTHOR,
      tempo: 72,
      rh: 'E4:q E4:q G4:h | F4:q F4:q A4:h | D4:q D4:q G4:h | E4:q D4:q C4:h | G4:q E4:q G4:h | A4:q F4:q A4:h | G4:q F4:q E4:q D4:q | C4:w',
      lh: 'C3+E3+G3:w | C3+F3+A3:w | B2+D3+G3:w | C3+E3+G3:w | C3+E3+G3:w | C3+F3+A3:w | B2+D3+G3:w | C3+E3+G3:w',
    },
  },
  {
    id: 'jingle-bells',
    level: 5,
    skills: ['accordi', 'due-mani', 'punto', 'crome', 'ribattuti'],
    author: 'James Lord Pierpont',
    source: 'Ritornello di "The One Horse Open Sleigh" (1857), oggi noto come "Jingle Bells".',
    license: 'Pubblico dominio: pubblicato nel 1857, l\'autore è morto nel 1893.',
    arrangement: 'Arrangiamento elementare del solo ritornello scritto per Piano Percorso; nessuna edizione moderna è stata copiata.',
    description: 'Il ritornello con accordi tenuti alla sinistra: sedici battute per chiudere il percorso base.',
    spec: {
      title: 'Jingle Bells (ritornello)',
      composer: 'James Lord Pierpont',
      tempo: 96,
      rh: 'E4:q E4:q E4:h | E4:q E4:q E4:h | E4:q G4:q C4:q. D4:e | E4:w | F4:q F4:q F4:q. F4:e | F4:q E4:q E4:q E4:e E4:e | E4:q D4:q D4:q E4:q | D4:h G4:h | E4:q E4:q E4:h | E4:q E4:q E4:h | E4:q G4:q C4:q. D4:e | E4:w | F4:q F4:q F4:q. F4:e | F4:q E4:q E4:q E4:e E4:e | G4:q G4:q F4:q D4:q | C4:w',
      lh: 'C3+E3+G3:w | C3+E3+G3:w | C3+E3+G3:w | C3+E3+G3:w | C3+F3+A3:w | C3+E3+G3:w | B2+D3+G3:w | B2+D3+G3:w | C3+E3+G3:w | C3+E3+G3:w | C3+E3+G3:w | C3+E3+G3:w | C3+F3+A3:w | C3+E3+G3:w | B2+D3+G3:w | C3+E3+G3:w',
    },
  },
];
