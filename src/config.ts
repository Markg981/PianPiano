/**
 * Configurazione centralizzata di soglie e tolleranze.
 * Sono valori iniziali ragionevoli, non verità pedagogiche: cambiali qui, non nel motore.
 */

export const PRACTICE_CONFIG = {
  /** Modalità "Aspetta che suoni": finestra entro cui le note di un accordo devono arrivare. */
  chordWindowMs: 250,
  /** Modalità "A tempo": attacco considerato "a tempo" entro ± questa distanza. */
  onTimeToleranceMs: 90,
  /** Modalità "A tempo": oltre questa distanza la nota non è più associata all'evento atteso. */
  matchWindowMs: 280,
  /** Battiti di preparazione prima della partenza (se null usa una battuta intera). */
  countInBeats: null as number | null,
  /** Limiti del tempo selezionabile. */
  minBpm: 30,
  maxBpm: 200,
  /** Passo dei pulsanti − / + del tempo. */
  bpmStep: 4,
} as const;

/** Ascolto dal microfono. */
export const MIC_CONFIG = {
  /**
   * Tempo massimo tra una nota suonata e il suo arrivo all'app: il riconoscimento ne chiede di
   * solito 70–130 ms, di più quando deve essere prudente. In «A tempo» una nota viene data per
   * mancata solo dopo questo margine.
   */
  inputLagMs: 260,
  /** Sensibilità iniziale (0–1). */
  sensitivity: 0.5,
} as const;

export const ADAPTIVE_CONFIG = {
  /** Quota minima di errori concentrata in al più `hotspotMaxMeasures` battute per proporre un loop. */
  hotspotShare: 0.6,
  hotspotMaxMeasures: 2,
  /** Sotto questo numero di errori non si propone alcun loop. */
  hotspotMinErrors: 3,
  /** Altezze considerate "corrette" sopra questa quota di note attese prese. */
  pitchOkRatio: 0.85,
  /** Attacchi irregolari: quota di attacchi anticipati/in ritardo sopra la quale si propone il ritmo lento. */
  timingIrregularRatio: 0.3,
  /** Prova "stabile": quota minima di note prese e di attacchi a tempo. */
  stableHitRatio: 0.92,
  stableOnTimeRatio: 0.8,
  /** Numero di prove stabili consecutive richieste prima di suggerire meno aiuti o più velocità. */
  stableAttempts: 2,
  /** In modalità "Aspetta": errori di altezza per nota sotto i quali la prova è considerata stabile. */
  stableWrongPerNote: 0.08,
  /** Due mani: sotto questa quota di note prese si propone di separare le mani. */
  handsStruggleHitRatio: 0.7,
  handsStruggleWrongPerNote: 0.35,
  /** Fattori per i suggerimenti di tempo. */
  slowDownFactor: 0.75,
  speedUpFactor: 1.1,
  /** Peso di un attacco fuori tempo rispetto a un errore di altezza nella scelta dei passaggi. */
  timingErrorWeight: 0.5,
  /** Numero massimo di passaggi da riprovare mostrati a fine prova. */
  maxRetryPassages: 3,
  /** Lunghezza massima (battute) di un passaggio suggerito. */
  maxPassageMeasures: 4,
} as const;

export const IMPORT_LIMITS = {
  /** Dimensione massima del file importato. */
  maxFileBytes: 10 * 1024 * 1024,
  maxMeasures: 400,
  maxNotes: 12000,
  maxParts: 8,
  /** Tracce MIDI selezionabili contemporaneamente. */
  maxMidiTracks: 2,
} as const;

/** Valutazione iniziale: soglie con cui si sceglie l'unità di partenza. */
export const ASSESSMENT_CONFIG = {
  /** Quota minima di tasti trovati per non ripartire dall'orientamento sulla tastiera. */
  keysOkRatio: 0.75,
  /** Errori di altezza tollerati nella sequenza da imitare. */
  sequenceMaxWrong: 2,
  /** Quota minima di attacchi a tempo nella prova ritmica. */
  rhythmOkRatio: 0.6,
  /** Tentativi concessi per ogni tasto da trovare. */
  findTries: 2,
} as const;

/** Durata consigliata (minuti) quando l'utente non l'ha indicata. */
export const SESSION_DEFAULTS = {
  little: 5,
  child: 10,
  teen: 15,
  adult: 20,
} as const;

export const APP_INFO = {
  name: 'PianPiano',
  repository: 'https://github.com/Markg981/PianPiano',
  /** Da tenere uguale a «version» in package.json. */
  version: '0.12.0',
  /** Versione dello schema dei dati locali (IndexedDB + file di esportazione). */
  schemaVersion: 1,
  exportFormat: 'pianpiano-export',
  /** Copie salvate quando l'app si chiamava Pianova: si ripristinano ancora. */
  oldExportFormats: ['pianova-export'] as readonly string[],
} as const;
