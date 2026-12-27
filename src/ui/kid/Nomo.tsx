export type NomoMood = 'idle' | 'happy' | 'think' | 'sleep';

/**
 * Nomo, il piccolo metronomo che accompagna i bambini. È un personaggio originale di PianPiano:
 * corpo di feltro bordeaux, pancia d'avorio e un pendolo d'ottone che gli fa da antenna.
 */
export function Nomo({ mood = 'idle', size = 96 }: { mood?: NomoMood; size?: number }) {
  return (
    <svg className={`nomo ${mood}`} viewBox="0 0 120 150" width={size} height={size * 1.25} aria-hidden="true" focusable="false">
      <ellipse cx="60" cy="144" rx="36" ry="5" fill="#000" opacity="0.3" />
      <g className="nomo-all">
        <g className="nomo-rod">
          <line x1="60" y1="100" x2="60" y2="14" stroke="#e5b64a" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="51" y="22" width="18" height="14" rx="3.5" fill="#e5b64a" stroke="#9a7420" strokeWidth="1.5" />
        </g>
        <g className="nomo-arm left">
          <line x1="28" y1="96" x2="13" y2="106" stroke="#6d1528" strokeWidth="7" strokeLinecap="round" />
          <circle cx="12" cy="107" r="5.5" fill="#e5b64a" />
        </g>
        <g className="nomo-arm right">
          <line x1="92" y1="96" x2="107" y2="106" stroke="#6d1528" strokeWidth="7" strokeLinecap="round" />
          <circle cx="108" cy="107" r="5.5" fill="#e5b64a" />
        </g>
        <rect x="33" y="131" width="20" height="10" rx="5" fill="#e5b64a" />
        <rect x="67" y="131" width="20" height="10" rx="5" fill="#e5b64a" />
        <path d="M45 44H75Q82 44 83.6 51L101 124Q103 135 92 135H28Q17 135 19 124L36.4 51Q38 44 45 44Z" fill="#a3243f" stroke="#6d1528" strokeWidth="2" />
        <path d="M49 55H71Q75 55 76 59L86 103Q87.5 111 80 111H40Q32.5 111 34 103L44 59Q45 55 49 55Z" fill="#fbfaf6" />
        <rect x="49" y="117" width="22" height="8" rx="4" fill="#e5b64a" />
        <circle cx="42.5" cy="94" r="4" fill="#ef9aa9" opacity="0.75" />
        <circle cx="77.5" cy="94" r="4" fill="#ef9aa9" opacity="0.75" />
        {mood === 'happy' ? (
          <>
            <path d="M45 86Q50.5 79 56 86M64 86Q69.5 79 75 86" fill="none" stroke="#211d20" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M51 94Q60 107 69 94Z" fill="#6d1528" stroke="#211d20" strokeWidth="1.6" strokeLinejoin="round" />
          </>
        ) : mood === 'sleep' ? (
          <>
            <path d="M45 85Q50.5 90 56 85M64 85Q69.5 90 75 85" fill="none" stroke="#211d20" strokeWidth="2.6" strokeLinecap="round" />
            <ellipse cx="60" cy="98" rx="3" ry="2.4" fill="#211d20" />
            <text x="88" y="46" fontSize="17" fontWeight="700" fill="#fbfaf6" className="nomo-z">z</text>
            <text x="99" y="32" fontSize="12" fontWeight="700" fill="#fbfaf6" className="nomo-z two">z</text>
          </>
        ) : (
          <>
            <g className="nomo-eyes">
              <circle cx="50.5" cy="84" r="5.4" fill="#211d20" />
              <circle cx="69.5" cy="84" r="5.4" fill="#211d20" />
              <circle cx={mood === 'think' ? 52.6 : 49} cy={mood === 'think' ? 81.6 : 82.4} r="1.8" fill="#fff" />
              <circle cx={mood === 'think' ? 71.6 : 68} cy={mood === 'think' ? 81.6 : 82.4} r="1.8" fill="#fff" />
            </g>
            {mood === 'think' ? (
              <ellipse cx="60" cy="98" rx="3.4" ry="3" fill="#211d20" />
            ) : (
              <path d="M52 95Q60 102.5 68 95" fill="none" stroke="#211d20" strokeWidth="2.6" strokeLinecap="round" />
            )}
          </>
        )}
      </g>
    </svg>
  );
}
