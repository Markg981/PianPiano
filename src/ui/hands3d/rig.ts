import { Matrix4, Quaternion, Vector3 } from 'three';

/**
 * Posa della mano sulla tastiera. Il modello ha 25 articolazioni indipendenti (convenzione
 * WebXR): qui si calcola dove va ciascuna perché ogni polpastrello arrivi sul suo tasto.
 *
 * Spazio di lavoro in metri: x verso destra, y verso l'alto, z verso chi suona; y = 0 è il
 * piano dei tasti. La mano sinistra si calcola come una destra specchiata.
 */

export const FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'] as const;
export const JOINTS = [
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  ...['index', 'middle', 'ring', 'pinky'].flatMap((f) =>
    ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => `${f}-finger-${j}`),
  ),
];

export type Bind = Record<string, { p: Vector3; q: Quaternion }>;
export type Pose = Record<string, { p: Vector3; q: Quaternion }>;

/** Altezza delle nocche sopra i tasti e inclinazione del dorso verso il polso. */
const KNUCKLE_HEIGHT = 0.04;

/** Catena di ogni dito, dalla nocca al polpastrello. */
export function chainOf(finger: number): string[] {
  const f = FINGERS[finger];
  return finger === 0
    ? ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']
    : [`${f}-phalanx-proximal`, `${f}-phalanx-intermediate`, `${f}-phalanx-distal`, `${f}-tip`];
}

/** Punti di una catena di tre segmenti da `base` a `target`, piegata verso `bulge`. */
export function bendChain(base: Vector3, target: Vector3, lengths: number[], bulge: Vector3): Vector3[] {
  const [a, b, c] = lengths;
  const line = target.clone().sub(base);
  const reach = Math.min(line.length(), (a + b + c) * 0.995);
  const dir = line.normalize();
  const side = bulge.clone().addScaledVector(dir, -bulge.dot(dir)).normalize();
  // Nel piano (dir, side): la seconda articolazione si piega due terzi della prima, come in un dito vero.
  const shape = (bend: number) => {
    const a2 = -bend;
    const a3 = -bend * 1.62;
    return [
      [a, 0],
      [a + b * Math.cos(a2), b * Math.sin(a2)],
      [a + b * Math.cos(a2) + c * Math.cos(a3), b * Math.sin(a2) + c * Math.sin(a3)],
    ];
  };
  let lo = 0;
  let hi = 2.1;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    const end = shape(mid)[2];
    if (Math.hypot(end[0], end[1]) > reach) lo = mid;
    else hi = mid;
  }
  const pts = shape((lo + hi) / 2);
  const angle = -Math.atan2(pts[2][1], pts[2][0]);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [base.clone(), ...pts.map(([x, y]) => base.clone().addScaledVector(dir, x * cos - y * sin).addScaledVector(side, x * sin + y * cos))];
}

export interface HandTargets {
  /** Polpastrelli dal pollice al mignolo. */
  tips: Vector3[];
}

/** Trasformazione del palmo: porta la mano a riposo sopra i cinque bersagli. */
function palmMatrix(bind: Bind, tips: Vector3[]): Matrix4 {
  const knuckle = (f: number) => bind[chainOf(f)[0]].p;
  // Le quattro nocche seguono le dita lunghe; il pollice conta poco, perché è il più mobile.
  let x = 0;
  let total = 0;
  [0.35, 1, 1.2, 1, 0.8].forEach((w, f) => {
    x += w * (tips[f].x - (f === 0 ? bind['thumb-tip'].p.x + 0.006 : bind[chainOf(f)[3]].p.x));
    total += w;
  });
  x /= total;
  // La mano si apre a ventaglio: se le dita puntano di lato ruota un poco anche il polso.
  const spread = (tips[4].x - tips[1].x) / Math.max(0.02, bind[chainOf(4)[3]].p.x - bind[chainOf(1)[3]].p.x);
  const yaw = Math.max(-0.25, Math.min(0.25, (tips[1].z - tips[4].z + 0.012) * 2.2)) - 0.04 * Math.max(0, spread - 1);
  // Per far arrivare pollice e mignolo, più la mano è aperta più entra sui tasti e le altre dita si piegano.
  const open = Math.abs(tips[4].x - tips[0].x) / 0.0253;
  const enter = 0.02 + Math.min(0.026, Math.max(0, (open - 4.3) * 0.0095));
  const z = [1, 2, 3, 4].reduce((s, f) => s + tips[f].z + [0, 0.076, 0.081, 0.077, 0.061][f] - enter - knuckle(f).z, 0) / 4;
  const pivot = knuckle(2);
  return new Matrix4()
    .makeTranslation(x + pivot.x, KNUCKLE_HEIGHT, z + pivot.z)
    .multiply(new Matrix4().makeRotationY(yaw))
    .multiply(new Matrix4().makeRotationX(0.1))
    .multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}

export function poseHand(bind: Bind, { tips }: HandTargets): Pose {
  const palm = palmMatrix(bind, tips);
  const turn = new Quaternion().setFromRotationMatrix(palm);
  const pose: Pose = {};
  for (const name of JOINTS) {
    pose[name] = { p: bind[name].p.clone().applyMatrix4(palm), q: turn.clone().multiply(bind[name].q) };
  }
  for (let f = 0; f < 5; f++) {
    const chain = chainOf(f);
    const rest = chain.map((n) => pose[n].p.clone());
    const lengths = [0, 1, 2].map((i) => rest[i].distanceTo(rest[i + 1]));
    const bulge = f === 0 ? new Vector3(-0.8, 0.75, 0).applyQuaternion(turn) : new Vector3(0, 1, 0);
    const points = bendChain(rest[0], tips[f], lengths, bulge);
    chain.forEach((name, i) => {
      const from = Math.min(i, 2);
      const before = rest[from + 1].clone().sub(rest[from]).normalize();
      const after = points[from + 1].clone().sub(points[from]).normalize();
      pose[name] = { p: points[i], q: new Quaternion().setFromUnitVectors(before, after).multiply(pose[name].q) };
    });
  }
  return pose;
}
