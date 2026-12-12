import { buildScore } from '../src/content/dsl';
import type { Score } from '../src/music/model';

/**
 * Brano di prova della vertical slice: contiene pausa, ribattuto, accordo, legatura di
 * valore e due pentagrammi.
 *
 * Battuta 1: Do Do (ribattuto) Mi, pausa        | sinistra: Do3 intero
 * Battuta 2: accordo Do-Mi-Sol (metà), Re, Mi   | sinistra: Sol2 metà, pausa di metà
 * Battuta 3: Sol intero legato…                 | sinistra: Do3+Sol3 intero
 * Battuta 4: …a Sol metà, pausa di metà         | sinistra: Do3 intero
 */
export function testPiece(): Score {
  return buildScore({
    title: 'Brano di prova',
    tempo: 60,
    rh: 'C4:q C4:q E4:q r:q | C4+E4+G4:h D4:q E4:q | G4:w~ | G4:h r:h',
    lh: 'C3:w | G2:h r:h | C3+G3:w | C3:w',
  });
}

/** Solo mano destra, quattro battute di quarti: utile per i conteggi a tempo. */
export function quarterPiece(): Score {
  return buildScore({
    title: 'Quarti',
    tempo: 60,
    rh: 'C4:q D4:q E4:q F4:q | G4:q F4:q E4:q D4:q | C4:q E4:q G4:q E4:q | C4:h r:h',
  });
}

export const INVALID_XML = '<score-partwise><part id="P1"><measure number="1"><note></part>';

export const NOT_MUSICXML = '<?xml version="1.0"?><html><body>ciao</body></html>';

export const TIMEWISE = '<?xml version="1.0"?><score-timewise version="3.1"><measure number="1"/></score-timewise>';

export const WITH_REPEAT = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
      <barline location="left"><repeat direction="forward"/></barline>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
    </measure>
    <measure number="2">
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
      <barline location="right"><repeat direction="backward"/></barline>
    </measure>
  </part>
</score-partwise>`;

export const NO_NOTES = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><rest/><duration>4</duration></note>
    </measure>
  </part>
</score-partwise>`;
