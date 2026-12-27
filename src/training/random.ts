/** Generatore riproducibile: lo stesso seme dà sempre lo stesso esercizio. */
export type Rng = () => number;
export function rng(seed: number): Rng {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T,>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];
export const newSeed = (): number => Math.floor(Math.random() * 2 ** 31);
