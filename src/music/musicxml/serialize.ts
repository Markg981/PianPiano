import { EPS, TICKS_PER_BEAT, type NoteType, type Score, type ScoreNote } from '../model';
import { keyAlterFor } from '../pitch';

/**
 * Serializza il modello normalizzato in MusicXML (score-partwise, una parte, 1–2 pentagrammi).
 *
 * Lo spartito mostrato a schermo viene SEMPRE generato da qui: così spartito, tasti
 * illuminati, anteprima e valutazione usano la stessa versione del brano (anche trasposta).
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

export function scoreToMusicXml(score: Score): string {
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
    const implicit = measure.index === 0 && measure.length < nominal - EPS;
    out.push(`    <measure number="${measure.number}"${implicit ? ' implicit="yes"' : ''}>`);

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
      out.push(
        `      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${score.tempoBpm}</per-minute></metronome></direction-type><staff>1</staff><sound tempo="${score.tempoBpm}"/></direction>`,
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
        continue;
      }

      voices.forEach((voice, rank) => {
        if (pos > 0) out.push(`      <backup><duration>${pos}</duration></backup>`);
        pos = 0;
        const voiceNotes = staffNotes
          .filter((n) => n.voice === voice)
          .sort((a, b) => a.onset - b.onset || (a.midi ?? -1) - (b.midi ?? -1));
        let i = 0;
        while (i < voiceNotes.length) {
          const first = voiceNotes[i];
          const rel = toDiv(first.onset - measure.start);
          if (rel > pos) {
            out.push(`      <forward><duration>${rel - pos}</duration></forward>`);
            pos = rel;
          }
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
              }),
            );
            j++;
          }
          pos = Math.max(pos, rel + toDiv(first.duration));
          i = j;
        }
      });
      // Completa la battuta: la lunghezza resta identica quando il file viene riletto.
      if (pos < measureDiv) {
        out.push(`      <forward><duration>${measureDiv - pos}</duration></forward>`);
        pos = measureDiv;
      }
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

function noteXml(
  n: ScoreNote,
  o: { chord: boolean; div: number; voice: number; staff?: number; accidental?: string; wholeMeasureRest: boolean; slurStart?: boolean; slurStop?: boolean },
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
  const notations: string[] = [];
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
