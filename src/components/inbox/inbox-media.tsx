import { INBOX_MESSAGE_KIND, type InboxMessageKind } from "@server/inbox/inbox.types";
import { KIND_NAME } from "./inbox-copy";

/**
 * A buyer's photo or video, inline (inbox-whatsapp ux journey 6). The file comes through the media
 * route from the platform, unstored (inbox-core Q27), so there is no width copy for next/image to serve.
 */
export function InboxMedia({ kind, src }: { kind: InboxMessageKind; src: string }) {
  if (kind === INBOX_MESSAGE_KIND.VIDEO) {
    return <video src={src} controls preload="none" playsInline className="max-h-72 w-full rounded-field bg-background" aria-label={KIND_NAME[kind]} />;
  }
  return (
    <a href={src} target="_blank" rel="noreferrer" className="block">
      <img src={src} alt={KIND_NAME[INBOX_MESSAGE_KIND.IMAGE]} loading="lazy" decoding="async" className="max-h-72 rounded-field object-contain" />
    </a>
  );
}
