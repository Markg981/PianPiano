/**
 * Spettro di ampiezza di un blocco di campioni reali, per l'ascolto dal microfono.
 *
 * È una trasformata di Fourier veloce a radice 2 scritta apposta: nessuna dipendenza e nessuna
 * allocazione a ogni chiamata. Il segnale è reale, quindi basta una trasformata complessa lunga la
 * metà (campioni pari nella parte reale, dispari in quella immaginaria) seguita da una ricombinazione.
 */
export class Fft {
  /** Lunghezza del blocco: lo spettro ha `size / 2` righe. */
  readonly size: number;
  private readonly half: number;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly rev: Uint32Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  /** Rotazioni e^(−2πik/size) per ricombinare le due metà. */
  private readonly turnCos: Float64Array;
  private readonly turnSin: Float64Array;
  /** Finestre di Hann per le lunghezze usate (≤ size): il resto del blocco è riempito di zeri. */
  private readonly windows = new Map<number, { w: Float64Array; norm: number }>();

  constructor(size: number) {
    if (size < 16 || (size & (size - 1)) !== 0) throw new Error('La dimensione della FFT deve essere una potenza di 2');
    this.size = size;
    const m = size >> 1;
    this.half = m;
    this.cos = new Float64Array(m >> 1);
    this.sin = new Float64Array(m >> 1);
    for (let i = 0; i < m >> 1; i++) {
      const a = (-2 * Math.PI * i) / m;
      this.cos[i] = Math.cos(a);
      this.sin[i] = Math.sin(a);
    }
    this.rev = new Uint32Array(m);
    let bits = 0;
    while (1 << bits < m) bits++;
    for (let i = 0; i < m; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.re = new Float64Array(m);
    this.im = new Float64Array(m);
    this.turnCos = new Float64Array(m);
    this.turnSin = new Float64Array(m);
    for (let k = 0; k < m; k++) {
      const a = (-2 * Math.PI * k) / size;
      this.turnCos[k] = Math.cos(a);
      this.turnSin[k] = Math.sin(a);
    }
  }

  private hann(length: number): { w: Float64Array; norm: number } {
    let item = this.windows.get(length);
    if (!item) {
      const w = new Float64Array(length);
      let sum = 0;
      for (let i = 0; i < length; i++) {
        w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length);
        sum += w[i];
      }
      // Diviso per la somma della finestra: una sinusoide piena vale la sua ampiezza.
      item = { w, norm: 2 / sum };
      this.windows.set(length, item);
    }
    return item;
  }

  /**
   * Spettro di ampiezza dei `length` campioni che finiscono a `end` (escluso) in un anello di
   * lunghezza `ring.length`, pesati con una finestra di Hann. Se `length` è minore di `size` il
   * blocco viene completato con zeri: le righe risultano più fitte, non più nitide.
   * `bins` limita le righe calcolate (al massimo `size / 2`).
   */
  magnitudes(ring: Float32Array, end: number, out: Float32Array, length: number = this.size, bins: number = this.half): Float32Array {
    const m = this.half;
    const len = ring.length;
    const { re, im, rev } = this;
    const { w, norm } = this.hann(length);
    let at = (((end - length) % len) + len) % len;
    const pairs = length >> 1;
    for (let i = 0; i < pairs; i++) {
      const r = rev[i];
      re[r] = ring[at] * w[2 * i];
      at++;
      if (at === len) at = 0;
      im[r] = ring[at] * w[2 * i + 1];
      at++;
      if (at === len) at = 0;
    }
    for (let i = pairs; i < m; i++) {
      const r = rev[i];
      re[r] = 0;
      im[r] = 0;
    }
    this.transform();
    const { turnCos, turnSin } = this;
    const mask = m - 1;
    const count = Math.min(bins, m);
    const scale = norm * 0.5;
    for (let k = 0; k < count; k++) {
      const j = (m - k) & mask;
      const ar = re[k];
      const ai = im[k];
      const br = re[j];
      const bi = -im[j];
      // Campioni pari: (A + B) / 2. Campioni dispari: (A − B) / 2i. Il fattore 1/2 sta in `scale`.
      const er = ar + br;
      const ei = ai + bi;
      const or = ai - bi;
      const oi = br - ar;
      const c = turnCos[k];
      const s = turnSin[k];
      const xr = er + c * or - s * oi;
      const xi = ei + c * oi + s * or;
      out[k] = Math.sqrt(xr * xr + xi * xi) * scale;
    }
    return out;
  }

  /** Trasformata complessa di lunghezza `size / 2`, sul posto; i dati sono già in ordine a bit invertiti. */
  private transform(): void {
    const n = this.half;
    const { re, im, cos, sin } = this;
    // I primi due stadi hanno solo rotazioni di 0° e −90°: si fanno senza moltiplicazioni.
    for (let a = 0; a < n; a += 4) {
      const r0 = re[a] + re[a + 1];
      const i0 = im[a] + im[a + 1];
      const r1 = re[a] - re[a + 1];
      const i1 = im[a] - im[a + 1];
      const r2 = re[a + 2] + re[a + 3];
      const i2 = im[a + 2] + im[a + 3];
      const r3 = re[a + 2] - re[a + 3];
      const i3 = im[a + 2] - im[a + 3];
      re[a] = r0 + r2;
      im[a] = i0 + i2;
      re[a + 2] = r0 - r2;
      im[a + 2] = i0 - i2;
      // (x + iy)·(−i) = y − ix
      re[a + 1] = r1 + i3;
      im[a + 1] = i1 - r3;
      re[a + 3] = r1 - i3;
      im[a + 3] = i1 + r3;
    }
    for (let len = 8; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let start = 0; start < n; start += len) {
        for (let j = 0, t = 0; j < half; j++, t += step) {
          const a = start + j;
          const b = a + half;
          const wr = cos[t];
          const wi = sin[t];
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
      }
    }
  }
}
