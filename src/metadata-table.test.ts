import piexif from 'piexifjs';
import { describe, expect, it } from 'vitest';
import { createEmptyExif, entriesFromExif } from './exif';
import { FRENCH_TAG_NAMES, translateTagName } from './exif-translations';
import {
  EMPTY_COLUMN_FILTERS,
  matchesColumnFilter,
  selectEntries,
} from './metadata-table';

function createEntries() {
  const exif = createEmptyExif();
  exif['0th'][String(piexif.ImageIFD.Make)] = 'Canon';
  exif['0th'][String(piexif.ImageIFD.Model)] = 'EOS';
  return entriesFromExif(exif);
}

describe('traduction des balises EXIF', () => {
  it('traduit toutes les balises standard en français', () => {
    for (const group of ['Image', 'Exif', 'GPS', 'Interop'] as const) {
      for (const definition of Object.values(piexif.TAGS[group])) {
        expect(FRENCH_TAG_NAMES[definition.name]).toBeDefined();
      }
    }
    expect(translateTagName('Make')).toBe('Marque');
    expect(translateTagName('NomInconnu')).toBe('NomInconnu');
    expect(
      createEntries().find(
        (entry) => entry.group === '0th' && entry.id === piexif.ImageIFD.Make,
      )?.name,
    ).toBe('Marque');
  });
});

describe('filtres et tris des colonnes', () => {
  it('filtre les champs avec leurs noms français', () => {
    const selected = selectEntries(createEntries(), {
      query: '',
      group: '0th',
      filters: { ...EMPTY_COLUMN_FILTERS, name: 'marque' },
      sort: null,
    });
    expect(selected.some((entry) => entry.id === piexif.ImageIFD.Make)).toBe(true);
    expect(selected.some((entry) => entry.id === piexif.ImageIFD.Model)).toBe(false);
  });

  it('trie les noms dans les deux sens', () => {
    const entries = createEntries().filter(
      (entry) =>
        entry.group === '0th' &&
        (entry.id === piexif.ImageIFD.Make || entry.id === piexif.ImageIFD.Model),
    );
    const ascending = selectEntries(entries, {
      query: '',
      group: '0th',
      filters: EMPTY_COLUMN_FILTERS,
      sort: { key: 'name', direction: 'asc' },
    });
    const descending = selectEntries(entries, {
      query: '',
      group: '0th',
      filters: EMPTY_COLUMN_FILTERS,
      sort: { key: 'name', direction: 'desc' },
    });
    expect(ascending.map((entry) => entry.name)).toEqual(['Marque', 'Modèle']);
    expect(descending.map((entry) => entry.name)).toEqual(['Modèle', 'Marque']);
  });

  it('filtre par état, type et valeur', () => {
    const entries = createEntries();
    const absent = selectEntries(entries, {
      query: '',
      group: '0th',
      filters: { ...EMPTY_COLUMN_FILTERS, state: 'absent' },
      sort: null,
    });
    expect(absent.some((entry) => entry.id === piexif.ImageIFD.Orientation)).toBe(true);
    expect(absent.some((entry) => entry.id === piexif.ImageIFD.Make)).toBe(false);

    const byValue = selectEntries(entries, {
      query: '',
      group: '0th',
      filters: { ...EMPTY_COLUMN_FILTERS, value: 'EOS' },
      sort: null,
    });
    expect(byValue.map((entry) => entry.id)).toEqual([piexif.ImageIFD.Model]);

    const byType = selectEntries(entries, {
      query: '',
      group: '0th',
      filters: { ...EMPTY_COLUMN_FILTERS, type: 'ASCII' },
      sort: null,
    });
    expect(byType.some((entry) => entry.id === piexif.ImageIFD.Make)).toBe(true);
    expect(byType.some((entry) => entry.id === piexif.ImageIFD.Orientation)).toBe(false);
  });

  it('ignore les valeurs suggérées des champs absents dans les filtres', () => {
    const selected = selectEntries(createEntries(), {
      query: '',
      group: '0th',
      filters: { ...EMPTY_COLUMN_FILTERS, value: '1/1' },
      sort: null,
    });
    expect(selected.some((entry) => entry.id === piexif.ImageIFD.XResolution)).toBe(false);
  });

  it('prend en charge les comparaisons dans les filtres', () => {
    expect(matchesColumnFilter('300', '> 100')).toBe(true);
    expect(matchesColumnFilter('72', '< 100')).toBe(true);
    expect(matchesColumnFilter('300', '>= 300')).toBe(true);
    expect(matchesColumnFilter('72', '<= 72')).toBe(true);
    expect(matchesColumnFilter('1/2', '= 0.5')).toBe(true);
    expect(matchesColumnFilter('300', '!= 300')).toBe(false);
    expect(matchesColumnFilter('Canon', '= canon')).toBe(true);

    const exif = createEmptyExif();
    exif['0th'][String(piexif.ImageIFD.XResolution)] = [300, 1];
    exif['0th'][String(piexif.ImageIFD.YResolution)] = [72, 1];
    const selected = selectEntries(entriesFromExif(exif), {
      query: '',
      group: '0th',
      filters: { ...EMPTY_COLUMN_FILTERS, value: '> 100' },
      sort: null,
    });
    expect(selected.some((entry) => entry.id === piexif.ImageIFD.XResolution)).toBe(true);
    expect(selected.some((entry) => entry.id === piexif.ImageIFD.YResolution)).toBe(false);
  });
});
