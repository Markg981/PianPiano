import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { KidLabels } from '../../course/journey';
import { buildFrame } from '../../leds/frame';
import { isBlackKey, midiName } from '../../music/pitch';
import { useDemoKeys } from '../components/useDemoKeys';
import { useApp } from '../state';
import { localeInfo, tr } from '../../i18n';

export const KID_LOW = 60;
export const KID_HIGH = 72;
/** Un colore per nota, sempre nello stesso posto: chi non distingue i colori usa posto e nome. */
export const NOTE_COLORS: Record<number, string> = { 0: '#c0263a', 2: '#ba510a', 4: '#8a6a00', 5: '#2a7d3c', 7: '#0f7285', 9: '#2857b8', 11: '#7a3fa8' };
const WHITES = [60, 62, 64, 65, 67, 69, 71, 72];
const BLACKS = [61, 63, 66, 68, 70];

interface Props {
  lit: number[];
  /** 'names': bollino colorato con il nome · 'dots': solo il colore · 'none': tasti bianchi. */
  labels?: KidLabels;
  /** Tasto appena sbagliato: trema per un attimo. */
  wrong?: number | null;
}

/** Otto tasti grandi, da Do a Do. Con la tastiera vera collegata mostra che cosa premere. */
export function KidKeyboard({ lit, labels = 'names', wrong = null }: Props) {
  const { hub, profile, leds, ledClient, range } = useApp();
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);
  const naming = profile?.naming ?? localeInfo().naming;
  const pressed = useRef(new Map<number, number>());
  useDemoKeys(hub, KID_LOW, KID_LOW, KID_HIGH);

  const key = lit.join();
  useEffect(() => {
    if (!leds.enabled) return;
    const expected = new Map(key ? key.split(',').map((m) => [Number(m), { hand: 'R' as const }]) : []);
    ledClient.show(buildFrame({ expected, next: new Map(), done: undefined, wrong: null }, range, leds), []);
  }, [key, leds, ledClient, range]);
  useEffect(() => () => ledClient.clear(), [ledClient]);

  useEffect(() => {
    const map = pressed.current;
    return () => map.forEach((m) => hub.demoNoteOff(m));
  }, [hub]);
  const up = (id: number) => {
    const m = pressed.current.get(id);
    if (m === undefined) return;
    pressed.current.delete(id);
    hub.demoNoteOff(m);
  };
  // La tastiera vera può suonare in qualsiasi ottava: sullo schermo si abbassa il tasto con lo stesso nome.
  const held = new Set(input.held.map((m) => (m >= KID_LOW && m <= KID_HIGH ? m : KID_LOW + (((m % 12) + 12) % 12))));
  const button = (m: number, i: number) => {
    const black = isBlackKey(m);
    const at = black ? (WHITES.findIndex((w) => w > m) / WHITES.length) * 100 : 0;
    return (
      <button
        key={m}
        type="button"
        className={`kid-key${black ? ' black' : ''}${lit.includes(m) ? ' lit' : ''}${held.has(m) ? ' down' : ''}${wrong === m ? ' wrong' : ''}`}
        style={black ? { left: `${at}%` } : ({ '--note': NOTE_COLORS[m % 12] } as React.CSSProperties)}
        data-midi={m}
        aria-label={i === 7 ? tr('{0} alto', midiName(m, naming)) : midiName(m, naming)}
        onPointerDown={(e) => {
          // Senza cattura il dito può scivolare da un tasto all'altro.
          const el = e.target as Element;
          if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
          pressed.current.set(e.pointerId, m);
          hub.demoNoteOn(m);
        }}
        onPointerUp={(e) => up(e.pointerId)}
        onPointerLeave={(e) => up(e.pointerId)}
        onPointerCancel={(e) => up(e.pointerId)}
        onKeyDown={(e) => {
          if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
          e.preventDefault();
          hub.demoNoteOn(m);
          window.setTimeout(() => hub.demoNoteOff(m), 300);
        }}
      >
        {!black && labels !== 'none' && <span>{labels === 'names' ? midiName(m, naming) : ''}</span>}
      </button>
    );
  };
  return (
    <div className="kid-keys">
      {WHITES.map(button)}
      {BLACKS.map(button)}
    </div>
  );
}
