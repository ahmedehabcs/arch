# Academic handoffs

## Client interview · pending

Use the 10 minutes to confirm business priorities and obtain numbers. Record the TA's answers, date, and consequent changes to the scenarios and utility tree.

| Time | Questions |
|---|---|
| 0–2 min | What success rate must we preserve during a bank outage? How many duplicate charges or incorrect retries are acceptable? |
| 2–4 min | What is normal sustained traffic in requests per second, and what mix or burst pattern should define White Friday? What p95 is acceptable? |
| 4–6 min | What should a shop see after a charge timeout? How long may the outcome remain pending, and when can another bank safely process it? |
| 6–7 min | How much integration effort is acceptable for a fourth bank? What aspects of the shop API must stay compatible? |
| 7–9 min | Which actions must be audited, who can read audit records, and how long should they be kept? What payment data is allowed in storage or logs? |
| 9–10 min | How would you rank the five quality attributes? What webhook delivery delay or retry behavior matters to shops? |

## TA change request · pending

| Field | Record when supplied |
|---|---|
| Change request description | TA wording and acceptance criteria |
| Affected quality attributes | Expected improvement or regression |
| Affected modules | Responsibilities or interfaces impacted |
| Modified files and reasons | One row per file with the actual reason |
| Implementation effort | Actual time and verification |
| Architecture impact | Diagram, decision, and measurement changes |

## GitHub and individual contribution · pending

Repository link: `[GITHUB_REPOSITORY_LINK]`. Each member should commit their own work and be prepared to discuss it. The local history records actual implementation work under the Codex identity. It contains no attributed student contributions.

The one-page [peer review template](peer-review.md) awaits the other group’s design.
