/** A thread's ⋯ actions beyond a reply (inbox-instagram D4; spec R5). */

/** A comment as the thread shows it after Hide or Unhide. */
export interface HiddenCommentDTO {
  id: string;
  hidden: boolean;
}

export const INBOX_ACTION_COPY = {
  commentNotFound: "This comment isn't in your inbox.",
  notOffered: "This conversation can't do that.",
  disconnected: "Instagram is disconnected. Reconnect to reply.",
  hideFailed: "Instagram didn't change it. Try again.",
} as const;
