import { memo, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { handLetter } from '../../i18n';
import { demoCodeForMidi, demoKeyLabel } from '../../midi/demo';
import type { Hand, KeyInfo } from '../../music/model';
import { isBlackKey, midiName, midiNameWithOctave, mod, octaveMarker, scaleDegree } from '../../music/pitch';
import type { NoteNaming } from '../../music/pitch';
import { inRange } from '../../music/range';
import type { KeyRange } from '../../music/range';
import { ledToKeyX, screenColor } from '../../leds/frame';
import type { LedPixel, LedSettings, Rgb } from '../../leds/frame';
import { keyCenter } from '../../music/fingering';
import type { HandPose } from '../../music/fingering';
import type { KeyLabelMode } from '../../storage/types';
import { HandsLayer } from '../hands3d/HandsLayer';
import { targetsOf } from '../hands3d/targets';
import { Hands, HANDS_ROOM } from './Hands';

/**
 * Tastiera virtuale (SVG). Mostra, con segni distinti e mai solo con il colore:
 *  - il tasto da premere (cerchio "D" mano destra, quadrato "S" mano sinistra; le lettere cambiano con la lingua);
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
  /** Tasti neri con il nome in bemolle. */
  flats?: boolean;
  showFingering?: boolean;
  /** Do di partenza della mappatura dei tasti del computer (modalità demo). */
  demoBase?: number | null;
  /** Mani da disegnare sopra i tasti. */
  poses?: HandPose[];
  /** Copia della striscia LED, allineata ai tasti come quella vera. */
  strip?: { frame: LedPixel[]; settings: LedSettings };
  onDown?: (midi: number) => void;
  onUp?: (midi: number) => void;
  ariaLabel: string;
}

const W = 28;
const H = 120;
const BW = 17;
const BH = 74;
const FINGER_ROW = 24;
const LED_ROW = 14;
/** Striscia di feltro tra i tasti e il coperchio. */
const FELT = 5;
const HAS_WEBGL = typeof WebGL2RenderingContext !== 'undefined';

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
  flats,
  showFingering,
  demoBase,
  poses,
  strip,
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
  const ledRow = strip ? LED_ROW : 0;
  const top = fingerRow + ledRow + FELT;
  const totalH = H + top + (poses ? HANDS_ROOM : 0);

  const [flat, setFlat] = useState(!HAS_WEBGL);
  const left = keyCenter(keys[0].midi) - 0.5;
  const targets = useMemo(() => (poses && !flat ? targetsOf(poses, left, W, top) : null), [poses, flat, left, top]);

  const labelFor = (midi: number, black: boolean): string | null => {
    if (labels === 'off') return null;
    if (labels === 'degrees' && keyInfo && refTonic !== undefined) {
      const d = scaleDegree(midi, keyInfo, refTonic);
      return d.label + octaveMarker(d.octaveOffset);
    }
    if (black) return midiName(midi, naming, flats);
    return mod(midi, 12) === 0 ? midiNameWithOctave(midi, naming) : midiName(midi, naming);
  };

  // Il segno di errore resta leggibile anche se una mano copre il tasto.
  const wrongKey = wrong === null || wrong === undefined ? undefined : keys.find((k) => k.midi === wrong);

  const wrongMark = wrongKey && (
    <g className="mark">
      <circle className="k-wrong" cx={wrongKey.x + (wrongKey.black ? BW : W) / 2} cy={top + (wrongKey.black ? 52 : 84)} r={wrongKey.black ? 7.5 : 10} />
      <text className="mark-text" x={wrongKey.x + (wrongKey.black ? BW : W) / 2} y={top + (wrongKey.black ? 52 : 84)}>×</text>
    </g>
  );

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
    <div className="kbd-wrap" tabIndex={0}>
      <div className="kbd-stage" style={{ minWidth: whiteCount * 20, maxWidth: whiteCount * 44, '--kbd-ratio': (width / totalH).toFixed(3) } as CSSProperties}>
      <svg
        className="kbd"
        viewBox={`0 0 ${width} ${totalH}`}
        width="100%"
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
          <linearGradient id={`${patternId}w`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#d9d8d4" />
            <stop offset="0.1" stopColor="#f6f5f1" />
            <stop offset="0.94" stopColor="#fefefc" />
            <stop offset="0.955" stopColor="#dddbd5" />
            <stop offset="1" stopColor="#c6c3bc" />
          </linearGradient>
          <linearGradient id={`${patternId}b`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0f0d0e" />
            <stop offset="0.8" stopColor="#332e30" />
            <stop offset="0.86" stopColor="#5b5457" />
            <stop offset="0.9" stopColor="#1b1819" />
            <stop offset="1" stopColor="#080707" />
          </linearGradient>
          {(['rh', 'lh'] as const).map((h) => (
            <linearGradient key={h} id={`${patternId}${h}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={`var(--${h})`} stopOpacity="0.95" />
              <stop offset="0.75" stopColor={`var(--${h})`} stopOpacity="0.6" />
              <stop offset="1" stopColor={`var(--${h})`} stopOpacity="0.85" />
            </linearGradient>
          ))}
        </defs>

        <rect className="lacquer" width={width} height={top} />
        <rect className="felt" y={top - FELT} width={width} height={FELT + 1} />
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
          } else if (isDone && !poses) {
            mark = (
              <g className="mark">
                <circle className="k-done" cx={cx} cy={cy} r={r} />
                <text className="mark-text" x={cx} y={cy}>✓</text>
              </g>
            );
          } else if (exp && !poses) {
            mark =
              exp.hand === 'L' ? (
                <g className="mark">
                  <rect className="k-lh" x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx={3} />
                  <text className="mark-text" x={cx} y={cy}>{handLetter('L')}</text>
                </g>
              ) : (
                <g className="mark">
                  <circle className={exp.hand === 'R' ? 'k-rh' : 'k-any'} cx={cx} cy={cy} r={r} />
                  <text className="mark-text" x={cx} y={cy}>{exp.hand === 'R' ? handLetter('R') : '•'}</text>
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
                fill={isHeld ? undefined : `url(#${patternId}${k.black ? 'b' : 'w'})`}
                data-midi={out ? undefined : k.midi}
                x={k.x}
                y={top}
                width={w}
                height={h}
                rx={k.black ? 2 : 3}
              />
              {k.black && <rect className="key-shine" x={k.x + 3} y={top} width={w - 6} height={h - 13} rx={1.5} />}
              {poses && exp && (
                <rect
                  className={`key-lit${isDone ? ' done' : ''}`}
                  x={k.x + 1}
                  y={top}
                  width={w - 2}
                  height={h - 1}
                  rx={2}
                  fill={isDone ? undefined : `url(#${patternId}${exp.hand === 'L' ? 'lh' : 'rh'})`}
                />
              )}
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
                  <rect className="finger-box" x={cx - 8} y={ledRow + 3} width={16} height={17} rx={4} />
                  <text className="finger-text" x={cx} y={ledRow + 11.5}>{exp.finger}</text>
                </g>
              )}
            </g>
          );
        })}
        {strip && range && <LedRow strip={strip} range={range} low={keys[0].midi} width={width} />}
        {poses && flat && <Hands poses={poses} done={doneSet} low={keys[0].midi} unit={W} top={top} keyHeight={H} />}
        {poses && flat && wrongMark}
      </svg>
      {targets && (
        <>
          <HandsLayer targets={targets} width={width} height={totalH} onFail={() => setFlat(true)} />
          <svg className="kbd kbd-over" viewBox={`0 0 ${width} ${totalH}`} aria-hidden="true">
            {targets.map((t, h) => {
              const palm = t.tips[2].x;
              return t.tips.map((tip, i) => {
                if (!tip.press) return null;
                const midi = poses![h].fingers[i].midi!;
                const ok = doneSet.has(midi);
                // Il numero sta sulla falange, così unghia e tasto restano visibili.
                return (
                  <g key={`${t.hand}${i}`} className={`finger-no ${t.hand === 'L' ? 'lh' : 'rh'}${ok ? ' done' : ''}`} style={{ transform: `translate(${tip.x + (palm - tip.x) * [0.06, 0.2, 0, 0.2, 0.12][i]}px, ${tip.y + (i === 0 ? 24 : 27)}px)` }}>
                    <circle r={8.5} />
                    <text>{ok ? '✓' : i + 1}</text>
                  </g>
                );
              });
            })}
            {wrongMark}
          </svg>
        </>
      )}
      </div>
    </div>
  );
}

function LedRow({ strip, range, low, width }: { strip: NonNullable<Props['strip']>; range: KeyRange; low: number; width: number }) {
  const left = keyCenter(low) - (isBlackKey(low) ? 0 : 0.5);
  const lit = new Map(strip.frame.map(([i, ...c]): [number, Rgb] => [i, c]));
  return (
    <g aria-hidden="true" pointerEvents="none">
      <rect width={width} height={LED_ROW - 3} rx={2} fill="#15181f" />
      {Array.from({ length: strip.settings.ledCount }, (_, i) => {
        const x = (ledToKeyX(i, range, strip.settings) - left) * W;
        if (x < 2 || x > width - 2) return null;
        const c = lit.get(i);
        const { fill, opacity } = c ? screenColor(c) : { fill: '#363b47', opacity: 1 };
        return <rect key={i} x={x - 2.5} y={3} width={5} height={5} rx={1} fill={fill} opacity={opacity} />;
      })}
    </g>
  );
}

export const VirtualKeyboard = memo(VirtualKeyboardImpl);
