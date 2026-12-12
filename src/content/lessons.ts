import type { PieceSpec } from './dsl';
import type { GuideView, PracticeMode } from '../engine/types';
import type { KeyLabelMode } from '../storage/types';

/**
 * Percorso didattico: 7 unità, 14 lezioni. Ogni lezione ha obiettivo, spiegazione breve,
 * esempio ascoltabile, esercizio guidato, mini-verifica e consiglio successivo.
 *
 * Numerazione: `unit` va da 1 a 7 (come la vede l'allievo). Nel profilo, `startUnit`
 * è invece 0-based: unità di partenza = `startUnit + 1`.
 *
 * Gli esercizi usano gli stessi motori di pratica dei brani: sono dati, non codice.
 */

export interface FindTarget {
  prompt: string;
  /** Classi di altezza accettate (0 = Do … 11 = Si) oppure una nota MIDI precisa. */
  accept: { pcs?: number[]; midi?: number };
  hint: string;
}

export type Exercise =
  | { kind: 'find'; intro: string; targets: FindTarget[] }
  | {
      kind: 'play';
      intro: string;
      spec: PieceSpec;
      mode: PracticeMode;
      view?: GuideView;
      labels?: KeyLabelMode;
      bpm?: number;
    }
  /** Solo ritmo: "A tempo", vale qualunque tasto. */
  | { kind: 'rhythm'; intro: string; spec: PieceSpec; bpm: number };

export interface Lesson {
  id: string;
  unit: number;
  title: string;
  goal: string;
  explanation: string[];
  /** Variante più breve e concreta per la fascia "bambino". */
  explanationChild?: string[];
  /** Ciò che la lezione spiega ma l'app non può valutare (dita, postura…). */
  notMeasured?: string;
  example: PieceSpec | null;
  exercise: Exercise;
  check: Exercise;
  advice: string;
  minutes: number;
  suggestedPieceId?: string;
}

export const UNITS: Array<{ unit: number; title: string; summary: string }> = [
  { unit: 1, title: 'Orientarsi sulla tastiera', summary: 'Gruppi di tasti neri e il Do.' },
  { unit: 2, title: 'Posizione della mano e dita', summary: 'Cinque dita su cinque tasti, una mano alla volta.' },
  { unit: 3, title: 'Prime sequenze', summary: 'Brevi frasi con la destra e con la sinistra.' },
  { unit: 4, title: 'Leggere le prime note', summary: 'Chiave di violino e chiave di basso, da Do a Sol.' },
  { unit: 5, title: 'Ritmo e pause', summary: 'Tenere il battito e contare il silenzio.' },
  { unit: 6, title: 'Due mani', summary: 'Prima a turno, poi insieme.' },
  { unit: 7, title: 'Accordi e accompagnamento', summary: "L'accordo di Do e una melodia accompagnata." },
];

const FINGERS_NOTE =
  "L'app riceve solo quali tasti premi: non può vedere quali dita usi né la postura. " +
  'Le indicazioni su dita e posizione sono consigli da controllare da te, o con un insegnante.';

export const LESSONS: Lesson[] = [
  {
    id: 'u1-gruppi-neri',
    unit: 1,
    title: 'I gruppi di tasti neri',
    goal: 'Riconoscere a colpo d’occhio i gruppi di due e di tre tasti neri.',
    explanation: [
      'I tasti neri non sono distribuiti a caso: si alternano gruppi di due e gruppi di tre, da un capo all’altro della tastiera.',
      'Questi gruppi sono la tua mappa: ogni tasto bianco si riconosce dalla sua posizione rispetto a un gruppo di neri.',
    ],
    explanationChild: [
      'Guarda i tasti neri: stanno in gruppetti da due e da tre, sempre nello stesso ordine.',
      'Sono i tuoi punti di riferimento per non perderti.',
    ],
    example: null,
    exercise: {
      kind: 'find',
      intro: 'Premi il tasto richiesto. Se sbagli non succede nulla: riprova con calma.',
      targets: [
        { prompt: 'Premi un tasto nero qualsiasi di un gruppo di DUE', accept: { pcs: [1, 3] }, hint: 'Cerca due neri vicini, separati dal gruppo successivo da due tasti bianchi.' },
        { prompt: 'Premi un tasto nero qualsiasi di un gruppo di TRE', accept: { pcs: [6, 8, 10] }, hint: 'Cerca tre neri vicini.' },
        { prompt: 'Premi il nero di sinistra di un gruppo di due', accept: { pcs: [1] }, hint: 'Nel gruppo di due, è quello più a sinistra.' },
        { prompt: 'Premi il nero di destra di un gruppo di due', accept: { pcs: [3] }, hint: 'Nel gruppo di due, è quello più a destra.' },
        { prompt: 'Premi il nero centrale di un gruppo di tre', accept: { pcs: [8] }, hint: 'Nel gruppo di tre, è quello in mezzo.' },
      ],
    },
    check: {
      kind: 'find',
      intro: 'Tre richieste, senza suggerimenti iniziali.',
      targets: [
        { prompt: 'Premi il nero di sinistra di un gruppo di due', accept: { pcs: [1] }, hint: 'Gruppo di due, tasto di sinistra.' },
        { prompt: 'Premi il nero di destra di un gruppo di tre', accept: { pcs: [10] }, hint: 'Gruppo di tre, tasto più a destra.' },
        { prompt: 'Premi un nero qualsiasi di un gruppo di tre', accept: { pcs: [6, 8, 10] }, hint: 'Cerca tre neri vicini.' },
      ],
    },
    advice: 'Ora che riconosci i gruppi, puoi usarli per trovare il Do.',
    minutes: 4,
  },
  {
    id: 'u1-trovare-do',
    unit: 1,
    title: 'Trovare il Do',
    goal: 'Trovare tutti i Do e in particolare il Do centrale.',
    explanation: [
      'Il Do è il tasto bianco subito a sinistra di ogni gruppo di due tasti neri.',
      'Il Do centrale è il Do più vicino al centro della tastiera: nel linguaggio MIDI è la nota numero 60.',
      'Subito a destra del Do trovi il Re (in mezzo ai due neri) e poi il Mi.',
    ],
    explanationChild: [
      'Trova due tasti neri vicini: il bianco appena a sinistra è un Do.',
      'Il Do in mezzo alla tastiera si chiama Do centrale.',
    ],
    example: { title: 'Do, Re, Mi', tempo: 72, rh: 'C4:q D4:q E4:q r:q' },
    exercise: {
      kind: 'find',
      intro: 'Trova i tasti richiesti. L’app controlla il tasto premuto, non il dito.',
      targets: [
        { prompt: 'Premi un Do qualsiasi', accept: { pcs: [0] }, hint: 'Bianco subito a sinistra di un gruppo di due neri.' },
        { prompt: 'Premi il Do centrale', accept: { midi: 60 }, hint: 'È il Do più vicino al centro della tastiera (MIDI 60).' },
        { prompt: 'Premi un Re', accept: { pcs: [2] }, hint: 'Il bianco in mezzo ai due neri.' },
        { prompt: 'Premi un Mi', accept: { pcs: [4] }, hint: 'Il bianco subito a destra del gruppo di due neri.' },
      ],
    },
    check: {
      kind: 'find',
      intro: 'Ancora tre tasti.',
      targets: [
        { prompt: 'Premi un Fa', accept: { pcs: [5] }, hint: 'Il bianco subito a sinistra del gruppo di tre neri.' },
        { prompt: 'Premi il Do centrale', accept: { midi: 60 }, hint: 'Il Do più vicino al centro (MIDI 60).' },
        { prompt: 'Premi un Sol', accept: { pcs: [7] }, hint: 'Il bianco tra il primo e il secondo nero del gruppo di tre.' },
      ],
    },
    advice: 'Conosci la mappa. Nella prossima unità appoggi la mano destra sul Do centrale.',
    minutes: 5,
  },
  {
    id: 'u2-mano-destra',
    unit: 2,
    title: 'Mano destra: cinque dita, cinque tasti',
    goal: 'Suonare Do–Re–Mi–Fa–Sol con la mano destra, un dito per tasto.',
    explanation: [
      'Le dita si numerano da 1 (pollice) a 5 (mignolo), in entrambe le mani.',
      'Appoggia il pollice destro sul Do centrale e le altre dita sui tasti bianchi successivi: 2 sul Re, 3 sul Mi, 4 sul Fa, 5 sul Sol.',
      'Tieni il polso morbido e le dita leggermente curve, come se tenessi una pallina.',
    ],
    explanationChild: [
      'Ogni dito ha un numero: il pollice è 1, il mignolo è 5.',
      'Pollice sul Do centrale, e ogni dito sul suo tasto bianco. Mano morbida, dita un po’ curve.',
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: 'Cinque dita a destra', tempo: 72, rh: 'C4@1:q D4@2:q E4@3:q F4@4:q | G4@5:h r:h' },
    exercise: {
      kind: 'play',
      intro: 'Sali e scendi sulle cinque note. L’app aspetta la nota giusta: prenditi il tempo che ti serve.',
      mode: 'wait',
      spec: {
        title: 'Salire e scendere (destra)',
        tempo: 72,
        rh: 'C4@1:q D4@2:q E4@3:q F4@4:q | G4@5:h r:h | G4@5:q F4@4:q E4@3:q D4@2:q | C4@1:w',
      },
    },
    check: {
      kind: 'play',
      intro: 'Una frase con qualche salto.',
      mode: 'wait',
      spec: { title: 'Salti piccoli (destra)', tempo: 72, rh: 'C4@1:q E4@3:q G4@5:h | F4@4:q D4@2:q C4@1:h' },
    },
    advice: 'Ripeti la stessa posizione con la mano sinistra.',
    minutes: 6,
  },
  {
    id: 'u2-mano-sinistra',
    unit: 2,
    title: 'Mano sinistra: il mignolo sul Do',
    goal: 'Suonare Do–Re–Mi–Fa–Sol con la mano sinistra, un’ottava sotto il Do centrale.',
    explanation: [
      'Nella mano sinistra la numerazione è la stessa, ma speculare: il mignolo (5) è a sinistra, il pollice (1) a destra.',
      'Appoggia il mignolo sinistro sul Do sotto il Do centrale: 4 sul Re, 3 sul Mi, 2 sul Fa, 1 sul Sol.',
    ],
    explanationChild: [
      'Con la sinistra si parte dal mignolo: mettilo sul Do più in basso di quello centrale.',
      'Poi un dito per tasto, fino al pollice sul Sol.',
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: 'Cinque dita a sinistra', tempo: 72, lh: 'C3@5:q D3@4:q E3@3:q F3@2:q | G3@1:h r:h' },
    exercise: {
      kind: 'play',
      intro: 'Sali e scendi con la sinistra.',
      mode: 'wait',
      spec: {
        title: 'Salire e scendere (sinistra)',
        tempo: 72,
        lh: 'C3@5:q D3@4:q E3@3:q F3@2:q | G3@1:h r:h | G3@1:q F3@2:q E3@3:q D3@4:q | C3@5:w',
      },
    },
    check: {
      kind: 'play',
      intro: 'Una frase con qualche salto.',
      mode: 'wait',
      spec: { title: 'Salti piccoli (sinistra)', tempo: 72, lh: 'C3@5:q E3@3:q G3@1:h | F3@2:q D3@4:q C3@5:h' },
    },
    advice: 'Le due mani conoscono la loro posizione: ora le usiamo per brevi sequenze.',
    minutes: 6,
  },
  {
    id: 'u3-do-re-mi',
    unit: 3,
    title: 'Do Re Mi con la destra',
    goal: 'Suonare brevi frasi di tre note con note ripetute.',
    explanation: [
      'Tre note bastano per molte melodie. Qui usi solo Do, Re e Mi con le dita 1, 2 e 3.',
      'Quando una nota si ripete, rilascia il tasto e premilo di nuovo: ogni nota è un nuovo attacco.',
    ],
    explanationChild: ['Solo tre tasti: Do, Re e Mi.', 'Se una nota si ripete, alza il dito e premi ancora.'],
    notMeasured: FINGERS_NOTE,
    example: { title: 'Do Re Mi', tempo: 76, rh: 'C4@1:q D4@2:q E4@3:h | E4:q D4:q C4:h' },
    exercise: {
      kind: 'play',
      intro: 'Segui i tasti illuminati.',
      mode: 'wait',
      spec: {
        title: 'Tre note in fila',
        tempo: 76,
        rh: 'C4@1:q D4@2:q E4@3:h | E4:q D4:q C4:h | C4:q C4:q D4:q D4:q | E4:q D4:q C4:h',
      },
    },
    check: {
      kind: 'play',
      intro: 'La stessa idea, partendo dall’alto.',
      mode: 'wait',
      spec: {
        title: 'Tre note, dall’alto',
        tempo: 76,
        rh: 'E4@3:q D4@2:q C4@1:h | C4:q D4:q E4:h | E4:q E4:q D4:q D4:q | C4:w',
      },
    },
    advice: 'Prova un vero brano su tre note: «Hot Cross Buns».',
    minutes: 6,
    suggestedPieceId: 'base/hot-cross-buns',
  },
  {
    id: 'u3-sequenze-sinistra',
    unit: 3,
    title: 'Sequenze con la sinistra',
    goal: 'Suonare brevi frasi con la mano sinistra, usando tutte e cinque le dita.',
    explanation: [
      'La sinistra di solito è meno allenata: procedi lentamente, non c’è fretta.',
      'Tieni la mano ferma sulla posizione Do–Sol: sono le dita a muoversi, non il braccio.',
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: 'Passi a sinistra', tempo: 72, lh: 'C3@5:q D3@4:q E3@3:h | E3:q D3:q C3:h' },
    exercise: {
      kind: 'play',
      intro: 'Segui i tasti illuminati con la sinistra.',
      mode: 'wait',
      spec: {
        title: 'Passi a sinistra',
        tempo: 72,
        lh: 'C3@5:q D3@4:q E3@3:h | E3:q D3:q C3:h | G3@1:q G3:q F3@2:q F3:q | E3:q D3:q C3:h',
      },
    },
    check: {
      kind: 'play',
      intro: 'Una frase che parte dal pollice.',
      mode: 'wait',
      spec: {
        title: 'Dal pollice al mignolo',
        tempo: 72,
        lh: 'G3@1:q F3@2:q E3@3:h | C3@5:q D3:q E3:h | F3:q E3:q D3:q D3:q | C3:w',
      },
    },
    advice: 'Consolida con lo studio «Passi con la sinistra» nella libreria.',
    minutes: 6,
    suggestedPieceId: 'base/passi-sinistra',
  },
  {
    id: 'u4-chiave-violino',
    unit: 4,
    title: 'Leggere in chiave di violino: da Do a Sol',
    goal: 'Collegare le note scritte da Do a Sol ai tasti corrispondenti.',
    explanation: [
      'Il pentagramma ha cinque righe e quattro spazi. In chiave di violino si scrivono di solito le note della mano destra.',
      'Il Do centrale sta su un taglio addizionale sotto il pentagramma; il Re subito sotto la prima riga; il Mi sulla prima riga; il Fa nel primo spazio; il Sol sulla seconda riga.',
      'Salendo di una posizione (riga → spazio → riga) si sale di un tasto bianco.',
    ],
    explanationChild: [
      'Le note sono palline su righe e spazi: più sono in alto, più il suono è acuto.',
      'Il Do centrale ha una righetta tutta sua sotto il pentagramma.',
    ],
    example: { title: 'Da Do a Sol', tempo: 72, rh: 'C4:q D4:q E4:q F4:q | G4:w' },
    exercise: {
      kind: 'play',
      intro: 'Guarda lo spartito e i tasti insieme: il cursore e il tasto illuminato indicano la stessa nota.',
      mode: 'wait',
      view: 'both',
      spec: { title: 'Lettura guidata', tempo: 72, rh: 'C4:q D4:q E4:q F4:q | G4:h E4:h | F4:q D4:q E4:q C4:q | D4:h C4:h' },
    },
    check: {
      kind: 'play',
      intro: 'Ora solo lo spartito. Se ti blocchi puoi riattivare la guida dei tasti: non è un errore.',
      mode: 'wait',
      view: 'score',
      spec: { title: 'Lettura senza guida', tempo: 72, rh: 'E4:q G4:q F4:q D4:q | C4:h E4:h | D4:q F4:q E4:q G4:q | C4:w' },
    },
    advice: 'Nei brani della libreria puoi passare da «Tasti» a «Spartito» quando vuoi.',
    minutes: 7,
  },
  {
    id: 'u4-chiave-basso',
    unit: 4,
    title: 'Leggere in chiave di basso',
    goal: 'Leggere le note da Do a Sol della mano sinistra.',
    explanation: [
      'In chiave di basso si scrivono di solito le note della mano sinistra.',
      'Il Do sotto il Do centrale sta nel secondo spazio; il Re sulla terza riga; il Mi nel terzo spazio; il Fa sulla quarta riga; il Sol nel quarto spazio.',
    ],
    example: { title: 'Da Do a Sol, in basso', tempo: 72, lh: 'C3:q D3:q E3:q F3:q | G3:w' },
    exercise: {
      kind: 'play',
      intro: 'Spartito e tasti insieme, mano sinistra.',
      mode: 'wait',
      view: 'both',
      spec: { title: 'Lettura guidata (basso)', tempo: 72, lh: 'C3:q D3:q E3:q F3:q | G3:h E3:h | F3:q D3:q E3:q C3:q | D3:h C3:h' },
    },
    check: {
      kind: 'play',
      intro: 'Solo lo spartito. Puoi sempre riattivare la guida dei tasti.',
      mode: 'wait',
      view: 'score',
      spec: { title: 'Lettura senza guida (basso)', tempo: 72, lh: 'E3:q G3:q F3:q D3:q | C3:h E3:h | D3:q F3:q E3:q G3:q | C3:w' },
    },
    advice: 'Sai leggere le prime note in entrambe le chiavi: ora aggiungiamo il ritmo.',
    minutes: 7,
  },
  {
    id: 'u5-battito',
    unit: 5,
    title: 'Tenere il battito: semiminime e minime',
    goal: 'Suonare sul battito del metronomo note da un tempo e da due tempi.',
    explanation: [
      'Il battito è il passo regolare della musica. La semiminima dura un battito, la minima due, la semibreve quattro.',
      'Ascolta il conteggio iniziale, poi premi un tasto qualsiasi a tempo: qui conta solo quando suoni, non quale tasto.',
      'In questa modalità il cursore non ti aspetta: se sbagli, continua con il battito successivo.',
    ],
    explanationChild: [
      'Il metronomo fa «tic» come un orologio. Premi un tasto insieme ai tic.',
      'Alcune note durano un tic, altre due o quattro.',
    ],
    example: { title: 'Un battito, due battiti', tempo: 72, rh: 'C4:q C4:q C4:q C4:q | C4:h C4:h' },
    exercise: {
      kind: 'rhythm',
      intro: 'Vale qualunque tasto: concentrati sul momento dell’attacco.',
      bpm: 72,
      spec: { title: 'Sul battito', tempo: 72, rh: 'C4:q C4:q C4:q C4:q | C4:h C4:h | C4:q C4:q C4:h | C4:w' },
    },
    check: {
      kind: 'rhythm',
      intro: 'Un po’ più veloce.',
      bpm: 76,
      spec: { title: 'Sul battito, un po’ più svelto', tempo: 76, rh: 'C4:h C4:q C4:q | C4:q C4:q C4:h | C4:q C4:q C4:q C4:q | C4:w' },
    },
    advice: 'Se gli attacchi risultano spesso in anticipo o in ritardo, abbassa il tempo: rallentare non è un errore.',
    minutes: 6,
  },
  {
    id: 'u5-pause',
    unit: 5,
    title: 'Le pause: contare anche il silenzio',
    goal: 'Rispettare le pause continuando a contare.',
    explanation: [
      'La pausa è un silenzio che dura quanto la nota corrispondente: si conta, ma non si suona.',
      'In «Aspetta che suoni» le pause non richiedono nulla e l’app passa oltre. La durata del silenzio si allena in «A tempo», dove il cursore prosegue da solo.',
    ],
    explanationChild: ['La pausa è un «tic» in cui stai fermo.', 'Conta lo stesso, anche se non premi niente.'],
    example: { title: 'Suono e silenzio', tempo: 72, rh: 'C4:q r:q C4:q r:q | C4:h r:h' },
    exercise: {
      kind: 'rhythm',
      intro: 'Vale qualunque tasto. Durante le pause non premere nulla.',
      bpm: 72,
      spec: { title: 'Contare le pause', tempo: 72, rh: 'C4:q r:q C4:q r:q | C4:h r:h | C4:q C4:q r:q C4:q | C4:w' },
    },
    check: {
      kind: 'play',
      intro: 'Ora con le note giuste, a tempo.',
      mode: 'timed',
      bpm: 72,
      spec: { title: 'Note e pause a tempo', tempo: 72, rh: 'C4:q r:q E4:q r:q | G4:h r:h | E4:q E4:q r:q C4:q | C4:w' },
    },
    advice: 'Allena le pause con lo studio «Battiti e silenzi» nella libreria.',
    minutes: 7,
    suggestedPieceId: 'base/battiti-silenzi',
  },
  {
    id: 'u6-mani-a-turno',
    unit: 6,
    title: 'Una mano alla volta, nello stesso brano',
    goal: 'Passare dalla destra alla sinistra senza fermarsi.',
    explanation: [
      'Prima di suonare insieme, le mani imparano a darsi il cambio: una suona, l’altra aspetta sulla sua posizione.',
      'Tieni entrambe le mani appoggiate sui tasti anche quando non suonano.',
    ],
    example: {
      title: 'Domanda e risposta',
      tempo: 72,
      rh: 'C4@1:q D4:q E4:h | r:w',
      lh: 'r:w | C3@5:q D3:q E3:h',
    },
    exercise: {
      kind: 'play',
      intro: 'La lettera sul tasto indica la mano: D = destra, S = sinistra.',
      mode: 'wait',
      spec: {
        title: 'Domanda e risposta',
        tempo: 72,
        rh: 'C4@1:q D4:q E4:h | r:w | E4:q D4:q C4:h | r:w',
        lh: 'r:w | C3@5:q D3:q E3:h | r:w | E3:q D3:q C3:h',
      },
    },
    check: {
      kind: 'play',
      intro: 'Stessa idea, con salti.',
      mode: 'wait',
      spec: {
        title: 'A turno, con salti',
        tempo: 72,
        rh: 'C4:q E4:q G4:h | r:w | G4:q E4:q C4:h | C4:w',
        lh: 'r:w | C3:q E3:q G3:h | r:w | C3:w',
      },
    },
    advice: 'Prova «Due mani a turno» nella libreria; puoi anche esercitare una mano alla volta.',
    minutes: 7,
    suggestedPieceId: 'base/due-mani-a-turno',
  },
  {
    id: 'u6-insieme',
    unit: 6,
    title: 'Insieme: note lunghe a sinistra',
    goal: 'Suonare una melodia con la destra mentre la sinistra tiene note lunghe.',
    explanation: [
      'Il primo passo per suonare a due mani: la sinistra tiene una nota lunga mentre la destra si muove.',
      'Quando due note cadono insieme, l’app aspetta che le premi entrambe quasi nello stesso momento.',
      'Se è difficile, esercita prima una mano sola con il selettore «Mani»: è un modo normale di studiare.',
    ],
    example: {
      title: 'Melodia su nota tenuta',
      tempo: 66,
      rh: 'C4@1:q D4:q E4:q D4:q | C4:w',
      lh: 'C3@5:w | C3:w',
    },
    exercise: {
      kind: 'play',
      intro: 'Le note che cadono insieme vanno premute insieme.',
      mode: 'wait',
      spec: {
        title: 'Melodia su note lunghe',
        tempo: 66,
        rh: 'C4@1:q D4:q E4:q D4:q | C4:h E4:h | D4:q E4:q D4:q C4:q | C4:w',
        lh: 'C3@5:w | C3:h G3@1:h | G3:w | C3:w',
      },
    },
    check: {
      kind: 'play',
      intro: 'Un’altra melodia sulle stesse note lunghe.',
      mode: 'wait',
      spec: {
        title: 'Melodia su note lunghe, variazione',
        tempo: 66,
        rh: 'E4:q D4:q C4:q D4:q | E4:h C4:h | D4:q D4:q E4:q D4:q | C4:w',
        lh: 'C3:w | C3:h G3:h | G3:w | C3:w',
      },
    },
    advice: 'Un brano adatto: «Au clair de la lune», con la sinistra su note lunghe.',
    minutes: 8,
    suggestedPieceId: 'base/au-clair-de-la-lune',
  },
  {
    id: 'u7-accordo-do',
    unit: 7,
    title: 'L’accordo di Do',
    goal: 'Suonare insieme Do, Mi e Sol con una mano.',
    explanation: [
      'Un accordo è formato da più note suonate insieme. L’accordo di Do maggiore è Do–Mi–Sol: un tasto sì e uno no.',
      'Con la destra usa le dita 1, 3 e 5; con la sinistra 5, 3 e 1.',
      'L’app accetta l’accordo se le note arrivano entro una breve finestra di tempo; una nota tenuta da prima non conta come nuovo attacco.',
    ],
    explanationChild: ['Un accordo sono più tasti premuti insieme.', 'Do, Mi e Sol: salta un tasto bianco tra l’uno e l’altro.'],
    notMeasured: FINGERS_NOTE,
    example: { title: 'Accordo di Do', tempo: 66, rh: 'C4:q E4:q G4:q r:q | C4@1+E4@3+G4@5:w' },
    exercise: {
      kind: 'play',
      intro: 'Premi le tre note insieme, poi separate, poi di nuovo insieme.',
      mode: 'wait',
      spec: {
        title: 'Accordo di Do (destra)',
        tempo: 66,
        rh: 'C4@1+E4@3+G4@5:h r:h | C4+E4+G4:h r:h | C4:q E4:q G4:q r:q | C4+E4+G4:w',
      },
    },
    check: {
      kind: 'play',
      intro: 'Lo stesso accordo con la sinistra.',
      mode: 'wait',
      spec: {
        title: 'Accordo di Do (sinistra)',
        tempo: 66,
        lh: 'C3@5+E3@3+G3@1:h r:h | C3+E3+G3:w | C3:q E3:q G3:h | C3+E3+G3:w',
      },
    },
    advice: 'Con un accordo nella sinistra puoi già accompagnare una melodia.',
    minutes: 7,
  },
  {
    id: 'u7-accompagnamento',
    unit: 7,
    title: 'Melodia e accompagnamento',
    goal: 'Accompagnare una melodia con due accordi nella mano sinistra.',
    explanation: [
      'La sinistra alterna due accordi: Do–Mi–Sol e Si–Re–Sol. Tra l’uno e l’altro il pollice resta sul Sol.',
      'La destra suona la melodia. Studia prima le mani separate, poi insieme e lentamente.',
    ],
    notMeasured: FINGERS_NOTE,
    example: {
      title: 'Due accordi',
      tempo: 63,
      lh: 'C3+E3+G3:w | B2+D3+G3:w',
    },
    exercise: {
      kind: 'play',
      intro: 'Sul primo battito di ogni battuta le mani suonano insieme.',
      mode: 'wait',
      spec: {
        title: 'Melodia accompagnata',
        tempo: 63,
        rh: 'E4@3:q E4:q G4@5:h | F4@4:q F4:q D4@2:h | D4:q D4:q G4:h | E4:q D4:q C4@1:h',
        lh: 'C3+E3+G3:w | B2+D3+G3:w | B2+D3+G3:w | C3+E3+G3:w',
      },
    },
    check: {
      kind: 'play',
      intro: 'Un’altra melodia sugli stessi accordi.',
      mode: 'wait',
      spec: {
        title: 'Melodia accompagnata, variazione',
        tempo: 63,
        rh: 'C4:q E4:q G4:h | F4:q D4:q D4:h | G4:q F4:q E4:q D4:q | C4:w',
        lh: 'C3+E3+G3:w | B2+D3+G3:w | B2+D3+G3:w | C3+E3+G3:w',
      },
    },
    advice: 'Hai completato il percorso iniziale. Nella libreria trovi «Primi accordi» e brani a due mani.',
    minutes: 8,
    suggestedPieceId: 'base/primi-accordi',
  },
];

export function findLesson(id: string): Lesson | null {
  return LESSONS.find((l) => l.id === id) ?? null;
}

export function matchesTarget(target: FindTarget, midi: number): boolean {
  if (target.accept.midi !== undefined) return midi === target.accept.midi;
  const pc = ((midi % 12) + 12) % 12;
  return (target.accept.pcs ?? []).includes(pc);
}

/** Tasti che soddisfano una richiesta dentro un intervallo: usati per il suggerimento visivo. */
export function targetKeys(target: FindTarget, lowest: number, highest: number): number[] {
  const out: number[] = [];
  for (let midi = lowest; midi <= highest; midi++) if (matchesTarget(target, midi)) out.push(midi);
  return out;
}

/**
 * Prossima lezione: la prima non completata a partire dall'unità di partenza
 * (`startUnit` 0-based); se da lì in poi sono tutte completate, la prima non completata
 * in assoluto; `null` quando il percorso è finito.
 */
export function nextLesson(startUnit: number, completedIds: Iterable<string>): Lesson | null {
  const done = new Set(completedIds);
  const fromStart = LESSONS.find((l) => l.unit - 1 >= startUnit && !done.has(l.id));
  if (fromStart) return fromStart;
  return LESSONS.find((l) => !done.has(l.id)) ?? null;
}
