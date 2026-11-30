# /bb-review — Error handling and forms ([ADR-0013](../../../docs/adr/0013-one-error-envelope-and-useserverform.md)): route handlers, domain errors, client wrappers, forms

Loaded by [SKILL.md](SKILL.md) when the diff touches src/app/api/**, server/**, src/lib/validation/**, a form or a `use*Form` hook.


Not an Invariant, but the same kind of failure: silent, and invisible to `tsc`.

**Route handlers**
- A `catch` block building its own body — `NextResponse.json({ error: ... })` — instead of returning `toErrorResponse(error, "...")`. Hand-rolled error bodies are how the envelope drifts.
- A handler that casts its request body instead of parsing it with a schema (also Invariant 4).
- `error instanceof Error ? error.message : "..."` returned to a client — that pattern leaks internal messages; `DomainError` is how a message opts in to being shown.

**Domain code**
- A `throw new Error(...)` whose message is clearly meant for a user. Use `DomainError` / `NotFoundError` / `ConflictError` / `ForbiddenError`. The test: *if the fix is in config or code it stays internal; if the fix is in what the user did or state they control, it is a domain error.*
- A `catch` that rethrows a fixed string and drops the original — pass `{ cause: error }`.

**Client wrappers**
- Reaching into a response body by hand (`error.error`, `error.message`, `error.details`) instead of `throw await readApiError(response)`. **A key mismatch here typechecks and fails silently** — it has already happened three times in this codebase.

**Forms**
- `useForm(` instead of `useServerForm(` in a form that submits to the server.
- Error handling *inside* a form — a `try/catch` around submit, a `toast.error` for a server failure, a local `error` state. If the form needs it, the hook is missing something and should grow instead.
- A form validating with hand-written `register` rules where a schema exists, or with a schema that is not the one the route parses.

**A field and its error are two separate things** — bind one without the other and the form refuses to submit while saying nothing. `tests/unit/form-error-display.test.ts` fails the build on it, so the review job is only to judge new `EXEMPT` entries: a field is exempt when it has no reachable failure, not when showing the error is inconvenient.

**Does the schema accept what the form actually sends?** The form sends its default values, so read the two together:
- An optional field whose schema rejects its own default. A UI hint reading "leave empty" over a required rule is the tell.
- A number input registered `valueAsNumber` whose schema field is not wrapped in `optionalNumber` — a blank input is NaN, and `z.number().optional()` rejects NaN.
- A field the form marks `required` that the schema leaves optional, or the reverse. The stricter side is the one users meet; make the schema say it, since the schema is also what the route enforces.

```bash
git diff $RANGE | grep -nE 'useForm\(|NextResponse\.json\(\s*\{\s*error|error\.(message|error|details)|throw new Error\(|valueAsNumber'
```

**Migrate on contact.** ADR-0013 decision 7: if the diff touches a form or handler that still uses the old pattern, converting it is part of the change. Flag a modified file left on the old pattern — that is exactly how the product form ended up as the only form with no error display while its sibling had one.

**Portal guards** — `/api/admin/**` calls `requirePlatformAdmin`, `/api/org/**` goes through `withOrg`, and a portal layout owns its guard. `portal-boundary.test.ts` and `portal-guards.test.ts` block the mechanical cases; judge any new exception.
