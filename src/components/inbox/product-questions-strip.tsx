import Link from "next/link";
import type { ProductQuestionsStripDTO } from "@server/automations/auto-replies.types";
import { ROUTES } from "@server/shared/routes";
import { INBOX_COPY } from "./inbox-copy";

const COPY = INBOX_COPY.productStrip;
const DOT = " · ";

/**
 * The Inbox's daily strip (product-answers ux.md, R7): yesterday's product questions, answered and still needing the
 * shop, the last opening those chats. Hidden before a day has figures and while product answers are off (null).
 */
export function ProductQuestionsStrip({ orgId, strip }: { orgId: string; strip: ProductQuestionsStripDTO | null }) {
  if (!strip) return null;
  return (
    <p aria-label={COPY.label} className="overflow-x-auto whitespace-nowrap text-small text-muted-foreground md:whitespace-normal">
      <span className="font-semibold text-foreground">{COPY.yesterday}</span>
      {DOT}
      {COPY.questions(strip.questions)}
      {DOT}
      {strip.needYou === 0 ? (
        COPY.allAnswered
      ) : (
        <>
          {COPY.answered(strip.answered)}
          {DOT}
          <Link href={ROUTES.org.inboxProductQuestions(orgId)} prefetch={false} className="inline-flex min-h-10 items-center font-semibold text-primary underline-offset-4 hover:underline">
            {COPY.needYou(strip.needYou)}
          </Link>
        </>
      )}
    </p>
  );
}
