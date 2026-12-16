// Preferencias visuales por cuenta. Se aceptan los valores de texto y JSON anteriores.
function storage(tab: boolean) {
  return tab ? sessionStorage : localStorage;
}
export function readPref<T>(key: string, tab = false): T | null {
  try {
    const raw = storage(tab).getItem(key);
    if (raw == null) return null;
    if (!raw.startsWith('{') && !raw.startsWith('[')) return raw as T;
    const data = JSON.parse(raw);
    if (data && typeof data === 'object' && 'version' in data) return data.version === 1 ? data.value : null;
    return data as T;
  } catch {
    return null;
  }
}
export function writePref(key: string, value: unknown, tab = false) {
  try {
    if (value === undefined) storage(tab).removeItem(key);
    else storage(tab).setItem(key, JSON.stringify({ version: 1, value }));
    return true;
  } catch {
    return false;
  }
}
