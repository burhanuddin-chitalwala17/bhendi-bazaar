import { z } from "zod";
import { createGraphClient, type GraphClient } from "./graph-client";

/**
 * A WhatsApp business account's message templates (whatsapp-sending D5): create, list, delete. Bodies
 * use named parameters (Q22), so a send's values match by name whatever order they are stored in.
 */

const id = z.union([z.string(), z.number()]).transform(String);
const CREATED = z.object({ id, status: z.string().optional(), category: z.string().optional() }).passthrough();
const LISTED = z
  .object({
    data: z.array(
      z
        .object({
          id,
          name: z.string(),
          language: z.string(),
          status: z.string(),
          category: z.string().optional(),
          rejected_reason: z.string().optional(),
        })
        .passthrough(),
    ),
    paging: z.object({ cursors: z.object({ after: z.string().optional() }).passthrough().optional(), next: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();
const OK = z.object({ success: z.boolean() }).passthrough();

/** One template as Meta's `message_templates` takes it: components already in Meta's shape. */
export interface TemplateDefinition {
  name: string;
  /** Meta's code: "en", "hi". */
  language: string;
  /** "MARKETING" or "UTILITY". */
  category: string;
  components: ReadonlyArray<Record<string, unknown>>;
}

export interface MetaTemplate {
  metaId: string;
  name: string;
  language: string;
  /** Meta's own words: APPROVED, PENDING, REJECTED, PAUSED, DISABLED, … */
  status: string;
  category: string | null;
  rejectedReason: string | null;
}

/** Meta's paging stops itself; this bounds a runaway cursor. 250 × 40 is past Meta's per-account limit. */
const PAGE = 250;
const MAX_PAGES = 40;

export function whatsappTemplatesApi(graph: GraphClient = createGraphClient()) {
  const path = (value: string) => encodeURIComponent(value);
  return {
    async create(token: string, businessId: string, template: TemplateDefinition): Promise<{ metaId: string; status: string | null; category: string | null }> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${path(businessId)}/message_templates`,
          step: "wa.template-create",
          token,
          body: { name: template.name, language: template.language, category: template.category, parameter_format: "named", components: template.components },
        },
        CREATED,
      );
      return { metaId: data.id, status: data.status ?? null, category: data.category ?? null };
    },

    /** `complete` is false when the page bound cut the list short: what is missing from it is not known to be gone. */
    async list(token: string, businessId: string): Promise<{ templates: MetaTemplate[]; complete: boolean }> {
      const out: MetaTemplate[] = [];
      let after: string | undefined;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const { data } = await graph.call(
          {
            host: "facebook",
            method: "GET",
            path: `/${path(businessId)}/message_templates`,
            step: "wa.template-list",
            token,
            query: { fields: "id,name,language,status,category,rejected_reason", limit: PAGE, after },
          },
          LISTED,
        );
        for (const t of data.data) {
          out.push({ metaId: t.id, name: t.name, language: t.language, status: t.status, category: t.category ?? null, rejectedReason: t.rejected_reason ?? null });
        }
        after = data.paging?.next ? data.paging.cursors?.after : undefined;
        if (!after) return { templates: out, complete: true };
      }
      return { templates: out, complete: false };
    },

    async remove(token: string, businessId: string, metaId: string, name: string): Promise<void> {
      await graph.call(
        { host: "facebook", method: "DELETE", path: `/${path(businessId)}/message_templates`, step: "wa.template-delete", token, query: { hsm_id: metaId, name } },
        OK,
      );
    },
  };
}
