import type { ListingQuestion } from "@server/listing/listing-questions.types";
import { CHANNEL, CHANNEL_LABELS, type Channel } from "@server/shared/channels";
import { factsLine } from "./chat-lines";

/** The marketplaces that ask a question, by name (the storefront asks nothing here: its own needs are the minimum and the required facts). */
export const askersOf = (question: ListingQuestion): Channel[] => question.askedBy.filter((channel) => channel !== CHANNEL.STORE);

export const askerNames = (channels: readonly Channel[]): string => channels.map((channel) => CHANNEL_LABELS[channel]).join(", ");

/** Each marketplace with the questions only it (or it too) asks, in the order the walk meets them (C8 First use, programme Q45). */
export function byMarketplace(walk: readonly ListingQuestion[]): Array<{ channel: Channel; label: string; questions: ListingQuestion[] }> {
  const out = new Map<Channel, ListingQuestion[]>();
  for (const question of walk) for (const channel of askersOf(question)) out.set(channel, [...(out.get(channel) ?? []), question]);
  return [...out].map(([channel, questions]) => ({ channel, label: CHANNEL_LABELS[channel], questions }));
}

/** "Amazon", "Amazon and Flipkart": the marketplaces a sentence names. */
export const joinNames = (labels: readonly string[]): string => (labels.length <= 2 ? labels.join(" and ") : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`);

export const factsOfQuestions = (questions: readonly ListingQuestion[]): string => factsLine(questions.map((q) => q.key), questions);
