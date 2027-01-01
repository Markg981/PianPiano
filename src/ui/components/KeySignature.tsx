import { ClefShape } from '../kid/parts';
import { signatureText } from '../../training/theory';

/** Gradini sopra la prima linea (Mi) per ogni segno in chiave di violino, nell'ordine in cui si scrivono. */
const SHARPS = [8, 5, 9, 6, 3, 7, 4];
const FLATS = [4, 7, 3, 6, 2, 5, 1];

/** L'armatura di chiave, scritta come si trova all'inizio del rigo. */
export function KeySignature({ fifths }: { fifths: number }) {
  const places = (fifths > 0 ? SHARPS : FLATS).slice(0, Math.abs(fifths));
  return (
    <svg className="signature" viewBox="0 0 260 176" role="img" aria-label={signatureText(fifths)}>
      <path d="M10 58h240M10 74h240M10 90h240M10 106h240M10 122h240" stroke="currentColor" strokeWidth="1.4" />
      <g transform="translate(16 23.3) scale(1.3333)">
        <ClefShape />
      </g>
      {places.map((step, i) => {
        const x = 88 + i * 20;
        const y = 122 - step * 8;
        return fifths > 0 ? (
          <path key={i} d={`M${x - 3.5} ${y - 15}v31M${x + 3.5} ${y - 17}v31M${x - 8} ${y - 3.5}l16 -4M${x - 8} ${y + 6.5}l16 -4`} stroke="currentColor" strokeWidth="2.2" fill="none" />
        ) : (
          <path key={i} d={`M${x - 4} ${y - 26}V${y + 8}C${x + 4} ${y + 4} ${x + 8} ${y - 1} ${x + 6} ${y - 5}C${x + 4} ${y - 8} ${x - 1} ${y - 6} ${x - 4} ${y - 2}`} stroke="currentColor" strokeWidth="2.2" fill="none" />
        );
      })}
    </svg>
  );
}
