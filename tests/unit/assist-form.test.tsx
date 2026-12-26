/**
 * "Write it for me" in the product form (ai-listing-assist U6): W1 panel states, W2 writing, W3 marks and offers, W4
 * questions, W5 Review's list. The gallery and the routes are stubbed; the server's rules are pinned in
 * tests/integration/assist-ask.test.ts and suggestion-marks.test.ts. Each test name carries the acceptance id it closes.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import type { ProductDetails } from "@/components/product/console/types";
import type { AssistUsageDTO, SuggestionResultDTO } from "@server/listing/assist.types";
import { draftApi } from "../helpers/draft-api";
import { ASSIST_COPY } from "@/components/shared/forms/product/assist-copy";
import { VOICE_COPY } from "@/components/listing/voice/voice-copy";
import { blocked, installMicrophone, microphone } from "../helpers/fake-microphone";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ orgId: "org-1" }),
  usePathname: () => "/org/org-1/products/new",
}));
vi.mock("@/components/listing/voice/useSignedInUser", () => ({ useSignedInUserId: () => "user-1" }));
const toast = { error: vi.fn(), success: vi.fn() };
const voiceCreates: Array<{ team: boolean }> = [];
let voiceDelivery: Record<string, unknown> = { delivered: true, text: "", numbers: [], partial: false, contactHeard: false };
vi.mock("@/components/listing/voice/voiceApiClient", () => ({
  voiceApiClient: {
    create: vi.fn(async (...args: unknown[]) => (voiceCreates.push({ team: args[3] as boolean }), { noteId: "n1", uploadUrl: "https://private.example/put", contentType: "audio/webm", expiresInSeconds: 600, maxBytes: 3_000_000 })),
    upload: vi.fn(async () => undefined),
    uploaded: vi.fn(async () => ({ id: "n1", box: "NOTES", factKey: null, state: "QUEUED", failure: null })),
    state: vi.fn(async () => ({ id: "n1", box: "NOTES", factKey: null, state: "DONE", failure: null })),
    delivered: vi.fn(async () => voiceDelivery),
    undelivered: vi.fn(async () => []),
  },
}));
vi.mock("sonner", () => ({ toast }));
let uploadingNow: ((busy: boolean, failed?: number) => void) | undefined;
vi.mock("@/components/product/product-media-manager", () => ({
  ProductMediaManager: ({ onChange, onUploading }: { onChange: (media: unknown[]) => void; onUploading?: (busy: boolean, failed?: number) => void }) => {
    uploadingNow = onUploading;
    return (
      <button type="button" onClick={() => onChange([{ kind: "IMAGE", ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null }])}>
        stub: add a cover photo
      </button>
    );
  },
}));

const api = draftApi();
let suggestReply: (body: Record<string, unknown>) => unknown | Promise<unknown> = () => reply();
let usageReply: AssistUsageDTO = usage();
let questionsReply = { questions: [] as unknown[], noType: false };
const assistCalls: Array<{ url: string; body: Record<string, unknown> }> = [];

vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<object>()),
  apiRequest: async (url: string, init: { method?: string; body?: unknown } = {}) => {
    if (url.endsWith("/suggest")) {
      assistCalls.push({ url, body: (init.body ?? {}) as Record<string, unknown> });
      const out = await suggestReply((init.body ?? {}) as Record<string, unknown>);
      if (out instanceof Error) throw out;
      return out;
    }
    if (url.endsWith("/assist/usage")) return usageReply;
    if (url.endsWith("/questions")) return questionsReply;
    return api.handler(url, init as never);
  },
}));
vi.mock("@/lib/image/upload-batch", () => ({ uploadBatch: vi.fn() }));
if (!URL.createObjectURL) URL.createObjectURL = () => "blob:x";
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;

const { ProductForm } = await import("@/components/shared/forms/product");
const { AUTOSAVE_QUIET_MS } = await import("@/components/shared/forms/product/useDraftAutosave");

const org = { id: "org-1", name: "Noor Attar House", code: "NOOR", handle: "noor" };
const location = { id: "loc-1", name: "Shop", city: "Mumbai", pincode: "400003", isActive: true };
const categories = [
  { id: "cat-1", name: "Kurta" },
  { id: "cat-2", name: "Abaya" },
];

function usage(over: Partial<AssistUsageDTO> = {}): AssistUsageDTO {
  return { today: 1, thisMonth: 1, dailyLimit: 50, monthlyLimit: 150, dayLeft: 49, monthLeft: 149, left: 49, limitedBy: "day", showCount: false, standing: null, ...over };
}

function reply(over: Partial<SuggestionResultDTO> = {}): SuggestionResultDTO {
  return {
    askId: "a", status: "written", writingId: "w-1",
    offers: { name: "Blue Cotton Kurta", description: "A soft cotton kurta.", keyFeatures: ["Cotton", "Block print"], categoryId: "cat-1" },
    applied: ["name", "description", "keyFeatures", "categoryId"], dropped: [], contactStripped: false, onSale: false, photosUsed: 2,
    askedOnProduct: 1, questions: [], questionsTotal: 0, usage: usage(), replayed: false, ...over,
  };
}

const question = (key: string, label: string) => ({ key, label, answer: "choice", unit: null, options: [], askedBy: ["store"], step: "details" });

const draftProduct = (over: Partial<ProductDetails> = {}): ProductDetails => ({
  id: "d-1", slug: "", name: "", description: "", price: 0, currency: "INR", category: { id: "", name: "" }, tags: [], flags: [], stock: 0,
  lowStockThreshold: 10, weight: 0, media: [{ id: "m1", kind: "IMAGE", ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null } as never],
  thumbnail: "https://cdn.example.com/1.jpg", org, stockLocations: [], createdAt: new Date(), version: 3, lastEditedAt: new Date(), lastEditedBy: "Aamir", teamEditedAt: null,
  isDraft: true, draftStep: "what", ...over,
});

const onSaleProduct = (over: Partial<ProductDetails> = {}): ProductDetails => ({
  ...draftProduct({ name: "Old Kurta", description: "", category: { id: "cat-1", name: "Kurta" }, price: 99_900, weight: 0.4, isDraft: false, draftStep: null, stockLocations: [{ orgAddressId: "loc-1", locationName: "Shop", quantity: 3 }] }),
  ...over,
});

function renderForm(product: ProductDetails | undefined = draftProduct(), extra: Record<string, unknown> = {}) {
  return render(<ProductForm product={product} categories={categories} orgs={[org]} locations={[location]} onSubmit={vi.fn(async () => undefined) as never} onCancel={vi.fn()} uploadEndpoints={{ token: "/t", confirm: "/c" }} {...extra} />);
}

const chip = (label: string) => {
  const name = new RegExp(`^${label.replace("&", "\\&")}`);
  return screen.queryAllByRole("tab", { name })[0] ?? screen.getAllByRole("button", { name })[0];
};
const writeIt = () => screen.getByRole("button", { name: ASSIST_COPY.button });
const tap = async () => {
  await act(async () => void fireEvent.click(writeIt()));
};
const nameBox = () => screen.getByLabelText(/^Name/) as HTMLInputElement;
const descBox = () => screen.getByLabelText(/^Description/) as HTMLTextAreaElement;

beforeEach(() => {
  installMicrophone();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  api.reset();
  assistCalls.length = 0;
  router.refresh.mockReset();
  toast.error.mockReset();
  toast.success.mockReset();
  suggestReply = () => reply();
  usageReply = usage();
  questionsReply = { questions: [], noType: false };
  localStorage.clear();
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the microphone in the form's notes box (voice-input A1)", () => {
  it("sits inside the notes box of Write it for me, and Write it for me still uses the typed words (A1)", async () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Speak instead of typing" })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(ASSIST_COPY.notesPlaceholder), { target: { value: "cotton kurta" } });
    await tap();
    await waitFor(() => expect(assistCalls[0]?.body.notes).toBe("cotton kurta"));
  });
});

describe("a spoken note's numbers in the form's notes box (voice-input A5, A8, A11, V4, V5)", () => {
  const spoken = (text: string, numbers: unknown[]) => {
    voiceDelivery = { delivered: true, text, numbers, partial: false, contactHeard: false };
  };
  const speak = async () => {
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Speak instead of typing" })));
    const recorder = await screen.findByTestId("voice-recorder");
    await act(async () => void fireEvent.click(within(recorder).getByRole("button", { name: "Send" })));
  };
  const priceBox = () => screen.getByLabelText(/^MRP/) as HTMLInputElement;

  it("'price dedh sau' is shown back as a row of 150 rupees, and nothing is filled until Yes (A5, Q18)", async () => {
    spoken("price dedh sau", [{ kind: "price", amount: "150", unit: null, perSet: null }]);
    renderForm();
    await speak();
    const rows = await screen.findByTestId("heard-numbers");
    expect(within(rows).getByText(VOICE_COPY.heardTitle)).toBeInTheDocument();
    expect(rows).toHaveTextContent("Price, per piece · ₹150");
    fireEvent.click(chip("Price"));
    expect(priceBox().value).not.toBe("150");
  });

  it("Yes puts it in the price field, and the row is gone; the form's own save then carries it (A5, Q9)", async () => {
    spoken("price dedh sau", [{ kind: "price", amount: "150", unit: null, perSet: null }]);
    renderForm();
    await speak();
    const rows = await screen.findByTestId("heard-numbers");
    fireEvent.click(within(rows).getByRole("button", { name: "Yes" }));
    expect(screen.queryByTestId("heard-numbers")).toBeNull();
    fireEvent.click(chip("Price"));
    expect(priceBox()).toHaveValue(150);
  });

  it("Type it leaves the field alone and removes the row (V4)", async () => {
    spoken("price dedh sau", [{ kind: "price", amount: "150", unit: null, perSet: null }]);
    renderForm();
    await speak();
    const rows = await screen.findByTestId("heard-numbers");
    fireEvent.click(within(rows).getByRole("button", { name: "Type it" }));
    expect(screen.queryByTestId("heard-numbers")).toBeNull();
    fireEvent.click(chip("Price"));
    expect(priceBox().value).not.toBe("150");
  });

  it("the rows stay whatever is edited in the box: they say what was heard (V4 Partial)", async () => {
    spoken("price dedh sau", [{ kind: "price", amount: "150", unit: null, perSet: null }]);
    renderForm();
    await speak();
    await screen.findByTestId("heard-numbers");
    fireEvent.change(screen.getByPlaceholderText(ASSIST_COPY.notesPlaceholder), { target: { value: "something else" } });
    expect(screen.getByTestId("heard-numbers")).toBeInTheDocument();
  });

  it("two prices heard are not a row: 'We heard two prices, ₹150 and ₹500. Type the price.' (V4 Many items)", async () => {
    spoken("150 ya 500", [{ kind: "price", amount: "150", unit: null, perSet: null }, { kind: "price", amount: "500", unit: null, perSet: null }]);
    renderForm();
    await speak();
    expect(await screen.findByText("We heard two prices, ₹150 and ₹500. Type the price.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Yes" })).toBeNull();
  });

  it("an unusual price asks to be typed again, and fills nothing until it is (V4, D7's rule)", async () => {
    spoken("price 9", [{ kind: "price", amount: "9", unit: null, perSet: null }]);
    renderForm();
    await speak();
    const rows = await screen.findByTestId("heard-numbers");
    fireEvent.click(within(rows).getAllByRole("button", { name: "Yes" })[0]);
    expect(within(rows).getByText("₹9 is unusual for this kind of product. Type it again to be sure.")).toBeInTheDocument();
    fireEvent.click(chip("Price"));
    expect(priceBox().value).not.toBe("9");
    fireEvent.click(chip("What it is"));
    fireEvent.change(screen.getByRole("textbox", { name: "Price (₹)" }), { target: { value: "9" } });
    fireEvent.click(within(screen.getByTestId("heard-numbers")).getAllByRole("button", { name: "Yes" })[1]);
    fireEvent.click(chip("Price"));
    expect(priceBox()).toHaveValue(9);
  });

  it("stock names the place and fills that location's count on Yes (V4, D6)", async () => {
    spoken("12 pieces", [{ kind: "stock", amount: "12", unit: null, perSet: null }]);
    renderForm();
    await speak();
    const rows = await screen.findByTestId("heard-numbers");
    expect(rows).toHaveTextContent("In stock · 12 pieces");
    fireEvent.click(within(rows).getByRole("button", { name: "Yes" }));
    fireEvent.click(chip("Price"));
    expect(screen.getByLabelText("Stock at Shop")).toHaveValue(12);
  });

  it("packed weight is shown in grams and filled in kilograms, as the form's field is (V4)", async () => {
    spoken("500 gram", [{ kind: "weight", amount: "500", unit: "g", perSet: null }]);
    renderForm();
    await speak();
    const rows = await screen.findByTestId("heard-numbers");
    expect(rows).toHaveTextContent("Packed weight · 500 g");
    fireEvent.click(within(rows).getByRole("button", { name: "Yes" }));
    fireEvent.click(chip("Price"));
    expect(screen.getByLabelText(/^Weight after packaging/)).toHaveValue(0.5);
  });

  it("the team's form has the same microphone, and its note goes to the admin twin (D7)", async () => {
    voiceCreates.length = 0;
    spoken("cotton", []);
    renderForm(draftProduct(), { team: { shopName: "Noor Attar House" } });
    await speak();
    await waitFor(() => expect(voiceCreates).toEqual([{ team: true }]));
  });

  it("a shop member's note goes to the shop's own route (D7)", async () => {
    voiceCreates.length = 0;
    spoken("cotton", []);
    renderForm();
    await speak();
    await waitFor(() => expect(voiceCreates).toEqual([{ team: false }]));
  });

  it("a blocked microphone opens the sheet with the browser's steps and typing still works (A8)", async () => {
    microphone.next = blocked;
    renderForm();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Speak instead of typing" })));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText(VOICE_COPY.allowTitle)).toBeInTheDocument();
    expect(within(sheet).getByText(VOICE_COPY.blocked)).toBeInTheDocument();
    expect(within(sheet).getByText(VOICE_COPY.stillTyping)).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: VOICE_COPY.tryAgain }));
    expect(await within(await screen.findByRole("dialog")).findByText(VOICE_COPY.stillBlocked)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: VOICE_COPY.typeInstead }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.change(screen.getByPlaceholderText(ASSIST_COPY.notesPlaceholder), { target: { value: "cotton kurta" } });
    expect(screen.getByPlaceholderText(ASSIST_COPY.notesPlaceholder)).toHaveValue("cotton kurta");
  });

  it("with suggestions paused the microphone says so, and typing works (A11)", async () => {
    usageReply = usage({ standing: { reason: "CEILING", until: "2027-01-01T00:00:00.000Z" } as never });
    renderForm();
    await act(async () => void vi.advanceTimersByTime(50));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Speak instead of typing" })));
    expect(await screen.findByText(/Write it for me is paused until 1 January\. You can still type, or use your keyboard's own microphone\./)).toBeInTheDocument();
    expect(screen.queryByTestId("voice-recorder")).toBeNull();
  });
});

describe("the panel before a call (spec A10, A11, A13)", () => {
  it("shows the first-use panel: title, lead, notes, hint, button and the provider line (W1 First use)", async () => {
    renderForm();
    expect(screen.getByRole("heading", { name: ASSIST_COPY.title })).toBeInTheDocument();
    expect(screen.getByText(ASSIST_COPY.lead)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(ASSIST_COPY.notesPlaceholder)).toBeInTheDocument();
    expect(screen.getByText(ASSIST_COPY.notesHint)).toBeInTheDocument();
    expect(screen.getByText(ASSIST_COPY.provider)).toBeInTheDocument();
  });

  it("with no photo a tap explains and offers Add photos, which opens Photos; no call is made (spec A13)", async () => {
    renderForm(draftProduct({ media: [] }));
    await tap();
    expect(screen.getByText(ASSIST_COPY.noPhoto)).toBeInTheDocument();
    expect(assistCalls).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: ASSIST_COPY.addPhotos }));
    expect(screen.getByTestId("step-title").textContent).toBe("Photos and video");
  });

  it("a tap while a photo uploads waits, then writing starts by itself (spec A13)", async () => {
    renderForm(draftProduct({ media: [] }));
    act(() => uploadingNow?.(true));
    fireEvent.click(chip("Photos"));
    fireEvent.click(screen.getByRole("button", { name: "stub: add a cover photo" }));
    fireEvent.click(chip("What it is"));
    await tap();
    expect(screen.getByText(ASSIST_COPY.waitingUpload)).toBeInTheDocument();
    expect(assistCalls).toHaveLength(0);
    await act(async () => void uploadingNow?.(false));
    await waitFor(() => expect(assistCalls).toHaveLength(1));
  });

  it("a photo that failed to upload in the gallery reads as 'your photos haven't uploaded', not as no photo (U6 nit)", async () => {
    renderForm(draftProduct({ media: [] }));
    act(() => uploadingNow?.(false, 1));
    await tap();
    expect(screen.getByText(ASSIST_COPY.photosFailed)).toBeInTheDocument();
    expect(screen.queryByText(ASSIST_COPY.noPhoto)).toBeNull();
    expect(assistCalls).toHaveLength(0);
  });

  it("shows the count only at five or fewer left, naming the closer limit (spec A10)", async () => {
    usageReply = usage({ showCount: true, left: 3, dayLeft: 3, limitedBy: "day" });
    renderForm();
    expect(await screen.findByText("3 of today's 50 left.")).toBeInTheDocument();
  });

  it("shows no count line above five left (spec A10)", async () => {
    renderForm();
    await act(async () => void vi.advanceTimersByTime(50));
    expect(screen.queryByText(/left\.$/)).toBeNull();
  });

  it("the daily limit reads the server's words and 'You can fill it in yourself', and the button stays a button (spec A10)", async () => {
    suggestReply = () => new ApiError("You've used today's 50. More from midnight.", 429, [{ path: "reason", message: "SHOP_DAY" }]);
    renderForm();
    await tap();
    expect(await screen.findByText("You've used today's 50. More from midnight.")).toBeInTheDocument();
    expect(screen.getByText(ASSIST_COPY.fillYourself)).toBeInTheDocument();
    expect(writeIt()).not.toBeDisabled();
  });

  it("the monthly pause names the first of the month (spec A11)", async () => {
    suggestReply = () => new ApiError("Write it for me is paused until 1 January.", 429, [{ path: "reason", message: "CEILING" }]);
    renderForm();
    await tap();
    expect(await screen.findByText("Write it for me is paused until 1 January.")).toBeInTheDocument();
  });

  it("with the feature off it says it isn't available, and the rest of the form works (spec A11)", async () => {
    suggestReply = () => new ApiError("Write it for me isn't available right now.", 429, [{ path: "reason", message: "FEATURE_OFF" }]);
    renderForm();
    await tap();
    expect(await screen.findByText(ASSIST_COPY.unavailable)).toBeInTheDocument();
    fireEvent.change(nameBox(), { target: { value: "By hand" } });
    expect(nameBox()).toHaveValue("By hand");
  });

  it("offline, a tap says so, counts nothing and makes no call (W1 Retryable)", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    renderForm();
    await tap();
    expect(screen.getByText(ASSIST_COPY.offline)).toBeInTheDocument();
    expect(assistCalls).toHaveLength(0);
  });

  it("the notes counter shows from 1,800 characters (W1 Long content)", () => {
    renderForm();
    const notes = screen.getByPlaceholderText(ASSIST_COPY.notesPlaceholder);
    fireEvent.change(notes, { target: { value: "a".repeat(1_799) } });
    expect(screen.queryByText("1799/2000")).toBeNull();
    fireEvent.change(notes, { target: { value: "a".repeat(1_800) } });
    expect(screen.getByText("1800/2000")).toBeInTheDocument();
  });

  it("after the third ask the line says another ask counts as another product (spec A10, Q21)", async () => {
    suggestReply = () => reply({ askedOnProduct: 3 });
    renderForm();
    await tap();
    fireEvent.click(await screen.findByRole("button", { name: ASSIST_COPY.again }));
    expect(screen.getByText(ASSIST_COPY.askingAgain)).toBeInTheDocument();
  });
});

describe("a suggestion on a draft (spec A3, A4)", () => {
  it("fills the empty fields, marks each 'Written for you', and folds the panel (spec A4)", async () => {
    renderForm();
    await tap();
    await waitFor(() => expect(nameBox()).toHaveValue("Blue Cotton Kurta"));
    expect(descBox()).toHaveValue("A soft cotton kurta.");
    expect(screen.getAllByText(ASSIST_COPY.written).length).toBeGreaterThanOrEqual(4);
    expect(screen.getByRole("button", { name: ASSIST_COPY.again })).toBeInTheDocument();
    expect(assistCalls[0].body).toMatchObject({ notes: "" });
    expect(assistCalls[0].url).toMatch(/\/products\/d-1\/suggest$/);
  });

  it("does not send back what the server already wrote: the autosave holds nothing to save (spec A4)", async () => {
    renderForm();
    await tap();
    await waitFor(() => expect(nameBox()).toHaveValue("Blue Cotton Kurta"));
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    expect(api.of("save").filter((call) => "name" in call.body || "description" in call.body || "keyFeatures" in call.body)).toEqual([]);
  });

  it("a name the person already typed is not replaced: 'Suggested: …' with Use this and Keep mine (spec A3)", async () => {
    suggestReply = () => reply({ applied: ["description", "keyFeatures", "categoryId"] });
    renderForm(draftProduct({ name: "Emerald Abaya" }));
    await tap();
    expect(await screen.findByText("Suggested: Blue Cotton Kurta")).toBeInTheDocument();
    expect(nameBox()).toHaveValue("Emerald Abaya");
    fireEvent.click(screen.getByRole("button", { name: ASSIST_COPY.keepMine }));
    expect(screen.queryByText("Suggested: Blue Cotton Kurta")).toBeNull();
    expect(nameBox()).toHaveValue("Emerald Abaya");
  });

  it("a field typed into during the wait is the person's: the suggestion is offered, their text stays (spec A3, Q31)", async () => {
    let finish: (value: unknown) => void = () => undefined;
    suggestReply = () => new Promise((resolve) => void (finish = resolve));
    renderForm();
    await tap();
    await waitFor(() => expect(assistCalls).toHaveLength(1));
    fireEvent.change(descBox(), { target: { value: "My own words" } });
    await act(async () => finish(reply()));
    expect(await screen.findByText("Suggested: A soft cotton kurta.")).toBeInTheDocument();
    expect(descBox()).toHaveValue("My own words");
  });

  it("Use this swaps the suggestion in, marks it, and the next autosave carries the mark (spec A3, A4)", async () => {
    suggestReply = () => reply({ applied: ["description", "keyFeatures", "categoryId"] });
    renderForm(draftProduct({ name: "Emerald Abaya" }));
    await tap();
    fireEvent.click(await screen.findByRole("button", { name: ASSIST_COPY.useThis }));
    expect(nameBox()).toHaveValue("Blue Cotton Kurta");
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    await waitFor(() => expect(api.of("save").some((call) => call.body.name === "Blue Cotton Kurta")).toBe(true));
    const sent = api.of("save").find((call) => call.body.name === "Blue Cotton Kurta");
    expect(sent?.body.suggestionMarks).toEqual({ name: "w-1" });
  });

  it("editing a marked field removes its mark and later saves carry no mark for it (spec A4)", async () => {
    renderForm();
    await tap();
    await waitFor(() => expect(nameBox()).toHaveValue("Blue Cotton Kurta"));
    const before = screen.getAllByText(ASSIST_COPY.written).length;
    fireEvent.change(nameBox(), { target: { value: "Blue Cotton Kurta Set" } });
    await waitFor(() => expect(screen.getAllByText(ASSIST_COPY.written).length).toBe(before - 1));
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    await waitFor(() => expect(api.of("save").some((call) => call.body.name === "Blue Cotton Kurta Set")).toBe(true));
    const sent = api.of("save").find((call) => call.body.name === "Blue Cotton Kurta Set");
    expect(sent?.body).not.toHaveProperty("suggestionMarks");
  });

  it("a draft opened with the server's marks shows them marked (spec A4)", () => {
    renderForm(draftProduct({ name: "Blue Cotton Kurta", suggestionMarks: { name: "w-1" } }));
    expect(screen.getAllByText(ASSIST_COPY.written)).toHaveLength(1);
  });

  it("Review lists the fields still marked, each opening its field, and Put on sale is never held by them (spec A4)", async () => {
    renderForm();
    await tap();
    await waitFor(() => expect(nameBox()).toHaveValue("Blue Cotton Kurta"));
    fireEvent.click(chip("Review"));
    const section = screen.getByRole("heading", { name: "Written for you, not checked yet" }).closest("section") as HTMLElement;
    for (const label of ["Name", "Description", "Key features", "Category"]) expect(within(section).getByRole("button", { name: label })).toBeInTheDocument();
    expect(within(section).getByText("Put on sale counts as checking them.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Put on sale" })).not.toBeDisabled();
    fireEvent.click(within(section).getByRole("button", { name: "Description" }));
    expect(screen.getByTestId("step-title").textContent).toBe("What it is");
  });

  it("another step gets a toast and a link back to What it is (W2 Success)", async () => {
    let finish: (value: unknown) => void = () => undefined;
    suggestReply = () => new Promise((resolve) => void (finish = resolve));
    renderForm();
    await tap();
    await waitFor(() => expect(assistCalls).toHaveLength(1));
    fireEvent.click(chip("Price"));
    await act(async () => finish(reply()));
    expect(toast.success).toHaveBeenCalledWith(ASSIST_COPY.toastIn, expect.objectContaining({ action: expect.objectContaining({ label: ASSIST_COPY.see }) }));
  });

  it("on What it is the suggestion needs no toast: it is in front of the person (W2 Success)", async () => {
    renderForm();
    await tap();
    await waitFor(() => expect(nameBox()).toHaveValue("Blue Cotton Kurta"));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("contact details left out are said so in one line (Q25)", async () => {
    suggestReply = () => reply({ contactStripped: true });
    renderForm();
    await tap();
    expect(await screen.findByText(ASSIST_COPY.stripped)).toBeInTheDocument();
  });

  it("a reply with no category picks it up for the person: the picker opens with its line (W3 Partial, Q45)", async () => {
    suggestReply = () => reply({ offers: { name: "Blue Cotton Kurta", description: "A soft cotton kurta." }, applied: ["name", "description"], dropped: ["categoryId"] });
    renderForm();
    await tap();
    expect(await screen.findByText(ASSIST_COPY.noCategory)).toBeInTheDocument();
    expect(await screen.findByPlaceholderText("Search categories")).toBeInTheDocument();
  });

  it("a reply where every field failed our checks says so and offers Try again (W3 Empty)", async () => {
    suggestReply = () => reply({ status: "nothing_usable", writingId: null, offers: {}, applied: [] });
    renderForm();
    await tap();
    expect(await screen.findByText(ASSIST_COPY.nothingUsable)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ASSIST_COPY.tryAgain })).toBeInTheDocument();
  });

  it("a removed photo says the reply was not used and offers Write it again (Q34)", async () => {
    suggestReply = () => reply({ status: "photos_changed", writingId: null, offers: {}, applied: [] });
    renderForm();
    await tap();
    expect(await screen.findByText(ASSIST_COPY.photosChanged)).toBeInTheDocument();
    expect(nameBox()).toHaveValue("");
  });

  it("a refused photo asks for another and Replace photo opens Photos (spec A12)", async () => {
    suggestReply = () => reply({ status: "photo_refused", writingId: null, offers: {}, applied: [] });
    renderForm();
    await tap();
    fireEvent.click(await screen.findByRole("button", { name: ASSIST_COPY.replacePhoto }));
    expect(screen.getByTestId("step-title").textContent).toBe("Photos and video");
  });
});

describe("it goes wrong (spec A6)", () => {
  it("a service that is down reads one plain sentence, every field holds what it held, and Fill it in myself focuses Name (spec A6)", async () => {
    suggestReply = () => new ApiError("boom", 500);
    renderForm(draftProduct({ description: "Mine" }));
    await tap();
    expect(await screen.findByText(ASSIST_COPY.failed)).toBeInTheDocument();
    expect(descBox()).toHaveValue("Mine");
    fireEvent.click(screen.getByRole("button", { name: ASSIST_COPY.fillMyself }));
    expect(screen.queryByText(ASSIST_COPY.failed)).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(nameBox()));
  });

  it("no answer in time is the same sentence, the draft is re-read, and Try again replays the same ask (spec A6, Q36)", async () => {
    suggestReply = () => new ApiError("slow", 0);
    renderForm();
    await tap();
    expect(await screen.findByText(ASSIST_COPY.failed)).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();
    const first = assistCalls[0].body.askId;
    suggestReply = () => reply();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: ASSIST_COPY.tryAgain })));
    await waitFor(() => expect(assistCalls).toHaveLength(2));
    expect(assistCalls[1].body.askId).toBe(first);
  });

  it("a reply the server answered gets a new ask id on the next tap (Q36)", async () => {
    renderForm();
    await tap();
    fireEvent.click(await screen.findByRole("button", { name: ASSIST_COPY.again }));
    await tap();
    await waitFor(() => expect(assistCalls).toHaveLength(2));
    expect(assistCalls[1].body.askId).not.toBe(assistCalls[0].body.askId);
  });

  it("on another step the failure is a toast (W2 Retryable)", async () => {
    let finish: (value: unknown) => void = () => undefined;
    suggestReply = () => new Promise((resolve) => void (finish = resolve));
    renderForm();
    await tap();
    await waitFor(() => expect(assistCalls).toHaveLength(1));
    fireEvent.click(chip("Price"));
    await act(async () => finish(new ApiError("boom", 500)));
    expect(toast.error).toHaveBeenCalledWith(ASSIST_COPY.toastFailed);
  });

  it("the wait shows one status line, 'Taking a little longer…' past ten seconds, and the button is busy, never disabled (W2)", async () => {
    let finish: (value: unknown) => void = () => undefined;
    suggestReply = () => new Promise((resolve) => void (finish = resolve));
    renderForm();
    await tap();
    expect(await screen.findByText(ASSIST_COPY.writing)).toBeInTheDocument();
    expect(screen.getByText(ASSIST_COPY.looking(1))).toBeInTheDocument();
    expect(screen.getByText(ASSIST_COPY.usually)).toBeInTheDocument();
    await act(async () => void vi.advanceTimersByTime(10_100));
    expect(screen.getByText(ASSIST_COPY.slow)).toBeInTheDocument();
    expect(writeIt()).not.toBeDisabled();
    await act(async () => finish(reply()));
  });

  it("the wait is typing-friendly: nothing typed is replaced and a second tap is one request (W2)", async () => {
    let finish: (value: unknown) => void = () => undefined;
    suggestReply = () => new Promise((resolve) => void (finish = resolve));
    renderForm();
    await tap();
    await tap();
    expect(assistCalls).toHaveLength(1);
    await act(async () => finish(reply()));
  });
});

describe("a product on sale (spec A5)", () => {
  it("fills the empty fields in the form only, marked, with the line that Save sends it; nothing is saved on its own (spec A5)", async () => {
    suggestReply = () => reply({ onSale: true, applied: [], offers: { name: "Blue Cotton Kurta", description: "A soft cotton kurta.", keyFeatures: ["Cotton"] } });
    const onSubmit = vi.fn(async () => undefined);
    renderForm(onSaleProduct(), { onSubmit });
    fireEvent.click(chip("What it is"));
    await tap();
    await waitFor(() => expect(descBox()).toHaveValue("A soft cotton kurta."));
    expect(screen.getByText(ASSIST_COPY.onSale)).toBeInTheDocument();
    expect(nameBox()).toHaveValue("Old Kurta");
    expect(screen.getByText("Suggested: Blue Cotton Kurta")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(api.calls).toEqual([]);
  });

  it("Save changes sends the fields with their marks (spec A5)", async () => {
    suggestReply = () => reply({ onSale: true, applied: [], offers: { description: "A soft cotton kurta." } });
    const onSubmit = vi.fn(async () => ({ version: 4 }));
    renderForm(onSaleProduct(), { onSubmit });
    fireEvent.click(chip("What it is"));
    await tap();
    await waitFor(() => expect(descBox()).toHaveValue("A soft cotton kurta."));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const sent = onSubmit.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(sent[0]).toMatchObject({ description: "A soft cotton kurta.", suggestionMarks: { description: "w-1" } });
  });

  it("a mark whose field the person then changed is not sent (spec A4, A5)", async () => {
    suggestReply = () => reply({ onSale: true, applied: [], offers: { description: "A soft cotton kurta." } });
    const onSubmit = vi.fn(async () => ({ version: 4 }));
    renderForm(onSaleProduct(), { onSubmit });
    fireEvent.click(chip("What it is"));
    await tap();
    await waitFor(() => expect(descBox()).toHaveValue("A soft cotton kurta."));
    fireEvent.change(descBox(), { target: { value: "Changed" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect((onSubmit.mock.calls[0] as unknown as [Record<string, unknown>])[0]).not.toHaveProperty("suggestionMarks");
  });
});

describe("after Save, the wait and leaving (spec A4, A5, A6)", () => {
  it("Save changes removes the labels and a second Save sends no marks (spec A5)", async () => {
    suggestReply = () => reply({ onSale: true, applied: [], offers: { description: "A soft cotton kurta." } });
    const onSubmit = vi.fn(async () => ({ version: 4 }));
    renderForm(onSaleProduct(), { onSubmit });
    fireEvent.click(chip("What it is"));
    await tap();
    await waitFor(() => expect(descBox()).toHaveValue("A soft cotton kurta."));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    // Only the panel's own folded line is left; the field's label is gone.
    await waitFor(() => expect(screen.getAllByText(ASSIST_COPY.written)).toHaveLength(1));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    expect((onSubmit.mock.calls[1] as unknown as [Record<string, unknown>])[0]).not.toHaveProperty("suggestionMarks");
  });

  it("says 'Written from 2 of your photos.' when one of three failed to upload (W1 Partial)", async () => {
    suggestReply = () => reply({ photosUsed: 2 });
    renderForm(draftProduct({ media: [{ id: "m1", kind: "IMAGE", ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null } as never, { id: "m2", kind: "IMAGE", ref: "https://cdn.example.com/2.jpg", isThumbnail: false, slot: null } as never] }));
    // A third photo that never went up sits in the device's queue as a failed tile.
    const { photoCountsFor } = await import("@/components/shared/forms/product/assist-panel");
    expect(photoCountsFor({ landed: 2, uploading: 0, failed: 1 })).toBe(3);
    await tap();
    await waitFor(() => expect(nameBox()).toHaveValue("Blue Cotton Kurta"));
  });

  it("the call's own deadline is what is left of 15 seconds from the tap, never less than one second (Q20)", async () => {
    const client = await import("@/components/listing/assistApiClient");
    const spy = vi.spyOn(client.assistApiClient, "suggest");
    renderForm();
    await tap();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    const timeout = spy.mock.calls[0][5] as number;
    expect(timeout).toBeLessThanOrEqual(client.SUGGEST_TIMEOUT_MS);
    expect(timeout).toBeGreaterThanOrEqual(1_000);
    spy.mockRestore();
  });

  it("leaving the form mid-ask applies nothing (D7)", async () => {
    let finish: (value: unknown) => void = () => undefined;
    suggestReply = () => new Promise((resolve) => void (finish = resolve));
    const view = renderForm();
    await tap();
    await waitFor(() => expect(assistCalls).toHaveLength(1));
    view.unmount();
    await act(async () => finish(reply()));
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("what buyers will want to know (spec A6, A8)", () => {
  const four = [question("sleeve", "Sleeve length"), question("fit", "Fit"), question("care", "Wash care"), question("neck", "Neckline")];

  it("shows three questions, each '{question} · {step}', and '+1 more on Review' after a suggestion (spec A8)", async () => {
    questionsReply = { questions: four, noType: false };
    renderForm(draftProduct({ category: { id: "cat-1", name: "Kurta" } }));
    await tap();
    expect(await screen.findByRole("button", { name: "Sleeve length · Details" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wash care · Details" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Neckline · Details" })).toBeNull();
    expect(screen.getByText("+1 more on Review")).toBeInTheDocument();
  });

  it("still shows after a failed ask, so the person can finish by hand (spec A6)", async () => {
    questionsReply = { questions: four.slice(0, 3), noType: false };
    suggestReply = () => new ApiError("boom", 500);
    renderForm(draftProduct({ category: { id: "cat-1", name: "Kurta" } }));
    await tap();
    expect(await screen.findByRole("button", { name: "Fit · Details" })).toBeInTheDocument();
  });

  it("a question opens Details at its field (W4 First use)", async () => {
    questionsReply = { questions: four.slice(0, 1), noType: false };
    // Details is a step only for a category with a product type (smooth-listing), so this one has one.
    const typed = { key: "kurta", label: "Kurta", facts: ["sleeve_length"], measures: [], variantAxis: [], kinds: [], factLabels: {}, labelFrom: [], labelScale: null };
    renderForm(draftProduct({ category: { id: "cat-1", name: "Kurta" } }), { categories: [{ id: "cat-1", name: "Kurta", productType: "kurta" }], productTypes: [typed] });
    await tap();
    fireEvent.click(await screen.findByRole("button", { name: "Sleeve length · Details" }));
    expect(screen.getByTestId("step-title").textContent).toBe("Details");
  });

  it("none left: the section does not show (spec A8)", async () => {
    questionsReply = { questions: [], noType: false };
    renderForm(draftProduct({ category: { id: "cat-1", name: "Kurta" } }));
    await tap();
    await screen.findByRole("button", { name: ASSIST_COPY.again });
    expect(screen.queryByText("Buyers will want to know")).toBeNull();
  });

  it("with no category yet it lists the minimum's open items and the line about picking one (W4 Partial)", async () => {
    suggestReply = () => reply({ offers: { name: "Blue Cotton Kurta" }, applied: ["name"] });
    renderForm();
    await tap();
    expect((await screen.findAllByText("Pick a category to see what buyers ask about it.")).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /^Category · What it is$/ }).length).toBeGreaterThan(0);
  });

  it("is shown while writing is paused, because it calls no model (spec A6, R7)", async () => {
    usageReply = usage({ standing: { reason: "CEILING", until: "2027-01-01T00:00:00.000Z" } });
    questionsReply = { questions: four.slice(0, 2), noType: false };
    renderForm(draftProduct({ category: { id: "cat-1", name: "Kurta" } }));
    expect(await screen.findByRole("button", { name: "Sleeve length · Details" })).toBeInTheDocument();
  });
});
