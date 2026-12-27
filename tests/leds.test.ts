import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LedClient } from '../src/leds/client';
import { buildFrame, defaultLedSettings, ledsForKey, parseLedUrl } from '../src/leds/frame';

const range = { lowest: 36, highest: 96 };
const s = { ...defaultLedSettings(range), brightness: 100 };
const key = (hand: 'R' | 'L') => ({ hand });

describe('dai tasti ai LED', () => {
  it('ogni tasto della PSR-E383 ha LED propri, in ordine, dentro 1 m di striscia', () => {
    const all: number[] = [];
    for (let m = 36; m <= 96; m++) {
      const leds = ledsForKey(m, range, s);
      expect(leds.length).toBeGreaterThan(0);
      all.push(...leds);
    }
    expect(new Set(all).size).toBe(all.length);
    expect(all).toEqual([...all].sort((a, b) => a - b));
    expect(all[all.length - 1]).toBeLessThan(144);
  });

  it('funziona anche con la striscia montata al contrario', () => {
    const r = { ...s, lowLed: 143 - s.lowLed, highLed: 143 - s.highLed };
    expect(ledsForKey(36, range, r)[0]).toBeGreaterThan(ledsForKey(96, range, r)[0]);
  });

  it('ignora i tasti fuori estensione', () => {
    expect(ledsForKey(35, range, s)).toEqual([]);
    expect(ledsForKey(97, range, s)).toEqual([]);
  });

  it('colora le mani, attenua la nota successiva, spegne quelle già suonate e segna l’errore', () => {
    const frame = buildFrame(
      { expected: new Map([[60, key('R')], [48, key('L')], [64, key('R')]]), next: new Map([[62, key('R')]]), done: [64], wrong: 65 },
      range,
      s,
    );
    const at = (m: number) => frame.find(([i]) => i === ledsForKey(m, range, s)[0])?.slice(1);
    expect(at(60)).toEqual([0, 70, 255]);
    expect(at(48)).toEqual([255, 75, 0]);
    expect(at(65)).toEqual([255, 0, 0]);
    expect(at(64)).toBeUndefined();
    expect(at(62)![2]).toBeLessThan(40);
  });

  it('completa l’indirizzo e rifiuta quelli non validi', () => {
    expect(parseLedUrl(' pianpiano.local ')).toBe('ws://pianpiano.local:8765');
    expect(parseLedUrl('192.168.1.40:9000')).toBe('ws://192.168.1.40:9000');
    expect(parseLedUrl('')).toBeNull();
    expect(parseLedUrl('non valido')).toBeNull();
  });
});

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: Array<Record<string, unknown>> = [];
  closed = false;
  onopen: ((e: Event) => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(text: unknown) {
    this.sent.push(JSON.parse(String(text)));
  }
  close() {
    this.closed = true;
  }
}

describe('collegamento al Raspberry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.all = [];
  });
  afterEach(() => vi.useRealTimers());
  const make = () => {
    const c = new LedClient((url) => new FakeSocket(url));
    c.configure('ws://pi:8765', 144);
    return c;
  };

  it('all’apertura invia configurazione e ultimo stato, anche se richiesto prima', () => {
    const c = make();
    c.show([[3, 0, 0, 9]]);
    expect(FakeSocket.all[0].sent).toEqual([]);
    FakeSocket.all[0].onopen!(new Event('open'));
    expect(FakeSocket.all[0].sent).toEqual([{ type: 'config', count: 144 }, { type: 'frame', leds: [[3, 0, 0, 9]] }]);
    c.configure(null, 144);
  });

  it('fa vedere una nota ribattuta spegnendola un istante', () => {
    const c = make();
    c.show([[3, 0, 0, 9]]);
    c.show([[3, 0, 0, 9]], [3]);
    expect(c.getState().frame).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(c.getState().frame).toEqual([[3, 0, 0, 9]]);
    c.configure(null, 144);
  });

  it('si ricollega da solo e, se disattivato, spegne la striscia e smette', () => {
    const c = make();
    FakeSocket.all[0].onclose!({} as CloseEvent);
    expect(c.getState().status).toBe('error');
    vi.advanceTimersByTime(1000);
    const second = FakeSocket.all[1];
    second.onopen!(new Event('open'));
    expect(c.getState().status).toBe('connected');
    c.configure(null, 144);
    expect(second.sent[second.sent.length - 1]).toEqual({ type: 'frame', leds: [] });
    expect(second.closed).toBe(true);
    vi.advanceTimersByTime(60000);
    expect(FakeSocket.all).toHaveLength(2);
    expect(c.getState().status).toBe('off');
  });

  it('presenta il codice al Raspberry quando ce n’è uno', () => {
    const c = new LedClient((url) => new FakeSocket(url));
    c.configure('ws://pi:8765', 144, '4721');
    FakeSocket.all[0].onopen!(new Event('open'));
    expect(FakeSocket.all[0].sent[0]).toEqual({ type: 'config', count: 144, code: '4721' });
    c.configure(null, 144);
  });

  it('se il Raspberry rifiuta il codice lo dice e smette di riprovare; cambiando codice riparte', () => {
    const c = new LedClient((url) => new FakeSocket(url));
    c.configure('ws://pi:8765', 144, '0000');
    const first = FakeSocket.all[0];
    first.onopen!(new Event('open'));
    first.onmessage!({ data: JSON.stringify({ type: 'error', reason: 'code', message: 'codice mancante o sbagliato' }) } as MessageEvent);
    expect(c.getState().status).toBe('error');
    expect(c.getState().message).toMatch(/codice/);
    expect(first.closed).toBe(true);
    vi.advanceTimersByTime(60000);
    expect(FakeSocket.all).toHaveLength(1);
    c.configure('ws://pi:8765', 144, '4721');
    expect(FakeSocket.all).toHaveLength(2);
    FakeSocket.all[1].onopen!(new Event('open'));
    expect(c.getState().status).toBe('connected');
    c.configure(null, 144);
  });

  it('una pagina non autorizzata riceve una spiegazione, non tentativi a vuoto', () => {
    const c = make();
    FakeSocket.all[0].onopen!(new Event('open'));
    FakeSocket.all[0].onmessage!({ data: JSON.stringify({ type: 'error', reason: 'origin', message: 'x' }) } as MessageEvent);
    expect(c.getState().message).toMatch(/localhost/);
    vi.advanceTimersByTime(60000);
    expect(FakeSocket.all).toHaveLength(1);
    c.configure(null, 144);
  });
});
