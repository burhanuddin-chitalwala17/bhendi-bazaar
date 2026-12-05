import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AutoButtonDTO } from "@server/automations/auto-replies.types";

/** One automatic reply as a buyer sees it: the words, then its buttons (ux "What a buyer sees"). */
export function AutoReplyBubble({
  text,
  buttons,
  from = "shop",
  onTap,
}: {
  text: string;
  buttons: readonly AutoButtonDTO[];
  from?: "shop" | "buyer";
  onTap?: (button: AutoButtonDTO) => void;
}) {
  return (
    <div className={cn("flex flex-col gap-2", from === "buyer" ? "items-end" : "items-start")}>
      <p className={cn("whitespace-pre-wrap break-words rounded-card px-3 py-2 text-body", from === "buyer" ? "ml-10 bg-primary/10" : "mr-10 bg-muted")}>{text}</p>
      {buttons.length > 0 && (
        <div className="mr-10 flex flex-wrap gap-2">
          {buttons.map((button) => (
            <Button key={button.payload} type="button" variant="outline" size="sm" disabled={!onTap} onClick={() => onTap?.(button)}>
              {button.title}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
