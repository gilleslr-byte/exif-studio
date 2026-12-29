declare module 'piexifjs' {
  export type ExifGroup = '0th' | 'Exif' | 'GPS' | 'Interop' | '1st';
  export type ExifValue = string | number | number[] | Array<[number, number]>;

  export interface ExifObject {
    '0th': Record<string, ExifValue>;
    Exif: Record<string, ExifValue>;
    GPS: Record<string, ExifValue>;
    Interop: Record<string, ExifValue>;
    '1st': Record<string, ExifValue>;
    thumbnail: string | null;
  }

  export interface TagDefinition {
    name: string;
    type: string;
  }

  interface Piexif {
    TAGS: Record<
      'Image' | 'Exif' | 'GPS' | 'Interop' | '0th' | '1st',
      Record<string, TagDefinition>
    >;
    ImageIFD: Record<string, number>;
    ExifIFD: Record<string, number>;
    GPSIFD: Record<string, number>;
    InteropIFD: Record<string, number>;
    load(data: string): ExifObject;
    dump(exif: ExifObject): string;
    insert(exif: string, jpeg: string): string;
    remove(jpeg: string): string;
  }

  const piexif: Piexif;
  export default piexif;
}
