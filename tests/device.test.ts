import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeWav } from '../src/audio/wav';
import { buildScore } from '../src/content/dsl';
import { estimateLatency, LATENCY_CONFIG, normalizeLatency } from '../src/engine/latency';
import { PracticeSession } from '../src/engine/session';
import { parseMidiFile } from '../src/music/midi-file/parse';
import { writeMidi } from '../src/music/midi-file/write';
import { weeks } from '../src/training/week';
import { safeFileName } from '../src/ui/download';
import { AWAKE_AFTER_NOTE_MS, ScreenAwake, type WakeLockApi } from '../src/ui/wakeLock';

describe('taratura del ritardo', () => {
  const clicks = Array.from({ length: 12 }, (_, i) => 3000 + i * 750);
  const wobble = [4, -9, 12, -3, 7, -14, 2, 10, -6, 0, 8, -11];

  it('misura il ritardo anche con qualche nota in più, saltata o fuori posto', () => {
    const taps = clicks.map((c, i) => c + 210 + wobble[i]);
    taps.splice(3, 1);
    taps.push(clicks[6] + 480, 1000);
    const r = estimateLatency(clicks, taps);
    expect(r.ok && Math.abs(r.ms - 210)).toBeLessThanOrEqual(8);
  });
  it('la normale oscillazione di chi suona a tempo non diventa una correzione', () => {
    expect(estimateLatency(clicks, clicks.map((c, i) => c - 8 + wobble[i]))).toMatchObject({ ok: true, ms: 0 });
  });
  it('rifiuta una misura con poche note o troppo irregolare', () => {
    expect(estimateLatency(clicks, clicks.slice(0, 5))).toMatchObject({ ok: false, reason: 'few' });
    expect(estimateLatency(clicks, clicks.map((c, i) => c + (i % 3) * 170 - 150))).toMatchObject({ ok: false, reason: 'uneven' });
    expect(estimateLatency(clicks, [])).toMatchObject({ ok: false, used: 0 });
  });
  it('dall’archivio si accettano solo numeri sensati', () => {
    expect(normalizeLatency({ midi: 9999, mic: 'x', screen: -20.4, altro: 3 })).toEqual({ midi: LATENCY_CONFIG.maxMs, screen: -20 });
    expect(normalizeLatency(null)).toEqual({});
  });

  it('in «A tempo» chi suona sul clic con 200 ms di ritardo risulta a tempo, e nessuna nota si perde', () => {
    const play = (latency: number) => {
      let now = 0;
      const score = buildScore({ title: 't', tempo: 60, rh: 'C4:q D4:q E4:q F4:q' });
      const s = new PracticeSession(score, { clock: { now: () => now }, mode: 'timed', bpm: 60 });
      s.setLatency(latency);
      s.start();
      const t0 = 4000; // una battuta di preparazione
      for (let ms = 0; ms <= 9000; ms += 10) {
        now = ms;
        [60, 62, 64, 65].forEach((m, i) => { if (ms === t0 + i * 1000 + 200) s.handleNoteOn(m, ms, 'midi'); });
        s.tick();
      }
      return s.result()!;
    };
    expect(play(0)).toMatchObject({ correctNotes: 4, late: 4, onTime: 0 });
    expect(play(200)).toMatchObject({ correctNotes: 4, late: 0, onTime: 4, missed: 0 });
  });
});

describe('schermo acceso', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const setup = () => {
    let visible = true;
    const release = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ release }));
    const awake = new ScreenAwake(() => ({ request }) as WakeLockApi, () => visible);
    return { awake, request, release, hide: (v: boolean) => { visible = !v; return awake.sync(); } };
  };
  const flush = () => vi.advanceTimersByTimeAsync(0);

  it('si accende con la prima nota e si lascia spegnere un po’ dopo l’ultima', async () => {
    const { awake, request, release } = setup();
    awake.note();
    await flush();
    awake.note();
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(AWAKE_AFTER_NOTE_MS - 1);
    expect(awake.active).toBe(true);
    await vi.advanceTimersByTimeAsync(2);
    expect(awake.active).toBe(false);
    expect(release).toHaveBeenCalledTimes(1);
  });
  it('in secondo piano si lascia, al ritorno si richiede', async () => {
    const { awake, request, hide } = setup();
    awake.hold('player');
    await flush();
    await hide(true);
    expect(awake.active).toBe(false);
    await hide(false);
    expect(request).toHaveBeenCalledTimes(2);
    awake.drop('player');
    await flush();
    expect(awake.active).toBe(false);
  });
  it('dove non esiste o viene negato non succede nulla', async () => {
    const none = new ScreenAwake(() => undefined);
    none.hold('a');
    const denied = new ScreenAwake(() => ({ request: () => Promise.reject(new Error('no')) }));
    denied.hold('a');
    await flush();
    expect(none.active || denied.active).toBe(false);
  });
});

describe('esportazione delle registrazioni', () => {
  const notes: Array<[number, number, number, number]> = [[0, 0.5, 60, 80], [0.5, 0.5, 60, 40], [0.5, 1, 48, 100], [2.25, 0.25, 72, 127]];
  it('il MIDI si rilegge con le stesse note', () => {
    const bytes = writeMidi(notes, 'Prova è');
    const file = parseMidiFile(bytes);
    const got = file.tracks.flatMap((t) => t.notes).map((n) => [n.startTick, n.endTick - n.startTick, n.midi]);
    // 120 al minuto, 480 tick per quarto: 960 tick al secondo.
    expect(got.sort((a, b) => a[0] - b[0] || a[2] - b[2])).toEqual([[0, 480, 60], [480, 960, 48], [480, 480, 60], [2160, 240, 72]]);
    // La forza di ogni nota: byte che segue «premi» e il tasto.
    const strengths = notes.map(([, , midi, velocity]) => bytes.some((b, i) => b === 0x90 && bytes[i + 1] === midi && bytes[i + 2] === velocity));
    expect(strengths).toEqual([true, true, true, true]);
  });
  it('il WAV ha intestazione, lunghezza e campioni giusti', () => {
    const w = writeWav([Float32Array.from([0, 1, -1]), Float32Array.from([0.5, 2, -2])], 44100);
    const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4), ...w.slice(8, 12))).toBe('RIFFWAVE');
    expect([v.getUint16(22, true), v.getUint32(24, true), v.getUint32(40, true), w.length]).toEqual([2, 44100, 12, 56]);
    expect([0, 1, 2, 3, 4, 5].map((i) => v.getInt16(44 + i * 2, true))).toEqual([0, 16384, 32767, 32767, -32768, -32768]);
  });
  it('i nomi dei file non hanno caratteri che Windows rifiuta', () => {
    expect(safeFileName('Astro del ciel: «prova» 1/2?')).toBe('Astro del ciel prova 1 2');
    expect(safeFileName('???')).toBe('PianPiano');
  });
});

describe('ritmo della settimana', () => {
  const sunday = new Date(2026, 11, 27, 22).getTime();
  it('la settimana in corso comincia di lunedì o di domenica, secondo il luogo', () => {
    const [w] = weeks(['2026-12-21', '2026-12-27', '2026-12-20'], sunday, 1, 1);
    expect(w.days[0].day).toBe('2026-12-21');
    expect(w.days[6]).toMatchObject({ day: '2026-12-27', today: true, played: true });
    expect(w.played).toBe(2);
    const [us] = weeks(['2026-12-21', '2026-12-27'], sunday, 1, 7);
    expect(us.days[0]).toMatchObject({ day: '2026-12-27', today: true });
    expect(us.days[1].future).toBe(true);
    expect(us.played).toBe(1);
  });
  it('più settimane di fila, senza buchi al cambio dell’ora', () => {
    const list = weeks([], new Date(2026, 3, 2, 9).getTime(), 4, 1).flatMap((w) => w.days.map((d) => d.day));
    expect(new Set(list).size).toBe(28);
    expect(list).toContain('2026-03-29');
  });
});
