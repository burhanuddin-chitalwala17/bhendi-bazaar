import { INSTAGRAM, WHATSAPP } from "@/components/channel/channel-copy";
import { formatCurrency } from "@/lib/format";
import { CARD_STATE, SOCIAL_PLATFORM, SOCIAL_PLATFORM_LABELS, type SocialPlatform } from "@server/channels/channel-connection.types";
import { CHECKLIST_STEP, STEP_STATE, WHATSAPP_STEP, type ChecklistStepDTO } from "@server/channels/social/checklist";
import { INBOX_FILTER } from "@server/inbox/inbox-view.types";
import { POST_TAB } from "@server/social/post.types";
import { ROUTES } from "@server/shared/routes";
import type { SocialHomeFigures } from "@/data-access-layer/org/social-home.dal";
import { PLACE_COPY, SOCIAL_HOME_COPY } from "./social-copy";
import { whenWords } from "./post-view";

/** One line of the card: every figure is a door to the screen behind it (R2). */
export interface HomeLine {
  key: string;
  text: string;
  href: string;
  /** Amber: something waits on the shop. */
  urgent?: boolean;
}

export interface HomeProblem {
  platform: SocialPlatform;
  text: string;
  action: string;
  href: string;
}

export interface HomeNextStep {
  text: string;
  action: string;
  href: string;
  done: number;
  of: number;
}

export type SocialHomeView =
  | { kind: "hidden" }
  | { kind: "first-use" }
  | { kind: "running"; problems: HomeProblem[]; needsYou: HomeLine[]; next: HomeNextStep | null; figures: HomeLine[]; allGood: boolean };

const PLATFORM_LABEL: Record<string, string> = SOCIAL_PLATFORM_LABELS;

type Connections = NonNullable<SocialHomeFigures["connections"]>;

const STEP_LABEL: Record<SocialPlatform, Record<string, string>> = {
  [SOCIAL_PLATFORM.INSTAGRAM]: INSTAGRAM.steps,
  [SOCIAL_PLATFORM.WHATSAPP]: WHATSAPP.steps,
};

/** A step opens its own screen where one exists; the rest open the channel's checklist (parent Q111). */
function stepHref(orgId: string, step: string): string {
  if (step === CHECKLIST_STEP.FIRST_POST) return ROUTES.org.newPost(orgId);
  if (step === WHATSAPP_STEP.AUTO_REPLIES) return ROUTES.org.inboxSettings(orgId);
  if (step === WHATSAPP_STEP.SPENDING_LIMIT) return ROUTES.org.messaging(orgId, { limit: true });
  if (step === WHATSAPP_STEP.TEMPLATES) return ROUTES.org.messageTemplates(orgId);
  return ROUTES.org.channels(orgId);
}

function problems(orgId: string, c: Connections): HomeProblem[] {
  const out: HomeProblem[] = [];
  const add = (platform: SocialPlatform, text: string) => out.push({ platform, text, action: SOCIAL_HOME_COPY.reconnect.action, href: ROUTES.org.channels(orgId) });
  if (c.instagram?.state === CARD_STATE.NEEDS_RECONNECT) add(SOCIAL_PLATFORM.INSTAGRAM, SOCIAL_HOME_COPY.reconnect.instagram);
  if (c.whatsapp?.state === CARD_STATE.NEEDS_RECONNECT) add(SOCIAL_PLATFORM.WHATSAPP, SOCIAL_HOME_COPY.reconnect.whatsapp);
  return out;
}

/** The first connected channel, in the Channels page's order, with a step still open (D2). */
function nextStep(orgId: string, c: Connections): HomeNextStep | null {
  const lists: Array<[SocialPlatform, readonly ChecklistStepDTO<string>[] | null | undefined]> = [
    [SOCIAL_PLATFORM.INSTAGRAM, c.instagram?.checklist],
    [SOCIAL_PLATFORM.WHATSAPP, c.whatsapp?.checklist],
  ];
  for (const [platform, steps] of lists) {
    const next = steps?.find((s) => s.state === STEP_STATE.NEXT);
    if (!steps || !next) continue;
    const label = STEP_LABEL[platform][next.step] ?? next.step;
    return {
      text: SOCIAL_HOME_COPY.next(label, SOCIAL_PLATFORM_LABELS[platform]),
      action: label,
      href: stepHref(orgId, next.step),
      done: steps.filter((s) => s.state === STEP_STATE.DONE).length,
      of: steps.length,
    };
  }
  return null;
}

function figures(orgId: string, f: SocialHomeFigures): HomeLine[] {
  const out: HomeLine[] = [];
  if (f.answered) out.push({ key: "answered", text: SOCIAL_HOME_COPY.answered(f.answered), href: ROUTES.org.inbox(orgId, undefined, INBOX_FILTER.AUTO) });
  const posts = f.posts ? SOCIAL_HOME_COPY.posts(f.posts.published, f.posts.nextDueAt ? whenWords(f.posts.nextDueAt) : null) : null;
  if (posts) out.push({ key: "posts", text: posts, href: ROUTES.org.posts(orgId, f.posts?.nextDueAt ? POST_TAB.SCHEDULED : POST_TAB.PUBLISHED) });
  for (const w of f.waiting ?? []) {
    if (w.posts > 0) out.push({ key: `waiting-${w.kind}`, text: SOCIAL_HOME_COPY.waiting(w.posts, PLACE_COPY[w.kind].platform), href: ROUTES.org.channels(orgId) });
  }
  const used = f.spend ? f.spend.spentPaise + f.spend.reservedPaise : 0;
  if (f.spend && used > 0) {
    const limit = f.spend.limitPaise === null ? null : formatCurrency(f.spend.limitPaise);
    out.push({ key: "spend", text: SOCIAL_HOME_COPY.spend(formatCurrency(used), limit), href: ROUTES.org.shopDetails(orgId) });
  }
  return out;
}

/**
 * The card, most urgent first (D2; ux "Card order"): a connection needing the shop, messages needing it,
 * the next setup step, then the figures. A figure at zero or that failed to answer is left out (R3, Partial).
 */
export function socialHomeView(orgId: string, f: SocialHomeFigures): SocialHomeView {
  const c = f.connections;
  // Neither platform is open to shops and none is connected: nothing to offer (Q8).
  if (c && !c.instagram && !c.whatsapp) return { kind: "hidden" };
  if (c && [c.instagram, c.whatsapp].every((card) => !card || card.state === CARD_STATE.NOT_CONNECTED)) return { kind: "first-use" };

  // One line per platform: the inbox has no all-platforms tab, so each line opens what it counts (R2, Q8).
  const needing = f.inbox ? f.inbox.platforms.filter((p) => p.needsYou > 0) : [];
  const needsYou: HomeLine[] = needing.map((p) => ({
    key: `needs-you-${p.platform}`,
    text: needing.length > 1 ? SOCIAL_HOME_COPY.needsYouOn(p.needsYou, PLATFORM_LABEL[p.platform] ?? p.platform) : SOCIAL_HOME_COPY.needsYou(p.needsYou),
    href: ROUTES.org.inbox(orgId, p.platform, INBOX_FILTER.NEEDS_YOU),
    urgent: true,
  }));
  const issues = c ? problems(orgId, c) : [];
  const next = c ? nextStep(orgId, c) : null;
  return {
    kind: "running",
    problems: issues,
    needsYou,
    next,
    figures: figures(orgId, f),
    // A figure that failed to answer is unknown, not quiet: "All good" needs both the inbox and the connections (ux Partial).
    allGood: f.inbox !== null && c !== null && issues.length === 0 && needsYou.length === 0 && !next,
  };
}
