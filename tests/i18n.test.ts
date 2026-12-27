import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALL_LOCALES, fmt, handLetter, localeTag, lower, num, pickLocale, plural, setCatalog, tr, type Locale } from '../src/i18n';
import { rich } from '../src/i18n/rich';
import { demoKeyLabel, demoKeyLetters, setKeyboardLayout } from '../src/midi/demo';
import { keyName, midiName, midiNameWithOctave, namingSample } from '../src/music/pitch';
import { transposeLabel } from '../src/music/transpose';
import { serviceText } from '../src/transcribe/client';
import { appVoices, speak } from '../src/ui/kid/voice';
import { allMessages, checkLocale, labelledButtons, localeIds, readLocale } from '../tools/i18n-extract';

const OTHER: Locale[] = ['en', 'es', 'fr', 'de', 'pt'];

afterEach(() => {
  setCatalog('it', {});
  setKeyboardLayout(null);
});

describe('scelta della lingua', () => {
  const all: Locale[] = ['it', 'en', 'es', 'fr', 'de', 'pt'];

  it('la lingua salvata vince su quella del browser', () => {
    expect(pickLocale('de', ['fr-FR', 'en'], all)).toBe('de');
    expect(pickLocale('it', ['en-US'], all)).toBe('it');
  });

  it('senza scelta salvata vale la prima lingua del browser che conosciamo', () => {
    expect(pickLocale(null, ['ja-JP', 'pt-PT', 'en'], all)).toBe('pt');
    expect(pickLocale(null, ['de-AT'], all)).toBe('de');
    expect(pickLocale(null, ['ES-mx'], all)).toBe('es');
    expect(pickLocale(null, ['it'], all)).toBe('it');
  });

  it('una scelta salvata che non esiste più viene ignorata', () => {
    expect(pickLocale('xx', ['fr'], all)).toBe('fr');
    expect(pickLocale('de', ['fr'], ['it', 'en', 'fr'])).toBe('fr');
  });

  it('per le lingue che non abbiamo si parte dall’inglese, e dall’italiano se l’inglese manca', () => {
    expect(pickLocale(null, ['ja-JP', 'zh-CN'], all)).toBe('en');
    expect(pickLocale(null, [], all)).toBe('en');
    expect(pickLocale(null, ['ja'], ['it'])).toBe('it');
  });
});

describe('tr, fmt, plural, lower', () => {
  it('senza traduzioni restituisce il testo italiano con i valori al loro posto', () => {
    expect(tr('Salva')).toBe('Salva');
    expect(tr('Battuta {0} di {1}', 3, 8)).toBe('Battuta 3 di 8');
  });

  it('usa la traduzione, anche quando cambia l’ordine dei valori', () => {
    setCatalog('en', { Salva: 'Save', '{0} di {1}': '{1} / {0}', 'Ciao {0}': 'Hello {0}' });
    expect(tr('Salva')).toBe('Save');
    expect(tr('{0} di {1}', 'a', 'b')).toBe('b / a');
    expect(tr('Ciao {0}', 'Ada')).toBe('Hello Ada');
  });

  it('un testo non tradotto resta in italiano invece di sparire', () => {
    setCatalog('en', { Salva: 'Save' });
    expect(tr('Annulla')).toBe('Annulla');
    expect(tr('Battuta {0}', 4)).toBe('Battuta 4');
  });

  it('un segnaposto senza valore resta visibile', () => {
    expect(tr('Da {0} a {1}', 'Do')).toBe('Da Do a {1}');
  });

  it('fmt riempie i segnaposto ma non traduce', () => {
    setCatalog('en', { 'Brano {0} non valido': 'Piece {0} is not valid' });
    expect(fmt('Brano {0} non valido', 'x')).toBe('Brano x non valido');
  });

  it('plural segue le regole della lingua', () => {
    expect(plural(1, 'stella', 'stelle')).toBe('1 stella');
    expect(plural(0, 'stella', 'stelle')).toBe('0 stelle');
    expect(plural(5, 'stella', 'stelle')).toBe('5 stelle');
    setCatalog('en', {});
    expect(plural(0, 'star', 'stars')).toBe('0 stars');
    expect(plural(1, 'star', 'stars')).toBe('1 star');
    // In francese zero vuole il singolare: «0 étoile».
    setCatalog('fr', {});
    expect(plural(0, 'étoile', 'étoiles')).toBe('0 étoile');
    expect(plural(2, 'étoile', 'étoiles')).toBe('2 étoiles');
  });

  it('num scrive i decimali come nella lingua', () => {
    expect(num(119.5)).toBe('119,5');
    expect(num(1440)).toBe('1440');
    setCatalog('en', {});
    expect(num(119.5)).toBe('119.5');
    setCatalog('de', {});
    expect(num(0.5)).toBe('0,5');
  });

  it('lower lascia le maiuscole del tedesco', () => {
    expect(lower('Mano Destra')).toBe('mano destra');
    setCatalog('de', {});
    expect(lower('Rechte Hand')).toBe('Rechte Hand');
    setCatalog('fr', {});
    expect(lower('Main Droite')).toBe('main droite');
  });

  it('le lettere delle mani e la sigla seguono la lingua', () => {
    const expected: Record<Locale, [string, string, string]> = {
      it: ['D', 'S', 'it-IT'],
      en: ['R', 'L', 'en-US'],
      es: ['D', 'I', 'es-ES'],
      fr: ['D', 'G', 'fr-FR'],
      de: ['R', 'L', 'de-DE'],
      pt: ['D', 'E', 'pt-BR'],
    };
    for (const id of Object.keys(expected) as Locale[]) {
      setCatalog(id, {});
      expect([handLetter('R'), handLetter('L'), localeTag()]).toEqual(expected[id]);
    }
  });
});

describe('rich', () => {
  const html = (node: unknown) => renderToStaticMarkup(createElement(Fragment, null, node as never));

  it('mette i pezzi di pagina al posto dei segnaposto', () => {
    expect(html(rich('Ricevuto {0}, non {1}.', createElement('b', null, 'Re'), 'Do'))).toBe('Ricevuto <b>Re</b>, non Do.');
  });

  it('segue l’ordine della traduzione', () => {
    setCatalog('en', { 'Ricevuto {0}, non {1}.': 'Expected {1}, got {0}.' });
    expect(html(rich('Ricevuto {0}, non {1}.', createElement('b', null, 'D'), 'C'))).toBe('Expected C, got <b>D</b>.');
  });
});

describe('nomi delle note nelle lingue', () => {
  it('in italiano restano Do Re Mi e le lettere inglesi', () => {
    expect(midiName(62, 'it')).toBe('Re');
    expect(midiName(71, 'en')).toBe('B');
    expect(midiName(70, 'en', true)).toBe('B♭');
    expect(namingSample('it')).toBe('Do Re Mi');
    expect(namingSample('en')).toBe('C D E');
  });

  it('in francese e in portoghese le sillabe hanno gli accenti', () => {
    setCatalog('fr', {});
    expect([60, 62, 64, 65, 67, 69, 71].map((m) => midiName(m, 'it'))).toEqual(['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si']);
    expect(midiName(66, 'it')).toBe('Fa♯');
    setCatalog('pt', {});
    expect([60, 62, 64, 65, 67, 69, 71].map((m) => midiName(m, 'it'))).toEqual(['Dó', 'Ré', 'Mi', 'Fá', 'Sol', 'Lá', 'Si']);
    expect(namingSample('it')).toBe('Dó Ré Mi');
  });

  it('in tedesco il Si è H, il Si bemolle è B, e le alterazioni finiscono in «is» e «es»', () => {
    setCatalog('de', {});
    expect(midiName(71, 'en')).toBe('H');
    expect(midiName(70, 'en', true)).toBe('B');
    expect(midiName(70, 'en')).toBe('Ais');
    expect(midiName(66, 'en')).toBe('Fis');
    expect(midiName(61, 'en', true)).toBe('Des');
    expect(midiName(63, 'en', true)).toBe('Es');
    expect(midiName(68, 'en', true)).toBe('As');
    expect(midiNameWithOctave(59, 'en')).toBe('H3');
    // Chi in Germania preferisce «Do Re Mi» lo ottiene comunque.
    expect(midiName(71, 'it')).toBe('Si');
  });

  it('le tonalità si scrivono come nella lingua', () => {
    const aMinor = { fifths: 0, mode: 'minor' as const };
    const eFlat = { fifths: -3, mode: 'major' as const };
    const fSharpMinor = { fifths: 3, mode: 'minor' as const };
    expect(keyName(aMinor, 'it')).toBe('La minore');
    expect(keyName(eFlat, 'en')).toBe('E♭ major');
    setCatalog('en', readLocale('en'));
    expect([keyName(aMinor, 'en'), keyName(eFlat, 'en')]).toEqual(['A minor', 'E♭ major']);
    setCatalog('de', readLocale('de'));
    expect([keyName(aMinor, 'en'), keyName(eFlat, 'en'), keyName(fSharpMinor, 'en'), keyName({ fifths: -2, mode: 'major' }, 'en')]).toEqual(['a-Moll', 'Es-Dur', 'fis-Moll', 'B-Dur']);
    setCatalog('fr', readLocale('fr'));
    expect([keyName(aMinor, 'it'), keyName(eFlat, 'it')]).toEqual(['La mineur', 'Mi♭ majeur']);
    setCatalog('es', readLocale('es'));
    expect(keyName(fSharpMinor, 'it')).toBe('Fa♯ menor');
    setCatalog('pt', readLocale('pt'));
    expect(keyName(aMinor, 'it')).toBe('Lá menor');
  });

  it('la trasposizione si legge come una frase intera', () => {
    expect(transposeLabel(12)).toBe("un'ottava sopra");
    expect(transposeLabel(-3)).toBe('3 semitoni sotto');
    setCatalog('en', readLocale('en'));
    expect(transposeLabel(12)).toBe('an octave higher');
    expect(transposeLabel(-3)).toBe('3 semitones lower');
    expect(transposeLabel(0)).not.toMatch(/nessuna/);
  });
});

describe('lettere della tastiera del computer in modalità demo', () => {
  const layout = (pairs: Record<string, string>) => ({ get: (code: string) => pairs[code] });

  it('senza informazioni dal browser valgono le lettere QWERTY', () => {
    expect(demoKeyLetters()).toEqual({ white: 'A S D F G H J K', black: 'W E T Y U', down: 'Z', up: 'X' });
  });

  it('su una tastiera tedesca Y e Z sono scambiate', () => {
    setKeyboardLayout(layout({ KeyY: 'z', KeyZ: 'y' }));
    expect(demoKeyLetters()).toEqual({ white: 'A S D F G H J K', black: 'W E T Z U', down: 'Y', up: 'X' });
  });

  it('su una tastiera francese cambiano A, W e Z', () => {
    setKeyboardLayout(layout({ KeyA: 'q', KeyW: 'z', KeyZ: 'w' }));
    expect(demoKeyLetters()).toEqual({ white: 'Q S D F G H J K', black: 'Z E T Y U', down: 'W', up: 'X' });
  });

  it('un tasto che non stampa una lettera mantiene la sigla di posizione', () => {
    setKeyboardLayout(layout({ KeyA: ';', KeyD: 'dd', KeyF: 'é' }));
    expect(demoKeyLabel('KeyA')).toBe('A');
    expect(demoKeyLabel('KeyD')).toBe('D');
    expect(demoKeyLabel('KeyF')).toBe('É');
    expect(demoKeyLabel('KeyG')).toBe('G');
  });
});

describe('file delle traduzioni', () => {
  const messages = allMessages();

  it('c’è un file per ogni lingua offerta, e nessuno in più', () => {
    expect(localeIds()).toEqual(
      ALL_LOCALES.map((l) => l.id)
        .filter((id) => id !== 'it')
        .sort(),
    );
  });

  it('i testi da tradurre sono tanti quanti ce ne aspettiamo', () => {
    // Se questo numero crolla, l'estrazione non sta più leggendo il codice.
    expect(messages.length).toBeGreaterThan(2000);
    expect(messages).toContain('Da suonare: {0}');
    expect(messages).toContain('Greensleeves');
  });

  for (const id of OTHER) {
    describe(id, () => {
      const catalog = readLocale(id);
      const report = checkLocale(messages, catalog);

      it('ha tutti i testi, e solo quelli', () => {
        expect(report.missing).toEqual([]);
        expect(report.obsolete).toEqual([]);
      });

      it('ha gli stessi segnaposto del testo italiano', () => {
        expect(report.broken).toEqual([]);
      });

      it('non ha traduzioni vuote e rispetta gli spazi ai bordi', () => {
        // Gli spazi all'inizio e alla fine servono quando due testi vengono accostati.
        const edge = (s: string) => [/^\s/.test(s), /\s$/.test(s)];
        const wrong = Object.entries(catalog).filter(([source, text]) => text.trim() === '' || String(edge(source)) !== String(edge(text)));
        expect(wrong).toEqual([]);
      });

      it('non lascia segnaposto scritti male', () => {
        const odd = Object.values(catalog).filter((text) => /\{[^\d}]|\{\d+[^\d}]|[^{\d]\d+\}|\{\s|\s\}/.test(text));
        expect(odd).toEqual([]);
      });
    });
  }
});

describe('pulsanti con un nome per i lettori di schermo', () => {
  const buttons = labelledButtons();
  // Come fanno gli strumenti di controllo: minuscole, niente punteggiatura né simboli, un valore qualsiasi al posto dei segnaposto.
  const plain = (text: string) =>
    text
      .toLowerCase()
      .replace(/\{\d+\}/g, ' x ')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  it('ce ne sono nel codice', () => {
    expect(buttons.length).toBeGreaterThanOrEqual(10);
  });

  for (const id of ['it', ...OTHER] as Locale[]) {
    it(`${id}: il nome contiene il testo che si vede`, () => {
      const catalog = id === 'it' ? {} : readLocale(id);
      const said = (message: string) => plain(catalog[message] ?? message);
      const wrong = buttons.flatMap((b) =>
        b.visible.filter((v) => said(v).length > 1 && !b.label.some((l) => said(l).includes(said(v)))).map((v) => `${b.where}: «${catalog[v] ?? v}»`),
      );
      expect(wrong).toEqual([]);
    });
  }
});

describe('voce di Nomo', () => {
  type Voice = { name: string; lang: string };
  const spoken: Array<{ text: string; lang: string; voice?: Voice }> = [];
  const install = (voices: Voice[]) => {
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        lang = '';
        voice?: Voice;
        rate = 1;
        constructor(public text: string) {}
      },
    );
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { getVoices: () => voices, cancel: () => undefined, speak: (u: { text: string; lang: string; voice?: Voice }) => spoken.push(u) },
    });
  };

  afterEach(() => {
    spoken.length = 0;
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'speechSynthesis');
  });

  it('sceglie tra le voci della lingua dell’app, prima quelle del paese giusto', () => {
    install([
      { name: 'Alice', lang: 'it-IT' },
      { name: 'Joana', lang: 'pt-PT' },
      { name: 'Luciana', lang: 'pt_BR' },
      { name: 'Anna', lang: 'de-DE' },
    ]);
    expect(appVoices().map((v) => v.name)).toEqual(['Alice']);
    setCatalog('pt', {});
    expect(appVoices().map((v) => v.name)).toEqual(['Luciana', 'Joana']);
    speak('Olá!');
    expect(spoken).toHaveLength(1);
    expect([spoken[0].lang, spoken[0].voice?.name]).toEqual(['pt-BR', 'Luciana']);
  });

  it('tace se ci sono voci ma nessuna nella lingua dell’app: resta il fumetto', () => {
    install([{ name: 'Alice', lang: 'it-IT' }]);
    setCatalog('de', {});
    speak('Hallo!');
    expect(spoken).toHaveLength(0);
  });

  it('se il browser non ha ancora caricato le voci, lascia scegliere a lui in base alla lingua', () => {
    install([]);
    setCatalog('fr', {});
    speak('Bonjour !');
    expect(spoken).toHaveLength(1);
    expect([spoken[0].lang, spoken[0].voice]).toEqual(['fr-FR', undefined]);
  });

  it('non legge le virgolette', () => {
    install([{ name: 'Anna', lang: 'de-DE' }]);
    setCatalog('de', {});
    speak('Spiele „Bruder Jakob“ und «Ode an die Freude».');
    expect(spoken[0].text).toBe('Spiele Bruder Jakob und Ode an die Freude.');
  });
});

describe('messaggi del servizio audio', () => {
  // Il servizio è scritto in Python e parla italiano: qui si leggono dai suoi programmi tutte le frasi che può mandare.
  const python = ['audio/pipeline.py', 'audio/server.py'].map((file) => readFileSync(join(process.cwd(), file), 'utf8')).join('\n');
  const sent = [
    ...python.matchAll(/\b(?:report|span|AudioError)\(\s*(f?)"((?:[^"\\]|\\.)*)"/g),
    ...python.matchAll(/"?message"?\s*[:=]\s*(f?)"((?:[^"\\]|\\.)*)"/g),
  ].map((found) => (found[1] ? found[2].replace(/\{[^}]*\}/g, '7') : found[2]));

  it('le frasi si trovano nei programmi Python', () => {
    expect(sent.length).toBeGreaterThanOrEqual(24);
    expect(sent).toContain('Leggo il file');
    expect(sent).toContain('Il file è silenzioso.');
  });

  it('ogni frase viene riconosciuta e detta nella lingua scelta', () => {
    for (const id of OTHER) {
      setCatalog(id, readLocale(id));
      for (const phrase of sent) expect(serviceText(phrase), `${id}: ${phrase}`).not.toBe(phrase);
    }
  });

  it('i valori dentro la frase restano al loro posto', () => {
    setCatalog('en', readLocale('en'));
    expect(serviceText('Il brano dura più di 10 minuti: taglialo e riprova.')).toBe('The piece lasts more than 10 minutes: trim it and try again.');
    expect(serviceText("Errore imprevisto durante l'analisi (ValueError). I dettagli sono nella finestra del servizio.")).toContain('(ValueError)');
    expect(serviceText('Il file supera 200 MB.')).toBe('The file is larger than 200 MB.');
  });

  it('in italiano, e per una frase che non conosce, il testo resta com’è', () => {
    expect(serviceText('Leggo il file')).toBe('Leggo il file');
    setCatalog('de', readLocale('de'));
    expect(serviceText('Una frase nuova del servizio.')).toBe('Una frase nuova del servizio.');
  });
});

describe('testi definiti fuori dai componenti', () => {
  it('sono già nella lingua scelta se la lingua viene impostata prima di caricare il resto', async () => {
    for (const id of OTHER) {
      vi.resetModules();
      const i18n = await import('../src/i18n');
      const catalog = readLocale(id);
      i18n.setCatalog(id, catalog);
      const labels = await import('../src/ui/labels');
      const journey = await import('../src/course/journey');
      const lessons = await import('../src/content/lessons');
      const packs = await import('../src/content/packs');
      expect(labels.HANDS_LABELS.R).toBe(catalog['Mano destra']);
      expect(labels.MODE_LABELS.wait).toBe(catalog['Aspetta che suoni']);
      expect(labels.formatDuration(125)).toBe(catalog['{0} min {1} s'].replace('{0}', '2').replace('{1}', '5'));
      const translated = new Set(Object.values(catalog));
      for (const band of ['little', 'child'] as const) {
        for (const stage of journey.JOURNEYS[band].stages) expect(translated.has(stage.title), `${id}: ${stage.title}`).toBe(true);
      }
      for (const lesson of lessons.LESSONS) expect(translated.has(lesson.title), `${id}: ${lesson.title}`).toBe(true);
      for (const piece of packs.loadPacks().pieces) expect(translated.has(piece.title), `${id}: ${piece.title}`).toBe(true);
      // Nessun testo chiesto durante il caricamento è rimasto senza traduzione.
      expect([...i18n.missing]).toEqual([]);
    }
  }, 30_000);
});
