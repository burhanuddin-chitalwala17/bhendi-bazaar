/** Where spoken words go in a box, and when their mark still holds (voice-input Q7, ux.md V4). Pure, so the rules are tested alone. */

/** After what is typed, on a new line; nothing typed is replaced (Q7). */
export function appendWords(typed: string, words: string): string {
  const spoken = words.trim();
  if (!spoken) return typed;
  const before = typed.replace(/\s+$/, "");
  return before ? `${before}\n${spoken}` : spoken;
}

const tokens = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

/** The voice mark stays until the box is cleared or every word of the note has been retyped away (ux.md V4 Stale). */
export function markHolds(notes: string, words: string | null): boolean {
  if (!words || !notes.trim()) return false;
  const present = new Set(tokens(notes));
  return tokens(words).some((word) => present.has(word));
}

/** m:ss, for the recorder's clock. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
