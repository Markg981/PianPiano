import type { AttemptResult } from '../engine/types';
import { tr } from '../i18n';

/**
 * Il viaggio dei bambini: mondi fatti di tappe brevi. È un dato, non codice: per cambiare
 * il percorso basta modificare gli elenchi qui sotto. Gli `id` delle tappe non vanno mai
 * riusati per un contenuto diverso: i progressi salvati li usano come chiave.
 */

export type KidLabels = 'names' | 'dots' | 'none';

export interface FindRound {
  say: string;
  /** Classi di altezza accettate (0 = Do … 11 = Si). */
  pcs?: number[];
  /** 'low': dal Mi centrale in giù · 'high': dal Sol in su. */
  zone?: 'low' | 'high';
}

export type KidActivity =
  /** Suonare liberamente un certo numero di tasti. */
  | { kind: 'free'; presses: number }
  /** Richieste scritte una per una. */
  | { kind: 'find'; rounds: FindRound[] }
  /** «Trova il Re»: note scelte a caso tra quelle indicate. */
  | { kind: 'names'; pool: number[]; rounds: number; labels?: KidLabels }
  /** Ascolta e ripeti: la frase si allunga da `length[0]` a `length[1]` note. */
  | { kind: 'echo'; pool: number[]; length: [number, number]; wins: number }
  /** Sale o scende? Distanze in semitoni, dalla più facile. */
  | { kind: 'updown'; gaps: number[]; rounds: number }
  | { kind: 'rhythm'; level: number; wins: number }
  /** Numeri delle dita. */
  | { kind: 'fingers'; rounds: number }
  /** Note sul rigo: le prime `named` hanno anche il nome. */
  | { kind: 'read'; pool: number[]; rounds: number; named: number }
  /** Canzone della libreria con i tasti che si accendono. */
  | { kind: 'song'; pieceId: string }
  /** Piccola melodia scritta qui, un tasto alla volta. */
  | { kind: 'tune'; notes: number[] }
  /** Lezione del percorso, in versione breve. */
  | { kind: 'lesson'; lessonId: string }
  /** Brano della libreria con spartito e mani. */
  | { kind: 'piece'; pieceId: string }
  | { kind: 'concert' };

export interface Stage {
  id: string;
  /** Indice del mondo (0-based). */
  world: number;
  title: string;
  /** Frase detta dalla voce quando la tappa si apre. */
  say: string;
  activity: KidActivity;
}

export interface World {
  title: string;
  /** Che cosa si impara, per i grandi. */
  learns: string;
}

export interface Journey {
  band: 'little' | 'child';
  worlds: World[];
  stages: Stage[];
  /** Una nota per tappa: la mappa è una melodia che si completa suonando. */
  melody: number[];
}

type Entry = [id: string, title: string, say: string, activity: KidActivity];

const C = 60;
const WHITES = [0, 2, 4, 5, 7, 9, 11];
const two: FindRound = { say: tr('Trova i due tasti neri vicini e premine uno.'), pcs: [1, 3] };
const three: FindRound = { say: tr('Ora cerca i tre tasti neri vicini. Premine uno.'), pcs: [6, 8, 10] };

const LITTLE: Array<{ world: World; stages: Entry[] }> = [
  {
    world: { title: tr('Suoni grossi e suoni piccoli'), learns: tr('Suoni gravi a sinistra e acuti a destra; ascoltare se un suono sale o scende.') },
    stages: [
      ['l-suona', tr('Suona come vuoi'), tr('Suona tutti i tasti che vuoi! Senti come cambiano i suoni.'), { kind: 'free', presses: 12 }],
      ['l-orso', tr('L’orso e l’uccellino'), tr('A sinistra i suoni sono grossi, a destra sono piccoli.'), {
        kind: 'find',
        rounds: [
          { say: tr('L’orso ha la voce grossa. Premi un tasto a sinistra.'), zone: 'low' },
          { say: tr('L’uccellino ha la voce piccola. Premi un tasto a destra.'), zone: 'high' },
          { say: tr('Ancora l’orso: un tasto a sinistra.'), zone: 'low' },
          { say: tr('E ora l’uccellino: un tasto a destra.'), zone: 'high' },
        ],
      }],
      ['l-sale-scende', tr('Sale o scende?'), tr('Ascolta bene due suoni: il secondo sale o scende?'), { kind: 'updown', gaps: [12, 9, 7, 7], rounds: 4 }],
      ['l-eco-due', tr('Il pappagallo'), tr('Io suono, poi tocca a te. Guarda i tasti che si accendono!'), { kind: 'echo', pool: [C, C + 7, C + 12], length: [2, 2], wins: 3 }],
      ['l-scala', tr('La scala di Nomo'), tr('Sali e scendi la scala, un tasto alla volta.'), { kind: 'tune', notes: [60, 62, 64, 65, 67, 65, 64, 62, 60] }],
    ],
  },
  {
    world: { title: tr('I tasti neri'), learns: tr('I gruppi di due e di tre tasti neri, e il Do che sta alla loro sinistra.') },
    stages: [
      ['l-due-neri', tr('Due neri e tre neri'), tr('I tasti neri stanno a gruppi: due, poi tre.'), {
        kind: 'find',
        rounds: [two, { say: tr('Bene! Premi ancora uno dei due.'), pcs: [1, 3] }, three, { say: tr('Ancora uno dei tre.'), pcs: [6, 8, 10] }, { say: tr('Torna dai due tasti neri.'), pcs: [1, 3] }],
      }],
      ['l-eco-neri', tr('Il pappagallo nero'), tr('Ripeti con i due tasti neri.'), { kind: 'echo', pool: [61, 63], length: [2, 3], wins: 3 }],
      ['l-canzone-neri', tr('La canzone dei tre neri'), tr('Una canzone solo con i tre tasti neri.'), {
        kind: 'tune',
        notes: [70, 68, 66, 70, 68, 66, 66, 66, 66, 66, 68, 68, 68, 68, 70, 68, 66],
      }],
      ['l-ritmo-1', tr('Il tamburo'), tr('Ascolta il ritmo, poi battilo uguale.'), { kind: 'rhythm', level: 1, wins: 2 }],
      ['l-casa-do', tr('La casa del Do'), tr('Il Do abita a sinistra dei due tasti neri.'), {
        kind: 'find',
        rounds: [
          { say: tr('Il Do abita a sinistra dei due tasti neri. Premi un Do.'), pcs: [0] },
          { say: tr('C’è un altro Do, più in alto. Trovalo!'), pcs: [0] },
          { say: tr('Ancora un Do!'), pcs: [0] },
        ],
      }],
    ],
  },
  {
    world: { title: tr('Do, Re, Mi'), learns: tr('Le prime tre note, i numeri delle dita e le prime due canzoni.') },
    stages: [
      ['l-do-re-mi', tr('Tre amici'), tr('Tre amici: Do, Re e Mi. Trova quello che ti dico.'), { kind: 'names', pool: [0, 2, 4], rounds: 5 }],
      ['l-eco-tre', tr('Il pappagallo canta'), tr('Ripeti quello che senti con Do, Re e Mi.'), { kind: 'echo', pool: [60, 62, 64], length: [2, 3], wins: 3 }],
      ['l-dita', tr('Le dita hanno un numero'), tr('Ogni dito ha un numero. Il pollice è il numero uno.'), { kind: 'fingers', rounds: 5 }],
      ['l-panini', tr('Hot Cross Buns'), tr('La tua prima canzone: Mi, Re, Do.'), { kind: 'song', pieceId: 'base/hot-cross-buns' }],
      ['l-agnellino', tr('Mary aveva un agnellino'), tr('Un’altra canzone con i tre amici, e un salto fino al Sol.'), { kind: 'song', pieceId: 'base/mary-lamb' }],
    ],
  },
  {
    world: { title: tr('Cinque amici'), learns: tr('Da Do a Sol, frasi più lunghe a orecchio e ritmi con note corte.') },
    stages: [
      ['l-cinque', tr('Arrivano Fa e Sol'), tr('Adesso gli amici sono cinque. Trova quello che ti dico.'), { kind: 'names', pool: [0, 2, 4, 5, 7], rounds: 6 }],
      ['l-eco-cinque', tr('Il pappagallo sale'), tr('Ripeti: adesso le note sono cinque.'), { kind: 'echo', pool: [60, 62, 64, 65, 67], length: [3, 4], wins: 3 }],
      ['l-ritmo-2', tr('Il tamburo veloce'), tr('Ascolta il ritmo, poi battilo uguale.'), { kind: 'rhythm', level: 2, wins: 2 }],
      ['l-gioia', tr('Inno alla gioia'), tr('Una canzone famosa in tutto il mondo.'), { kind: 'song', pieceId: 'base/inno-alla-gioia' }],
      ['l-jingle', tr('Jingle Bells'), tr('La canzone delle campanelle.'), { kind: 'song', pieceId: 'base/jingle-bells' }],
    ],
  },
  {
    world: { title: tr('Fino al Do alto'), learns: tr('Tutte e sette le note, riconosciute dal posto e dal colore.') },
    stages: [
      ['l-sette', tr('Tutti e sette'), tr('I nomi sono spariti: guarda i colori e il posto!'), { kind: 'names', pool: WHITES, rounds: 7, labels: 'dots' }],
      ['l-sale-scende-2', tr('Sale o scende? Più difficile'), tr('Ora i due suoni sono vicini. Ascolta bene!'), { kind: 'updown', gaps: [5, 4, 3, 2, 2], rounds: 5 }],
      ['l-eco-otto', tr('Il pappagallo vola'), tr('Ripeti: adesso può usare tutti i tasti.'), { kind: 'echo', pool: [60, 62, 64, 65, 67, 69, 71, 72], length: [3, 4], wins: 3 }],
      ['l-stellina', tr('Brilla brilla la stellina'), tr('La canzone della stellina.'), { kind: 'song', pieceId: 'base/ah-vous-dirai-je' }],
      ['l-martino', tr('Fra Martino'), tr('La canzone di Fra Martino.'), { kind: 'song', pieceId: 'base/fra-martino' }],
    ],
  },
  {
    world: { title: tr('Il concerto'), learns: tr('Canzoni più lunghe, il primo tasto nero in una melodia e un concerto per la famiglia.') },
    stages: [
      ['l-fattoria', tr('Nella vecchia fattoria'), tr('La canzone della fattoria.'), { kind: 'song', pieceId: 'base/vecchia-fattoria' }],
      ['l-ritmo-3', tr('Il tamburo campione'), tr('Tre ritmi giusti e sei un campione.'), { kind: 'rhythm', level: 2, wins: 3 }],
      ['l-ponte', tr('Il ponte di Londra'), tr('Il ponte di Londra.'), { kind: 'song', pieceId: 'base/ponte-di-londra' }],
      ['l-auguri', tr('Tanti auguri a te'), tr('La canzone dei compleanni. Attento: c’è un tasto nero!'), { kind: 'song', pieceId: 'base/tanti-auguri' }],
      ['l-concerto', tr('Il tuo concerto'), tr('Chiama mamma e papà: è l’ora del concerto!'), { kind: 'concert' }],
    ],
  },
  {
    world: { title: tr('Passi e salti'), learns: tr('Note vicine e note che saltano, suoni vicinissimi da distinguere a orecchio e la prima melodia inventata.') },
    stages: [
      ['l-salti', tr('La canzone dei salti'), tr('Ora le note saltano: un tasto sì e uno no.'), { kind: 'tune', notes: [60, 64, 67, 64, 60, 64, 67, 72, 67, 64, 60] }],
      ['l-eco-salti', tr('Il pappagallo salta'), tr('Ripeti: oggi il pappagallo fa i salti.'), { kind: 'echo', pool: [60, 64, 67, 72], length: [3, 4], wins: 3 }],
      ['l-sale-scende-3', tr('Sale o scende? Vicinissimi'), tr('Adesso i due suoni sono vicinissimi. Orecchie aperte!'), { kind: 'updown', gaps: [2, 2, 1, 2, 1], rounds: 5 }],
      ['l-inventa', tr('Inventa una canzone'), tr('Adesso il compositore sei tu: inventa una canzone con i passi e con i salti.'), { kind: 'free', presses: 16 }],
      ['l-ninna', tr('La ninna nanna'), tr('Una ninna nanna da suonare piano piano.'), { kind: 'song', pieceId: 'base/ninna-nanna' }],
    ],
  },
  {
    world: { title: tr('Le note sul rigo'), learns: tr('Le prime note scritte: Do, Re e Mi sul rigo, poi fino al Sol. È il ponte verso la lettura.') },
    stages: [
      ['l-rigo-1', tr('Le note hanno una casa'), tr('Le note abitano su righe e spazi. Guarda dove sta la nota e suonala.'), { kind: 'read', pool: [60, 62, 64], rounds: 5, named: 5 }],
      ['l-rigo-2', tr('Che nota è?'), tr('Adesso qualche nota è senza nome: guarda la sua casa!'), { kind: 'read', pool: [60, 62, 64], rounds: 6, named: 2 }],
      ['l-ritmo-4', tr('Il tamburo corre'), tr('Un ritmo nuovo, con le note corte.'), { kind: 'rhythm', level: 3, wins: 2 }],
      ['l-rigo-3', tr('Fino al Sol'), tr('Arrivano Fa e Sol: ognuna ha la sua casa sul rigo.'), { kind: 'read', pool: [60, 62, 64, 65, 67], rounds: 7, named: 3 }],
      ['l-luna', tr('Au clair de la lune'), tr('Una canzone dolce che viene dalla Francia.'), { kind: 'song', pieceId: 'base/au-clair-de-la-lune' }],
    ],
  },
  {
    world: { title: tr('Il gran concerto'), learns: tr('Canzoni più lunghe, frasi da ricordare, una melodia inventata e un concerto: da qui si è pronti per il viaggio dei più grandi.') },
    stages: [
      ['l-yankee', tr('Yankee Doodle'), tr('Una canzone allegra, che corre.'), { kind: 'song', pieceId: 'base/yankee-doodle' }],
      ['l-eco-lungo', tr('Il pappagallo ha buona memoria'), tr('Frasi più lunghe: ascolta bene e ripeti.'), { kind: 'echo', pool: [60, 62, 64, 65, 67, 69, 71, 72], length: [4, 5], wins: 3 }],
      ['l-susanna', tr('Oh! Susanna'), tr('Una canzone che fa venire voglia di ballare.'), { kind: 'song', pieceId: 'base/oh-susanna' }],
      ['l-inventa-2', tr('La tua canzone'), tr('Inventa la canzone che suonerai al concerto.'), { kind: 'free', presses: 20 }],
      ['l-gran-concerto', tr('Il gran concerto'), tr('Hai finito tutto il viaggio: è l’ora del gran concerto!'), { kind: 'concert' }],
    ],
  },
];

const lesson = (id: string, lessonId: string, title: string, say: string): Entry => [id, title, say, { kind: 'lesson', lessonId }];

const CHILD: Array<{ world: World; stages: Entry[] }> = [
  {
    world: { title: tr('La mappa dei tasti'), learns: tr('Unità 1: i gruppi di tasti neri e il Do.') },
    stages: [
      ['c-neri', tr('A caccia di tasti neri'), tr('Scaldiamoci: trova i gruppi di tasti neri.'), { kind: 'find', rounds: [two, three, { say: tr('Di nuovo i due tasti neri.'), pcs: [1, 3] }, { say: tr('E di nuovo i tre.'), pcs: [6, 8, 10] }] }],
      lesson('c-u1-gruppi', 'u1-gruppi-neri', tr('I gruppi di tasti neri'), tr('I tasti neri sono la tua mappa.')),
      lesson('c-u1-do', 'u1-trovare-do', tr('Trovare il Do'), tr('Scopriamo dove abita il Do.')),
      ['c-eco-1', tr('Il pappagallo'), tr('Io suono, poi tocca a te.'), { kind: 'echo', pool: [60, 62, 64], length: [2, 4], wins: 3 }],
    ],
  },
  {
    world: { title: tr('Le cinque dita'), learns: tr('Unità 2: numeri delle dita e posizione delle due mani.') },
    stages: [
      ['c-dita', tr('Le dita hanno un numero'), tr('Ogni dito ha un numero. Il pollice è il numero uno.'), { kind: 'fingers', rounds: 6 }],
      lesson('c-u2-destra', 'u2-mano-destra', tr('La mano destra'), tr('Cinque dita su cinque tasti.')),
      lesson('c-u2-sinistra', 'u2-mano-sinistra', tr('La mano sinistra'), tr('Adesso tocca alla sinistra.')),
      ['c-cinque-dita', tr('Suona «Cinque dita»'), tr('Un brano con le cinque dita della destra.'), { kind: 'piece', pieceId: 'base/cinque-dita' }],
    ],
  },
  {
    world: { title: tr('Le prime frasi'), learns: tr('Unità 3: brevi frasi con la destra e con la sinistra, e le prime canzoni.') },
    stages: [
      lesson('c-u3-doremi', 'u3-do-re-mi', tr('Do Re Mi'), tr('Tre note in fila con la destra.')),
      ['c-panini', tr('Suona «Hot Cross Buns»'), tr('La tua prima canzone vera.'), { kind: 'piece', pieceId: 'base/hot-cross-buns' }],
      lesson('c-u3-sinistra', 'u3-sequenze-sinistra', tr('Frasi con la sinistra'), tr('Le stesse note con l’altra mano.')),
      ['c-agnellino', tr('Suona «Mary aveva un agnellino»'), tr('Una canzone con un piccolo salto.'), { kind: 'piece', pieceId: 'base/mary-lamb' }],
    ],
  },
  {
    world: { title: tr('Leggere le note'), learns: tr('Unità 4: le note sul rigo, in chiave di violino e di basso.') },
    stages: [
      ['c-leggi-1', tr('Che nota è?'), tr('Ogni nota ha il suo posto sul rigo. Suona quella che vedi.'), { kind: 'read', pool: [60, 62, 64], rounds: 6, named: 3 }],
      lesson('c-u4-violino', 'u4-chiave-violino', tr('La chiave di violino'), tr('Leggiamo da Do a Sol.')),
      ['c-leggi-2', tr('Che nota è? Senza aiuti'), tr('Adesso leggi da solo, da Do a Sol.'), { kind: 'read', pool: [60, 62, 64, 65, 67], rounds: 8, named: 0 }],
      lesson('c-u4-basso', 'u4-chiave-basso', tr('La chiave di basso'), tr('Le note della mano sinistra.')),
    ],
  },
  {
    world: { title: tr('Il ritmo'), learns: tr('Unità 5: tenere il battito e contare le pause.') },
    stages: [
      ['c-ritmo', tr('Il tamburo'), tr('Ascolta il ritmo, poi battilo uguale.'), { kind: 'rhythm', level: 2, wins: 3 }],
      lesson('c-u5-battito', 'u5-battito', tr('Tenere il battito'), tr('Suoniamo insieme al metronomo.')),
      lesson('c-u5-pause', 'u5-pause', tr('Le pause'), tr('Anche il silenzio si conta.')),
      ['c-martino', tr('Suona «Fra Martino»'), tr('Una canzone con le note corte.'), { kind: 'piece', pieceId: 'base/fra-martino' }],
    ],
  },
  {
    world: { title: tr('Due mani'), learns: tr('Unità 6: le mani prima a turno, poi insieme.') },
    stages: [
      lesson('c-u6-turno', 'u6-mani-a-turno', tr('Una mano alla volta'), tr('Le mani si parlano: domanda e risposta.')),
      ['c-eco-5', tr('Il pappagallo sale'), tr('Ripeti frasi più lunghe.'), { kind: 'echo', pool: [60, 62, 64, 65, 67], length: [3, 5], wins: 3 }],
      lesson('c-u6-insieme', 'u6-insieme', tr('Mani insieme'), tr('La sinistra tiene, la destra canta.')),
      ['c-luna', tr('Suona «Au clair de la lune»'), tr('La tua prima canzone a due mani.'), { kind: 'piece', pieceId: 'base/au-clair-de-la-lune' }],
    ],
  },
  {
    world: { title: tr('Accordi e concerto'), learns: tr('Unità 7: l’accordo di Do, la melodia accompagnata e un concerto.') },
    stages: [
      lesson('c-u7-accordo', 'u7-accordo-do', tr('L’accordo di Do'), tr('Tre note insieme fanno un accordo.')),
      lesson('c-u7-accomp', 'u7-accompagnamento', tr('Melodia e accordi'), tr('Una mano canta, l’altra accompagna.')),
      ['c-stellina', tr('Suona «Brilla brilla la stellina»'), tr('La stellina, con tutte e due le mani.'), { kind: 'piece', pieceId: 'base/ah-vous-dirai-je' }],
      ['c-auguri', tr('Suona «Tanti auguri a te»'), tr('Così la suoni ai compleanni!'), { kind: 'piece', pieceId: 'base/tanti-auguri' }],
      ['c-concerto', tr('Il tuo concerto'), tr('Chiama la famiglia: è l’ora del concerto!'), { kind: 'concert' }],
    ],
  },
  {
    world: { title: tr('Note veloci'), learns: tr('Unità 8: le crome, due per battito, e la nota col punto.') },
    stages: [
      lesson('c-u8-crome', 'u8-crome', tr('Le crome'), tr('Due note per ogni tic.')),
      ['c-ritmo-2', tr('Il tamburo veloce'), tr('Adesso il ritmo ha anche le note corte.'), { kind: 'rhythm', level: 3, wins: 3 }],
      lesson('c-u8-punto', 'u8-punto', tr('La nota col punto'), tr('Una lunga e una corta.')),
      ['c-crome', tr('Suona «Crome in fila»'), tr('Note veloci che salgono e scendono.'), { kind: 'piece', pieceId: 'base/crome-in-fila' }],
    ],
  },
  {
    world: { title: tr('Oltre le cinque dita'), learns: tr('Unità 9: la mano che si allarga fino al La e il passaggio del pollice nella scala di Do.') },
    stages: [
      lesson('c-u9-allargare', 'u9-allargare', tr('Fino al La'), tr('Apri la mano come un ventaglio.')),
      ['c-eco-8', tr('Il pappagallo canta'), tr('Ripeti frasi che arrivano fino al La.'), { kind: 'echo', pool: [60, 62, 64, 67, 69], length: [3, 5], wins: 3 }],
      lesson('c-u9-scala', 'u9-scala', tr('La scala di Do'), tr('Il pollice passa sotto, come in un tunnel.')),
      ['c-scala', tr('Suona «Su e giù per la scala»'), tr('Otto note in salita e otto in discesa.'), { kind: 'piece', pieceId: 'base/scala-e-ritorno' }],
    ],
  },
  {
    world: { title: tr('I tasti neri'), learns: tr('Unità 10: diesis e bemolle, e le prime melodie in Sol con il Fa diesis.') },
    stages: [
      lesson('c-u10-alterazioni', 'u10-alterazioni', tr('Diesis e bemolle'), tr('Anche i tasti neri hanno un nome.')),
      ['c-leggi-3', tr('Che nota è? Fino al Do alto'), tr('Leggi le note da Do a Do.'), { kind: 'read', pool: [60, 62, 64, 65, 67, 69, 71, 72], rounds: 8, named: 0 }],
      lesson('c-u10-sol', 'u10-sol', tr('Suonare in Sol'), tr('La mano parte dal Re.')),
      ['c-passeggiata', tr('Suona «Passeggiata in Sol»'), tr('Una passeggiata con un tasto nero.'), { kind: 'piece', pieceId: 'base/passeggiata-in-sol' }],
    ],
  },
  {
    world: { title: tr('Tre accordi'), learns: tr('Unità 11: gli accordi di Do, Fa e Sol settima con la sinistra, sotto una melodia.') },
    stages: [
      lesson('c-u11-fa-sol', 'u11-fa-sol', tr('Fa e Sol settima'), tr('Due accordi nuovi, vicini a quello di Do.')),
      lesson('c-u11-tre', 'u11-tre-accordi', tr('Melodia e tre accordi'), tr('La sinistra cambia accordo, la destra canta.')),
      ['c-tre-accordi', tr('Suona «Tre accordi»'), tr('Tre accordi sotto una melodia.'), { kind: 'piece', pieceId: 'base/tre-accordi' }],
      ['c-susanna', tr('Suona «Oh! Susanna»'), tr('Una canzone famosa, con gli accordi.'), { kind: 'piece', pieceId: 'base/oh-susanna' }],
    ],
  },
  {
    world: { title: tr('Il valzer e il gran concerto'), learns: tr('Unità 12: il tempo in tre, le melodie in levare e un concerto per chiudere il viaggio.') },
    stages: [
      lesson('c-u12-tre', 'u12-tre-quarti', tr('Il tempo in tre'), tr('UNO due tre: è un valzer.')),
      ['c-valzer', tr('Suona «Piccolo valzer»'), tr('Un valzer con tutte e due le mani.'), { kind: 'piece', pieceId: 'base/piccolo-valzer' }],
      lesson('c-u12-levare', 'u12-levare', tr('La rincorsa'), tr('Certe canzoni partono prima del tic forte.')),
      ['c-grace', tr('Suona «Amazing Grace»'), tr('Una melodia lenta, con la rincorsa.'), { kind: 'piece', pieceId: 'base/amazing-grace' }],
      ['c-gran-concerto', tr('Il gran concerto'), tr('Hai finito la prima parte del viaggio: è l’ora del gran concerto!'), { kind: 'concert' }],
    ],
  },
  {
    world: { title: tr('Legato e staccato'), learns: tr('Unità 13: note che si tengono per mano, note che rimbalzano e la prima melodia inventata.') },
    stages: [
      lesson('c-u13-legato', 'u13-legato', tr('Il legato'), tr('Le note si danno la mano.')),
      ['c-ninna', tr('Suona la «Ninna nanna»'), tr('Una ninna nanna famosa: tutta legata, piano piano.'), { kind: 'piece', pieceId: 'base/ninna-nanna' }],
      lesson('c-u13-staccato', 'u13-staccato', tr('Lo staccato'), tr('Note corte, come palline che rimbalzano.')),
      ['c-canta', tr('Suona «Canta e saltella»'), tr('Una battuta canta e una saltella.'), { kind: 'piece', pieceId: 'base/canta-e-saltella' }],
      ['c-inventa-1', tr('Inventa una melodia'), tr('Adesso il compositore sei tu: sedici note, legate o staccate, come vuoi.'), { kind: 'free', presses: 16 }],
    ],
  },
  {
    world: { title: tr('La minore'), learns: tr('Unità 14: il colore del modo minore, il Sol diesis e l’inizio di «Per Elisa».') },
    stages: [
      lesson('c-u14-la', 'u14-la-minore', tr('La minore'), tr('Una posizione nuova, dal suono misterioso.')),
      ['c-eco-minore', tr('Il pappagallo misterioso'), tr('Ripeti le frasi: oggi suonano un po’ misteriose.'), { kind: 'echo', pool: [64, 69, 71, 72], length: [3, 5], wins: 3 }],
      ['c-sera', tr('Suona «Sera d’inverno»'), tr('Un brano tutto in La minore.'), { kind: 'piece', pieceId: 'base/sera-d-inverno' }],
      lesson('c-u14-sol', 'u14-sol-diesis', tr('Il Sol diesis'), tr('Un tasto nero che porta al La.')),
      ['c-elisa', tr('Suona «Per Elisa»'), tr('La musica che tutti conoscono. Vai piano: ti aspetto io.'), { kind: 'piece', pieceId: 'base/per-elisa' }],
    ],
  },
  {
    world: { title: tr('Fa maggiore'), learns: tr('Unità 15: il Si bemolle, la scala di Fa e i suoi tre accordi.') },
    stages: [
      lesson('c-u15-scala', 'u15-si-bemolle', tr('La scala di Fa'), tr('Una scala con un tasto nero.')),
      ['c-ritmo-3', tr('Il tamburo esperto'), tr('Il ritmo più difficile: ascolta due volte, se serve.'), { kind: 'rhythm', level: 4, wins: 3 }],
      lesson('c-u15-accordi', 'u15-accordi-fa', tr('Tre accordi in Fa'), tr('Gli stessi passi delle dita, da un altro tasto.')),
      ['c-auld', tr('Suona «Auld Lang Syne»'), tr('Una canzone scozzese che si canta in tutto il mondo.'), { kind: 'piece', pieceId: 'base/auld-lang-syne' }],
    ],
  },
  {
    world: { title: tr('La sinistra che cammina'), learns: tr('Unità 16: accordi spezzati, basso albertino e un concerto a metà del viaggio.') },
    stages: [
      lesson('c-u16-spezzato', 'u16-accordo-spezzato', tr('L’accordo spezzato'), tr('Un tasto alla volta: giù, mezzo, su, mezzo.')),
      ['c-inventa-2', tr('Inventa un finale'), tr('Inventa il finale di una canzone: venti note, e l’ultima è un Do.'), { kind: 'free', presses: 20 }],
      lesson('c-u16-albertino', 'u16-basso-albertino', tr('Il basso albertino'), tr('La sinistra disegna, la destra canta.')),
      ['c-sonatina', tr('Suona la «Sonatina del mattino»'), tr('Come nelle sonatine dei grandi musicisti.'), { kind: 'piece', pieceId: 'base/sonatina-del-mattino' }],
      ['c-concerto-finale', tr('Il concerto di mezzo viaggio'), tr('Sei a metà del viaggio: scegli i tuoi brani più belli e fai il concerto!'), { kind: 'concert' }],
    ],
  },
  {
    world: { title: tr('Note velocissime'), learns: tr('Unità 17: le semicrome, quattro per battito, e il ritmo del galoppo.') },
    stages: [
      lesson('c-u17-semicrome', 'u17-semicrome', tr('Le semicrome'), tr('Quattro note in ogni tic!')),
      ['c-ritmo-4', tr('Il tamburo velocissimo'), tr('Adesso ci sono anche le note cortissime.'), { kind: 'rhythm', level: 5, wins: 3 }],
      lesson('c-u17-galoppo', 'u17-galoppo', tr('Il galoppo'), tr('Una lunga e due corte: è un cavallo.')),
      ['c-mulino', tr('Suona «Il mulino»'), tr('Le note girano come la ruota di un mulino.'), { kind: 'piece', pieceId: 'base/il-mulino' }],
    ],
  },
  {
    world: { title: tr('Il ritmo che saltella'), learns: tr('Unità 18: croma col punto e semicroma, e la sincope.') },
    stages: [
      lesson('c-u18-puntato', 'u18-puntato', tr('Lunga e corta'), tr('Un ritmo che saltella, come una fanfara.')),
      ['c-marcia', tr('Suona «Marcia col punto»'), tr('Avanti, marsch! La destra saltella.'), { kind: 'piece', pieceId: 'base/marcia-col-punto' }],
      lesson('c-u18-sincope', 'u18-sincope', tr('La sincope'), tr('La nota che arriva prima del tic.')),
      ['c-eco-9', tr('Il pappagallo ballerino'), tr('Ripeti le frasi del pappagallo ballerino.'), { kind: 'echo', pool: [60, 62, 64, 67, 69, 72], length: [4, 5], wins: 3 }],
    ],
  },
  {
    world: { title: tr('Il mare in sei ottavi'), learns: tr('Unità 19: il tempo di sei ottavi, che dondola come una barca.') },
    stages: [
      lesson('c-u19-sei', 'u19-sei-ottavi', tr('Sei ottavi'), tr('Due tic, e tre note per ogni tic.')),
      ['c-giga', tr('Suona «Giga del sabato»'), tr('Una danza che fa venire voglia di saltare.'), { kind: 'piece', pieceId: 'base/giga-del-sabato' }],
      lesson('c-u19-barcarola', 'u19-barcarola', tr('La barcarola'), tr('La musica dondola come una barca.')),
      ['c-inventa-3', tr('Inventa una musica di mare'), tr('Inventa una musica che dondola come le onde.'), { kind: 'free', presses: 18 }],
    ],
  },
  {
    world: { title: tr('Le terzine'), learns: tr('Unità 20: tre note uguali in un battito.') },
    stages: [
      lesson('c-u20-terzina', 'u20-terzina', tr('La terzina'), tr('Tre note in un tic: ter-zi-na!')),
      ['c-terzine', tr('Suona «Terzine in barca»'), tr('Piccole onde sotto la barca.'), { kind: 'piece', pieceId: 'base/terzine-in-barca' }],
      lesson('c-u20-sopra', 'u20-terzine-e-battito', tr('Terzine a due mani'), tr('Una mano fa le terzine, l’altra tiene.')),
      ['c-concerto-5', tr('Il concerto del ritmo'), tr('Fai sentire a tutti i tuoi ritmi nuovi!'), { kind: 'concert' }],
    ],
  },
  {
    world: { title: tr('Il castello di Re'), learns: tr('Unità 21: Re maggiore, con il Fa diesis e il Do diesis.') },
    stages: [
      lesson('c-u21-re', 'u21-re-maggiore', tr('Re maggiore'), tr('Due tasti neri tutti per te.')),
      ['c-girotondo', tr('Suona «Girotondo in Re»'), tr('Un girotondo con il dito medio sul tasto nero.'), { kind: 'piece', pieceId: 'base/girotondo-in-re' }],
      lesson('c-u21-accordi', 'u21-accordi-re', tr('Tre accordi in Re'), tr('La mano resta ferma, si muovono due dita.')),
      ['c-eco-10', tr('Il pappagallo del castello'), tr('Ripeti: oggi c’è anche un tasto nero.'), { kind: 'echo', pool: [62, 64, 66, 67, 69], length: [3, 5], wins: 3 }],
    ],
  },
  {
    world: { title: tr('I due bemolli'), learns: tr('Unità 22: Si bemolle maggiore e la sua sorella Sol minore.') },
    stages: [
      lesson('c-u22-sib', 'u22-si-bemolle', tr('Si bemolle'), tr('Una scala che comincia da un tasto nero.')),
      ['c-canzone-sib', tr('Suona «Canzone in Si bemolle»'), tr('Una canzone tranquilla: falla cantare.'), { kind: 'piece', pieceId: 'base/canzone-in-si-bemolle' }],
      lesson('c-u22-solm', 'u22-sol-minore', tr('Sol minore'), tr('La sorella un po’ triste.')),
      ['c-francese', tr('Suona la «Vecchia canzone francese»'), tr('Una canzone antica, scritta da Čajkovskij per i ragazzi.'), { kind: 'piece', pieceId: 'base/canzone-francese' }],
    ],
  },
  {
    world: { title: tr('Musiche misteriose'), learns: tr('Unità 23: Re minore e Mi minore, con la nota che tira verso casa.') },
    stages: [
      lesson('c-u23-rem', 'u23-re-minore', tr('Re minore'), tr('Una scala dal suono di deserto.')),
      ['c-danza', tr('Suona «Danza antica»'), tr('Un ballo lento in un castello.'), { kind: 'piece', pieceId: 'base/danza-antica' }],
      lesson('c-u23-mim', 'u23-mi-minore', tr('Mi minore'), tr('Passi nella nebbia.')),
      ['c-eco-11', tr('Il pappagallo nella nebbia'), tr('Ripeti le frasi misteriose.'), { kind: 'echo', pool: [64, 66, 67, 69, 71], length: [3, 5], wins: 3 }],
    ],
  },
  {
    world: { title: tr('Accordi che cambiano posto'), learns: tr('Unità 24: i rivolti e la cadenza, la frase che conclude.') },
    stages: [
      lesson('c-u24-rivolti', 'u24-rivolti', tr('I rivolti'), tr('Le stesse tre note in ordine diverso.')),
      lesson('c-u24-cadenze', 'u24-cadenze', tr('La cadenza'), tr('Parto, vado lontano, aspetto e torno a casa.')),
      ['c-corale', tr('Suona «Corale delle cadenze»'), tr('Un brano fatto tutto di accordi.'), { kind: 'piece', pieceId: 'base/corale-delle-cadenze' }],
      ['c-concerto-6', tr('Il concerto delle tonalità'), tr('Quanti colori nuovi! Falli ascoltare a tutti.'), { kind: 'concert' }],
    ],
  },
  {
    world: { title: tr('Mani indipendenti'), learns: tr('Unità 25: una mano lega e l’altra stacca, e la melodia passa alla sinistra.') },
    stages: [
      lesson('c-u25-lega', 'u25-lega-e-stacca', tr('Carezza e saltello'), tr('Le due mani fanno due cose diverse.')),
      lesson('c-u25-sinistra', 'u25-canta-la-sinistra', tr('Canta la sinistra'), tr('Oggi la mano sinistra è la cantante.')),
      ['c-dialogo', tr('Suona «Dialogo»'), tr('Due amici che si parlano.'), { kind: 'piece', pieceId: 'base/dialogo' }],
      ['c-inventa-4', tr('Inventa una domanda e una risposta'), tr('Una mano fa la domanda, l’altra risponde.'), { kind: 'free', presses: 20 }],
    ],
  },
  {
    world: { title: tr('L’inseguimento'), learns: tr('Unità 26: il canone, la nota tenuta e l’inizio di un preludio di Bach.') },
    stages: [
      lesson('c-u26-canone', 'u26-canone', tr('Il canone'), tr('Una mano insegue l’altra.')),
      ['c-canone', tr('Suona «Piccolo canone»'), tr('La sinistra copia tutto quello che fa la destra.'), { kind: 'piece', pieceId: 'base/piccolo-canone' }],
      lesson('c-u26-tenuta', 'u26-nota-tenuta', tr('La nota tenuta'), tr('Un dito fa la statua, gli altri suonano.')),
      ['c-eco-12', tr('Il pappagallo dalla grande memoria'), tr('Frasi lunghe: ascolta bene e ripeti.'), { kind: 'echo', pool: [60, 62, 64, 65, 67, 69, 71, 72], length: [5, 6], wins: 3 }],
    ],
  },
  {
    world: { title: tr('La mappa del brano'), learns: tr('Unità 27: ritornelli, prima e seconda volta, Da Capo al Fine.') },
    stages: [
      lesson('c-u27-ritornello', 'u27-ritornello', tr('Il ritornello'), tr('Due puntini che dicono: ancora una volta!')),
      lesson('c-u27-dacapo', 'u27-da-capo', tr('Da Capo'), tr('Torna all’inizio e fermati a «Fine».')),
      ['c-leggi-4', tr('Che nota è? Di corsa'), tr('Leggi dieci note, una dopo l’altra.'), { kind: 'read', pool: [60, 62, 64, 65, 67, 69, 71, 72], rounds: 10, named: 0 }],
      ['c-minuetto', tr('Suona «Minuetto e trio»'), tr('Un ballo con il ritornello e il Da Capo.'), { kind: 'piece', pieceId: 'base/minuetto-e-trio' }],
    ],
  },
  {
    world: { title: tr('Piano e forte'), learns: tr('Unità 28: i segni di dinamica e le forcelle.') },
    stages: [
      lesson('c-u28-pf', 'u28-piano-e-forte', tr('Piano e forte'), tr('Come un gatto, come un elefante.')),
      ['c-valle', tr('Suona «L’eco nella valle»'), tr('Chiama forte, e l’eco risponde piano.'), { kind: 'piece', pieceId: 'base/eco-nella-valle' }],
      lesson('c-u28-crescendo', 'u28-crescendo', tr('Crescendo'), tr('Come un’onda che arriva e se ne va.')),
      ['c-concerto-7', tr('Il concerto dei colori'), tr('Fai sentire il piano e il forte: il pubblico resterà a bocca aperta.'), { kind: 'concert' }],
    ],
  },
  {
    world: { title: tr('Scale e scalate'), learns: tr('Unità 29: la scala a mani unite e l’arpeggio su due ottave.') },
    stages: [
      lesson('c-u29-unite', 'u29-mani-unite', tr('La scala a due mani'), tr('Le mani si allontanano come allo specchio.')),
      ['c-studio-scale', tr('Suona «Studio delle scale»'), tr('Una scala diventa musica.'), { kind: 'piece', pieceId: 'base/studio-delle-scale' }],
      lesson('c-u29-arpeggio', 'u29-arpeggio', tr('L’arpeggio'), tr('L’accordo che si arrampica per due ottave.')),
      ['c-ritmo-5', tr('Il gran tamburo'), tr('I ritmi più difficili di tutto il viaggio.'), { kind: 'rhythm', level: 5, wins: 3 }],
    ],
  },
  {
    world: { title: tr('Le note con le ali'), learns: tr('Unità 30: mordente, trillo e appoggiatura.') },
    stages: [
      lesson('c-u30-trillo', 'u30-mordente-e-trillo', tr('Il trillo'), tr('Un uccellino fatto di due note.')),
      ['c-aria', tr('Suona «Aria ornata»'), tr('Una melodia vestita a festa.'), { kind: 'piece', pieceId: 'base/aria-ornata' }],
      lesson('c-u30-sospiri', 'u30-appoggiatura', tr('I sospiri'), tr('Due note legate: la prima pesa, la seconda vola.')),
      ['c-inventa-5', tr('Inventa con i trilli'), tr('Inventa una melodia e aggiungi un trillo dove vuoi tu.'), { kind: 'free', presses: 24 }],
    ],
  },
  {
    world: { title: tr('Il canguro'), learns: tr('Unità 31: i salti della sinistra e gli accordi di quattro note.') },
    stages: [
      lesson('c-u31-salti', 'u31-salti', tr('I salti'), tr('La sinistra fa il canguro.')),
      ['c-salti', tr('Suona «Salti di gioia»'), tr('Salta dal basso all’accordo, senza fretta.'), { kind: 'piece', pieceId: 'base/salti-di-gioia' }],
      lesson('c-u31-settime', 'u31-settime', tr('Accordi di quattro note'), tr('Accordi grandi, da vera orchestra.')),
      ['c-eco-13', tr('Il pappagallo canguro'), tr('Il pappagallo salta lontano: ripeti i suoi salti.'), { kind: 'echo', pool: [60, 64, 67, 69, 72], length: [5, 6], wins: 3 }],
    ],
  },
  {
    world: { title: tr('Da soli, come i maestri'), learns: tr('Unità 32: come si studia un brano lungo, e il concerto che chiude il viaggio.') },
    stages: [
      lesson('c-u32-pezzi', 'u32-a-pezzi', tr('A piccoli bocconi'), tr('Un brano lungo si impara un pezzetto alla volta.')),
      lesson('c-u32-tempo', 'u32-al-tempo', tr('Dalla tartaruga alla lepre'), tr('Prima lento, poi un gradino alla volta.')),
      ['c-elisa-2', tr('Suona «Per Elisa», la prima parte'), tr('Adesso la suoni tutta fino al ritornello.'), { kind: 'piece', pieceId: 'base/per-elisa-prima-parte' }],
      ['c-concerto-ultimo', tr('Il concerto finale'), tr('Hai finito tutto il viaggio: adesso sei tu il maestro. È l’ora del concerto!'), { kind: 'concert' }],
    ],
  },
];

/** Melodie originali della mappa: frasi di cinque e di quattro note, chiuse sul Do. */
const LITTLE_MELODY = [
  60, 62, 64, 67, 64, 65, 64, 62, 65, 62, 64, 67, 69, 67, 64, 65, 69, 67, 64, 62, 60, 64, 67, 72, 69, 67, 65, 64, 62, 60,
  // Seconda parte del viaggio: salti, una salita fino al Do alto e il ritorno a casa.
  64, 67, 72, 67, 64, 65, 69, 67, 65, 64, 67, 65, 64, 62, 60,
];
const CHILD_MELODY = [
  60, 64, 67, 64, 62, 65, 69, 65, 64, 67, 72, 67, 65, 69, 67, 64, 62, 65, 64, 60, 64, 67, 65, 62, 67, 65, 64, 62, 60,
  // Seconda parte del viaggio: la melodia riparte, sale fino al Do alto e torna a casa.
  64, 65, 67, 69, 67, 72, 71, 69, 67, 65, 64, 67, 65, 62, 64, 60, 62, 64, 67, 62, 60,
  // Terza parte: una frase in La minore, una che sale per gradi e il finale sul Do.
  69, 71, 72, 71, 69, 64, 69, 67, 65, 64, 62, 65, 69, 72, 69, 67, 64, 62, 60,
  // Quarta parte: una battuta per mondo, fino all'ultimo concerto sul Do.
  64, 65, 67, 64, 62, 64, 65, 62, 64, 67, 72, 71, 69, 67, 65, 67,
  62, 64, 67, 69, 67, 65, 64, 62, 69, 72, 71, 69, 67, 64, 62, 60,
  60, 62, 64, 67, 65, 64, 62, 65, 64, 62, 60, 62, 67, 69, 71, 72,
  72, 71, 69, 67, 69, 67, 65, 64, 64, 65, 67, 69, 65, 64, 62, 60,
];

function build(band: Journey['band'], data: typeof LITTLE, melody: number[]): Journey {
  const stages = data.flatMap((w, world) => w.stages.map(([id, title, say, activity]): Stage => ({ id, world, title, say, activity })));
  return { band, worlds: data.map((w) => w.world), stages, melody };
}

export const JOURNEYS: Record<Journey['band'], Journey> = {
  little: build('little', LITTLE, LITTLE_MELODY),
  child: build('child', CHILD, CHILD_MELODY),
};

/* ---- progressi ---- */

export type Stars = 1 | 2 | 3;

export interface CourseState {
  /** Stelle migliori per tappa. */
  stars: Record<string, number>;
  /** Figurine vinte: quando. */
  stickers: Record<string, number>;
  /** I grandi hanno sbloccato tutte le tappe. */
  openAll?: boolean;
  concerts?: number;
}

export const EMPTY_COURSE: CourseState = { stars: {}, stickers: {} };

export type StageStatus = 'done' | 'open' | 'locked';

/** Una lezione già completata nell'app completa vale come tappa fatta. */
export function isDone(stage: Stage, state: CourseState, lessonsDone: ReadonlySet<string>): boolean {
  return (state.stars[stage.id] ?? 0) > 0 || (stage.activity.kind === 'lesson' && lessonsDone.has(stage.activity.lessonId));
}

/** Aperte: le tappe fatte e la prima da fare. Le altre aspettano, salvo sblocco dei grandi. */
export function stageStatuses(journey: Journey, state: CourseState, lessonsDone: ReadonlySet<string>): StageStatus[] {
  let next = true;
  return journey.stages.map((s) => {
    if (isDone(s, state, lessonsDone)) return 'done';
    if (next || state.openAll) {
      next = false;
      return 'open';
    }
    return 'locked';
  });
}

export function nextStage(journey: Journey, state: CourseState, lessonsDone: ReadonlySet<string>): Stage | null {
  return journey.stages.find((s) => !isDone(s, state, lessonsDone)) ?? null;
}

/** Stelle di una tappa fatta: una lezione completata altrove ne vale una. */
export function starsOf(stage: Stage, state: CourseState): number {
  return Math.max(1, Math.min(3, state.stars[stage.id] ?? 1));
}

export function totalStars(journey: Journey, state: CourseState, lessonsDone: ReadonlySet<string>): number {
  return journey.stages.reduce((sum, s) => sum + (isDone(s, state, lessonsDone) ? starsOf(s, state) : 0), 0);
}

/** Giochi: tre stelle con pochissimi errori, una in ogni caso se si arriva in fondo. */
export function starsFromMisses(misses: number, rounds: number): Stars {
  const share = misses / Math.max(1, rounds);
  return share <= 0.2 ? 3 : share <= 0.7 ? 2 : 1;
}

/** Brani ed esercizi suonati con lo spartito. */
export function starsFromResult(r: AttemptResult): Stars {
  if (r.expectedNotes === 0) return 1;
  if (r.mode === 'wait') {
    const wrong = r.wrongNotes / r.expectedNotes;
    return wrong <= 0.08 ? 3 : wrong <= 0.3 ? 2 : 1;
  }
  const hit = r.correctNotes / r.expectedNotes;
  return hit >= 0.9 && r.onTime / Math.max(1, r.correctNotes) >= 0.75 ? 3 : hit >= 0.7 ? 2 : 1;
}

/** Registra il risultato di una tappa: le stelle non scendono mai. */
export function withStars(state: CourseState, stageId: string, stars: Stars): CourseState {
  return { ...state, stars: { ...state.stars, [stageId]: Math.max(state.stars[stageId] ?? 0, stars) } };
}

/** Porta una nota dentro gli otto tasti dei bambini (Do4–Do5), cambiando solo l'ottava. */
export function foldToKidRange(midi: number): number {
  let m = midi;
  while (m < 60) m += 12;
  while (m > 72) m -= 12;
  return m;
}
