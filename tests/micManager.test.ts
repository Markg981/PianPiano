import { describe, expect, it } from 'vitest';
import { PracticeSession } from '../src/engine/session';
import { TimedEngine } from '../src/engine/timed';
import { ManualClock } from '../src/engine/types';
import type { MicContext } from '../src/mic/capture';
import { FakeMicProvider } from '../src/mic/fake';
import { MicManager, type MicConnectionEvent } from '../src/mic/manager';
import { defaultMicSettings, normalizeMicSettings } from '../src/mic/settings';
import { NoteInputHub, type NoteEvent } from '../src/midi/input';
import { buildSteps } from '../src/music/timeline';
import { testPiece } from './fixtures';
import { perform } from './micAudio';

const RATE = 44100;

/**
 * Un ascolto di prova: orologio dell'app e orologio audio avanzano insieme a ogni blocco consegnato,
 * come succede nel browser (qui l'orologio dell'app segna 5000 ms quando quello audio segna 0).
 */
async function listening(options: { outputLatency?: number; inputLatency?: number } = {}) {
  const clock = new ManualClock(5000);
  const ctx = { sampleRate: RATE, currentTime: 0, state: 'running', outputLatency: options.outputLatency ?? 0 };
  const provider = new FakeMicProvider();
  provider.inputLatency = options.inputLatency ?? 0;
  const hub = new NoteInputHub(clock);
  const manager = new MicManager(provider, hub, () => ctx as MicContext, clock);
  const notes: NoteEvent[] = [];
  hub.onNote((e) => notes.push(e));
  await manager.start();
  /** Fa arrivare dell'audio: ogni blocco è consegnato `delayMs` dopo la sua fine. */
  const feed = (audio: Float32Array, delayMs = 2) =>
    provider.last!.feed(audio, 512, (end) => {
      ctx.currentTime = end;
      clock.set(5000 + end * 1000 + delayMs);
    });
  const ons = () => notes.filter((n) => n.type === 'noteOn');
  return { clock, ctx, provider, hub, manager, notes, ons, feed };
}

describe('ascolto dal microfono: dall’audio alle note dell’app', () => {
  it('apre il microfono e consegna le note con l’istante vero dell’attacco', async () => {
    const { manager, hub, ons, feed, provider } = await listening();
    expect(manager.getState()).toMatchObject({ status: 'listening', listening: true, waiting: false, deviceLabel: 'Microfono di prova' });
    feed(perform([{ midi: 60, at: 0.5 }, { midi: 67, at: 1.2 }], 2.2));
    expect(ons().map((n) => n.midi)).toEqual([60, 67]);
    expect(ons().every((n) => n.source === 'mic' && n.channel === null)).toBe(true);
    // 5000 ms dell'orologio dell'app = inizio dell'ascolto: le note sono state suonate a 0,5 s e a 1,2 s.
    expect(Math.abs(ons()[0].timeMs - 5500)).toBeLessThan(30);
    expect(Math.abs(ons()[1].timeMs - 6200)).toBeLessThan(30);
    expect(hub.getSnapshot().lastNoteOn).toMatchObject({ midi: 67, source: 'mic' });
    expect(provider.opened).toBe(1);
  });

  it('toglie dal conto il ritardo del microfono e non si lascia ingannare dai blocchi arrivati tardi', async () => {
    const { ons, provider, ctx, clock } = await listening({ inputLatency: 0.04 });
    const audio = perform([{ midi: 64, at: 0.6 }], 1.6);
    let n = 0;
    provider.last!.feed(audio, 512, (end) => {
      ctx.currentTime = end;
      // Ogni tanto il filo principale è occupato e un blocco arriva con 60 ms di ritardo.
      clock.set(5000 + end * 1000 + (n++ % 7 === 3 ? 60 : 3));
    });
    expect(ons()).toHaveLength(1);
    // Il suono è entrato nel microfono 40 ms prima di comparire nell'audio del browser.
    expect(Math.abs(ons()[0].timeMs - (5600 - 40))).toBeLessThan(30);
  });

  it('le note tenute risultano abbassate e si alzano quando il suono finisce', async () => {
    const { hub, feed } = await listening();
    feed(perform([{ midi: 62, at: 0.4, dur: 0.5 }], 0.75));
    expect(hub.getSnapshot().held).toEqual([62]);
    expect(hub.isHeld(62)).toBe(true);
    feed(perform([], 1.2));
    expect(hub.getSnapshot().held).toEqual([]);
  });

  it('passa al riconoscitore le note attese e l’estensione dello strumento', async () => {
    const { manager, ons, feed } = await listening();
    manager.setExpected({ midis: [60] });
    // Suona il Do un'ottava sopra: non deve passare per quello atteso.
    feed(perform([{ midi: 72, at: 0.4, dur: 0.5 }], 1.3));
    expect(ons().filter((n) => n.midi === 60)).toEqual([]);
    manager.setExpected(null);
    manager.configure({ lowest: 60, highest: 72 });
    feed(perform([{ midi: 50, at: 0.3 }, { midi: 65, at: 1.0 }], 2));
    expect(ons().map((n) => n.midi).filter((m) => m < 60)).toEqual([]);
    expect(ons().map((n) => n.midi)).toContain(65);
  });

  it('le indicazioni date prima di accendere il microfono valgono appena comincia ad ascoltare', async () => {
    const clock = new ManualClock(0);
    const ctx = { sampleRate: RATE, currentTime: 0, state: 'running' };
    const provider = new FakeMicProvider();
    const hub = new NoteInputHub(clock);
    const manager = new MicManager(provider, hub, () => ctx, clock);
    manager.configure({ lowest: 48, highest: 84 });
    manager.setExpected({ midis: [], any: true });
    await manager.start();
    const heard: number[] = [];
    hub.onNote((e) => e.type === 'noteOn' && heard.push(e.midi));
    provider.last!.feed(perform([{ midi: 57, at: 0.4, dur: 0.2 }, { midi: 57, at: 0.9, dur: 0.2 }], 1.6), 512, (end) => clock.set(end * 1000));
    // Solo ritmo: contano gli attacchi, non quale nota sia.
    expect(heard).toHaveLength(2);
  });
});

describe('ascolto dal microfono: i suoni dell’app non sono note dell’allievo', () => {
  it('ignora ciò che arriva mentre l’app tiene un suono (tasto a schermo, anteprima, voce)', async () => {
    const { manager, ons, feed } = await listening();
    feed(perform([], 0.3));
    manager.appSound({ kind: 'hold', id: 'preview', on: true });
    feed(perform([{ midi: 60, at: 0.2 }, { midi: 64, at: 0.9 }], 1.6));
    expect(ons()).toEqual([]);
    manager.appSound({ kind: 'hold', id: 'preview', on: false });
    // Subito dopo la fine il suono dell'app si sta ancora spegnendo: un momento di pazienza, poi si ascolta.
    feed(perform([{ midi: 67, at: 1.0 }], 2));
    expect(ons().map((n) => n.midi)).toEqual([67]);
  });

  it('un suono dell’app di durata nota zittisce il microfono solo per quel tratto', async () => {
    const { manager, ons, feed, ctx } = await listening({ outputLatency: 0.03, inputLatency: 0.02 });
    feed(perform([], 0.2));
    // Tra 0,3 e 0,8 s dell'orologio audio suona l'app (per esempio un colpo della base).
    manager.appSound({ kind: 'sound', when: ctx.currentTime + 0.3, duration: 0.5 });
    feed(perform([{ midi: 60, at: 0.45 }, { midi: 65, at: 1.75 }], 2.8));
    expect(ons().map((n) => n.midi)).toEqual([65]);
  });

  it('il clic del metronomo viene tolto senza smettere di ascoltare', async () => {
    const withClick = (at: number, f: number, notes: Parameters<typeof perform>[0]) => {
      const audio = perform(notes, 1.6);
      const start = Math.round(at * RATE);
      for (let i = 0; i < Math.round(0.07 * RATE); i++) {
        const t = i / RATE;
        audio[start + i] += 0.2 * Math.min(1, t / 0.002) * Math.exp(-t / 0.012) * Math.sign(Math.sin(2 * Math.PI * f * t));
      }
      return audio;
    };
    // Senza avviso il clic è un suono qualunque: può sembrare una nota acuta.
    const plain = await listening();
    plain.feed(perform([], 0.2));
    plain.manager.setExpected({ midis: [64] });
    plain.manager.appSound({ kind: 'tones', when: plain.ctx.currentTime + 0.5, duration: 0.07, freqs: [1568, 4704, 7840] });
    plain.feed(withClick(0.5, 1568, [{ midi: 64, at: 0.53, dur: 0.5 }]));
    expect(plain.ons().map((n) => n.midi)).toEqual([64]);

    // In cuffia il microfono non sente l'app: gli avvisi non servono e non devono togliere nulla.
    const phones = await listening();
    phones.manager.configure({ headphones: true });
    phones.manager.appSound({ kind: 'hold', id: 'preview', on: true });
    phones.manager.appSound({ kind: 'sound', when: 0, duration: 5 });
    phones.feed(perform([{ midi: 60, at: 0.5 }], 1.5));
    expect(phones.ons().map((n) => n.midi)).toEqual([60]);
  });

  it('un suono tenuto e mai rilasciato non zittisce il microfono per sempre', async () => {
    const { manager, ons, feed, clock, provider, ctx } = await listening();
    manager.holdMute('voice', 1500);
    feed(perform([{ midi: 60, at: 0.5 }], 1.2));
    expect(ons()).toEqual([]);
    // La voce avrebbe dovuto finire: passato il tempo massimo si torna ad ascoltare comunque.
    const more = perform([{ midi: 62, at: 1.4 }], 2.6);
    provider.last!.feed(more, 512, (end) => {
      ctx.currentTime = end;
      clock.set(5000 + end * 1000);
    });
    expect(ons().map((n) => n.midi)).toEqual([62]);
  });
});

describe('ascolto dal microfono: permesso, errori, dispositivi', () => {
  const build = () => {
    const clock = new ManualClock(0);
    const provider = new FakeMicProvider();
    const hub = new NoteInputHub(clock);
    const ctx = { sampleRate: RATE, currentTime: 0, state: 'running' };
    const manager = new MicManager(provider, hub, () => ctx, clock);
    return { clock, provider, hub, manager, ctx };
  };

  it('dice se il browser non può ascoltare, se il permesso è negato, se non c’è un microfono', async () => {
    const a = build();
    a.provider.supported = false;
    const unsupported = new MicManager(a.provider, a.hub, () => a.ctx, a.clock);
    expect(unsupported.getState().status).toBe('unsupported');
    expect((await unsupported.start()).status).toBe('unsupported');

    const b = build();
    b.provider.failWith = 'NotAllowedError';
    expect(await b.manager.start()).toMatchObject({ status: 'denied', listening: false });
    // Concesso il permesso nelle impostazioni del sito, riprovare funziona.
    b.provider.failWith = null;
    expect(await b.manager.start()).toMatchObject({ status: 'listening', listening: true });

    const c = build();
    c.provider.failWith = 'NotFoundError';
    expect(await c.manager.start()).toMatchObject({ status: 'error', problem: 'no-device' });
    c.provider.failWith = 'NotReadableError';
    expect(await c.manager.start()).toMatchObject({ status: 'error', problem: 'busy' });

    const d = build();
    const silent = new MicManager(d.provider, d.hub, () => null, d.clock);
    expect(await silent.start()).toMatchObject({ status: 'error', problem: 'no-audio' });
  });

  it('se l’audio del browser aspetta ancora un tocco lo dice, e se ne accorge quando parte', async () => {
    const { manager, provider, ctx } = build();
    ctx.state = 'suspended';
    await manager.start();
    expect(manager.getState()).toMatchObject({ listening: true, waiting: true });
    provider.last!.feed(perform([], 0.1));
    expect(manager.getState().waiting).toBe(false);
  });

  it('microfono scollegato: lo segnala, alza i tasti e si può riaccendere', async () => {
    const { manager, provider, hub, clock } = build();
    const events: MicConnectionEvent[] = [];
    manager.onConnectionChange((e) => events.push(e));
    await manager.start();
    provider.last!.feed(perform([{ midi: 60, at: 0.3, dur: 1 }], 0.7), 512, (end) => clock.set(end * 1000));
    expect(hub.getSnapshot().held).toEqual([60]);
    provider.last!.unplug();
    expect(manager.getState()).toMatchObject({ status: 'error', problem: 'lost', listening: false });
    expect(hub.getSnapshot().held).toEqual([]);
    expect(events).toEqual(['disconnected']);
    await manager.start();
    expect(manager.getState().listening).toBe(true);
    expect(events).toEqual(['disconnected', 'reconnected']);
  });

  it('spegnere libera il microfono; spegnere durante la richiesta del permesso non lo lascia acceso', async () => {
    const { manager, provider } = build();
    await manager.start();
    const first = provider.last!;
    manager.stop();
    expect(first.stopped).toBe(true);
    expect(manager.getState()).toMatchObject({ status: 'off', listening: false });

    const pending = manager.start();
    manager.stop();
    await pending;
    expect(manager.getState().status).toBe('off');
    expect(provider.last!.stopped).toBe(true);
  });

  it('elenca i microfoni e cambia microfono senza dover riaccendere a mano', async () => {
    const { manager, provider } = build();
    provider.list = [
      { id: 'a', label: 'Microfono del portatile' },
      { id: 'b', label: 'Microfono USB' },
    ];
    await manager.start();
    await manager.refreshDevices();
    expect(manager.getState().devices.map((d) => d.label)).toEqual(['Microfono del portatile', 'Microfono USB']);
    expect(manager.getState().deviceId).toBe('a');
    manager.configure({ deviceId: 'b' });
    await new Promise((r) => setTimeout(r, 0));
    expect(manager.getState()).toMatchObject({ listening: true, deviceId: 'b', deviceLabel: 'Microfono USB' });
    expect(provider.captures[0].stopped).toBe(true);
  });

  it('impara l’accordatura di uno strumento calante e la comunica per conservarla', async () => {
    const { manager, provider, clock } = build();
    const told: number[] = [];
    manager.onTuning((c) => told.push(c));
    await manager.start();
    const scale = [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65];
    provider.last!.feed(perform(scale.map((midi, i) => ({ midi, at: 0.5 + i * 0.5, dur: 0.35, cents: -40 })), 7), 512, (end) => clock.set(end * 1000));
    expect(told.length).toBeGreaterThan(0);
    expect(told[told.length - 1]).toBeLessThan(-30);
    expect(manager.tuning).toBeLessThan(-30);
    manager.resetTuning();
    expect(manager.tuning).toBe(0);
    expect(told[told.length - 1]).toBe(0);
  });

  it('le impostazioni salvate tornano sempre valide', () => {
    expect(normalizeMicSettings(null)).toEqual(defaultMicSettings());
    expect(normalizeMicSettings({ enabled: true, sensitivity: 7, tuningCents: -200, deviceId: '' })).toEqual({
      enabled: true,
      deviceId: null,
      sensitivity: 1,
      headphones: false,
      tuningCents: -60,
    });
  });
});

describe('pratica con il microfono', () => {
  it('«Aspetta che suoni»: la sessione dice quali note aspetta e avanza con le note sentite', async () => {
    const { manager, hub, feed, clock } = await listening();
    const session = new PracticeSession(testPiece(), { clock, mode: 'wait' });
    hub.onNote((e) => {
      if (e.type === 'noteOn') session.handleNoteOn(e.midi, e.timeMs, e.source);
    });
    const sync = () => {
      const exp = session.expectedNotes();
      manager.setExpected(exp ? { midis: exp.midis, chords: exp.chords, any: exp.any } : null);
    };
    session.subscribe(sync);
    sync();
    const steps = session.getSteps().filter((s) => !s.isRest).slice(0, 6);
    expect(session.expectedNotes()).toEqual({ midis: steps[0].midis, chords: [steps[0].midis], any: false });
    const played = steps.flatMap((s, i) => s.midis.map((midi, k) => ({ midi, at: 0.5 + i * 0.6 + k * 0.006, dur: 0.4 })));
    feed(perform(played, 0.5 + steps.length * 0.6 + 0.8));
    const snap = session.getSnapshot();
    expect(snap.wrongNotes).toBe(0);
    expect(snap.stepIndex).toBeGreaterThan(steps[steps.length - 1].index);
    // Le note sentite dal microfono sono dello strumento vero: il tentativo non è «demo».
    session.finish();
    expect(session.result()).toMatchObject({ demo: false, wrongNotes: 0 });
  });

  it('«A tempo»: una nota in ritardo arriva dopo, ma non è stata già data per mancata', () => {
    const steps = buildSteps(testPiece(), 'both');
    const first = steps.find((s) => !s.isRest)!;
    const options = { bpm: 60, countInBeats: 0, startBeat: 0, rangeStart: 0, rangeEnd: 8, loop: false, onTimeToleranceMs: 90, matchWindowMs: 280 };

    // Col cavo: a 300 ms dall'istante previsto la nota è ormai mancata.
    const cable = new TimedEngine(steps, options);
    cable.start(1000);
    const due = cable.targets.find((t) => t.stepIndex === first.index)!.timeMs;
    expect(cable.tick(due + 300).some((e) => e.type === 'miss')).toBe(true);

    // Col microfono: la nota suonata 200 ms dopo (in ritardo, ma entro la finestra) viene riconosciuta
    // e consegnata solo a 330 ms. Il motore deve aver aspettato.
    const mic = new TimedEngine(steps, { ...options, inputLagMs: 260 });
    mic.start(1000);
    expect(mic.tick(due + 300)).toEqual([]);
    expect(mic.pendingAround(due + 300, 700, 400)[0]).toEqual(first.midis);
    const hits = first.midis.flatMap((m) => mic.noteOn(m, due + 200));
    expect(hits.every((e) => e.type === 'hit' && e.target.timing === 'late')).toBe(true);
    // Passato anche il margine, ciò che non è stato suonato è mancato davvero.
    const later = mic.tick(due + 5000).filter((e) => e.type === 'miss');
    expect(later.length).toBeGreaterThan(0);
  });

  it('«A tempo»: un accordo resta atteso per intero finché gli manca una nota', () => {
    const steps = buildSteps(testPiece(), 'both');
    const chord = steps.find((s) => !s.isRest && s.midis.length >= 2)!;
    expect(chord).toBeDefined();
    const engine = new TimedEngine(steps, { bpm: 60, countInBeats: 0, startBeat: 0, rangeStart: 0, rangeEnd: 64, loop: false, onTimeToleranceMs: 90, matchWindowMs: 280, inputLagMs: 260 });
    engine.start(0);
    const due = engine.targets.find((t) => t.stepIndex === chord.index)!.timeMs;
    const around = () => engine.pendingAround(due, 50, 50);
    expect(around()).toEqual([chord.midis]);
    // La prima nota dell'accordo è stata riconosciuta: il microfono deve continuare ad aspettare
    // tutto l'accordo, perché le note sentite insieme si riconoscono l'una grazie all'altra.
    engine.noteOn(chord.midis[0], due + 10);
    expect(around()).toEqual([chord.midis]);
    for (const m of chord.midis.slice(1)) engine.noteOn(m, due + 15);
    expect(around()).toEqual([]);
  });

  it('«A tempo»: la sessione aspetta le note dei momenti vicini, un gruppo per momento', () => {
    const clock = new ManualClock(0);
    const session = new PracticeSession(testPiece(), { clock, mode: 'timed', bpm: 120, countInBeats: 0, inputLagMs: 260 });
    expect(session.expectedNotes()).toBeNull();
    session.start();
    const expected = session.expectedNotes()!;
    expect(expected.any).toBe(false);
    expect(expected.chords.length).toBeGreaterThanOrEqual(1);
    expect(expected.midis.sort()).toEqual([...new Set(expected.chords.flat())].sort());
    // Solo ritmo: qualunque tasto.
    const rhythm = new PracticeSession(testPiece(), { clock, mode: 'timed', countInBeats: 0, anyPitch: true });
    rhythm.start();
    expect(rhythm.expectedNotes()).toEqual({ midis: [], chords: [], any: true });
  });
});
