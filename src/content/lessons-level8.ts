import { tr } from '../i18n';
import { FINGERS_NOTE, TOUCH_NOTE } from './lesson-notes';
import type { Lesson } from './lessons';

/**
 * Livello 8 · Velocità e stile (unità 29–32): la tecnica che serve per il primo repertorio vero
 * (scale a mani unite, arpeggi, abbellimenti, salti, accordi di settima) e il metodo per
 * studiarlo senza un insegnante accanto.
 */
export const LEVEL8_UNITS = [
  { unit: 29, title: tr('Scale e arpeggi'), summary: tr('La scala a mani unite e l’arpeggio su due ottave.') },
  { unit: 30, title: tr('Gli abbellimenti'), summary: tr('Mordente, trillo e appoggiatura.') },
  { unit: 31, title: tr('Salti e settime'), summary: tr('La sinistra che salta e gli accordi di quattro note.') },
  { unit: 32, title: tr('Il metodo di studio'), summary: tr('Come si impara un brano lungo e come lo si porta a tempo.') },
];

const STUDY_PHRASE = 'G4@5:e F4:e E4:e D4:e C4@1:q E4@3:q | D4@2:e E4:e F4:e D4:e E4@3:h | C5@5:e B4:e A4:e G4:e F4@1:q A4@3:q | G4@2:e F4@1:e E4@3:e D4@2:e C4@1:h';
const LADDER_PHRASE = 'C4@1:e D4:e E4:e F4:e G4@5:e F4:e E4:e D4:e | E4@3:e F4:e G4:e F4:e E4:e D4:e C4@1:q | D4@2:e E4:e F4:e G4:e F4:e E4:e D4:e C4:e | D4@2:q E4@3:q C4@1:h';

export const LEVEL8_LESSONS: Lesson[] = [
  {
    id: 'u29-mani-unite',
    unit: 29,
    title: tr('La scala a mani unite'),
    goal: tr('Suonare la scala di Do con le due mani insieme, per moto contrario e per moto parallelo.'),
    explanation: [
      tr('Per moto contrario le mani partono dallo stesso Do e si allontanano a specchio: le dita sono le stesse nelle due mani e i pollici passano insieme. Per questo è il modo più facile di cominciare.'),
      tr('Per moto parallelo le mani suonano le stesse note a un’ottava di distanza. Qui le dita non coincidono: quando la destra passa il pollice, la sinistra ancora no. Va studiato lentamente, guardando dove cambia ciascuna mano.'),
      tr('Mai più veloce di quanto riesci a suonare senza sbagliare: la velocità arriva da sola, a furia di ripetizioni giuste.'),
    ],
    explanationChild: [
      tr('Le due mani suonano la scala insieme.'),
      tr('A specchio è più facile: le dita fanno la stessa cosa.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: {
      title: tr('A specchio'),
      tempo: 66,
      rh: 'C4:q D4:q E4:q F4:q | G4:q A4:q B4:q C5:q | C5:q B4:q A4:q G4:q | F4:q E4:q D4:q C4:q',
      lh: 'C4:q B3:q A3:q G3:q | F3:q E3:q D3:q C3:q | C3:q D3:q E3:q F3:q | G3:q A3:q B3:q C4:q',
    },
    exercise: {
      kind: 'play',
      intro: tr('I due pollici partono insieme dal Do centrale e le mani si allontanano: le stesse dita, a specchio.'),
      introChild: tr('I due pollici partono dallo stesso Do e si allontanano.'),
      mode: 'wait',
      spec: {
        title: tr('Moto contrario'),
        tempo: 60,
        rh: 'C4@1:q D4@2:q E4@3:q F4@1:q | G4@2:q A4@3:q B4@4:q C5@5:q | C5@5:q B4@4:q A4@3:q G4@2:q | F4@1:q E4@3:q D4@2:q C4@1:q',
        lh: 'C4@1:q B3@2:q A3@3:q G3@1:q | F3@2:q E3@3:q D3@4:q C3@5:q | C3@5:q D3@4:q E3@3:q F3@2:q | G3@1:q A3@3:q B3@2:q C4@1:q',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Ora nella stessa direzione: salendo, la destra passa il pollice dopo tre note, la sinistra scavalca dopo cinque.'),
      introChild: tr('Ora tutte e due verso destra, e poi tutte e due verso sinistra.'),
      mode: 'wait',
      spec: {
        title: tr('Moto parallelo'),
        tempo: 56,
        rh: 'C4@1:q D4@2:q E4@3:q F4@1:q | G4@2:q A4@3:q B4@4:q C5@5:q | C5@5:q B4@4:q A4@3:q G4@2:q | F4@1:q E4@3:q D4@2:q C4@1:q',
        lh: 'C3@5:q D3@4:q E3@3:q F3@2:q | G3@1:q A3@3:q B3@2:q C4@1:q | C4@1:q B3@2:q A3@3:q G3@1:q | F3@2:q E3@3:q D3@4:q C3@5:q',
      },
    },
    advice: tr('Lo «Studio delle scale», nella libreria, mette in musica la scala a mani unite e la sua cadenza. Le scale delle altre tonalità sono in «Allenamento».'),
    minutes: 10,
    suggestedPieceId: 'base/studio-delle-scale',
  },
  {
    id: 'u29-arpeggio',
    unit: 29,
    title: tr('L’arpeggio: l’accordo che corre sulla tastiera'),
    goal: tr('Suonare l’arpeggio di Do su due ottave passando il pollice.'),
    explanation: [
      tr('L’arpeggio è un accordo suonato una nota alla volta, su più ottave. Come nella scala, per proseguire si passa il pollice: ma qui il passo è più largo, dal Sol al Do successivo.'),
      tr('Con la destra: pollice, indice e medio su Do, Mi e Sol; poi il pollice passa sotto e si riparte, fino al mignolo in cima. Con la sinistra, salendo, dopo il pollice scavalca l’anulare.'),
      tr('Non allungare il pollice da solo: è tutta la mano che si sposta, con il gomito che la accompagna.'),
    ],
    explanationChild: [
      tr('L’accordo di Do che sale come una scala a pioli: Do, Mi, Sol, Do, Mi, Sol, Do!'),
      tr('Il pollice passa sotto e la mano fa un salto.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('L’arpeggio di Do'), tempo: 66, rh: 'C4:q E4:q G4:q C5:q | E5:q G5:q C6:h | C6:q G5:q E5:q C5:q | G4:q E4:q C4:h' },
    exercise: {
      kind: 'play',
      intro: tr('Con la destra: dopo il Sol il pollice passa sotto e va sul Do.'),
      introChild: tr('Con la destra: Do, Mi, Sol… e il pollice passa sotto.'),
      mode: 'wait',
      spec: {
        title: tr('Su e giù per due ottave'),
        tempo: 60,
        rh: 'C4@1:q E4@2:q G4@3:q C5@1:q | E5@2:q G5@3:q C6@5:h | C6@5:q G5@3:q E5@2:q C5@1:q | G4@3:q E4@2:q C4@1:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Con la sinistra, salendo: dopo il pollice sul Do scavalca l’anulare sul Mi.'),
      introChild: tr('Ora la sinistra.'),
      mode: 'wait',
      spec: {
        title: tr('L’arpeggio con la sinistra'),
        tempo: 60,
        lh: 'C2@5:q E2@4:q G2@2:q C3@1:q | E3@4:q G3@2:q C4@1:h | C4@1:q G3@2:q E3@4:q C3@1:q | G2@2:q E2@4:q C2@5:h',
      },
    },
    advice: tr('Gli arpeggi delle altre tonalità sono in «Allenamento», insieme alle scale.'),
    minutes: 9,
  },
  {
    id: 'u30-mordente-e-trillo',
    unit: 30,
    title: tr('Il mordente e il trillo, nota per nota'),
    goal: tr('Suonare un mordente e un breve trillo scritti per esteso, leggeri e a tempo.'),
    explanation: [
      tr('Gli abbellimenti sono piccole note che ornano una nota principale. Nelle edizioni sono scritti con segni speciali; qui li trovi scritti nota per nota, così impari che cosa c’è dentro.'),
      tr('Il mordente è un «morso»: la nota, quella vicina e di nuovo la nota, velocissime. Il trillo è lo stesso movimento ripetuto: due note vicine che si alternano.'),
      tr('L’abbellimento è leggero e non ruba tempo al battito: l’accento resta sulla nota principale. Usa due dita vicine e forti, di solito indice e medio.'),
    ],
    explanationChild: [
      tr('Il trillo è un uccellino: due note vicine che frullano.'),
      tr('Dita leggere leggere, come ali.'),
    ],
    notMeasured: tr('Nei brani della libreria le note di abbellimento delle edizioni non sono scritte: qui le impari per esteso, poi potrai aggiungerle tu.'),
    example: { title: tr('Mordente e trillo'), tempo: 60, rh: 'E4:s F4:s E4:e D4:q E4:s F4:s E4:s F4:s E4:q | D4:s E4:s D4:e C4:q C4:h' },
    exercise: {
      kind: 'play',
      intro: tr('Il mordente: la nota, quella sopra e di nuovo la nota, poi si prosegue.'),
      introChild: tr('Un morso veloce: su e giù, e poi avanti.'),
      mode: 'wait',
      spec: {
        title: tr('Tre morsi'),
        tempo: 54,
        rh: 'E4@3:s F4@4:s E4@3:e D4@2:q F4@4:s G4@5:s F4@4:e E4@3:q | D4@2:s E4@3:s D4@2:e C4@1:q C4:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Il trillo a tempo: quattro note per battito, uguali e leggere.'),
      introChild: tr('L’uccellino: quattro note in ogni tic.'),
      mode: 'timed',
      bpm: 54,
      spec: {
        title: tr('Il trillo'),
        tempo: 54,
        rh: 'D4@2:s E4@3:s D4:s E4:s D4:s E4:s D4:s E4:s D4@2:h | E4@3:s F4@4:s E4:s F4:s E4:s F4:s E4:s D4@2:s C4@1:h',
      },
    },
    advice: tr('L’«Aria ornata», nella libreria, veste una melodia semplice di mordenti, sospiri e un trillo.'),
    minutes: 8,
    suggestedPieceId: 'base/aria-ornata',
  },
  {
    id: 'u30-appoggiatura',
    unit: 30,
    title: tr('L’appoggiatura: la nota che si appoggia'),
    goal: tr('Suonare coppie di note legate, la prima appoggiata e la seconda leggera.'),
    explanation: [
      tr('L’appoggiatura è una nota estranea all’accordo che cade sul battito e poi si scioglie sulla nota vicina. È il sospiro della musica classica.'),
      tr('Si suona a coppie legate: la prima nota ha il peso, la seconda è più piano e più corta, come quando dici «mam-ma» o «ca-sa».'),
      tr('Il gesto è uno solo: il polso scende sulla prima nota e risale sulla seconda.'),
    ],
    explanationChild: [
      tr('Due note legate: la prima forte, la seconda pianissimo. Come dire «mam-ma».'),
      tr('Giù il polso, su il polso.'),
    ],
    notMeasured: TOUCH_NOTE,
    example: { title: tr('Sospiri'), tempo: 66, rh: '(F4:q E4:q) (D4:q C4:q) | (G4:q F4:q) E4:h' },
    exercise: {
      kind: 'play',
      intro: tr('Coppie di note legate: appoggia la prima, alleggerisci la seconda.'),
      introChild: tr('A due a due: la prima pesante, la seconda leggera.'),
      mode: 'wait',
      spec: {
        title: tr('Mam-ma, ca-sa'),
        tempo: 63,
        rh: '(F4@4:q E4@3:q) (D4@2:q C4@1:q) | (G4@5:q F4@4:q) (E4@3:q D4@2:q) | (F4@4:q E4:q) (D4:q C4:q) | (D4@2:q C4@1:q) C4:h',
        lh: 'C3:w | G2:w | C3:w | G2:h C3:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('I sospiri a tempo, partendo più in alto.'),
      introChild: tr('I sospiri, insieme ai tic.'),
      mode: 'timed',
      bpm: 63,
      spec: {
        title: tr('Sospiri a tempo'),
        tempo: 63,
        rh: '(A4@5:q G4@4:q) (F4@3:q E4@2:q) | (G4@4:q F4@3:q) (E4@2:q D4@1:q) | (F4@4:q E4@3:q) (D4@2:q C4@1:q) | (D4@2:q C4@1:q) C4:h',
        lh: 'C3:w | G2:w | C3:w | G2:h C3:h',
      },
    },
    advice: tr('«Tenero fiore» di Burgmüller, nella libreria, è fatto quasi tutto di questi sospiri a due note.'),
    minutes: 8,
    suggestedPieceId: 'base/tenero-fiore',
  },
  {
    id: 'u31-salti',
    unit: 31,
    title: tr('I salti: guardare prima, poi partire'),
    goal: tr('Far saltare la mano sinistra tra un basso e un accordo, senza fissare la tastiera.'),
    explanation: [
      tr('Negli accompagnamenti di valzer, marce e ragtime la sinistra salta: una nota bassa sul battito, un accordo più in alto subito dopo. Il segreto è preparare: appena hai suonato il basso, la mano è già in viaggio.'),
      tr('Il salto è un arco basso e veloce, non un tuffo dall’alto: arriva sopra i tasti prima del tempo e poi abbassali. Gli occhi guardano il punto d’arrivo, non la mano che parte.'),
      tr('Studia il solo spostamento: suona il basso, salta, appoggia le dita sull’accordo senza suonare. Dieci volte giuste, poi suona.'),
    ],
    explanationChild: [
      tr('La sinistra fa il canguro: una nota in basso, poi salta sull’accordo.'),
      tr('Guarda dove devi atterrare prima di saltare.'),
    ],
    example: { title: tr('Basso e accordo'), tempo: 72, time: [3, 4], lh: 'C3:q E3+G3:q E3+G3:q | G2:q D3+G3:q D3+G3:q | C3:q E3+G3:q E3+G3:q | C3:h.' },
    exercise: {
      kind: 'play',
      intro: tr('Solo la sinistra: basso, salto, accordo. I bassi li suona il mignolo.'),
      introChild: tr('Solo la sinistra: salta dal basso all’accordo.'),
      mode: 'wait',
      spec: {
        title: tr('Il canguro'),
        tempo: 63,
        lh: 'C3@5:q E3@3+G3@1:q G2@5:q E3+G3:q | C3:q F3@2+A3@1:q A2@5:q F3+A3:q | D3@5:q F3@3+G3@1:q G2@5:q F3+G3:q | C3@5:q E3+G3:q C3:h',
      },
    },
    check: {
      kind: 'play',
      intro: tr('Le due mani: la destra canta note lunghe, la sinistra salta.'),
      introChild: tr('La destra canta, la sinistra salta.'),
      mode: 'wait',
      spec: {
        title: tr('Marcetta del canguro'),
        tempo: 60,
        rh: 'E4@3:h G4@5:h | F4:h A4:q G4:q | F4:h D4:h | E4:q D4:q C4:h',
        lh: 'C3:q E3+G3:q G2:q E3+G3:q | C3:q F3+A3:q A2:q F3+A3:q | D3:q F3+G3:q G2:q F3+G3:q | C3:q E3+G3:q C3:h',
      },
    },
    advice: tr('In «Salti di gioia», nella libreria, la sinistra salta a ogni battito, come nel ragtime.'),
    minutes: 9,
    suggestedPieceId: 'base/salti-di-gioia',
  },
  {
    id: 'u31-settime',
    unit: 31,
    title: tr('Gli accordi di settima'),
    goal: tr('Costruire e suonare gli accordi di quattro note più usati.'),
    explanation: [
      tr('Aggiungendo una quarta nota a un accordo, sempre saltandone una, ottieni un accordo di settima: Sol–Si–Re–Fa è Sol settima, quello che finora hai usato in forma ridotta.'),
      tr('Le settime danno colore: Sol settima chiede di tornare a Do; Do–Mi–Sol–Si e Re–Fa–La–Do sono più morbide, da canzone e da jazz.'),
      tr('Quattro note per una mano sono larghe: se non ci arrivi, sciogli l’accordo una nota alla volta.'),
    ],
    explanationChild: [
      tr('Un accordo con quattro note invece di tre.'),
      tr('Se la mano è piccola, suonale una alla volta.'),
    ],
    notMeasured: FINGERS_NOTE,
    example: { title: tr('Tre settime'), tempo: 60, rh: 'C4:q E4:q G4:q B4:q | D4:q F4:q A4:q C5:q | B3:q D4:q F4:q G4:q | C4+E4+G4:w', lh: 'C3:w | D3:w | G2:w | C3:w' },
    exercise: {
      kind: 'play',
      intro: tr('Ogni settima una nota alla volta; la sinistra tiene il basso.'),
      introChild: tr('Quattro note, una dopo l’altra.'),
      mode: 'wait',
      spec: {
        title: tr('Settime sciolte'),
        tempo: 60,
        rh: 'C4@1:q E4@2:q G4@3:q B4@5:q | D4@1:q F4@2:q A4@3:q C5@5:q | B3@1:q D4@2:q F4@4:q G4@5:q | C4@1+E4@3+G4@5:w',
        lh: 'C3:w | D3:w | G2:w | C3:w',
      },
    },
    check: {
      kind: 'play',
      intro: tr('La successione più usata nelle canzoni: Re minore settima, Sol settima, Do.'),
      introChild: tr('Tre accordi grandi, uno dopo l’altro.'),
      mode: 'wait',
      spec: {
        title: tr('Due, cinque, uno'),
        tempo: 56,
        rh: 'D4@1+F4@2+A4@3+C5@5:w | B3@1+D4@2+F4@4+G4@5:w | C4@1+E4@2+G4@3+B4@5:w | C4@1+E4@3+G4@5:w',
        lh: 'D3:w | G2:w | C3:w | C3:w',
      },
    },
    advice: tr('Queste settime sono l’armonia di centinaia di canzoni: prova a scioglierle in terzine.'),
    minutes: 9,
  },
  {
    id: 'u32-a-pezzi',
    unit: 32,
    title: tr('Studiare un brano lungo: a pezzi, lento, a mani separate'),
    goal: tr('Imparare un passaggio nuovo con il metodo che useresti con un insegnante.'),
    explanation: [
      tr('Un brano lungo non si studia dall’inizio alla fine. Si divide in frasi di poche battute, e ogni frase si studia così: mano destra, mano sinistra, mani insieme, sempre lentamente.'),
      tr('Tre esecuzioni giuste di fila valgono più di dieci tentativi: se sbagli, rallenta ancora. Il passaggio difficile si studia per primo, quando sei fresco, non per ultimo.'),
      tr('Nell’app c’è «Impara a pezzi»: divide il brano in frasi e ti fa passare alla tappa successiva solo quando la precedente è sicura. «Ripasso» ti ripropone nei giorni seguenti le battute in cui hai sbagliato.'),
    ],
    explanationChild: [
      tr('Un brano lungo si mangia a piccoli bocconi.'),
      tr('Prima una mano, poi l’altra, poi insieme: sempre piano.'),
    ],
    example: null,
    exercise: {
      kind: 'play',
      intro: tr('Una frase di quattro battute, solo con la destra. Ripetila finché viene tre volte di fila.'),
      introChild: tr('Solo la destra, piano piano, tre volte giuste.'),
      mode: 'wait',
      spec: { title: tr('Prima la destra'), tempo: 60, rh: STUDY_PHRASE },
    },
    check: {
      kind: 'play',
      intro: tr('La stessa frase con il basso albertino: lentissimo, il cursore ti aspetta.'),
      introChild: tr('Ora tutte e due le mani, lentissimo.'),
      mode: 'wait',
      spec: {
        title: tr('Poi insieme'),
        tempo: 54,
        rh: STUDY_PHRASE,
        lh: 'C3:e G3:e E3:e G3:e C3:e G3:e E3:e G3:e | B2:e G3:e F3:e G3:e C3:e G3:e E3:e G3:e | C3:e A3:e F3:e A3:e C3:e A3:e F3:e A3:e | B2:e G3:e F3:e G3:e C3:h',
      },
    },
    advice: tr('Apri la «Sonatina in Do» di Clementi con «Impara a pezzi»: è il brano giusto per mettere alla prova il metodo.'),
    minutes: 10,
    suggestedPieceId: 'base/sonatina-clementi',
  },
  {
    id: 'u32-al-tempo',
    unit: 32,
    title: tr('Dal lento al tempo giusto'),
    goal: tr('Portare un passaggio alla sua velocità alzando il metronomo a piccoli passi.'),
    explanation: [
      tr('La velocità non si cerca: si costruisce. Trova il tempo a cui il passaggio viene pulito, poi alza il metronomo di pochi battiti per volta. Se a un certo punto si sporca, torna indietro di un gradino: domani ripartirai da lì.'),
      tr('Suonare a memoria aiuta: quando non devi più leggere, gli occhi sono liberi per le mani e l’orecchio per il suono. Impara a memoria una frase alla volta, cominciando dall’ultima.'),
      tr('Un brano è pronto quando lo sai suonare tre giorni di fila, la prima volta che ti siedi, senza riscaldamento.'),
    ],
    explanationChild: [
      tr('Prima lento come una tartaruga, poi ogni giorno un pochino più veloce.'),
      tr('Se sbagli, torna un po’ più lento: non è una gara.'),
    ],
    example: null,
    exercise: {
      kind: 'play',
      intro: tr('A sessanta battiti al minuto, tutto pulito.'),
      introChild: tr('Piano come una tartaruga.'),
      mode: 'timed',
      bpm: 60,
      spec: { title: tr('Primo gradino'), tempo: 60, rh: LADDER_PHRASE },
    },
    check: {
      kind: 'play',
      intro: tr('Lo stesso passaggio a ottantaquattro: se si sporca, torna giù con il tasto «−».'),
      introChild: tr('Lo stesso, un po’ più veloce.'),
      mode: 'timed',
      bpm: 84,
      spec: { title: tr('Tre gradini più su'), tempo: 84, rh: LADDER_PHRASE },
    },
    advice: tr('Hai finito il corso. Da qui in avanti il maestro sei tu: scegli un brano che ti piace, dividilo in frasi e portalo al suo tempo.'),
    minutes: 8,
    suggestedPieceId: 'base/ballata',
  },
];
