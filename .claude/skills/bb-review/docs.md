# /bb-review — Documentation conventions

Loaded by [SKILL.md](SKILL.md) when the diff touches any *.md, docs/**, .claude/**.


- **No pasted implementation code in docs** ([ADR-0009](../../../docs/adr/0009-docs-reference-code-never-copy-it.md)). A new fenced block in a `.md` file outside the stated exceptions — shell commands, env-var names, wire-format JSON, diagrams — is a violation. Reference `path/file.ts` plus a symbol name instead.
- **`Verified:` date updated** on any doc whose claims were re-checked. A doc edited without touching its `Verified:` date is suspect.
- **Links resolve.** A doc must not link to a file that does not exist.
```bash
grep -ohE '\]\([^)]+\.md[^)]*\)' <changed docs> | sed -E 's/^\]\(//; s/\)$//'
```
- **No findings recorded as documentation.** A bug list, audit result, or "known broken" section does not belong in a doc — it goes stale the moment it is fixed. The requirement belongs in a spec; the defect belongs in a PR.
- **`spec.md` within ≤100 readable lines; `ux.md` and `trd.md` uncapped** ([ADR-0010](../../../docs/adr/0010-spec-convention.md), [ADR-0071](../../../docs/adr/0071-only-the-spec-is-line-capped.md)): prose only, excluding front-matter, headings, tables, fenced blocks, link-only lines, and blanks.
- **Comments are one or two lines, and explain *why*.** Flag a comment block that restates the code, narrates the next line, or runs to a paragraph — that reasoning belongs in an ADR or spec, linked from a short line ([`/CLAUDE.md`](../../../CLAUDE.md), Development Principles).
