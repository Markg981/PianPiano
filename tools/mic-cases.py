"""Genera i casi di prova per il riconoscimento dal microfono (tools/mic-eval.ts).

Ogni caso è un'esecuzione simulata: campioni di pianoforte mescolati come li suonerebbe una
persona (piccole imprecisioni, note legate, accordi non perfettamente insieme), poi «sporcati»
come li sentirebbe un microfono vero: riverbero della stanza, rumore di fondo, il taglio dei
bassi tipico di telefoni e portatili, strumento lontano o scordato. In più, disturbi senza
pianoforte (voce, battiti di mani, metronomo, colpi) per contare i falsi allarmi.

Uso:
    python tools/mic-cases.py BRANI.json CARTELLA_DI_USCITA [--quick]

BRANI.json si ottiene con `npx vite-node tools/mic-eval.ts export BRANI.json`.
Servono numpy, scipy e ffmpeg (per leggere i campioni MP3 dell'app). Se è installato
`tinysoundfont` insieme a `pretty_midi` si aggiunge un secondo pianoforte, diverso dal primo.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
ROOT = Path(__file__).resolve().parent.parent
PIANO = ROOT / "src" / "assets" / "piano"


# ---------------------------------------------------------------- strumenti

class Salamander:
    """Gli stessi campioni che usa l'app: una nota ogni terza minore, due strati di tocco."""

    name = "sal"

    def __init__(self):
        self.samples = {}
        for path in sorted(PIANO.glob("*.mp3")):
            layer, midi = path.stem.split("-")
            raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
            x = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
            # L'MP3 aggiunge qualche millisecondo di silenzio in testa: il campione parte dall'attacco vero.
            start = int(np.argmax(np.abs(x) > 0.02 * np.abs(x).max()))
            self.samples[(layer, int(midi))] = x[max(0, start - 16):]
        self.midis = sorted({m for _, m in self.samples})

    def render(self, notes, seconds):
        out = np.zeros(int(seconds * SR) + SR)
        for n in notes:
            base = min(self.midis, key=lambda m: abs(m - n["midi"]))
            x = self.samples[("loud" if n["vel"] >= 72 else "soft", base)]
            rate = 2 ** ((n["midi"] - base) / 12)
            length = min(int(len(x) / rate) - 2, int((n["dur"] + 0.8) * SR))
            y = np.interp(np.arange(length) * rate, np.arange(len(x)), x)
            v = min(1.0, max(0.0, n["vel"] / 127))
            y *= 0.34 * (0.1 + 0.9 * v ** 1.6)
            rel = int(n["dur"] * SR)
            if rel < length:
                y[rel:] *= np.exp(-np.arange(length - rel) / (0.09 * SR))
            at = int(round(n["t"] * SR))
            out[at:at + length] += y[: len(out) - at]
        return out


class SoundFont:
    """Un secondo strumento campionato (General MIDI): serve a non tarare tutto su un solo pianoforte."""

    def __init__(self, program):
        import pretty_midi
        import tinysoundfont

        self.program = program
        self.name = f"gm{program}"
        self.path = os.path.join(os.path.dirname(pretty_midi.__file__), "TimGM6mb.sf2")
        self.ts = tinysoundfont

    def render(self, notes, seconds):
        synth = self.ts.Synth(samplerate=SR, gain=-3)
        sfid = synth.sfload(self.path)
        synth.program_select(0, sfid, 0, self.program)
        events = []
        for n in notes:
            events.append((int(round(n["t"] * SR)), 1, n["midi"], n["vel"]))
            events.append((int(round((n["t"] + n["dur"]) * SR)), 0, n["midi"], 0))
        events.sort()
        total = int(seconds * SR) + SR
        parts = []
        at = 0
        for when, on, midi, vel in events:
            if when > at:
                parts.append(np.frombuffer(bytes(synth.generate(when - at)), dtype=np.float32).reshape(-1, 2).mean(axis=1))
                at = when
            if on:
                synth.noteon(0, midi, vel)
            else:
                synth.noteoff(0, midi)
        if total > at:
            parts.append(np.frombuffer(bytes(synth.generate(total - at)), dtype=np.float32).reshape(-1, 2).mean(axis=1))
        return np.concatenate(parts).astype(np.float64) * 2.2


class Additive:
    """Un pianoforte sintetico: armoniche con inarmonicità e decadimenti diversi a ogni nota."""

    name = "add"

    def __init__(self, rng):
        self.rng = rng

    def render(self, notes, seconds):
        out = np.zeros(int(seconds * SR) + SR)
        for n in notes:
            f0 = 440 * 2 ** ((n["midi"] - 69) / 12)
            b = (np.exp(-9.5 + 0.092 * (n["midi"] - 45)) if n["midi"] >= 45 else np.exp(-9.5 + 0.045 * (45 - n["midi"]))) * self.rng.uniform(0.5, 2.0)
            length = int((n["dur"] + 0.6) * SR)
            t = np.arange(length) / SR
            y = np.zeros(length)
            slope = self.rng.uniform(0.9, 1.7)
            for h in range(1, 24):
                f = f0 * h * np.sqrt(1 + b * h * h)
                if f > 9000:
                    break
                amp = h ** -slope * self.rng.uniform(0.5, 1.5)
                decay = self.rng.uniform(0.8, 1.6) * (0.6 + 3.0 * (60 / max(30, n["midi"])) ** 1.5) / (1 + 0.12 * h)
                y += amp * np.exp(-t / decay) * np.sin(2 * np.pi * f * t + self.rng.uniform(0, 6.28))
            y *= np.minimum(1, t / 0.004)
            knock = self.rng.normal(0, 1, length) * np.exp(-t / 0.012) * 0.25
            y += signal.lfilter(*signal.butter(2, [300 / (SR / 2), 3000 / (SR / 2)], "band"), knock)
            v = min(1.0, max(0.0, n["vel"] / 127))
            y *= 0.12 * (0.1 + 0.9 * v ** 1.6)
            rel = int(n["dur"] * SR)
            y[rel:] *= np.exp(-np.arange(length - rel) / (0.08 * SR))
            at = int(round(n["t"] * SR))
            out[at:at + length] += y[: len(out) - at]
        return out


# ---------------------------------------------------------------- condizioni

def pink(n, rng):
    white = rng.normal(0, 1, n)
    b = [0.049922035, -0.095993537, 0.050612699, -0.004408786]
    a = [1, -2.494956002, 2.017265875, -0.522189400]
    y = signal.lfilter(b, a, white)
    return y / (np.sqrt(np.mean(y ** 2)) + 1e-12)


def reverb(x, rt60, wet, rng):
    n = int(rt60 * SR)
    t = np.arange(n) / SR
    ir = rng.normal(0, 1, n) * np.exp(-6.9 * t / rt60)
    ir[: int(0.004 * SR)] = 0
    ir /= np.sqrt(np.sum(ir ** 2))
    return x + wet * signal.fftconvolve(x, ir)[: len(x)]


def db(value):
    return 10 ** (value / 20)


CONDITIONS = {
    "clean": {},
    # Un pianoforte in salotto, il dispositivo sul leggio.
    "room": {"rt60": 0.45, "wet": 0.35, "noise": -56},
    # Microfono piccolo: quasi niente sotto i 200 Hz, poco sopra i 7 kHz.
    "phone": {"hp": 200, "lp": 7000, "rt60": 0.4, "wet": 0.3, "noise": -50, "gain": -6},
    # Lontano e piano, con rumore di casa.
    "far": {"rt60": 0.7, "wet": 0.6, "noise": -56, "gain": -20, "hp": 120},
    # Pianoforte calante di un quinto di semitono.
    "flat": {"cents": -20, "rt60": 0.4, "wet": 0.3, "noise": -56},
    # Un vecchio verticale mai accordato: quasi mezzo semitono sotto.
    "veryflat": {"cents": -42, "rt60": 0.4, "wet": 0.3, "noise": -56},
}


def apply(x, cond, rng):
    c = CONDITIONS[cond]
    if "cents" in c:
        rate = 2 ** (c["cents"] / 1200)
        x = np.interp(np.arange(int(len(x) / rate)) * rate, np.arange(len(x)), x)
    if "rt60" in c:
        x = reverb(x, c["rt60"], c["wet"], rng)
    if "hp" in c:
        x = signal.lfilter(*signal.butter(2, c["hp"] / (SR / 2), "high"), x)
    if "lp" in c:
        x = signal.lfilter(*signal.butter(2, c["lp"] / (SR / 2), "low"), x)
    x = x * db(c.get("gain", 0))
    if "noise" in c:
        x = x + pink(len(x), rng) * db(c["noise"])
    return x


def retime(notes, cond):
    """Lo strumento scordato viene ricampionato: gli attacchi si spostano di conseguenza."""
    cents = CONDITIONS[cond].get("cents")
    if not cents:
        return notes
    rate = 2 ** (cents / 1200)
    return [{**n, "t": n["t"] / rate, "dur": n["dur"] / rate} for n in notes]


# ---------------------------------------------------------------- scrittura

class Writer:
    def __init__(self, out):
        self.out = Path(out)
        self.out.mkdir(parents=True, exist_ok=True)
        self.count = 0
        self.seconds = 0.0

    def save(self, name, group, mode, audio, truth, **extra):
        """`audio` può essere il nome di un caso già scritto: lo stesso suono ascoltato in un altro modo."""
        info = {"name": name, "group": group, "sr": SR, "mode": mode, "truth": truth, **extra}
        if isinstance(audio, str):
            info["audio"] = audio
        else:
            audio = np.clip(audio, -1, 1).astype(np.float32)
            audio.tofile(self.out / f"{name}.f32")
            self.seconds += len(audio) / SR
        (self.out / f"{name}.json").write_text(json.dumps(info))
        self.count += 1


def stepped(notes):
    """Le stesse note, ognuna con il numero del suo passo (una nota per passo)."""
    return [{**n, "step": i} for i, n in enumerate(notes)]


def note(t, midi, vel, dur, **extra):
    return {"t": round(float(t), 4), "midi": int(midi), "vel": int(vel), "dur": round(float(dur), 4), **extra}


# ---------------------------------------------------------------- esecuzioni

def perform(piece, rng, tempo=1.0, wrong=0.0):
    """Suona un brano come un allievo: tempo quasi giusto, accordi un po' sgranati, tocco irregolare."""
    beat = 60 / (piece["bpm"] * tempo)
    notes = []
    steps = []
    shift = 0.6
    by_onset = {}
    for n in piece["notes"]:
        by_onset.setdefault(round(n["onset"], 5), []).append(n)
    for index, step in enumerate(piece["steps"]):
        group = by_onset[round(step["onset"], 5)]
        base = shift + step["onset"] * beat + rng.normal(0, 0.012)
        if wrong and rng.random() < wrong:
            # Prima un tasto sbagliato, poi (dopo un'esitazione) quello giusto.
            target = group[int(rng.integers(len(group)))]
            off = int(rng.choice([-2, -1, 1, 2, 2, -2, 12, -12, 5]))
            if len(group) == 1:
                notes.append(note(base, target["midi"] + off, rng.integers(55, 95), 0.3, wrong=True, step=index))
            else:
                for g in group:
                    midi = g["midi"] + off if g is target else g["midi"]
                    notes.append(note(base + rng.uniform(-0.01, 0.01), midi, rng.integers(55, 95), 0.3, wrong=g is target, step=index, partial=g is not target))
            shift += 0.75
            base += 0.75
        for g in group:
            dur = max(0.12, g["dur"] * beat * rng.uniform(0.8, 1.03))
            notes.append(note(base + rng.uniform(-0.012, 0.012), g["midi"], rng.integers(50, 100), dur, step=index))
        steps.append(step["midis"])
    notes.sort(key=lambda n: n["t"])
    seconds = max(n["t"] + n["dur"] for n in notes) + 1.0
    beats = [s["onset"] for s in piece["steps"]]
    return notes, steps, beats, seconds


def singles(rng, low, high, spacing=0.8, dur=0.45):
    midis = list(range(low, high + 1))
    rng.shuffle(midis)
    notes = [note(0.6 + i * spacing + rng.uniform(-0.02, 0.02), m, rng.integers(45, 105), dur * rng.uniform(0.7, 1.3)) for i, m in enumerate(midis)]
    return notes, notes[-1]["t"] + 1.5


def melody(rng, count, low, high, gap, legato):
    notes = []
    t = 0.6
    midi = int(rng.integers(low, high))
    for _ in range(count):
        step = int(rng.choice([-7, -5, -4, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2, 2, 3, 4, 5, 7, 12, -12]))
        midi = int(np.clip(midi + step, low, high))
        g = gap * float(rng.choice([1, 1, 1, 2, 0.5]))
        notes.append(note(t, midi, rng.integers(50, 100), max(0.08, g * legato)))
        t += g * (1 + rng.normal(0, 0.03))
    return notes, t + 1.2


CHORDS = [[0, 4, 7], [0, 3, 7], [0, 4, 7, 12], [0, 5, 9], [0, 3, 8], [0, 4, 7, 10], [0, 7], [0, 4], [0, 3], [0, 5], [0, 9], [0, 12], [0, 7, 16], [0, 2, 7]]


def chords(rng, count, low, high):
    notes = []
    steps = []
    t = 0.6
    for i in range(count):
        shape = CHORDS[int(rng.integers(len(CHORDS)))]
        root = int(rng.integers(low, high - max(shape)))
        midis = [root + s for s in shape]
        for m in midis:
            notes.append(note(t + rng.uniform(0, 0.012), m, rng.integers(60, 95), 0.7, step=i))
        steps.append(midis)
        t += 1.1
    return notes, steps, t + 1.0


def repeats(rng, low, high):
    notes = []
    steps = []
    t = 0.6
    i = 0
    for _ in range(10):
        midi = int(rng.integers(low, high))
        gap = float(rng.choice([0.22, 0.3, 0.4, 0.55, 0.7]))
        hold = float(rng.choice([0.5, 0.8, 0.97, 1.6]))  # 1.6 = pedale: la nota prima non si spegne
        for _ in range(int(rng.integers(3, 7))):
            notes.append(note(t, midi, rng.integers(55, 95), gap * hold, step=i))
            steps.append([midi])
            i += 1
            t += gap * (1 + rng.normal(0, 0.02))
        t += 0.5
    return notes, steps, t + 1.0


# ---------------------------------------------------------------- disturbi

def claps(rng, seconds):
    x = np.zeros(int(seconds * SR))
    t = 0.5
    while t < seconds - 0.5:
        n = int(rng.uniform(0.004, 0.02) * SR)
        burst = rng.normal(0, 1, n) * np.hanning(n) * rng.uniform(0.2, 0.9)
        burst = signal.lfilter(*signal.butter(2, [rng.uniform(600, 1500) / (SR / 2), rng.uniform(2500, 6000) / (SR / 2)], "band"), burst)
        at = int(t * SR)
        x[at:at + n] += burst
        t += rng.uniform(0.25, 0.8)
    return reverb(x, 0.45, 0.5, rng)


def knocks(rng, seconds):
    x = np.zeros(int(seconds * SR))
    t = 0.5
    while t < seconds - 0.5:
        n = int(0.12 * SR)
        tt = np.arange(n) / SR
        f = rng.uniform(70, 260)
        thump = np.sin(2 * np.pi * f * tt) * np.exp(-tt / rng.uniform(0.01, 0.035)) * rng.uniform(0.2, 0.8)
        thump += rng.normal(0, 0.2, n) * np.exp(-tt / 0.004)
        at = int(t * SR)
        x[at:at + n] += thump
        t += rng.uniform(0.3, 0.9)
    return reverb(x, 0.35, 0.3, rng)


def metronome(rng, seconds, bpm=112, start=0.5, accent_every=4, level=1.0):
    """Il clic dell'app: un breve suono a onda quadra, più acuto sul primo tempo. Restituisce anche i clic."""
    x = np.zeros(int(seconds * SR))
    beat = 60 / bpm
    i = 0
    t = start
    clicks = []
    while t < seconds - 0.3:
        f = 1568 if i % accent_every == 0 else 1046
        n = int(0.07 * SR)
        tt = np.arange(n) / SR
        env = np.minimum(1, tt / 0.002) * np.exp(-tt / 0.012)
        x[int(t * SR):int(t * SR) + n] += signal.square(2 * np.pi * f * tt) * env * (0.25 if i % accent_every == 0 else 0.15) * level
        clicks.append({"t": round(t, 4), "f": f})
        t += beat
        i += 1
    return reverb(x, 0.4, 0.3, rng), clicks


VOWELS = [(800, 1200, 2500), (300, 2300, 3000), (350, 800, 2300), (500, 1900, 2600), (500, 900, 2400)]


def speech(rng, seconds, low=95, high=260):
    """Qualcosa che somiglia a una voce che parla: impulsi con altezza che scivola, formanti, consonanti."""
    x = np.zeros(int(seconds * SR))
    t = 0.4
    f0 = rng.uniform(low, high)
    while t < seconds - 0.6:
        n = int(rng.uniform(0.12, 0.32) * SR)
        f1 = float(np.clip(f0 * rng.uniform(0.8, 1.25), low, high))
        freq = np.linspace(f0, f1, n) * (1 + 0.01 * np.sin(2 * np.pi * 5 * np.arange(n) / SR))
        phase = np.cumsum(2 * np.pi * freq / SR)
        # Sorgente ricca di armoniche (dente di sega addolcito), come le corde vocali.
        src = signal.sawtooth(phase) + 0.03 * rng.normal(0, 1, n)
        y = np.zeros(n)
        for fc, bw, g in zip(VOWELS[int(rng.integers(len(VOWELS)))], (90, 120, 160), (1.0, 0.6, 0.3)):
            r = np.exp(-np.pi * bw / SR)
            a = [1, -2 * r * np.cos(2 * np.pi * fc / SR), r * r]
            y += g * signal.lfilter([1 - r], a, src)
        y *= np.hanning(n) ** 0.5 * rng.uniform(0.15, 0.5)
        at = int(t * SR)
        x[at:at + n] += y[: len(x) - at]
        if rng.random() < 0.5:
            m = int(rng.uniform(0.03, 0.08) * SR)
            cons = signal.lfilter(*signal.butter(2, 3000 / (SR / 2), "high"), rng.normal(0, 1, m)) * np.hanning(m) * 0.15
            x[at - m:at] += cons[: m]
        f0 = f1
        t += n / SR + (rng.uniform(0.02, 0.12) if rng.random() < 0.75 else rng.uniform(0.3, 0.8))
    return reverb(x, 0.4, 0.3, rng)


def swells(rng, seconds):
    """Rumori che crescono piano: una pagina girata, una sedia, il traffico."""
    x = pink(int(seconds * SR), rng) * db(-50)
    t = 1.0
    while t < seconds - 1.5:
        n = int(rng.uniform(0.3, 1.0) * SR)
        band = signal.lfilter(*signal.butter(2, [rng.uniform(200, 800) / (SR / 2), rng.uniform(1500, 5000) / (SR / 2)], "band"), rng.normal(0, 1, n))
        x[int(t * SR):int(t * SR) + n] += band * np.hanning(n) * rng.uniform(0.05, 0.3)
        t += rng.uniform(0.8, 2.0)
    return x


# ---------------------------------------------------------------- tutto insieme

def main(pieces_file, out, quick):
    rng = np.random.default_rng(20261226)
    pieces = json.loads(Path(pieces_file).read_text())
    w = Writer(out)
    instruments = [Salamander()]
    try:
        instruments += [SoundFont(0), SoundFont(1)]
    except Exception as err:  # manca tinysoundfont o il banco di suoni
        print("Secondo pianoforte non disponibile:", err)
    instruments.append(Additive(rng))
    conditions = ["clean", "room", "phone", "far", "flat"]

    for ins in instruments:
        for cond in conditions:
            tag = f"{ins.name}-{cond}"
            # 1. Note singole, tutta la zona usata davvero (Do2–Do7) e, a parte, i bassi profondi.
            notes, seconds = singles(rng, 36, 96)
            w.save(f"single-{tag}", f"1 singole {cond}", "blind", apply(ins.render(notes, seconds), cond, rng), retime(notes, cond))
            w.save(f"singlehint-{tag}", f"1 singole attese {cond}", "wait", f"single-{tag}", stepped(retime(notes, cond)), steps=[[n["midi"]] for n in notes])
            if cond in ("clean", "room", "phone"):
                notes, seconds = singles(rng, 24, 35, spacing=1.2, dur=0.8)
                w.save(f"low-{tag}", f"1b bassi profondi {cond}", "blind", apply(ins.render(notes, seconds), cond, rng), retime(notes, cond))
                w.save(f"lowhint-{tag}", f"1b bassi profondi attesi {cond}", "wait", f"low-{tag}", stepped(retime(notes, cond)), steps=[[n["midi"]] for n in notes])
                notes, seconds = singles(rng, 97, 108, spacing=0.7, dur=0.4)
                w.save(f"high-{tag}", f"1c acuti estremi {cond}", "blind", apply(ins.render(notes, seconds), cond, rng), retime(notes, cond))
                w.save(f"highhint-{tag}", f"1c acuti estremi attesi {cond}", "wait", f"high-{tag}", stepped(retime(notes, cond)), steps=[[n["midi"]] for n in notes])
            # 2. Melodie legate, lente e veloci.
            for gap in (0.45, 0.25, 0.15):
                notes, seconds = melody(rng, 40, 48, 84, gap, 1.05)
                w.save(f"melody{int(gap * 100)}-{tag}", f"2 melodie legate {cond}", "blind", apply(ins.render(notes, seconds), cond, rng), retime(notes, cond))
            # 3. Accordi: al buio e con le note attese.
            notes, steps, seconds = chords(rng, 24, 43, 84)
            w.save(f"chordblind-{tag}", f"3 accordi al buio {cond}", "blind", apply(ins.render(notes, seconds), cond, rng), retime(notes, cond))
            w.save(f"chord-{tag}", f"4 accordi attesi {cond}", "wait", f"chordblind-{tag}", retime(notes, cond), steps=steps)
            # 4. Note ribattute.
            notes, steps, seconds = repeats(rng, 48, 84)
            w.save(f"repeat-{tag}", f"5 ribattute {cond}", "wait", apply(ins.render(notes, seconds), cond, rng), retime(notes, cond), steps=steps)

    # 5. I brani dell'app, suonati per intero.
    chosen = pieces if not quick else pieces[::3]
    for ins in instruments[:2]:
        for cond in ("clean", "room", "phone", "far"):
            for p in chosen:
                pid = p["id"].split("/")[-1]
                notes, steps, beats, seconds = perform(p, rng)
                w.save(f"piece-{pid}-{ins.name}-{cond}", f"6 brani {cond}", "wait", apply(ins.render(notes, seconds), cond, rng), notes, steps=steps)
                if cond in ("room", "phone"):
                    w.save(f"timed-{pid}-{ins.name}-{cond}", f"8 a tempo {cond}", "timed", f"piece-{pid}-{ins.name}-{cond}", notes, steps=steps, beats=beats, bpm=p["bpm"])
                if cond == "room":
                    # Lo stesso brano con il metronomo dell'app che esce dagli altoparlanti: l'app sa quando e che cosa suona.
                    first = min(n["t"] for n in notes)
                    click, clicks = metronome(rng, seconds + 1, bpm=p["bpm"], start=first, level=0.8)
                    dry = ins.render(notes, seconds)
                    mixed = apply(dry, cond, rng)
                    mixed[: len(click)] += click[: len(mixed)]
                    w.save(f"click-{pid}-{ins.name}-{cond}", "8b a tempo con il metronomo", "timed", mixed, notes, steps=steps, beats=beats, bpm=p["bpm"], clicks=clicks)
                if cond in ("room", "phone") and ins.name == "sal":
                    notes, steps, beats, seconds = perform(p, rng, wrong=0.18)
                    w.save(f"wrong-{pid}-{ins.name}-{cond}", f"7 brani con errori {cond}", "wait", apply(ins.render(notes, seconds), cond, rng), notes, steps=steps)

    # 5b. Lo stesso pianoforte, ma molto calante: il riconoscitore deve accorgersene da solo.
    for p in chosen[:8]:
        pid = p["id"].split("/")[-1]
        for cond in ("flat", "veryflat"):
            notes, steps, beats, seconds = perform(p, rng)
            w.save(f"tuned-{pid}-{cond}", f"6b brani, pianoforte calante ({cond})", "wait", apply(instruments[0].render(notes, seconds), cond, rng), retime(notes, cond), steps=steps)

    # 6. Solo ritmo: conta ogni attacco.
    for ins in instruments[:2]:
        notes, seconds = melody(rng, 40, 60, 76, 0.4, 0.5)
        w.save(f"any-{ins.name}", "9 solo ritmo", "any", apply(ins.render(notes, seconds), "room", rng), notes)

    # 7. Disturbi senza pianoforte: ogni nota sentita è un falso allarme.
    noises = {
        "silenzio": lambda: pink(SR * 30, rng) * db(-52),
        "mani": lambda: claps(rng, 40),
        "colpi": lambda: knocks(rng, 40),
        "metronomo": lambda: metronome(rng, 40)[0],
        "voce": lambda: speech(rng, 60),
        "voce-acuta": lambda: speech(rng, 60, 180, 420),
        "fruscii": lambda: swells(rng, 40),
    }
    for name, make in noises.items():
        audio = make()
        audio = audio + pink(len(audio), rng) * db(-56)
        w.save(f"noise-{name}", "A disturbi al buio", "noise", audio, [])
        w.save(f"noisehint-{name}", "B disturbi con note attese", "noise", f"noise-{name}", [], hints=[60, 64, 67])
        w.save(f"noisehint1-{name}", "B disturbi con note attese", "noise", f"noise-{name}", [], hints=[62])
    # Il metronomo dell'app, questa volta annunciato: le sue righe non devono contare.
    audio, clicks = metronome(rng, 40)
    audio = audio + pink(len(audio), rng) * db(-56)
    w.save("noise-metronomo-noto", "A disturbi al buio", "noise", audio, [], clicks=clicks)
    w.save("noisehint-metronomo-noto", "B disturbi con note attese", "noise", "noise-metronomo-noto", [], hints=[60, 72, 84], clicks=clicks)

    # (c) Altre frequenze di campionamento: 48 kHz (la più comune), 22,05 e 16 kHz (cuffie Bluetooth).
    for p in chosen[:6]:
        pid = p["id"].split("/")[-1]
        notes, steps, beats, seconds = perform(p, rng)
        audio = apply(instruments[0].render(notes, seconds), "room", rng)
        for rate in (48000, 22050, 16000):
            y = signal.resample_poly(audio, rate // 50, SR // 50) if rate != 48000 else signal.resample_poly(audio, 160, 147)
            w.save(f"rate{rate}-{pid}", f"C altra frequenza {rate}", "wait", y, notes, steps=steps, sr=rate)

    print(f"{w.count} casi, {w.seconds / 60:.1f} minuti di audio in {out}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 2:
        sys.exit(__doc__)
    main(args[0], args[1], "--quick" in sys.argv)
