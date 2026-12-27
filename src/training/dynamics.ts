import { tr } from '../i18n';
/** Dinamica: quanto forte si suona, letto dalla velocity della tastiera MIDI. */
export interface Touch {
  /** Velocity tipica quando suoni piano e quando suoni forte. */
  soft: number;
  loud: number;
}

export type DynamicsKind = 'soft' | 'loud' | 'contrast' | 'crescendo' | 'diminuendo' | 'even';
export const DYNAMICS: Array<{ kind: DynamicsKind; title: string; text: string }> = [
  { kind: 'soft', title: tr('Piano'), text: tr('Otto note leggere, come per non svegliare nessuno.') },
  { kind: 'loud', title: tr('Forte'), text: tr('Otto note piene, con il peso del braccio e senza irrigidirti.') },
  { kind: 'even', title: tr('Tutte uguali'), text: tr('Otto note con la stessa forza: è la prova più difficile per anulare e mignolo.') },
  { kind: 'contrast', title: tr('Piano e forte'), text: tr('Quattro note piano, poi quattro forte.') },
  { kind: 'crescendo', title: tr('Crescendo'), text: tr('Parti piano e cresci a ogni nota.') },
  { kind: 'diminuendo', title: tr('Diminuendo'), text: tr('Parti forte e svanisci a poco a poco.') },
];
export const DYNAMICS_NOTES = 8;

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;

/** Dalle note di prova ricava il tocco personale. null se piano e forte non si distinguono. */
export function calibrate(soft: number[], loud: number[]): Touch | null {
  const t = { soft: median(soft), loud: median(loud) };
  return t.loud - t.soft >= 15 ? t : null;
}

/** Forza relativa: 0 = il tuo piano, 1 = il tuo forte. */
export const strength = (velocity: number, t: Touch) => (velocity - t.soft) / (t.loud - t.soft);

/** Zona da raggiungere per ogni nota, in forza relativa. null: conta solo l'andamento. */
export function targetBand(kind: DynamicsKind, i: number): [number, number] | null {
  const x = i / (DYNAMICS_NOTES - 1);
  switch (kind) {
    case 'soft': return [-0.6, 0.3];
    case 'loud': return [0.7, 1.7];
    case 'contrast': return i < DYNAMICS_NOTES / 2 ? [-0.6, 0.35] : [0.65, 1.7];
    case 'crescendo': return [x - 0.35, x + 0.35];
    case 'diminuendo': return [0.65 - x, 1.35 - x];
    case 'even': return null;
  }
}

export function judge(kind: DynamicsKind, velocities: number[], t: Touch): { ok: boolean; share: number; text: string } {
  const s = velocities.map((v) => strength(v, t));
  if (kind === 'even') {
    const mid = median(s);
    const near = s.filter((x) => Math.abs(x - mid) <= 0.2).length / s.length;
    return { ok: near >= 0.85, share: near, text: near >= 0.85 ? tr('Molto regolare.') : tr('Alcune note spiccano: ascolta quali dita pesano di più.') };
  }
  const inside = s.filter((x, i) => {
    const b = targetBand(kind, i)!;
    return x >= b[0] && x <= b[1];
  }).length / s.length;
  const ok = inside >= 0.75;
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const text = ok
    ? tr('Si sente bene.')
    : kind === 'soft' ? tr('Un po’ troppo forte: abbassa il tasto più lentamente.')
    : kind === 'loud' ? tr('Serve più peso: lascia cadere il braccio, non spingere con il dito.')
    : kind === 'contrast' ? tr('La differenza si sente poco: esagera, soprattutto nel piano.')
    : mean > 0.7 ? tr('Sei quasi sempre forte: tieniti più spazio per cambiare.') : tr('Il cambiamento non è graduale: pensa a otto gradini uguali.');
  return { ok, share: inside, text };
}
