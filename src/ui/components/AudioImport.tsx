import { useEffect, useMemo, useRef, useState } from 'react';
import { importErrorMessage, titleFromFileName } from '../../music/import';
import type { Score } from '../../music/model';
import { VERSIONS } from '../../music/simplify';
import type { Version } from '../../music/simplify';
import { audioToScore, defaultOptions } from '../../transcribe/arrange';
import type { ArrangeOptions, AudioAnalysis } from '../../transcribe/arrange';
import { analyseAudio, audioServiceReady } from '../../transcribe/client';
import { buildVersions, chosenItems, VersionTable } from './VersionTable';
import { tr } from '../../i18n';
import { rich } from '../../i18n/rich';

const VERSION_HINTS: Record<'piano' | 'song', Record<Version, string>> = {
  piano: {
    easy: tr('solo la melodia e un basso per volta'),
    medium: tr('al massimo due note per mano, ritmo semplificato'),
    full: tr('tutto ciò che è stato riconosciuto'),
  },
  song: {
    easy: tr('melodia e una nota di basso'),
    medium: tr('melodia e bicordi'),
    full: tr('melodia con il suo ritmo e accordi spezzati'),
  },
};

/** Da un file audio a uno o più brani: scelta del tipo, analisi nel servizio locale, correzioni, aggiunta. */
export function AudioImport({ file, onAdd, onClose }: {
  file: File;
  onAdd: (items: Array<{ title: string; score: Score }>) => Promise<void>;
  onClose: () => void;
}) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [mode, setMode] = useState<'piano' | 'song'>('song');
  const [step, setStep] = useState<{ text: string; progress: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AudioAnalysis | null>(null);
  const [options, setOptions] = useState<Omit<ArrangeOptions, 'version'> | null>(null);
  const [chosen, setChosen] = useState<Version[]>(VERSIONS);
  const [title, setTitle] = useState(() => titleFromFileName(file.name));
  const [saving, setSaving] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const check = () => {
    setReady(null);
    void audioServiceReady().then(setReady);
  };
  useEffect(check, []);
  useEffect(
    () => () => abort.current?.abort(),
    [],
  );

  const results = useMemo(
    () => (analysis && options ? buildVersions((version) => audioToScore(analysis, title.trim() || tr('Brano'), { ...options, version })) : []),
    [analysis, options, title],
  );

  const start = async () => {
    const control = new AbortController();
    abort.current = control;
    setError(null);
    setStep({ text: tr('Invio al servizio locale'), progress: 0 });
    try {
      const a = await analyseAudio(file, mode, (text, progress) => setStep({ text, progress }), control.signal);
      setAnalysis(a);
      const { version: _, ...rest } = defaultOptions(a);
      setOptions(rest);
    } catch (err) {
      if (!control.signal.aborted) {
        setError(importErrorMessage(err));
        check();
      }
    } finally {
      if (!control.signal.aborted) setStep(null);
    }
  };

  const change = (patch: Partial<ArrangeOptions>) => setOptions((o) => o && { ...o, ...patch });

  const add = async () => {
    const items = chosenItems(title, results, chosen);
    setSaving(true);
    try {
      await onAdd(items);
    } catch (err) {
      setError(importErrorMessage(err));
      setSaving(false);
    }
  };

  const bpm = results.find((r) => r.score)?.score?.tempoBpm;

  return (
    <div className="banner info audio-import">
      <p>
        <b>{tr('«{0}» è un file audio.', file.name)}</b> {tr('L’app riconosce le note e ne ricava spartito, tasti e mani, in tre difficoltà.')}
      </p>

      {ready === false && (
        <div role="status">
          <p>
            <b>{tr('Serve il servizio audio.')}</b>{' '}
            {rich('Nella cartella di PianPiano apri un secondo terminale e scrivi {0}. La prima volta scarica i programmi necessari e può richiedere diversi minuti.', <code>npm run audio</code>)}
          </p>
          <button type="button" className="btn small" onClick={check}>
            {tr('L’ho avviato: riprova')}
          </button>
        </div>
      )}

      {!analysis && !step && (
        <>
          <fieldset className="stack">
            <legend>{tr('Che cosa si sente nel file?')}</legend>
            <label className="choice">
              <input type="radio" name="audio-mode" checked={mode === 'song'} onChange={() => setMode('song')} />
              <span>
                <b>{tr('Una canzone')}</b>
                <br />
                <span className="small muted">{tr('Voce e strumenti: la destra suonerà la melodia, la sinistra gli accordi.')}</span>
              </span>
            </label>
            <label className="choice">
              <input type="radio" name="audio-mode" checked={mode === 'piano'} onChange={() => setMode('piano')} />
              <span>
                <b>{tr('Solo pianoforte')}</b>
                <br />
                <span className="small muted">{tr('Riconosce ogni nota suonata: è il caso più preciso.')}</span>
              </span>
            </label>
          </fieldset>
          <div className="row">
            <button type="button" className="btn primary" disabled={!ready} onClick={() => void start()}>
              {ready === null ? tr('Cerco il servizio audio…') : tr('Trasforma in spartito')}
            </button>
            <button type="button" className="btn ghost" onClick={onClose}>
              {tr('Annulla')}
            </button>
          </div>
        </>
      )}

      {step && (
        <div className="stack">
          <p role="status">{step.text}…</p>
          <progress max={1} value={step.progress} aria-label={tr('Avanzamento dell’analisi')} />
          <div className="row">
            <button type="button" className="btn ghost" onClick={onClose}>
              {tr('Interrompi')}
            </button>
            <span className="small muted">{tr('Può durare quanto il brano o di più. Puoi continuare a tenere aperta questa pagina.')}</span>
          </div>
        </div>
      )}

      {error && (
        <p role="alert">
          <b>{error}</b>
        </p>
      )}

      {analysis && options && (
        <div className="stack">
          <label className="field">
            <span>{tr('Titolo')}</span>
            <input type="text" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <p>
            <b>{tr('Ascolta e correggi il battito')}</b>
            <br />
            <span className="small muted">
              {tr('Se lo spartito sembra troppo fitto o troppo vuoto cambia la velocità; se gli accenti cadono male sposta la battuta.')}
            </span>
          </p>
          <div className="row">
            <label>
              {tr('Battito')}{' '}
              <select className="inline" value={options.pulse} onChange={(e) => change({ pulse: Number(e.target.value) as ArrangeOptions['pulse'], shift: 0 })}>
                <option value={2}>{tr('Dimezzato')}</option>
                <option value={1}>{tr('Rilevato')}</option>
                <option value={0.5}>{tr('Raddoppiato')}</option>
              </select>
            </label>
            <label>
              {tr('Battute da')}{' '}
              <select
                className="inline"
                value={options.beatsPerBar}
                onChange={(e) => change({ beatsPerBar: Number(e.target.value) as ArrangeOptions['beatsPerBar'], shift: 0 })}
              >
                <option value={2}>2/4</option>
                <option value={3}>3/4</option>
                <option value={4}>4/4</option>
              </select>
            </label>
            <button type="button" className="btn small" onClick={() => change({ shift: (options.shift + 1) % options.beatsPerBar })}>
              {tr('Sposta la battuta di un battito')}
            </button>
            {bpm !== undefined && <span className="small muted">{tr('{0} battiti al minuto', bpm)}</span>}
          </div>
          <VersionTable results={results} hints={VERSION_HINTS[analysis.mode]} chosen={chosen} onChoose={setChosen} />
          <p className="small muted">{results.find((r) => r.score)?.score?.issues.find((i) => i.code === 'audio-transcribed')?.message}</p>
          <div className="row">
            <button type="button" className="btn primary" disabled={saving || !results.some((r) => r.score && chosen.includes(r.version))} onClick={() => void add()}>
              {tr('Aggiungi alla libreria')}
            </button>
            <button type="button" className="btn ghost" onClick={onClose}>
              {tr('Annulla')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
