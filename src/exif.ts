import piexif, {
  type ExifGroup,
  type ExifObject,
  type ExifValue,
} from 'piexifjs';
import { translateTagName } from './exif-translations';

export type { ExifGroup, ExifObject, ExifValue } from 'piexifjs';

export const EXIF_GROUPS: readonly ExifGroup[] = [
  '0th',
  'Exif',
  'GPS',
  'Interop',
  '1st',
];

export const EDITABLE_GROUPS: ExifGroup[] = ['0th', 'Exif', 'GPS', 'Interop'];

export const GROUP_LABELS: Record<ExifGroup, string> = {
  '0th': 'Image',
  Exif: 'Appareil photo',
  GPS: 'GPS',
  Interop: 'Interopérabilité',
  '1st': 'Vignette',
};

const POINTER_TAGS: Record<ExifGroup, number[]> = {
  '0th': [34665, 34853],
  Exif: [40965],
  GPS: [],
  Interop: [],
  '1st': [513, 514],
};

export interface ExifEntry {
  key: string;
  group: ExifGroup;
  id: number;
  name: string;
  type: string;
  value: ExifValue | undefined;
  text: string;
  originalText: string | undefined;
  isNew: boolean;
}

export interface TagChoice {
  id: number;
  name: string;
  type: string;
}

export function entryKey(group: ExifGroup, id: number): string {
  return `${group}:${id}`;
}

export function getTagDefinition(group: ExifGroup, id: number) {
  return piexif.TAGS[group][String(id)] as { name: string; type: string } | undefined;
}

export function getTagName(group: ExifGroup, id: number): string {
  const definition = getTagDefinition(group, id);
  return definition ? translateTagName(definition.name) : `Balise ${id}`;
}

export function getTagChoices(group: ExifGroup): TagChoice[] {
  return Object.entries(piexif.TAGS[group])
    .map(([id, definition]) => ({
      id: Number(id),
      name: translateTagName(definition.name),
      type: definition.type,
    }))
    .filter(
      (choice) =>
        !POINTER_TAGS[group].includes(choice.id) && choice.type !== 'Float',
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function createEmptyExif(thumbnail: string | null = null): ExifObject {
  return {
    '0th': {},
    Exif: {},
    GPS: {},
    Interop: {},
    '1st': {},
    thumbnail,
  };
}

function cloneValue(value: ExifValue): ExifValue {
  if (typeof value === 'string' || typeof value === 'number') {
    return value;
  }

  const array = value as unknown[];
  return array.map((item) =>
    Array.isArray(item) ? ([item[0], item[1]] as [number, number]) : item,
  ) as ExifValue;
}

export function cloneExif(exif: ExifObject): ExifObject {
  const clone = createEmptyExif(exif.thumbnail);
  for (const group of EXIF_GROUPS) {
    for (const [id, value] of Object.entries(exif[group])) {
      clone[group][id] = cloneValue(value);
    }
  }
  return clone;
}

export function binaryStringToBytes(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length);
  for (let index = 0; index < value.length; index += 1) {
    bytes[index] = value.charCodeAt(index) & 0xff;
  }
  return bytes;
}

export function bytesToBinaryString(bytes: Uint8Array): string {
  let result = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    result += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return result;
}

export function readExif(bytes: Uint8Array): ExifObject {
  return piexif.load(bytesToBinaryString(bytes));
}

export function writeExif(original: Uint8Array, exif: ExifObject): Uint8Array {
  const output = piexif.insert(
    piexif.dump(exif),
    bytesToBinaryString(original),
  );
  return binaryStringToBytes(output);
}

function isRationalPair(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number'
  );
}

function formatRational([numerator, denominator]: [number, number]): string {
  return `${numerator}/${denominator}`;
}

function formatRationalValue(value: ExifValue): string {
  if (isRationalPair(value)) {
    return formatRational(value);
  }
  if (Array.isArray(value) && value.every(isRationalPair)) {
    return value.map(formatRational).join(', ');
  }
  return String(value);
}

export function bytesToHex(value: string): string {
  return Array.from(binaryStringToBytes(value), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join(' ');
}

export function hexToBinaryString(text: string): string {
  const hex = text.replace(/[\s]/g, '');
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new Error('La valeur binaire doit être hexadécimale, avec deux chiffres par octet.');
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytesToBinaryString(bytes);
}

function decodeUserComment(value: string): string {
  if (value.startsWith('ASCII\x00\x00\x00')) {
    return value.slice(8);
  }
  if (value.startsWith('UNICODE\x00')) {
    return new TextDecoder('utf-16le').decode(
      binaryStringToBytes(value.slice(8)),
    );
  }
  return bytesToHex(value);
}

function encodeUnicode(text: string): string {
  const bytes = new Uint8Array(text.length * 2);
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    bytes[index * 2] = code & 0xff;
    bytes[index * 2 + 1] = (code >> 8) & 0xff;
  }
  return `UNICODE\x00${bytesToBinaryString(bytes)}`;
}

function encodeUserComment(text: string, original: ExifValue | undefined): string {
  const originalText = typeof original === 'string' ? original : '';
  if (originalText.startsWith('UNICODE\x00') || /[^\x00-\x7F]/.test(text)) {
    return encodeUnicode(text);
  }
  return `ASCII\x00\x00\x00${text}`;
}

export function formatExifValue(
  value: ExifValue | undefined,
  type: string,
  group: ExifGroup,
  id: number,
): string {
  if (value === undefined) {
    return '';
  }
  if (type === 'Undefined') {
    const binary = String(value);
    if (group === 'Exif' && id === piexif.ExifIFD.UserComment) {
      return decodeUserComment(binary);
    }
    return bytesToHex(binary);
  }
  if (type === 'Rational' || type === 'SRational') {
    return formatRationalValue(value);
  }
  if (Array.isArray(value)) {
    return (value as unknown[]).join(', ');
  }
  return String(value);
}

const INTEGER_RANGES: Record<string, [number, number]> = {
  Byte: [0, 255],
  Short: [0, 65535],
  Long: [0, 4294967295],
  SLong: [-2147483648, 2147483647],
};

function parseNumericValue(
  text: string,
  type: string,
  original: ExifValue | undefined,
): ExifValue {
  const parts = text.split(',').map((part) => part.trim());
  if (parts.length === 0 || parts.some((part) => part.length === 0)) {
    throw new Error('Entrez au moins une valeur numérique.');
  }

  const values = parts.map((part) => {
    const value = Number(part);
    if (!Number.isFinite(value)) {
      throw new Error(`« ${part} » n’est pas un nombre valide.`);
    }
    const range = INTEGER_RANGES[type];
    if (range && !Number.isInteger(value)) {
      throw new Error(`La valeur « ${part} » doit être un entier.`);
    }
    if (range && (value < range[0] || value > range[1])) {
      throw new Error(`La valeur « ${part} » est hors des limites de ${type}.`);
    }
    return value;
  });

  if (Array.isArray(original) || values.length > 1) {
    return values;
  }
  return values[0];
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const remainder = x % y;
    x = y;
    y = remainder;
  }
  return x;
}

function assertRational32(value: [number, number], signed: boolean): void {
  const [numerator, denominator] = value;
  const min = signed ? -2147483648 : 0;
  const max = signed ? 2147483647 : 4294967295;
  if (
    !Number.isInteger(numerator) ||
    !Number.isInteger(denominator) ||
    numerator < min ||
    numerator > max ||
    denominator < min ||
    denominator > max
  ) {
    throw new Error('Les numérateurs et dénominateurs doivent tenir sur 32 bits.');
  }
}

function decimalToRational(text: string, signed: boolean): [number, number] {
  const value = Number(text);
  if (!Number.isFinite(value)) {
    throw new Error(`« ${text} » n’est pas un nombre valide.`);
  }
  if (Number.isInteger(value)) {
    const result: [number, number] = [value, 1];
    assertRational32(result, signed);
    return result;
  }

  const sign = value < 0 ? -1 : 1;
  let numerator = Math.round(Math.abs(value) * 1_000_000);
  let denominator = 1_000_000;
  const divisor = gcd(numerator, denominator);
  if (divisor > 0) {
    numerator /= divisor;
    denominator /= divisor;
  }
  const result: [number, number] = [sign * numerator, denominator];
  assertRational32(result, signed);
  return result;
}

function parseRational(text: string, signed: boolean): [number, number] {
  const parts = text.split('/');
  if (parts.length > 2) {
    throw new Error(`La fraction « ${text} » est invalide.`);
  }
  if (parts.length === 1) {
    return decimalToRational(text, signed);
  }

  const numerator = Number(parts[0].trim());
  const denominator = Number(parts[1].trim());
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator)) {
    throw new Error(`La fraction « ${text} » doit contenir des entiers.`);
  }
  const result: [number, number] = [numerator, denominator];
  assertRational32(result, signed);
  return result;
}

function parseRationalValue(
  text: string,
  original: ExifValue | undefined,
  signed: boolean,
): ExifValue {
  const parts = text.split(',').map((part) => part.trim());
  if (parts.length === 0 || parts.some((part) => part.length === 0)) {
    throw new Error('Entrez au moins une valeur rationnelle.');
  }
  const values = parts.map((part) => parseRational(part, signed));
  const originalIsList =
    Array.isArray(original) &&
    original.length > 0 &&
    Array.isArray(original[0]);
  if (originalIsList || values.length > 1) {
    return values;
  }
  return values[0];
}

export function parseExifValue(
  text: string,
  type: string,
  group: ExifGroup,
  id: number,
  original: ExifValue | undefined,
): ExifValue {
  if (type === 'Ascii') {
    return text;
  }
  if (type === 'Undefined') {
    if (group === 'Exif' && id === piexif.ExifIFD.UserComment) {
      return encodeUserComment(text, original);
    }
    return hexToBinaryString(text);
  }
  if (type === 'Rational') {
    return parseRationalValue(text, original, false);
  }
  if (type === 'SRational') {
    return parseRationalValue(text, original, true);
  }
  if (['Byte', 'Short', 'Long', 'SLong', 'Float'].includes(type)) {
    return parseNumericValue(text, type, original);
  }
  throw new Error(`Le type ${type} n’est pas pris en charge.`);
}

export function defaultTextForTag(
  group: ExifGroup,
  id: number,
  type: string,
): string {
  if (group === 'GPS' && id === piexif.GPSIFD.GPSVersionID) {
    return '2, 3, 0, 0';
  }
  if (id === piexif.ImageIFD.Orientation) {
    return '1';
  }
  if (type === 'Undefined') {
    return group === 'Exif' && id === piexif.ExifIFD.UserComment ? '' : '00';
  }
  if (type === 'Rational' || type === 'SRational') {
    return '1/1';
  }
  if (['Byte', 'Short', 'Long', 'SLong', 'Float'].includes(type)) {
    return '0';
  }
  return '';
}

function createEntry(
  group: ExifGroup,
  id: number,
  value: ExifValue,
): ExifEntry {
  const definition = getTagDefinition(group, id);
  if (!definition) {
    throw new Error(`La balise ${id} n’existe pas dans le groupe ${group}.`);
  }
  const text = formatExifValue(value, definition.type, group, id);
  return {
    key: entryKey(group, id),
    group,
    id,
    name: translateTagName(definition.name),
    type: definition.type,
    value,
    text,
    originalText: text,
    isNew: false,
  };
}

function createMissingEntry(group: ExifGroup, id: number): ExifEntry {
  const definition = getTagDefinition(group, id);
  if (!definition) {
    throw new Error(`La balise ${id} n’existe pas dans le groupe ${group}.`);
  }
  const text = defaultTextForTag(group, id, definition.type);
  return {
    key: entryKey(group, id),
    group,
    id,
    name: translateTagName(definition.name),
    type: definition.type,
    value: undefined,
    text,
    originalText: text,
    isNew: true,
  };
}

export function createNewEntry(group: ExifGroup, id: number): ExifEntry {
  return { ...createMissingEntry(group, id), originalText: undefined };
}

export function entriesFromExif(exif: ExifObject): ExifEntry[] {
  return EXIF_GROUPS.flatMap((group) =>
    getTagChoices(group).map((choice) => {
      const id = String(choice.id);
      if (Object.prototype.hasOwnProperty.call(exif[group], id)) {
        return createEntry(group, choice.id, exif[group][id]);
      }
      return createMissingEntry(group, choice.id);
    }),
  );
}

export function isEntryModified(entry: ExifEntry): boolean {
  return entry.originalText === undefined || entry.text !== entry.originalText;
}

export function buildUpdatedExif(
  original: ExifObject,
  entries: ExifEntry[],
): ExifObject {
  const updated = cloneExif(original);
  for (const entry of entries) {
    if (!isEntryModified(entry)) {
      continue;
    }
    updated[entry.group][String(entry.id)] = parseExifValue(
      entry.text,
      entry.type,
      entry.group,
      entry.id,
      entry.value,
    );
  }
  return updated;
}

export function countModifiedEntries(entries: ExifEntry[]): number {
  return entries.filter(isEntryModified).length;
}
