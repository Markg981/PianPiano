/**
 * Preset degli strumenti: SOLO DATI. Aggiungere un modello significa aggiungere una voce
 * a `INSTRUMENT_PRESETS` (o passare un elenco validato con `validatePresets`): il motore
 * di pratica non conosce marche né modelli, lavora su numeri MIDI ed estensione.
 *
 * Un preset velocizza la configurazione ma non è mai obbligatorio: la calibrazione
 * ("premi il tasto più grave / più acuto") funziona con qualunque strumento.
 */
export interface PresetSource {
  label: string;
  url: string;
}

export interface ConnectionGuide {
  /** Passaggi di collegamento, nell'ordine. */
  steps: string[];
  /** Informazioni riportate dalla documentazione ufficiale. */
  facts: string[];
  /** Punti che la documentazione non chiarisce: vanno provati sullo strumento. */
  toVerify: string[];
  sources: PresetSource[];
}

export interface InstrumentPreset {
  id: string;
  label: string;
  brand: string | null;
  keys: number;
  /** Numero MIDI del tasto più grave e del più acuto con trasposizione e ottava a zero. */
  lowest: number;
  highest: number;
  /**
   * 'documentation': estensione dichiarata dal costruttore;
   * 'assumed': valore tipico per quel numero di tasti, da confermare con la calibrazione.
   */
  rangeBasis: 'documentation' | 'assumed';
  generic: boolean;
  /** Se il nome della porta contiene uno di questi testi il preset viene SUGGERITO (mai applicato da solo). */
  portNameHints: string[];
  guide: ConnectionGuide | null;
}

const YAMAHA_PSR_E383_GUIDE: ConnectionGuide = {
  steps: [
    'Procurati un cavo USB di tipo A-B (quello "da stampante"), lungo meno di 3 metri e adatto ai dati: il cavo non è incluso con lo strumento.',
    'Collega il cavo prima alla presa [USB TO HOST] sul retro della tastiera, poi al computer.',
    'Accendi la tastiera. Per il MIDI non serve installare alcun driver: bastano quelli standard di Windows o macOS.',
    'Apri Piano Percorso in Chrome o Edge, premi "Cerca la tastiera" e consenti l\'uso dei dispositivi MIDI.',
    'Scegli la porta nell\'elenco e premi un tasto: l\'app mostra nota e numero MIDI ricevuti.',
  ],
  facts: [
    'Tastiera a 61 tasti.',
    'La presa [USB TO HOST] trasporta sia MIDI sia audio.',
    'Per il MIDI il manuale indica i driver standard del sistema operativo; il "Yamaha Steinberg USB Driver" riguarda solo l\'audio USB su Windows e a questa app non serve.',
    'Il manuale chiede un cavo USB sotto i 3 metri e avverte che i cavi USB 3.0 non si possono usare.',
    'Il manuale raccomanda di chiudere le applicazioni prima di collegare o scollegare il cavo e di attendere almeno 6 secondi tra spegnimento e riaccensione o tra scollegamento e ricollegamento.',
    'Prese sul retro elencate dal manuale: SUSTAIN, USB TO HOST, AUX IN, PHONES/OUTPUT, DC IN. I manuali consultati non elencano porte MIDI DIN né Bluetooth.',
    'Il pedale di risonanza (interruttore a pedale, venduto a parte) si collega alla presa [SUSTAIN].',
    'Funzione 001 "Transpose" (da -12 a +12) e funzione 006 "Main Voice Octave" (da -2 a +2) modificano l\'altezza; funzione 041 "Local Control" (predefinita: On) decide se la tastiera suona da sola.',
    'Durante la riproduzione di Stili o Song lo strumento può inviare altri dati MIDI: per la pratica conviene tenerli fermi.',
  ],
  toVerify: [
    'Numeri MIDI dei tasti estremi: il preset presume 36 (Do grave) e 96 (Do acuto), valori tipici di una 61 tasti. Il manuale non li dichiara esplicitamente: dopo aver aggiunto lo strumento, confermali con "Misura l\'estensione".',
    'Se "Transpose" e "Octave" cambiano anche i numeri MIDI inviati. Il manuale consultato non lo dice: lasciali a zero oppure ricalibra dopo averli cambiati.',
    'Nome con cui la porta compare nel browser e canale MIDI di trasmissione: l\'app li legge al momento, non li dà per scontati.',
    'Numerazione esatta delle funzioni audio USB (044-046): controlla sul display dello strumento.',
  ],
  sources: [
    {
      label: 'Yamaha PSR-E383 - Owner\'s Manual (PDF, inglese)',
      url: 'https://usa.yamaha.com/files/download/other_assets/9/2289099/PSR-E383_OM_En_C0.pdf',
    },
    {
      label: 'Yamaha PSR-E383 - Reference Manual (PDF)',
      url: 'https://usa.yamaha.com/files/download/other_assets/1/2301411/PSR-E383_reference_manual_Sv_B0_web.pdf',
    },
    {
      label: 'Yamaha PSR-E383 - Data List (PDF)',
      url: 'https://usa.yamaha.com/files/download/other_assets/1/2293841/PSR-E383_DL_EnFrEsDeZhRu_A0_web.pdf',
    },
    {
      label: 'Yamaha - Computer-related Operations (PDF)',
      url: 'https://manual.yamaha.com/mi/common/computer/en/computer_en_rm_y0.files/computer_en_rm_y0.pdf',
    },
  ],
};

export const GENERIC_PRESET_ID = 'generic-61';

export const INSTRUMENT_PRESETS: InstrumentPreset[] = [
  {
    id: 'yamaha-psr-e383',
    label: 'Yamaha PSR-E383',
    brand: 'Yamaha',
    keys: 61,
    lowest: 36,
    highest: 96,
    rangeBasis: 'assumed',
    generic: false,
    portNameHints: ['PSR-E383'],
    guide: YAMAHA_PSR_E383_GUIDE,
  },
  { id: 'generic-25', label: 'Generica 25 tasti', brand: null, keys: 25, lowest: 48, highest: 72, rangeBasis: 'assumed', generic: true, portNameHints: [], guide: null },
  { id: 'generic-49', label: 'Generica 49 tasti', brand: null, keys: 49, lowest: 36, highest: 84, rangeBasis: 'assumed', generic: true, portNameHints: [], guide: null },
  { id: 'generic-61', label: 'Generica 61 tasti', brand: null, keys: 61, lowest: 36, highest: 96, rangeBasis: 'assumed', generic: true, portNameHints: [], guide: null },
  { id: 'generic-76', label: 'Generica 76 tasti', brand: null, keys: 76, lowest: 28, highest: 103, rangeBasis: 'assumed', generic: true, portNameHints: [], guide: null },
  { id: 'generic-88', label: 'Generica 88 tasti (pianoforte)', brand: null, keys: 88, lowest: 21, highest: 108, rangeBasis: 'assumed', generic: true, portNameHints: [], guide: null },
];

export function findPreset(id: string | null | undefined, presets: InstrumentPreset[] = INSTRUMENT_PRESETS): InstrumentPreset | null {
  return presets.find((p) => p.id === id) ?? null;
}

/**
 * Preset suggerito dal nome della porta. È solo un suggerimento da confermare:
 * il nome non dimostra il modello (con un'interfaccia MIDI esterna si legge il nome dell'interfaccia).
 */
export function suggestPresetForPort(
  portName: string | null | undefined,
  presets: InstrumentPreset[] = INSTRUMENT_PRESETS,
): InstrumentPreset | null {
  if (!portName) return null;
  const name = portName.toLowerCase();
  return presets.find((p) => p.portNameHints.some((h) => h && name.includes(h.toLowerCase()))) ?? null;
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

/**
 * Valida un elenco di preset arrivato come dati (per esempio da un file JSON aggiuntivo).
 * Restituisce i preset validi e gli errori trovati, senza lanciare eccezioni.
 */
export function validatePresets(input: unknown): { presets: InstrumentPreset[]; errors: string[] } {
  const errors: string[] = [];
  const presets: InstrumentPreset[] = [];
  if (!Array.isArray(input)) return { presets, errors: ['L\'elenco dei preset deve essere un array.'] };
  const seen = new Set<string>();
  input.forEach((raw, i) => {
    const where = `Preset ${i + 1}`;
    if (!raw || typeof raw !== 'object') {
      errors.push(`${where}: non è un oggetto.`);
      return;
    }
    const p = raw as Record<string, unknown>;
    if (typeof p.id !== 'string' || !p.id.trim()) return void errors.push(`${where}: manca "id".`);
    if (seen.has(p.id)) return void errors.push(`${where}: "id" duplicato (${p.id}).`);
    if (typeof p.label !== 'string' || !p.label.trim()) return void errors.push(`${where}: manca "label".`);
    if (!isInt(p.lowest) || !isInt(p.highest) || p.lowest < 0 || p.highest > 127 || p.highest <= p.lowest) {
      return void errors.push(`${where}: "lowest" e "highest" devono essere numeri MIDI 0-127 con highest > lowest.`);
    }
    const keys = p.highest - p.lowest + 1;
    if (p.keys !== undefined && p.keys !== keys) {
      return void errors.push(`${where}: "keys" (${String(p.keys)}) non corrisponde all'estensione ${p.lowest}-${p.highest} (${keys} tasti).`);
    }
    seen.add(p.id);
    presets.push({
      id: p.id,
      label: p.label,
      brand: typeof p.brand === 'string' ? p.brand : null,
      keys,
      lowest: p.lowest,
      highest: p.highest,
      rangeBasis: p.rangeBasis === 'documentation' ? 'documentation' : 'assumed',
      generic: p.generic === true,
      portNameHints: Array.isArray(p.portNameHints) ? p.portNameHints.filter((h): h is string => typeof h === 'string') : [],
      guide: null,
    });
  });
  return { presets, errors };
}
