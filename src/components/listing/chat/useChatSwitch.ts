"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { ROUTES } from "@server/shared/routes";
import { CHAT_SWITCH, type ChatSwitchTo } from "@server/listing/chat/chat.types";
import type { ChatQuestion } from "@server/listing/listing-questions.types";
import { chatApiClient } from "./chatApiClient";
import { stepOfQuestion } from "./chat-steps";

/** How long Switch to form waits for the picks to be saved before it goes on. */
export const SAVE_BEFORE_SWITCH_MS = 4_000;

/** The move is counted for M8 and never waited on: a failed count must not stop the shop moving (D11). */
export function countSwitch(orgId: string, productId: string, to: ChatSwitchTo, question: string | null): void {
  void chatApiClient.switched(orgId, productId, to, question).catch(() => undefined);
}

/**
 * Switch to form: the form opens at the step holding the chat's open question (A9, C10). Before there is a draft it opens the
 * new-product form itself. The team's move is not counted: it has no measure (R17 counts the shop).
 */
export function useChatSwitch(args: { orgId: string; productId: string | null; team: boolean; questions: readonly ChatQuestion[]; returnFrom?: string | null; before?: () => Promise<void> | null }) {
  const router = useRouter();
  const { orgId, productId, team, questions, returnFrom, before } = args;
  return useCallback(() => {
    const go = () => {
      if (!productId) return router.push(ROUTES.org.newProductForm(orgId, returnFrom ?? undefined));
      const open = questions[0];
      const step = stepOfQuestion(open);
      if (!team) countSwitch(orgId, productId, CHAT_SWITCH.TO_FORM, open?.key ?? null);
      const href = team
        ? step ? ROUTES.admin.editProductAt(productId, step) : ROUTES.admin.editProduct(productId)
        : step ? ROUTES.org.editProductAt(orgId, productId, step) : ROUTES.org.editProduct(orgId, productId);
      router.push(href);
    };
    // The picks so far are saved first (Q14), but a slow save never keeps the shop from the form: they stay on the phone.
    const saving = before?.() ?? null;
    if (!saving) return go();
    void Promise.race([saving.catch(() => undefined), new Promise<void>((resolve) => setTimeout(resolve, SAVE_BEFORE_SWITCH_MS))]).then(go);
  }, [router, orgId, productId, team, questions, returnFrom, before]);
}
