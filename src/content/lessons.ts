import type { PieceSpec } from './dsl';
import type { GuideView, PracticeMode } from '../engine/types';
import type { KeyLabelMode } from '../storage/types';
import { tr } from '../i18n';

/**
 * Percorso didattico: 16 unità, 32 lezioni. Ogni lezione ha obiettivo, spiegazione breve,
 * esempio ascoltabile, esercizio guidato, mini-verifica e consiglio successivo.
 *
 * Numerazione: `unit` va da 1 a 16 (come la vede l'allievo). Nel profilo, `startUnit`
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
  | { kind: 'find'; intro: string; introChild?: string; targets: FindTarget[] }
  | {
      kind: 'play';
      intro: string;
      /** La stessa consegna detta a un bambino. */
      introChild?: string;
      spec: PieceSpec;
      mode: PracticeMode;
      view?: GuideView;
      labels?: KeyLabelMode;
      bpm?: number;
    }
  /** Solo ritmo: "A tempo", vale qualunque tasto. */
  | { kind: 'rhythm'; intro: string; introChild?: string; spec: PieceSpec; bpm: number };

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
  { unit: 1, title: tr('Orientarsi sulla tastiera'), summary: tr('Gruppi di tasti neri e il Do.') },
  { unit: 2, title: tr('Posizione della mano e dita'), summary: tr('Cinque dita su cinque tasti, una mano alla volta.') },
  { unit: 3, title: tr('Prime sequenze'), summary: tr('Brevi frasi con la destra e con la sinistra.') },
  { unit: 4, title: tr('Leggere le prime note'), summary: tr('Chiave di violino e chiave di basso, da Do a Sol.') },
  { unit: 5, title: tr('Ritmo e pause'), summary: tr('Tenere il battito e contare il silenzio.') },
  { unit: 6, title: tr('Due mani'), summary: tr('Prima a turno, poi insieme.') },
  { unit: 7, title: tr('Accordi e accompagnamento'), summary: tr('L\'accordo di Do e una melodia accompagnata.') },
  { unit: 8, title: tr('Note più veloci'), summary: tr('Le crome e la nota col punto.') },
  { unit: 9, title: tr('Oltre le cinque dita'), summary: tr('Allargare la mano e passare il pollice: la scala di Do.') },
  { unit: 10, title: tr('I tasti neri'), summary: tr('Diesis, bemolle e la tonalità di Sol.') },
  { unit: 11, title: tr('Tre accordi'), summary: tr('Do, Fa e Sol settima: bastano per accompagnare moltissime canzoni.') },
  { unit: 12, title: tr('Tempo in tre e levare'), summary: tr('Il valzer e le melodie che partono prima del primo battito.') },
  { unit: 13, title: tr('Legato e staccato'), summary: tr('Note unite, note corte e il respiro tra una frase e l’altra.') },
  { unit: 14, title: tr('La minore'), summary: tr('Il modo minore: la posizione di La, il Sol diesis e due accordi.') },
  { unit: 15, title: tr('Fa maggiore'), summary: tr('Il Si bemolle, la scala di Fa e i suoi tre accordi.') },
  { unit: 16, title: tr('L’accompagnamento che si muove'), summary: tr('Accordi spezzati e basso albertino: la sinistra accompagna senza fermarsi.') },
];

const FINGERS_NOTE =
  tr('L\'app riceve solo quali tasti premi: non può vedere quali dita usi né la postura. ') +
  tr('Le indicazioni su dita e posizione sono consigli da controllare da te, o con un insegnante.');

/** Ciò che riguarda la durata e il peso di ogni nota: l'app riceve gli attacchi, il resto si ascolta. */
const TOUCH_NOTE =
  tr('Con il microfono l’app non può sapere quando lasci un tasto: legato e staccato vengono misurati solo con la tastiera collegata con il cavo, e li trovi nel risultato alla voce «Il tocco». In ogni caso ascoltati: «Guarda e ascolta» ti fa sentire come dovrebbe suonare.');

export const LESSONS: Lesson[] = [
  {
    id: 'u1-gruppi-neri',
    unit: 1,
    title: tr('I gruppi di tasti neri'),
    goal: tr('Riconoscere a colpo d’occhio i gruppi di due e di tre tasti neri.'),
    explanation: [
      tr('I tasti neri non sono distribuiti a caso: si alternano gruppi di due e gruppi di tre, da un capo all’altro della tastiera.'),
      tr('Questi gruppi sono la tua mappa: ogni tasto bianco si riconosce dalla sua posizione rispetto a un gruppo di neri.'),
    ],
    explanationChild: [
      tr('Guarda i tasti neri: stanno in gruppetti da due e da tre, sempre nello stesso ordine.'),
      tr('Sono i tuoi punti di riferimento per non perderti.'),
    ],
    example: null,
    exercise: {
      kind: 'find',
      intro: tr('Premi il tasto richiesto. Se sbagli non succede nulla: riprova con calma.'),
      introChild: tr('Premi il tasto che ti chiedo. Se sbagli non succede niente: riprova.'),
      targets: [
        { prompt: tr('Premi un tasto nero qualsiasi di un gruppo di DUE'), accept: { pcs: [1, 3] }, hint: tr('Cerca due neri vicini, separati dal gruppo successivo da due tasti bianchi.') },
        { prompt: tr('Premi un tasto nero qualsiasi di un gruppo di TRE'), accept: { pcs: [6, 8, 10] }, hint: tr('Cerca tre neri vicini.') },
        { prompt: tr('Premi il nero di sinistra di un gruppo di due'), accept: { pcs: [1] }, hint: tr('Nel gruppo di due, è quello più a sinistra.') },
        { prompt: tr('Premi il nero di destra di un gruppo di due'), accept: { pcs: [3] }, hint: tr('Nel gruppo di due, è quello più a destra.') },
        { prompt: tr('Premi il nero centrale di un gruppo di tre'), accept: { pcs: [8] }, hint: tr('Nel gruppo di tre, è quello in mezzo.') },
      ],
    },
    check: {
      kind: 'find',
      intro: tr('Tre richieste, senza suggerimenti iniziali.'),
      introChild: tr('Tre tasti da trovare, senza aiuto.'),
      targets: [
        { prompt: tr('Premi il nero di sinistra di un gruppo di due'), accept: { pcs: [1] }, hint: tr('Gruppo di due, tasto di sinistra.') },
        { prompt: tr('Premi il nero di destra di un gruppo di tre'), accept: { pcs: [10] }, hint: tr('Gruppo di tre, tasto più a destra.') },
        { prompt: tr('Premi un nero qualsiasi di un gruppo di tre'), accept: { pcs: [6, 8, 10] }, hint: tr('Cerca tre neri vicini.') },
      ],
    },
    advice: tr('Ora che riconosci i gruppi, puoi usarli per trovare il Do.'),
    minutes: 4,
  },
  {
    id: 'u1-trovare-do',
    unit: 1,
    title: tr('Trovare il Do'),
    goal: tr('Trovare tutti i Do e in particolare il Do centrale.'),
    explanation: [
      tr('Il Do è il tasto bianco subito a sinistra di ogni gruppo di due tasti neri.'),
      tr('Il Do centrale è il Do più vicino al centro della tastiera: nel linguaggio MIDI è la nota numero 60.'),
      tr('Subito a destra del Do trovi il Re (in mezzo ai due neri) e poi il Mi.'),
    ],
    explanationChild: [
      tr('Trova due tasti neri vicini: il bianco appena a sinistra è un Do.'),
      tr('Il Do in mezzo alla tastiera si chiama Do centrale.'),
    ],
    example: { title: tr('Do, Re, Mi'), tempo: 72, rh: 'C4:q D4:q E4:q r:q' },
    exercise: {
      kind: 'find',
      intro: tr('Trova i tasti richiesti. L’app controlla il tasto premuto, non il dito.'),
      introChild: tr('Trova i tasti che ti chiedo, uno alla volta.'),
      targets: [
        { prompt: tr('Premi un Do qualsiasi'), accept: { pcs: [0] }, hint: tr('Bianco subito a sinistra di un gruppo di due neri.') },
        { prompt: tr('Premi il Do centrale'), accept: { midi: 60 }, hint: tr('È il Do più vicino al centro della tastiera (MIDI 60).') },
        { prompt: tr('Premi un Re'), accept: { pcs: [2] }, hint: tr('Il bianco in mezzo ai due neri.') },
        { prompt: tr('Premi un Mi'), accept: { pcs: [4] }, hint: tr('Il bianco subito a destra del gruppo di due neri.') },
      ],
    },
    check: {
      kind: 'find',
      intro: tr('Ancora tre tasti.'),
      introChild: tr('Ancora tre tasti da trovare.'),
      targets: [
        { prompt: tr('Premi un Fa'), accept: { pcs: [5] }, hint: tr('Il bianco subito a sinistra del gruppo di tre neri.') },
        { prompt: tr('Premi il Do centrale'), accept: { midi: 60 }, hint: tr('Il Do più vicino al centro (MIDI 60).') },
        { prompt: tr('Premi un Sol'), accept: { pcs: [7] }, hint: tr('Il bianco tra il primo e il secondo nero del gruppo di tre.') },
      ],
    },
    advice: tr('Conosci la mappa. Nella prossima unità appoggi la mano destra sul Do centrale.'),
    minutes: 5,
  },
  {
    id: 'u2-mano-destra',
    unit: 2,
    title: tr('Mano destra: cinque dita, cinque tasti'),
    goal: tr('Suonare Do–Re–Mi–Fa–Sol con la mano destra, un dito per tasto.'),
    explanation: [
      tr('Le dita si numerano da 1 (pollice) a 5 (mignolo), in entrambe le mani.'),
      tr('Appoggia il pollice destro sul Do centrale e le altre dita sui tasti bianchi successivi: 2 sul Re, 3 sul Mi, 4 sul Fa, 5 sul Sol.'),
      tr('Tieni il polso morbido e le dita leggermente curve, come se tenessi una pallina.'),
    ],
    explanationChild: [
      tr('Ogni dito ha un numero: il pollice è 1, il mignolo è 5.'),
      tr('Pollice sul Do centrale, e ogni dito sul suo tasto bianco. Mano morbida, dita un po’ curve.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Cinque dita a destra'), tempo: 72, rh: 'C4@1:q D4@2:q E4@3:q F4@4:q | G4@5:h r:h' },
    exercise: {
      kind: 'play',
      intro: tr('Sali e scendi sulle cinque note. L’app aspetta la nota giusta: prenditi il tempo che ti serve.'),
      introChild: tr('Sali e scendi sui cinque tasti. Vai piano: ti aspetto io.'),
      mode: 'wait',
      spec: {
        title: tr('Salire e scendere (destra)'),
        tempo: 72,
        rh: 'C4@1:q D4@2:q E4@3:q F4@4:q | G4@5:h r:h | G4@5:q F4@4:q E4@3:q D4@2:q | C4@1:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Una frase con qualche salto.'),
      introChild: tr('Adesso qualche saltino tra i tasti.'),
      mode: 'wait',
      spec: { title: tr('Salti piccoli (destra)'), tempo: 72, rh: 'C4@1:q E4@3:q G4@5:h | F4@4:q D4@2:q C4@1:h' },
    },
    advice: tr('Ripeti la stessa posizione con la mano sinistra.'),
    minutes: 6,
  },
  {
    id: 'u2-mano-sinistra',
    unit: 2,
    title: tr('Mano sinistra: il mignolo sul Do'),
    goal: tr('Suonare Do–Re–Mi–Fa–Sol con la mano sinistra, un’ottava sotto il Do centrale.'),
    explanation: [
      tr('Nella mano sinistra la numerazione è la stessa, ma speculare: il mignolo (5) è a sinistra, il pollice (1) a destra.'),
      tr('Appoggia il mignolo sinistro sul Do sotto il Do centrale: 4 sul Re, 3 sul Mi, 2 sul Fa, 1 sul Sol.'),
    ],
    explanationChild: [
      tr('Con la sinistra si parte dal mignolo: mettilo sul Do più in basso di quello centrale.'),
      tr('Poi un dito per tasto, fino al pollice sul Sol.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Cinque dita a sinistra'), tempo: 72, lh: 'C3@5:q D3@4:q E3@3:q F3@2:q | G3@1:h r:h' },
    exercise: {
      kind: 'play',
      intro: tr('Sali e scendi con la sinistra.'),
      introChild: tr('Sali e scendi con la mano sinistra. Ti aspetto io.'),
      mode: 'wait',
      spec: {
        title: tr('Salire e scendere (sinistra)'),
        tempo: 72,
        lh: 'C3@5:q D3@4:q E3@3:q F3@2:q | G3@1:h r:h | G3@1:q F3@2:q E3@3:q D3@4:q | C3@5:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Una frase con qualche salto.'),
      introChild: tr('Qualche saltino anche con la sinistra.'),
      mode: 'wait',
      spec: { title: tr('Salti piccoli (sinistra)'), tempo: 72, lh: 'C3@5:q E3@3:q G3@1:h | F3@2:q D3@4:q C3@5:h' },
    },
    advice: tr('Le due mani conoscono la loro posizione: ora le usiamo per brevi sequenze.'),
    minutes: 6,
  },
  {
    id: 'u3-do-re-mi',
    unit: 3,
    title: tr('Do Re Mi con la destra'),
    goal: tr('Suonare brevi frasi di tre note con note ripetute.'),
    explanation: [
      tr('Tre note bastano per molte melodie. Qui usi solo Do, Re e Mi con le dita 1, 2 e 3.'),
      tr('Quando una nota si ripete, rilascia il tasto e premilo di nuovo: ogni nota è un nuovo attacco.'),
    ],
    explanationChild: [tr('Solo tre tasti: Do, Re e Mi.'), tr('Se una nota si ripete, alza il dito e premi ancora.')],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Do Re Mi'), tempo: 76, rh: 'C4@1:q D4@2:q E4@3:h | E4:q D4:q C4:h' },
    exercise: {
      kind: 'play',
      intro: tr('Segui i tasti illuminati.'),
      introChild: tr('Segui i tasti che si accendono.'),
      mode: 'wait',
      spec: {
        title: tr('Tre note in fila'),
        tempo: 76,
        rh: 'C4@1:q D4@2:q E4@3:h | E4:q D4:q C4:h | C4:q C4:q D4:q D4:q | E4:q D4:q C4:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('La stessa idea, partendo dall’alto.'),
      introChild: tr('La stessa musica, ma partendo dall’alto.'),
      mode: 'wait',
      spec: {
        title: tr('Tre note, dall’alto'),
        tempo: 76,
        rh: 'E4@3:q D4@2:q C4@1:h | C4:q D4:q E4:h | E4:q E4:q D4:q D4:q | C4:w',
      },
    },
    advice: tr('Prova un vero brano su tre note: «Hot Cross Buns».'),
    minutes: 6,
    suggestedPieceId: 'base/hot-cross-buns',
  },
  {
    id: 'u3-sequenze-sinistra',
    unit: 3,
    title: tr('Sequenze con la sinistra'),
    goal: tr('Suonare brevi frasi con la mano sinistra, usando tutte e cinque le dita.'),
    explanation: [
      tr('La sinistra di solito è meno allenata: procedi lentamente, non c’è fretta.'),
      tr('Tieni la mano ferma sulla posizione Do–Sol: sono le dita a muoversi, non il braccio.'),
    ],
    explanationChild: [tr('La mano sinistra è meno allenata: vai piano, non c’è fretta.'), tr('Tieni la mano ferma: si muovono solo le dita.')],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Passi a sinistra'), tempo: 72, lh: 'C3@5:q D3@4:q E3@3:h | E3:q D3:q C3:h' },
    exercise: {
      kind: 'play',
      intro: tr('Segui i tasti illuminati con la sinistra.'),
      introChild: tr('Segui i tasti che si accendono, con la mano sinistra.'),
      mode: 'wait',
      spec: {
        title: tr('Passi a sinistra'),
        tempo: 72,
        lh: 'C3@5:q D3@4:q E3@3:h | E3:q D3:q C3:h | G3@1:q G3:q F3@2:q F3:q | E3:q D3:q C3:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Una frase che parte dal pollice.'),
      introChild: tr('Ora si parte dal pollice.'),
      mode: 'wait',
      spec: {
        title: tr('Dal pollice al mignolo'),
        tempo: 72,
        lh: 'G3@1:q F3@2:q E3@3:h | C3@5:q D3:q E3:h | F3:q E3:q D3:q D3:q | C3:w',
      },
    },
    advice: tr('Consolida con lo studio «Passi della sinistra» nella libreria.'),
    minutes: 6,
    suggestedPieceId: 'base/passi-sinistra',
  },
  {
    id: 'u4-chiave-violino',
    unit: 4,
    title: tr('Leggere in chiave di violino: da Do a Sol'),
    goal: tr('Collegare le note scritte da Do a Sol ai tasti corrispondenti.'),
    explanation: [
      tr('Il pentagramma ha cinque righe e quattro spazi. In chiave di violino si scrivono di solito le note della mano destra.'),
      tr('Il Do centrale sta su un taglio addizionale sotto il pentagramma; il Re subito sotto la prima riga; il Mi sulla prima riga; il Fa nel primo spazio; il Sol sulla seconda riga.'),
      tr('Salendo di una posizione (riga → spazio → riga) si sale di un tasto bianco.'),
    ],
    explanationChild: [
      tr('Le note sono palline su righe e spazi: più sono in alto, più il suono è acuto.'),
      tr('Il Do centrale ha una righetta tutta sua sotto il pentagramma.'),
    ],
    example: { title: tr('Da Do a Sol'), tempo: 72, rh: 'C4:q D4:q E4:q F4:q | G4:w' },
    exercise: {
      kind: 'play',
      intro: tr('Guarda lo spartito e i tasti insieme: il cursore e il tasto illuminato indicano la stessa nota.'),
      introChild: tr('Guarda le note e i tasti insieme: indicano la stessa cosa.'),
      mode: 'wait',
      view: 'both',
      spec: { title: tr('Lettura guidata'), tempo: 72, rh: 'C4:q D4:q E4:q F4:q | G4:h E4:h | F4:q D4:q E4:q C4:q | D4:h C4:h' },
    },
    check: {
      kind: 'play',
      intro: tr('Ora solo lo spartito. Se ti blocchi puoi riattivare la guida dei tasti: non è un errore.'),
      introChild: tr('Ora leggi solo le note. Se ti blocchi, chiedi aiuto: va benissimo.'),
      mode: 'wait',
      view: 'score',
      spec: { title: tr('Lettura senza guida'), tempo: 72, rh: 'E4:q G4:q F4:q D4:q | C4:h E4:h | D4:q F4:q E4:q G4:q | C4:w' },
    },
    advice: tr('Nei brani della libreria puoi passare da «Tasti» a «Spartito» quando vuoi.'),
    minutes: 7,
  },
  {
    id: 'u4-chiave-basso',
    unit: 4,
    title: tr('Leggere in chiave di basso'),
    goal: tr('Leggere le note da Do a Sol della mano sinistra.'),
    explanation: [
      tr('In chiave di basso si scrivono di solito le note della mano sinistra.'),
      tr('Il Do sotto il Do centrale sta nel secondo spazio; il Re sulla terza riga; il Mi nel terzo spazio; il Fa sulla quarta riga; il Sol nel quarto spazio.'),
    ],
    explanationChild: [tr('La mano sinistra ha un segno tutto suo: la chiave di basso.'), tr('Qui il Do sta nel secondo spazio, contando dal basso. Da lì si sale un tasto alla volta.')],
    example: { title: tr('Da Do a Sol, in basso'), tempo: 72, lh: 'C3:q D3:q E3:q F3:q | G3:w' },
    exercise: {
      kind: 'play',
      intro: tr('Spartito e tasti insieme, mano sinistra.'),
      introChild: tr('Note e tasti insieme, con la mano sinistra.'),
      mode: 'wait',
      view: 'both',
      spec: { title: tr('Lettura guidata (basso)'), tempo: 72, lh: 'C3:q D3:q E3:q F3:q | G3:h E3:h | F3:q D3:q E3:q C3:q | D3:h C3:h' },
    },
    check: {
      kind: 'play',
      intro: tr('Solo lo spartito. Puoi sempre riattivare la guida dei tasti.'),
      introChild: tr('Ora leggi solo le note. Se ti blocchi, chiedi aiuto.'),
      mode: 'wait',
      view: 'score',
      spec: { title: tr('Lettura senza guida (basso)'), tempo: 72, lh: 'E3:q G3:q F3:q D3:q | C3:h E3:h | D3:q F3:q E3:q G3:q | C3:w' },
    },
    advice: tr('Sai leggere le prime note in entrambe le chiavi: ora aggiungiamo il ritmo.'),
    minutes: 7,
  },
  {
    id: 'u5-battito',
    unit: 5,
    title: tr('Tenere il battito: semiminime e minime'),
    goal: tr('Suonare sul battito del metronomo note da un tempo e da due tempi.'),
    explanation: [
      tr('Il battito è il passo regolare della musica. La semiminima dura un battito, la minima due, la semibreve quattro.'),
      tr('Ascolta il conteggio iniziale, poi premi un tasto qualsiasi a tempo: qui conta solo quando suoni, non quale tasto.'),
      tr('In questa modalità il cursore non ti aspetta: se sbagli, continua con il battito successivo.'),
    ],
    explanationChild: [
      tr('Il metronomo fa «tic» come un orologio. Premi un tasto insieme ai tic.'),
      tr('Alcune note durano un tic, altre due o quattro.'),
    ],
    example: { title: tr('Un battito, due battiti'), tempo: 72, rh: 'C4:q C4:q C4:q C4:q | C4:h C4:h' },
    exercise: {
      kind: 'rhythm',
      intro: tr('Vale qualunque tasto: concentrati sul momento dell’attacco.'),
      introChild: tr('Premi un tasto qualsiasi insieme ai tic.'),
      bpm: 72,
      spec: { title: tr('Sul battito'), tempo: 72, rh: 'C4:q C4:q C4:q C4:q | C4:h C4:h | C4:q C4:q C4:h | C4:w' },
    },
    check: {
      kind: 'rhythm',
      intro: tr('Un po’ più veloce.'),
      introChild: tr('Adesso un po’ più veloce.'),
      bpm: 76,
      spec: { title: tr('Sul battito, un po’ più svelto'), tempo: 76, rh: 'C4:h C4:q C4:q | C4:q C4:q C4:h | C4:q C4:q C4:q C4:q | C4:w' },
    },
    advice: tr('Se gli attacchi risultano spesso in anticipo o in ritardo, abbassa il tempo: rallentare non è un errore.'),
    minutes: 6,
  },
  {
    id: 'u5-pause',
    unit: 5,
    title: tr('Le pause: contare anche il silenzio'),
    goal: tr('Rispettare le pause continuando a contare.'),
    explanation: [
      tr('La pausa è un silenzio che dura quanto la nota corrispondente: si conta, ma non si suona.'),
      tr('In «Aspetta che suoni» le pause non richiedono nulla e l’app passa oltre. La durata del silenzio si allena in «A tempo», dove il cursore prosegue da solo.'),
    ],
    explanationChild: [tr('La pausa è un «tic» in cui stai fermo.'), tr('Conta lo stesso, anche se non premi niente.')],
    example: { title: tr('Suono e silenzio'), tempo: 72, rh: 'C4:q r:q C4:q r:q | C4:h r:h' },
    exercise: {
      kind: 'rhythm',
      intro: tr('Vale qualunque tasto. Durante le pause non premere nulla.'),
      introChild: tr('Premi un tasto qualsiasi insieme ai tic. Nelle pause stai fermo.'),
      bpm: 72,
      spec: { title: tr('Contare le pause'), tempo: 72, rh: 'C4:q r:q C4:q r:q | C4:h r:h | C4:q C4:q r:q C4:q | C4:w' },
    },
    check: {
      kind: 'play',
      intro: tr('Ora con le note giuste, a tempo.'),
      introChild: tr('Ora con i tasti giusti, sempre insieme ai tic.'),
      mode: 'timed',
      bpm: 72,
      spec: { title: tr('Note e pause a tempo'), tempo: 72, rh: 'C4:q r:q E4:q r:q | G4:h r:h | E4:q E4:q r:q C4:q | C4:w' },
    },
    advice: tr('Allena le pause con lo studio «Battiti e silenzi» nella libreria.'),
    minutes: 7,
    suggestedPieceId: 'base/battiti-silenzi',
  },
  {
    id: 'u6-mani-a-turno',
    unit: 6,
    title: tr('Una mano alla volta, nello stesso brano'),
    goal: tr('Passare dalla destra alla sinistra senza fermarsi.'),
    explanation: [
      tr('Prima di suonare insieme, le mani imparano a darsi il cambio: una suona, l’altra aspetta sulla sua posizione.'),
      tr('Tieni entrambe le mani appoggiate sui tasti anche quando non suonano.'),
    ],
    explanationChild: [tr('Le mani si danno il cambio: una suona, l’altra aspetta.'), tr('Tienile tutte e due appoggiate sui tasti, anche quando aspettano.')],
    example: {
      title: tr('Domanda e risposta'),
      tempo: 72,
      rh: 'C4@1:q D4:q E4:h | r:w',
      lh: 'r:w | C3@5:q D3:q E3:h',
    },
    exercise: {
      kind: 'play',
      intro: tr('La lettera sul tasto indica la mano: D = destra, S = sinistra.'),
      introChild: tr('Sul tasto c’è una lettera: D è la mano destra, S la sinistra.'),
      mode: 'wait',
      spec: {
        title: tr('Domanda e risposta'),
        tempo: 72,
        rh: 'C4@1:q D4:q E4:h | r:w | E4:q D4:q C4:h | r:w',
        lh: 'r:w | C3@5:q D3:q E3:h | r:w | E3:q D3:q C3:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Stessa idea, con salti.'),
      introChild: tr('Ancora a turno, con qualche saltino.'),
      mode: 'wait',
      spec: {
        title: tr('A turno, con salti'),
        tempo: 72,
        rh: 'C4:q E4:q G4:h | r:w | G4:q E4:q C4:h | C4:w',
        lh: 'r:w | C3:q E3:q G3:h | r:w | C3:w',
      },
    },
    advice: tr('Prova «Due mani, a turno» nella libreria; puoi anche esercitare una mano alla volta.'),
    minutes: 7,
    suggestedPieceId: 'base/due-mani-a-turno',
  },
  {
    id: 'u6-insieme',
    unit: 6,
    title: tr('Insieme: note lunghe a sinistra'),
    goal: tr('Suonare una melodia con la destra mentre la sinistra tiene note lunghe.'),
    explanation: [
      tr('Il primo passo per suonare a due mani: la sinistra tiene una nota lunga mentre la destra si muove.'),
      tr('Quando due note cadono insieme, l’app aspetta che le premi entrambe quasi nello stesso momento.'),
      tr('Se è difficile, esercita prima una mano sola con il selettore «Mani»: è un modo normale di studiare.'),
    ],
    explanationChild: [tr('Ora le mani suonano insieme: la sinistra tiene una nota lunga, la destra canta la melodia.'), tr('Se è difficile vai pianissimo: ti aspetto.')],
    example: {
      title: tr('Melodia su nota tenuta'),
      tempo: 66,
      rh: 'C4@1:q D4:q E4:q D4:q | C4:w',
      lh: 'C3@5:w | C3:w',
    },
    exercise: {
      kind: 'play',
      intro: tr('Le note che cadono insieme vanno premute insieme.'),
      introChild: tr('Quando si accendono due tasti, premili insieme.'),
      mode: 'wait',
      spec: {
        title: tr('Melodia su note lunghe'),
        tempo: 66,
        rh: 'C4@1:q D4:q E4:q D4:q | C4:h E4:h | D4:q E4:q D4:q C4:q | C4:w',
        lh: 'C3@5:w | C3:h G3@1:h | G3:w | C3:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Un’altra melodia sulle stesse note lunghe.'),
      introChild: tr('Un’altra melodia, con le stesse note lunghe.'),
      mode: 'wait',
      spec: {
        title: tr('Melodia su note lunghe, variazione'),
        tempo: 66,
        rh: 'E4:q D4:q C4:q D4:q | E4:h C4:h | D4:q D4:q E4:q D4:q | C4:w',
        lh: 'C3:w | C3:h G3:h | G3:w | C3:w',
      },
    },
    advice: tr('Un brano adatto: «Au clair de la lune», con la sinistra su note lunghe.'),
    minutes: 8,
    suggestedPieceId: 'base/au-clair-de-la-lune',
  },
  {
    id: 'u7-accordo-do',
    unit: 7,
    title: tr('L’accordo di Do'),
    goal: tr('Suonare insieme Do, Mi e Sol con una mano.'),
    explanation: [
      tr('Un accordo è formato da più note suonate insieme. L’accordo di Do maggiore è Do–Mi–Sol: un tasto sì e uno no.'),
      tr('Con la destra usa le dita 1, 3 e 5; con la sinistra 5, 3 e 1.'),
      tr('L’app accetta l’accordo se le note arrivano entro una breve finestra di tempo; una nota tenuta da prima non conta come nuovo attacco.'),
    ],
    explanationChild: [tr('Un accordo sono più tasti premuti insieme.'), tr('Do, Mi e Sol: salta un tasto bianco tra l’uno e l’altro.')],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Accordo di Do'), tempo: 66, rh: 'C4:q E4:q G4:q r:q | C4@1+E4@3+G4@5:w' },
    exercise: {
      kind: 'play',
      intro: tr('Premi le tre note insieme, poi separate, poi di nuovo insieme.'),
      introChild: tr('Premi i tre tasti insieme, poi uno alla volta, poi ancora insieme.'),
      mode: 'wait',
      spec: {
        title: tr('Accordo di Do (destra)'),
        tempo: 66,
        rh: 'C4@1+E4@3+G4@5:h r:h | C4+E4+G4:h r:h | C4:q E4:q G4:q r:q | C4+E4+G4:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Lo stesso accordo con la sinistra.'),
      introChild: tr('Lo stesso accordo, con la mano sinistra.'),
      mode: 'wait',
      spec: {
        title: tr('Accordo di Do (sinistra)'),
        tempo: 66,
        lh: 'C3@5+E3@3+G3@1:h r:h | C3+E3+G3:w | C3:q E3:q G3:h | C3+E3+G3:w',
      },
    },
    advice: tr('Con un accordo nella sinistra puoi già accompagnare una melodia.'),
    minutes: 7,
  },
  {
    id: 'u7-accompagnamento',
    unit: 7,
    title: tr('Melodia e accompagnamento'),
    goal: tr('Accompagnare una melodia con due accordi nella mano sinistra.'),
    explanation: [
      tr('La sinistra alterna due accordi: Do–Mi–Sol e Si–Re–Sol. Tra l’uno e l’altro il pollice resta sul Sol.'),
      tr('La destra suona la melodia. Studia prima le mani separate, poi insieme e lentamente.'),
    ],
    explanationChild: [tr('La sinistra suona due accordi, uno dopo l’altro. Il pollice resta sempre sul Sol.'), tr('La destra canta la melodia. Vai piano: è la tappa più difficile.')],
    notMeasured: FINGERS_NOTE,
    example: {
      title: tr('Due accordi'),
      tempo: 63,
      lh: 'C3+E3+G3:w | B2+D3+G3:w',
    },
    exercise: {
      kind: 'play',
      intro: tr('Sul primo battito di ogni battuta le mani suonano insieme.'),
      introChild: tr('Quando si accendono più tasti, premili tutti insieme.'),
      mode: 'wait',
      spec: {
        title: tr('Melodia accompagnata'),
        tempo: 63,
        rh: 'E4@3:q E4:q G4@5:h | F4@4:q F4:q D4@2:h | D4:q D4:q G4:h | E4:q D4:q C4@1:h',
        lh: 'C3+E3+G3:w | B2+D3+G3:w | B2+D3+G3:w | C3+E3+G3:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Un’altra melodia sugli stessi accordi.'),
      introChild: tr('Un’altra melodia, con gli stessi accordi.'),
      mode: 'wait',
      spec: {
        title: tr('Melodia accompagnata, variazione'),
        tempo: 63,
        rh: 'C4:q E4:q G4:h | F4:q D4:q D4:h | G4:q F4:q E4:q D4:q | C4:w',
        lh: 'C3+E3+G3:w | B2+D3+G3:w | B2+D3+G3:w | C3+E3+G3:w',
      },
    },
    advice: tr('Hai completato la prima parte del percorso. Dall’unità 8 arrivano le note più veloci, i tasti neri e nuovi accordi.'),
    minutes: 8,
    suggestedPieceId: 'base/primi-accordi',
  },
  {
    id: 'u8-crome',
    unit: 8,
    title: tr('Le crome: due note in un battito'),
    goal: tr('Suonare due note per battito restando sul metronomo.'),
    explanation: [
      tr('La croma dura mezzo battito: in un battito ce ne stanno due. Spesso sono scritte a coppie, unite da una barretta.'),
      tr('Conta «u-no e du-e e»: i numeri cadono sul clic del metronomo, le «e» a metà strada.'),
      tr('Per le prime prove vale qualunque tasto: conta solo il momento dell’attacco.'),
    ],
    explanationChild: [tr('Le crome sono note veloci: due per ogni tic.'), tr('Dì «ta-ta» per due crome e «taa» per una nota normale.')],
    example: { title: tr('Semiminime e crome'), tempo: 72, rh: 'C4:q C4:e C4:e C4:q C4:e C4:e | C4:h C4:h' },
    exercise: {
      kind: 'rhythm',
      intro: tr('Vale qualunque tasto: sulle crome, due attacchi per battito.'),
      introChild: tr('Premi un tasto qualsiasi: sulle note veloci, due volte per ogni tic.'),
      bpm: 66,
      spec: { title: tr('Due per battito'), tempo: 66, rh: 'C4:q C4:q C4:e C4:e C4:q | C4:e C4:e C4:e C4:e C4:h | C4:q C4:e C4:e C4:q C4:e C4:e | C4:w' },
    },
    check: {
      kind: 'play',
      intro: tr('Ora con le note giuste, a tempo.'),
      introChild: tr('Ora con i tasti giusti, insieme ai tic.'),
      mode: 'timed',
      bpm: 66,
      spec: { title: tr('Crome in salita e in discesa'), tempo: 66, rh: 'C4@1:q D4@2:e E4@3:e F4@4:q E4:e D4:e | C4:e D4:e E4:e F4:e G4@5:h | G4:q F4:e E4:e D4:q E4:e D4:e | C4:w' },
    },
    advice: tr('Le crome tornano in «Fra Martino» e nello studio «Crome in fila».'),
    minutes: 7,
    suggestedPieceId: 'base/crome-in-fila',
  },
  {
    id: 'u8-punto',
    unit: 8,
    title: tr('La nota col punto'),
    goal: tr('Suonare la semiminima col punto seguita da una croma.'),
    explanation: [
      tr('Il punto allunga la nota di metà del suo valore: la semiminima col punto dura un battito e mezzo.'),
      tr('Di solito è seguita da una croma: insieme fanno due battiti. Conta «u-no e du-E»: la croma cade sull’ultima «e».'),
      tr('È il ritmo che apre «Il ponte di Londra» e «Astro del ciel».'),
    ],
    explanationChild: [tr('Il puntino allunga la nota: dura un tic e mezzo.'), tr('Poi arriva una nota corta corta. Insieme fanno «taaa-ti».')],
    example: { title: tr('Lunga e corta'), tempo: 72, rh: 'C4:q. C4:e C4:h | E4:q. D4:e C4:h' },
    exercise: {
      kind: 'rhythm',
      intro: tr('Vale qualunque tasto: tieni la nota col punto fin oltre il secondo clic.'),
      introChild: tr('Premi un tasto qualsiasi: la nota col puntino è lunga, quella dopo è corta.'),
      bpm: 66,
      spec: { title: tr('Lunga, corta'), tempo: 66, rh: 'C4:q. C4:e C4:q C4:q | C4:q. C4:e C4:h | C4:q C4:q C4:q. C4:e | C4:w' },
    },
    check: {
      kind: 'play',
      intro: tr('Una melodia con il ritmo lunga–corta.'),
      introChild: tr('Una melodia con la nota lunga e quella corta.'),
      mode: 'timed',
      bpm: 66,
      spec: { title: tr('Melodia col punto'), tempo: 66, rh: 'E4@3:q. D4@2:e C4@1:q D4:q | E4:q. F4@4:e G4@5:h | F4:q. E4:e D4:q E4:q | C4:w' },
    },
    advice: tr('Lo studio «Il punto» e «Il ponte di Londra» usano questo ritmo.'),
    minutes: 7,
    suggestedPieceId: 'base/il-punto',
  },
  {
    id: 'u9-allargare',
    unit: 9,
    title: tr('Allargare la mano: fino al La'),
    goal: tr('Raggiungere il La con il mignolo senza spostare il pollice dal Do.'),
    explanation: [
      tr('Finora ogni dito aveva il suo tasto. Molte melodie però salgono di una nota oltre il Sol: basta aprire un po’ la mano e il mignolo arriva al La.'),
      tr('Il pollice resta sul Do: è la mano che si allarga, non il braccio che si sposta. Con la mano aperta il quarto dito suona il Sol e il mignolo il La.'),
    ],
    explanationChild: [tr('Certe canzoni vogliono un tasto in più: il La.'), tr('Apri la mano come un ventaglio: il mignolo arriva al La e il pollice non si muove.')],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Fino al La'), tempo: 72, rh: 'C4@1:q D4@2:q E4@3:q G4@4:q | A4@5:h G4@4:h' },
    exercise: {
      kind: 'play',
      intro: tr('Sali fino al La e torna: il quarto dito suona il Sol, il mignolo il La.'),
      introChild: tr('Sali fino al La e torna giù. Ti aspetto io.'),
      mode: 'wait',
      spec: { title: tr('Fino al La e ritorno'), tempo: 72, rh: 'C4@1:q D4@2:q E4@3:q G4@4:q | A4@5:h G4@4:h | A4@5:q G4@4:q E4@3:q D4@2:q | C4@1:w' },
    },
    check: {
      kind: 'play',
      intro: tr('Una frase che tocca il La due volte.'),
      introChild: tr('Una piccola melodia che sale due volte fino al La.'),
      mode: 'wait',
      spec: { title: tr('Due volte il La'), tempo: 72, rh: 'E4@3:q G4@4:q G4:q A4@5:q | G4:q E4@3:q C4@1:h | D4@2:q E4:q G4@4:q A4@5:q | G4:h C4@1:h' },
    },
    advice: tr('Con la mano allargata più avanti suonerai «Oh! Susanna».'),
    minutes: 6,
  },
  {
    id: 'u9-scala',
    unit: 9,
    title: tr('Il passaggio del pollice: la scala di Do'),
    goal: tr('Suonare la scala di Do su un’ottava con la mano destra, passando il pollice sotto.'),
    explanation: [
      tr('Otto note, cinque dita: per salire da Do a Do il pollice passa sotto il terzo dito. La diteggiatura è 1 2 3, poi 1 2 3 4 5.'),
      tr('Scendendo è il contrario: 5 4 3 2 1, poi il terzo dito scavalca il pollice e chiude con 3 2 1.'),
      tr('Tieni il polso alla stessa altezza: è il pollice a muoversi, non il gomito.'),
    ],
    explanationChild: [
      tr('Per salire da un Do all’altro le dita non bastano: dopo il terzo dito il pollice passa sotto, come in un tunnel.'),
      tr('Per scendere, il terzo dito salta sopra il pollice.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Scala di Do'), tempo: 72, rh: 'C4@1:q D4@2:q E4@3:q F4@1:q | G4@2:q A4@3:q B4@4:q C5@5:q' },
    exercise: {
      kind: 'play',
      intro: tr('Sali e scendi lentamente. Sul Fa passa il pollice; scendendo, dopo il Fa scavalca con il terzo dito.'),
      introChild: tr('Sali e scendi piano. Sul Fa il pollice passa sotto.'),
      mode: 'wait',
      spec: {
        title: tr('Scala di Do, su e giù'),
        tempo: 72,
        rh: 'C4@1:q D4@2:q E4@3:q F4@1:q | G4@2:q A4@3:q B4@4:q C5@5:q | C5@5:q B4@4:q A4@3:q G4@2:q | F4@1:q E4@3:q D4@2:q C4@1:q',
      },
    },
    check: {
      kind: 'play',
      intro: tr('La stessa scala, a tempo e lentamente.'),
      introChild: tr('La stessa scala, insieme ai tic.'),
      mode: 'timed',
      bpm: 63,
      spec: {
        title: tr('Scala di Do a tempo'),
        tempo: 63,
        rh: 'C4@1:q D4@2:q E4@3:q F4@1:q | G4@2:q A4@3:q B4@4:q C5@5:q | C5@5:q B4@4:q A4@3:q G4@2:q | F4@1:q E4@3:q D4@2:q C4@1:q',
      },
    },
    advice: tr('Nell’Allenamento trovi le scale nelle altre tonalità, con il tempo che sale un poco alla volta.'),
    minutes: 7,
    suggestedPieceId: 'base/scala-e-ritorno',
  },
  {
    id: 'u10-alterazioni',
    unit: 10,
    title: tr('Diesis e bemolle'),
    goal: tr('Trovare e leggere le note sui tasti neri.'),
    explanation: [
      tr('Il diesis (♯) alza la nota di un semitono: è il tasto subito a destra, quasi sempre nero. Il bemolle (♭) la abbassa: è il tasto subito a sinistra.'),
      tr('Ogni tasto nero ha quindi due nomi: Fa diesis e Sol bemolle sono lo stesso tasto.'),
      tr('Sullo spartito l’alterazione vale fino alla fine della battuta; se è scritta accanto alla chiave, vale per tutto il brano.'),
    ],
    explanationChild: [
      tr('Il diesis porta la nota sul tasto nero a destra. Il bemolle sul tasto nero a sinistra.'),
      tr('Così anche i tasti neri hanno un nome: anzi, ne hanno due!'),
    ],
    example: { title: tr('Fa, Fa diesis, Sol'), tempo: 66, rh: 'F4:q F#4:q G4:h | B4:q Bb4:q A4:h' },
    exercise: {
      kind: 'find',
      intro: tr('Trova i tasti neri con il loro nome.'),
      introChild: tr('Trova i tasti neri che ti chiedo.'),
      targets: [
        { prompt: tr('Premi un Fa diesis'), accept: { pcs: [6] }, hint: tr('Il primo nero del gruppo di tre: subito a destra del Fa.') },
        { prompt: tr('Premi un Si bemolle'), accept: { pcs: [10] }, hint: tr('L’ultimo nero del gruppo di tre: subito a sinistra del Si.') },
        { prompt: tr('Premi un Do diesis'), accept: { pcs: [1] }, hint: tr('Il primo nero del gruppo di due: subito a destra del Do.') },
        { prompt: tr('Premi un Mi bemolle'), accept: { pcs: [3] }, hint: tr('Il secondo nero del gruppo di due: subito a sinistra del Mi.') },
        { prompt: tr('Premi un Sol diesis'), accept: { pcs: [8] }, hint: tr('Il nero in mezzo al gruppo di tre: subito a destra del Sol.') },
      ],
    },
    check: {
      kind: 'play',
      intro: tr('Una frase con il Fa diesis: la mano parte dal Re.'),
      introChild: tr('Una piccola melodia con un tasto nero: il Fa diesis.'),
      mode: 'wait',
      view: 'both',
      spec: { title: tr('Con il Fa diesis'), tempo: 72, rh: 'D4@1:q E4@2:q F#4@3:q G4@4:q | A4@5:h F#4@3:h | G4@4:q F#4:q E4:q D4:q | D4:w' },
    },
    advice: tr('Il Fa diesis è la nota che distingue la tonalità di Sol: è l’argomento della prossima lezione.'),
    minutes: 6,
  },
  {
    id: 'u10-sol',
    unit: 10,
    title: tr('Suonare in Sol'),
    goal: tr('Suonare una melodia in Sol maggiore, con il Fa diesis in chiave.'),
    explanation: [
      tr('In Sol maggiore tutti i Fa sono diesis. Per non scriverlo ogni volta, il diesis si mette una volta sola all’inizio del rigo, accanto alla chiave: è l’armatura di chiave.'),
      tr('Per le prime melodie in Sol metti il pollice destro sul Re: le dita cadono su Re, Mi, Fa diesis, Sol e La, con il terzo dito sul tasto nero.'),
      tr('Quando vedi un Fa sul rigo, ricordati dell’armatura: si suona sul tasto nero.'),
    ],
    explanationChild: [
      tr('Qui la mano parte dal Re, e il dito di mezzo sta su un tasto nero.'),
      tr('C’è un diesis all’inizio del rigo: vuol dire che tutti i Fa si suonano sul tasto nero.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Cinque note da Re'), tempo: 72, key: { fifths: 1 }, rh: 'D4@1:q E4@2:q F#4@3:q G4@4:q | A4@5:h G4@4:h' },
    exercise: {
      kind: 'play',
      intro: tr('Il diesis è in chiave: ogni Fa che leggi è sul tasto nero.'),
      introChild: tr('Ogni Fa che vedi si suona sul tasto nero.'),
      mode: 'wait',
      spec: {
        title: tr('In Sol, passo dopo passo'),
        tempo: 72,
        key: { fifths: 1 },
        rh: 'D4@1:q E4@2:q F#4@3:q G4@4:q | A4@5:h F#4@3:h | G4@4:q F#4:q E4:q D4:q | G4@4:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Un’altra melodia in Sol.'),
      introChild: tr('Un’altra melodia con il Fa sul tasto nero.'),
      mode: 'wait',
      spec: {
        title: tr('In Sol, con qualche salto'),
        tempo: 72,
        key: { fifths: 1 },
        rh: 'G4@4:q F#4@3:q G4:q A4@5:q | G4:h D4@1:h | E4@2:q F#4@3:q G4:q F#4:q | G4@4:w',
      },
    },
    advice: tr('Prova lo studio «Passeggiata in Sol»: ha il Fa diesis in chiave.'),
    minutes: 7,
    suggestedPieceId: 'base/passeggiata-in-sol',
  },
  {
    id: 'u11-fa-sol',
    unit: 11,
    title: tr('Gli accordi di Fa e di Sol settima'),
    goal: tr('Passare da Do a Fa e a Sol settima con la mano sinistra, muovendo le dita il meno possibile.'),
    explanation: [
      tr('Con tre accordi si accompagnano moltissime canzoni: Do, Fa e Sol settima.'),
      tr('Per non saltare, si suonano vicini. Da Do–Mi–Sol a Fa: il mignolo resta sul Do, le altre dita salgono a Fa e La (Do–Fa–La).'),
      tr('Per Sol settima il pollice resta sul Sol, il mignolo scende al Si e l’indice prende il Fa (Si–Fa–Sol).'),
    ],
    explanationChild: [
      tr('Oggi impari due accordi nuovi, vicini a quello di Do.'),
      tr('Nel primo il mignolo resta fermo sul Do; nel secondo resta fermo il pollice sul Sol.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Do, Fa, Sol settima, Do'), tempo: 60, lh: 'C3@5+E3@3+G3@1:h C3@5+F3@2+A3@1:h | B2@5+F3@2+G3@1:h C3@5+E3@3+G3@1:h' },
    exercise: {
      kind: 'play',
      intro: tr('Un accordo per battuta, poi due. Guarda quale dito resta fermo.'),
      introChild: tr('Un accordo alla volta. Ti aspetto io.'),
      mode: 'wait',
      spec: {
        title: tr('Tre accordi vicini'),
        tempo: 60,
        lh: 'C3@5+E3@3+G3@1:w | C3@5+F3@2+A3@1:w | C3@5+E3@3+G3@1:w | B2@5+F3@2+G3@1:w | C3+E3+G3:h C3+F3+A3:h | C3+E3+G3:h B2+F3+G3:h | C3+E3+G3:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('I tre accordi in un altro ordine.'),
      introChild: tr('Gli stessi accordi, mescolati.'),
      mode: 'wait',
      spec: { title: tr('Tre accordi mescolati'), tempo: 60, lh: 'C3@5+E3@3+G3@1:h C3@5+F3@2+A3@1:h | C3+E3+G3:h B2@5+F3@2+G3@1:h | C3+F3+A3:h B2+F3+G3:h | C3+E3+G3:w' },
    },
    advice: tr('Nell’Allenamento, «Accompagnamento» ti fa provare gli accordi su un brano intero.'),
    minutes: 8,
  },
  {
    id: 'u11-tre-accordi',
    unit: 11,
    title: tr('Accompagnare con tre accordi'),
    goal: tr('Suonare una melodia con la destra mentre la sinistra cambia tra Do, Fa e Sol settima.'),
    explanation: [
      tr('La sinistra suona un accordo all’inizio della battuta e lo tiene; la destra canta la melodia.'),
      tr('Guarda prima dove cambia l’accordo: è lì che le due mani devono arrivare insieme.'),
      tr('Studia prima le mani separate. Poi insieme, molto lentamente.'),
    ],
    explanationChild: [tr('La sinistra suona gli accordi, la destra la melodia.'), tr('Vai pianissimo: quando cambia l’accordo le mani partono insieme.')],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Tre accordi in fila'), tempo: 60, lh: 'C3+E3+G3:w | C3+F3+A3:w | B2+F3+G3:w | C3+E3+G3:w' },
    exercise: {
      kind: 'play',
      intro: tr('All’inizio di ogni battuta le mani suonano insieme: accordo a sinistra, melodia a destra.'),
      introChild: tr('Quando si accendono più tasti, premili tutti insieme.'),
      mode: 'wait',
      spec: {
        title: tr('Melodia su tre accordi'),
        tempo: 60,
        rh: 'E4@3:q G4@5:q E4:q C4@1:q | F4@4:q F4:q C4@1:h | D4@2:q F4@4:q D4:h | C4@1:w',
        lh: 'C3@5+E3@3+G3@1:w | C3@5+F3@2+A3@1:w | B2@5+F3@2+G3@1:w | C3+E3+G3:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Un’altra melodia sugli stessi tre accordi.'),
      introChild: tr('Un’altra melodia, con gli stessi accordi.'),
      mode: 'wait',
      spec: {
        title: tr('Melodia su tre accordi, variazione'),
        tempo: 60,
        rh: 'G4@5:q E4@3:q C4@1:h | F4@4:q E4:q F4:h | D4@2:q E4:q F4:q D4:q | C4:w',
        lh: 'C3+E3+G3:w | C3+F3+A3:w | B2+F3+G3:w | C3+E3+G3:w',
      },
    },
    advice: tr('Lo studio «Tre accordi» e «Oh! Susanna» usano proprio Do, Fa e Sol settima.'),
    minutes: 9,
    suggestedPieceId: 'base/tre-accordi',
  },
  {
    id: 'u12-tre-quarti',
    unit: 12,
    title: tr('Il tempo in tre'),
    goal: tr('Contare e suonare in tre quarti, con l’accento sul primo battito.'),
    explanation: [
      tr('Finora ogni battuta aveva quattro battiti. In tre quarti ne ha tre: «UNO due tre, UNO due tre», come nel valzer.'),
      tr('La minima col punto dura tre battiti: riempie da sola tutta la battuta.'),
      tr('Il metronomo dell’app segna più forte il primo battito: usalo per sentire dove comincia ogni battuta.'),
    ],
    explanationChild: [tr('Qui si conta fino a tre: UNO due tre, UNO due tre. È il passo del valzer.'), tr('La nota bianca col puntino dura tre tic: tutta la battuta.')],
    example: { title: tr('Uno, due, tre'), tempo: 84, time: [3, 4], rh: 'C4:q E4:q G4:q | E4:h. | C4:q E4:q G4:q | C4:h.' },
    exercise: {
      kind: 'rhythm',
      intro: tr('Vale qualunque tasto: tre battiti per battuta.'),
      introChild: tr('Premi un tasto qualsiasi e conta fino a tre.'),
      bpm: 80,
      spec: { title: tr('Contare in tre'), tempo: 80, time: [3, 4], rh: 'C4:q C4:q C4:q | C4:h C4:q | C4:q C4:q C4:q | C4:h. | C4:h C4:q | C4:q C4:h | C4:q C4:q C4:q | C4:h.' },
    },
    check: {
      kind: 'play',
      intro: tr('Un piccolo valzer, a tempo.'),
      introChild: tr('Un piccolo valzer, insieme ai tic.'),
      mode: 'timed',
      bpm: 80,
      spec: {
        title: tr('Primo valzer'),
        tempo: 80,
        time: [3, 4],
        rh: 'C4@1:q E4@3:q G4@5:q | G4:h E4:q | F4@4:q D4@2:q F4:q | E4:h. | C4:q E4:q G4:q | G4:h F4:q | E4:q D4:q D4:q | C4:h.',
      },
    },
    advice: tr('Lo studio «Piccolo valzer» e «Astro del ciel» sono in tre quarti.'),
    minutes: 7,
    suggestedPieceId: 'base/piccolo-valzer',
  },
  {
    id: 'u12-levare',
    unit: 12,
    title: tr('Partire in levare'),
    goal: tr('Cominciare una melodia prima del primo battito forte.'),
    explanation: [
      tr('Non tutte le melodie partono sull’«uno». Alcune cominciano con una o due note prima: è il levare, o anacrusi.'),
      tr('Sullo spartito la prima battuta è incompleta: contiene solo le note della rincorsa.'),
      tr('Durante il conteggio iniziale conta fino al battito giusto: in tre quarti con un battito di levare si entra dopo «uno, due».'),
    ],
    explanationChild: [tr('Certe canzoni partono con una rincorsa: una nota prima del tic forte.'), tr('«Tanti auguri a te» fa così: «Tan-ti» è la rincorsa.')],
    example: { title: tr('Con la rincorsa'), tempo: 84, time: [3, 4], pickup: 1, rh: 'C4:q | E4:h C4:q | G4:h E4:q | C4:h.' },
    exercise: {
      kind: 'play',
      intro: tr('La prima nota è la rincorsa: l’accento cade sulla seconda.'),
      introChild: tr('La prima nota è la rincorsa. Poi UNO due tre.'),
      mode: 'wait',
      spec: {
        title: tr('Rincorsa e via'),
        tempo: 80,
        time: [3, 4],
        pickup: 1,
        rh: 'C4@1:q | E4@3:h C4:q | G4@5:h E4:q | F4@4:q E4:q D4@2:q | C4:h C4:q | E4:h C4:q | G4:h E4:q | D4:q E4:q D4:q | C4:h.',
      },
    },
    check: {
      kind: 'play',
      intro: tr('A tempo: ascolta il conteggio ed entra sull’ultimo battito.'),
      introChild: tr('Insieme ai tic: parti sull’ultimo tic del conteggio.'),
      mode: 'timed',
      bpm: 80,
      spec: {
        title: tr('In levare, a tempo'),
        tempo: 80,
        time: [3, 4],
        pickup: 1,
        rh: 'G4@5:q | E4@3:h G4:q | E4:h C4@1:q | D4@2:q E4:q F4@4:q | E4:h G4:q | E4:h G4:q | E4:h C4:q | D4:q F4:q D4:q | C4:h.',
      },
    },
    advice: tr('«Tanti auguri a te» e «Amazing Grace» partono in levare.'),
    minutes: 8,
    suggestedPieceId: 'base/amazing-grace',
  },
  {
    id: 'u13-legato',
    unit: 13,
    title: tr('Il legato: le note si danno la mano'),
    goal: tr('Suonare una frase legata: ogni tasto si alza solo quando è sceso il successivo.'),
    explanation: [
      tr('Legato vuol dire «unito»: tra una nota e l’altra non c’è silenzio. Il dito lascia il tasto nell’istante in cui il dito successivo abbassa il suo, come quando cammini: un piede si alza mentre l’altro appoggia.'),
      tr('Sullo spartito il legato è un arco sopra le note. Dove l’arco finisce la mano si alza un istante: è il respiro della musica.'),
      tr('Prova a cantare la frase mentre la suoni: dove ti viene da prendere fiato, lì finisce l’arco.'),
    ],
    explanationChild: [
      tr('Legato vuol dire che le note si tengono per mano: non lasciare un tasto finché non hai premuto quello dopo.'),
      tr('Alla fine della frase alza la mano piano, come per respirare.'),
    ],
    notMeasured: TOUCH_NOTE,
    example: { title: tr('Una frase legata'), tempo: 66, rh: '(E4@3:q F4:q G4@5:h) | (F4:q E4:q D4@2:h) | (C4@1:q D4:q E4:q G4@5:q | E4@3:w)' },
    exercise: {
      kind: 'play',
      intro: tr('Quattro frasi, ognuna sotto il suo arco e chiusa da una pausa: suona legato dentro l’arco e alza la mano nella pausa.'),
      introChild: tr('Quattro frasi. Dentro la frase le note si tengono per mano; nella pausa la mano respira.'),
      mode: 'wait',
      spec: {
        title: tr('Quattro frasi, quattro respiri'),
        tempo: 66,
        rh: '(C4@1:q D4:q E4:q F4:q | G4@5:h) r:h | (G4@5:q F4:q E4:q D4:q | C4@1:h) r:h | (E4@3:q G4@5:q F4@4:q D4@2:q | E4@3:h) r:h | (D4@2:q F4@4:q E4@3:q D4@2:q | C4@1:w)',
      },
    },
    check: {
      kind: 'play',
      intro: tr('A tempo: tieni ogni nota fino alla successiva, senza correre.'),
      introChild: tr('Insieme ai tic, con le note che si tengono per mano.'),
      mode: 'timed',
      bpm: 66,
      spec: { title: tr('Legato a tempo'), tempo: 66, rh: '(E4@3:q D4:q C4@1:q D4:q | E4:q F4:q G4@5:h) | (F4@4:q E4:q D4:q C4:q | D4@2:h C4@1:h)' },
    },
    advice: tr('La «Ninna nanna» di Brahms, nella libreria, è tutta da suonare legata.'),
    minutes: 7,
    suggestedPieceId: 'base/ninna-nanna',
  },
  {
    id: 'u13-staccato',
    unit: 13,
    title: tr('Lo staccato: note corte e leggere'),
    goal: tr('Suonare note staccate, corte e leggere, e alternarle a note legate.'),
    explanation: [
      tr('Staccato è il contrario di legato: la nota dura pochissimo e lascia un po’ di silenzio prima della successiva. Si scrive con un puntino sopra o sotto la nota: non confonderlo con il punto di fianco alla nota, che invece la allunga.'),
      tr('Il tasto si tocca e si lascia subito, come se scottasse. Il polso resta morbido e il dito non picchia: staccato non vuol dire forte.'),
      tr('Legato e staccato insieme danno carattere alla musica: una frase che canta, una che saltella.'),
    ],
    explanationChild: [
      tr('Staccato vuol dire note corte corte: tocca il tasto e via, come una pallina che rimbalza.'),
      tr('Non serve picchiare: basta lasciare subito il tasto.'),
    ],
    notMeasured: TOUCH_NOTE,
    example: { title: tr('Prima legato, poi staccato'), tempo: 72, rh: '(C4:q D4:q E4:q F4:q | G4:h) r:h | G4:q! F4:q! E4:q! D4:q! | C4:h r:h' },
    exercise: {
      kind: 'play',
      intro: tr('Ogni nota ha il puntino dello staccato: è corta e seguita da un piccolo silenzio. Tocca e lascia.'),
      introChild: tr('Fai rimbalzare le dita: tocca il tasto e lascialo subito.'),
      mode: 'wait',
      spec: {
        title: tr('Rimbalzi'),
        tempo: 72,
        rh: 'C4@1:q! E4@3:q! G4@5:q! E4:q! | C4:q! E4:q! G4:h | F4@4:q! D4@2:q! F4:q! D4:q! | E4@3:q! C4@1:q! C4:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('A tempo: una battuta che canta, una che saltella.'),
      introChild: tr('Una battuta legata e una che rimbalza, insieme ai tic.'),
      mode: 'timed',
      bpm: 72,
      spec: { title: tr('Canta, poi saltella'), tempo: 72, rh: '(E4@3:q F4:q G4@5:h) | G4:q! E4:q! C4@1:h | (D4@2:q E4:q F4@4:h) | F4:q! D4:q! C4@1:h' },
    },
    advice: tr('Riprendi un brano che sai già e suonalo una volta tutto legato e una volta tutto staccato: sentirai due caratteri diversi.'),
    minutes: 7,
    suggestedPieceId: 'base/canta-e-saltella',
  },
  {
    id: 'u14-la-minore',
    unit: 14,
    title: tr('La posizione di La minore'),
    goal: tr('Suonare melodie con le cinque dita da La a Mi e riconoscere il colore del modo minore.'),
    explanation: [
      tr('Finora quasi tutto era in Do maggiore. Sposta le cinque dita un po’ più giù, da La a Mi: gli stessi tasti bianchi, ma un colore diverso, più scuro e raccolto. È La minore.'),
      tr('La differenza sta nella terza nota. Da Do a Mi ci sono quattro semitoni (terza maggiore); da La a Do solo tre (terza minore). È quella distanza più stretta a dare il carattere minore.'),
      tr('La minore è la «relativa» di Do maggiore: usano le stesse note e in chiave non c’è nessuna alterazione.'),
    ],
    explanationChild: [
      tr('Sposta la mano: il pollice va sul La, appena sotto il Do. Senti? La musica diventa un po’ misteriosa.'),
      tr('Si chiama La minore. I tasti sono ancora tutti bianchi.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Do maggiore, poi La minore'), tempo: 66, rh: 'C4:q D4:q E4:q D4:q | C4:w | A3:q B3:q C4:q B3:q | A3:w' },
    exercise: {
      kind: 'play',
      intro: tr('Pollice sul La sotto il Do centrale: un dito per tasto, da La a Mi.'),
      introChild: tr('Pollice sul La: un dito per ogni tasto, fino al Mi.'),
      mode: 'wait',
      spec: {
        title: tr('Cinque dita in La minore'),
        tempo: 66,
        key: { fifths: 0, mode: 'minor' },
        rh: 'A3@1:q B3@2:q C4@3:q D4@4:q | E4@5:h C4@3:h | D4@4:q C4:q B3@2:q A3@1:q | A3:w | E4@5:q E4:q D4:q C4:q | B3@2:h D4@4:h | C4@3:q B3:q A3@1:q B3:q | A3:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('A tempo, nella stessa posizione.'),
      introChild: tr('La stessa posizione, insieme ai tic.'),
      mode: 'timed',
      bpm: 66,
      spec: { title: tr('Melodia in La minore'), tempo: 66, key: { fifths: 0, mode: 'minor' }, rh: 'A3@1:q C4@3:q E4@5:h | D4@4:q C4:q B3@2:h | C4@3:q B3:q A3@1:q C4:q | B3@2:h A3@1:h' },
    },
    advice: tr('Lo studio «Sera d’inverno», nella libreria, resta tutto in questa posizione.'),
    minutes: 7,
    suggestedPieceId: 'base/sera-d-inverno',
  },
  {
    id: 'u14-sol-diesis',
    unit: 14,
    title: tr('Il Sol diesis e gli accordi di La minore'),
    goal: tr('Usare il Sol diesis che porta al La e accompagnare con gli accordi di La minore e di Mi.'),
    explanation: [
      tr('In La minore il Sol viene spesso alzato a Sol diesis: è il tasto nero subito sotto il La, e «tira» verso il La più del Sol naturale. Lo trovi scritto con il diesis accanto alla nota, non in chiave.'),
      tr('I due accordi di casa sono La minore (La–Do–Mi) e Mi (Mi–Sol diesis–Si). Con la sinistra si suonano vicini: da La–Do–Mi il pollice resta sul Mi e le altre due dita scendono di un tasto (Sol diesis–Si–Mi).'),
      tr('Sono le due armonie su cui poggia l’inizio di «Per Elisa»: là la sinistra le suona una nota alla volta.'),
    ],
    explanationChild: [
      tr('C’è un tasto nero nuovo: il Sol diesis, appena sotto il La.'),
      tr('Con la sinistra suoni due accordi: nel secondo il pollice resta fermo e le altre due dita scendono di un tasto.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('La minore, Mi, La minore'), tempo: 60, key: { fifths: 0, mode: 'minor' }, lh: 'A2@5+C3@3+E3@1:h G#2@5+B2@3+E3@1:h | A2+C3+E3:w' },
    exercise: {
      kind: 'play',
      intro: tr('La destra passa dal Sol diesis; la sinistra cambia accordo una volta per battuta.'),
      introChild: tr('La destra tocca il tasto nero; la sinistra suona un accordo per battuta.'),
      mode: 'wait',
      spec: {
        title: tr('Il Sol diesis che sale al La'),
        tempo: 63,
        key: { fifths: 0, mode: 'minor' },
        rh: 'A4@3:q G#4@2:q A4@3:q B4@4:q | C5@5:h A4@3:h | B4@4:q A4@3:q G#4@2:q B4@4:q | A4@3:w',
        lh: 'A2@5+C3@3+E3@1:w | A2+C3+E3:w | G#2@5+B2@3+E3@1:w | A2+C3+E3:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Gli stessi due accordi sotto un’altra melodia.'),
      introChild: tr('Un’altra melodia, con gli stessi due accordi.'),
      mode: 'wait',
      spec: {
        title: tr('Due accordi sotto una melodia'),
        tempo: 60,
        key: { fifths: 0, mode: 'minor' },
        rh: 'C5@5:q B4@4:q A4@3:h | B4@4:q G#4@2:q B4@4:h | C5@5:q B4:q A4@3:q G#4@2:q | A4@3:w',
        lh: 'A2+C3+E3:w | G#2+B2+E3:w | A2+C3+E3:h G#2+B2+E3:h | A2+C3+E3:w',
      },
    },
    advice: tr('Sei pronto per l’inizio di «Per Elisa»: nella libreria lo trovi in una versione su misura.'),
    minutes: 8,
    suggestedPieceId: 'base/per-elisa',
  },
  {
    id: 'u15-si-bemolle',
    unit: 15,
    title: tr('Il Si bemolle e la scala di Fa'),
    goal: tr('Suonare la scala di Fa maggiore con il Si bemolle e con la sua diteggiatura.'),
    explanation: [
      tr('Ogni scala maggiore ha la stessa forma: tono, tono, semitono, tono, tono, tono, semitono. Partendo dal Fa, per rispettarla la quarta nota deve essere Si bemolle: il tasto nero subito sotto il Si.'),
      tr('In chiave trovi un bemolle sulla riga del Si: vale per tutto il brano e in ogni ottava.'),
      tr('La destra qui non usa la diteggiatura della scala di Do: sale 1 2 3 4 e passa il pollice dopo il quarto dito, che sta sul Si bemolle. Così il pollice non finisce mai su un tasto nero.'),
    ],
    explanationChild: [
      tr('La scala di Fa ha un tasto nero: il Si bemolle, appena sotto il Si.'),
      tr('Il quarto dito va sul tasto nero, poi il pollice passa sotto.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('La scala di Fa'), tempo: 66, key: { fifths: -1 }, rh: 'F4@1:q G4@2:q A4@3:q Bb4@4:q | C5@1:q D5@2:q E5@3:q F5@4:q | F5:q E5:q D5:q C5:q | Bb4:q A4:q G4:q F4:q | F4:w' },
    exercise: {
      kind: 'play',
      intro: tr('Su e giù, lentamente. Guarda dove passa il pollice: dopo il quarto dito.'),
      introChild: tr('Sali e scendi piano. Il pollice passa sotto dopo il tasto nero.'),
      mode: 'wait',
      spec: {
        title: tr('Scala di Fa, su e giù'),
        tempo: 63,
        key: { fifths: -1 },
        rh: 'F4@1:q G4@2:q A4@3:q Bb4@4:q | C5@1:q D5@2:q E5@3:q F5@4:q | F5@4:q E5@3:q D5@2:q C5@1:q | Bb4@4:q A4@3:q G4@2:q F4@1:q | F4:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('A tempo, con le cinque dita da Fa a Do.'),
      introChild: tr('Cinque dita da Fa a Do, insieme ai tic.'),
      mode: 'timed',
      bpm: 63,
      spec: { title: tr('Cinque dita in Fa'), tempo: 63, key: { fifths: -1 }, rh: 'F4@1:q A4@3:q C5@5:h | Bb4@4:q A4:q G4@2:h | A4@3:q Bb4@4:q C5@5:q A4@3:q | G4@2:h F4@1:h' },
    },
    advice: tr('In «Allenamento», alla voce «Scale, accordi, arpeggi», trovi la scala di Fa a mani separate e insieme, con il metronomo.'),
    minutes: 7,
  },
  {
    id: 'u15-accordi-fa',
    unit: 15,
    title: tr('I tre accordi di Fa maggiore'),
    goal: tr('Accompagnare in Fa maggiore con Fa, Si bemolle e Do settima.'),
    explanation: [
      tr('Ogni tonalità ha i suoi tre accordi principali, costruiti sul primo, sul quarto e sul quinto grado della scala. In Do erano Do, Fa e Sol settima; in Fa sono Fa, Si bemolle e Do settima.'),
      tr('La mano fa gli stessi movimenti che conosci: da Fa–La–Do il mignolo resta fermo e le altre dita salgono (Fa–Si bemolle–Re); per Do settima resta fermo il pollice sul Do (Mi–Si bemolle–Do).'),
      tr('Cambia solo il punto di partenza: si chiama trasporto. Una canzone imparata in Do si può suonare in Fa con gli stessi gesti.'),
    ],
    explanationChild: [
      tr('Anche in Fa ci sono tre accordi amici, come in Do.'),
      tr('Le dita fanno gli stessi passi: cambia solo il tasto da cui parti.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Fa, Si bemolle, Do settima, Fa'), tempo: 60, key: { fifths: -1 }, lh: 'F3@5+A3@3+C4@1:h F3@5+Bb3@2+D4@1:h | E3@5+Bb3@2+C4@1:h F3@5+A3@3+C4@1:h' },
    exercise: {
      kind: 'play',
      intro: tr('Un accordo per battuta a sinistra, la melodia a destra.'),
      introChild: tr('La sinistra suona un accordo per battuta, la destra canta.'),
      mode: 'wait',
      spec: {
        title: tr('Melodia in Fa su tre accordi'),
        tempo: 60,
        key: { fifths: -1 },
        rh: 'A4@3:q C5@5:q A4:q F4@1:q | Bb4@4:q Bb4:q F4@1:h | G4@2:q Bb4@4:q G4:h | F4@1:w',
        lh: 'F3@5+A3@3+C4@1:w | F3@5+Bb3@2+D4@1:w | E3@5+Bb3@2+C4@1:w | F3+A3+C4:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('La stessa frase due volte: prima in Do, poi trasportata in Fa.'),
      introChild: tr('La stessa canzoncina due volte: prima dal Do, poi dal Fa.'),
      mode: 'wait',
      spec: {
        title: tr('In Do, poi in Fa'),
        tempo: 60,
        rh: 'E4@3:q G4@5:q E4:q C4@1:q | D4@2:h C4@1:h | A4@3:q C5@5:q A4:q F4@1:q | G4@2:h F4@1:h',
        lh: 'C3+E3+G3:w | B2+F3+G3:h C3+E3+G3:h | F3+A3+C4:w | E3+Bb3+C4:h F3+A3+C4:h',
      },
    },
    advice: tr('«Auld Lang Syne», nella libreria, è in Fa e si accompagna con questi tre accordi, in una posizione un po’ più bassa.'),
    minutes: 8,
    suggestedPieceId: 'base/auld-lang-syne',
  },
  {
    id: 'u16-accordo-spezzato',
    unit: 16,
    title: tr('L’accordo spezzato'),
    goal: tr('Suonare con la sinistra le note di un accordo una dopo l’altra, in modo regolare.'),
    explanation: [
      tr('Un accordo si può suonare tutto insieme oppure «spezzato», una nota alla volta. Le note sono le stesse, ma la musica si mette in movimento.'),
      tr('La mano resta ferma nella posizione dell’accordo: si muovono solo le dita. Tieni il polso morbido e lascia che la mano dondoli appena da un dito all’altro.'),
      tr('Prima suona l’accordo intero per trovare la posizione, poi spezzalo: basso, mezzo, alto, mezzo.'),
    ],
    explanationChild: [
      tr('Invece di premere i tre tasti insieme, premili uno alla volta: giù, mezzo, su, mezzo.'),
      tr('La mano sta ferma: si muovono solo le dita.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Insieme, poi spezzato'), tempo: 66, lh: 'C3+E3+G3:w | C3:q E3:q G3:q E3:q | B2+F3+G3:w | B2:q F3:q G3:q F3:q' },
    exercise: {
      kind: 'play',
      intro: tr('I tre accordi che conosci, spezzati: basso, mezzo, alto, mezzo.'),
      introChild: tr('Gli accordi che conosci, un tasto alla volta.'),
      mode: 'wait',
      spec: {
        title: tr('Tre accordi spezzati'),
        tempo: 66,
        lh: 'C3@5:q E3@3:q G3@1:q E3@3:q | C3@5:q F3@2:q A3@1:q F3@2:q | B2@5:q F3@2:q G3@1:q F3@2:q | C3@5:q E3@3:q G3@1:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('A tempo: la sinistra cammina, la destra tiene note lunghe.'),
      introChild: tr('La sinistra cammina, la destra tiene le note lunghe.'),
      mode: 'timed',
      bpm: 63,
      spec: {
        title: tr('Melodia su accordi spezzati'),
        tempo: 63,
        rh: 'E4@2:h G4@4:h | F4@3:h A4@5:h | D4@1:h F4@3:h | E4@2:w',
        lh: 'C3:q E3:q G3:q E3:q | C3:q F3:q A3:q F3:q | B2:q F3:q G3:q F3:q | C3:q E3:q G3:h',
      },
    },
    advice: tr('Riprendi lo studio «Tre accordi» e prova a spezzare gli accordi della sinistra invece di tenerli.'),
    minutes: 8,
    suggestedPieceId: 'base/tre-accordi',
  },
  {
    id: 'u16-basso-albertino',
    unit: 16,
    title: tr('Il basso albertino'),
    goal: tr('Accompagnare una melodia con il basso albertino in crome.'),
    explanation: [
      tr('Il basso albertino è un accompagnamento tipico delle sonatine di Mozart, Clementi e Haydn: le note dell’accordo in crome, nell’ordine basso, alto, mezzo, alto.'),
      tr('Il pollice torna di continuo sulla nota più alta: tienilo leggero, altrimenti copre la melodia. La nota che conta è la più bassa, sul primo movimento.'),
      tr('La sinistra accompagna, la destra canta: suona la sinistra più piano della destra. Studia le mani separate, poi uniscile lentamente.'),
    ],
    explanationChild: [
      tr('La sinistra fa un disegno che si ripete: giù, su, mezzo, su.'),
      tr('Suonala piano piano: la canzone la canta la destra.'),
    ],
    notMeasured: tr('L’app non misura quanto forte suona ciascuna mano: l’equilibrio tra melodia e accompagnamento lo ascolti tu.'),
    example: { title: tr('Basso albertino in Do'), tempo: 60, lh: 'C3:e G3:e E3:e G3:e C3:e G3:e E3:e G3:e | B2:e G3:e F3:e G3:e C3:e G3:e E3:e G3:e | C3:w' },
    exercise: {
      kind: 'play',
      intro: tr('Solo la sinistra: il disegno si ripete due volte per battuta.'),
      introChild: tr('Solo la sinistra: giù, su, mezzo, su.'),
      mode: 'wait',
      spec: {
        title: tr('Il disegno della sinistra'),
        tempo: 56,
        lh: 'C3@5:e G3@1:e E3@3:e G3@1:e C3:e G3:e E3:e G3:e | C3@5:e A3@1:e F3@2:e A3@1:e C3:e A3:e F3:e A3:e | B2@5:e G3@1:e F3@2:e G3@1:e B2:e G3:e F3:e G3:e | C3@5:e G3@1:e E3@3:e G3@1:e C3:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Le due mani insieme, molto lentamente: il cursore ti aspetta.'),
      introChild: tr('Le due mani insieme, pianissimo. Ti aspetto io.'),
      mode: 'wait',
      spec: {
        title: tr('Piccola sonatina'),
        tempo: 54,
        rh: '(E5@3:h G5@5:h | F5@4:q E5@3:q D5@2:h) | (D5@2:q F5@4:q E5@3:q D5@2:q | C5@1:w)',
        lh: 'C3:e G3:e E3:e G3:e C3:e G3:e E3:e G3:e | C3:e A3:e F3:e A3:e B2:e G3:e F3:e G3:e | B2:e G3:e F3:e G3:e B2:e G3:e F3:e G3:e | C3:e G3:e E3:e G3:e C3:h',
      },
    },
    advice: tr('La «Sonatina del mattino», nella libreria, mette insieme una melodia cantabile e il basso albertino.'),
    minutes: 9,
    suggestedPieceId: 'base/sonatina-del-mattino',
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
