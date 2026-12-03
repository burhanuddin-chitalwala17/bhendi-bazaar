"use client";

import { useState } from "react";
import type { DefaultValues, FieldValues } from "react-hook-form";
import type { ZodType } from "zod";

import { useServerForm } from "@/hooks/core/useServerForm";
import { ApiError } from "@/lib/api-error";
import type { MessagingPageDTO } from "@server/campaigns/campaigns.types";
import { MESSAGING_COPY } from "./messaging-copy";

/**
 * One Messaging settings form (ux.md: Retryable error, inline per form). Each save carries the version the
 * page read; a 409 means someone saved first (Q21), and the form offers Load latest instead of retrying.
 */
export function useMessagingForm<T extends FieldValues>(options: {
  schema: ZodType<T>;
  defaultValues: DefaultValues<T>;
  save: (data: T) => Promise<MessagingPageDTO>;
  onSaved: (page: MessagingPageDTO) => void;
  successMessage: string;
}) {
  const [stale, setStale] = useState(false);
  const form = useServerForm<T>({
    schema: options.schema,
    defaultValues: options.defaultValues,
    toastErrors: false,
    fallbackMessage: MESSAGING_COPY.saveFailed,
    successMessage: options.successMessage,
    submit: async (data) => {
      try {
        return await options.save(data);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) setStale(true);
        throw error;
      }
    },
    onSuccess: (page) => options.onSaved(page as MessagingPageDTO),
  });
  return { ...form, stale };
}
