/** The floating panel's Notepad text: one per device, not per store. Also read by "Paste from notepad" on the Debrief. */
const STORAGE_KEY = "notepad-draft";
export const NOTEPAD_MAX_CHARS = 20000;

export function loadNote(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveNote(text: string): void {
  if (typeof window === "undefined") return;
  try {
    if (text) localStorage.setItem(STORAGE_KEY, text);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private-mode / quota failures are not worth interrupting the manager over.
  }
}
