/**
 * "More for Instagram", the AI note and place search (social-selling/instagram-publishing unit 3; D5, D7;
 * spec R4, R8, A6; decisions Q16): pure rules, the story schema, and the search against a fake Graph.
 */
import { describe, expect, it } from "vitest";
import { addCollaborator, addTag, aiNote, fieldsToSend, foldSummary, igFieldsOf, tagsAllowed } from "@/components/social/instagram-fold";
import { INSTAGRAM_FOLD_COPY } from "@/components/social/social-copy";
import { instagramFieldsSchema, instagramStoryFieldsSchema } from "@server/channels/instagram/fields";
import { instagramPlaceSearch } from "@server/channels/instagram-places.service";
import { instagramPlaces } from "@server/channels/providers/meta/instagram-places";
import type { GraphClient, GraphRequest } from "@server/channels/providers/meta/graph-client";
import type { PostMediaDTO } from "@server/social/post.types";

const pic = (id: string, aiMade = false): PostMediaDTO => ({ id, kind: "IMAGE", src: `https://media.test/${id}`, missing: false, aiMade });
const video: PostMediaDTO = { id: "v", kind: "VIDEO", src: null, missing: false, aiMade: false };
const empty = igFieldsOf(null);

describe("AI note (spec A6, R8, Q10)", () => {
  it("shows before scheduling when an AI-made picture goes to Instagram (spec A6)", () => {
    expect(aiNote([pic("a"), pic("b", true)], ["IG_FEED"])).toBe(INSTAGRAM_FOLD_COPY.aiNote);
    expect(aiNote([pic("b", true)], ["IG_STORY"])).toBe(INSTAGRAM_FOLD_COPY.aiNote);
  });
  it("is absent with no AI picture, or no Instagram place (spec A6)", () => {
    expect(aiNote([pic("a")], ["IG_FEED"])).toBeNull();
    expect(aiNote([pic("b", true)], ["WA_STATUS"])).toBeNull();
  });
});

describe("More for Instagram (D5, R4)", () => {
  it("reads a never-opened destination as empty, folded to the first-use line", () => {
    expect(empty).toEqual({ aspect: "SQUARE", userTags: [], collaborators: [], locationId: null, locationName: null });
    expect(foldSummary(empty)).toBe("Tag people, collaborators, location");
  });
  it("sums up tags, collaborators and the place: 2 tagged · 1 collaborator · Mumbai", () => {
    const f = { ...empty, userTags: [{ image: 0, handle: "a", x: 0.1, y: 0.1 }, { image: 1, handle: "b", x: 0.5, y: 0.5 }], collaborators: ["c"], locationId: "1", locationName: "Mumbai" };
    expect(foldSummary(f)).toBe("2 tagged · 1 collaborator · Mumbai");
  });
  it("refuses a 4th collaborator, a bad handle, and adds a typed @handle without its @", () => {
    let f = empty;
    for (const h of ["@one", "two", "three"]) {
      const r = addCollaborator(f, h);
      if (!("fields" in r)) throw new Error("refused");
      f = r.fields;
    }
    expect(f.collaborators).toEqual(["one", "two", "three"]);
    expect(addCollaborator(f, "four")).toEqual({ problem: "Up to 3 collaborators." });
    expect(addCollaborator(empty, "no spaces")).toEqual({ problem: INSTAGRAM_FOLD_COPY.badHandle });
  });
  it("keeps a tag inside its picture", () => {
    const r = addTag(empty, { image: 0, typed: "@farida", x: 1.4, y: -0.2 });
    expect(r).toEqual({ fields: { ...empty, userTags: [{ image: 0, handle: "farida", x: 1, y: 0 }] } });
  });
  it("offers no people tags on a reel", () => {
    expect(tagsAllowed([video])).toBe(false);
    expect(tagsAllowed([pic("a"), pic("b")])).toBe(true);
  });
  it("fits what it sends to each place: no tags on a reel or a removed picture, a story without collaborators or place (Q16)", () => {
    const f = { ...empty, userTags: [{ image: 0, handle: "a", x: 0.5, y: 0.5 }, { image: 2, handle: "b", x: 0.5, y: 0.5 }], collaborators: ["c"], locationId: "9", locationName: "Pune" };
    expect(fieldsToSend("IG_FEED", f, [pic("a"), pic("b")]).userTags.map((t) => t.handle)).toEqual(["a"]);
    expect(fieldsToSend("IG_FEED", f, [video]).userTags).toEqual([]);
    const story = fieldsToSend("IG_STORY", f, [pic("a")]);
    expect(story).toMatchObject({ collaborators: [], locationId: null, locationName: null });
    expect(instagramStoryFieldsSchema.safeParse(story).success).toBe(true);
    expect(instagramFieldsSchema.safeParse(fieldsToSend("IG_FEED", f, [pic("a"), pic("b")])).success).toBe(true);
  });
});

describe("the story's fields schema (Q16)", () => {
  it("refuses collaborators or a location on a story, in our words", () => {
    const r = instagramStoryFieldsSchema.safeParse({ collaborators: ["x"] });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe("A story can't have collaborators or a location.");
    expect(instagramStoryFieldsSchema.safeParse({ locationId: "12" }).success).toBe(false);
    expect(instagramStoryFieldsSchema.safeParse({}).success).toBe(true);
  });
});

describe("place search (D5)", () => {
  function fakeGraph(pages: unknown[]) {
    const calls: GraphRequest[] = [];
    const graph: GraphClient = {
      async call(request, schema) {
        calls.push(request);
        return { data: schema.parse({ data: pages }), usage: { pressure: 0, resetSeconds: null } };
      },
    } as GraphClient;
    return { graph, calls };
  }

  it("asks Meta nothing for a query under two letters", async () => {
    const { graph, calls } = fakeGraph([]);
    expect(await instagramPlaceSearch(instagramPlaces(graph)).search("org", " m ")).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("answers only pages with a location, named with their city", async () => {
    process.env.META_APP_ID ??= "1234567890";
    process.env.META_APP_SECRET ??= "test-secret-0123456789";
    const { graph, calls } = fakeGraph([
      { id: "1", name: "Crawford Market", location: { city: "Mumbai", country: "India" } },
      { id: "2", name: "A brand page" },
    ]);
    expect(await instagramPlaceSearch(instagramPlaces(graph)).search("org", "crawford")).toEqual([{ id: "1", name: "Crawford Market", where: "Mumbai, India" }]);
    expect(calls[0]).toMatchObject({ host: "facebook", path: "/pages/search", query: { q: "crawford" } });
  });
});
