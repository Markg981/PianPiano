import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { previewEvents } from '../../audio/synth';
import { IMPORT_LIMITS } from '../../config';
import { IMPORTED_PREFIX, skillLabel } from '../../content/packs';
import type { LibraryPiece } from '../../content/packs';
import { newId } from '../../instruments/profile';
import { ACCEPTED_EXTENSIONS, importErrorMessage, openFile, SUPPORTED_FORMATS_TEXT } from '../../music/import';
import { midiToScore } from '../../music/midi-file/parse';
import type { ParsedMidi } from '../../music/midi-file/parse';
import type { Hand, Score, ScoreIssue } from '../../music/model';
import { midiNameWithOctave } from '../../music/pitch';
import { checkRange } from '../../music/range';
import { transposeLabel, transposeScore } from '../../music/transpose';
import { bandOf, BANDS } from '../../music/difficulty';
import type { Band } from '../../music/difficulty';
import type { ImportedPiece } from '../../storage/types';
import { AUDIO_EXTENSIONS, isAudioFile } from '../../transcribe/client';
import { LevelMeter } from '../components/LevelMeter';
import { AudioImport } from '../components/AudioImport';
import { buildVersions, chosenItems, VersionTable } from '../components/VersionTable';
import { VERSIONS } from '../../music/simplify';
import type { Version } from '../../music/simplify';
import { formatDuration, levelLabel } from '../labels';
import { useApp } from '../state';
import { localeTag, plural, tr } from '../../i18n';
import { rich } from '../../i18n/rich';

type TrackChoice = Hand | 'both' | 'none';

interface PendingMidi {
  fileName: string;
  title: string;
  parsed: ParsedMidi;
  choices: Record<number, TrackChoice>;
}

interface ImportedNotice {
  rawId: string;
  title: string;
  format: ImportedPiece['format'];
  measures: number;
  issues: ScoreIssue[];
}

type HandsFilter = 'all' | 'one' | 'two';
type DurationFilter = 'all' | 'short' | 'medium' | 'long';
type OriginFilter = 'all' | 'pack' | 'imported';

function rawImportedId(libraryId: string): string {
  return libraryId.startsWith(IMPORTED_PREFIX) ? libraryId.slice(IMPORTED_PREFIX.length) : libraryId;
}

export function Library() {
  const {
    profile,
    library,
    packErrors,
    pieceProgress,
    instrument,
    range,
    synth,
    updateProfile,
    saveImported,
    deleteImported,
    navigate,
  } = useApp();

  const [query, setQuery] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [level, setLevel] = useState<'all' | Band>('all');
  const [hands, setHands] = useState<HandsFilter>('all');
  const [duration, setDuration] = useState<DurationFilter>('all');
  const [skill, setSkill] = useState('all');
  const [origin, setOrigin] = useState<OriginFilter>('all');

  const [playingId, setPlayingId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingAudio, setPendingAudio] = useState<File | null>(null);
  const [pendingMidi, setPendingMidi] = useState<PendingMidi | null>(null);
  const [midiVersions, setMidiVersions] = useState<Version[]>(VERSIONS);
  const [notice, setNotice] = useState<ImportedNotice | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => () => synth.stopPreview(), [synth]);

  const instrumentKey = instrument?.id ?? 'default';

  /** Versione del brano accettata per lo strumento attivo: anteprima e verifica dell'estensione usano la stessa. */
  const effective = useMemo(() => {
    const map = new Map<string, { score: Score; transposedBy: number; fits: boolean }>();
    for (const piece of library) {
      const t = pieceProgress.find((p) => p.pieceId === piece.id)?.transpositions[instrumentKey] ?? 0;
      const score = transposeScore(piece.score, t);
      map.set(piece.id, { score, transposedBy: t, fits: checkRange(score, range).fits });
    }
    return map;
  }, [library, pieceProgress, instrumentKey, range]);

  /** Le tre versioni del MIDI in attesa, ricalcolate quando cambiano le tracce o le mani. */
  const midiResults = useMemo(() => {
    if (!pendingMidi) return [];
    const assignment: Record<number, Hand | 'both'> = {};
    for (const track of pendingMidi.parsed.tracks) {
      const choice = pendingMidi.choices[track.index];
      if (choice && choice !== 'none') assignment[track.index] = choice;
    }
    return buildVersions((version) => midiToScore(pendingMidi.parsed, assignment, pendingMidi.title, version));
  }, [pendingMidi]);
  const skills = useMemo(() => [...new Set(library.flatMap((p) => p.skills))].sort(), [library]);

  if (!profile) return null;
  const favorites = new Set(profile.favorites);

  const q = query.trim().toLowerCase();
  const shown = library.filter((p) => {
    if (favOnly && !favorites.has(p.id)) return false;
    if (level !== 'all' && bandOf(p.level) !== level) return false;
    if (hands === 'one' && p.twoHands) return false;
    if (hands === 'two' && !p.twoHands) return false;
    if (duration === 'short' && p.durationSec > 30) return false;
    if (duration === 'medium' && (p.durationSec <= 30 || p.durationSec > 60)) return false;
    if (duration === 'long' && p.durationSec <= 60) return false;
    if (skill !== 'all' && !p.skills.includes(skill)) return false;
    if (origin !== 'all' && p.origin !== origin) return false;
    if (q) {
      const hay = [p.title, p.author, p.description, ...p.skills.map(skillLabel)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const shelves = BANDS.map((band) => ({
    band,
    pieces: shown.filter((p) => bandOf(p.level) === band.id).sort((a, b) => a.level - b.level || a.title.localeCompare(b.title, localeTag())),
  })).filter((s) => s.pieces.length > 0);

  const togglePreview = (piece: LibraryPiece) => {
    if (playingId === piece.id) {
      synth.stopPreview();
      setPlayingId(null);
      return;
    }
    synth.stopPreview();
    synth.ensure();
    const score = effective.get(piece.id)?.score ?? piece.score;
    const started = synth.playNotes(previewEvents(score), () => setPlayingId((id) => (id === piece.id ? null : id)));
    setPlayingId(started ? piece.id : null);
  };

  const toggleFavorite = (id: string) => {
    const next = favorites.has(id) ? profile.favorites.filter((f) => f !== id) : [...profile.favorites, id];
    void updateProfile({ favorites: next });
  };

  const storeImported = async (title: string, format: ImportedPiece['format'], fileName: string, score: Score) => {
    const piece: ImportedPiece = {
      id: newId('imp'),
      profileId: profile.id,
      title,
      format,
      fileName,
      addedAt: Date.now(),
      score,
    };
    await saveImported(piece);
    setNotice({ rawId: piece.id, title, format, measures: score.measures.length, issues: score.issues });
  };

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError(null);
    setNotice(null);
    setPendingMidi(null);
    setPendingAudio(null);
    if (isAudioFile(file)) {
      setPendingAudio(file);
      return;
    }
    if (file.size > IMPORT_LIMITS.maxFileBytes) {
      const mb = (IMPORT_LIMITS.maxFileBytes / (1024 * 1024)).toFixed(0);
      setImportError(tr('«{0}» è troppo grande: il limite per l’importazione è {1} MB.', file.name, mb));
      return;
    }
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const outcome = await openFile(file.name, bytes);
      if (outcome.kind === 'musicxml') {
        await storeImported(outcome.title, 'musicxml', file.name, outcome.score);
      } else {
        const choices: Record<number, TrackChoice> = {};
        for (const track of outcome.parsed.tracks) choices[track.index] = outcome.suggested[track.index] ?? 'none';
        setPendingMidi({ fileName: file.name, title: outcome.title, parsed: outcome.parsed, choices });
      }
    } catch (err) {
      setImportError(importErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const midiChosen = pendingMidi
    ? pendingMidi.parsed.tracks.filter((t) => pendingMidi.choices[t.index] !== 'none' && pendingMidi.choices[t.index])
    : [];
  const midiHands = midiChosen.map((t) => pendingMidi?.choices[t.index]);
  let midiProblem: string | null = null;
  if (pendingMidi) {
    if (midiChosen.length === 0) midiProblem = tr('Scegli almeno una traccia da suonare.');
    else if (midiChosen.length > IMPORT_LIMITS.maxMidiTracks)
      midiProblem = tr('Scegli al massimo {0} tracce: una per mano.', IMPORT_LIMITS.maxMidiTracks);
    else if (midiHands.includes('both') && midiChosen.length > 1)
      midiProblem = tr('«Due mani» va bene con una sola traccia: togli le altre.');
    else if (new Set(midiHands).size !== midiHands.length)
      midiProblem = tr('Hai assegnato due tracce alla stessa mano: scegline una per mano.');
  }

  const confirmMidi = async () => {
    if (!pendingMidi || midiProblem) return;
    setBusy(true);
    try {
      for (const item of chosenItems(pendingMidi.title, midiResults, midiVersions)) {
        await storeImported(item.title, 'midi', pendingMidi.fileName, item.score);
      }
      setPendingMidi(null);
    } catch (err) {
      setImportError(importErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const removeImported = async (piece: LibraryPiece) => {
    if (playingId === piece.id) {
      synth.stopPreview();
      setPlayingId(null);
    }
    setConfirmDelete(null);
    if (favorites.has(piece.id)) await updateProfile({ favorites: profile.favorites.filter((f) => f !== piece.id) });
    await deleteImported(rawImportedId(piece.id));
  };

  const noticePiece = notice
    ? library.find((p) => p.origin === 'imported' && rawImportedId(p.id) === notice.rawId)
    : undefined;

  return (
    <div className="stack">
      <h1>{tr('Libreria')}</h1>

      {packErrors.length > 0 && (
        <div className="banner warn" role="status">
          <p>
            {rich('{0} perché il loro manifesto non è valido:', <b>{tr('Alcuni contenuti non sono stati caricati')}</b>)}
          </p>
          <ul>
            {packErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="card" aria-labelledby="lib-import">
        <h2 id="lib-import">{tr('Importa un tuo brano')}</h2>
        <p className="small muted">{SUPPORTED_FORMATS_TEXT}</p>
        <div className="row">
          <label className="btn" htmlFor="lib-file">
            {busy ? tr('Lettura in corso…') : tr('Scegli un file: audio, MIDI o MusicXML')}
          </label>
          <input
            id="lib-file"
            ref={fileRef}
            type="file"
            accept={`${ACCEPTED_EXTENSIONS},${AUDIO_EXTENSIONS.map((e) => `.${e}`).join(',')}`}
            onChange={(e) => void onFile(e)}
            disabled={busy}
            className="visually-hidden"
          />
          <span className="small muted">{tr('Il file resta su questo dispositivo: non viene caricato da nessuna parte.')}</span>
        </div>

        {importError && (
          <div className="banner error" role="alert">
            <p>{importError}</p>
          </div>
        )}

        {pendingAudio && (
          <AudioImport
            key={`${pendingAudio.name}-${pendingAudio.lastModified}-${pendingAudio.size}`}
            file={pendingAudio}
            onClose={() => setPendingAudio(null)}
            onAdd={async (items) => {
              for (const item of items) await storeImported(item.title, 'audio', pendingAudio.name, item.score);
              setPendingAudio(null);
            }}
          />
        )}

        {pendingMidi && (
          <div className="banner info">
            <p>
              <b>{tr('«{0}» è un file MIDI.', pendingMidi.title)}</b>{' '}
              {rich('L’app lo trasforma in {0}. Un MIDI contiene solo le note suonate, quindi ritmo e dita sono una proposta. Scegli quali tracce suonare e con quale mano (al massimo {1}).', <b>{tr('spartito, tasti e mani')}</b>, IMPORT_LIMITS.maxMidiTracks)}
            </p>
            <table className="data">
              <thead>
                <tr>
                  <th scope="col">{tr('Traccia')}</th>
                  <th scope="col">{tr('Note')}</th>
                  <th scope="col">{tr('Estensione')}</th>
                  <th scope="col">{tr('Uso')}</th>
                </tr>
              </thead>
              <tbody>
                {pendingMidi.parsed.tracks.map((track) => (
                  <tr key={track.index}>
                    <td>{tr('{0} · canale {1}', track.name || tr('Traccia {0}', track.index + 1), track.channel)}</td>
                    <td>{track.notes.length}</td>
                    <td>
                      {track.notes.length > 0
                        ? `${midiNameWithOctave(track.low, profile.naming)} – ${midiNameWithOctave(track.high, profile.naming)}`
                        : '—'}
                    </td>
                    <td>
                      <select
                        className="inline"
                        aria-label={tr('Uso della traccia {0}', track.name || track.index + 1)}
                        value={pendingMidi.choices[track.index] ?? 'none'}
                        onChange={(e) =>
                          setPendingMidi({
                            ...pendingMidi,
                            choices: { ...pendingMidi.choices, [track.index]: e.target.value as TrackChoice },
                          })
                        }
                      >
                        <option value="none">{tr('Non usare')}</option>
                        <option value="R">{tr('Mano destra')}</option>
                        <option value="L">{tr('Mano sinistra')}</option>
                        <option value="both">{tr('Due mani (le divide l’app)')}</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pendingMidi.parsed.percussionNotes > 0 && (
              <p className="small">{tr('Le {0} note di percussione (canale 10) vengono ignorate.', pendingMidi.parsed.percussionNotes)}</p>
            )}
            <p className="small">
              {tr('L’assegnazione delle mani è una tua scelta, non un’informazione contenuta nel file: potrai correggerla anche dopo.')}
            </p>
            {midiProblem ? (
              <p className="small">{midiProblem}</p>
            ) : (
              <VersionTable
                results={midiResults}
                hints={{
                  easy: tr('una nota per mano, ritmo semplice'),
                  medium: tr('al massimo due note per mano, ritmo semplificato'),
                  full: tr('tutte le note del file'),
                }}
                chosen={midiVersions}
                onChoose={setMidiVersions}
              />
            )}
            <div className="row">
              <button type="button" className="btn primary" disabled={!!midiProblem || busy || !midiResults.some((r) => r.score && midiVersions.includes(r.version))} onClick={() => void confirmMidi()}>
                {tr('Aggiungi alla libreria')}
              </button>
              <button type="button" className="btn ghost" onClick={() => setPendingMidi(null)}>
                {tr('Annulla')}
              </button>
            </div>
          </div>
        )}

        {notice && (
          <div className="banner ok" role="status">
            <p>
              <b>{tr('Importato «{0}»', notice.title)}</b> · {plural(notice.measures, tr('battuta'), tr('battute'))} ·{' '}
              {notice.format === 'musicxml' ? tr('spartito e tastiera') : tr('spartito trascritto, tastiera e mani')}
            </p>
            {notice.issues.length > 0 && (
              <>
                <p className="small">{tr('Cosa abbiamo trovato nel file:')}</p>
                <ul className="small">
                  {notice.issues.map((issue) => (
                    <li key={issue.code}>
                      {issue.severity === 'sequence' ? <b>{tr('Da confermare prima della pratica:')} </b> : null}
                      {issue.message}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {noticePiece && (
              <button
                type="button"
                className="btn primary"
                onClick={() => navigate({ name: 'practice', pieceId: noticePiece.id })}
              >{tr('Apri «{0}»', notice.title)}</button>
            )}
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="lib-filters">
        <h2 id="lib-filters" className="visually-hidden">
          {tr('Cerca e filtra')}
        </h2>
        <div className="filters">
          <label className="field">
            <span>{tr('Cerca')}</span>
            <input
              className="inline"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('Titolo, autore, abilità')}
            />
          </label>
          <label className="field">
            <span>{tr('Difficoltà')}</span>
            <select
              className="inline"
              value={String(level)}
              onChange={(e) => setLevel(e.target.value as 'all' | Band)}
            >
              <option value="all">{tr('Tutte')}</option>
              {BANDS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{tr('Mani')}</span>
            <select className="inline" value={hands} onChange={(e) => setHands(e.target.value as HandsFilter)}>
              <option value="all">{tr('Tutte')}</option>
              <option value="one">{tr('Una mano')}</option>
              <option value="two">{tr('Due mani')}</option>
            </select>
          </label>
          <label className="field">
            <span>{tr('Durata')}</span>
            <select className="inline" value={duration} onChange={(e) => setDuration(e.target.value as DurationFilter)}>
              <option value="all">{tr('Tutte')}</option>
              <option value="short">{tr('Fino a 30 secondi')}</option>
              <option value="medium">{tr('Da 30 secondi a 1 minuto')}</option>
              <option value="long">{tr('Più di 1 minuto')}</option>
            </select>
          </label>
          <label className="field">
            <span>{tr('Abilità')}</span>
            <select className="inline" value={skill} onChange={(e) => setSkill(e.target.value)}>
              <option value="all">{tr('Tutte')}</option>
              {skills.map((s) => (
                <option key={s} value={s}>
                  {skillLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{tr('Provenienza')}</span>
            <select className="inline" value={origin} onChange={(e) => setOrigin(e.target.value as OriginFilter)}>
              <option value="all">{tr('Tutti i brani')}</option>
              <option value="pack">{tr('Libreria dell’app')}</option>
              <option value="imported">{tr('Importati da te')}</option>
            </select>
          </label>
          <label className="choice">
            <input type="checkbox" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} />
            <span>{tr('Solo preferiti')}</span>
          </label>
        </div>
        <p className="small muted" role="status">{tr('{0} di {1} brani', shown.length, library.length)}</p>
      </section>

      {shown.length === 0 ? (
        <p className="muted">{tr('Nessun brano corrisponde ai filtri scelti.')}</p>
      ) : (
        shelves.map(({ band, pieces }) => (
        <section key={band.id} aria-labelledby={`band-${band.id}`}>
          <div className="band-head">
            <h2 id={`band-${band.id}`}>
              {band.label} <span className="small muted">({pieces.length})</span>
            </h2>
            <p className="small muted">{band.hint}</p>
          </div>
          <div className="grid two">
          {pieces.map((piece) => {
            const eff = effective.get(piece.id);
            const fav = favorites.has(piece.id);
            const progress = pieceProgress.find((p) => p.pieceId === piece.id);
            return (
              <article className="piece-card" key={piece.id} aria-label={piece.title}>
                <div className="spread">
                  <div>
                    <h3>{piece.title}</h3>
                    <p className="small muted">{piece.author}</p>
                  </div>
                  <button
                    type="button"
                    className="fav"
                    aria-pressed={fav}
                    aria-label={tr('Preferito: {0}', piece.title)}
                    onClick={() => toggleFavorite(piece.id)}
                  >
                    {/* Lo stato (premuto o no) lo dice aria-pressed: il nome resta lo stesso. */}
                    <span aria-hidden="true">{fav ? '★' : '☆'}</span> {tr('Preferito')}
                  </button>
                </div>

                {piece.description && <p className="small">{piece.description}</p>}

                <div className="row">
                  <span className="level">
                    <LevelMeter level={piece.level} />
                    {levelLabel(piece.level)}
                  </span>
                  <span className="chip">{piece.twoHands ? tr('Due mani') : tr('Una mano')}</span>
                  <span className="chip">{tr('{0} · {1} battute', formatDuration(piece.durationSec), piece.measures)}</span>
                  {piece.format === 'midi' && <span className="chip">{tr('MIDI · spartito trascritto')}</span>}
                  {piece.format === 'audio' && <span className="chip">{tr('Audio · spartito trascritto')}</span>}
                  {progress && progress.attempts > 0 && <span className="chip ok">{tr('Già provato')}</span>}
                </div>

                {piece.levelReasons.length > 0 && (
                  <p className="small muted">
                    {piece.levelEstimated ? tr('Difficoltà stimata per: ') : tr('Impegno: ')}
                    {piece.levelReasons.join(', ')}
                  </p>
                )}
                {piece.skills.length > 0 && (
                  <p className="small muted">{tr('Abilità: {0}', piece.skills.map(skillLabel).join(', '))}</p>
                )}

                <p className="small">
                  {eff?.fits ? (
                    <span className="badge ok">{tr('✓ Suonabile sul tuo strumento')}</span>
                  ) : (
                    <span className="badge warn">{tr('! Richiede tasti fuori estensione')}</span>
                  )}
                  {eff && eff.transposedBy !== 0 ? tr(' Versione trasposta: {0}.', transposeLabel(eff.transposedBy)) : ''}
                </p>

                <details>
                  <summary>{tr('Fonte e licenza')}</summary>
                  <p className="small">
                    <b>{tr('Fonte:')}</b> {piece.source}
                  </p>
                  <p className="small">
                    <b>{tr('Licenza:')}</b> {piece.license}
                  </p>
                  <p className="small">
                    <b>{tr('Arrangiamento:')}</b> {piece.arrangement}
                  </p>
                  <p className="small muted">{piece.packName}</p>
                </details>

                <div className="actions">
                  <button
                    type="button"
                    className="btn"
                    aria-pressed={playingId === piece.id}
                    aria-label={
                      playingId === piece.id
                        ? tr('Ferma l\'anteprima di «{0}»', piece.title)
                        : tr('Anteprima di «{0}»', piece.title)
                    }
                    disabled={!synth.available}
                    onClick={() => togglePreview(piece)}
                  >
                    {playingId === piece.id ? tr('■ Ferma') : tr('▶ Anteprima')}
                  </button>
                  <button
                    type="button"
                    className="btn primary"
                    aria-label={tr('Apri «{0}»', piece.title)}
                    onClick={() => navigate({ name: 'practice', pieceId: piece.id })}
                  >
                    {tr('Apri')}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    aria-label={tr('Impara a pezzi «{0}»', piece.title)}
                    onClick={() => navigate({ name: 'learn', pieceId: piece.id })}
                  >
                    {tr('Impara a pezzi')}
                  </button>
                  {piece.origin === 'imported' &&
                    (confirmDelete === piece.id ? (
                      <>
                        <button type="button" className="btn danger" onClick={() => void removeImported(piece)}>
                          {tr('Conferma eliminazione')}
                        </button>
                        <button type="button" className="btn ghost" onClick={() => setConfirmDelete(null)}>
                          {tr('Annulla')}
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn ghost" onClick={() => setConfirmDelete(piece.id)}>
                        {tr('Elimina')}
                      </button>
                    ))}
                </div>
              </article>
            );
          })}
          </div>
        </section>
        ))
      )}
    </div>
  );
}
