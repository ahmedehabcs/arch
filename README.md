# Shop Payments

AAST Software Architecture, Term 7 · Client 5

Shop Payments is a local payment simulator for comparing Reliability and Availability before and after applying architectural tactics. Both versions have the same checkout, transaction history, three simulated banks, and webhook controls. The improved version adds shop-scoped idempotency and safe bank failover. The White Friday request-rate baseline is pending the TA interview.

## Project layout

| Path | Contents |
|---|---|
| `before/`, `after/` | Independently runnable Express/TypeScript backends and React/Vite frontends |
| `tests/` | Shared verification, measurement, and browser evidence scripts |
| `results/` | Raw trials, console output, derived comparison, chart |
| `screenshots/` | Captures of the running applications and benchmark terminal output |
| `docs/` | Requirements checklist, diagrams, editable report source, final PDF, academic handoffs and defense guide |

## Local setup on Windows

Use Node.js 24, npm, and a local MongoDB Community Server. The default connection is `mongodb://127.0.0.1:27017`. If MongoDB was installed as a Windows service, check `Get-Service MongoDB`. If stopped, start it from Services or run `Start-Service MongoDB` in an elevated PowerShell. For a manual installation, start `mongod` with a writable local data directory, for example `mongod --bind_ip 127.0.0.1 --dbpath C:\mongo-data`.

Run these steps inside `before` for the baseline or inside `after` for the improved version. Either version can be copied and run independently with its own `backend` and `frontend` directories.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
npm.cmd --prefix backend ci
npm.cmd --prefix backend run check
npm.cmd --prefix backend start
```

Open **http://127.0.0.1:3101** for Before and **http://127.0.0.1:3102** for After. Express serves the built frontend. For development, run `npm.cmd --prefix frontend run dev` in a second terminal and use port **5171** or **5172** respectively. Vite proxies the API. The version's frontend expects its corresponding backend port.

The defaults work without a configuration file. To override them, copy the version's `backend/.env.example` to `backend/.env`.

| Variable | Default or purpose |
|---|---|
| `HOST` | `127.0.0.1` |
| `PORT` | `3101` before, `3102` after |
| `MONGO_URL` | Local MongoDB URI |
| `MONGO_DB` | `shop_payments_before` or `shop_payments_after`. Use distinct databases. |
| `ENABLE_BENCHMARK` | `false`. Reset controls require loopback and a name ending in `_bench`. |
| `ENABLE_TEST_RESET` | `false`. Set to `true` in a backend's local `.env` to show **Reset Test Data**. |
| `API_URL` | Optional environment override for the Vite proxy target. |

The demo accepts only simulated methods and uses no card number input. It is intended for loopback use. Use fake shop identifiers and references.

## Demonstrating the tactics

1. For normal checkout, leave all banks online, choose Card or Wallet, and click **Send payment**.
2. For duplicate requests, click **New reference**, then **Send 10 repeats**. Compare new bank charges and transaction rows: Before records ten charges and After records one.
3. For a bank outage, set **Atlas Bank** to **Offline**, make a new reference, and send a payment. Before fails; After succeeds via Delta. Set Delta offline too to demonstrate Nile as the last backup.
4. For an ambiguous reply, set Atlas to **Timeout after charge**, use a fresh reference, and send the payment. After verifies the Atlas charge and stops. **Timeout before charge** permits failover only after verification. **Timeout, outcome unknown** leaves the payment pending.
5. Set **Shop webhooks** to slow or offline, submit a new payment, and refresh. The label shows simulated delivery time-out or unavailability separately from the payment status.

An optional `reference` on `POST /api/payments` is the shop's stable idempotency key in After. Reuse it for retries with the same shop ID, amount and method. A reused key with different payment details yields HTTP 409. Requests without a reference are still accepted and have no deduplication guarantee.

### Resetting a local demo

Enable `ENABLE_TEST_RESET=true` in the version's backend `.env`, restart that backend, and rebuild the frontend if Express serves it. Click **Reset Test Data** in **Checkout** and confirm the database named in the dialog. Then check for **Test data reset successfully**, no transactions or webhook deliveries, zero recorded charges, and all controls back online.

Use this option only with disposable local simulator data. Before accepts `shop_payments_before`, `shop_payments_before_test`, or `projectbefore`. After accepts `shop_payments_after`, `shop_payments_after_test`, or `projectafter`. The browser must use the local app address. Production and benchmark runs have the button disabled. The reset clears the selected version's payment, bank-event, and webhook collections. After's idempotency keys are stored in its payment records, so deleting those records frees the keys while retaining the unique index.

## Reproducing the evidence

From `shop-payments/`, with MongoDB running and dependencies installed:

```powershell
node tests/measure.mjs before
node tests/measure.mjs after
```

The runner launches each backend on port 3199 and uses separate `_bench` databases. It clears the collections and resets simulated settings before each experiment. Each suite warms the connection, runs three trials per principal workload, and verifies timeout and compatibility cases. A failing assertion produces a nonzero exit code. Use `BENCHMARK_PORT` if 3199 is occupied.

To regenerate the browser captures and console records together with raw results, first build both frontends. Microsoft Edge must be installed. The following optional documentation dependencies live in an ignored project directory.

```powershell
npm.cmd install --prefix .report-tools playwright-core @xterm/xterm
node tests/capture.mjs
python -m pip install --target .report-tools matplotlib reportlab tzdata
$env:PYTHONPATH = "$PWD/.report-tools"
python docs/report/assets.py
python docs/report/build_report.py
```

The capture command uses test-specific databases and ports 3191 and 3192. The two terminal images display the captured output of the actual runs in xterm.js. Each run also writes the same text to `results/*-stdout.txt`. The chart and comparison data are derived from the saved JSON.

Read [Shop Payments — Architecture Report](docs/report/Shop%20Payments%20-%20Architecture%20Report.pdf), [the defense guide](docs/defense.md), and [the academic handoffs](docs/academic-handoffs.md). The original measurements used by the report are archived under `results/report-run/`. The latest manual runs are in `results/before.json` and `results/after.json`.
