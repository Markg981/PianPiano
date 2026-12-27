import type { Hand, Pitch, Score } from './model';
import { majorTonic, mod, pitchToMidi, spellMidi, STEP_PC, STEPS } from './pitch';
import { tr } from '../i18n';

/** Numero di alterazioni in chiave per la tonalità maggiore con la tonica indicata (0–11). */
function fifthsForMajorTonicPc(pc: number): number {
  let f = mod(pc * 7, 12);
  if (f > 6) f -= 12;
  return f;
}

/**
 * Traspone l'intero modello di `semitones`. Gli identificatori delle note non cambiano:
 * spartito, tastiera, anteprima e valutazione continuano a riferirsi agli stessi eventi.
 * La grafia conserva gli intervalli rispetto alla nuova tonica.
 */
export function transposeScore(score: Score, semitones: number): Score {
  if (!Number.isInteger(semitones)) throw new RangeError(tr('La trasposizione deve essere un numero intero di semitoni.'));
  if (semitones === 0) return score;

  const oldTonic = majorTonic(score.key.fifths);
  const oldTonicPc = mod(STEP_PC[oldTonic.step] + oldTonic.alter, 12);
  const newFifths = fifthsForMajorTonicPc(mod(oldTonicPc + semitones, 12));
  const newTonic = majorTonic(newFifths);
  const letterShift = mod(STEPS.indexOf(newTonic.step) - STEPS.indexOf(oldTonic.step), 7);

  const respell = (p: Pitch, newMidi: number): Pitch => {
    const step = STEPS[mod(STEPS.indexOf(p.step) + letterShift, 7)];
    const octave = Math.round((newMidi - STEP_PC[step]) / 12) - 1;
    const alter = newMidi - pitchToMidi({ step, alter: 0, octave });
    if (Math.abs(alter) > 2) return spellMidi(newMidi, newFifths < 0);
    return { step, alter, octave };
  };

  const notes = score.notes.map((n) => {
    if (n.rest || n.midi === undefined || !n.pitch) return n;
    const midi = n.midi + semitones;
    if (midi < 0 || midi > 127) {
      throw new RangeError(tr('La trasposizione porta alcune note fuori dall\'intervallo MIDI 0–127.'));
    }
    return { ...n, midi, pitch: respell(n.pitch, midi) };
  });

  return {
    ...score,
    notes,
    key: { ...score.key, fifths: newFifths },
    transposedBy: score.transposedBy + semitones,
  };
}

/**
 * Corregge l'assegnazione delle mani ai pentagrammi (es. scambio destra/sinistra).
 * La scelta dell'utente prevale sempre sulle deduzioni dell'importazione.
 */
export function withHandAssignment(score: Score, hands: Record<number, Hand>): Score {
  return {
    ...score,
    staves: score.staves.map((s) =>
      hands[s.staff] && hands[s.staff] !== s.hand
        ? { ...s, hand: hands[s.staff], handSource: 'user' as const }
        : hands[s.staff]
          ? { ...s, handSource: 'user' as const }
          : s,
    ),
  };
}

export function transposeLabel(semitones: number): string {
  if (semitones === 0) return tr('nessuna trasposizione');
  const abs = Math.abs(semitones);
  const up = semitones > 0;
  // Frasi intere, una per caso: in altre lingue l'ordine delle parole cambia.
  if (abs % 12 === 0) {
    const oct = abs / 12;
    if (oct === 1) return up ? tr("un'ottava sopra") : tr("un'ottava sotto");
    return up ? tr('{0} ottave sopra', oct) : tr('{0} ottave sotto', oct);
  }
  if (abs === 1) return up ? tr('1 semitono sopra') : tr('1 semitono sotto');
  return up ? tr('{0} semitoni sopra', abs) : tr('{0} semitoni sotto', abs);
}
