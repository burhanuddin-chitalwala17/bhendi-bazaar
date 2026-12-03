# Decisions — social-selling/social-home

- **Verified:** 2026-11-22

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only
> implemented ones ([ADR-0062](../../../adr/0062-a-decision-is-replaced-until-it-is-implemented-and-superseded-after.md)).
> Owner decides money, policy, irreversible data, external commitments, taste. Claude decides the
> rest, marked `Claude · reversible`. Ids here are this subfeature's own; "parent Qn" means
> [../decisions.md](../decisions.md). Binding here from the parent: Q8, Q110, Q111, Q113.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | Which figures are on the shop's card, and in what order? | Needs you first, then the next post due, enquiries answered automatically this week, posts published this week, this month's WhatsApp spend against the limit; setup steps left replace the card's button until done | Claude · reversible | 2026-11-22 | What needs the shop comes first; the rest reassures | decided |
| Q2 | The admin overview's "Meta's onboarding limit" (TRD D4) reads `MetaOnboardingCount`, which was never built (connect-whatsapp Q21). What does unit 2 show? | The figure is left out, as ux's Partial row does for any figure whose owner cannot answer; the DTO carries it as `null`. It appears when connect-whatsapp builds the counter | Claude · reversible | 2026-12-03 | Showing "0 of 200" would claim a count nobody keeps | implemented (unit 2) |
| Q3 | Where does a shop needing attention open (A3: "its connection detail")? No admin screen shows one shop's connections | The shop's admin page, `ROUTES.admin.org(orgId)`. A per-shop connection view for support is not in this feature, and neither is an admin events screen, so "Events failing" has no "See events" action | Claude · reversible | 2026-12-03 | The nearest existing door; building a new admin screen is scope this unit has no id for | implemented (unit 2) |
| Q4 | TRD D4 counts uncertain and failed sends, and names the file `analytics/social.admin.ts`; ux has no copy for sends | WhatsApp's row adds "Sends failing · <n> in the last day" (failed or uncertain, by last change), red when non-zero. The read model is `social.service.ts`, `social.repository.ts` and `social.types.ts`, analytics' own shape, so the page reaches it through the public `.service`. Each platform names at most 20 shops needing attention, newest change first, then "and <n> more"; the count stays whole | Claude · reversible | 2026-12-03 | A send Meta refused or never answered is the WhatsApp trouble the owner most needs to see; module-boundaries publishes only `.service` and `.types` | implemented (unit 2) |
| Q5 | Which connections count as "connected" and which as "needing attention"? "In the last day" for events kept per day? | Connected: CONNECTED, NEEDS_RECONNECT or SETTING_UP. Needing attention: NEEDS_RECONNECT or SETUP_FAILED. Events failing: events dead that arrived in the last 24 h, plus unrouted counts of today and yesterday (UTC days, as the intake keeps them) | Claude · reversible | 2026-12-03 | A connection that needs reconnecting is still the shop's; the unrouted count has no finer grain than a UTC day | implemented (unit 2) |
