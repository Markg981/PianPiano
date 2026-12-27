import { chooseLocale, currentLocale, LOCALES, tr, type Locale } from '../../i18n';

/** Scelta della lingua: vale per tutto il dispositivo e ricarica la pagina per applicarla. */
export function LanguagePicker({ id = 'lang-picker' }: { id?: string }) {
  if (LOCALES.length < 2) return null;
  return (
    <label className="field" htmlFor={id}>
      <span>{tr('Lingua')}</span>
      <select id={id} className="inline" value={currentLocale()} aria-describedby={`${id}-note`} onChange={(e) => chooseLocale(e.target.value as Locale)}>
        {LOCALES.map((l) => (
          <option key={l.id} value={l.id} lang={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      <span id={`${id}-note`} className="small muted">
        {tr('Vale per tutti i profili di questo dispositivo. Cambiandola la pagina si ricarica.')}
      </span>
    </label>
  );
}
