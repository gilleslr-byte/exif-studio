import { useMemo, useRef, useState } from 'react';
import {
  EXIF_GROUPS,
  GROUP_LABELS,
  buildUpdatedExif,
  countModifiedEntries,
  entriesFromExif,
  isEntryModified,
  readExif,
  writeExif,
  type ExifEntry,
  type ExifGroup,
  type ExifObject,
} from './exif';
import {
  EMPTY_COLUMN_FILTERS,
  getEntryState,
  getEntryStateLabel,
  selectEntries,
  type ColumnFilters,
  type SortKey,
  type SortState,
} from './metadata-table';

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

interface ColumnHeaderProps {
  label: string;
  sortKey: SortKey;
  sort: SortState | null;
  filter: string;
  onSort: (key: SortKey) => void;
  onFilterChange: (key: SortKey, value: string) => void;
}

function ColumnHeader({
  label,
  sortKey,
  sort,
  filter,
  onSort,
  onFilterChange,
}: ColumnHeaderProps) {
  const direction = sort?.key === sortKey ? sort.direction : null;
  return (
    <div className="column-header">
      <button
        type="button"
        className="sort-button"
        onClick={() => onSort(sortKey)}
        aria-label={`Trier par ${label}`}
      >
        {label}
        <span aria-hidden="true">
          {direction === 'asc' ? '↑' : direction === 'desc' ? '↓' : '↕'}
        </span>
      </button>
      <input
        value={filter}
        onChange={(event) => onFilterChange(sortKey, event.target.value)}
        placeholder={sortKey === 'value' ? 'Ex. > 100' : 'Filtrer…'}
        aria-label={`Filtrer par ${label}`}
      />
    </div>
  );
}

interface MetadataTableProps {
  entries: ExifEntry[];
  sort: SortState | null;
  filters: ColumnFilters;
  onChange: (key: string, text: string) => void;
  onRequestAdd: (key: string) => void;
  onSort: (key: SortKey) => void;
  onFilterChange: (key: SortKey, value: string) => void;
}

function MetadataTable({
  entries,
  sort,
  filters,
  onChange,
  onRequestAdd,
  onSort,
  onFilterChange,
}: MetadataTableProps) {
  return (
    <div className="table-wrapper">
      <table>
        <thead>
          <tr>
            <th scope="col">
              <ColumnHeader
                label="Champ"
                sortKey="name"
                sort={sort}
                filter={filters.name}
                onSort={onSort}
                onFilterChange={onFilterChange}
              />
            </th>
            <th scope="col">
              <ColumnHeader
                label="Type"
                sortKey="type"
                sort={sort}
                filter={filters.type}
                onSort={onSort}
                onFilterChange={onFilterChange}
              />
            </th>
            <th scope="col">
              <ColumnHeader
                label="État"
                sortKey="state"
                sort={sort}
                filter={filters.state}
                onSort={onSort}
                onFilterChange={onFilterChange}
              />
            </th>
            <th scope="col">
              <ColumnHeader
                label="Valeur"
                sortKey="value"
                sort={sort}
                filter={filters.value}
                onSort={onSort}
                onFilterChange={onFilterChange}
              />
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const modified = isEntryModified(entry);
            const state = getEntryState(entry);
            const showSuggestion = entry.isNew && !modified;
            return (
              <tr key={entry.key} className={modified ? 'modified-row' : undefined}>
                <td>
                  <div className="tag-name">
                    {entry.name}
                    {modified && <span className="modified-dot" title="Champ modifié" />}
                  </div>
                  <div className="tag-meta">ID {entry.id}</div>
                </td>
                <td>
                  <span className="type-badge">{entry.type}</span>
                </td>
                <td>
                  <span className={`state-badge ${state}`}>{getEntryStateLabel(state)}</span>
                </td>
                <td>
                  <div className="value-editor">
                    <input
                      aria-label={entry.name}
                      className={entry.type === 'Undefined' ? 'mono' : undefined}
                      value={showSuggestion ? '' : entry.text}
                      placeholder={showSuggestion ? entry.text : undefined}
                      onChange={(event) => onChange(entry.key, event.target.value)}
                      spellCheck={false}
                    />
                    {showSuggestion && (
                      <button
                        type="button"
                        className="button secondary small-button"
                        onClick={() => onRequestAdd(entry.key)}
                      >
                        Ajouter
                      </button>
                    )}
                  </div>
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
  const [sort, setSort] = useState<SortState | null>(null);
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(EMPTY_COLUMN_FILTERS);
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const modifiedCount = countModifiedEntries(entries);
  const presentCount = entries.filter((entry) => !entry.isNew).length;

  const filteredEntries = useMemo(
    () =>
      selectEntries(entries, {
        query: search,
        group: groupFilter,
        filters: columnFilters,
        sort,
      }),
    [entries, groupFilter, search, columnFilters, sort],
  );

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
      setSort(null);
      setColumnFilters(EMPTY_COLUMN_FILTERS);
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

  function requestAddEntry(key: string) {
    setEntries((current) =>
      current.map((entry) =>
        entry.key === key ? { ...entry, originalText: undefined } : entry,
      ),
    );
    setError('');
    setSuccess('');
  }

  function resetEntries() {
    if (originalExif) {
      setEntries(entriesFromExif(originalExif));
    }
    setError('');
    setSuccess('');
  }

  function toggleSort(key: SortKey) {
    setSort((current) => {
      if (current?.key !== key) {
        return { key, direction: 'asc' };
      }
      return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
    });
  }

  function updateColumnFilter(key: SortKey, value: string) {
    setColumnFilters((current) => ({ ...current, [key]: value }));
  }

  async function saveJpeg() {
    if (!originalBytes || !originalExif) {
      return;
    }
    setError('');
    setSuccess('');
    try {
      const updatedExif = buildUpdatedExif(originalExif, entries);
      const output = writeExif(originalBytes, updatedExif);
      const outputName = outputFileName(fileName);
      if (window.electronAPI) {
        const result = await window.electronAPI.saveJpeg(outputName, output);
        if (!result.saved) {
          setSuccess('Enregistrement annulé.');
          return;
        }
        setOriginalBytes(output);
        setOriginalExif(updatedExif);
        setEntries(entriesFromExif(updatedExif));
        setSuccess(`JPEG enregistré : ${result.filePath ?? outputName}`);
        return;
      }

      const blob = new Blob([output.slice().buffer as ArrayBuffer], {
        type: 'image/jpeg',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = outputName;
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
              <p>Toutes les balises EXIF standard sont affichées, même les champs absents.</p>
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
                  {formatFileSize(originalBytes.length)} · {presentCount} EXIF existants · {entries.length} champs standard affichés
                </p>
                <div className="file-actions">
                  <button className="button secondary" onClick={resetEntries} disabled={modifiedCount === 0}>
                    Réinitialiser
                  </button>
                  <button
                    className="button primary"
                    onClick={() => void saveJpeg()}
                    disabled={modifiedCount === 0}
                  >
                    {modifiedCount > 0
                      ? `Enregistrer le JPEG (${modifiedCount})`
                      : 'Enregistrer le JPEG'}
                  </button>
                </div>
              </div>
            </section>

            {presentCount === 0 && (
              <div className="alert info">
                Cette photo ne contient aucun EXIF standard reconnu. Tous les champs sont affichés :
                modifiez une valeur ou cliquez sur <strong>Ajouter</strong> pour l’insérer dans le JPEG.
              </div>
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

            {sections.length === 0 && (
              <section className="empty-state">
                <h2>Aucun résultat</h2>
                <p>Essayez une autre recherche ou un autre groupe.</p>
              </section>
            )}

            {sections.map((section) => (
              <section className="metadata-section" key={section.group}>
                <div className="section-header">
                  <h2>{GROUP_LABELS[section.group]}</h2>
                  <span>
                    {section.entries.filter((entry) => !entry.isNew).length} présents · {section.entries.length} champs
                  </span>
                </div>
                <MetadataTable
                  entries={section.entries}
                  sort={sort}
                  filters={columnFilters}
                  onChange={updateEntry}
                  onRequestAdd={requestAddEntry}
                  onSort={toggleSort}
                  onFilterChange={updateColumnFilter}
                />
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
