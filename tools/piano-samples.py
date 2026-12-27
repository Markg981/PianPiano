"""Prepara i campioni di pianoforte usati dall'app.

Parte dai file FLAC del Salamander Grand Piano V3 di Alexander Holm (licenza CC BY 3.0,
https://github.com/sfzinstruments/SalamanderGrandPiano) e scrive in src/assets/piano due serie
di MP3: «soft» (strato 5, tocco leggero) e «loud» (strato 12, tocco deciso), una nota ogni terza
minore da La0 a Do8. Ogni file viene ripulito dal silenzio iniziale, accorciato con una
dissolvenza, portato allo stesso picco, reso mono e chiamato con il numero MIDI della nota.

Uso:  python tools/piano-samples.py CARTELLA_CON_I_FLAC      (serve ffmpeg)
"""
import re
import subprocess
import sys
from pathlib import Path

NAMES = {"C": 0, "D#": 3, "F#": 6, "A": 9}
LAYERS = {"soft": 5, "loud": 12}
OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "piano"
START = "silenceremove=start_periods=1:start_threshold=-58dB:start_silence=0.003"


def midi_of(name: str) -> int:
    letter, octave = re.fullmatch(r"([A-G]#?)(\d)", name).groups()
    return 12 * (int(octave) + 1) + NAMES[letter]


def seconds(midi: int) -> float:
    """I bassi risuonano a lungo, gli acuti si spengono presto."""
    if midi < 48:
        return 7.0
    if midi < 72:
        return 6.0
    if midi < 84:
        return 5.0
    if midi < 96:
        return 3.5
    return 2.5


def run(args: list[str]) -> str:
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-y", *args], capture_output=True, text=True, check=True).stderr


def main(source: Path) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    notes = [f"{n}{o}" for o in range(0, 9) for n in NAMES if 21 <= midi_of(f"{n}{o}") <= 108]
    for layer, number in LAYERS.items():
        for note in notes:
            midi, src = midi_of(note), source / f"{note}v{number}.flac"
            dur = seconds(midi)
            fade = min(2.5, dur * 0.4)
            shape = f"{START},atrim=0:{dur},afade=t=out:st={dur - fade}:d={fade}"
            peak = float(re.search(r"max_volume: (-?[\d.]+) dB", run(["-i", str(src), "-af", f"{shape},volumedetect", "-f", "null", "-"])).group(1))
            run(["-i", str(src), "-af", f"{shape},volume={-3.0 - peak:.2f}dB", "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", str(OUT / f"{layer}-{midi:03d}.mp3")])
            print(f"{layer}-{midi:03d}.mp3  {note:>3}  {dur:.1f} s  picco {peak:+.1f} dB")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
