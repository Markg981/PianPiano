"""Dall'audio alle note. Tutto in locale: il file non lascia il computer.

Due percorsi:
- "piano": registrazione di solo pianoforte. Transkun riconosce ogni nota suonata.
- "song":  canzone con voce e strumenti. Si separa la voce, che diventa la melodia; dal resto
           si ricavano gli accordi. L'arrangiamento per le due mani lo fa PianPiano.
"""
import hashlib
import json
import os
import subprocess
import tempfile
import urllib.request
import warnings
from importlib import resources
from pathlib import Path

import numpy as np

warnings.filterwarnings("ignore")

RATE = 44100
MAX_SECONDS = 600
MODEL_DIR = Path(os.environ.get("PIANPIANO_MODELS", Path(__file__).parent / "models"))
SEPARATOR = {
    "file": "UVR_MDXNET_9482.onnx",
    "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/UVR_MDXNET_9482.onnx",
    "sha256": "9d78f8566fa8198065214ab628be1de966a500c57786695aa4b13e2b27a7727d",
}


class AudioError(Exception):
    """Errore da mostrare all'utente così com'è."""


class Cancelled(Exception):
    pass


# ---------------------------------------------------------------- lettura

def decode(data: bytes) -> np.ndarray:
    """Qualunque formato letto da ffmpeg (MP3, WAV, M4A, FLAC, OGG…) → stereo float32 a 44,1 kHz."""
    import imageio_ffmpeg

    # Su file e non via pipe: gli M4A hanno spesso l'indice in fondo.
    handle, path = tempfile.mkstemp(suffix=".audio")
    try:
        with os.fdopen(handle, "wb") as f:
            f.write(data)
        run = subprocess.run(
            [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-nostdin", "-protocol_whitelist", "file,pipe",
             "-i", path, "-map", "0:a:0", "-t", str(MAX_SECONDS + 1), "-ac", "2", "-ar", str(RATE), "-f", "f32le", "pipe:1"],
            capture_output=True, timeout=180,
        )
    except subprocess.TimeoutExpired:
        raise AudioError("La lettura del file audio ha richiesto troppo tempo.") from None
    finally:
        os.unlink(path)
    y = np.frombuffer(run.stdout, dtype="<f4").reshape(-1, 2)
    if len(y) < RATE:
        raise AudioError("Il file non contiene audio leggibile, oppure dura meno di un secondo.")
    if len(y) > MAX_SECONDS * RATE:
        raise AudioError(f"Il brano dura più di {MAX_SECONDS // 60} minuti: taglialo e riprova.")
    y = np.nan_to_num(y)
    peak = float(np.abs(y).max())
    if peak < 1e-3:
        raise AudioError("Il file è silenzioso.")
    return (y / peak * 0.95).astype(np.float32)


def chunks(length, size, margin):
    """Finestre (inizio, fine, inizio utile, fine utile) in campioni."""
    start = 0
    while start < length:
        end = min(length, start + size)
        # Un avanzo cortissimo si unisce all'ultima finestra.
        if length - end < margin * 2:
            end = length
        yield max(0, start - margin), min(length, end + margin), start, end
        start = end


# ---------------------------------------------------------------- pianoforte solo

_piano = None


def piano_model():
    global _piano
    if _piano is None:
        import torch
        from transkun.ModelTransformer import TransKun

        root = resources.files("transkun") / "pretrained"
        conf = TransKun.Config()
        for key, value in json.loads((root / "2.0.conf").read_text())["Model"]["config"].items():
            setattr(conf, key, value)
        device = "cuda" if torch.cuda.is_available() else "cpu"
        model = TransKun(conf=conf).to(device)
        saved = torch.load(str(root / "2.0.pt"), map_location=device)
        model.load_state_dict(saved.get("best_state_dict", saved.get("state_dict")), strict=False)
        model.eval()
        _piano = (model, device)
    return _piano


def piano_notes(y, progress):
    import torch

    model, device = piano_model()
    notes = []
    windows = list(chunks(len(y), 40 * RATE, 4 * RATE))
    for k, (a, b, lo, hi) in enumerate(windows):
        progress(k / len(windows))
        with torch.inference_mode():
            found = model.transcribe(torch.from_numpy(y[a:b].copy()).to(device), discardSecondHalf=False)
        for n in found:
            start = n.start + a / RATE
            # I numeri negativi sono i pedali.
            if 21 <= n.pitch <= 108 and lo / RATE <= start < hi / RATE:
                notes.append([start, max(n.end + a / RATE, start + 0.03), int(n.pitch), int(n.velocity)])
    # Fruscii scambiati per note: brevissimi e molto deboli.
    return sorted(n for n in notes if not (n[1] - n[0] < 0.045 and n[3] < 25))


# ---------------------------------------------------------------- canzoni

def fetch_model(spec, progress):
    path = MODEL_DIR / spec["file"]
    if path.exists():
        return path
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(".partial")
    digest = hashlib.sha256()
    try:
        with urllib.request.urlopen(spec["url"], timeout=60) as r, open(partial, "wb") as f:
            total = int(r.headers.get("Content-Length") or 0)
            done = 0
            while block := r.read(1 << 18):
                f.write(block)
                digest.update(block)
                done += len(block)
                if total:
                    progress(done / total)
    except OSError as err:
        partial.unlink(missing_ok=True)
        raise AudioError(f"Non riesco a scaricare il modello che separa la voce (serve internet solo la prima volta): {err}") from None
    if digest.hexdigest() != spec["sha256"]:
        partial.unlink(missing_ok=True)
        raise AudioError("Il modello scaricato non corrisponde a quello atteso: riprova più tardi.")
    partial.replace(path)
    return path


def separate(y, model_path, progress):
    """Voce e accompagnamento. A finestre, perché un brano intero richiederebbe troppa memoria."""
    import sherpa_onnx as so

    engine = so.OfflineSourceSeparation(so.OfflineSourceSeparationConfig(
        model=so.OfflineSourceSeparationModelConfig(
            uvr=so.OfflineSourceSeparationUvrModelConfig(model=str(model_path)),
            num_threads=max(1, (os.cpu_count() or 2) - 1),
        )))
    voice = np.zeros_like(y)
    windows = list(chunks(len(y), 30 * RATE, RATE))
    for k, (a, b, lo, hi) in enumerate(windows):
        progress(k / len(windows))
        out = engine.process(sample_rate=RATE, samples=np.ascontiguousarray(y[a:b].T))
        stem = np.asarray(out.stems[0].data).T
        part = stem[lo - a:hi - a]
        voice[lo:lo + len(part)] = part
    return voice, y - voice


_pitch = None


def melodic_notes(mono22, low, high, progress=lambda _: None):
    """Basic Pitch (Spotify) tramite ONNX. Restituisce [inizio, fine, midi, forza 0–1]."""
    global _pitch
    import logging

    import onnxruntime as ort

    # All'avvio Basic Pitch elenca i motori che non trova: qui si usa solo ONNX.
    logging.disable(logging.WARNING)
    try:
        from basic_pitch import note_creation as nc
    finally:
        logging.disable(logging.NOTSET)

    if _pitch is None:
        path = resources.files("basic_pitch") / "saved_models" / "icassp_2022" / "nmp.onnx"
        _pitch = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    size, overlap = 43844, 30 * 256
    hop = size - overlap
    padded = np.concatenate([np.zeros(overlap // 2, np.float32), mono22.astype(np.float32)])
    parts = {"note": [], "onset": [], "contour": []}
    names = {"StatefulPartitionedCall:1": "note", "StatefulPartitionedCall:2": "onset", "StatefulPartitionedCall:0": "contour"}
    inp = _pitch.get_inputs()[0].name
    starts = range(0, len(padded), hop)
    for k, s in enumerate(starts):
        if k % 16 == 0:
            progress(k / len(starts))
        w = padded[s:s + size]
        w = np.pad(w, (0, size - len(w)))
        for name, value in zip(names, _pitch.run(list(names), {inp: w[None, :, None]})):
            parts[names[name]].append(value[0][15:-15])
    frames = int(np.floor(len(mono22) * (86 / 22050)))
    out = {k: np.concatenate(v)[:frames] for k, v in parts.items()}
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    _, events = nc.model_output_to_notes(
        out, onset_thresh=0.5, frame_thresh=0.3, min_note_len=10, min_freq=hz(low), max_freq=hz(high),
        multiple_pitch_bends=False, melodia_trick=True)
    return sorted([float(s), float(e), int(p), float(a)] for s, e, p, a, _ in events)


def single_line(notes, prefer_high=False):
    """Una nota per volta: a parità di momento vince la più forte (o la più acuta), senza buchi artificiali."""
    if not notes:
        return []
    step = 0.02
    total = int(max(n[1] for n in notes) / step) + 2
    owner = np.full(total, -1)
    best = np.full(total, -np.inf)
    typical = float(np.median([n[2] for n in notes]))
    for i, (s, e, p, a) in enumerate(notes):
        # Armoniche e ottave sbagliate stanno lontane dal registro abituale della voce.
        rank = p / 24 + a if prefer_high else a - max(0, abs(p - typical) - 7) * 0.05
        lo, hi = int(s / step), max(int(e / step), int(s / step) + 1)
        win = rank > best[lo:hi]
        best[lo:hi][win] = rank
        owner[lo:hi][win] = i
    line = []
    t = 0
    while t < total:
        i = owner[t]
        end = t
        while end < total and owner[end] == i:
            end += 1
        if i >= 0 and (end - t) * step >= 0.07:
            s, _, p, a = notes[i]
            begin = s if abs(t * step - s) <= step else t * step
            if line and line[-1][2] == p and begin - line[-1][1] < 0.03 and begin != s:
                line[-1][1] = end * step
            else:
                line.append([begin, end * step, p, int(30 + 90 * min(1.0, a))])
        t = end
    return line


CHORDS = [(root, kind) for kind in ("maj", "min") for root in range(12)]


def chords(accompaniment22, beats):
    """Accordo maggiore o minore più probabile per ogni battito (croma + basso, Viterbi)."""
    import librosa

    hop = 512
    harmonic = librosa.effects.harmonic(accompaniment22, margin=2)
    cqt = np.abs(librosa.cqt(harmonic, sr=22050, hop_length=hop, fmin=librosa.note_to_hz("C1"), n_bins=84))
    pitch_class = lambda c: np.stack([c[p::12].sum(axis=0) for p in range(12)])
    mid, bass = pitch_class(np.log1p(cqt[24:])), pitch_class(cqt[:28])
    edges = librosa.time_to_frames(beats, sr=22050, hop_length=hop)
    templates = np.zeros((24, 12))
    for k, (root, kind) in enumerate(CHORDS):
        for degree, w in ((0, 1.0), (3 if kind == "min" else 4, 0.9), (7, 0.8)):
            templates[k, (root + degree) % 12] = w
    templates -= templates.mean(axis=1, keepdims=True)
    templates /= np.linalg.norm(templates, axis=1, keepdims=True)
    emit, loud = [], []
    for a, b in zip(edges[:-1], edges[1:]):
        a = int(np.clip(a, 0, mid.shape[1] - 1))
        b = int(np.clip(b, a + 1, mid.shape[1]))
        v = np.median(mid[:, a:b], axis=1)
        loud.append(float(cqt[:, a:b].mean()))
        v = v - v.mean()
        score = templates @ (v / (np.linalg.norm(v) + 1e-9))
        low = bass[:, a:b].mean(axis=1)
        low = low / (low.max() + 1e-9)
        emit.append(score * 5 + np.array([low[root] + 0.35 * low[(root + 7) % 12] for root, _ in CHORDS]))
    emit = np.array(emit)
    if not len(emit):
        return []
    # Gli accordi estranei alla tonalità sono possibili ma più rari: quasi sempre è una terza letta male.
    share = np.array([emit[:, k].clip(0).mean() for k in range(24)])
    keys = [[(t + d) % 12 for d in (0, 5, 7)] + [12 + (t + d) % 12 for d in (2, 4, 9)] for t in range(12)]
    inside = max(keys, key=lambda k: share[k].sum())
    emit[:, inside] += 0.7
    change = 1.6
    cost = emit[0].copy()
    back = np.zeros(emit.shape, int)
    for t in range(1, len(emit)):
        jump = int(cost.argmax())
        stay = cost >= cost[jump] - change
        back[t] = np.where(stay, np.arange(24), jump)
        cost = np.where(stay, cost, cost[jump] - change) + emit[t]
    path = [int(cost.argmax())]
    for t in range(len(emit) - 1, 0, -1):
        path.append(int(back[t][path[-1]]))
    path.reverse()
    quiet = 0.08 * float(np.percentile(loud, 90))
    out = []
    for i, k in enumerate(path):
        name = None if loud[i] < quiet else CHORDS[k]
        if out and out[-1][2] == name:
            out[-1][1] = i + 1
        else:
            out.append([i, i + 1, name])
    return [{"start": round(float(beats[a]), 3), "end": round(float(beats[b]), 3), "root": n[0], "minor": n[1] == "min"}
            for a, b, n in out if n]


# ---------------------------------------------------------------- battito

def track_beats(envelope, fps, seconds):
    """Battiti in secondi, estesi a tutto il brano."""
    import librosa

    if envelope.max() <= 0:
        return list(np.arange(0, seconds + 0.5, 0.5))
    tempo = float(np.atleast_1d(librosa.feature.tempo(
        onset_envelope=envelope, sr=fps, hop_length=1, start_bpm=100, std_bpm=0.8, ac_size=8))[0])
    while tempo > 160:
        tempo /= 2
    while tempo < 55:
        tempo *= 2
    _, frames = librosa.beat.beat_track(
        onset_envelope=envelope, sr=fps, hop_length=1, bpm=tempo, tightness=120, trim=False, units="frames")
    beats = [float(f) / fps for f in frames]
    if len(beats) < 4:
        beats = list(np.arange(0, seconds, 60 / tempo))
    first, last = float(np.median(np.diff(beats[:9]))), float(np.median(np.diff(beats[-9:])))
    while beats[0] > 0.05:
        beats.insert(0, beats[0] - first)
    while beats[-1] < seconds:
        beats.append(beats[-1] + last)
    return beats


def meter(weights):
    """(battiti per battuta, primo battito forte) dai pesi di ogni battito."""
    w = np.asarray(weights, float)
    if len(w) < 12 or w.std() < 1e-9:
        return 4, 0, 0.0
    w = (w - w.mean()) / w.std()
    contrast = {}
    for m in (4, 3):
        means = [w[p::m].mean() for p in range(m)]
        p = int(np.argmax(means))
        contrast[m] = (means[p] - np.mean([x for i, x in enumerate(means) if i != p]), p)
    m = 3 if contrast[3][0] > contrast[4][0] * 1.25 and contrast[3][0] > 0.35 else 4
    return m, contrast[m][1], contrast[m][0]


def settle(beats, weigh):
    """Battito e metro definitivi: se a velocità doppia emerge un 3/4 netto, il battito trovato era la metà."""
    m, first, strength = meter(weigh(beats))
    if 60 / float(np.median(np.diff(beats))) <= 95:
        double = sorted(beats + [(a + b) / 2 for a, b in zip(beats[:-1], beats[1:])])
        m2, first2, strength2 = meter(weigh(double))
        if m2 == 3 and strength2 > 0.9 and strength2 > strength:
            return double, m2, first2
    return beats, m, first


def bass_limit(notes):
    """Sotto questa altezza una nota conta come basso: dipende dal registro del brano."""
    return min(60, max(48, float(np.percentile([n[2] for n in notes], 30))))


def note_envelope(notes, seconds, fps=100):
    env = np.zeros(int(seconds * fps) + fps)
    low = bass_limit(notes)
    for start, _, pitch, velocity in notes:
        env[int(round(start * fps))] += (velocity / 127) ** 1.5 * (1.4 if pitch < low else 1.0)
    kernel = np.exp(-0.5 * (np.arange(-4, 5) / 1.5) ** 2)
    return np.convolve(np.sqrt(env), kernel, "same")


def near(beats, notes, value):
    """Somma di value(nota) per le note che attaccano vicino a ogni battito."""
    out = np.zeros(len(beats))
    b = np.asarray(beats)
    for n in notes:
        i = int(np.argmin(np.abs(b - n[0])))
        if abs(b[i] - n[0]) < 0.07:
            out[i] += value(n)
    return out


# ---------------------------------------------------------------- tutto insieme

def analyse(data: bytes, mode: str, report):
    """report(testo, frazione 0–1) può sollevare Cancelled."""
    import librosa

    report("Leggo il file", 0.0)
    y = decode(data)
    seconds = len(y) / RATE
    span = lambda text, a, b: (lambda f: report(text, a + (b - a) * f))

    if mode == "piano":
        report("Carico il modello del pianoforte", 0.03)
        notes = piano_notes(y, span("Riconosco le note", 0.08, 0.92))
        if len(notes) < 4:
            raise AudioError("Non ho riconosciuto note di pianoforte in questo file.")
        report("Cerco il battito", 0.94)
        beats = track_beats(note_envelope(notes, seconds), 100, seconds)
        low = bass_limit(notes)
        force = lambda n: (n[3] / 127) * (2.5 if n[2] < low else 0.5) * min(1.5, n[1] - n[0] + 0.3)
        beats, beats_per_bar, first = settle(beats, lambda b: near(b, notes, force))
        chord_list, source = [], "piano"
    else:
        model = fetch_model(SEPARATOR, span("Scarico il modello che separa la voce (solo la prima volta)", 0.02, 0.1))
        voice, rest = separate(y, model, span("Separo la voce dagli strumenti", 0.1, 0.72))
        to22 = lambda a: librosa.resample(a.mean(axis=1), orig_sr=RATE, target_sr=22050)
        voice22, rest22 = to22(voice), to22(rest)
        full22 = voice22 + rest22
        report("Cerco il battito", 0.74)
        env = librosa.onset.onset_strength(y=full22, sr=22050, hop_length=256, aggregate=np.median)
        thump = librosa.onset.onset_strength(y=rest22, sr=22050, hop_length=256, fmax=200, n_mels=16)
        def weigh(b):
            i = np.clip((np.asarray(b) * 22050 / 256).astype(int), 1, len(thump) - 2)
            return np.maximum(thump[i], np.maximum(thump[i - 1], thump[i + 1])) / (thump.max() + 1e-9)
        beats, beats_per_bar, first = settle(track_beats(env, 22050 / 256, seconds), weigh)
        report("Riconosco gli accordi", 0.78)
        chord_list = chords(rest22, beats)
        frame = lambda a: librosa.feature.rms(y=a, frame_length=4096, hop_length=2048)[0]
        sung = float(np.mean(frame(voice22) > 0.25 * np.percentile(frame(full22), 90)))
        if sung >= 0.12:
            found = melodic_notes(voice22, 43, 88, span("Trascrivo la melodia cantata", 0.84, 0.98))
            # Residui degli strumenti nei punti in cui nessuno canta.
            level = frame(voice22)
            floor = 0.2 * float(np.percentile(level, 90))
            singing = lambda n: level[int(n[0] * 22050 / 2048):int(n[1] * 22050 / 2048) + 1].max(initial=0) > floor
            notes = single_line([n for n in found if singing(n)])
            source = "voice"
        else:
            notes = single_line(melodic_notes(full22, 58, 96, span("Trascrivo la melodia", 0.84, 0.98)), prefer_high=True)
            source = "instrument"
        if len(notes) < 4 and not chord_list:
            raise AudioError("Non ho riconosciuto una melodia né degli accordi in questo file.")
        if chord_list:
            # Gli accordi cambiano quasi sempre sul primo battito: decide la maggioranza.
            index = {round(float(b), 3): i for i, b in enumerate(beats)}
            votes = np.bincount([index[c["start"]] % beats_per_bar for c in chord_list if c["start"] in index],
                                minlength=beats_per_bar)
            if len(chord_list) >= 6 and votes.max() >= 0.5 * votes.sum():
                first = int(votes.argmax())
    report("Finito", 1.0)
    return {
        "version": 1,
        "mode": mode,
        "seconds": round(seconds, 2),
        "melodyFrom": source,
        "notes": [[round(float(s), 3), round(float(e), 3), int(p), int(v)] for s, e, p, v in notes],
        "chords": chord_list,
        "beats": [round(float(b), 3) for b in beats],
        "beatsPerBar": beats_per_bar,
        "firstDownbeat": first,
    }
