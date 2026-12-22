"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Textarea } from "@/components/ui/textarea";
import type { ChatLanguage } from "@server/listing/chat/chat.types";
import { MESSAGE_COPY, READ_COPY } from "./chat-copy";
import { DEVICE_SENTENCE, sentenceFor } from "./chat-sentences-copy";
import type { ChatRead } from "./useChatRead";

/**
 * The message box (listing-chat C1): anything typed is read once and shown back before anything changes. Pinned above the phone's
 * tab bar, where a thumb reaches it. What a read made of the message stands above it: the read-back with Yes and No, or the
 * sentence for a message that fitted nothing, paused reading or a read that gave up (C1 Slow, C4 Refused).
 */
export function MessageBox({ read, language }: { read: ChatRead; language: ChatLanguage }) {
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
          void read.send();
        }}
      >
        <Textarea
          aria-label={MESSAGE_COPY.box}
          placeholder={MESSAGE_COPY.box}
          rows={1}
          maxLength={2_000}
          value={read.text}
          onChange={(event) => read.setText(event.target.value)}
          className="min-h-10 max-h-32 flex-1"
        />
        <Button type="submit" shape="icon" size="lg" aria-label={MESSAGE_COPY.send} pending={read.busy} disabled={false}>
          <Icon name="send" size="sm" />
        </Button>
      </form>
    </div>
  );
}
