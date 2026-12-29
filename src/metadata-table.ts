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

type FilterOperator = '>=' | '<=' | '!=' | '>' | '<' | '=';

function parseFilter(filter: string): { operator: FilterOperator; operand: string } | null {
  const match = filter.trim().match(/^(>=|<=|!=|>|<|=)\s*(.*)$/);
  if (!match) {
    return null;
  }
  return { operator: match[1] as FilterOperator, operand: match[2] };
}

function numericValues(value: string): number[] {
  const values: number[] = [];
  const rationalPattern = /(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)/g;
  for (const match of value.matchAll(rationalPattern)) {
    const numerator = Number(match[1]);
    const denominator = Number(match[2]);
    if (denominator !== 0) {
      values.push(numerator / denominator);
    }
  }
  const remaining = value.replace(rationalPattern, ' ');
  for (const match of remaining.matchAll(/-?\d+(?:\.\d+)?/g)) {
    values.push(Number(match[0]));
  }
  return values;
}

function approximatelyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

function compareNumericValues(
  values: number[],
  operand: string,
  operator: FilterOperator,
): boolean {
  const operands = numericValues(operand);
  if (values.length === 0 || operands.length === 0) {
    return false;
  }
  const hasEqualValue = () =>
    values.some((value) =>
      operands.some((operandValue) => approximatelyEqual(value, operandValue)),
    );
  if (operator === '=') {
    return hasEqualValue();
  }
  if (operator === '!=') {
    return !hasEqualValue();
  }
  return values.some((value) =>
    operands.some((operandValue) => {
      if (operator === '>') {
        return value > operandValue;
      }
      if (operator === '<') {
        return value < operandValue;
      }
      if (operator === '>=') {
        return value >= operandValue;
      }
      return value <= operandValue;
    }),
  );
}

export function matchesColumnFilter(value: string, filter: string): boolean {
  const parsed = parseFilter(filter);
  if (!parsed) {
    return normalize(value).includes(normalize(filter));
  }
  const { operator, operand } = parsed;
  const values = numericValues(value);
  const operands = numericValues(operand);
  if (values.length > 0 && operands.length > 0) {
    return compareNumericValues(values, operand, operator);
  }
  if (operator === '=' || operator === '!=') {
    const equal = normalize(value) === normalize(operand);
    return operator === '=' ? equal : !equal;
  }
  return false;
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
}

function entryValue(entry: ExifEntry): string {
  return entry.isNew && !isEntryModified(entry) ? '' : entry.text;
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
  return compareText(entryValue(a), entryValue(b));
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
  const filters = options.filters;
  const matches = matchesColumnFilter;

  const filtered = entries.filter((entry) => {
    if (options.group !== 'all' && entry.group !== options.group) {
      return false;
    }
    if (
      query &&
      !normalize(
        [entry.name, entryValue(entry), String(entry.id), GROUP_LABELS[entry.group]].join(' '),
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
    if (!matches(entryValue(entry), filters.value)) {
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
