import { mod } from '../../music/pitch';
import { ClefShape } from '../kid/parts';
import { tr } from '../../i18n';

const ORDER = [0, 2, 4, 5, 7, 9, 11];
const diatonic = (midi: number) => Math.floor(midi / 12) * 7 + ORDER.indexOf(mod(midi, 12));
const STEP = 8;
const BOTTOM = 122;

/** Una nota sola sul suo rigo, in chiave di violino o di basso (solo tasti bianchi). */
export function GrandNote({ midi, bass }: { midi: number; bass: boolean }) {
  const steps = diatonic(midi) - diatonic(bass ? 43 : 64);
  const y = BOTTOM - steps * STEP;
  const ledgers: number[] = [];
  for (let s = -2; s >= steps; s -= 2) ledgers.push(s);
  for (let s = 10; s <= steps; s += 2) ledgers.push(s);
  const up = steps < 4;
  return (
    <svg className="one-note" viewBox="0 0 300 176" role="img" aria-label={bass ? tr('Una nota in chiave di basso') : tr('Una nota in chiave di violino')}>
      <path d="M18 58h264M18 74h264M18 90h264M18 106h264M18 122h264" stroke="currentColor" strokeWidth="1.4" />
      {bass ? (
        <g fill="none" stroke="currentColor" strokeWidth="4.4" strokeLinecap="round">
          <path d="M36 75C35 62 48 57 58 62C74 70 70 100 34 117" />
          <circle cx="38" cy="75" r="4.4" fill="currentColor" stroke="none" />
          <path d="M80 66v.01M80 82v.01" strokeWidth="6" />
        </g>
      ) : (
        <g transform="translate(26 23.3) scale(1.3333)">
          <ClefShape />
        </g>
      )}
      {ledgers.map((s) => (
        <path key={s} d={`M150 ${BOTTOM - s * STEP}h44`} stroke="currentColor" strokeWidth="1.4" />
      ))}
      <ellipse cx="172" cy={y} rx="10.5" ry="7.6" fill="currentColor" transform={`rotate(-20 172 ${y})`} />
      <path d={up ? `M181.6 ${y - 2}V${y - 50}` : `M162.4 ${y + 2}V${y + 50}`} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
