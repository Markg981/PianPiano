import type { ExpectedKey } from '../ui/components/VirtualKeyboard';
import { keyCenter } from '../music/fingering';
import { isBlackKey } from '../music/pitch';
import type { KeyRange } from '../music/range';

/**
 * Dai tasti da suonare ai LED da accendere. Tutta la logica sta qui: il Raspberry riceve
 * solo numeri di LED e colori, quindi per cambiare comportamento non serve toccarlo.
 */

export type Rgb = [number, number, number];
export type LedPixel = [index: number, r: number, g: number, b: number];

export interface LedSettings {
  enabled: boolean;
  /** Indirizzo del servizio sul Raspberry, es. ws://pianpiano.local:8765 */
  url: string;
  /** Codice mostrato dal Raspberry alla fine dell'installazione. Assente o vuoto: nessun codice. */
  code?: string;
  ledCount: number;
  /** LED al centro del tasto più grave e del più acuto. Se la striscia è girata, il primo è maggiore. */
  lowLed: number;
  highLed: number;
  /** 5–100 */
  brightness: number;
  /** Luce tenue sulla nota successiva. */
  showNext: boolean;
  /** Mostra nell'app una copia della striscia, anche senza Raspberry. */
  preview: boolean;
}

/** Tasto bianco standard: circa 23,5 mm. Striscia: 144 LED al metro. */
const LEDS_PER_WHITE_KEY = 0.0235 * 144;

/** Posizione di partenza: striscia da 144 LED con il primo LED sul bordo sinistro dei tasti. */
export function defaultCalibration(range: KeyRange): Pick<LedSettings, 'lowLed' | 'highLed'> {
  const left = keyCenter(range.lowest) - (isBlackKey(range.lowest) ? 0 : 0.5);
  const at = (midi: number) => Math.round(((keyCenter(midi) - left) * LEDS_PER_WHITE_KEY - 0.5) * 2) / 2;
  return { lowLed: at(range.lowest), highLed: at(range.highest) };
}

export function defaultLedSettings(range: KeyRange): LedSettings {
  return {
    enabled: false,
    url: 'ws://pianpiano.local:8765',
    ledCount: 144,
    ...defaultCalibration(range),
    brightness: 35,
    showNext: true,
    preview: true,
  };
}

/** LED sopra un tasto: due per i bianchi, uno per i neri, così i vicini non si confondono. */
export function ledsForKey(midi: number, range: KeyRange, s: Pick<LedSettings, 'lowLed' | 'highLed' | 'ledCount'>): number[] {
  if (midi < range.lowest || midi > range.highest || range.highest <= range.lowest) return [];
  const a = keyCenter(range.lowest);
  const b = keyCenter(range.highest);
  const pos = s.lowLed + ((keyCenter(midi) - a) / (b - a)) * (s.highLed - s.lowLed);
  const first = Math.floor(pos);
  const list = isBlackKey(midi) ? [Math.round(pos)] : [first, first + 1];
  return list.filter((i) => i >= 0 && i < s.ledCount);
}

/** Posizione di un LED lungo la tastiera, in larghezze di tasto bianco (vedi `keyCenter`). */
export function ledToKeyX(led: number, range: KeyRange, s: Pick<LedSettings, 'lowLed' | 'highLed'>): number {
  const a = keyCenter(range.lowest);
  return a + ((led - s.lowLed) / (s.highLed - s.lowLed || 1)) * (keyCenter(range.highest) - a);
}

/** Colore per lo schermo: 2/255 sulla striscia si vede, sul monitor no. */
export function screenColor([r, g, b]: Rgb): { fill: string; opacity: number } {
  const peak = Math.max(r, g, b, 1);
  const up = (v: number) => Math.round((v / peak) * 255);
  return { fill: `rgb(${up(r)},${up(g)},${up(b)})`, opacity: 0.35 + 0.65 * Math.min(1, peak / 60) };
}

/** Tinte sature: sulla striscia il blu e il terracotta dell'app risulterebbero quasi bianchi. */
export const LED_COLORS: Record<'R' | 'L' | 'any' | 'wrong', Rgb> = {
  R: [0, 70, 255],
  L: [255, 75, 0],
  any: [0, 190, 140],
  wrong: [255, 0, 0],
};
const NEXT_LEVEL = 0.12;

export interface LedScene {
  expected: Map<number, ExpectedKey>;
  next?: Map<number, ExpectedKey>;
  done?: number[];
  wrong?: number | null;
}

export function buildFrame(scene: LedScene, range: KeyRange, s: LedSettings): LedPixel[] {
  const pixels = new Map<number, Rgb>();
  const level = Math.max(0, Math.min(100, s.brightness)) / 100;
  const paint = (midi: number, color: Rgb, k: number) => {
    for (const i of ledsForKey(midi, range, s)) {
      // Una luce tenue resta visibile anche a luminosità bassa.
      pixels.set(i, color.map((c) => (c === 0 ? 0 : Math.max(2, Math.round(c * level * k)))) as Rgb);
    }
  };
  const colorOf = (key: ExpectedKey) => LED_COLORS[key.hand ?? 'any'];
  if (s.showNext) for (const [midi, key] of scene.next ?? []) if (!scene.expected.has(midi)) paint(midi, colorOf(key), NEXT_LEVEL);
  for (const [midi, key] of scene.expected) if (!scene.done?.includes(midi)) paint(midi, colorOf(key), 1);
  if (scene.wrong !== null && scene.wrong !== undefined) paint(scene.wrong, LED_COLORS.wrong, 1);
  return [...pixels].map(([i, c]): LedPixel => [i, ...c]).sort((a, b) => a[0] - b[0]);
}

/** Quanto partono lontane, in LED, le due luci che vanno incontro al tasto. */
const APPROACH_LEDS = 9;

/**
 * La luce a tempo: due punti si avvicinano al tasto da destra e da sinistra (`distance` da 1 a 0)
 * e si uniscono sul battito, quando il tasto si accende pieno.
 */
export function approachFrame(key: { midi: number; hand: 'R' | 'L' } | null, distance: number, on: boolean, range: KeyRange, s: LedSettings): LedPixel[] {
  if (!key) return [];
  const hand = new Map<number, ExpectedKey>([[key.midi, { hand: key.hand }]]);
  if (on) return buildFrame({ expected: hand }, range, s);
  const own = ledsForKey(key.midi, range, s);
  const gap = Math.round(distance * APPROACH_LEDS);
  if (own.length === 0 || gap === 0) return [];
  const base = buildFrame({ expected: new Map(), next: hand }, range, { ...s, showNext: true });
  const color = buildFrame({ expected: hand }, range, s)[0];
  const sides = [own[0] - gap, own[own.length - 1] + gap].filter((i) => i >= 0 && i < s.ledCount);
  return [...base, ...sides.map((i): LedPixel => [i, color[1], color[2], color[3]])].sort((a, b) => a[0] - b[0]);
}

export function parseLedUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(/^wss?:\/\//i.test(text) ? text : `ws://${text}`);
    if (!url.hostname || !/^wss?:$/.test(url.protocol)) return null;
    if (!url.port && url.protocol === 'ws:') url.port = '8765';
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}
