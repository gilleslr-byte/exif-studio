import {
  GROUP_LABELS,
  isEntryModified,
  type ExifEntry,
  type ExifGroup,
} from './exif';

export type SortKey = 'name' | 'type' | 'state' | 'value';
export type SortDirection = 'asc' | 'desc';

export interface SortState {
  key: SortKey;
  direction: SortDirection;
}

export type ColumnFilters = Record<SortKey, string>;

export const EMPTY_COLUMN_FILTERS: ColumnFilters = {
  name: '',
  type: '',
  state: '',
  value: '',
};

export type EntryState = 'present' | 'absent' | 'requested';

const ENTRY_STATE_LABELS: Record<EntryState, string> = {
  present: 'Présent',
  absent: 'Absent',
  requested: 'À ajouter',
};

export function getEntryState(entry: ExifEntry): EntryState {
  if (!entry.isNew) {
    return 'present';
  }
  return isEntryModified(entry) ? 'requested' : 'absent';
}

export function getEntryStateLabel(state: EntryState): string {
  return ENTRY_STATE_LABELS[state];
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr')
    .trim();
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
}

function compareEntries(a: ExifEntry, b: ExifEntry, key: SortKey): number {
  if (key === 'name') {
    return compareText(a.name, b.name);
  }
  if (key === 'type') {
    return compareText(a.type, b.type) || compareText(a.name, b.name);
  }
  if (key === 'state') {
    return compareText(
      getEntryStateLabel(getEntryState(a)),
      getEntryStateLabel(getEntryState(b)),
    );
  }
  return compareText(a.text, b.text);
}

export interface EntrySelectionOptions {
  query: string;
  group: ExifGroup | 'all';
  filters: ColumnFilters;
  sort: SortState | null;
}

export function selectEntries(
  entries: ExifEntry[],
  options: EntrySelectionOptions,
): ExifEntry[] {
  const query = normalize(options.query);
  const filters = {
    name: normalize(options.filters.name),
    type: normalize(options.filters.type),
    state: normalize(options.filters.state),
    value: normalize(options.filters.value),
  };
  const matches = (value: string, filter: string) =>
    filter.length === 0 || normalize(value).includes(filter);

  const filtered = entries.filter((entry) => {
    if (options.group !== 'all' && entry.group !== options.group) {
      return false;
    }
    if (
      query &&
      !normalize(
        [entry.name, entry.text, String(entry.id), GROUP_LABELS[entry.group]].join(' '),
      ).includes(query)
    ) {
      return false;
    }
    if (!matches(entry.name, filters.name)) {
      return false;
    }
    if (!matches(entry.type, filters.type)) {
      return false;
    }
    if (!matches(getEntryStateLabel(getEntryState(entry)), filters.state)) {
      return false;
    }
    if (!matches(entry.text, filters.value)) {
      return false;
    }
    return true;
  });

  if (!options.sort) {
    return filtered;
  }

  const { key, direction } = options.sort;
  return [...filtered].sort((a, b) => {
    const result = compareEntries(a, b, key);
    if (result !== 0) {
      return direction === 'asc' ? result : -result;
    }
    return compareText(a.name, b.name);
  });
}
