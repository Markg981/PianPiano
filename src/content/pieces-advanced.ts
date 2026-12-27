import type { PieceSource } from './pieces';
import { ORIGINAL_ARR, ORIGINAL_AUTHOR, ORIGINAL_LICENSE, ORIGINAL_SOURCE } from './provenance';

/**
 * Studi originali per la seconda metà del corso (livelli 5–8). Ognuno accompagna una lezione:
 * mette in un piccolo brano la cosa appena imparata, prima di incontrarla nei brani d'autore.
 * Sono scritti per questa app e messi a disposizione con licenza CC0, come gli altri originali.
 */
const original = { author: ORIGINAL_AUTHOR, source: ORIGINAL_SOURCE, license: ORIGINAL_LICENSE, arrangement: ORIGINAL_ARR };

export const ADVANCED_PIECES: PieceSource[] = [
  {
    id: 'il-mulino',
    level: 5,
    skills: ['due-mani', 'semicrome', 'accordi'],
    ...original,
    description:
      'Semicrome che girano come la ruota di un mulino: prima le suona la destra sopra due accordi, poi passano alla sinistra. Quattro note per battito, uguali e leggere.',
    spec: {
      title: 'Il mulino',
      composer: ORIGINAL_AUTHOR,
      tempo: 60,
      rh: 'C4@1:s D4:s E4:s D4:s C4:s D4:s E4:s D4:s E4@3:s F4:s G4:s F4:s E4:q | D4@2:s E4:s F4:s E4:s D4:s E4:s F4:s E4:s D4@2:s E4:s F4:s G4:s F4:q | E4@3:s F4:s G4:s F4:s E4:s F4:s G4:s F4:s E4@3:s D4:s C4:s D4:s E4:q | F4@4:s E4:s D4:s E4:s F4:s E4:s D4:s E4:s C4@1:h | E4@3+G4@5:w | D4@2+F4@4:w | E4+G4:w | D4+F4:h C4@1+E4@3:h',
      lh: 'C3@5+E3@3+G3@1:w | B2@5+F3@2+G3@1:w | C3+E3+G3:w | B2+F3+G3:h C3+E3+G3:h | C3@5:s D3:s E3:s D3:s C3:s D3:s E3:s D3:s E3@3:s F3:s G3:s F3:s E3:q | D3@4:s E3:s F3:s E3:s D3:s E3:s F3:s E3:s D3@4:s E3:s F3:s G3:s F3:q | E3@3:s F3:s G3:s F3:s E3:s F3:s G3:s F3:s E3@3:s D3:s C3:s D3:s E3:q | F3@2:s E3:s D3:s E3:s F3:s E3:s D3:s E3:s C3@5:h',
    },
  },
  {
    id: 'marcia-col-punto',
    level: 4,
    skills: ['due-mani', 'punto-corto'],
    ...original,
    description:
      'Una marcetta tutta sul ritmo puntato, lunga e corta: la destra saltella, la sinistra segna il passo a ogni battito. A metà la mano destra sale nella posizione di Sol.',
    spec: {
      title: 'Marcia col punto',
      composer: ORIGINAL_AUTHOR,
      tempo: 76,
      rh: 'C4@1:e. C4:s E4@3:q G4@5:e. G4:s E4@3:q | F4@4:e. E4:s D4@2:q G4@5:h | C4@1:e. C4:s E4@3:q G4@5:e. G4:s E4@3:q | D4@2:e. E4:s F4:e. D4:s C4@1:h | G4@1:e. A4:s B4@3:q D5@5:e. B4@3:s G4@1:q | A4@2:e. B4:s C5@4:q B4@3:h | G4@5:e. F4:s E4@3:q F4@4:e. E4:s D4@2:q | C4@1:e. E4@3:s G4@5:q C4@1:h',
      lh: 'C3@5:q G3@1:q C3:q G3:q | B2@5:q G3@1:q B2:q G3:q | C3@5:q G3@1:q C3:q G3:q | B2@5:q G3@1:q C3@5:h | G2@5:q D3@1:q G2:q D3:q | G2:q D3:q G2:q D3:q | C3@5:q G3@1:q B2@5:q G3@1:q | C3@5:q G3@1:q C3@5:h',
    },
  },
  {
    id: 'giga-del-sabato',
    level: 4,
    skills: ['due-mani', 'sei-ottavi', 'crome'],
    ...original,
    description:
      'Una danza in sei ottavi: due battiti per battuta, tre crome per battito. La sinistra suona una nota per battito e tiene il dondolio.',
    spec: {
      title: 'Giga del sabato',
      composer: ORIGINAL_AUTHOR,
      tempo: 84,
      time: [6, 8],
      rh: 'E4@3:e C4@1:e E4@3:e G4@5:q E4@3:e | F4@4:e D4@2:e F4@4:e E4@3:q. | E4@3:e C4@1:e E4@3:e G4@5:q E4@3:e | D4@2:e E4:e F4:e D4@2:q. | G4@5:e F4:e E4:e D4@2:q G4@5:e | F4@4:e E4:e D4:e C4@1:q. | E4@3:e C4@1:e E4@3:e G4@5:e F4:e E4:e | D4@2:q E4@3:e C4@1:q.',
      lh: 'C3@5:q. G3@1:q. | G3@1:q. C3@5:q. | C3@5:q. G3@1:q. | F3@2:q. G3@1:q. | C3@5:q. G3@1:q. | F3@2:q. C3@5:q. | C3@5:q. E3@3:q. | G3@1:q. C3@5:q.',
    },
  },
  {
    id: 'terzine-in-barca',
    level: 5,
    skills: ['due-mani', 'terzine'],
    ...original,
    description:
      'La destra scioglie gli accordi di Do, Fa e Sol in terzine, come piccole onde sotto la barca; la sinistra tiene due note lunghe per battuta. Tre note uguali in ogni battito.',
    spec: {
      title: 'Terzine in barca',
      composer: ORIGINAL_AUTHOR,
      tempo: 60,
      rh: 'C4@1:et E4@3:et G4@5:et C4:et E4:et G4:et C4:et E4:et G4:et E4@3:q | C4@1:et F4@3:et A4@5:et C4:et F4:et A4:et C4:et F4:et A4:et F4@3:q | B3@1:et D4@2:et G4@5:et B3:et D4:et G4:et B3:et D4:et G4:et D4@2:q | C4@1:et E4@3:et G4@5:et C4:et E4:et G4:et E4@3:h | G4@5:et E4@3:et C4@1:et G4:et E4:et C4:et G4:et E4:et C4:et E4@3:q | A4@5:et F4@3:et C4@1:et A4:et F4:et C4:et A4:et F4:et C4:et F4@3:q | G4@5:et F4@4:et B3@1:et G4:et F4:et B3:et G4:et F4:et B3:et D4@2:q | C4@1:et E4@3:et G4@5:et E4@3:et G4@5:et E4@3:et C4@1:h',
      lh: 'C3@5:h G3@1:h | F3@2:h C3@5:h | G3@1:h D3@4:h | C3@5:w | C3@5:h G3@1:h | F3@2:h C3@5:h | G3@1:h D3@4:h | C3@5:w',
    },
  },
  {
    id: 'girotondo-in-re',
    level: 4,
    skills: ['due-mani', 'tasti-neri', 'crome'],
    ...original,
    description:
      'Una melodia da girotondo dentro le cinque dita di Re: il dito medio sta sempre sul Fa diesis. La sinistra accompagna con Re, Sol e La.',
    spec: {
      title: 'Girotondo in Re',
      composer: ORIGINAL_AUTHOR,
      tempo: 84,
      key: { fifths: 2 },
      rh: 'D4@1:q F#4@3:q A4@5:q F#4:q | G4@4:e F#4:e E4:e F#4:e G4:q E4@2:q | D4@1:q F#4@3:q A4@5:q F#4:q | G4@4:e F#4:e E4:e D4:e E4@2:h | A4@5:q A4:q G4:e F#4:e E4:q | G4@4:q G4:q F#4:e E4:e D4:q | E4@2:e F#4:e G4:e A4:e F#4@3:q D4@1:q | E4@2:q E4:q D4@1:h',
      lh: 'D3@5:w | A3@1:w | D3@5:w | G3@2:h A3@1:h | D3@5:h A3@1:h | G3@2:h D3@5:h | A3@1:h D3@5:h | A3@1:h D3@5:h',
    },
  },
  {
    id: 'canzone-in-si-bemolle',
    level: 4,
    skills: ['due-mani', 'tasti-neri', 'accordi', 'legato'],
    ...original,
    description:
      'Una melodia tranquilla in Si bemolle maggiore: il pollice destro sta sul Fa e sul Do, mai sui tasti neri. La sinistra accompagna con i tre accordi della tonalità, vicini tra loro.',
    spec: {
      title: 'Canzone in Si bemolle',
      composer: ORIGINAL_AUTHOR,
      tempo: 72,
      key: { fifths: -2 },
      rh: '(F4@1:q G4:q A4:q Bb4@4:q | C5@5:h A4@3:h) | (Bb4@4:q A4:q G4:q A4@3:q | F4@1:w) | (D4@2:q Eb4@3:q F4@1:q G4@2:q | A4@3:h Bb4@4:h) | (C5@5:q A4@3:q Bb4@4:q A4@3:q | Bb4@4:w)',
      lh: 'Bb2@5+D3@3+F3@1:w | A2@5+Eb3@2+F3@1:w | Bb2+D3+F3:h A2+Eb3+F3:h | Bb2+D3+F3:w | Bb2+D3+F3:w | A2+Eb3+F3:h Bb2+D3+F3:h | A2+Eb3+F3:w | Bb2+D3+F3:w',
    },
  },
  {
    id: 'danza-antica',
    level: 4,
    skills: ['due-mani', 'minore', 'tre-quarti', 'accordi', 'tasti-neri', 'punto'],
    ...original,
    description:
      'Una danza lenta in Re minore, in tre. La seconda parte si schiarisce in Fa maggiore e poi torna a casa: ascolta il Do diesis, la sensibile, nelle ultime battute.',
    spec: {
      title: 'Danza antica',
      composer: ORIGINAL_AUTHOR,
      tempo: 92,
      time: [3, 4],
      key: { fifths: -1, mode: 'minor' },
      rh: '(A4@5:q. G4:e F4:q | E4@2:h.) | (F4@3:q. E4:e D4:q | E4@2:h.) | (A4@5:q. G4:e F4:q | E4@2:h F4@3:q) | (E4@3:q D4@2:q C#4@1:q | D4@2:h.) | (F4@1:q A4@3:q C5@5:q | Bb4@4:h A4@3:q) | (G4@2:q Bb4@4:q A4@3:q | G4@2:h.) | (A4@5:q. G4:e F4:q | E4@2:h F4@3:q) | (E4@3:q D4@2:q C#4@1:q | D4@2:h.)',
      lh: 'D3@5+F3@3+A3@1:h. | C#3@5+G3@2+A3@1:h. | D3+F3+A3:h. | C#3+G3+A3:h. | D3+F3+A3:h. | C#3+G3+A3:h D3+F3+A3:q | E3@3+A3@1:h. | D3@5+F3@3+A3@1:h. | C3@5+F3@2+A3@1:h. | C3@5+E3@3+Bb3@1:h C3@5+F3@2+A3@1:q | C3@5+E3@3+G3@1:h. | C3+E3+G3:h. | D3@5+F3@3+A3@1:h. | C#3@5+G3@2+A3@1:h D3@5+F3@3+A3@1:q | E3@3+A3@1:h. | D3@5+F3@3+A3@1:h.',
    },
  },
  {
    id: 'corale-delle-cadenze',
    level: 5,
    skills: ['due-mani', 'accordi', 'rivolti'],
    ...original,
    description:
      'Un corale fatto di cadenze: primo, quarto, quinto e primo grado in Do, poi in Sol, poi in Fa, e ritorno a casa. La destra suona gli accordi vicini, la sinistra il basso.',
    spec: {
      title: 'Corale delle cadenze',
      composer: ORIGINAL_AUTHOR,
      tempo: 60,
      rh: 'C4@1+E4@3+G4@5:h C4@1+F4@3+A4@5:h | B3@1+F4@4+G4@5:h C4@1+E4@3+G4@5:h | G4@1+B4@3+D5@5:h G4@1+C5@3+E5@5:h | F#4@1+C5@4+D5@5:h G4@1+B4@3+D5@5:h | F4@1+A4@3+C5@5:h F4@1+Bb4@3+D5@5:h | E4@1+Bb4@4+C5@5:h F4@1+A4@3+C5@5:h | C4@1+F4@3+A4@5:h B3@1+F4@4+G4@5:h | C4@1+E4@3+G4@5:w',
      lh: 'C3@5:h F3@2:h | G3@1:h C3@5:h | G3@5:h C4@2:h | D4@1:h G3@5:h | F3@5:h Bb3@2:h | C4@1:h F3@5:h | F3@2:h G3@1:h | C3@5:w',
    },
  },
  {
    id: 'dialogo',
    level: 4,
    skills: ['due-mani', 'mani-indipendenti', 'legato', 'staccato', 'crome'],
    ...original,
    description:
      'Due personaggi che si parlano. Nella prima metà la destra canta legato e la sinistra pizzica note corte; nella seconda si scambiano le parti. Studia le mani separate finché ognuna va da sola.',
    spec: {
      title: 'Dialogo',
      composer: ORIGINAL_AUTHOR,
      tempo: 72,
      rh: '(G4@5:q E4@3:q F4@4:e E4:e D4:q | E4@3:h C4@1:h) | (D4@2:e E4:e F4:q E4:e F4:e G4@5:q | E4@3:h D4@2:h) | (G4@5:q E4@3:q F4@4:e E4:e D4:q | E4@3:h C4@1:h) | (F4@4:e E4:e D4@2:q E4@3:e F4@4:e D4@2:q | C4@1:w) | E4@3:q! G4@5:q! E4:q! G4:q! | D4@2:q! F4@4:q! D4@2:q! G4@5:q! | F4@4:q! D4@2:q! G4@5:q! D4@2:q! | D4@2:q! D4:q! C4@1:q! G4@5:q! | E4@3:q! G4@5:q! E4:q! G4:q! | D4@2:q! F4@4:q! D4@2:q! G4@5:q! | D4@2:q! F4@4:q! G4@5:q! F4@4:q! | E4@3:q! G4@5:q! C4@1+E4@3:h',
      lh: 'C3@5:q! G3@1:q! B2@5:q! G3@1:q! | C3@5:q! G3@1:q! E3@3:q! G3@1:q! | B2@5:q! G3@1:q! B2:q! G3:q! | C3@5:q! G3@1:q! B2@5:q! G3@1:q! | C3@5:q! G3@1:q! B2@5:q! G3@1:q! | C3@5:q! G3@1:q! E3@3:q! G3@1:q! | B2@5:q! G3@1:q! C3@5:q! G3@1:q! | C3@5:q! G3@1:q! C3@5:h | (C3@5:q E3@3:q G3@1:e F3:e E3:q | F3@2:e E3:e D3@4:q G3@1:h) | (D3@4:e E3:e F3@2:q E3:e F3:e G3@1:q | F3@2:h E3@3:h) | (C3@5:q E3@3:q G3@1:e F3:e E3:q | F3@2:e E3:e D3@4:q G3@1:h) | (F3@2:e E3:e D3@4:q E3@3:q G3@1:q | C3@5:w)',
    },
  },
  {
    id: 'piccolo-canone',
    level: 4,
    skills: ['due-mani', 'due-voci', 'mani-indipendenti'],
    ...original,
    description:
      'Un canone: la sinistra ripete tutto quello che suona la destra, una battuta dopo e un’ottava sotto. Ogni mano resta ferma sulle sue cinque dita; l’orecchio segue due voci.',
    spec: {
      title: 'Piccolo canone',
      composer: ORIGINAL_AUTHOR,
      tempo: 76,
      rh: 'C4@1:h E4@3:h | G4@5:q F4:q E4:q D4:q | E4@3:h C4@1:h | C4@1:q D4:q E4:q F4:q | E4@3:q F4:q G4@5:h | C4@1:e E4@3:e D4@2:e F4@4:e E4@3:h | E4@3:q F4:q G4@5:q E4@3:q | C4@1:q D4:q E4:q C4:q | E4@3:q D4:q C4@1:h~ | C4:w',
      lh: 'r:w | C3@5:h E3@3:h | G3@1:q F3:q E3:q D3:q | E3@3:h C3@5:h | C3@5:q D3:q E3:q F3:q | E3@3:q F3:q G3@1:h | C3@5:e E3@3:e D3@4:e F3@2:e E3@3:h | E3@3:q F3:q G3@1:q E3@3:q | C3@5:q D3:q E3:q C3:q | E3@3:q D3:q C3@5:h',
    },
  },
  {
    id: 'minuetto-e-trio',
    level: 4,
    skills: ['due-mani', 'tre-quarti', 'ritornelli', 'da-capo', 'minore'],
    ...original,
    description:
      'Un minuetto in Do con il suo trio in La minore. Il minuetto si suona due volte per il ritornello; dopo il trio si torna da capo e ci si ferma alla parola «Fine».',
    spec: {
      title: 'Minuetto e trio',
      composer: ORIGINAL_AUTHOR,
      tempo: 96,
      time: [3, 4],
      rh: 'E4@1:q G4@2:q C5@5:q | (B4@4:e A4:e G4@2:h) | F4@1:q A4@3:q G4@2:e F4@1:e | E4@3:q D4@2:h | E4@1:q G4@2:q C5@5:q | (B4@4:e A4:e G4@2:h) | A4@5:q F4@3:q D4@2:q | C4@1:h. | A4@1:q C5@3:q E5@5:q | (D5@4:e C5:e B4@2:h) | C5@3:q E5@5:q D5@4:e C5:e | B4@2:h. | A4@1:q C5@3:q E5@5:q | (D5@4:e C5:e B4@2:h) | C5@5:q B4@4:q G#4@2:q | A4@3:h.',
      lh: 'C3@5:h. | G3@1:h. | F3@2:h. | G3@1:h. | C3@5:h. | G3@1:h. | F3@2:h G3@1:q | C3@5:h. | A2@5:h. | E3@1:h. | A2@5:h. | E3@1:h. | A2@5:h. | E3@1:h. | A2@5:q D3@2:q E3@1:q | A2@5:h.',
      form: { repeat: [[1, 8]], fine: 8 },
    },
  },
  {
    id: 'eco-nella-valle',
    level: 4,
    skills: ['due-mani', 'dinamica', 'salti'],
    ...original,
    description:
      'Una voce chiama forte e l’eco risponde piano, un’ottava più in alto e senza accompagnamento. I segni f e p sono sullo spartito: chi ascolta deve sentire la differenza.',
    spec: {
      title: 'L’eco nella valle',
      composer: ORIGINAL_AUTHOR,
      tempo: 80,
      rh: '^f C4@1:q E4@3:q G4@5:h | ^p C5@1:q E5@3:q G5@5:h | ^f G4@5:q F4:e E4:e D4@2:h | ^p G5@5:q F5:e E5:e D5@2:h | ^f E4@3:q G4@5:q F4@4:q D4@2:q | ^p E5@3:q G5@5:q F5@4:q D5@2:q | ^mf E4@3:q D4:q C4@1:h | ^pp E5@3:q D5:q C5@1:h',
      lh: 'C3@5+G3@1:w | r:w | B2@5+G3@1:w | r:w | C3@5+G3@1:h B2@5+G3@1:h | r:w | B2@5+G3@1:h C3@5+G3@1:h | r:w',
    },
  },
  {
    id: 'studio-delle-scale',
    level: 5,
    skills: ['due-mani', 'scale', 'crome', 'rivolti'],
    ...original,
    description:
      'La scala di Do a mani unite messa in musica: prima a specchio, con le mani che si allontanano, poi nella stessa direzione; ogni scala si chiude con la sua cadenza.',
    spec: {
      title: 'Studio delle scale',
      composer: ORIGINAL_AUTHOR,
      tempo: 66,
      rh: 'C4@1:e D4@2:e E4@3:e F4@1:e G4@2:e A4@3:e B4@4:e C5@5:e | B4@4:e A4@3:e G4@2:e F4@1:e E4@3:e D4@2:e C4@1:q | C4@1+E4@3+G4@5:h C4@1+F4@3+A4@5:h | B3@1+F4@4+G4@5:h C4@1+E4@3+G4@5:h | C4@1:e D4@2:e E4@3:e F4@1:e G4@2:e A4@3:e B4@4:e C5@5:e | B4@4:e A4@3:e G4@2:e F4@1:e E4@3:e D4@2:e C4@1:q | C4@1+E4@3+G4@5:q C4@1+F4@3+A4@5:q B3@1+F4@4+G4@5:h | C4@1+E4@3+G4@5:w',
      lh: 'C3@1:e B2@2:e A2@3:e G2@1:e F2@2:e E2@3:e D2@4:e C2@5:e | D2@4:e E2@3:e F2@2:e G2@1:e A2@3:e B2@2:e C3@1:q | C3@5:h F3@2:h | G3@1:h C3@5:h | C3@5:e D3@4:e E3@3:e F3@2:e G3@1:e A3@3:e B3@2:e C4@1:e | B3@2:e A3@3:e G3@1:e F3@2:e E3@3:e D3@4:e C3@5:q | C3@5:q F3@2:q G3@1:h | C3@5:w',
    },
  },
  {
    id: 'aria-ornata',
    level: 5,
    skills: ['due-mani', 'abbellimenti', 'semicrome', 'legato'],
    ...original,
    description:
      'Una melodia semplice vestita di abbellimenti scritti nota per nota: mordenti all’inizio delle battute, sospiri a due note e, prima dell’ultima nota, un trillo. Tutto leggero: l’accento resta sulla nota principale.',
    spec: {
      title: 'Aria ornata',
      composer: ORIGINAL_AUTHOR,
      tempo: 56,
      rh: 'E4@3:s F4@4:s E4@3:e D4@2:q (F4@4:q E4@3:q) | D4@2:s E4@3:s D4@2:e C4@1:q (E4@3:q D4@2:q) | E4@2:s F4@3:s E4@2:e G4@4:q (A4@5:q G4@4:q) | (F4@3:q E4@2:q) D4@1:h | E4@3:s F4@4:s E4@3:e D4@2:q (F4@4:q E4@3:q) | D4@2:s E4@3:s D4@2:e C4@1:q (E4@3:q D4@2:q) | E4@3:q D4@2:s E4@3:s D4:s E4:s D4:s E4:s D4:s E4:s D4@2:s C4@1:s D4@2:e | C4@1:w',
      lh: 'C3@5:w | G3@1:h F3@2:h | E3@3:w | C3@5:h G3@1:h | C3@5:w | G3@1:h F3@2:h | E3@3:q G3@1:h. | C3@5:w',
    },
  },
  {
    id: 'salti-di-gioia',
    level: 5,
    skills: ['due-mani', 'salti', 'accordi', 'sincope', 'ritornelli'],
    ...original,
    description:
      'Un pezzo allegro in cui la sinistra salta a ogni battito tra un basso e un accordo, come nel ragtime. Guarda il tasto d’arrivo prima di partire; la destra canta una melodia semplice, con una sincope nella seconda parte.',
    spec: {
      title: 'Salti di gioia',
      composer: ORIGINAL_AUTHOR,
      tempo: 76,
      rh: 'E4@3:q G4@5:q E4:e D4:e C4@1:q | D4@2:q G4@5:q F4@4:e E4:e D4@2:q | E4@3:q G4@5:q E4:e D4:e C4@1:q | D4@2:e E4:e F4:e D4:e C4@1:h | A4@3:e C5@5:q A4@3:e G4@2:q F4@1:q | G4@5:q E4@3:q C4@1:h | D4@2:q G4@5:q F4@4:e E4:e D4@2:q | E4@3:q D4@2:q C4@1:h',
      lh: 'C3@5:q E3@3+G3@1:q G2@5:q E3@3+G3@1:q | D3@5:q F3@3+G3@1:q G2@5:q F3@3+G3@1:q | C3@5:q E3+G3:q G2@5:q E3+G3:q | D3@5:q F3+G3:q C3@5:q E3+G3:q | F2@5:q F3@2+A3@1:q C3@5:q F3@2+A3@1:q | C3@5:q E3@3+G3@1:q G2@5:q E3+G3:q | D3@5:q F3@3+G3@1:q G2@5:q F3+G3:q | C3@5:q E3+G3:q C3@5:h',
      form: { repeat: [[1, 4], [5, 8]] },
    },
  },
];
