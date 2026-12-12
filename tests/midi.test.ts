import { describe, expect, it } from 'vitest';
import { PracticeSession } from '../src/engine/session';
import { ManualClock } from '../src/engine/types';
import { demoCodeForMidi, demoMidiForCode, shiftDemoBase } from '../src/midi/demo';
import { FakeMidiProvider } from '../src/midi/fake';
import { NoteInputHub, type NoteEvent } from '../src/midi/input';
import { MidiManager, type MidiConnectionEvent } from '../src/midi/manager';
import { midiBytes, parseMidiMessage } from '../src/midi/messages';
import { testPiece } from './fixtures';

describe('messaggi MIDI', () => {
  it('riconosce Note On, Note Off e Note On con velocity zero', () => {
    expect(parseMidiMessage([0x90, 60, 100])).toEqual({ type: 'noteOn', channel: 1, midi: 60, velocity: 100 });
    expect(parseMidiMessage([0x80, 60, 64])).toEqual({ type: 'noteOff', channel: 1, midi: 60, velocity: 64 });
    expect(parseMidiMessage([0x90, 60, 0])).toMatchObject({ type: 'noteOff', midi: 60 });
  });

  it('legge il canale da 1 a 16', () => {
    expect(parseMidiMessage([0x90, 72, 90])).toMatchObject({ channel: 1 });
    expect(parseMidiMessage([0x93, 72, 90])).toMatchObject({ channel: 4 });
    expect(parseMidiMessage([0x9f, 72, 90])).toMatchObject({ channel: 16 });
    expect(parseMidiMessage(midiBytes.noteOn(48, 70, 10))).toEqual({ type: 'noteOn', channel: 10, midi: 48, velocity: 70 });
  });

  it('riconosce il pedale di risonanza (CC 64) senza trasformarlo in una nota', () => {
    expect(parseMidiMessage(midiBytes.sustain(true))).toMatchObject({ type: 'sustain', down: true });
    expect(parseMidiMessage(midiBytes.sustain(false))).toMatchObject({ type: 'sustain', down: false });
    expect(parseMidiMessage([0xb0, 64, 63])).toMatchObject({ type: 'sustain', down: false });
    expect(parseMidiMessage([0xb0, 64, 64])).toMatchObject({ type: 'sustain', down: true });
  });

  it('ignora clock, active sensing e dati incompleti', () => {
    expect(parseMidiMessage(midiBytes.clock())).toMatchObject({ type: 'other' });
    expect(parseMidiMessage(midiBytes.activeSensing())).toMatchObject({ type: 'other' });
    expect(parseMidiMessage([])).toBeNull();
    expect(parseMidiMessage(null)).toBeNull();
    expect(parseMidiMessage([60, 100])).toBeNull(); // byte di dati senza stato
    expect(parseMidiMessage([0x90, 60])).toBeNull(); // messaggio troncato
    expect(parseMidiMessage([0xb0, 123, 0])).toMatchObject({ type: 'allNotesOff' });
  });
});

describe('ingresso note', () => {
  it('tiene traccia dei tasti abbassati e mostra nota, canale e velocity', () => {
    const hub = new NoteInputHub(new ManualClock(1000));
    hub.handleMidiData(midiBytes.noteOn(64, 97, 3));
    hub.handleMidiData(midiBytes.noteOn(60, 55, 3));
    let snap = hub.getSnapshot();
    expect(snap.held).toEqual([60, 64]);
    expect(snap.lastNoteOn).toMatchObject({ midi: 60, velocity: 55, channel: 3, source: 'midi', timeMs: 1000 });
    expect(snap.noteOnCount).toBe(2);

    hub.handleMidiData(midiBytes.noteOff(64, 3));
    hub.handleMidiData([0x92, 60, 0]); // Note On con velocity 0 = rilascio
    snap = hub.getSnapshot();
    expect(snap.held).toEqual([]);
    expect(snap.noteOnCount).toBe(2);
    expect(snap.lastEvent).toMatchObject({ type: 'noteOff', midi: 60 });
  });

  it('il pedale non genera attacchi e non tiene abbassato un tasto rilasciato', () => {
    const hub = new NoteInputHub(new ManualClock());
    const events: NoteEvent[] = [];
    hub.onNote((e) => events.push(e));

    hub.handleMidiData(midiBytes.noteOn(60));
    hub.handleMidiData(midiBytes.sustain(true));
    expect(hub.getSnapshot().sustainDown).toBe(true);
    hub.handleMidiData(midiBytes.noteOff(60));
    // Il suono continua sullo strumento, ma il tasto non è più fisicamente abbassato.
    expect(hub.getSnapshot().held).toEqual([]);
    expect(hub.isHeld(60)).toBe(false);
    hub.handleMidiData(midiBytes.sustain(false));
    hub.handleMidiData(midiBytes.sustain(true));
    hub.handleMidiData(midiBytes.sustain(false));

    expect(events.map((e) => e.type)).toEqual(['noteOn', 'noteOff']);
    expect(hub.getSnapshot().noteOnCount).toBe(1);
  });

  it('conta i messaggi che non sono note senza toccare lo stato dei tasti', () => {
    const hub = new NoteInputHub(new ManualClock());
    hub.handleMidiData(midiBytes.noteOn(60));
    hub.handleMidiData(midiBytes.clock());
    hub.handleMidiData(midiBytes.activeSensing());
    hub.handleMidiData([0xc0, 5]); // cambio programma
    const snap = hub.getSnapshot();
    expect(snap.held).toEqual([60]);
    expect(snap.ignoredCount).toBe(3);
    expect(snap.noteOnCount).toBe(1);
  });

  it('usa l\'orario del messaggio se è sulla stessa base, altrimenti l\'orologio dell\'app', () => {
    const clock = new ManualClock(5000);
    const hub = new NoteInputHub(clock);
    hub.handleMidiData(midiBytes.noteOn(60), 4990);
    expect(hub.getSnapshot().lastNoteOn?.timeMs).toBe(4990);
    hub.handleMidiData(midiBytes.noteOn(62), 123456789);
    expect(hub.getSnapshot().lastNoteOn?.timeMs).toBe(5000);
    hub.handleMidiData(midiBytes.noteOn(64));
    expect(hub.getSnapshot().lastNoteOn?.timeMs).toBe(5000);
  });

  it('la tastiera virtuale passa dallo stesso ingresso ed è marcata come demo', () => {
    const hub = new NoteInputHub(new ManualClock());
    const events: NoteEvent[] = [];
    hub.onNote((e) => events.push(e));
    hub.demoNoteOn(60);
    hub.handleMidiData(midiBytes.noteOn(64));
    expect(hub.getSnapshot().held).toEqual([60, 64]);
    hub.demoNoteOff(60);
    hub.demoNoteOff(60); // già rilasciato: nessun evento
    expect(events.map((e) => `${e.source}:${e.type}:${e.midi}`)).toEqual(['demo:noteOn:60', 'midi:noteOn:64', 'demo:noteOff:60']);
    expect(events[0].channel).toBeNull();
    // La disconnessione MIDI non rilascia i tasti della tastiera virtuale.
    hub.demoNoteOn(67);
    hub.clearHeld('midi');
    expect(hub.getSnapshot().held).toEqual([67]);
  });

  it('mappa i tasti del computer su un\'ottava e la sposta restando nell\'estensione', () => {
    expect(demoMidiForCode('KeyA', 60)).toBe(60);
    expect(demoMidiForCode('KeyW', 60)).toBe(61);
    expect(demoMidiForCode('KeyK', 60)).toBe(72);
    expect(demoMidiForCode('KeyQ', 60)).toBeNull();
    expect(demoCodeForMidi(64, 60)).toBe('KeyD');
    expect(demoCodeForMidi(80, 60)).toBeNull();
    expect(shiftDemoBase(60, 1, 36, 96)).toBe(72);
    expect(shiftDemoBase(96, 1, 36, 96)).toBe(96); // un'ottava sopra uscirebbe dalla tastiera
    expect(shiftDemoBase(36, -1, 36, 96)).toBe(36);
  });
});

describe('connessione MIDI', () => {
  it('segnala il browser senza Web MIDI', async () => {
    const manager = new MidiManager(new FakeMidiProvider('unsupported'), new NoteInputHub());
    expect(manager.getState().status).toBe('unsupported');
    expect((await manager.connect()).status).toBe('unsupported');
  });

  it('segnala il permesso negato e gli errori di accesso', async () => {
    const denied = new MidiManager(new FakeMidiProvider('denied'), new NoteInputHub());
    expect(denied.getState().status).toBe('idle');
    expect((await denied.connect()).status).toBe('denied');

    const failing = new MidiManager(new FakeMidiProvider('error'), new NoteInputHub());
    const state = await failing.connect();
    expect(state.status).toBe('error');
    expect(state.errorMessage).toContain('non inizializzato');
  });

  it('accesso concesso ma nessun ingresso: stato pronto, elenco vuoto', async () => {
    const manager = new MidiManager(new FakeMidiProvider(), new NoteInputHub());
    const state = await manager.connect();
    expect(state.status).toBe('ready');
    expect(state.ports).toEqual([]);
    expect(state.connected).toBe(false);
  });

  it('con una sola porta la collega e inoltra le note; la porta senza nome resta utilizzabile', async () => {
    const provider = new FakeMidiProvider();
    const input = provider.access.addInput('p1', null);
    const hub = new NoteInputHub(new ManualClock());
    const manager = new MidiManager(provider, hub);
    const state = await manager.connect();
    expect(state.ports).toEqual([{ id: 'p1', name: 'Porta MIDI senza nome', manufacturer: '' }]);
    expect(state.selectedId).toBe('p1');
    expect(state.connected).toBe(true);
    input.noteOn(60, 90, 2);
    expect(hub.getSnapshot().lastNoteOn).toMatchObject({ midi: 60, velocity: 90, channel: 2 });
  });

  it('con più porte non sceglie da sola: ascolta solo quella selezionata', async () => {
    const provider = new FakeMidiProvider();
    const a = provider.access.addInput('a', 'Digital Keyboard', 'Yamaha');
    const b = provider.access.addInput('b', 'USB MIDI Interface');
    const hub = new NoteInputHub(new ManualClock());
    const manager = new MidiManager(provider, hub);
    const state = await manager.connect();
    expect(state.ports.map((p) => p.name)).toEqual(['Digital Keyboard', 'USB MIDI Interface']);
    expect(state.selectedId).toBeNull();
    a.noteOn(60);
    expect(hub.getSnapshot().noteOnCount).toBe(0);

    manager.select('b');
    expect(manager.getState()).toMatchObject({ selectedId: 'b', selectedName: 'USB MIDI Interface', connected: true });
    a.noteOn(60);
    b.noteOn(62);
    expect(hub.getSnapshot().held).toEqual([62]);

    manager.select('a');
    b.noteOn(64);
    a.noteOn(65);
    expect(hub.getSnapshot().lastNoteOn?.midi).toBe(65);
  });

  it('riaggancia la porta usata l\'ultima volta anche tra più porte', async () => {
    const provider = new FakeMidiProvider();
    provider.access.addInput('a', 'Interfaccia A');
    provider.access.addInput('b', 'Interfaccia B');
    const manager = new MidiManager(provider, new NoteInputHub(), { name: 'Interfaccia B' });
    expect((await manager.connect()).selectedId).toBe('b');
  });

  it('una porta collegata dopo viene vista senza richiedere di nuovo il permesso', async () => {
    const provider = new FakeMidiProvider();
    const manager = new MidiManager(provider, new NoteInputHub());
    await manager.connect();
    expect(manager.getState().ports).toHaveLength(0);
    provider.access.addInput('late', 'Tastiera collegata dopo');
    expect(manager.getState()).toMatchObject({ selectedId: 'late', connected: true });
    expect(provider.requests).toBe(1);
  });

  it('alla disconnessione azzera i tasti abbassati e avvisa; al ricollegamento riprende ad ascoltare', async () => {
    const provider = new FakeMidiProvider();
    const input = provider.access.addInput('p1', 'Digital Keyboard');
    const hub = new NoteInputHub(new ManualClock());
    const manager = new MidiManager(provider, hub);
    const events: MidiConnectionEvent[] = [];
    manager.onConnectionChange((e) => events.push(e));
    await manager.connect();

    input.noteOn(60);
    input.noteOn(64);
    input.sustain(true);
    expect(hub.getSnapshot().held).toEqual([60, 64]);

    provider.access.removeInput('p1');
    expect(manager.getState()).toMatchObject({ connected: false, selectedId: 'p1', ports: [] });
    expect(hub.getSnapshot().held).toEqual([]);
    expect(hub.getSnapshot().sustainDown).toBe(false);
    expect(events).toEqual(['disconnected']);

    input.noteOn(67); // la porta scollegata non consegna più nulla
    expect(hub.getSnapshot().held).toEqual([]);

    const again = provider.access.addInput('p1', 'Digital Keyboard');
    expect(manager.getState().connected).toBe(true);
    expect(events).toEqual(['disconnected', 'reconnected']);
    again.noteOn(72);
    expect(hub.getSnapshot().held).toEqual([72]);
  });

  it('riconosce la stessa tastiera per nome se al ricollegamento cambia identificativo', async () => {
    const provider = new FakeMidiProvider();
    provider.access.addInput('old-id', 'Digital Keyboard');
    const hub = new NoteInputHub(new ManualClock());
    const manager = new MidiManager(provider, hub);
    await manager.connect();
    provider.access.removeInput('old-id');
    const again = provider.access.addInput('new-id', 'Digital Keyboard');
    expect(manager.getState()).toMatchObject({ connected: true, selectedId: 'new-id' });
    again.noteOn(60);
    expect(hub.getSnapshot().held).toEqual([60]);
  });
});

describe('dalla tastiera MIDI al motore di pratica', () => {
  async function setup() {
    const clock = new ManualClock();
    const provider = new FakeMidiProvider();
    const input = provider.access.addInput('kbd', 'Digital Keyboard');
    const hub = new NoteInputHub(clock);
    const manager = new MidiManager(provider, hub);
    const session = new PracticeSession(testPiece(), { clock, mode: 'wait' });
    hub.onNote((e) => {
      if (e.type === 'noteOn') session.handleNoteOn(e.midi, e.timeMs, e.source);
    });
    manager.onConnectionChange((e) => {
      if (e === 'disconnected') session.handleDisconnect();
    });
    await manager.connect();
    return { clock, provider, input, hub, manager, session };
  }

  it('nota sbagliata non avanza, nota giusta avanza, accordo incompleto non avanza', async () => {
    const { clock, input, session } = await setup();
    // Primo evento: Do3 + Do4 insieme.
    input.noteOn(61);
    expect(session.getSnapshot().stepIndex).toBe(0);
    expect(session.getSnapshot().wrongNotes).toBe(1);
    expect(session.getSnapshot().feedback?.kind).toBe('wrong');

    clock.advance(300);
    input.noteOn(48);
    expect(session.getSnapshot().stepIndex).toBe(0); // manca ancora il Do4
    input.noteOn(60);
    expect(session.getSnapshot().stepIndex).toBe(1);
    input.noteOff(48);
    input.noteOff(60);

    clock.advance(400);
    input.noteOn(60);
    input.noteOff(60);
    clock.advance(400);
    input.noteOn(64);
    input.noteOff(64);
    expect(session.getSnapshot().stepIndex).toBe(3);
    expect(session.getSnapshot().step?.midis).toEqual([43, 60, 64, 67]);

    clock.advance(400);
    input.noteOn(43);
    input.noteOn(60);
    input.noteOn(64);
    expect(session.getSnapshot().stepIndex).toBe(3); // accordo incompleto
    input.noteOn(67);
    expect(session.getSnapshot().stepIndex).toBe(4);
  });

  it('il pedale e un tasto tenuto non fanno avanzare una nota ribattuta', async () => {
    const { clock, input, session } = await setup();
    input.noteOn(48);
    input.noteOn(60);
    expect(session.getSnapshot().stepIndex).toBe(1); // ora serve di nuovo il Do4
    clock.advance(500);
    input.sustain(true);
    input.noteOff(48);
    input.sustain(false);
    input.sustain(true);
    clock.advance(500);
    expect(session.getSnapshot().stepIndex).toBe(1);
    expect(session.getSnapshot().wrongNotes).toBe(0);
    // Solo un nuovo attacco vale.
    input.noteOff(60);
    input.noteOn(60);
    expect(session.getSnapshot().stepIndex).toBe(2);
  });

  it('accetta il Note Off inviato come Note On con velocity zero senza contarlo come attacco', async () => {
    const { clock, input, session } = await setup();
    input.noteOn(48);
    input.noteOn(60);
    input.noteOnZero(48);
    input.noteOnZero(60);
    expect(session.getSnapshot().stepIndex).toBe(1);
    expect(session.getSnapshot().wrongNotes).toBe(0);
    clock.advance(300);
    input.noteOn(60);
    expect(session.getSnapshot().stepIndex).toBe(2);
  });

  it('disconnessione durante la pratica: pausa, tasti azzerati, posizione conservata e ripresa', async () => {
    const { clock, provider, input, hub, session } = await setup();
    input.noteOn(48);
    input.noteOn(60);
    clock.advance(400);
    input.noteOff(48);
    input.noteOff(60);
    input.noteOn(60);
    const before = session.getSnapshot();
    expect(before.stepIndex).toBe(2);
    expect(hub.getSnapshot().held).toEqual([60]);

    provider.access.removeInput('kbd');
    const paused = session.getSnapshot();
    expect(paused.status).toBe('paused');
    expect(paused.pauseReason).toBe('disconnected');
    expect(paused.stepIndex).toBe(2);
    expect(paused.positionBeat).toBe(before.positionBeat);
    expect(hub.getSnapshot().held).toEqual([]);

    const again = provider.access.addInput('kbd', 'Digital Keyboard');
    // Il ricollegamento non riparte da solo: decide l'allievo.
    expect(session.getSnapshot().status).toBe('paused');
    again.noteOn(64);
    expect(session.getSnapshot().stepIndex).toBe(2);

    session.resume();
    clock.advance(400);
    again.noteOff(64);
    again.noteOn(64);
    expect(session.getSnapshot().status).toBe('running');
    expect(session.getSnapshot().stepIndex).toBe(3);
  });

  it('percorso demo senza hardware: la tastiera virtuale guida lo stesso motore e il risultato è marcato demo', () => {
    const clock = new ManualClock();
    const hub = new NoteInputHub(clock);
    const session = new PracticeSession(testPiece(), { clock, mode: 'wait', hands: 'R' });
    hub.onNote((e) => {
      if (e.type === 'noteOn') session.handleNoteOn(e.midi, e.timeMs, e.source);
    });
    const play = (midis: number[]) => {
      clock.advance(500);
      for (const m of midis) hub.demoNoteOn(m);
      for (const m of midis) hub.demoNoteOff(m);
    };
    for (const chord of [[60], [60], [64], [60, 64, 67], [62], [64], [67]]) play(chord);
    const snap = session.getSnapshot();
    expect(snap.status).toBe('finished');
    const result = session.result();
    expect(result).toMatchObject({ completed: true, demo: true, wrongNotes: 0, mode: 'wait', hands: 'R' });
    expect(result!.correctNotes).toBe(result!.expectedNotes);
  });
});
