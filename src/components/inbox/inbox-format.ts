import { formatDate, formatTime } from "@/lib/format";
import type { ConversationRowDTO, InboxPlatform } from "@server/inbox/inbox-view.types";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";
import { KIND_NAME } from "./inbox-copy";

/** The person as a row names them: name, else handle, else number (R2, Q15). */
export const personOf = (row: Pick<ConversationRowDTO, "personName" | "personHandle" | "personPhone">): string =>
  row.personName ?? (row.personHandle ? `@${row.personHandle}` : null) ?? row.personPhone ?? "—";

/** Up to two initials for the avatar: never a profile photo (R13). */
export function initialsOf(name: string): string {
  const words = name.replace(/^@/, "").split(/[\s._-]+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

/** A row's one line: the message's first line, or what kind of message it was. */
export const previewOf = (row: Pick<ConversationRowDTO, "preview" | "lastMessageKind">): string =>
  row.preview?.split("\n")[0] ?? (row.lastMessageKind ? KIND_NAME[row.lastMessageKind] : null) ?? "";

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** A row's time: the clock today, else the date. */
export function whenOf(iso: string, now = new Date()): string {
  const at = new Date(iso);
  return sameDay(at, now) ? formatTime(at) : formatDate(at, { day: "numeric", month: "short" });
}

/** A day divider's words: "Mon, 30 Nov". */
export const dayOf = (iso: string): string => formatDate(iso, { weekday: "short", day: "numeric", month: "short" });

/** "Tue 4 pm", for a share's end. */
export const untilOf = (iso: string): string => formatDate(iso, { weekday: "short", hour: "numeric", minute: "2-digit" });

/** Where the platform's own app opens, for what cannot be sent or shown here (ux "Nothing", "Unknown kind"). */
export const APP_URL: Record<InboxPlatform, string> = {
  [SOCIAL_PLATFORM.INSTAGRAM]: "https://www.instagram.com/direct/inbox/",
  [SOCIAL_PLATFORM.WHATSAPP]: "https://web.whatsapp.com/",
};
