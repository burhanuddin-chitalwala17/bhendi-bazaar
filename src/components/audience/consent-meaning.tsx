import type { ConsentHistoryEntryDTO, ConsentState } from "@server/audience/consent.types";
import { CONSENT_CHANGE, CONSENT_CHANNEL, CONSENT_STATE } from "@server/audience/consent.types";
import { indiaDay } from "@server/shared/india-time";
import { CHANNEL_NAME, CONTACT_COPY } from "./audience-copy";

/** What each channel's status means, said in words (consent-core ux.md vocabulary). */
export function ConsentMeaning({ whatsapp, email, history }: { whatsapp: ConsentState | null; email: ConsentState | null; history: ConsentHistoryEntryDTO[] }) {
  const lines = (["WHATSAPP", "EMAIL"] as const).flatMap((channel) => {
    const state = channel === CONSENT_CHANNEL.WHATSAPP ? whatsapp : email;
    if (state === null) return [CONTACT_COPY.notYetMeans(CHANNEL_NAME[channel])];
    if (state !== CONSENT_STATE.STOPPED) return [];
    const stop = history.find((h) => h.channel === channel && h.change === CONSENT_CHANGE.STOP);
    return [CONTACT_COPY.stoppedMeans(CHANNEL_NAME[channel], stop ? indiaDay(stop.at) : null)];
  });
  return (
    <>
      {lines.map((line) => (
        <p key={line} className="text-small text-muted-foreground">{line}</p>
      ))}
    </>
  );
}
