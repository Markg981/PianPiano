import type { HandPose } from '../../music/fingering';
import { isBlackKey } from '../../music/pitch';
import type { HandTarget } from './scene';

/** Profondità del polpastrello sul tasto, dal pollice al mignolo: la mano forma un arco. */
const ON_WHITE = [110, 82, 76, 80, 93];
const ON_BLACK = [66, 57, 52, 55, 61];

/** Dai tasti da suonare ai punti in cui appoggiare i polpastrelli, in unità del disegno. */
export function targetsOf(poses: HandPose[], left: number, unit: number, top: number): HandTarget[] {
  return poses.map((pose) => {
    const pressed = pose.fingers.filter((f) => f.midi !== undefined);
    // Con le dita sui tasti neri tutta la mano si sposta un po' più avanti.
    const forward = pressed.length ? (pressed.filter((f) => isBlackKey(f.midi!)).length / pressed.length) * 9 : 0;
    return {
      hand: pose.hand,
      tips: pose.fingers.map((f) => {
        const i = f.finger - 1;
        const press = f.midi !== undefined;
        return { x: (f.x - left) * unit, y: top + (press && isBlackKey(f.midi!) ? ON_BLACK[i] : ON_WHITE[i] - (press ? 0 : forward)), press };
      }),
    };
  });
}
