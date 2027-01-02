# Decisions — payment confirmation

- **Verified:** 2027-01-02

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones ([ADR-0062](../../adr/0062-a-decision-is-replaced-until-it-is-implemented-and-superseded-after.md)).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids.

Opened 2027-01-02 for the capture fix: a live payment (pay_UFzG3XKOg3kECU, 2026-12-25) was auto-refunded because the account was on manual capture, nothing captured it, and the browser return wrote paid on the signature alone.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | Who decides capture? | Every gateway order asks for automatic capture itself (`payment.capture: "automatic"`, 12 minutes), whatever the dashboard says. | Owner | 2027-01-02 | Order values override the dashboard; a setting nobody sees is how every payment was refunded. | implemented |
| Q2 | What happens to an authorisation later than the capture window? | It is refunded at once (`manual_expiry_period` = 12, the same as automatic). Nothing captures by hand. | Owner | 2027-01-02 | Otherwise it sits authorised for Razorpay's 5-day default, holding stock as "in flight", then is refunded anyway. Capturing it in code is Phase 1. | implemented |
| Q3 | When may the browser return write paid? | Only for a payment the gateway reports `captured`, for the order's total, on the order's own gateway order. A signature alone is never enough. | Claude · reversible | 2027-01-02 | A checkout signature is issued at authorisation, before any money is collected. | implemented |
| Q4 | What does the browser return answer when the payment is not captured yet, or the gateway cannot be asked? | `awaitingCapture`, writing nothing (`lookupFailed` when it could not ask). The webhook or the sweep confirms. The lookup has a 4-second deadline and one retry. | Claude · reversible | 2027-01-02 | The browser return is the fast trigger, not the reliable one; a buyer should not wait on a slow gateway. | implemented |
| Q5 | What does checkout do after the gateway reports success? | Re-asks verify up to 3 times, 2 seconds apart (not after a failed lookup), then always drops the bought lines and opens the order page, whatever verify answered. Pay is never offered again. | Claude · reversible | 2027-01-02 | The money is taken; re-offering Pay on a verify error could charge twice. The order page is the answer. | implemented |
| Q6 | How does the order page show a capture that lands after it opened? | It re-reads itself every 5 seconds while the order is `pending_payment` and the tab is visible, for up to 60 reads (5 minutes). | Claude · reversible | 2027-01-02 | Confirmation usually lands in seconds; the cap stops a forgotten tab reading forever. | implemented |
| Q7 | Can an order get a second gateway order? | No. A second request is a 409, and the attach is conditional, so a race leaves at most one unpaid, unused gateway order. Each Pay press makes a new local order. | Claude · reversible | 2027-01-02 | Confirmation matches the persisted gateway order; replacing it stranded payments made against the first. | implemented |
| Q8 | Who may open a payment for an order? | The same rule as releasing one: a guest order by id; an owned order only by its owner (not-found otherwise). Expired orders are refused. | Claude · reversible | 2027-01-02 | Opening a payment on someone else's or a released order only makes money to refund. | implemented |

## Parked (Later)
- Q9 — What the order page says once its watch stops with the order still pending (a late authorisation refunded at once, or a lost webhook after a failed lookup). It keeps saying "Waiting for your payment" until the hourly sweep releases it. Money is safe. Phase 1, with a faster sweep.
- Q10 — Capturing a late authorisation in code (on `payment.authorized`) instead of refunding it, so the sale is kept. Phase 1.
- Q11 — Checking the RBI turnaround rules for refunds of failed or late payments. Set aside by the owner, 2027-01-02.
