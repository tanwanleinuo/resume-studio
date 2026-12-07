// Directory handles are scoped to this browser origin and stored using structured clone.
// Native pickers still confirm each open/save; configuring a folder never writes a file.
export type VaultDirectory = { readonly kind: 'directory'; readonly name: string };
type WritableFile = { createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>; getFile(): Promise<File> };
type PickerOptions = { id: string; startIn?: VaultDirectory; types: { description: string; accept: Record<string, string[]> }[]; excludeAcceptAllOption: boolean };
type VaultWindow = Window & {
  showDirectoryPicker?: (options: { id: string; mode: 'read'; startIn?: VaultDirectory }) => Promise<VaultDirectory>;
  showSaveFilePicker?: (options: PickerOptions & { suggestedName: string }) => Promise<WritableFile>;
  showOpenFilePicker?: (options: PickerOptions & { multiple: false }) => Promise<WritableFile[]>;
};
const DB_NAME = 'resume-studio-preferences';
const STORE = 'preferences';
const KEY = 'backup-directory';
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function loadVault(): Promise<VaultDirectory | null> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readonly');
      const request = transaction.objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve(request.result?.kind === 'directory' ? request.result : null);
      request.onerror = () => reject(request.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}
export async function storeVault(directory: VaultDirectory | null): Promise<void> {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      const store = transaction.objectStore(STORE);
      if (directory) store.put(directory, KEY); else store.delete(KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}
export function vaultSupported(): boolean {
  const w = window as VaultWindow;
  return !!(window.isSecureContext && w.showDirectoryPicker && w.showSaveFilePicker && w.showOpenFilePicker);
}
export function chooseVault(current: VaultDirectory | null): Promise<VaultDirectory> {
  return (window as VaultWindow).showDirectoryPicker!({ id: 'resume-studio-vault', mode: 'read', ...(current ? { startIn: current } : {}) });
}
function options(directory: VaultDirectory): PickerOptions {
  return { id: 'resume-studio-backups', startIn: directory, types: [{ description: '简历工坊 JSON 备份', accept: { 'application/json': ['.json'] } }], excludeAcceptAllOption: true };
}
export async function saveBackup(directory: VaultDirectory, name: string, blob: Blob): Promise<void> {
  const handle = await (window as VaultWindow).showSaveFilePicker!({ ...options(directory), suggestedName: name });
  const writable = await handle.createWritable();
  await writable.write(blob); await writable.close();
}
export async function openBackup(directory: VaultDirectory): Promise<File | undefined> {
  const handles = await (window as VaultWindow).showOpenFilePicker!({ ...options(directory), multiple: false });
  return handles[0]?.getFile();
}
export function pickerCancelled(error: unknown): boolean { return error instanceof DOMException && error.name === 'AbortError'; }
