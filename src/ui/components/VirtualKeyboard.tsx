import { memo, useId, useMemo, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { demoCodeForMidi, demoKeyLabel } from '../../midi/demo';
import type { Hand, KeyInfo } from '../../music/model';
import { isBlackKey, midiName, midiNameWithOctave, mod, octaveMarker, scaleDegree } from '../../music/pitch';
import type { NoteNaming } from '../../music/pitch';
import { inRange } from '../../music/range';
import type { KeyRange } from '../../music/range';
import type { KeyLabelMode } from '../../storage/types';

/**
 * Tastiera virtuale (SVG). Mostra, con segni distinti e mai solo con il colore:
 *  - il tasto da premere (cerchio "D" mano destra, quadrato "S" mano sinistra);
 *  - i tasti premuti davvero (tasto grigio con bordo spesso);
 *  - le note già suonate dell'accordo ("✓"), il tasto sbagliato ("×"), il prossimo (tratteggio);
 *  - i tasti fuori dall'estensione dello strumento (tratteggio diagonale, non cliccabili).
 * La diteggiatura sta in una riga separata sopra i tasti: non va confusa con i gradi della scala.
 */

export interface ExpectedKey {
  hand: Hand | null;
  finger?: number;
}

interface Props {
  low: number;
  high: number;
  /** Estensione dello strumento: i tasti fuori vengono tratteggiati. */
  range?: KeyRange | null;
  expected?: Map<number, ExpectedKey>;
  done?: number[];
  next?: number[];
  held?: number[];
  wrong?: number | null;
  /** Tasti da mostrare come soluzione (quiz "trova il tasto"). */
  highlight?: number[];
  labels: KeyLabelMode;
  naming: NoteNaming;
  keyInfo?: Pick<KeyInfo, 'fifths' | 'mode'>;
  refTonic?: number;
  showFingering?: boolean;
  /** Do di partenza della mappatura dei tasti del computer (modalità demo). */
  demoBase?: number | null;
  onDown?: (midi: number) => void;
  onUp?: (midi: number) => void;
  ariaLabel: string;
}

const W = 28;
const H = 120;
const BW = 17;
const BH = 74;
const FINGER_ROW = 24;

interface KeyGeom {
  midi: number;
  x: number;
  black: boolean;
}

function buildLayout(low: number, high: number): { keys: KeyGeom[]; width: number } {
  let lo = Math.max(0, Math.min(low, high));
  let hi = Math.min(127, Math.max(low, high));
  while (isBlackKey(lo) && lo > 0) lo--;
  while (isBlackKey(hi) && hi < 127) hi++;
  const whites: KeyGeom[] = [];
  const blacks: KeyGeom[] = [];
  let w = 0;
  for (let m = lo; m <= hi; m++) {
    if (isBlackKey(m)) blacks.push({ midi: m, x: w * W - BW / 2, black: true });
    else {
      whites.push({ midi: m, x: w * W, black: false });
      w++;
    }
  }
  return { keys: [...whites, ...blacks], width: w * W };
}

function VirtualKeyboardImpl({
  low,
  high,
  range,
  expected,
  done,
  next,
  held,
  wrong,
  highlight,
  labels,
  naming,
  keyInfo,
  refTonic,
  showFingering,
  demoBase,
  onDown,
  onUp,
  ariaLabel,
}: Props) {
  const patternId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const pointers = useRef(new Map<number, number>());
  const { keys, width } = useMemo(() => buildLayout(low, high), [low, high]);
  const whiteCount = width / W;

  const doneSet = useMemo(() => new Set(done ?? []), [done]);
  const nextSet = useMemo(() => new Set(next ?? []), [next]);
  const heldSet = useMemo(() => new Set(held ?? []), [held]);
  const hintSet = useMemo(() => new Set(highlight ?? []), [highlight]);

  const fingerRow = showFingering ? FINGER_ROW : 0;
  const top = fingerRow;
  const totalH = H + fingerRow;

  const labelFor = (midi: number, black: boolean): string | null => {
    if (labels === 'off') return null;
    if (labels === 'degrees' && keyInfo && refTonic !== undefined) {
      const d = scaleDegree(midi, keyInfo, refTonic);
      return d.label + octaveMarker(d.octaveOffset);
    }
    if (black) return midiName(midi, naming);
    return mod(midi, 12) === 0 ? midiNameWithOctave(midi, naming) : midiName(midi, naming);
  };

  const release = (pointerId: number) => {
    const midi = pointers.current.get(pointerId);
    if (midi === undefined) return;
    pointers.current.delete(pointerId);
    onUp?.(midi);
  };

  const handleDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!onDown) return;
    const el = (e.target as Element).closest('[data-midi]');
    if (!el) return;
    const midi = Number(el.getAttribute('data-midi'));
    if (!Number.isFinite(midi)) return;
    e.preventDefault();
    release(e.pointerId);
    pointers.current.set(e.pointerId, midi);
    onDown(midi);
  };

  return (
    <div className="kbd-wrap">
      <svg
        className="kbd"
        viewBox={`0 0 ${width} ${totalH}`}
        width="100%"
        style={{ minWidth: whiteCount * 20, maxWidth: whiteCount * 44 }}
        role="img"
        aria-label={ariaLabel}
        onPointerDown={handleDown}
        onPointerUp={(e) => release(e.pointerId)}
        onPointerCancel={(e) => release(e.pointerId)}
        onPointerLeave={(e) => release(e.pointerId)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#ffffff" fillOpacity="0.55" />
            <rect width="2.5" height="6" fill="#6b7280" />
          </pattern>
        </defs>

        {keys.map((k) => {
          const w = k.black ? BW : W;
          const h = k.black ? BH : H;
          const isHeld = heldSet.has(k.midi);
          const out = range ? !inRange(k.midi, range) : false;
          const exp = expected?.get(k.midi);
          const isWrong = wrong === k.midi;
          const isDone = doneSet.has(k.midi);
          const isNext = nextSet.has(k.midi);
          const isHint = hintSet.has(k.midi);
          const cx = k.x + w / 2;
          const cy = top + (k.black ? 52 : 84);
          const r = k.black ? 7.5 : 10;
          const label = labelFor(k.midi, k.black);
          const showLabel = label !== null && (!k.black || exp !== undefined || isNext || isHeld || isWrong || isHint);
          const hintCode = demoBase !== null && demoBase !== undefined ? demoCodeForMidi(k.midi, demoBase) : null;

          let mark: ReactNode = null;
          if (isWrong) {
            mark = (
              <g className="mark">
                <circle className="k-wrong" cx={cx} cy={cy} r={r} />
                <text className="mark-text" x={cx} y={cy}>×</text>
              </g>
            );
          } else if (isDone) {
            mark = (
              <g className="mark">
                <circle className="k-done" cx={cx} cy={cy} r={r} />
                <text className="mark-text" x={cx} y={cy}>✓</text>
              </g>
            );
          } else if (exp) {
            mark =
              exp.hand === 'L' ? (
                <g className="mark">
                  <rect className="k-lh" x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx={3} />
                  <text className="mark-text" x={cx} y={cy}>S</text>
                </g>
              ) : (
                <g className="mark">
                  <circle className={exp.hand === 'R' ? 'k-rh' : 'k-any'} cx={cx} cy={cy} r={r} />
                  <text className="mark-text" x={cx} y={cy}>{exp.hand === 'R' ? 'D' : '•'}</text>
                </g>
              );
          } else if (isNext) {
            mark = (
              <g className="mark">
                <circle className={k.black ? 'k-next on-black' : 'k-next'} cx={cx} cy={cy} r={r - 1} />
              </g>
            );
          } else if (isHint) {
            mark = (
              <g className="mark">
                <circle className="k-hint" cx={cx} cy={cy} r={r} />
                <text className="mark-text" x={cx} y={cy}>?</text>
              </g>
            );
          }

          return (
            <g key={k.midi}>
              <rect
                className={`${k.black ? 'key-black' : 'key-white'}${isHeld ? ' key-held' : ''}`}
                data-midi={out ? undefined : k.midi}
                x={k.x}
                y={top}
                width={w}
                height={h}
                rx={k.black ? 2 : 3}
              />
              {isHeld && (
                <rect
                  className={k.black ? 'held-ring on-black' : 'held-ring'}
                  x={k.x + 2}
                  y={top + 2}
                  width={w - 4}
                  height={h - 4}
                  rx={2}
                  pointerEvents="none"
                />
              )}
              {hintCode && !out && (
                <text className={k.black ? 'hint on-black' : 'hint'} x={cx} y={top + (k.black ? 12 : 102)}>
                  {demoKeyLabel(hintCode)}
                </text>
              )}
              {mark}
              {showLabel && (
                <text className={k.black ? 'lbl on-black' : 'lbl'} x={cx} y={top + (k.black ? 34 : H - 7)}>
                  {label}
                </text>
              )}
              {out && (
                <rect
                  className="key-out"
                  x={k.x}
                  y={top}
                  width={w}
                  height={h}
                  rx={k.black ? 2 : 3}
                  fill={`url(#${patternId})`}
                />
              )}
              {showFingering && exp?.finger !== undefined && (
                <g className="mark">
                  <rect className="finger-box" x={cx - 8} y={3} width={16} height={17} rx={4} />
                  <text className="finger-text" x={cx} y={11.5}>{exp.finger}</text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export const VirtualKeyboard = memo(VirtualKeyboardImpl);
