import { describe, expect, it } from 'vitest';
import { MicDetector, type MicEvent, type MicNoteOn } from '../src/mic/detector';
import { Fft } from '../src/mic/fft';
import { perform, random } from './micAudio';

/**
 * Il riconoscimento dal microfono si prova qui con suoni sintetici «da pianoforte»: armoniche con
 * un po' di inarmonicità, attacco di pochi millisecondi con il colpo del martelletto, decadimento
 * più rapido per le armoniche alte. Le prove su esecuzioni intere, con campioni veri, riverbero e
 * rumore, si fanno con tools/mic-cases.py e tools/mic-eval.ts.
 */

interface Heard extends MicNoteOn {
  /** Secondo dell'attacco secondo il riconoscitore. */
  t: number;
  /** Secondo in cui la nota è stata comunicata. */
  told: number;
}

/** Fa scorrere l'audio a blocchi, come lo consegna il browser. */
function listen(det: MicDetector, audio: Float32Array, block = 512): { notes: Heard[]; events: MicEvent[] } {
  const notes: Heard[] = [];
  const events: MicEvent[] = [];
  for (let at = 0; at < audio.length; at += block) {
    for (const e of det.push(audio.subarray(at, Math.min(audio.length, at + block)))) {
      events.push(e);
      if (e.type === 'noteOn') notes.push({ ...e, t: e.sample / det.sampleRate, told: (at + block) / det.sampleRate });
    }
  }
  return { notes, events };
}

const midis = (heard: Heard[]) => heard.map((h) => h.midi);

describe('spettro (FFT)', () => {
  it('una sinusoide dà una riga alla frequenza giusta, alta quanto la sua ampiezza', () => {
    const sr = 44100;
    const n = 4096;
    // Frequenza al centro esatto di una riga: l'ampiezza si legge senza perdite.
    const f = (93 * sr) / n;
    const x = new Float32Array(16384);
    for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * f * i) / sr);
    const out = new Float32Array(n / 2);
    new Fft(n).magnitudes(x, 8192, out);
    let top = 0;
    for (let k = 1; k < out.length; k++) if (out[k] > out[top]) top = k;
    expect(top).toBe(93);
    expect(out[top]).toBeCloseTo(0.5, 3);
    expect(out[200]).toBeLessThan(1e-4);
  });

  it('coincide con la trasformata calcolata per esteso, anche leggendo a cavallo della fine dell’anello', () => {
    const n = 64;
    const rnd = random(3);
    const ring = new Float32Array(100);
    for (let i = 0; i < ring.length; i++) ring[i] = rnd() - 0.5;
    const out = new Float32Array(n / 2);
    const end = 130; // gli ultimi 64 campioni vanno da 66 a 99 e poi da 0 a 29
    new Fft(n).magnitudes(ring, end, out);
    for (let k = 0; k < n / 2; k++) {
      let re = 0;
      let im = 0;
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
        const v = ring[(end - n + i) % ring.length] * w;
        sum += w;
        re += v * Math.cos((2 * Math.PI * k * i) / n);
        im -= v * Math.sin((2 * Math.PI * k * i) / n);
      }
      expect(out[k]).toBeCloseTo((Math.hypot(re, im) * 2) / sum, 5);
    }
  });

  it('con una finestra più corta del blocco le righe restano al loro posto', () => {
    const sr = 44100;
    const x = new Float32Array(8192);
    for (let i = 0; i < x.length; i++) x[i] = 0.3 * Math.sin((2 * Math.PI * 1000 * i) / sr);
    const out = new Float32Array(2048);
    new Fft(4096).magnitudes(x, 8000, out, 3072, 400);
    let top = 0;
    for (let k = 1; k < 400; k++) if (out[k] > out[top]) top = k;
    expect((top * sr) / 4096).toBeGreaterThan(985);
    expect((top * sr) / 4096).toBeLessThan(1015);
    expect(out[top]).toBeGreaterThan(0.27);
  });

  it('rifiuta dimensioni che non sono potenze di due', () => {
    expect(() => new Fft(1000)).toThrow();
  });
});

describe('note dal microfono, senza indicazioni', () => {
  it('riconosce note singole in tutta la zona centrale, al momento giusto', () => {
    const played = [48, 55, 60, 64, 67, 72, 79, 84].map((midi, i) => ({ midi, at: 0.5 + i * 0.7 }));
    const { notes } = listen(new MicDetector({ sampleRate: 44100 }), perform(played, 6.5));
    expect(midis(notes)).toEqual(played.map((p) => p.midi));
    notes.forEach((n, i) => {
      expect(Math.abs(n.t - played[i].at)).toBeLessThan(0.025);
      // La nota viene detta poco dopo l'attacco: serve perché l'app risponda mentre si suona.
      expect(n.told - played[i].at).toBeLessThan(0.16);
      expect(n.expected).toBe(false);
      expect(n.velocity).toBeGreaterThan(0);
      expect(n.velocity).toBeLessThanOrEqual(127);
    });
  });

  it('dopo il rilascio del tasto segnala la fine della nota', () => {
    const { events } = listen(new MicDetector({ sampleRate: 44100 }), perform([{ midi: 64, at: 0.4, dur: 0.3 }], 2));
    const on = events.findIndex((e) => e.type === 'noteOn' && e.midi === 64);
    const off = events.findIndex((e) => e.type === 'noteOff' && e.midi === 64);
    expect(on).toBeGreaterThanOrEqual(0);
    expect(off).toBeGreaterThan(on);
    const end = events[off].sample / 44100;
    expect(end).toBeGreaterThan(0.6);
    expect(end).toBeLessThan(1.4);
  });

  it('una nota più forte ha una forza stimata più alta', () => {
    const { notes } = listen(new MicDetector({ sampleRate: 44100 }), perform([{ midi: 60, at: 0.4, amp: 0.3 }, { midi: 62, at: 1.2, amp: 0.03 }], 2.2));
    expect(midis(notes)).toEqual([60, 62]);
    expect(notes[0].velocity).toBeGreaterThan(notes[1].velocity + 20);
  });

  it('non cerca note fuori dall’estensione dello strumento', () => {
    const det = new MicDetector({ sampleRate: 44100, lowest: 60, highest: 72 });
    const { notes } = listen(det, perform([{ midi: 48, at: 0.4 }, { midi: 64, at: 1.1 }, { midi: 84, at: 1.8 }], 2.8));
    expect(midis(notes)).toEqual([64]);
  });

  it('con il silenzio, il rumore di fondo e i colpi secchi non inventa note', () => {
    const sr = 44100;
    const audio = perform([], 6, sr, 2e-3);
    const rnd = random(11);
    // Battiti di mani: soffi di rumore di pochi millisecondi.
    for (let c = 0; c < 8; c++) {
      const start = Math.round((0.5 + c * 0.6) * sr);
      for (let i = 0; i < 400; i++) audio[start + i] += 0.5 * (rnd() - 0.5) * Math.exp(-i / 120);
    }
    expect(listen(new MicDetector({ sampleRate: sr }), audio).notes).toEqual([]);
    const hinted = new MicDetector({ sampleRate: sr });
    hinted.setExpected({ midis: [60, 64, 67] });
    expect(listen(hinted, audio).notes).toEqual([]);
  });
});

describe('note attese', () => {
  it('conferma la nota attesa in meno di un decimo di secondo', () => {
    const det = new MicDetector({ sampleRate: 44100 });
    det.setExpected({ midis: [60] });
    const { notes } = listen(det, perform([{ midi: 60, at: 0.5 }], 1.5));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ midi: 60, expected: true });
    expect(notes[0].told - 0.5).toBeLessThan(0.1);
  });

  it('riconosce tutte le note di un accordo a due mani', () => {
    const det = new MicDetector({ sampleRate: 44100 });
    det.setExpected({ midis: [48, 52, 55, 64] });
    const chord = [48, 52, 55, 64].map((midi, i) => ({ midi, at: 0.5 + i * 0.006, dur: 0.8 }));
    const { notes } = listen(det, perform(chord, 2));
    expect(midis(notes).sort((a, b) => a - b)).toEqual([48, 52, 55, 64]);
    expect(notes.every((n) => n.expected)).toBe(true);
  });

  it('non accetta la nota attesa se viene suonato il tasto accanto', () => {
    for (const wrong of [59, 61, 62]) {
      const det = new MicDetector({ sampleRate: 44100 });
      det.setExpected({ midis: [60] });
      const { notes } = listen(det, perform([{ midi: wrong, at: 0.5, dur: 0.6 }], 1.6));
      expect(notes.filter((n) => n.midi === 60)).toEqual([]);
      // Il tasto sbagliato viene detto, così l'app può mostrarlo: ma con calma, per non segnalare errori a vuoto.
      expect(midis(notes)).toEqual([wrong]);
      expect(notes[0].expected).toBe(false);
    }
  });

  it('non accetta la nota attesa se viene suonata la stessa nota un’ottava sopra o sotto', () => {
    for (const wrong of [72, 48]) {
      const det = new MicDetector({ sampleRate: 44100 });
      det.setExpected({ midis: [60] });
      const { notes } = listen(det, perform([{ midi: wrong, at: 0.5, dur: 0.6 }], 1.6));
      expect(notes.filter((n) => n.midi === 60)).toEqual([]);
    }
  });

  it('sente una nota ribattuta, staccata o legata', () => {
    for (const dur of [0.2, 0.38]) {
      const det = new MicDetector({ sampleRate: 44100 });
      det.setExpected({ midis: [67] });
      const { notes } = listen(det, perform([0, 1, 2, 3].map((i) => ({ midi: 67, at: 0.5 + i * 0.4, dur })), 2.6));
      expect(midis(notes)).toEqual([67, 67, 67, 67]);
    }
  });

  it('due note attese insieme con armoniche in comune (una dodicesima) vengono sentite entrambe', () => {
    const det = new MicDetector({ sampleRate: 44100 });
    det.setExpected({ midis: [55, 74] });
    const { notes } = listen(det, perform([{ midi: 55, at: 0.5, dur: 0.8 }, { midi: 74, at: 0.508, dur: 0.8 }], 1.8));
    expect(midis(notes).sort((a, b) => a - b)).toEqual([55, 74]);
  });

  it('nella pratica a tempo una nota attesa più tardi non viene creduta solo perché suona la sua ottava bassa', () => {
    const audio = perform([{ midi: 55, at: 0.5, dur: 0.8 }], 1.8);
    // Passi diversi: il Sol3 adesso, il Sol4 dopo.
    const timed = new MicDetector({ sampleRate: 44100 });
    timed.setExpected({ midis: [55, 67], chords: [[55], [67]] });
    expect(midis(listen(timed, audio).notes)).toEqual([55]);
    // Stesso accordo: l'ottava alta non si distingue dalle armoniche di quella bassa, e viene creduta.
    const together = new MicDetector({ sampleRate: 44100 });
    together.setExpected({ midis: [55, 67] });
    expect(midis(listen(together, audio).notes).sort((a, b) => a - b)).toEqual([55, 67]);
  });

  it('cambiare le note attese a metà di un attacco non fa accettare la nota del passo dopo', () => {
    const sr = 44100;
    const audio = perform([{ midi: 60, at: 0.5, dur: 0.8 }], 1.8);
    const det = new MicDetector({ sampleRate: sr });
    det.setExpected({ midis: [60] });
    const heard: number[] = [];
    for (let at = 0; at < audio.length; at += 512) {
      for (const e of det.push(audio.subarray(at, at + 512))) {
        if (e.type !== 'noteOn') continue;
        heard.push(e.midi);
        // Come fa il motore di pratica: sentita la nota, passa ad aspettare la successiva (qui il Do sopra).
        det.setExpected({ midis: [72] });
      }
    }
    expect(heard).toEqual([60]);
  });

  it('funziona anche a 48, 22 e 16 kHz', () => {
    for (const sr of [48000, 22050, 16000]) {
      const det = new MicDetector({ sampleRate: sr });
      det.setExpected({ midis: [60, 64] });
      const { notes } = listen(det, perform([{ midi: 60, at: 0.5 }, { midi: 64, at: 1.2 }], 2.2, sr));
      expect(midis(notes)).toEqual([60, 64]);
      expect(Math.abs(notes[0].t - 0.5)).toBeLessThan(0.03);
    }
  });
});

describe('suoni dell’app e casi particolari', () => {
  it('ignora ciò che suona mentre l’app stessa sta suonando', () => {
    const sr = 44100;
    const det = new MicDetector({ sampleRate: sr });
    det.mute(Math.round(0.4 * sr), Math.round(0.9 * sr));
    const { notes } = listen(det, perform([{ midi: 60, at: 0.5 }, { midi: 64, at: 1.4 }], 2.4));
    expect(midis(notes)).toEqual([64]);
  });

  it('il clic del metronomo, se annunciato, non diventa una nota e non nasconde quella suonata insieme', () => {
    const sr = 44100;
    const click = (audio: Float32Array, at: number, f: number) => {
      const start = Math.round(at * sr);
      for (let i = 0; i < Math.round(0.07 * sr); i++) {
        const t = i / sr;
        audio[start + i] += 0.2 * Math.min(1, t / 0.002) * Math.exp(-t / 0.012) * Math.sign(Math.sin(2 * Math.PI * f * t));
      }
    };
    const announce = (det: MicDetector, at: number, f: number) => det.maskTones(Math.round((at - 0.03) * sr), Math.round((at + 0.12) * sr), [f, 3 * f, 5 * f]);

    const alone = perform([], 3);
    [0.5, 1.2, 1.9].forEach((at) => click(alone, at, 1568));
    const silent = new MicDetector({ sampleRate: sr });
    [0.5, 1.2, 1.9].forEach((at) => announce(silent, at, 1568));
    expect(listen(silent, alone).notes).toEqual([]);

    // Una nota suonata sul clic, un filo in ritardo come capita a chi segue il metronomo.
    const together = perform([{ midi: 64, at: 0.53, dur: 0.5 }], 2);
    click(together, 0.5, 1046.5);
    const det = new MicDetector({ sampleRate: sr });
    announce(det, 0.5, 1046.5);
    det.setExpected({ midis: [64] });
    const { notes } = listen(det, together);
    expect(midis(notes)).toEqual([64]);
    expect(Math.abs(notes[0].t - 0.52)).toBeLessThan(0.05);
  });

  it('negli esercizi di solo ritmo conta ogni attacco, qualunque nota sia', () => {
    const det = new MicDetector({ sampleRate: 44100 });
    det.setExpected({ midis: [], any: true });
    const { notes } = listen(det, perform([{ midi: 62, at: 0.5, dur: 0.2 }, { midi: 62, at: 1.0, dur: 0.2 }, { midi: 69, at: 1.5, dur: 0.2 }, { midi: 57, at: 2.25, dur: 0.2 }], 3.2));
    expect(notes).toHaveLength(4);
    [0.5, 1.0, 1.5, 2.25].forEach((at, i) => expect(Math.abs(notes[i].t - at)).toBeLessThan(0.03));
  });

  it('si accorge da solo di un pianoforte calante e continua a riconoscerlo', () => {
    const det = new MicDetector({ sampleRate: 44100 });
    const scale = [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60, 64];
    const played = scale.map((midi, i) => ({ midi, at: 0.5 + i * 0.5, dur: 0.35, cents: -40 }));
    const { notes } = listen(det, perform(played, 9));
    // Le prime note servono a capire l'accordatura; da lì in poi devono esserci tutte.
    expect(midis(notes).slice(-10)).toEqual(scale.slice(-10));
    expect(det.tuning).toBeLessThan(-30);
    expect(det.tuning).toBeGreaterThan(-50);

    // Con l'accordatura già nota (l'app la ricorda) non si perde nemmeno la prima nota.
    const known = new MicDetector({ sampleRate: 44100, tuningCents: -40 });
    expect(midis(listen(known, perform(played.slice(0, 4), 2.6)).notes)).toEqual(scale.slice(0, 4));
  });

  it('un suono che scivola d’altezza, come una voce, non è una nota', () => {
    const sr = 44100;
    const audio = perform([], 4);
    // Quattro «sillabe» con armoniche, ognuna che sale di un tono in un quarto di secondo.
    for (let s = 0; s < 4; s++) {
      const start = Math.round((0.5 + s * 0.8) * sr);
      let phase = 0;
      const n = Math.round(0.3 * sr);
      for (let i = 0; i < n; i++) {
        const f = 220 * Math.pow(2, (i / n) * (2 / 12));
        phase += (2 * Math.PI * f) / sr;
        const env = Math.sin((Math.PI * i) / n);
        let v = 0;
        for (let h = 1; h <= 8; h++) v += Math.sin(h * phase) / h;
        audio[start + i] += 0.15 * env * v;
      }
    }
    expect(listen(new MicDetector({ sampleRate: sr }), audio).notes).toEqual([]);
    // Con note attese proprio in quella zona le prime «sillabe» possono ingannare (partono intonate e
    // per rispondere in fretta non c'è il tempo di vederle scivolare): ma appena una scivolata viene
    // notata il riconoscitore sta in guardia, e le successive non passano più.
    const hinted = new MicDetector({ sampleRate: sr });
    hinted.setExpected({ midis: [57, 58, 59] });
    const fooled = listen(hinted, audio).notes;
    expect(fooled.length).toBeLessThanOrEqual(2);
    expect(fooled.every((n) => n.t < 2)).toBe(true);
  });
});
