import { screenColor } from '../../leds/frame';
import type { LedPixel, Rgb } from '../../leds/frame';
import { tr } from '../../i18n';

/** Copia a schermo della striscia: mostra esattamente ciò che viene inviato al Raspberry. */
export function LedStripPreview({ frame, count }: { frame: LedPixel[]; count: number }) {
  const lit = new Map(frame.map(([i, ...c]): [number, Rgb] => [i, c]));
  return (
    <svg className="led-strip" viewBox={`0 0 ${count * 8} 16`} role="img" aria-label={tr('Striscia LED: {0} luci accese', lit.size)}>
      <rect width={count * 8} height={16} rx={3} fill="#15181f" />
      {Array.from({ length: count }, (_, i) => {
        const c = lit.get(i);
        const { fill, opacity } = c ? screenColor(c) : { fill: '#363b47', opacity: 1 };
        return <rect key={i} x={i * 8 + 1.5} y={5} width={5} height={6} rx={1} fill={fill} opacity={opacity} />;
      })}
    </svg>
  );
}
