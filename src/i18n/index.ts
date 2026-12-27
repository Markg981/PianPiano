/**
 * Lingue dell'interfaccia. L'italiano è la lingua in cui sono scritti i testi nel codice e fa
 * da chiave: `tr('Salva le modifiche')` restituisce la traduzione nella lingua scelta oppure,
 * se manca, il testo italiano. Le traduzioni stanno in `locales/<lingua>.json`.
 *
 * La lingua si sceglie una volta per dispositivo e si applica ricaricando la pagina: così anche
 * i testi definiti fuori dai componenti (lezioni, viaggi, etichette) sono già nella lingua giusta
 * quando l'app parte.
 */
export type Locale = 'it' | 'en' | 'es' | 'fr' | 'de' | 'pt';

export interface LocaleInfo {
  id: Locale;
  /** Nome della lingua, scritto in quella lingua. */
  name: string;
  /** Sigla per date, plurali e voce. */
  tag: string;
  /** Come si chiamano di solito le note: «Do Re Mi» oppure lettere. */
  naming: 'it' | 'en';
  /** Le lettere che sui tasti indicano la mano: destra e sinistra. */
  hands: { R: string; L: string };
}

export const ALL_LOCALES: LocaleInfo[] = [
  { id: 'it', name: 'Italiano', tag: 'it-IT', naming: 'it', hands: { R: 'D', L: 'S' } },
  { id: 'en', name: 'English', tag: 'en-US', naming: 'en', hands: { R: 'R', L: 'L' } },
  { id: 'es', name: 'Español', tag: 'es-ES', naming: 'it', hands: { R: 'D', L: 'I' } },
  { id: 'fr', name: 'Français', tag: 'fr-FR', naming: 'it', hands: { R: 'D', L: 'G' } },
  { id: 'de', name: 'Deutsch', tag: 'de-DE', naming: 'en', hands: { R: 'R', L: 'L' } },
  { id: 'pt', name: 'Português', tag: 'pt-BR', naming: 'it', hands: { R: 'D', L: 'E' } },
];

const STORAGE_KEY = 'pianpiano.lang';
/** La stessa scelta, fatta quando l'app si chiamava Pianova. */
const OLD_STORAGE_KEY = 'pianova.lang';
const loaders = import.meta.glob('./locales/*.json', { import: 'default' }) as Record<string, () => Promise<Record<string, string>>>;
const loaderOf = (id: Locale) => loaders[`./locales/${id}.json`];

/** Le lingue che si possono scegliere: l'italiano e quelle di cui esiste il file di traduzione. */
export const LOCALES: LocaleInfo[] = ALL_LOCALES.filter((l) => l.id === 'it' || loaderOf(l.id) !== undefined);

let locale: Locale = 'it';
let catalog: Record<string, string> = {};
/** In sviluppo: testi chiesti in un'altra lingua e non trovati, per sapere che cosa manca. */
export const missing = new Set<string>();

export function currentLocale(): Locale {
  return locale;
}

export function localeInfo(): LocaleInfo {
  return ALL_LOCALES.find((l) => l.id === locale) ?? ALL_LOCALES[0];
}

/** La lettera che indica una mano sui tasti: D e S in italiano, R e L in inglese. */
export function handLetter(hand: 'R' | 'L'): string {
  return localeInfo().hands[hand];
}

/** Sigla da passare a Intl e alla sintesi vocale, es. «en-US». */
export function localeTag(): string {
  return localeInfo().tag;
}

function fill(text: string, args: ReadonlyArray<string | number>): string {
  return args.length === 0 ? text : text.replace(/\{(\d+)\}/g, (whole, i: string) => (Number(i) < args.length ? String(args[Number(i)]) : whole));
}

/** Il testo nella lingua corrente, con i segnaposto ancora da riempire. */
export function pattern(message: string): string {
  const found = catalog[message];
  if (found === undefined && locale !== 'it' && import.meta.env?.DEV) missing.add(message);
  return found ?? message;
}

/** Riempie i segnaposto senza tradurre: per i messaggi rivolti a chi prepara i contenuti, non a chi suona. */
export function fmt(message: string, ...args: Array<string | number>): string {
  return fill(message, args);
}

/** Traduce un testo scritto in italiano; `{0}`, `{1}`… sono i valori da inserire. */
export function tr(message: string, ...args: Array<string | number>): string {
  return fill(pattern(message), args);
}

/**
 * Segna un testo italiano come «da tradurre» senza tradurlo subito: serve quando il testo arriva
 * più tardi da fuori (per esempio dal servizio audio) e viene passato a `tr` in una variabile.
 */
export function mark(message: string): string {
  return message;
}

/** «1 lezione», «3 lezioni»: sceglie la forma con le regole della lingua corrente. */
export function plural(n: number, one: string, many: string): string {
  let single = n === 1;
  try {
    single = new Intl.PluralRules(localeTag()).select(n) === 'one';
  } catch {
    // Browser senza Intl.PluralRules: vale la regola italiana.
  }
  return `${n} ${single ? one : many}`;
}

/** Un numero scritto come nella lingua corrente: «119,5» in italiano e in tedesco, «119.5» in inglese. */
export function num(value: number): string {
  try {
    return value.toLocaleString(localeTag(), { useGrouping: false });
  } catch {
    return String(value);
  }
}

/**
 * Minuscolo per mettere un'etichetta dentro una frase («Avanti: mano destra»). In tedesco i nomi
 * vogliono la maiuscola, quindi lì il testo resta com'è.
 */
export function lower(text: string): string {
  return locale === 'de' ? text : text.toLocaleLowerCase(localeTag());
}

/** La lingua da usare: quella salvata, altrimenti la prima del browser che conosciamo, altrimenti l'inglese. */
export function pickLocale(stored: string | null, browser: readonly string[], available: readonly Locale[]): Locale {
  if (stored && (available as readonly string[]).includes(stored)) return stored as Locale;
  for (const tag of browser) {
    const short = tag.toLowerCase().split('-')[0];
    if ((available as readonly string[]).includes(short)) return short as Locale;
  }
  return available.includes('en') ? 'en' : 'it';
}

/** Per i test e per `initI18n`: imposta lingua e traduzioni già caricate. */
export function setCatalog(id: Locale, messages: Record<string, string>): void {
  locale = id;
  catalog = messages;
  missing.clear();
}

/** Chi ha già i suoi dati qui usava l'app prima che arrivassero le lingue, cioè in italiano. */
async function usedBefore(): Promise<boolean> {
  try {
    const list = await window.indexedDB.databases?.();
    return list?.some((db) => db.name === 'pianova') ?? false;
  } catch {
    return false;
  }
}

/** Da chiamare prima di caricare il resto dell'app. */
export async function initI18n(): Promise<Locale> {
  let saved: string | null = null;
  let old: string | null = null;
  let canStore = true;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY);
    old = window.localStorage.getItem(OLD_STORAGE_KEY);
  } catch {
    // Archivio del browser non disponibile: si usa la lingua del browser, senza ricordarla.
    canStore = false;
  }
  // Senza una scelta salvata, chi usava già l'app resta in italiano; chi arriva ora parte dalla lingua del browser.
  const stored = saved ?? old ?? (canStore && (await usedBefore()) ? 'it' : null);
  const wanted = pickLocale(stored, navigator.languages ?? [navigator.language], LOCALES.map((l) => l.id));
  // La lingua decisa si ricorda subito: da qui in poi cambia solo se la cambia chi usa l'app.
  if (canStore && saved !== wanted) {
    try {
      window.localStorage.setItem(STORAGE_KEY, wanted);
    } catch {
      // Archivio pieno o bloccato: la scelta vale solo per questa apertura.
    }
  }
  const load = wanted === 'it' ? undefined : loaderOf(wanted);
  try {
    setCatalog(wanted, load ? await load() : {});
  } catch {
    setCatalog('it', {});
  }
  document.documentElement.lang = locale;
  return locale;
}

/** Salva la lingua e ricarica la pagina per applicarla dappertutto. */
export function chooseLocale(next: Locale): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Senza archivio la scelta non può essere ricordata.
  }
  window.location.reload();
}
