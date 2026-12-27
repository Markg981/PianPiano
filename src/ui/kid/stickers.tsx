import type { ReactNode } from 'react';
import type { Sticker, StickerArt } from '../../course/rewards';

const COLORS = ['#c0263a', '#ba510a', '#8a6a00', '#2a7d3c', '#0f7285', '#2857b8', '#7a3fa8'];
const IVORY = '#fbfaf6';

function star(cx: number, cy: number, R: number, r = R * 0.42): string {
  return Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r : R;
    return `${(cx + d * Math.cos(a)).toFixed(1)},${(cy + d * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
}

const line = { fill: 'none', stroke: IVORY, strokeWidth: 4.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Disegni semplici, fatti di poche forme: si riconoscono anche piccoli. */
const ART: Record<StickerArt, (color: string) => ReactNode> = {
  key: () => (
    <>
      <rect x="37" y="26" width="22" height="50" rx="5" fill={IVORY} />
      <path d="M48 12v8M34 16l5 7M62 16l-5 7" {...line} />
    </>
  ),
  waves: () => (
    <>
      <circle cx="30" cy="48" r="7" fill={IVORY} />
      <path d="M43 36q9 12 0 24M53 28q15 20 0 40M63 21q21 27 0 54" {...line} />
    </>
  ),
  drum: () => (
    <>
      <path d="M24 42v18q24 14 48 0V42" {...line} />
      <ellipse cx="48" cy="42" rx="24" ry="9" {...line} />
      <path d="M31 17l13 16M65 17L52 33" {...line} />
    </>
  ),
  hand: () => (
    <g fill={IVORY}>
      <rect x="31" y="47" width="34" height="29" rx="11" />
      <rect x="31" y="26" width="7" height="28" rx="3.5" />
      <rect x="40" y="19" width="7" height="34" rx="3.5" />
      <rect x="49" y="21" width="7" height="32" rx="3.5" />
      <rect x="58" y="29" width="7" height="26" rx="3.5" />
      <rect x="21" y="46" width="8" height="22" rx="4" transform="rotate(-32 25 64)" />
    </g>
  ),
  note: () => (
    <g fill={IVORY}>
      <ellipse cx="40" cy="65" rx="11" ry="8" transform="rotate(-20 40 65)" />
      <rect x="47" y="22" width="4.5" height="43" />
      <path d="M51 22q17 6 12 24q-2-10-12-10z" />
    </g>
  ),
  notes: () => (
    <g fill={IVORY}>
      <ellipse cx="31" cy="67" rx="10" ry="7.5" transform="rotate(-20 31 67)" />
      <ellipse cx="59" cy="61" rx="10" ry="7.5" transform="rotate(-20 59 61)" />
      <rect x="37" y="30" width="4.5" height="37" />
      <rect x="65" y="24" width="4.5" height="37" />
      <path d="M37 28l32.5-7v9L37 37z" />
    </g>
  ),
  staff: () => (
    <>
      <path d="M22 32h52M22 41h52M22 50h52M22 59h52M22 68h52" fill="none" stroke={IVORY} strokeWidth="2.6" strokeLinecap="round" />
      <ellipse cx="52" cy="59" rx="8.5" ry="6.5" fill={IVORY} transform="rotate(-20 52 59)" />
      <rect x="58" y="26" width="3.6" height="33" fill={IVORY} />
    </>
  ),
  stars: () => (
    <g fill={IVORY}>
      <polygon points={star(48, 40, 17)} />
      <polygon points={star(28, 62, 11)} />
      <polygon points={star(68, 62, 11)} />
    </g>
  ),
  star: () => <polygon points={star(48, 49, 29, 14)} fill={IVORY} />,
  sun: () => (
    <>
      <circle cx="48" cy="48" r="15" fill={IVORY} />
      <path d="M48 19v8M48 69v8M19 48h8M69 48h8M27.5 27.5l5.7 5.7M62.8 62.8l5.7 5.7M27.5 68.5l5.7-5.7M62.8 33.2l5.7-5.7" {...line} />
    </>
  ),
  week: () => (
    <>
      <rect x="25" y="27" width="46" height="44" rx="7" fill={IVORY} />
      <path d="M36 21v11M60 21v11" {...line} />
    </>
  ),
  world: () => (
    <g fill={IVORY}>
      <ellipse cx="45" cy="54" rx="23" ry="17.5" transform="rotate(-18 45 54)" />
      <rect x="63.5" y="16" width="5" height="34" />
    </g>
  ),
  curtain: () => (
    <>
      <path d="M21 22h27q-2 26-17 52H21zM75 22H48q2 26 17 52h10z" fill={IVORY} />
      <polygon points={star(48, 62, 10)} fill="#e5b64a" />
    </>
  ),
  cup: () => (
    <>
      <path d="M32 24h32v15q0 19-16 19t-16-19z" fill={IVORY} />
      <path d="M32 29q-12-1-10 11q2 9 12 9M64 29q12-1 10 11q-2 9-12 9" {...line} strokeWidth={4} />
      <rect x="45" y="58" width="6" height="10" fill={IVORY} />
      <rect x="35" y="68" width="26" height="7" rx="2" fill={IVORY} />
    </>
  ),
};

/** Posizione del numero: dentro la figura dove c'è posto, altrimenti in un bollino. */
const INSIDE: Partial<Record<StickerArt, [number, number]>> = { star: [48, 56], sun: [48, 54], week: [48, 61], world: [45, 61] };

export function StickerArtwork({ sticker, index, earned = true, size = 96 }: { sticker: Sticker; index: number; earned?: boolean; size?: number }) {
  const color = COLORS[index % COLORS.length];
  const inside = INSIDE[sticker.art];
  return (
    <svg className={`sticker${earned ? '' : ' missing'}`} viewBox="0 0 96 96" width={size} height={size} aria-hidden="true" focusable="false">
      <circle cx="48" cy="48" r="46" fill="#e5b64a" />
      <circle cx="48" cy="48" r="41" fill={color} />
      <circle cx="48" cy="48" r="37.5" fill="none" stroke={IVORY} strokeWidth="1.3" strokeDasharray="1.5 5" strokeLinecap="round" opacity="0.7" />
      {ART[sticker.art](color)}
      {sticker.label && inside && (
        <text x={inside[0]} y={inside[1]} textAnchor="middle" fontSize={sticker.label.length > 1 ? 17 : 21} fontWeight="700" fill={color}>
          {sticker.label}
        </text>
      )}
      {sticker.label && !inside && (
        <>
          <circle cx="73" cy="73" r="12" fill={IVORY} stroke={color} strokeWidth="2" />
          <text x="73" y="79" textAnchor="middle" fontSize="15" fontWeight="700" fill={color}>
            {sticker.label}
          </text>
        </>
      )}
    </svg>
  );
}
