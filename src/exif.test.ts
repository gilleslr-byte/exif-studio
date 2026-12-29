import { encode } from 'jpeg-js';
import piexif from 'piexifjs';
import { describe, expect, it } from 'vitest';
import {
  buildUpdatedExif,
  bytesToBinaryString,
  bytesToHex,
  countModifiedEntries,
  createEmptyExif,
  entriesFromExif,
  formatExifValue,
  hexToBinaryString,
  parseExifValue,
  readExif,
  writeExif,
  type ExifEntry,
} from './exif';

function createJpegBytes(): Uint8Array {
  const image = encode(
    {
      data: new Uint8Array([255, 0, 0, 255]),
      width: 1,
      height: 1,
    },
    90,
  );
  return new Uint8Array(image.data);
}

function replaceEntry(
  entries: ExifEntry[],
  group: ExifEntry['group'],
  id: number,
  text: string,
): ExifEntry[] {
  return entries.map((entry) =>
    entry.group === group && entry.id === id ? { ...entry, text } : entry,
  );
}

describe('conversion des valeurs EXIF', () => {
  it('formate et analyse les nombres et les fractions', () => {
    expect(
      formatExifValue([1, 2], 'Rational', 'Exif', piexif.ExifIFD.ExposureTime),
    ).toBe('1/2');
    expect(
      parseExifValue('1/2', 'Rational', 'Exif', piexif.ExifIFD.ExposureTime, [1, 2]),
    ).toEqual([1, 2]);
    expect(
      parseExifValue('0.5', 'Rational', 'Exif', piexif.ExifIFD.ExposureTime, [1, 2]),
    ).toEqual([1, 2]);
    expect(
      parseExifValue('1, 2, 3', 'Byte', 'GPS', piexif.GPSIFD.GPSVersionID, [2, 3, 0, 0]),
    ).toEqual([1, 2, 3]);
  });

  it('conserve la forme des listes GPS de fractions', () => {
    const value = [
      [48, 1],
      [51, 1],
      [3000, 100],
    ] as Array<[number, number]>;
    const text = formatExifValue(value, 'Rational', 'GPS', piexif.GPSIFD.GPSLatitude);
    expect(text).toBe('48/1, 51/1, 3000/100');
    expect(
      parseExifValue(text, 'Rational', 'GPS', piexif.GPSIFD.GPSLatitude, value),
    ).toEqual(value);
  });

  it('lit et écrit les commentaires utilisateur ASCII et Unicode', () => {
    const ascii = parseExifValue(
      'Nouveau commentaire',
      'Undefined',
      'Exif',
      piexif.ExifIFD.UserComment,
      undefined,
    );
    expect(formatExifValue(ascii, 'Undefined', 'Exif', piexif.ExifIFD.UserComment)).toBe(
      'Nouveau commentaire',
    );

    const unicode = parseExifValue(
      'Bonjour à tous',
      'Undefined',
      'Exif',
      piexif.ExifIFD.UserComment,
      undefined,
    );
    expect(formatExifValue(unicode, 'Undefined', 'Exif', piexif.ExifIFD.UserComment)).toBe(
      'Bonjour à tous',
    );
  });

  it('convertit les valeurs binaires hexadécimales et valide les nombres', () => {
    expect(bytesToHex('\x00\xff\x10')).toBe('00 ff 10');
    expect(hexToBinaryString('00 ff 10')).toBe('\x00\xff\x10');
    expect(() => hexToBinaryString('0')).toThrow();
    expect(() =>
      parseExifValue('abc', 'Short', '0th', piexif.ImageIFD.Orientation, 1),
    ).toThrow();
    expect(() =>
      parseExifValue('70000', 'Short', '0th', piexif.ImageIFD.Orientation, 1),
    ).toThrow();
  });
});

describe('réécriture du JPEG', () => {
  it('affiche toutes les balises standard sans écrire les champs absents', () => {
    const original = createJpegBytes();
    const exif = readExif(original);
    const entries = entriesFromExif(exif);

    expect(entries.length).toBeGreaterThan(100);
    expect(countModifiedEntries(entries)).toBe(0);
    const unchanged = buildUpdatedExif(exif, entries);
    expect(Object.keys(unchanged['0th'])).toHaveLength(0);
    expect(Object.keys(unchanged.Exif)).toHaveLength(0);
    expect(Object.keys(unchanged.GPS)).toHaveLength(0);

    const makeEntry = entries.find(
      (entry) => entry.group === '0th' && entry.id === piexif.ImageIFD.Make,
    );
    expect(makeEntry?.isNew).toBe(true);
    const edited = entries.map((entry) =>
      entry.key === makeEntry?.key ? { ...entry, text: 'EXIF Studio' } : entry,
    );
    expect(countModifiedEntries(edited)).toBe(1);
    const updated = buildUpdatedExif(exif, edited);
    expect(updated['0th'][String(piexif.ImageIFD.Make)]).toBe('EXIF Studio');
    expect(Object.keys(updated.Exif)).toHaveLength(0);
  });

  it('ajoute des EXIF sans modifier les données image', () => {
    const original = createJpegBytes();
    const exif = readExif(original);
    const entries = entriesFromExif(exif).map((entry) => {
      if (entry.group === '0th' && entry.id === piexif.ImageIFD.Make) {
        return { ...entry, text: 'EXIF Studio', originalText: undefined };
      }
      if (entry.group === 'Exif' && entry.id === piexif.ExifIFD.DateTimeOriginal) {
        return { ...entry, text: '2024:01:02 03:04:05', originalText: undefined };
      }
      return entry;
    });
    const updated = buildUpdatedExif(exif, entries);
    const output = writeExif(original, updated);

    expect(piexif.remove(bytesToBinaryString(output))).toBe(
      bytesToBinaryString(original),
    );
    const reread = readExif(output);
    expect(reread['0th'][String(piexif.ImageIFD.Make)]).toBe('EXIF Studio');
    expect(reread.Exif[String(piexif.ExifIFD.DateTimeOriginal)]).toBe(
      '2024:01:02 03:04:05',
    );
  });

  it('conserve les balises binaires et GPS non modifiées', () => {
    const original = createJpegBytes();
    const initial = createEmptyExif();
    initial['0th'][String(piexif.ImageIFD.Make)] = 'Canon';
    initial.Exif[String(piexif.ExifIFD.MakerNote)] = '\x00\x01\x02\xff';
    const latitude: Array<[number, number]> = [
      [48, 1],
      [51, 1],
      [3000, 100],
    ];
    initial.GPS[String(piexif.GPSIFD.GPSLatitude)] = latitude;

    const withInitialExif = writeExif(original, initial);
    const exif = readExif(withInitialExif);
    const entries = replaceEntry(
      entriesFromExif(exif),
      '0th',
      piexif.ImageIFD.Make,
      'Sony',
    );
    const output = writeExif(withInitialExif, buildUpdatedExif(exif, entries));
    const reread = readExif(output);

    expect(reread['0th'][String(piexif.ImageIFD.Make)]).toBe('Sony');
    expect(reread.Exif[String(piexif.ExifIFD.MakerNote)]).toBe('\x00\x01\x02\xff');
    expect(reread.GPS[String(piexif.GPSIFD.GPSLatitude)]).toEqual(latitude);
    expect(piexif.remove(bytesToBinaryString(output))).toBe(
      piexif.remove(bytesToBinaryString(withInitialExif)),
    );
  });
});
