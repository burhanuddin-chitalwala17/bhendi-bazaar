import { inputTokensOf } from "@server/content/writing/port";
import { WRITING_PURPOSE, CHAT_READ_FIELDS, type ChatReadInput, type ChatReadQuestion } from "@server/content/writing/writing.types";

import { ANSWER } from "../listing-facts";
import type { ChatQuestion, ListingQuestion } from "../listing-questions.types";

/** What one read may carry (listing-chat D4): the open card first, then at most 19 more questions, each with at most 40 answers. */
export const READ_QUESTIONS_MAX = 20;
export const READ_ANSWERS_MAX = 40;
/** The most a read sends, by the port's own worst-case count: the largest type must stay under it (D4's test). */
export const READ_INPUT_TOKENS_MAX = 4_000;

const tokensOf = (text: string, chat: ChatReadInput) =>
  inputTokensOf({ purpose: WRITING_PURPOSE.CHAT_READ, orgId: "", subjectKey: "", attempt: 1, input: { notes: text, categories: [], chat }, imageAssetIds: [] });

const isChoice = (q: ChatQuestion): q is ListingQuestion => q.answer === ANSWER.CHOICE && q.options.length > 0;
const asked = (q: ListingQuestion, answers = READ_ANSWERS_MAX): ChatReadQuestion => ({ key: q.key, label: q.label, options: q.options.slice(0, answers) });

/**
 * The questions a typed message may answer, from the product's open questions: choices only (a number or a yes/no is a card,
 * not a typed read), the open card first, capped by count and answers, and then by the call's token ceiling: other questions
 * go from the end first, then the open card's own answers, so a long message never loses the question on screen.
 */
export function chatReadInput(questions: readonly ChatQuestion[], openKey: string | null, text: string): ChatReadInput {
  const choices = questions.filter(isChoice);
  const openQuestion = openKey ? choices.find((q) => q.key === openKey) : undefined;
  const rest = choices.filter((q) => q !== openQuestion);
  let open = openQuestion ? asked(openQuestion) : null;
  const others = rest.slice(0, READ_QUESTIONS_MAX - (open ? 1 : 0)).map((q) => asked(q));
  const chat = (): ChatReadInput => ({ open, others, fields: CHAT_READ_FIELDS });

  while (others.length > 0 && tokensOf(text, chat()) > READ_INPUT_TOKENS_MAX) others.pop();
  while (open && open.options.length > 1 && tokensOf(text, chat()) > READ_INPUT_TOKENS_MAX) open = { ...open, options: open.options.slice(0, Math.max(1, open.options.length - 5)) };
  return chat();
}
