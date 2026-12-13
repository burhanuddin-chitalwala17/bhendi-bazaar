"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { useServerForm } from "@/hooks/core/useServerForm";
import { newTemplateSchema, type NewTemplateBody } from "@/lib/validation/schemas/messaging.schema";
import { ROUTES } from "@server/shared/routes";
import { messagingApiClient } from "./messagingApiClient";
import { MESSAGING_COPY } from "./messaging-copy";

/** Past this, the button says "Still submitting…" (ux.md Templates: Editor slow). */
const SLOW_MS = 3000;

/** The template editor's form (ux.md journey 6): submitted to WhatsApp, then back to the list, In review. */
export function useTemplateEditor(orgId: string, initial: NewTemplateBody) {
  const router = useRouter();
  const [slow, setSlow] = useState(false);
  const form = useServerForm<NewTemplateBody>({
    schema: newTemplateSchema,
    defaultValues: initial,
    toastErrors: false,
    successMessage: MESSAGING_COPY.editor.submitted,
    submit: (data) => messagingApiClient.createTemplate(orgId, data),
    onSuccess: () => router.push(ROUTES.org.messageTemplates(orgId)),
  });
  const submitting = form.isSubmitting;
  useEffect(() => {
    if (!submitting) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [submitting]);
  return { ...form, slow };
}
