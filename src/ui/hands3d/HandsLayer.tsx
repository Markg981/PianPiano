import { useEffect, useRef, useState } from 'react';
import type { HandTarget, HandsScene } from './scene';

/**
 * Tela con le mani 3D, sovrapposta al disegno dei tasti. Il motore 3D si carica solo quando
 * serve; se il browser non lo supporta, `onFail` fa tornare alle mani disegnate.
 */
export function HandsLayer({ targets, width, height, onFail }: { targets: HandTarget[]; width: number; height: number; onFail: () => void }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [scene, setScene] = useState<HandsScene | null>(null);
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    let alive = true;
    let made: HandsScene | null = null;
    const el = canvas.current;
    if (!el) return;
    const lost = () => fail.current();
    el.addEventListener('webglcontextlost', lost);
    import('./scene')
      .then((m) => m.HandsScene.create(el))
      .then((s) => {
        if (!alive) return s.dispose();
        made = s;
        setScene(s);
      })
      .catch(() => alive && fail.current());
    return () => {
      alive = false;
      el.removeEventListener('webglcontextlost', lost);
      made?.dispose();
    };
  }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!scene || !el) return;
    const fit = () => {
      if (el.clientWidth && el.clientHeight) scene.resize(el.clientWidth, el.clientHeight, width, height);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [scene, width, height]);

  useEffect(() => scene?.setTargets(targets), [scene, targets]);

  return <canvas ref={canvas} className="hands-3d" aria-hidden="true" />;
}
