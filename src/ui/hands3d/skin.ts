import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { chainOf, JOINTS, type Bind } from './rig';

/** Rende credibile un modello semplice: più superfici, tendini, nocche, pieghe e incarnato irregolare. */

/** Divide ogni triangolo in quattro, interpolando anche normali e pesi delle ossa. */
export function subdivide(g: BufferGeometry): BufferGeometry {
  const index = g.getIndex()!;
  const read = (name: string) => g.getAttribute(name);
  const pos = read('position');
  const nor = read('normal');
  const si = read('skinIndex');
  const sw = read('skinWeight');
  const P: number[] = [];
  const N: number[] = [];
  const I: number[] = [];
  const W: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    P.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    N.push(nor.getX(i), nor.getY(i), nor.getZ(i));
    I.push(si.getX(i), si.getY(i), si.getZ(i), si.getW(i));
    W.push(sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i));
  }
  const cache = new Map<number, number>();
  const count = pos.count;
  const mid = (a: number, b: number): number => {
    const key = Math.min(a, b) * count * 4 + Math.max(a, b);
    const known = cache.get(key);
    if (known !== undefined) return known;
    const id = P.length / 3;
    // Il punto medio si sposta verso la curva suggerita dalle normali, così i bordi non restano spigolosi.
    const pa = new Vector3().fromArray(P, a * 3);
    const pb = new Vector3().fromArray(P, b * 3);
    const na = new Vector3().fromArray(N, a * 3);
    const nb = new Vector3().fromArray(N, b * 3);
    const edge = pb.clone().sub(pa);
    const m = pa.clone().add(pb).multiplyScalar(0.5).addScaledVector(na, edge.dot(na) * 0.05).addScaledVector(nb, -edge.dot(nb) * 0.05);
    P.push(m.x, m.y, m.z);
    const n = na.add(nb).normalize();
    N.push(n.x, n.y, n.z);
    const weights = new Map<number, number>();
    for (const v of [a, b]) for (let k = 0; k < 4; k++) weights.set(I[v * 4 + k], (weights.get(I[v * 4 + k]) ?? 0) + W[v * 4 + k] / 2);
    const top = [...weights].sort((x, y) => y[1] - x[1]).slice(0, 4);
    while (top.length < 4) top.push([0, 0]);
    const sum = top.reduce((s, t) => s + t[1], 0) || 1;
    for (const [bone, w] of top) {
      I.push(bone);
      W.push(w / sum);
    }
    cache.set(key, id);
    return id;
  };
  const out: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const ab = mid(a, b);
    const bc = mid(b, c);
    const ca = mid(c, a);
    out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const r = new BufferGeometry();
  r.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  r.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3));
  r.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(I), 4));
  r.setAttribute('skinWeight', new BufferAttribute(new Float32Array(W), 4));
  r.setIndex(out);
  return r;
}

/** Ammorbidisce gli spigoli senza rimpicciolire la mano (Taubin) e ricalcola le normali. */
export function smooth(g: BufferGeometry, rounds = 8): void {
  const pos = g.getAttribute('position');
  const index = g.getIndex()!;
  // I vertici doppi, nello stesso punto, si muovono insieme: altrimenti la superficie si apre.
  const ids = new Map<string, number>();
  const weld = Array.from({ length: pos.count }, (_, i) => {
    const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => Math.round(v * 2e5)).join();
    const id = ids.get(key) ?? ids.size;
    ids.set(key, id);
    return id;
  });
  const points: Vector3[] = [];
  weld.forEach((id, i) => (points[id] ??= new Vector3().fromBufferAttribute(pos, i)));
  const links = points.map(() => new Set<number>());
  const faces: number[][] = [];
  for (let t = 0; t < index.count; t += 3) {
    const f = [0, 1, 2].map((k) => weld[index.getX(t + k)]);
    faces.push(f);
    f.forEach((v, k) => links[v].add(f[(k + 1) % 3]).add(f[(k + 2) % 3]));
  }
  for (let r = 0; r < rounds * 2; r++) {
    const step = r % 2 ? -0.53 : 0.5;
    const next = points.map((p, i) => {
      const m = new Vector3();
      links[i].forEach((j) => m.add(points[j]));
      return p.clone().addScaledVector(m.divideScalar(links[i].size || 1).sub(p), links[i].size ? step : 0);
    });
    next.forEach((p, i) => points[i].copy(p));
  }
  const normals = points.map(() => new Vector3());
  for (const [a, b, c] of faces) {
    const n = points[b].clone().sub(points[a]).cross(points[c].clone().sub(points[a]));
    for (const v of [a, b, c]) normals[v].add(n);
  }
  normals.forEach((n) => n.normalize());
  const nor = g.getAttribute('normal');
  weld.forEach((id, i) => {
    pos.setXYZ(i, points[id].x, points[id].y, points[id].z);
    nor.setXYZ(i, normals[id].x, normals[id].y, normals[id].z);
  });
}

function toSegment(p: Vector3, a: Vector3, b: Vector3): { distance: number; t: number } {
  const ab = b.clone().sub(a);
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return { distance: p.distanceTo(a.clone().addScaledVector(ab, t)), t };
}

/** Rilievo della pelle, in metri, in un punto della mano a riposo. `back`: 1 sul dorso, 0 sul palmo. */
function relief(bind: Bind, p: Vector3, back: number): { height: number; crease: number } {
  let height = 0;
  let crease = 0;
  for (let f = 1; f < 5; f++) {
    const [knuckle, middle, last] = chainOf(f).map((n) => bind[n].p);
    const wrist = bind[chainOf(f)[0].replace('phalanx-proximal', 'metacarpal')].p;
    // Distanza vista dall'alto: tendini e nocche affiorano sul dorso.
    const flat = (v: Vector3) => new Vector3(v.x, 0, v.z);
    const tendon = toSegment(flat(p), flat(wrist), flat(knuckle));
    height += back * 0.0011 * Math.exp(-((tendon.distance / 0.0026) ** 2)) * tendon.t;
    height += back * 0.0016 * Math.exp(-((flat(p).distanceTo(flat(knuckle)) / 0.0068) ** 2));
    for (const [joint, size] of [[middle, 1], [last, 0.7]] as const) {
      const along = p.clone().sub(joint).dot(last.clone().sub(knuckle).normalize());
      const near = Math.exp(-((along / (0.0042 * size)) ** 2)) * (p.distanceTo(joint) < 0.014 ? 1 : 0) * back;
      const wave = Math.cos((along / 0.0021) * Math.PI);
      height += near * 0.00022 * wave;
      crease += near * Math.max(0, -wave);
    }
  }
  const thumb = bind['thumb-phalanx-distal'].p;
  const dir = bind['thumb-tip'].p.clone().sub(thumb).normalize();
  const along = p.clone().sub(thumb).dot(dir);
  const near = Math.exp(-((along / 0.004) ** 2)) * (p.distanceTo(thumb) < 0.014 ? 1 : 0);
  height += near * 0.0002 * Math.cos((along / 0.0021) * Math.PI);
  crease += near * 0.5 * Math.max(0, -Math.cos((along / 0.0021) * Math.PI));
  return { height, crease };
}

const noise = (p: Vector3) =>
  Math.sin(p.x * 410 + Math.sin(p.z * 290) * 1.7) * Math.sin(p.z * 370 + 1.3) * 0.5 + Math.sin(p.x * 95 + p.z * 130 + p.y * 70) * 0.5;

export function detail(g: BufferGeometry, bind: Bind): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const colors = new Float32Array(pos.count * 3);
  const base = new Color('#dba284');
  const warm = new Color('#c96f5a');
  const pale = new Color('#e9bfa2');
  const dark = new Color('#a65f49');
  const spots = JOINTS.filter((n) => /tip|distal|intermediate|proximal/.test(n)).map((n) => ({
    p: bind[n].p, r: n.endsWith('tip') ? 0.013 : 0.0095, k: n.endsWith('tip') ? 0.5 : 0.36,
  }));
  const p = new Vector3();
  const n = new Vector3();
  const c = new Color();
  const e = 0.0004;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    const back = Math.max(0, Math.min(1, n.y * 1.6));
    const here = relief(bind, p, back);
    const at = (x: number, y: number, z: number) => relief(bind, new Vector3(p.x + x, p.y + y, p.z + z), back).height;
    const slope = new Vector3(at(e, 0, 0) - here.height, at(0, e, 0) - here.height, at(0, 0, e) - here.height).divideScalar(e);
    slope.addScaledVector(n, -slope.dot(n));
    const q = p.clone().addScaledVector(n, here.height);
    pos.setXYZ(i, q.x, q.y, q.z);
    n.addScaledVector(slope, -1).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
    const heat = Math.min(0.62, spots.reduce((s, j) => s + j.k * Math.exp(-((p.distanceTo(j.p) / j.r) ** 2)), 0));
    c.copy(base)
      .lerp(pale, Math.min(0.75, Math.max(0, p.z + 0.03) * 11) + here.height * 160)
      .lerp(warm, Math.max(0, heat + noise(p) * 0.05))
      .lerp(dark, Math.min(0.42, here.crease * 0.42));
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
}
