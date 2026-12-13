import { describe, expect, it } from "vitest";
import { catalogueLine, type CatalogueFacts } from "@server/channels/whatsapp-catalogue/catalogue-line";
import { CATALOGUE_LINE } from "@server/channels/whatsapp-catalogue/catalogue-view.types";

const NOW = new Date("2026-12-04T10:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);
const facts = (over: Partial<CatalogueFacts> = {}): CatalogueFacts => ({
  connected: true, sent: 142, pending: 0, refused: 0, leftOutBy: {}, lastFinishedAt: minutesAgo(3), lastFailed: false, ...over,
});

describe("the WhatsApp card's catalogue line (whatsapp-catalogue ux.md state matrix)", () => {
  it("Success: the count and when it last updated", () => {
    const dto = catalogueLine(facts(), NOW);
    expect(dto).toMatchObject({ line: CATALOGUE_LINE.SUCCESS, inCatalogue: 142, updatedAt: minutesAgo(3).toISOString() });
  });

  it("left out counted by why, AI-only among them, never 'not live' (spec A5)", () => {
    const dto = catalogueLine(facts({ leftOutBy: { no_photo: 4, ai_only: 2, not_live: 9 } }), NOW);
    expect(dto.leftOut).toBe(6);
    expect(dto.leftOutBy).toEqual({ no_photo: 4, ai_only: 2 });
    expect(dto.line).toBe(CATALOGUE_LINE.SUCCESS);
  });

  it("refused items are counted beside the rest, which stay in (spec A6)", () => {
    expect(catalogueLine(facts({ refused: 1 }), NOW)).toMatchObject({ refused: 1, inCatalogue: 142, line: CATALOGUE_LINE.SUCCESS });
  });

  it("First use: adding, x of y, until a batch has finished", () => {
    const dto = catalogueLine(facts({ sent: 40, pending: 102, lastFinishedAt: null }), NOW);
    expect(dto).toMatchObject({ line: CATALOGUE_LINE.FIRST_USE, inCatalogue: 40, total: 142 });
  });

  it("Empty: nothing live, nothing left out", () => {
    expect(catalogueLine(facts({ sent: 0, lastFinishedAt: null }), NOW).line).toBe(CATALOGUE_LINE.EMPTY);
    expect(catalogueLine(facts({ sent: 0, leftOutBy: { not_live: 3 } }), NOW).line).toBe(CATALOGUE_LINE.EMPTY);
  });

  it("only left out is not empty: the shop has something to fix", () => {
    expect(catalogueLine(facts({ sent: 0, lastFinishedAt: null, leftOutBy: { no_photo: 2 } }), NOW).line).toBe(CATALOGUE_LINE.SUCCESS);
  });

  it("Retryable error: the last batch ended with its items still waiting", () => {
    expect(catalogueLine(facts({ pending: 5, lastFailed: true }), NOW).line).toBe(CATALOGUE_LINE.RETRYABLE);
  });

  it("Stale: changes waiting over an hour after the last update", () => {
    expect(catalogueLine(facts({ pending: 5, lastFinishedAt: minutesAgo(120) }), NOW)).toMatchObject({ line: CATALOGUE_LINE.STALE, waiting: 5 });
    expect(catalogueLine(facts({ pending: 5, lastFinishedAt: minutesAgo(30) }), NOW).line).toBe(CATALOGUE_LINE.SUCCESS);
    expect(catalogueLine(facts({ pending: 0, lastFinishedAt: minutesAgo(600) }), NOW).line).toBe(CATALOGUE_LINE.SUCCESS);
  });

  it("Terminal: a number not connected has stopped updating, whatever its counts (spec A7)", () => {
    expect(catalogueLine(facts({ connected: false, pending: 5, lastFailed: true }), NOW).line).toBe(CATALOGUE_LINE.STOPPED);
  });
});
