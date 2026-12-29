export {};

declare global {
  interface Window {
    electronAPI?: {
      saveJpeg: (
        name: string,
        data: Uint8Array,
      ) => Promise<{ saved: boolean; canceled: boolean; filePath?: string }>;
    };
  }
}
