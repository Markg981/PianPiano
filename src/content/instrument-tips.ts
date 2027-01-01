import { blackGroups, middleCOrdinal, type Traits } from '../instruments/fit';
import type { KeyRange } from '../music/range';
import { tr } from '../i18n';

/** Frasi che cambiano da una tastiera all'altra: dove guardare, come si comporta il tasto, che cosa non può fare. */

const POSITION = ['u2-mano-destra', 'u2-mano-sinistra'];
const LEGATO = ['u13-legato', 'u25-lega-e-stacca'];
const LOUDNESS = ['u28-piano-e-forte', 'u28-crescendo', 'u25-canta-la-sinistra', 'u16-basso-albertino'];
const PEDAL = ['u16-accordo-spezzato', 'u26-nota-tenuta', 'u29-arpeggio'];

export function lessonTips(lessonId: string, t: Traits, range: KeyRange): string[] {
  const out: string[] = [];
  if (lessonId === 'u1-gruppi-neri') {
    const g = blackGroups(range);
    out.push(tr('La tua tastiera ha {0} tasti: i gruppi completi di due neri sono {1}, quelli di tre sono {2}. Contali.', t.keys, g.two, g.three));
  }
  if (lessonId === 'u1-trovare-do') {
    const n = middleCOrdinal(range);
    if (n !== null) out.push(tr('Sulla tua tastiera da {0} tasti il Do centrale è il numero {1}, contando i Do da sinistra.', t.keys, n));
    else out.push(tr('La tua tastiera, così com’è impostata, non arriva al Do centrale: se ha i tasti «Octave» spostala di un’ottava, oppure trovalo sullo schermo.'));
  }
  if (!t.known) return out;

  if (POSITION.includes(lessonId)) {
    if (t.action === 'mini') out.push(tr('Con i tasti piccoli la mano si stringe: tieni le dita curve e non irrigidire il polso. Su tasti di misura normale le stesse distanze saranno più larghe.'));
    else if (t.action === 'semi') out.push(tr('I tasti semipesati fanno un po’ di resistenza: accompagnali fino in fondo senza colpirli, con le dita curve e il polso morbido.'));
    else if (t.action === 'light' || t.action === 'organ') out.push(tr('I tasti leggeri scendono senza sforzo: non spingere. Tieni comunque le dita curve, così passare a un pianoforte sarà più facile.'));
    else out.push(tr('I tasti hanno un peso vero: non spingere con le dita, lascia che sia il braccio a scendere con loro. Se la mano si stanca, fermati.'));
  }
  if (LEGATO.includes(lessonId)) {
    if (t.action === 'organ') out.push(tr('Sull’organo il suono resta pieno finché tieni il tasto e si ferma appena lo lasci: il legato dipende solo dalle dita, quindi lascia ogni nota nell’istante in cui prendi la nuova.'));
    else if (t.action !== 'weighted' && t.action !== 'acoustic') out.push(tr('Sui tasti leggeri basta sfiorare quello vicino per farlo suonare: solleva il dito vecchio appena il nuovo è arrivato in fondo.'));
    else out.push(tr('Su tasti pesati il suono si spegne quando il tasto risale: accompagnalo su, senza lasciarlo scattare.'));
  }
  if (LOUDNESS.includes(lessonId) && !t.touch) {
    out.push(tr('La tua tastiera suona sempre con la stessa forza, quindi qui piano e forte non si sentono. Fai l’esercizio per le note e per imparare i segni; la differenza provala su uno strumento con la risposta al tocco.'));
  } else if (lessonId === 'u28-piano-e-forte' && t.action !== 'acoustic') {
    out.push(tr('Prima di iniziare controlla che la risposta al tocco sia attiva: di solito è una voce «Touch» nelle impostazioni della tastiera.'));
  }
  if (PEDAL.includes(lessonId) && t.pedal) {
    out.push(tr('Quando le note sono sicure prova con il pedale di destra: abbassalo subito dopo ogni cambio di accordo e rialzalo al successivo. L’app non lo valuta: ascolta che i suoni non si impastino.'));
  }
  return out;
}
