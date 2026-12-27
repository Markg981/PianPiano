import { readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bendChain, chainOf, JOINTS, poseHand, type Bind } from '../src/ui/hands3d/rig';
import { targetsOf } from '../src/ui/hands3d/targets';

/** Legge le articolazioni dal modello, nello spazio usato dalla scena. */
function loadBind(): Bind {
  const file = readFileSync('src/ui/hands3d/hand.glb');
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString());
  const skin = gltf.skins[0];
  const view = gltf.bufferViews[gltf.accessors[skin.inverseBindMatrices].bufferView];
  const turn = new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
  const bind: Bind = {};
  skin.joints.forEach((node: number, i: number) => {
    const at = 20 + jsonLength + 8 + (view.byteOffset ?? 0) + i * 64;
    const m = turn.clone().multiply(new Matrix4().fromArray(Array.from({ length: 16 }, (_, k) => file.readFloatLE(at + k * 4))).invert());
    const p = new Vector3();
    const q = new Quaternion();
    m.decompose(p, q, new Vector3());
    bind[gltf.nodes[node].name] = { p, q };
  });
  return bind;
}

describe('mani 3D', () => {
  const bind = loadBind();
  const key = 0.0235;

  it('il modello ha tutte le articolazioni attese', () => {
    for (const j of JOINTS) expect(bind[j], j).toBeDefined();
  });

  it.each([
    ['cinque note vicine', [0, 1, 2, 3, 4]],
    ['ottava', [0, 2, 3.5, 5, 7]],
    ['mano chiusa', [0, 0.6, 1.2, 1.8, 2.4]],
  ])('i polpastrelli arrivano sui tasti senza allungare le ossa: %s', (_, xs) => {
    const tips = (xs as number[]).map((x, i) => new Vector3(0.3 + x * (key / 0.93), 0.007, [110, 82, 76, 80, 93][i] / (28 / 0.0235) / 0.93));
    const pose = poseHand(bind, { tips });
    for (let f = 0; f < 5; f++) {
      const chain = chainOf(f);
      expect(pose[chain[3]].p.distanceTo(tips[f]), chain[3]).toBeLessThan(0.004);
      for (let i = 0; i < 3; i++) {
        expect(pose[chain[i]].p.distanceTo(pose[chain[i + 1]].p)).toBeCloseTo(bind[chain[i]].p.distanceTo(bind[chain[i + 1]].p), 4);
      }
      expect(Object.values(pose).every((j) => Number.isFinite(j.p.x + j.q.w))).toBe(true);
    }
  });

  it('un dito troppo lontano si distende invece di deformarsi', () => {
    const pts = bendChain(new Vector3(), new Vector3(1, 0, 0), [0.04, 0.03, 0.02], new Vector3(0, 1, 0));
    expect(pts[3].length()).toBeLessThanOrEqual(0.09);
    expect(pts[3].length()).toBeGreaterThan(0.088);
  });

  it('i bersagli seguono i tasti: più avanti sui neri', () => {
    const fingers = [60, 62, 63, 65, 67].map((midi, i) => ({ finger: i + 1, x: 35 + i, midi }));
    const [t] = targetsOf([{ hand: 'R', playing: true, fingers }], 30, 28, 10);
    expect(t.tips[0].x).toBe(140);
    expect(t.tips[2].y).toBeLessThan(t.tips[1].y);
    expect(t.tips.every((x) => x.press)).toBe(true);
  });
});
