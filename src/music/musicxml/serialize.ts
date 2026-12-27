import { EPS, TICKS_PER_BEAT, type FormMark, type Measure, type NoteType, type Score, type ScoreNote } from '../model';
import { writtenMarks, writtenScore } from '../form';
import { keyAlterFor } from '../pitch';

/**
 * Serializza il modello normalizzato in MusicXML (score-partwise, una parte, 1–2 pentagrammi).
 *
 * Lo spartito mostrato a schermo viene SEMPRE generato da qui: così spartito, tasti
 * illuminati, anteprima e valutazione usano la stessa versione del brano (anche trasposta).
 *
 * Un brano con ritornelli è tenuto «svolto» nel modello: qui torna com'è scritto, con le
 * stanghette di ritornello, i finali e «D.C. al Fine» (vedi music/form.ts).
 */

const DIVISION_CANDIDATES = [1, 2, 3, 4, 6, 8, 12, 16, 24, 48, 96, 480, TICKS_PER_BEAT];

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function isIntegral(x: number): boolean {
  return Math.abs(x - Math.round(x)) < 1e-4;
}

function pickDivisions(score: Score): number {
  for (const d of DIVISION_CANDIDATES) {
    const ok =
      score.notes.every((n) => isIntegral(n.onset * d) && isIntegral(n.duration * d)) &&
      score.measures.every((m) => isIntegral(m.start * d) && isIntegral(m.length * d));
    if (ok) return d;
  }
  return TICKS_PER_BEAT;
}

const TYPE_BEATS: Array<[NoteType, number]> = [
  ['whole', 4],
  ['half', 2],
  ['quarter', 1],
  ['eighth', 0.5],
  ['16th', 0.25],
  ['32nd', 0.125],
];

/** Figura e punti dedotti dalla durata, quando il file non li dichiara. */
export function typeFromDuration(
  duration: number,
  tuplet?: { actual: number; normal: number },
): { type: NoteType; dots: number } | undefined {
  const d = tuplet ? (duration * tuplet.actual) / tuplet.normal : duration;
  for (const [type, beats] of TYPE_BEATS) {
    if (Math.abs(d - beats) < 1e-4) return { type, dots: 0 };
    if (Math.abs(d - beats * 1.5) < 1e-4) return { type, dots: 1 };
    if (Math.abs(d - beats * 1.75) < 1e-4) return { type, dots: 2 };
  }
  return undefined;
}

function accidentalName(alter: number): string {
  switch (alter) {
    case 1:
      return 'sharp';
    case -1:
      return 'flat';
    case 2:
      return 'double-sharp';
    case -2:
      return 'flat-flat';
    default:
      return 'natural';
  }
}

/** Voce MusicXML: distinta tra i due pentagrammi (1–4 sopra, 5–8 sotto). */
function voiceOut(staff: number, rank: number): number {
  return (staff - 1) * 4 + rank + 1;
}

export function scoreToMusicXml(source: Score): string {
  const marks: FormMark[] = writtenMarks(source);
  const score = writtenScore(source);
  const div = pickDivisions(score);
  const toDiv = (beats: number) => Math.round(beats * div);
  const staffCount = Math.max(1, score.staves.length);
  const out: string[] = [];

  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
  );
  out.push('<score-partwise version="3.1">');
  out.push(`  <work><work-title>${esc(score.title)}</work-title></work>`);
  out.push('  <identification>');
  if (score.composer) out.push(`    <creator type="composer">${esc(score.composer)}</creator>`);
  out.push('    <encoding><software>PianPiano</software></encoding>');
  out.push('  </identification>');
  out.push('  <part-list><score-part id="P1"><part-name>Pianoforte</part-name></score-part></part-list>');
  out.push('  <part id="P1">');

  const slurs = pairedSlurs(score);
  const byMeasure = new Map<number, ScoreNote[]>();
  for (const n of score.notes) {
    const list = byMeasure.get(n.measureIndex);
    if (list) list.push(n);
    else byMeasure.set(n.measureIndex, [n]);
  }

  let prevTime: { beats: number; beatType: number } | undefined;
  for (const measure of score.measures) {
    const nominal = (measure.timeSig.beats * 4) / measure.timeSig.beatType;
    const implicit = measure.length < nominal - EPS && (measure.index === 0 || measure.index < score.measures.length - 1);
    out.push(`    <measure number="${measure.number}"${implicit ? ' implicit="yes"' : ''}>`);
    const mark = marks[measure.index];
    const endingNo = mark?.ending?.join(', ');
    if (mark?.repeatStart || (mark?.ending && mark.endingOpen)) {
      out.push(
        `      <barline location="left">${mark.repeatStart ? '<bar-style>heavy-light</bar-style>' : ''}${
          mark.ending && mark.endingOpen ? `<ending number="${endingNo}" type="start"/>` : ''
        }${mark.repeatStart ? '<repeat direction="forward"/>' : ''}</barline>`,
      );
    }

    const timeChanged =
      !prevTime || prevTime.beats !== measure.timeSig.beats || prevTime.beatType !== measure.timeSig.beatType;
    if (measure.index === 0) {
      out.push('      <attributes>');
      out.push(`        <divisions>${div}</divisions>`);
      out.push(
        `        <key><fifths>${score.key.fifths}</fifths>${score.key.reliable ? `<mode>${score.key.mode}</mode>` : ''}</key>`,
      );
      out.push(
        `        <time><beats>${measure.timeSig.beats}</beats><beat-type>${measure.timeSig.beatType}</beat-type></time>`,
      );
      if (staffCount > 1) out.push(`        <staves>${staffCount}</staves>`);
      for (let s = 1; s <= staffCount; s++) {
        const clef = score.staves.find((st) => st.staff === s)?.clef ?? (s === 1 ? 'treble' : 'bass');
        const num = staffCount > 1 ? ` number="${s}"` : '';
        out.push(
          clef === 'bass'
            ? `        <clef${num}><sign>F</sign><line>4</line></clef>`
            : `        <clef${num}><sign>G</sign><line>2</line></clef>`,
        );
      }
      out.push('      </attributes>');
      // Nei tempi composti (6/8, 9/8, 12/8) il battito è la semiminima col punto: il tempo si scrive così.
      const compound = measure.timeSig.beatType === 8 && measure.timeSig.beats >= 6 && measure.timeSig.beats % 3 === 0;
      const unit = compound
        ? `<beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>${Math.round(score.tempoBpm / 1.5)}</per-minute>`
        : `<beat-unit>quarter</beat-unit><per-minute>${score.tempoBpm}</per-minute>`;
      out.push(
        `      <direction placement="above"><direction-type><metronome>${unit}</metronome></direction-type><staff>1</staff><sound tempo="${score.tempoBpm}"/></direction>`,
      );
    } else if (timeChanged) {
      out.push(
        `      <attributes><time><beats>${measure.timeSig.beats}</beats><beat-type>${measure.timeSig.beatType}</beat-type></time></attributes>`,
      );
    }
    prevTime = measure.timeSig;

    const inMeasure = byMeasure.get(measure.index) ?? [];
    const measureDiv = toDiv(measure.length);
    let pos = 0; // posizione corrente nella battuta, in divisioni

    // Segni di dinamica della battuta, in ordine: si scrivono nella prima voce del primo pentagramma.
    const end = measure.start + measure.length;
    const within = (beat: number) => beat >= measure.start - EPS && beat < end - EPS;
    const directions: Array<{ at: number; xml: string }> = [];
    const direction = (inner: string) =>
      `      <direction placement="below"><direction-type>${inner}</direction-type>${staffCount > 1 ? '<staff>1</staff>' : ''}</direction>`;
    for (const h of score.dynamics?.hairpins ?? []) {
      // La chiusura cade prima dell'eventuale segno successivo nello stesso punto.
      if (h.end > measure.start + EPS && h.end <= end + EPS) directions.push({ at: h.end - 2 * EPS, xml: direction('<wedge type="stop"/>') });
    }
    for (const d of score.dynamics?.marks ?? []) {
      if (within(d.onset)) directions.push({ at: d.onset, xml: direction(`<dynamics><${d.level}/></dynamics>`) });
    }
    for (const h of score.dynamics?.hairpins ?? []) {
      if (within(h.start)) directions.push({ at: h.start + EPS / 2, xml: direction(`<wedge type="${h.kind === 'cresc' ? 'crescendo' : 'diminuendo'}"/>`) });
    }
    directions.sort((a, b) => a.at - b.at);
    const flushDirections = (upTo: number) => {
      while (directions.length && directions[0].at <= upTo + EPS) out.push(directions.shift()!.xml);
    };

    for (let staff = 1; staff <= staffCount; staff++) {
      const staffNotes = inMeasure.filter((n) => n.staff === staff);
      const accidentals = computeAccidentals(staffNotes, score.key.fifths);
      const voices = [...new Set(staffNotes.map((n) => n.voice))].sort((a, b) => a - b);

      if (staffNotes.length === 0) {
        // Battuta vuota su questo pentagramma: pausa di battuta (solo per la grafia).
        if (pos > 0) out.push(`      <backup><duration>${pos}</duration></backup>`);
        out.push(
          `      <note><rest measure="yes"/><duration>${measureDiv}</duration><voice>${voiceOut(staff, 0)}</voice>${
            staffCount > 1 ? `<staff>${staff}</staff>` : ''
          }</note>`,
        );
        pos = measureDiv;
        if (staff === 1) flushDirections(end);
        continue;
      }

      voices.forEach((voice, rank) => {
        if (pos > 0) out.push(`      <backup><duration>${pos}</duration></backup>`);
        pos = 0;
        const voiceNotes = staffNotes
          .filter((n) => n.voice === voice)
          .sort((a, b) => a.onset - b.onset || (a.midi ?? -1) - (b.midi ?? -1));
        const tuplets = tupletEdges(voiceNotes, measure.start);
        const beams = beamEdges(voiceNotes, measure);
        let i = 0;
        while (i < voiceNotes.length) {
          const first = voiceNotes[i];
          const rel = toDiv(first.onset - measure.start);
          if (rel > pos) {
            out.push(`      <forward><duration>${rel - pos}</duration></forward>`);
            pos = rel;
          }
          if (staff === 1 && rank === 0) flushDirections(first.onset);
          let j = i;
          while (j < voiceNotes.length && Math.abs(voiceNotes[j].onset - first.onset) < EPS) {
            out.push(
              noteXml(voiceNotes[j], {
                chord: j > i,
                div,
                voice: voiceOut(staff, rank),
                staff: staffCount > 1 ? staff : undefined,
                accidental: accidentals.get(voiceNotes[j].id),
                wholeMeasureRest:
                  voiceNotes[j].rest && !voiceNotes[j].type && Math.abs(voiceNotes[j].duration - measure.length) < EPS,
                slurStart: slurs.starts.has(voiceNotes[j].id),
                slurStop: slurs.stops.has(voiceNotes[j].id),
                tuplet: j === i ? tuplets.get(first.id) : undefined,
                beam: j === i ? beams.get(first.id) : undefined,
              }),
            );
            j++;
          }
          pos = Math.max(pos, rel + toDiv(first.duration));
          i = j;
        }
        if (staff === 1 && rank === 0) flushDirections(end);
      });
      // Completa la battuta: la lunghezza resta identica quando il file viene riletto.
      if (pos < measureDiv) {
        out.push(`      <forward><duration>${measureDiv - pos}</duration></forward>`);
        pos = measureDiv;
      }
      if (staff === 1) flushDirections(end);
    }
    if (mark?.fine) out.push('      <direction placement="above"><direction-type><words font-style="italic">Fine</words></direction-type><sound fine="yes"/></direction>');
    if (mark?.dacapo) {
      const alFine = marks.some((m) => m.fine);
      out.push(
        `      <direction placement="above"><direction-type><words font-style="italic">${alFine ? 'D.C. al Fine' : 'D.C.'}</words></direction-type><sound dacapo="yes"/></direction>`,
      );
    }
    if (mark?.repeatEnd || (mark?.ending && mark.endingClose)) {
      out.push(
        `      <barline location="right">${mark.repeatEnd ? '<bar-style>light-heavy</bar-style>' : ''}${
          mark.ending && mark.endingClose ? `<ending number="${endingNo}" type="${mark.endingClose}"/>` : ''
        }${mark.repeatEnd ? `<repeat direction="backward"${mark.repeatEnd > 2 ? ` times="${mark.repeatEnd}"` : ''}/>` : ''}</barline>`,
      );
    }
    out.push('    </measure>');
  }

  out.push('  </part>');
  out.push('</score-partwise>');
  return out.join('\n');
}

/**
 * Alterazioni da scrivere davanti alle note di un pentagramma in una battuta, seguendo
 * la regola usuale: un'alterazione vale fino a fine battuta per la stessa altezza scritta.
 */
function computeAccidentals(staffNotes: ScoreNote[], fifths: number): Map<string, string> {
  const result = new Map<string, string>();
  const state = new Map<string, number>();
  const ordered = [...staffNotes].sort((a, b) => a.onset - b.onset || a.voice - b.voice);
  for (const n of ordered) {
    if (n.rest || !n.pitch || n.tieStop) continue;
    const k = `${n.pitch.step}${n.pitch.octave}`;
    const current = state.has(k) ? state.get(k)! : keyAlterFor(n.pitch.step, fifths);
    if (n.pitch.alter !== current) {
      result.set(n.id, accidentalName(n.pitch.alter));
      state.set(k, n.pitch.alter);
    }
  }
  return result;
}

/**
 * Archi di legato da scrivere davvero: solo quelli che hanno sia l'inizio sia la fine tra le
 * note presenti. Un estratto (un loop, una mano sola) può tagliare un arco a metà, e un arco
 * aperto e mai chiuso verrebbe disegnato fino in fondo al rigo.
 */
function pairedSlurs(score: Score): { starts: Set<string>; stops: Set<string> } {
  const starts = new Set<string>();
  const stops = new Set<string>();
  const open = new Map<string, ScoreNote>();
  const ordered = [...score.notes].sort((a, b) => a.onset - b.onset || (a.midi ?? -1) - (b.midi ?? -1));
  for (const n of ordered) {
    if (n.rest) continue;
    const key = `${n.staff}-${n.voice}`;
    const from = open.get(key);
    if (n.slurStop && from && from.id !== n.id) {
      starts.add(from.id);
      stops.add(n.id);
      open.delete(key);
    }
    if (n.slurStart) open.set(key, n);
  }
  return { starts, stops };
}

/**
 * Dove inizia e dove finisce ogni gruppo irregolare di una voce: serve a far disegnare il «3».
 * Un gruppo si chiude quando la sua durata torna su un valore regolare (un ottavo di quarto).
 */
function tupletEdges(voiceNotes: ScoreNote[], measureStart: number): Map<string, 'start' | 'stop'> {
  const edges = new Map<string, 'start' | 'stop'>();
  let open: ScoreNote | null = null;
  let last: ScoreNote | null = null;
  for (const n of voiceNotes) {
    if (last && Math.abs(n.onset - last.onset) < EPS) continue; // note dello stesso accordo
    last = n;
    if (!n.tuplet) {
      open = null;
      continue;
    }
    if (!open) {
      open = n;
      edges.set(n.id, 'start');
    }
    // Il gruppo finisce dove la musica torna su un valore regolare (un ottavo di quarto).
    const eighths = (n.onset + n.duration - measureStart) * 8;
    if (Math.abs(eighths - Math.round(eighths)) < 1e-3) {
      if (open !== n) edges.set(n.id, 'stop');
      else edges.delete(n.id);
      open = null;
    }
  }
  return edges;
}

/**
 * Travature: quali note di una voce stanno sotto la stessa travatura. Si uniscono le note più
 * corte di una semiminima che cadono nello stesso battito (la semiminima col punto nei tempi in
 * ottavi); una pausa o una nota lunga spezzano il gruppo. Nei tempi in due e in quattro quarti
 * quattro crome di fila si uniscono a due battiti per volta, com'è consuetudine.
 */
function beamEdges(voiceNotes: ScoreNote[], measure: Measure): Map<string, 'begin' | 'continue' | 'end'> {
  const edges = new Map<string, 'begin' | 'continue' | 'end'>();
  const { beats, beatType } = measure.timeSig;
  const nominal = (beats * 4) / beatType;
  const unit = beatType === 8 ? 1.5 : beatType === 2 ? 2 : 1;
  // L'anacrusi è allineata alla fine della battuta: i battiti si contano da lì.
  const shift = measure.index === 0 && measure.length < nominal - EPS ? nominal - measure.length : 0;
  const beatOf = (n: ScoreNote) => Math.floor((n.onset - measure.start + shift + 1e-4) / unit);
  const moments: ScoreNote[] = [];
  for (const n of voiceNotes) {
    if (moments.length > 0 && Math.abs(moments[moments.length - 1].onset - n.onset) < EPS) continue;
    moments.push(n);
  }
  const short = (n: ScoreNote) => !n.rest && n.duration < 1 - EPS && !(n.type === 'quarter' || n.type === 'half' || n.type === 'whole');
  let groups: ScoreNote[][] = [];
  let current: ScoreNote[] = [];
  let beat = -1;
  let end = -1;
  const close = () => {
    if (current.length > 0) groups.push(current);
    current = [];
  };
  for (const n of moments) {
    // Uno spazio vuoto (una pausa non scritta) spezza la travatura come una pausa.
    if (!short(n) || beatOf(n) !== beat || Math.abs(n.onset - end) > 1e-4) close();
    if (short(n)) {
      current.push(n);
      beat = beatOf(n);
      end = n.onset + n.duration;
    }
  }
  close();
  if (beatType === 4 && (beats === 4 || beats === 2)) {
    // Due battiti di sole crome diventano un gruppo di quattro.
    const plain = (g: ScoreNote[]) => g.length === 2 && g.every((n) => !n.tuplet && Math.abs(n.duration - 0.5) < EPS);
    const merged: ScoreNote[][] = [];
    for (const g of groups) {
      const prev = merged[merged.length - 1];
      if (prev && plain(prev) && plain(g) && beatOf(prev[0]) % 2 === 0 && beatOf(g[0]) === beatOf(prev[0]) + 1 && Math.abs(prev[1].onset + prev[1].duration - g[0].onset) < 1e-4) {
        merged[merged.length - 1] = [...prev, ...g];
      } else merged.push(g);
    }
    groups = merged;
  }
  for (const g of groups) {
    if (g.length < 2) continue;
    g.forEach((n, i) => edges.set(n.id, i === 0 ? 'begin' : i === g.length - 1 ? 'end' : 'continue'));
  }
  return edges;
}

function noteXml(
  n: ScoreNote,
  o: {
    chord: boolean;
    div: number;
    voice: number;
    staff?: number;
    accidental?: string;
    wholeMeasureRest: boolean;
    slurStart?: boolean;
    slurStop?: boolean;
    tuplet?: 'start' | 'stop';
    beam?: 'begin' | 'continue' | 'end';
  },
): string {
  const parts: string[] = ['      <note>'];
  if (o.chord) parts.push('<chord/>');
  if (n.rest || !n.pitch) {
    parts.push(o.wholeMeasureRest ? '<rest measure="yes"/>' : '<rest/>');
  } else {
    parts.push(
      `<pitch><step>${n.pitch.step}</step>${n.pitch.alter !== 0 ? `<alter>${n.pitch.alter}</alter>` : ''}<octave>${n.pitch.octave}</octave></pitch>`,
    );
  }
  parts.push(`<duration>${Math.max(1, Math.round(n.duration * o.div))}</duration>`);
  if (!n.rest) {
    if (n.tieStop) parts.push('<tie type="stop"/>');
    if (n.tieStart) parts.push('<tie type="start"/>');
  }
  parts.push(`<voice>${o.voice}</voice>`);
  const figure = n.type ? { type: n.type, dots: n.dots } : o.wholeMeasureRest ? undefined : typeFromDuration(n.duration, n.tuplet);
  if (figure) {
    parts.push(`<type>${figure.type}</type>`);
    for (let d = 0; d < figure.dots; d++) parts.push('<dot/>');
  }
  if (o.accidental) parts.push(`<accidental>${o.accidental}</accidental>`);
  if (n.tuplet) {
    parts.push(
      `<time-modification><actual-notes>${n.tuplet.actual}</actual-notes><normal-notes>${n.tuplet.normal}</normal-notes></time-modification>`,
    );
  }
  if (o.staff) parts.push(`<staff>${o.staff}</staff>`);
  if (o.beam) parts.push(`<beam number="1">${o.beam}</beam>`);
  const notations: string[] = [];
  if (o.tuplet) notations.push(`<tuplet type="${o.tuplet}"${o.tuplet === 'start' ? ' bracket="no"' : ''}/>`);
  if (!n.rest) {
    if (n.tieStop) notations.push('<tied type="stop"/>');
    if (n.tieStart) notations.push('<tied type="start"/>');
    if (o.slurStop) notations.push('<slur type="stop" number="1"/>');
    if (o.slurStart) notations.push('<slur type="start" number="1"/>');
    if (n.fingering) notations.push(`<technical><fingering>${n.fingering}</fingering></technical>`);
    if (n.staccato) notations.push('<articulations><staccato/></articulations>');
  }
  if (notations.length) parts.push(`<notations>${notations.join('')}</notations>`);
  parts.push('</note>');
  return parts.join('');
}
