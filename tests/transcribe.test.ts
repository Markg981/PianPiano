import { describe, expect, it, vi } from 'vitest';
import { libraryPieceFromImported, loadPacks } from '../src/content/packs';
import { bandOf, BANDS, difficultyOf } from '../src/music/difficulty';
import { scoreToMusicXml } from '../src/music/musicxml/serialize';
import { parseMusicXml } from '../src/music/musicxml/parse';
import { buildSteps } from '../src/music/timeline';
import { audioToScore, defaultOptions, isAudioAnalysis, type AudioAnalysis } from '../src/transcribe/arrange';
import { analyseAudio, audioServiceReady, isAudioFile } from '../src/transcribe/client';

const beats = Array.from({ length: 34 }, (_, i) => 0.4 + i * 0.5); // 120 al minuto
const t = (beat: number) => 0.4 + beat * 0.5;

/** Otto battute in 4/4: melodia a semiminime e basso all'inizio di ogni battuta, con attacchi imprecisi. */
const piano: AudioAnalysis = {
  version: 1, mode: 'piano', seconds: 17, melodyFrom: 'piano', chords: [], beats, beatsPerBar: 4, firstDownbeat: 0,
  notes: Array.from({ length: 32 }, (_, i) => i).flatMap((i): AudioAnalysis['notes'] => [
    [t(i) + (i % 3) * 0.008, t(i + 0.9), [72, 74, 76, 77][i % 4], 80],
    ...(i % 4 === 0 ? ([[t(i) + 0.01, t(i + 3.9), 48, 70], [t(i) + 0.02, t(i + 3.9), 55, 70], [t(i) + 0.02, t(i + 3.9), 52, 60]] as AudioAnalysis['notes']) : []),
  ]),
};
const song: AudioAnalysis = {
  version: 1, mode: 'song', seconds: 17, melodyFrom: 'voice', beats, beatsPerBar: 4, firstDownbeat: 0,
  notes: Array.from({ length: 32 }, (_, i): [number, number, number, number] => [t(i / 2 + 0.02), t(i / 2 + 0.45), 55 + (i % 5), 80]),
  chords: [{ start: t(0), end: t(8), root: 0, minor: false }, { start: t(8), end: t(16), root: 9, minor: true }],
};
const attacks = (s: ReturnType<typeof audioToScore>, hand: 'R' | 'L') =>
  buildSteps(s, hand).filter((x) => !x.isRest).map((x) => [x.onset, x.midis]);

describe('da audio a brano', () => {
  it('pianoforte: ritrova battute, mani e note nonostante gli attacchi imprecisi', () => {
    const s = audioToScore(piano, 'x', { ...defaultOptions(piano), version: 'full' });
    expect(s.tempoBpm).toBe(120);
    expect(s.measures).toHaveLength(8);
    expect(attacks(s, 'R').slice(0, 4)).toEqual([[0, [72]], [1, [74]], [2, [76]], [3, [77]]]);
    expect(attacks(s, 'L').slice(0, 2)).toEqual([[0, [48, 52, 55]], [4, [48, 52, 55]]]);
  });

  it('le tre versioni sono via via più difficili e restano spartiti validi', () => {
    for (const a of [piano, song]) {
      const levels = (['easy', 'medium', 'full'] as const).map((version) => {
        const s = audioToScore(a, 'x', { ...defaultOptions(a), version });
        const again = parseMusicXml(scoreToMusicXml(s));
        expect(buildSteps(again).map((x) => x.midis)).toEqual(buildSteps(s).map((x) => x.midis));
        return difficultyOf(s).level;
      });
      expect(levels).toEqual([...levels].sort((x, y) => x - y));
      // Un brano già semplice può restare nello stesso livello; gli accordi spezzati no.
      if (a.mode === 'song') expect(levels[2]).toBeGreaterThan(levels[0]);
    }
  });

  it('facile: una nota per mano', () => {
    for (const a of [piano, song]) {
      const s = audioToScore(a, 'x', { ...defaultOptions(a), version: 'easy' });
      for (const h of ['R', 'L'] as const) expect(Math.max(...attacks(s, h).map(([, m]) => (m as number[]).length))).toBe(1);
    }
  });

  it('canzone: voce nel registro della destra e accordi nella sinistra', () => {
    const s = audioToScore(song, 'x', { ...defaultOptions(song), version: 'medium' });
    expect(attacks(s, 'L')).toEqual([[0, [48, 55]], [4, [48, 55]], [8, [45, 52]], [12, [45, 52]]]);
    expect(Math.min(...attacks(s, 'R').flatMap(([, m]) => m as number[]))).toBeGreaterThanOrEqual(64);
  });

  it('battito, metro e battuta si correggono senza rianalizzare', () => {
    const base = { ...defaultOptions(piano), version: 'full' as const };
    expect(audioToScore(piano, 'x', { ...base, pulse: 0.5 }).tempoBpm).toBe(240);
    expect(audioToScore(piano, 'x', { ...base, pulse: 2 }).tempoBpm).toBe(60);
    expect(audioToScore(piano, 'x', { ...base, beatsPerBar: 3 }).measures[0].length).toBe(3);
    expect(attacks(audioToScore(piano, 'x', { ...base, shift: 1 }), 'R')[0][0]).toBe(3);
  });

  it('un file senza note dà un messaggio, non un errore tecnico', () => {
    expect(() => audioToScore({ ...song, notes: [], chords: [] }, 'x', { ...defaultOptions(song), version: 'easy' })).toThrow(/non sono state riconosciute note/);
  });

  it('controlla la risposta del servizio', () => {
    expect(isAudioAnalysis(piano)).toBe(true);
    for (const bad of [null, {}, { ...piano, beats: [1, 1] }, { ...piano, notes: [[0, 1, 200, 3]] }]) expect(isAudioAnalysis(bad)).toBe(false);
  });
});

describe('servizio audio', () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it('riconosce i file audio ma non i MIDI', () => {
    expect(isAudioFile({ name: 'Canzone.MP3' })).toBe(true);
    expect(isAudioFile({ name: 'x', type: 'audio/ogg' })).toBe(true);
    expect(isAudioFile({ name: 'x.mid', type: 'audio/midi' })).toBe(false);
    expect(isAudioFile({ name: 'x.musicxml' })).toBe(false);
  });

  it('segue l’avanzamento fino al risultato', async () => {
    const replies = [json({ id: 'j' }, 202), json({ state: 'running', step: 'Note', progress: 0.4 }), json({ state: 'done', result: piano })];
    const seen: string[] = [];
    const fetcher = vi.fn(async () => replies.shift()!) as unknown as typeof fetch;
    const r = await analyseAudio(new Blob(['a']), 'piano', (s) => seen.push(s), new AbortController().signal, { fetcher, pollMs: 0 });
    expect(r.notes).toHaveLength(piano.notes.length);
    expect(seen).toEqual(['Note']);
  });

  it('spento o in errore: messaggi comprensibili', async () => {
    const off = (async () => { throw new TypeError('fetch'); }) as unknown as typeof fetch;
    expect(await audioServiceReady(off)).toBe(false);
    const run = (fetcher: typeof fetch) => analyseAudio(new Blob(['a']), 'song', () => undefined, new AbortController().signal, { fetcher, pollMs: 0 });
    await expect(run(off)).rejects.toThrow(/npm run audio/);
    const replies = [json({ id: 'j' }, 202), json({ state: 'error', message: 'Il file è silenzioso.' })];
    await expect(run((async () => replies.shift()!) as unknown as typeof fetch)).rejects.toThrow('Il file è silenzioso.');
  });

  it('interrompendo, annulla l’analisi anche nel servizio', async () => {
    const control = new AbortController();
    const calls: string[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url.split('8766')[1]}`);
      return init?.method === 'POST' ? json({ id: 'j' }, 202) : json({ state: 'running', step: 's', progress: 0 });
    }) as unknown as typeof fetch;
    await expect(analyseAudio(new Blob(['a']), 'song', () => control.abort(), control.signal, { fetcher, pollMs: 0 })).rejects.toBeDefined();
    expect(calls).toContain('DELETE /jobs/j');
  });
});

describe('catalogo per difficoltà', () => {
  it('le fasce coprono 1–10 senza buchi', () => {
    for (let l = 1; l <= 10; l++) expect(BANDS.filter((b) => l >= b.from && l <= b.to)).toHaveLength(1);
    expect(bandOf(1)).toBe('start');
    expect(bandOf(10)).toBe('expert');
  });

  it('la stima segue i livelli decisi a mano nel pacchetto base', () => {
    for (const p of loadPacks().pieces) expect(Math.abs(difficultyOf(p.score).level - p.level), p.title).toBeLessThanOrEqual(1);
  });

  it('i brani importati ricevono livello, motivi e abilità', () => {
    const p = libraryPieceFromImported({ id: 'a', title: 'A', format: 'audio', fileName: 'a.mp3', score: audioToScore(song, 'A', { ...defaultOptions(song), version: 'full' }) });
    expect(p.levelEstimated).toBe(true);
    expect(p.level).toBeGreaterThanOrEqual(3);
    expect(p.levelReasons.length).toBeGreaterThan(0);
    expect(p.skills).toContain('due-mani');
  });
});
