"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { AUTO_REPLIES_COPY as COPY } from "./auto-replies-copy";
import { AutoReplyBubble } from "./auto-reply-bubble";
import { useTryIt } from "./useTryIt";

/** Try it (ux journey 8, D8): a pretend chat with the shop's replies; nothing is sent. */
export function TryItSheet({ orgId }: { orgId: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const chat = useTryIt(orgId);

  const send = () => {
    const typed = text.trim();
    if (!typed) return;
    setText("");
    void chat.ask({ text: typed, button: null });
  };

  return (
    <HandoffSheet
      open={open}
      onOpenChange={setOpen}
      wide={HANDOFF_WIDE.SIDE}
      title={COPY.tryIt}
      description={COPY.tryItDescription}
      closeLabel={COPY.close}
      trigger={<Button variant="outline">{COPY.tryIt}</Button>}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3" aria-live="polite">
          {chat.lines.map((line, i) =>
            line.quiet ? (
              <p key={i} className="text-small text-muted-foreground">{COPY.tryItQuiet}</p>
            ) : (
              <AutoReplyBubble key={i} from={line.from} text={line.text} buttons={line.buttons} onTap={(button) => void chat.ask({ text: null, button })} />
            ),
          )}
          {chat.waiting && <p className="text-small italic text-muted-foreground">{COPY.tryItTyping}</p>}
          {chat.failed && <p className="text-small text-destructive">{COPY.saveFailed}</p>}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <Input value={text} onChange={(event) => setText(event.target.value)} placeholder={COPY.tryItPlaceholder} aria-label={COPY.tryItPlaceholder} maxLength={1_000} />
          <Button type="submit" disabled={chat.waiting || !text.trim()}>
            {COPY.tryItSend}
          </Button>
        </form>
        {chat.lines.length > 0 && (
          <Button type="button" variant="ghost" className="self-start" onClick={chat.reset}>
            {COPY.tryItReset}
          </Button>
        )}
      </div>
    </HandoffSheet>
  );
}
