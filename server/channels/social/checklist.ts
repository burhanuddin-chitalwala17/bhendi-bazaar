/**
 * A social card's setup checklist (connect-instagram D4, R12; parent Q111): computed on every read
 * from facts other places own, never stored. Pure, so WhatsApp's card computes its own the same way.
 */

export const CHECKLIST_STEP = {
  CONNECT: "connect",
  REPLIES: "replies",
  FIRST_POST: "first_post",
  COMMENT_DM: "comment_dm",
} as const;
export type ChecklistStep = (typeof CHECKLIST_STEP)[keyof typeof CHECKLIST_STEP];

/** `waiting`: the shop did its part and we wait on the platform (the first message, Q16). */
export const STEP_STATE = { DONE: "done", NEXT: "next", WAITING: "waiting", TODO: "todo" } as const;
export type StepState = (typeof STEP_STATE)[keyof typeof STEP_STATE];

export interface ChecklistStepDTO<S extends string = ChecklistStep> {
  step: S;
  state: StepState;
}

export interface ChecklistFacts {
  connected: boolean;
  /** The shop said it turned message access on. */
  repliesAsked: boolean;
  /** A message has arrived since connecting. */
  messageArrived: boolean;
  /** Meta refused messages more recently than any arrived (D3). */
  messagesOff: boolean;
  posted: boolean;
  commentRuleOn: boolean;
}

/** The first step neither done nor waiting is the next, and the card's main button; the rest wait their turn. */
export function checklist(facts: ChecklistFacts): ChecklistStepDTO[] {
  const replies: StepState | null = facts.messagesOff
    ? null
    : facts.messageArrived
      ? STEP_STATE.DONE
      : facts.repliesAsked
        ? STEP_STATE.WAITING
        : null;
  const known: Array<[ChecklistStep, StepState | null]> = [
    [CHECKLIST_STEP.CONNECT, facts.connected ? STEP_STATE.DONE : null],
    [CHECKLIST_STEP.REPLIES, facts.connected ? replies : null],
    [CHECKLIST_STEP.FIRST_POST, facts.connected && facts.posted ? STEP_STATE.DONE : null],
    [CHECKLIST_STEP.COMMENT_DM, facts.connected && facts.commentRuleOn ? STEP_STATE.DONE : null],
  ];
  return ordered(known);
}

function ordered<S extends string>(known: ReadonlyArray<[S, StepState | null]>): ChecklistStepDTO<S>[] {
  let nextGiven = false;
  return known.map(([step, state]) => {
    if (state) return { step, state };
    const open = nextGiven ? STEP_STATE.TODO : STEP_STATE.NEXT;
    nextGiven = true;
    return { step, state: open };
  });
}

/** WhatsApp's checklist (connect-whatsapp ux.md "Connected, setup open"; R14). */
export const WHATSAPP_STEP = {
  CONNECT: "connect",
  SPENDING_LIMIT: "spending_limit",
  CATALOGUE: "catalogue",
  TEMPLATES: "templates",
  AUTO_REPLIES: "auto_replies",
} as const;
export type WhatsAppStep = (typeof WHATSAPP_STEP)[keyof typeof WHATSAPP_STEP];

export interface WhatsAppChecklistFacts {
  connected: boolean;
  /** The shop answered the spending-limit step, an amount or No limit (whatsapp-sending R2). */
  limitSet: boolean;
  /** Every product is in the WhatsApp catalogue; false until whatsapp-catalogue reports it (Q32). */
  catalogueDone: boolean;
  /** The starter templates are approved; false until campaigns reports them (Q32). */
  templatesApproved: boolean;
  autoRepliesOn: boolean;
}

export function whatsappChecklist(facts: WhatsAppChecklistFacts): ChecklistStepDTO<WhatsAppStep>[] {
  const done = (yes: boolean) => (facts.connected && yes ? STEP_STATE.DONE : null);
  return ordered<WhatsAppStep>([
    [WHATSAPP_STEP.CONNECT, done(true)],
    [WHATSAPP_STEP.SPENDING_LIMIT, done(facts.limitSet)],
    [WHATSAPP_STEP.CATALOGUE, done(facts.catalogueDone)],
    [WHATSAPP_STEP.TEMPLATES, done(facts.templatesApproved)],
    [WHATSAPP_STEP.AUTO_REPLIES, done(facts.autoRepliesOn)],
  ]);
}

export const setupDone = (steps: readonly ChecklistStepDTO<string>[]): boolean => steps.every((s) => s.state === STEP_STATE.DONE);
