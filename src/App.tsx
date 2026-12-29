import { useMemo, useRef, useState } from 'react';
import {
  EDITABLE_GROUPS,
  EXIF_GROUPS,
  GROUP_LABELS,
  buildUpdatedExif,
  countModifiedEntries,
  createNewEntry,
  defaultTextForTag,
  entriesFromExif,
  entryKey,
  getTagChoices,
  readExif,
  writeExif,
  type ExifEntry,
  type ExifGroup,
  type ExifObject,
} from './exif';

type GroupFilter = 'all' | ExifGroup;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur inattendue est survenue.';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} o`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} Ko`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function outputFileName(fileName: string): string {
  const match = fileName.match(/^(.*?)(\.jpe?g)$/i);
  if (!match) {
    return `${fileName}-exif.jpg`;
  }
  const base = match[1].replace(/-exif$/i, '');
  return `${base}-exif${match[2]}`;
}

interface AddFieldFormProps {
  entries: ExifEntry[];
  onAdd: (entry: ExifEntry) => void;
  onCancel: () => void;
}

function AddFieldForm({ entries, onAdd, onCancel }: AddFieldFormProps) {
  const [group, setGroup] = useState<ExifGroup>('0th');
  const [tagId, setTagId] = useState<number | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});

  const choices = useMemo(
    () =>
      getTagChoices(group).filter(
        (choice) =>
          !entries.some(
            (entry) => entry.group === group && entry.id === choice.id,
          ),
      ),
    [entries, group],
  );
  const selectedChoice =
    choices.find((choice) => choice.id === tagId) ?? choices[0];
  const selectedKey = selectedChoice
    ? entryKey(group, selectedChoice.id)
    : '';
  const text = selectedChoice
    ? (texts[selectedKey] ??
      defaultTextForTag(group, selectedChoice.id, selectedChoice.type))
    : '';

  return (
    <form
      className="add-panel"
      onSubmit={(event) => {
        event.preventDefault();
        if (!selectedChoice) {
          return;
        }
        onAdd({ ...createNewEntry(group, selectedChoice.id), text });
      }}
    >
      <div className="add-panel-heading">
        <div>
          <h3>Ajouter une métadonnée</h3>
          <p>Choisissez une balise EXIF standard et sa valeur initiale.</p>
        </div>
        <button type="button" className="icon-button" onClick={onCancel} aria-label="Fermer">
          ×
        </button>
      </div>
      <div className="form-grid">
        <label>
          Groupe
          <select
            value={group}
            onChange={(event) => {
              setGroup(event.target.value as ExifGroup);
              setTagId(null);
            }}
          >
            {EDITABLE_GROUPS.map((item) => (
              <option key={item} value={item}>
                {GROUP_LABELS[item]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Champ
          <select
            value={selectedChoice?.id ?? ''}
            onChange={(event) => setTagId(Number(event.target.value))}
            disabled={choices.length === 0}
          >
            {choices.length === 0 && <option value="">Tous les champs sont présents</option>}
            {choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.name} ({choice.type})
              </option>
            ))}
          </select>
        </label>
        <label className="wide-field">
          Valeur initiale
          <input
            value={text}
            onChange={(event) =>
              setTexts((current) => ({ ...current, [selectedKey]: event.target.value }))
            }
            placeholder="Valeur de la métadonnée"
            disabled={!selectedChoice}
            spellCheck={false}
          />
        </label>
      </div>
      <div className="form-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="button primary" disabled={!selectedChoice}>
          Ajouter le champ
        </button>
      </div>
    </form>
  );
}

interface MetadataTableProps {
  entries: ExifEntry[];
  onChange: (key: string, text: string) => void;
}

function MetadataTable({ entries, onChange }: MetadataTableProps) {
  return (
    <div className="table-wrapper">
      <table>
        <thead>
          <tr>
            <th>Champ</th>
            <th>Valeur</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const modified = entry.isNew || entry.text !== entry.originalText;
            return (
              <tr key={entry.key} className={modified ? 'modified-row' : undefined}>
                <td>
                  <div className="tag-name">
                    {entry.name}
                    {modified && <span className="modified-dot" title="Champ modifié" />}
                  </div>
                  <div className="tag-meta">
                    ID {entry.id} · {entry.type}
                    {entry.isNew ? ' · nouveau' : ''}
                  </div>
                </td>
                <td>
                  <input
                    aria-label={entry.name}
                    className={entry.type === 'Undefined' ? 'mono' : undefined}
                    value={entry.text}
                    onChange={(event) => onChange(entry.key, event.target.value)}
                    spellCheck={false}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [originalBytes, setOriginalBytes] = useState<Uint8Array | null>(null);
  const [originalExif, setOriginalExif] = useState<ExifObject | null>(null);
  const [entries, setEntries] = useState<ExifEntry[]>([]);
  const [fileName, setFileName] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const modifiedCount = countModifiedEntries(entries);

  const filteredEntries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fr');
    return entries.filter((entry) => {
      if (groupFilter !== 'all' && entry.group !== groupFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return [entry.name, entry.text, String(entry.id), GROUP_LABELS[entry.group]]
        .join(' ')
        .toLocaleLowerCase('fr')
        .includes(query);
    });
  }, [entries, groupFilter, search]);

  const sections = useMemo(
    () =>
      EXIF_GROUPS.map((group) => ({
        group,
        entries: filteredEntries.filter((entry) => entry.group === group),
      })).filter((section) => section.entries.length > 0),
    [filteredEntries],
  );

  async function loadFile(file: File) {
    setError('');
    setSuccess('');
    const isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
    if (!isJpeg) {
      setError('Formats acceptés : JPEG (.jpg ou .jpeg).');
      return;
    }

    setIsReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const exif = readExif(bytes);
      setOriginalBytes(bytes);
      setOriginalExif(exif);
      setEntries(entriesFromExif(exif));
      setFileName(file.name);
      setPreviewUrl(URL.createObjectURL(file));
      setSearch('');
      setGroupFilter('all');
      setShowAdd(false);
    } catch (cause) {
      setError(`Impossible de lire ce JPEG : ${errorMessage(cause)}`);
    } finally {
      setIsReading(false);
    }
  }

  function updateEntry(key: string, text: string) {
    setEntries((current) =>
      current.map((entry) => (entry.key === key ? { ...entry, text } : entry)),
    );
    setSuccess('');
  }

  function resetEntries() {
    if (originalExif) {
      setEntries(entriesFromExif(originalExif));
    }
    setError('');
    setSuccess('');
  }

  function addEntry(entry: ExifEntry) {
    if (entries.some((item) => item.key === entry.key)) {
      setError('Ce champ existe déjà dans le fichier.');
      return;
    }
    setEntries((current) => [...current, entry]);
    setShowAdd(false);
    setError('');
    setSuccess('');
  }

  function saveJpeg() {
    if (!originalBytes || !originalExif) {
      return;
    }
    setError('');
    setSuccess('');
    try {
      const updatedExif = buildUpdatedExif(originalExif, entries);
      const output = writeExif(originalBytes, updatedExif);
      const blob = new Blob([output.slice().buffer as ArrayBuffer], {
        type: 'image/jpeg',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = outputFileName(fileName);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);

      setOriginalBytes(output);
      setOriginalExif(updatedExif);
      setEntries(entriesFromExif(updatedExif));
      setSuccess(
        'Le JPEG avec les EXIF modifiés a été téléchargé. Les données image sont inchangées.',
      );
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">EXIF</span>
          <span>Studio</span>
        </div>
        <span className="local-badge">Traitement 100 % local</span>
      </header>

      <main>
        <section className="hero">
          <p className="eyebrow">Métadonnées photo sans compromis</p>
          <h1>Modifiez les EXIF. Préservez la photo.</h1>
          <p className="hero-copy">
            Consultez et corrigez les métadonnées de vos JPEG sans réencoder ni dégrader
            l’image. Votre photo ne quitte jamais votre navigateur.
          </p>
        </section>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,.jpg,.jpeg"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              void loadFile(file);
            }
            event.target.value = '';
          }}
        />
        <label
          className="dropzone"
          tabIndex={0}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files[0];
            if (file) {
              void loadFile(file);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              fileInputRef.current?.click();
            }
          }}
        >
          <span className="upload-icon" aria-hidden="true">⇧</span>
          <strong>{isReading ? 'Lecture des EXIF…' : 'Glissez votre photo JPEG ici'}</strong>
          <span>ou cliquez pour la sélectionner · .jpg, .jpeg</span>
        </label>

        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        {success && (
          <div className="alert success" role="status">
            {success}
          </div>
        )}

        {!fileName && (
          <section className="features" aria-label="Fonctionnalités">
            <article>
              <span className="feature-icon">⌕</span>
              <h2>Visualisez tout</h2>
              <p>Image, appareil photo, GPS, interopérabilité et vignette dans une vue claire.</p>
            </article>
            <article>
              <span className="feature-icon">✎</span>
              <h2>Modifiez avec précision</h2>
              <p>Texte, nombres, fractions, coordonnées GPS et valeurs binaires typées.</p>
            </article>
            <article>
              <span className="feature-icon">◇</span>
              <h2>Zéro réencodage</h2>
              <p>Seuls les segments EXIF sont réécrits. Les données image restent identiques.</p>
            </article>
          </section>
        )}

        {fileName && originalBytes && (
          <>
            <section className="file-card">
              {previewUrl && <img className="preview" src={previewUrl} alt="Aperçu de la photo" />}
              <div className="file-details">
                <p className="eyebrow">Photo ouverte</p>
                <h2>{fileName}</h2>
                <p>
                  {formatFileSize(originalBytes.length)} · {entries.length} champ{entries.length > 1 ? 's' : ''} EXIF
                </p>
                <div className="file-actions">
                  <button className="button secondary" onClick={() => setShowAdd((value) => !value)}>
                    {showAdd ? 'Fermer' : 'Ajouter un champ'}
                  </button>
                  <button className="button secondary" onClick={resetEntries} disabled={modifiedCount === 0}>
                    Réinitialiser
                  </button>
                  <button
                    className="button primary"
                    onClick={saveJpeg}
                    disabled={modifiedCount === 0}
                  >
                    {modifiedCount > 0
                      ? `Enregistrer le JPEG (${modifiedCount})`
                      : 'Enregistrer le JPEG'}
                  </button>
                </div>
              </div>
            </section>

            {showAdd && (
              <AddFieldForm entries={entries} onAdd={addEntry} onCancel={() => setShowAdd(false)} />
            )}

            <section className="toolbar" aria-label="Filtres des métadonnées">
              <input
                className="search-input"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Rechercher un champ ou une valeur…"
                aria-label="Rechercher une métadonnée"
              />
              <select
                value={groupFilter}
                onChange={(event) => setGroupFilter(event.target.value as GroupFilter)}
                aria-label="Filtrer par groupe"
              >
                <option value="all">Tous les groupes</option>
                {EXIF_GROUPS.map((group) => (
                  <option key={group} value={group}>
                    {GROUP_LABELS[group]}
                  </option>
                ))}
              </select>
              <span className="result-count">
                {filteredEntries.length} / {entries.length} champ{entries.length > 1 ? 's' : ''}
              </span>
            </section>

            {entries.length === 0 && (
              <section className="empty-state">
                <h2>Aucune métadonnée EXIF standard</h2>
                <p>Cette photo ne contient pas de balises EXIF reconnues. Ajoutez un champ pour commencer.</p>
                <button className="button primary" onClick={() => setShowAdd(true)}>
                  Ajouter une métadonnée
                </button>
              </section>
            )}

            {entries.length > 0 && sections.length === 0 && (
              <section className="empty-state">
                <h2>Aucun résultat</h2>
                <p>Essayez une autre recherche ou un autre groupe.</p>
              </section>
            )}

            {sections.map((section) => (
              <section className="metadata-section" key={section.group}>
                <div className="section-header">
                  <h2>{GROUP_LABELS[section.group]}</h2>
                  <span>{section.entries.length} champ{section.entries.length > 1 ? 's' : ''}</span>
                </div>
                <MetadataTable entries={section.entries} onChange={updateEntry} />
              </section>
            ))}
          </>
        )}
      </main>

      <footer>
        <span>EXIF Studio</span>
        <span>Les photos sont lues et écrites localement, sans serveur.</span>
      </footer>
    </div>
  );
}
