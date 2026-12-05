"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useMutation } from "@/hooks/core/useMutation";
import type { ColumnMatch, ImportPreviewDTO } from "@server/audience/contact-import.types";
import { IMPORT_COPY } from "./audience-copy";
import { importsApiClient } from "./audienceApiClient";

/** Add from a file (ux.md journey 3): the file, its column match and counts, then Add. */
export function useContactImport(orgId: string, onDone: () => void) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreviewDTO | null>(null);

  const read = useMutation(({ picked, columns }: { picked: File; columns: ColumnMatch | null }) => importsApiClient.preview(orgId, picked, columns), {
    errorMessage: IMPORT_COPY.readFailed,
    onSuccess: ({ preview: next }) => setPreview(next),
  });
  const add = useMutation(({ picked, columns }: { picked: File; columns: ColumnMatch }) => importsApiClient.start(orgId, picked, columns), {
    errorMessage: IMPORT_COPY.addFailed,
    onSuccess: ({ import: added }) => {
      toast.success(IMPORT_COPY.added(added.valid));
      reset();
      onDone();
      router.refresh();
    },
  });

  function reset() {
    setFile(null);
    setPreview(null);
  }

  return {
    file,
    preview,
    reading: read.isLoading,
    adding: add.isLoading,
    pick: (picked: File | null) => {
      setFile(picked);
      setPreview(null);
      if (picked) read.mutate({ picked, columns: null }).catch(() => undefined);
    },
    match: (columns: ColumnMatch) => {
      if (file) read.mutate({ picked: file, columns }).catch(() => undefined);
    },
    add: () => {
      if (file && preview?.columns) add.mutate({ picked: file, columns: preview.columns }).catch(() => undefined);
    },
    reset,
  };
}
