import { keyCenter } from '../../music/fingering';
import type { HandPose } from '../../music/fingering';
import { isBlackKey } from '../../music/pitch';

/**
 * Le due mani viste dall'alto, disegnate sopra la tastiera. Il dito che suona è pieno e
 * arriva sul tasto; gli altri restano arretrati. La mano in attesa è più trasparente.
 */

export const HANDS_ROOM = 122;
const LENGTH = [0, 24, 6, 0, 5, 16];

export function Hands({ poses, done, low, unit, top, keyHeight }: { poses: HandPose[]; done: Set<number>; low: number; unit: number; top: number; keyHeight: number }) {
  const left = keyCenter(low) - (isBlackKey(low) ? 0 : 0.5);
  const toX = (x: number) => (x - left) * unit;
  return (
    <g className="hands" aria-hidden="true">
      {poses.map((pose) => {
        const middle = pose.fingers[2];
        const dir = pose.hand === 'R' ? 1 : -1;
        const palmX = toX(middle.x) + dir * 2;
        const palmY = top + keyHeight + 62;
        return (
          <g key={pose.hand} className={`hand ${pose.hand === 'R' ? 'rh' : 'lh'}${pose.playing ? '' : ' waiting'}`}>
            <path className="palm" style={{ transform: `translate(${palmX}px, ${palmY}px)` }} d="M-42,-14 Q-40,-30 0,-32 Q40,-30 42,-14 L36,60 L-36,60 Z" />
            {pose.fingers.map((f) => {
              const press = f.midi !== undefined;
              const x = toX(f.x);
              const tipY = press ? top + (isBlackKey(f.midi!) ? 52 : 84) : top + 96 + LENGTH[f.finger] * 0.6;
              const baseX = palmX + dir * [0, -38, -25, -6, 13, 30][f.finger];
              const baseY = palmY + (f.finger === 1 ? 12 : -14);
              const d = `M${baseX.toFixed(1)},${baseY.toFixed(1)} Q${((baseX + x * 2) / 3).toFixed(1)},${((baseY + tipY) / 2).toFixed(1)} ${x.toFixed(1)},${tipY.toFixed(1)}`;
              return (
                <g key={f.finger}>
                  <path className="finger-edge" d={d} style={{ d: `path("${d}")` } as React.CSSProperties} />
                  <path className="finger-fill" d={d} style={{ d: `path("${d}")` } as React.CSSProperties} />
                </g>
              );
            })}
            {pose.fingers.map((f) => {
              const press = f.midi !== undefined;
              const y = press ? top + (isBlackKey(f.midi!) ? 52 : 84) : top + 96 + LENGTH[f.finger] * 0.6;
              const ok = press && done.has(f.midi!);
              return (
                <g key={f.finger} className={`tip${press ? ' press' : ''}${ok ? ' done' : ''}`} style={{ transform: `translate(${toX(f.x)}px, ${y}px)` }}>
                  <circle r={press ? (isBlackKey(f.midi!) ? 8.5 : 11) : 6.5} />
                  <text>{ok ? '✓' : f.finger}</text>
                </g>
              );
            })}
          </g>
        );
      })}
    </g>
  );
}
