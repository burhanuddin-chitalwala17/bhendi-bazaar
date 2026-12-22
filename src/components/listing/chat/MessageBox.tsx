"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { ChatLanguage } from "@server/listing/chat/chat.types";
import { MESSAGE_COPY, READ_COPY } from "./chat-copy";
import { VoiceBox } from "@/components/listing/voice/VoiceBox";
import type { VoiceBoxView } from "@/components/listing/voice/useVoiceBox";
import { VOICE_COPY } from "@/components/listing/voice/voice-copy";
import { DEVICE_SENTENCE, sentenceFor } from "./chat-sentences-copy";
import type { ChatRead } from "./useChatRead";

/** The box holds as many characters as a two-minute note (voice-input Q12). */
const NOTE_MAX = 2_000;

/**
 * The message box (listing-chat C1): anything typed is read once and shown back before anything changes. Pinned above the phone's
 * tab bar, where a thumb reaches it. What a read made of the message stands above it: the read-back with Yes and No, or the
 * sentence for a message that fitted nothing, paused reading or a read that gave up (C1 Slow, C4 Refused).
 */
export function MessageBox({ read, language, voice }: { read: ChatRead; language: ChatLanguage; voice: VoiceBoxView }) {
  return (
    <div className="sticky bottom-tabbar z-10 -mx-4 space-y-2 border-t border-border bg-background px-4 pb-3 pt-3 sm:mx-0 sm:rounded-card sm:border sm:px-3">
      {read.backed && (
        <div role="status" className="space-y-2">
          <p className="text-body text-foreground">{read.backed.words}</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" className="min-h-10" onClick={() => void read.yes()}>{MESSAGE_COPY.yes}</Button>
            <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={read.no}>{READ_COPY.askAgain}</Button>
          </div>
        </div>
      )}
      {read.busy && read.slow && <p role="status" className="text-small text-muted-foreground">{sentenceFor(DEVICE_SENTENCE.READING, language)}</p>}
      {read.lines.map((line) => (
        <p key={line} role="status" className="text-small text-muted-foreground">{line}</p>
      ))}
      {read.canRetry && !read.busy && (
        <Button type="button" variant="link" size="sm" className="h-auto min-h-10 p-0" onClick={() => void read.tryAgain()}>{MESSAGE_COPY.tryAgain}</Button>
      )}
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (voice.guardOthers()) return;
          if (read.text.length > NOTE_MAX) return voice.say(VOICE_COPY.shorten);
          void read.send();
        }}
      >
        <div className="min-w-0 flex-1">
          <VoiceBox voice={voice} value={read.text} onChange={read.setText} label={MESSAGE_COPY.box} placeholder={MESSAGE_COPY.box} rows={1} />
        </div>
        <Button type="submit" shape="icon" size="lg" aria-label={MESSAGE_COPY.send} pending={read.busy} disabled={false}>
          <Icon name="send" size="sm" />
        </Button>
      </form>
    </div>
  );
}
