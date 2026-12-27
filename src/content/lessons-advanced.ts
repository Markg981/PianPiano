import type { Lesson } from './lessons';
import { LEVEL5_LESSONS, LEVEL5_UNITS } from './lessons-level5';
import { LEVEL6_LESSONS, LEVEL6_UNITS } from './lessons-level6';
import { LEVEL7_LESSONS, LEVEL7_UNITS } from './lessons-level7';
import { LEVEL8_LESSONS, LEVEL8_UNITS } from './lessons-level8';

/**
 * La seconda metà del corso (livelli 5–8, unità 17–32): dal ritmo alle tonalità nuove, dalle due
 * voci ai segni di forma e alla dinamica, fino alla tecnica e al metodo di studio che servono per
 * affrontare da soli il primo repertorio d'autore. Un file per livello, qui messi in fila.
 */
export const ADVANCED_UNITS: Array<{ unit: number; title: string; summary: string }> = [
  ...LEVEL5_UNITS,
  ...LEVEL6_UNITS,
  ...LEVEL7_UNITS,
  ...LEVEL8_UNITS,
];

export const ADVANCED_LESSONS: Lesson[] = [...LEVEL5_LESSONS, ...LEVEL6_LESSONS, ...LEVEL7_LESSONS, ...LEVEL8_LESSONS];
