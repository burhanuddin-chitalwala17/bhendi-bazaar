import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { hasContent, useFormPersist } from "@/hooks/forms/useFormPersist";

const KEY = "persist-test";
type Values = { name: string; price: number | null; orgId: string; tags: string[] };
const defaults: Values = { name: "", price: 0, orgId: "org-1", tags: [] };

const mount = (options: Parameters<typeof useFormPersist>[2] = {}) =>
  renderHook(() => {
    const form = useForm<Values>({ defaultValues: defaults });
    // react-hook-form only tracks dirtyFields once a render has read it, as the real form does.
    void form.formState.dirtyFields;
    return { form, draft: useFormPersist(KEY, form as never, { debounceMs: 20, onlyWhenDirty: true, ...options }) };
  });
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 80)));

describe("what counts as content (smooth-listing: a blank draft is not announced)", () => {
  it("treats blanks, zero, false and empty lists as nothing, and any real value as something", () => {
    for (const blank of [null, undefined, "", "   ", 0, false, NaN, [], [""], {}, { a: null, b: [] }]) expect(hasContent(blank), String(blank)).toBe(false);
    for (const real of ["x", 5, true, ["a"], { a: { b: "c" } }]) expect(hasContent(real), JSON.stringify(real)).toBe(true);
  });
});

describe("useFormPersist keeps only drafts that hold something", () => {
  it("a form typed in and cleared leaves no draft, and removes one it had", async () => {
    localStorage.clear();
    const { result } = mount();
    act(() => result.current.form.setValue("name", "Kurta", { shouldDirty: true }));
    await settle();
    expect(localStorage.getItem(KEY)).not.toBeNull();
    act(() => result.current.form.setValue("name", "", { shouldDirty: true }));
    await settle();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("never announces a stored draft that is only the form's own defaults", () => {
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now() - 60_000, values: { name: "", price: null, orgId: "org-1", tags: [] } }));
    const { result } = mount();
    expect(result.current.draft.found).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("still announces and restores a draft that carries something the person typed", () => {
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now() - 60_000, values: { name: "Typed name", orgId: "org-1" } }));
    const { result } = mount();
    expect(result.current.draft.found).not.toBeNull();
    expect(result.current.form.getValues("name")).toBe("Typed name");
  });

  it("ignores an excluded field when judging a draft", () => {
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), values: { name: "", tags: ["kept-out"] } }));
    const { result } = mount({ excludeFields: ["tags"] });
    expect(result.current.draft.found).toBeNull();
  });
});
