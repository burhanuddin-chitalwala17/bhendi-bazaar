import { WRITING_ADAPTER, type WritingAdapterKey } from "@server/content/writing/registry";
import type { WritingAdapter } from "@server/content/writing/adapters/adapter";
import { geminiWritingAdapter } from "@server/content/writing/adapters/gemini";

/** Every text provider the platform can speak to, by our name for it. */
export const WRITING_ADAPTERS: Record<WritingAdapterKey, WritingAdapter> = {
  [WRITING_ADAPTER.GEMINI]: geminiWritingAdapter,
};
