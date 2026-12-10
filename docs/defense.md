# 15-minute project defense

Start MongoDB and open the Before and After consoles on the defense laptop. Use a fresh reference for each demonstration. Keep the report and benchmark outputs open.

| Time | Demonstration |
|---|---|
| 0:00–1:30 | Introduce Client 5 and explain the priorities. Submit one normal card or wallet payment and show its history row. |
| 1:30–4:00 | Run ten repeats with a fresh reference in each version. Point to ten new bank charges in Before and one in After. Show the 100-request benchmark from the report. |
| 4:00–6:30 | Turn Atlas off in each version. Submit with a fresh reference. Show the failed Before payment and the successful After payment via Delta. |
| 6:30–8:00 | In After, use Timeout after charge. Show the single Atlas charge and successful result. Switch to Timeout, outcome unknown to show a pending result. |
| 8:00–10:00 | Show the official views, the before/after change, and the relevant source in `payments.ts`, `server.ts`, `routing.ts` and `banks.ts`. |
| 10:00–12:00 | Compare three-run results from the JSON and graphs. Discuss extra database lookups, separate charge verification, and normal timing variation. |
| 12:00–15:00 | Respond to the requested live change. Identify affected files and have each member explain their own work. |

## Questions to rehearse

| Question | Answer tied to the source |
|---|---|
| Why Reliability and Availability? | Double charges create disputes and outages cost sales. The independent bank-event collection can measure both scenarios. |
| Why idempotency? | Retries happen when a shop loses the response. The same shop and reference identify one logical payment. |
| Why an atomic claim? | A read followed by a write lets concurrent callers all see a missing record. The unique index and atomic insert give one caller ownership before any bank call. |
| Why bank redundancy and how does routing work? | `routing.ts` tries Atlas, Delta, and Nile in that order. It continues after explicit unavailability or verification that no charge occurred. All offline ends as failed. |
| What if the bank charged but timed out? | The router verifies the original attempt using its ID in `banks.ts`. A confirmed charge succeeds on that bank. If the status stays unknown, the payment stays pending. |
| What would a circuit breaker do? | It would temporarily skip repeated calls after failures and later permit a probe. The demo uses immediate offline responses and bounded waits, so there is no circuit breaker. |
| What did the tactics cost? | A unique index requires maintenance. Matching retries attempt an insert and may perform a lookup. Verification after a timeout adds a bank status query and can leave a payment pending. |
| How were effects measured? | Three controlled trials per workload and version, with independent charge events, persisted payment statuses, and HTTP elapsed times. |
| Why a modular monolith? | Payments, bank simulation, and webhook delivery have separate responsibilities in one Express process. This keeps local setup and the defense simple. |
| How would you add a fourth bank? | Add a bank identifier in `banks.ts` and its label in `frontend/src/main.jsx`. The router derives its order from the bank list. Extend `tests/measure.mjs` to cover routing and check the unchanged API. The 30-minute target is still untested. |
| Where do the main tactics live? | The unique index and HTTP conflict handler are in After `server.ts`. The atomic claim and result reuse are in `payments.ts`. Timeout and verification use `banks.ts`, with routing policy in `routing.ts`. |

If the TA suggests a different routing policy, start in `after/backend/src/routing.ts` and its measurement cases. For a different duplicate policy, inspect the unique index and payment claim first. The actual change request and student contributions remain pending.
