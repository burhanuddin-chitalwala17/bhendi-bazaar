import { z } from "zod";

import { refusalOf } from "@server/campaigns/templates";
import { CAMPAIGNS_COPY, MAX_LIMIT_PAISE, MESSAGE_CATEGORY, MIN_LIMIT_PAISE, TEMPLATE_LANGUAGE, WEEKDAYS } from "@server/campaigns/campaigns.types";

/** The version the form read: a stale save is refused (whatsapp-sending Q21). */
const version = z.number().int().min(0);

/** An amount of at least ₹100 in paise, or null for "No limit" (R2, ux.md: Refused). */
export const messagingLimitSchema = z
  .object({ limitPaise: z.number({ error: CAMPAIGNS_COPY.limitPick }).int().min(MIN_LIMIT_PAISE, CAMPAIGNS_COPY.limitTooLow).max(MAX_LIMIT_PAISE, CAMPAIGNS_COPY.limitTooHigh).nullable(), version })
  .strict();
export type MessagingLimitInput = z.infer<typeof messagingLimitSchema>;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, CAMPAIGNS_COPY.badTime);
const day = z
  .object({ open: time, close: time })
  .strict()
  .refine((d) => d.close > d.open, { message: CAMPAIGNS_COPY.closesBeforeOpening, path: ["close"] })
  .nullable();

/** Shop hours, every day present; a closed day is null (R8, ux.md journey 4). */
export const messagingHoursSchema = z
  .object({ hours: z.object(Object.fromEntries(WEEKDAYS.map((d) => [d, day])) as Record<(typeof WEEKDAYS)[number], typeof day>).strict(), version })
  .strict();
export type MessagingHoursInput = z.infer<typeof messagingHoursSchema>;

const whole = (min: number, max: number) => z.number().int().min(min, CAMPAIGNS_COPY.advancedRange).max(max, CAMPAIGNS_COPY.advancedRange);

/** Advanced (R8, parent Q112); the service holds the same bounds. */
export const messagingAdvancedSchema = z
  .object({
    howOftenDay: whole(1, 7),
    howOftenWeek: whole(1, 7),
    greetingDelaySeconds: whole(0, 600),
    botPauseHours: whole(1, 72),
    alertsPerProductPerDay: whole(1, 5),
    version,
  })
  .strict()
  .refine((a) => a.howOftenDay <= a.howOftenWeek, { message: CAMPAIGNS_COPY.howOftenRange, path: ["howOftenDay"] });
export type MessagingAdvancedInput = z.infer<typeof messagingAdvancedSchema>;

const button = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("QUICK_REPLY"), text: z.string().trim().min(1).max(25, CAMPAIGNS_COPY.templateButton) }).strict(),
  z
    .object({
      kind: z.literal("URL"),
      text: z.string().trim().min(1).max(25, CAMPAIGNS_COPY.templateButton),
      url: z.string().trim().url().startsWith("https://", CAMPAIGNS_COPY.templateButton).max(2000),
    })
    .strict(),
]);

/** A shop's own template, as the editor submits it (R6, Q5). The footer is ours, never the shop's. */
export const newTemplateSchema = z
  .object({
    title: z.string().trim().min(1, CAMPAIGNS_COPY.templateBadTitle).max(60),
    language: z.enum([TEMPLATE_LANGUAGE.EN, TEMPLATE_LANGUAGE.HI]),
    category: z.enum([MESSAGE_CATEGORY.MARKETING, MESSAGE_CATEGORY.UTILITY]),
    header: z.string().trim().max(60, CAMPAIGNS_COPY.templateHeader).nullable(),
    body: z.string().trim().min(1, CAMPAIGNS_COPY.templateEmpty).max(1024, CAMPAIGNS_COPY.templateTooLong),
    buttons: z.array(button).max(3, CAMPAIGNS_COPY.templateTooManyButtons),
  })
  .strict()
  // The editor's own refusals (blanks at the edges, unknown blanks), so the form says what the server will.
  .superRefine((t, ctx) => {
    const refusal = refusalOf(t);
    if (refusal) ctx.addIssue({ code: "custom", message: refusal, path: ["body"] });
  });
export type NewTemplateBody = z.infer<typeof newTemplateSchema>;
