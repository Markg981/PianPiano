import {
  Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Matrix4, Mesh, MeshPhysicalMaterial,
  OrthographicCamera, PCFSoftShadowMap, PlaneGeometry, Quaternion, Raycaster, Scene, ShadowMaterial, SkinnedMesh, SphereGeometry,
  SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import handUrl from './hand.glb?url';
import { detail, smooth, subdivide } from './skin';
import { chainOf, JOINTS, poseHand, type Bind } from './rig';

/** Unità del disegno SVG per metro: un tasto bianco è largo 28 unità e 23,5 mm. */
export const UNITS_PER_METER = 28 / 0.0235;
const SIZE = 0.93;

export interface Tip {
  /** Posizione sul disegno della tastiera (unità SVG, y verso chi suona). */
  x: number;
  y: number;
  press: boolean;
}
export interface HandTarget {
  hand: 'R' | 'L';
  tips: Tip[];
}

interface HandActor {
  group: Group;
  mesh: SkinnedMesh;
  bind: Bind;
  nails: Array<{ mesh: Mesh; offset: Matrix4; joint: string }>;
  current: Vector3[] | null;
  goal: Vector3[] | null;
}

const HEIGHT_PRESS = 0.0065;
const HEIGHT_REST = 0.017;

export class HandsScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, -2, 2);
  private readonly hands = new Map<'R' | 'L', HandActor>();
  private readonly sun = new DirectionalLight('#fff3e4', 2.5);
  private raf = 0;
  private last = 0;
  private disposed = false;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  private constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.scene.add(new HemisphereLight('#ffffff', '#c98f76', 1.5));
    const fill = new DirectionalLight('#cfe0ff', 0.7);
    fill.position.set(0.5, 0.5, 0.6);
    this.scene.add(fill);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 1024);
    this.sun.shadow.radius = 9;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.002;
    this.scene.add(this.sun, this.sun.target);
    const floor = new Mesh(new PlaneGeometry(6, 2), new ShadowMaterial({ opacity: 0.24 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  static async create(canvas: HTMLCanvasElement): Promise<HandsScene> {
    const view = new HandsScene(canvas);
    try {
      const loader = new GLTFLoader();
      const [right, left] = await Promise.all([loader.loadAsync(handUrl), loader.loadAsync(handUrl)]);
      view.hands.set('R', view.actor(right.scene as unknown as Group, false));
      view.hands.set('L', view.actor(left.scene as unknown as Group, true));
      return view;
    } catch (err) {
      view.dispose();
      throw err;
    }
  }

  private actor(model: Group, mirrored: boolean): HandActor {
    let found: SkinnedMesh | null = null;
    model.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) found = o as SkinnedMesh;
    });
    if (!found) throw new Error('modello della mano non valido');
    const mesh: SkinnedMesh = found;
    // Nel file le dita puntano verso −y e il dorso verso +x: si riporta tutto nello spazio della tastiera.
    const turn = new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
    mesh.geometry.applyMatrix4(turn);
    mesh.skeleton.boneInverses.forEach((inv) => inv.copy(turn.clone().multiply(inv.clone().invert()).invert()));
    const bones = new Map(mesh.skeleton.bones.map((b, i) => [b.name, { bone: b, bind: mesh.skeleton.boneInverses[i].clone().invert() }]));
    const bind: Bind = {};
    for (const name of JOINTS) {
      const p = new Vector3();
      const q = new Quaternion();
      bones.get(name)!.bind.decompose(p, q, new Vector3());
      bind[name] = { p, q };
    }
    // Le ossa si muovono in coordinate assolute: si staccano dalla gerarchia del file.
    const group = new Group();
    for (const { bone } of bones.values()) group.add(bone);
    group.add(mesh);
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    mesh.updateMatrixWorld(true);
    mesh.bindMatrix.identity();
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const nails = nailsOf(mesh, bind, group);
    mesh.geometry = subdivide(subdivide(mesh.geometry));
    smooth(mesh.geometry, 14);
    detail(mesh.geometry, bind);
    mesh.material = new MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.52, metalness: 0, sheen: 0.55, sheenColor: new Color('#ff9b7a'), sheenRoughness: 0.5, clearcoat: 0.06, clearcoatRoughness: 0.6,
    });
    group.scale.set(mirrored ? -SIZE : SIZE, SIZE, SIZE);
    group.visible = false;
    this.scene.add(group);
    return { group, mesh, bind, nails, current: null, goal: null };
  }

  /** Inquadratura: gli stessi confini del disegno SVG. */
  resize(widthPx: number, heightPx: number, widthUnits: number, heightUnits: number): void {
    this.renderer.setSize(widthPx, heightPx, false);
    const w = widthUnits / UNITS_PER_METER;
    const h = heightUnits / UNITS_PER_METER;
    Object.assign(this.camera, { left: 0, right: w, top: 0, bottom: -h });
    this.camera.position.set(0, 1, 0);
    this.camera.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
    this.camera.updateProjectionMatrix();
    this.sun.position.set(w / 2 - 0.13, 0.6, -0.1);
    this.sun.target.position.set(w / 2, 0, h / 2);
    const s = this.sun.shadow.camera;
    Object.assign(s, { left: -w / 2 - 0.1, right: w / 2 + 0.1, top: 0.35, bottom: -0.35, near: 0.05, far: 1.2 });
    s.updateProjectionMatrix();
    this.sun.shadow.needsUpdate = true;
    this.draw();
  }

  setTargets(targets: HandTarget[]): void {
    for (const [side, actor] of this.hands) {
      const t = targets.find((x) => x.hand === side);
      actor.group.visible = !!t;
      if (!t) {
        actor.goal = actor.current = null;
        continue;
      }
      const sign = side === 'L' ? -1 : 1;
      actor.goal = t.tips.map(
        (p) => new Vector3((sign * p.x) / UNITS_PER_METER / SIZE, (p.press ? HEIGHT_PRESS : HEIGHT_REST) / SIZE, p.y / UNITS_PER_METER / SIZE),
      );
      if (!actor.current || this.still) actor.current = actor.goal.map((v) => v.clone());
    }
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number): void => {
    this.raf = 0;
    if (this.disposed) return;
    const k = 1 - Math.exp(-Math.min(0.1, (now - this.last) / 1000) * 17);
    this.last = now;
    let moving = false;
    for (const { current, goal } of this.hands.values()) {
      if (!current || !goal) continue;
      current.forEach((c, i) => {
        const g = goal[i];
        const far = Math.hypot(c.x - g.x, c.z - g.z);
        c.x += (g.x - c.x) * k;
        c.z += (g.z - c.z) * k;
        // Chi si sposta alza il dito, poi lo appoggia.
        c.y += (g.y + Math.min(0.016, far * 0.5) - c.y) * Math.min(1, k * 1.5);
        if (c.distanceTo(g) > 0.0003) moving = true;
        else c.copy(g);
      });
    }
    this.draw();
    if (moving) this.raf = requestAnimationFrame(this.tick);
  };

  private draw(): void {
    if (this.disposed) return;
    const m = new Matrix4();
    const one = new Vector3(1, 1, 1);
    for (const { mesh, bind, nails, current } of this.hands.values()) {
      if (!current) continue;
      const pose = poseHand(bind, { tips: current });
      for (const bone of mesh.skeleton.bones) {
        const j = pose[bone.name];
        bone.position.copy(j.p);
        bone.quaternion.copy(j.q);
        bone.scale.copy(one);
      }
      for (const nail of nails) {
        const j = pose[nail.joint];
        nail.mesh.matrix.copy(m.compose(j.p, j.q, one)).multiply(nail.offset);
        nail.mesh.matrixWorldNeedsUpdate = true;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mat.dispose();
    });
    this.renderer.dispose();
  }
}

/** Il modello non ha le unghie: si aggiungono sul dorso dell'ultima falange, appena affondate. */
function nailsOf(mesh: SkinnedMesh, bind: Bind, group: Group): HandActor['nails'] {
  const still = new Mesh(mesh.geometry, new MeshPhysicalMaterial({ side: DoubleSide }));
  const material = new MeshPhysicalMaterial({ color: '#efc1ae', roughness: 0.26, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  const shape = new SphereGeometry(1, 24, 16);
  const nails = [0, 1, 2, 3, 4].map((f) => {
    const [, , joint, tip] = chainOf(f);
    const a = bind[joint];
    const along = bind[tip].p.clone().sub(a.p).normalize();
    const up = new Vector3(0, 1, 0).applyQuaternion(a.q);
    up.addScaledVector(along, -up.dot(along)).normalize();
    const center = a.p.clone().lerp(bind[tip].p, 0.88);
    const hit = new Raycaster(center.clone().addScaledVector(up, 0.05), up.clone().negate()).intersectObject(still)[0];
    const at = hit ? hit.point : center.addScaledVector(up, 0.007);
    const width = [0.0072, 0.0056, 0.0059, 0.0055, 0.0045][f];
    const basis = new Matrix4().makeBasis(new Vector3().crossVectors(up, along).negate(), up, along.clone().negate());
    const world = new Matrix4()
      .compose(at.addScaledVector(up, -0.0008), new Quaternion().setFromRotationMatrix(basis), new Vector3(width, 0.0021, width * 1.3));
    const nail = new Mesh(shape, material);
    nail.matrixAutoUpdate = false;
    nail.frustumCulled = false;
    group.add(nail);
    const inverse = new Matrix4().compose(a.p, a.q, new Vector3(1, 1, 1)).invert();
    return { mesh: nail, joint, offset: inverse.multiply(world) };
  });
  (still.material as MeshPhysicalMaterial).dispose();
  return nails;
}
