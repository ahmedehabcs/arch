"""Build the academic PDF from editable text, recorded JSON, diagrams and captures."""
import json
from io import BytesIO
from pathlib import Path
from statistics import mean

from PIL import Image as RasterImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


ROOT = Path(__file__).resolve().parents[2]
REPORT = ROOT / "docs" / "report"
DIAGRAMS = ROOT / "docs" / "diagrams"
RESULTS = ROOT / "results"
SCREENSHOTS = ROOT / "screenshots"
DATA = json.loads((RESULTS / "comparison.json").read_text(encoding="utf-8"))
RUNS = {v: json.loads((RESULTS / f"{v}.json").read_text(encoding="utf-8")) for v in DATA}
REPOSITORY_URL = "https://github.com/ahmedehabcs/arch"
REPOSITORY_LINK = f'<link href="{REPOSITORY_URL}" color="#0d6170">{REPOSITORY_URL}</link>'


def matches_comparison(run, version):
    return all(mean(trial["p95Ms"] for trial in run["trials"] if trial["scenario"] == scenario) == measurements["p95Ms"]
               for scenario, measurements in DATA[version].items())


use_archived_evidence = any(not matches_comparison(run, version) for version, run in RUNS.items())
if use_archived_evidence:
    # Manual benchmark runs replace the working JSON but leave the original figures and captures in place.
    RUNS = {v: json.loads((RESULTS / "report-run" / f"{v}.json").read_text(encoding="utf-8")) for v in DATA}
    if any(not matches_comparison(run, version) for version, run in RUNS.items()):
        raise ValueError("The benchmark JSON does not match the report comparison.")

INK = colors.HexColor("#17303c")
TEXT = colors.HexColor("#283c47")
MUTED = colors.HexColor("#4b626e")
LINE = colors.HexColor("#d6e1e5")
FILL = colors.HexColor("#eef4f6")
WHITE = colors.white
WIDTH = A4[0] - 104
story = []


STYLES = {
    "title": ParagraphStyle("Title", fontName="Helvetica-Bold", fontSize=33, leading=38, textColor=INK, spaceAfter=10),
    "subtitle": ParagraphStyle("Subtitle", fontSize=15, leading=21, textColor=MUTED, spaceAfter=16),
    "h1": ParagraphStyle("Section", fontName="Helvetica-Bold", fontSize=22, leading=26, textColor=INK, spaceAfter=12),
    "h2": ParagraphStyle("Subsection", fontName="Helvetica-Bold", fontSize=13.2, leading=16, textColor=INK,
                         spaceBefore=11, spaceAfter=5, keepWithNext=True),
    "body": ParagraphStyle("Body", fontSize=10.3, leading=14.5, textColor=TEXT, spaceAfter=7),
    "small": ParagraphStyle("Small", fontSize=9.2, leading=12.5, textColor=MUTED, spaceAfter=6),
    "cell": ParagraphStyle("Cell", fontSize=9, leading=11.6, textColor=TEXT),
    "head": ParagraphStyle("Head", fontName="Helvetica-Bold", fontSize=9.2, leading=11.6, textColor=INK),
    "caption": ParagraphStyle("Caption", fontSize=9.1, leading=12.2, textColor=MUTED, spaceBefore=5,
                              spaceAfter=9, alignment=TA_CENTER),
    "code": ParagraphStyle("Code", fontName="Courier", fontSize=8.6, leading=12, textColor=INK,
                           spaceBefore=3, spaceAfter=7),
}


def p(text, style="body"):
    story.append(Paragraph(text, STYLES[style]))


def page(title):
    if story:
        story.append(PageBreak())
    p(title, "h1")


def h(text):
    p(text, "h2")


def table(headers, rows, fractions):
    cells = [[Paragraph(text, STYLES["head"]) for text in headers]]
    cells.extend([[Paragraph(str(text), STYLES["cell"]) for text in row] for row in rows])
    grid = Table(cells, colWidths=[WIDTH * fraction for fraction in fractions], repeatRows=1, hAlign="LEFT")
    grid.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), FILL),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LINEBELOW", (0, 0), (-1, -1), .45, LINE),
    ]))
    story.extend([grid, Spacer(1, 5)])


def figure(path, width, caption=None, crop=None):
    with RasterImage.open(path) as source:
        if crop:
            buffer = BytesIO()
            source = source.crop(crop)
            source.save(buffer, format="PNG")
            buffer.seek(0)
        else:
            buffer = str(path)
        height = width * source.height / source.width
    story.append(Image(buffer, width=width, height=height, hAlign="CENTER"))
    if caption:
        p(caption, "caption")


def footer(canvas, doc):
    width, _ = doc.pagesize
    canvas.setStrokeColor(LINE)
    canvas.line(46, 42, width - 46, 42)
    canvas.setFont("Helvetica", 8.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(46, 28, "AAST  /  Software Architecture  /  Shop Payments")
    canvas.drawRightString(width - 46, 28, f"{doc.page}")


def value(version, scenario, metric):
    return DATA[version][scenario][metric]


def metrics_row(title, scenario, metric, digits=0, unit="", delta_unit=None):
    before, after = (value(v, scenario, metric) for v in ("before", "after"))
    change = after - before
    delta_unit = unit if delta_unit is None else delta_unit
    return [title, f"{before:.{digits}f}{unit}", f"{after:.{digits}f}{unit}", f"{change:+.{digits}f}{delta_unit}"]


def cover():
    story.append(Spacer(1, 78))
    p("Arab Academy for Science, Technology &amp; Maritime Transport", "subtitle")
    p("Shop Payments", "title")
    p("Software Architecture · Term 7<br/>Client 5 · Architecture project report", "subtitle")
    table(["Group member", "Student ID"], [
        ["Ahmed Ehab", "231001039"], ["Mohab Gaber", "231003933"],
        ["Yousef Ashraf", "231003532"], ["Yousef Dagash", "231012939"],
    ], [.65, .35])
    h("Measured outcomes")
    before = value("before", "reliability", "duplicateCharges")
    after = value("after", "reliability", "duplicateCharges")
    success_before = value("before", "availability", "successfulPayments")
    success_after = value("after", "availability", "successfulPayments")
    p(f"Across three trials per version, duplicate bank charges fell from <b>{before:.0f} to {after:.0f}</b> "
      f"per set of 100 concurrent retries. With the primary bank disabled, successful payments rose from "
      f"<b>{success_before:.0f}/200 to {success_after:.0f}/200</b> in every trial.")
    h("Scope")
    p("A local modular monolith demonstrates a shop-scoped atomic payment claim and safe bank failover. "
      "The same checkout, bank simulator, and measurement script run in both versions.")
    p(f"GitHub repository &nbsp; {REPOSITORY_LINK}", "small")


def scenarios():
    page("1. Client and quality scenarios")
    p("Two thousand shops accept card and wallet payments through a stable API. Shop developers keep their "
      "existing integrations, White Friday brings 20 times normal traffic, failed payments lose sales, "
      "and duplicate charges cause complaints. Three banks are connected and a fourth is due next quarter. "
      "Some shops receive webhooks slowly or go offline. Card data protection and auditability are explicit requirements.")
    p("The prototype provides card and wallet simulation, transaction history, bank and webhook controls, and payment "
      "status. Reliability and Availability are implemented. The remaining three scenarios guide the design and future validation.")
    table(["Attribute<br/>Priority", "Source, stimulus and environment", "Artifact and response", "Response measure"], [
        ["<b>Reliability</b><br/>High", "A shop repeats one logical payment concurrently during normal operation.",
         "The payment API and processor reuse the persisted payment or return a processing status.",
         "100 concurrent requests.<br/>Exactly 1 bank charge.<br/>0 duplicate charges."],
        ["<b>Availability</b><br/>High", "A shop submits distinct payments while the primary bank is down before processing. A backup is online.",
         "The router confirms the failure is safe and continues to a suitable bank.",
         "200 distinct requests.<br/>At least 99% succeed.<br/>0 duplicate failover charges."],
        ["<b>Performance</b><br/>High", "Shop integrations create a White Friday peak in production-like testing.",
         "The payment API absorbs the agreed traffic while staying within the latency target.",
         "20 times normal requests per second.<br/>p95 below 500 ms.<br/>Normal rate pending."],
        ["<b>Modifiability</b><br/>Medium", "A developer adds a fourth bank during routine maintenance. Shops retain their integrations.",
         "The bank adapter and router accept the new bank while preserving the API contract.",
         "At most 30 minutes.<br/>At most 3 existing source files changed.<br/>0 breaking API changes."],
        ["<b>Security</b><br/>High", "A shop submits simulated card and wallet payments during normal operation.",
         "Storage, logs and audit records protect sensitive data and allow in-scope actions to be traced.",
         "0 raw card numbers stored or logged.<br/>100% of tested actions audited. Scope pending."],
    ], [.145, .275, .285, .295])
    h("Priority rationale")
    p("Reliability protects customers from repeat charges. Availability keeps checkout open during a bank outage. "
      "Performance protects checkout at the White Friday peak. Modifiability matters for the fourth bank and stable "
      "shop integrations. Security protects payment information and supports investigation of payment actions.")
    p("The White Friday workload, fourth-bank integration time, and audit coverage targets remain unverified. "
      "The application uses simulated methods, rejects unexpected payment fields, and records operational events.", "small")


def design():
    page("2. Utility tree and ADD")
    figure(DIAGRAMS / "utility-tree.png", WIDTH, "Rank pairs show business importance / architectural difficulty.")
    p("<b>Reliability and Availability:</b> High importance follows from disputes and lost sales. Both are difficult because "
      "the processor must coordinate simultaneous requests and distinguish a pre-charge failure from an uncertain charge.")
    p("<b>Performance:</b> The 20-fold peak matters and needs a representative rate and traffic mix. "
      "<b>Modifiability:</b> The fourth bank is scheduled, and a shared interface limits integration work. "
      "<b>Security:</b> Protecting data and tracing actions span input validation, persistence, and audit coverage.")
    h("ADD round 1 · Reliability")
    p("<b>Goal and drivers.</b> Keep one logical payment to one simulated charge across 100 concurrent requests. "
      "Clients can retry and the API must keep accepting existing requests.")
    p("<b>Decision and responsibilities.</b> The payment service claims the payment through a MongoDB compound unique index "
      "and an atomic insert. Only the owner invokes the simulator. The HTTP layer returns reuse, 202 processing, "
      "or 409 on a payload conflict. The bank ledger independently records what happened.")
    p("<b>Rejected alternative and validation.</b> An in-memory lock loses its ownership record on process restart. "
      "Use the duplicate benchmark and shop/conflict checks. Index maintenance and duplicate lookups may add database work.")
    h("ADD round 2 · Availability")
    p("<b>Goal and drivers.</b> Meet at least 99% success for 200 payments during a pre-charge primary outage while avoiding "
      "duplicate charges. The router selects Atlas, Delta, or Nile through the simulator's common charge and verification interface.")
    p("<b>Decision and responsibilities.</b> The router uses fault classification, a bounded bank-response wait, and ordered "
      "redundancy. An ambiguous reply triggers verification on the original attempt. Confirmed absence permits failover.")
    p("<b>Rejected alternative and validation.</b> Retrying every timed-out charge can double-charge customers. "
      "Use primary and double-outage tests plus known-charge, confirmed-no-charge, and unresolved timeout cases. "
      "Verification adds latency and bank routing adds code paths.")


def tactics():
    page("3. Before, after, and trade-offs")
    p("<b>Before.</b> The payment service records every valid submission and calls the primary bank. A duplicate is a separate "
      "submission and a primary outage ends the payment. <b>After.</b> A unique indexed claim controls bank access. The router "
      "classifies results and can select a backup. Both versions use the same charge ledger and webhook simulator.")
    figure(DIAGRAMS / "before-after.png", WIDTH, "Figure 1. Shared workflow and the two tactic insertion points.")
    table(["Enhanced QA and tactic", "Where and how", "Effect on other quality attributes and rationale"], [
        ["Reliability<br/><b>Idempotency and reuse</b>",
         "After <b>payments.ts</b> scopes reference to shop, compares amount and method, and reuses the stored state.",
         "Performance can incur an extra read on retries. Avoiding a second bank charge justifies that work. API callers can keep omitting the key."],
        ["Reliability<br/><b>Unique index and atomic insert</b>",
         "After <b>server.ts</b> creates the partial unique index. After <b>payments.ts</b> inserts before calling any bank.",
         "Performance may absorb index maintenance. Correctness under concurrent retries requires a database-backed owner."],
        ["Availability<br/><b>Fault detection and deadline</b>",
         "<b>banks.ts</b> yields immediate offline or bounds response wait. After <b>routing.ts</b> classifies the result.",
         "Performance benefits from a bounded wait for bank replies. Reliability requires a pending state when the outcome remains uncertain."],
        ["Availability<br/><b>Redundancy and safe failover</b>",
         "After <b>routing.ts</b> tries the next adapter after explicit pre-charge failure or verified absence.",
         "Modifiability gains a common bank interface and incurs more router cases. A few explicit cases support a second or third bank safely."],
        ["Availability<br/><b>Outcome verification</b>",
         "After <b>routing.ts</b> queries <b>banks.ts</b> with the original bank and attempt ID after a timeout.",
         "Reliability benefits from stopping after a confirmed charge. Performance pays for the wait and status lookup."],
    ], [.23, .35, .42])
    p("The effects in this table are expected mechanisms. Measured counts and timings appear in Sections 5 and 6. "
      "A circuit breaker was left out. The tested offline simulator fails immediately, and the router already bounds "
      "waiting for a bank reply.", "small")


def views():
    page("4. Architecture views")
    h("Module view")
    figure(DIAGRAMS / "module-view.png", WIDTH, "Figure 2. Improved module responsibilities and dependencies.")
    h("Runtime view")
    figure(DIAGRAMS / "runtime-view.png", WIDTH, "Figure 3. Payment handling and simulated webhook delivery.")
    p("The React console uses the same API in both versions. Bank and webhook simulation run inside Express. Payment "
      "records, bank events, and webhook outcomes are separate collections accessed with the MongoDB driver.")
    p("A payment keeps its status if the receiving shop is slow or offline. The webhook module makes an asynchronous "
      "simulated attempt and records its outcome for demonstration.", "small")

    page("4. Architecture views continued")
    h("Deployment view")
    figure(DIAGRAMS / "deployment-view.png", WIDTH, "Figure 4. Local deployment of either version.")
    h("Improved payment sequence")
    figure(DIAGRAMS / "sequence.png", WIDTH, "Figure 5. Duplicate branch, timeout decision, and safe backup selection.")
    p("Normal replies skip timeout verification. A verified charge ends the original attempt successfully. If all banks "
      "are confirmed unavailable, the request finishes failed. Unresolved outcomes are persisted as pending.", "small")


def results():
    page("5. Testing methodology and results")
    p("<b>Method.</b> Run <font face='Courier'>node tests/measure.mjs before</font> and then "
      "<font face='Courier'>node tests/measure.mjs after</font>. Warm the connection with 20 payments. "
      "Reset payment, bank, and webhook state before each trial. Use three trials per workload: 200 payments in batches "
      "of 20 for normal and outage, and one burst of 100 concurrent keyed retries. Both versions used the same laptop, "
      "request inputs, and simulation settings.")
    if use_archived_evidence:
        p("The reported figures and terminal captures use the original benchmark JSON in results/report-run/.",
          "small")
    table(["Metric per trial", "Before", "After", "Change"], [
        metrics_row("Duplicate bank charges · retry burst", "reliability", "duplicateCharges"),
        metrics_row("Actual bank charges · retry burst", "reliability", "actualBankCharges"),
        metrics_row("Payment records · retry burst", "reliability", "paymentRecords"),
        metrics_row("HTTP 2xx responses · retry burst", "reliability", "successfulResponses"),
        metrics_row("Successful payments · outage", "availability", "successfulPayments"),
        metrics_row("Failed payments · outage", "availability", "failedPayments"),
        metrics_row("Payment success rate · outage", "availability", "successfulPaymentRate", unit="%", delta_unit=" pp"),
        metrics_row("Payments routed to a backup · outage", "availability", "failovers"),
        metrics_row("Mean response time · normal", "normal", "avgMs", 2, " ms"),
        metrics_row("p95 response time · normal", "normal", "p95Ms", 2, " ms"),
        metrics_row("Request throughput · normal", "normal", "requestsPerSec", 2, " req/s"),
    ], [.49, .17, .17, .17])
    p("Each column is the mean of three trial measurements. p95 uses the nearest-rank value within each trial. "
      "Latency includes the HTTP response body. Throughput divides request count by client workload duration. "
      "Changes use unrounded data. “pp” denotes percentage points.", "small")
    h("Timeout and safety checks")
    table(["Atlas simulation", "Before status / charge", "After status / charge"],
          [[
              suffix,
              f"{b['status']} / {', '.join(bank.title() for bank in b['chargeBanks']) or '0 charges'}",
              f"{a['status']} / {', '.join(bank.title() for bank in a['chargeBanks']) or '0 charges'}",
          ] for suffix, b, a in zip(["Timeout after charge", "Confirmed no charge", "Outcome unknown"],
                                    RUNS["before"]["timeouts"], RUNS["after"]["timeouts"])], [.37, .315, .315])
    p("Both versions passed card and wallet checkout and the expected results for eight additional checks, including "
      "shop isolation, optional keys, conflicting reuse, all banks offline, and slow or offline webhooks.", "small")


def analysis():
    page("6. Measured effects")
    figure(RESULTS / "comparison.png", 472, "Figure 6. Three-trial means from the benchmark runs shown in the terminal captures.")
    r_b, r_a = (DATA[v]["reliability"] for v in ("before", "after"))
    a_b, a_a = (DATA[v]["availability"] for v in ("before", "after"))
    n_b, n_a = (DATA[v]["normal"] for v in ("before", "after"))
    p(f"<b>Reliability target met in every trial.</b> Each set represented one logical payment. After returned an average "
      f"of {r_a['completedResponses']:.0f} completed responses and {r_a['processingResponses']:.0f} processing responses, "
      f"all tied to the same payment ID. The burst averaged {r_b['avgMs']:.1f} / {r_a['avgMs']:.1f} ms "
      f"(before / after) with p95 {r_b['p95Ms']:.1f} / {r_a['p95Ms']:.1f} ms.")
    p(f"<b>Availability target met in every trial.</b> All {a_a['totalRequests']:.0f} payments reached Delta with zero "
      f"duplicate charges. The outage averaged {a_b['avgMs']:.1f} / {a_a['avgMs']:.1f} ms "
      f"with p95 {a_b['p95Ms']:.1f} / {a_a['p95Ms']:.1f} ms. Baseline requests ended with a failure. "
      "Improved requests continued through the bank charge and database update.")
    p(f"<b>Observed overhead.</b> Both versions issued {n_a['commands']['insert']:.0f} inserts, "
      f"{n_a['commands']['update']:.0f} updates and zero payment lookups per normal trial. The retry burst issued "
      f"{r_a['commands']['find']:.0f} extra lookups in After and reduced updates from "
      f"{r_b['commands']['update']:.0f} to {r_a['commands']['update']:.0f}. "
      f"Normal p95 trial ranges overlap ({n_b['p95Range'][0]:.1f}–{n_b['p95Range'][1]:.1f} ms before, "
      f"{n_a['p95Range'][0]:.1f}–{n_a['p95Range'][1]:.1f} ms after). The measured timing differences are small relative "
      "to trial variation. Payment command counts exclude internal index work, bank ledger operations, and webhook writes.")
    p("The index and verification lookup are acceptable costs for the measured charge safety and outage gains. "
      "The throughput figures describe this local workload. The 20-times White Friday target awaits an agreed baseline.", "small")


def evidence():
    page("7. Running applications")
    p("These browser captures show a normal card checkout against each running local application.")
    for version in ("before", "after"):
        figure(SCREENSHOTS / f"{version}-app.png", 458,
               f"{version.title()} · Atlas online, one payment and one bank charge.", crop=(0, 0, 1140, 720))

    page("7. Simulation evidence continued")
    h("Repeat submission")
    for version, count in (("before", "ten charges"), ("after", "one charge")):
        figure(SCREENSHOTS / f"{version}-duplicates.png", 423,
               f"{version.title()} · 10 submissions of the same reference resulted in {count}.",
               crop=(25, 400, 611, 515))
    h("Primary bank outage")
    for version, result in (("before", "failed on Atlas"), ("after", "succeeded on Delta")):
        figure(SCREENSHOTS / f"{version}-bank-outage.png", 418,
               f"{version.title()} · Atlas offline, payment {result}.", crop=(25, 253, 1118, 707))
    p("Full-size screenshots, including verification after an ambiguous timeout, are in the screenshots folder.", "small")

    page("7. Benchmark terminal evidence")
    p("The test runner recorded real standard output alongside the JSON. These terminal emulator captures display that "
      "output. The unabridged text is saved in results/before-stdout.txt and results/after-stdout.txt.")
    for version in ("before", "after"):
        figure(SCREENSHOTS / f"{version}-test-execution.png", WIDTH,
               f"Benchmark output · node tests/measure.mjs {version}", crop=(6, 6, 921, 365))
    h("Reading the output")
    p("Each run lists normal checkout, repeat submission, primary bank outage, and timeout outcomes. In the repeat test, "
      "the success column counts successful payment records. The JSON also records HTTP responses so a processing reply "
      "can be distinguished from a second charge.")


def decisions():
    page("8. Decisions and academic handoffs")
    h("ADR 1 · Claim a payment with a shop-scoped key")
    p("<b>Context and problem.</b> A shop can repeat a request after a connection failure. Concurrent retries can submit "
      "the same charge. <b>Decision.</b> Claim the logical payment using an atomic insert with a unique shop/reference "
      "index. Reuse a matching result and reject mismatched reuse.")
    p("<b>Alternative and reason.</b> An in-memory lock loses state on restart. A database-backed claim uses infrastructure "
      "the project already has. <b>Consequences.</b> Improves Reliability and preserves the optional shop reference interface. "
      "Performance may incur index maintenance and extra reads. A stuck claim requires future operational reconciliation.")
    h("ADR 2 · Route only when the previous bank is safe to leave")
    p("<b>Context and problem.</b> A primary outage can lose a sale. A timeout may hide a completed charge. "
      "<b>Decision.</b> Use three banks in order. Fail over after confirmed pre-charge failure or a verified no-charge outcome. "
      "Keep unresolved payments pending.")
    p("<b>Alternative and reason.</b> Unconditional fallback after a timeout risks double charging. The simulated status interface "
      "supplies evidence for a safe retry. <b>Consequences.</b> Improves Availability and protects Reliability, with extra verification "
      "latency and branching to maintain when adding bank adapters.")
    h("TA interview · pending")
    p("Ask about the minimum success rate, acceptable duplicate count, usual traffic and acceptable p95, how to treat "
      "an uncertain bank result, fourth-bank effort, audit scope and retention, webhook expectations, and relative importance. "
      "Update the scenarios and tree using the actual answers.")
    h("TA change request and peer review · pending")
    p("Record the change description, quality attributes and modules, files and rationale, actual effort, and architecture impact. "
      "The one-page review template in docs/peer-review.md has space for three risks and two trade-offs. Fill it after receiving the other design.")
    h("Technical debt")
    p("Run from the repository root in PowerShell:", "small")
    p("git log --format= --name-only -- shop-payments |<br/>"
      " Where-Object { $_ -match '/src/' } | Group-Object |<br/>"
      " Sort-Object Count -Descending", "code")
    p("Before the documentation commit, all 13 application source paths tied at one appearance, each on its initial addition. "
      "The history cannot establish a churn hotspot. Inspection of After <b>server.ts</b> (one appearance) shows it combines "
      "startup, API routes, demo controls and benchmark controls to keep the prototype small. If the API grows, extracting "
      "demo and benchmark routers would improve Modifiability and make the benchmark-only reset boundary easier to review.", "small")


def checklist():
    page("9. Conclusion and official checklist")
    p("The atomic claim removed duplicate charges in the retry benchmark. Safe bank routing preserved every payment in the "
      "tested pre-charge outage. Index maintenance and duplicate lookups trade extra database work for charge safety, and verification "
      "can delay a final result. Both implemented scenario targets were achieved in the recorded trials.")
    p("The results cover the local simulator. Deduplication requires a stable shop reference. A crash can leave a payment in "
      "processing, and an unresolved bank status can leave it pending. The prototype lacks a background reconciliation worker, "
      "a durable webhook retry queue, and comprehensive financial audit coverage. It makes no production exactly-once guarantee.")
    table(["Official requirement", "Status and evidence"], [
        ["Group names and client selection", "Completed for project documentation. Formal hand-in and coordination are pending."],
        ["TA interview with numerical questions", "Pending. Interview guide in Section 8 and the academic handoffs."],
        ["Five numerical scenarios and ranked utility tree", "Completed as provisional scenarios. Normal request rate pending."],
        ["Two ADD rounds with a rejected alternative each", "Completed. Section 2."],
        ["Small app with top two scenarios and local simulated services", "Completed. Both versions independently runnable."],
        ["Same-laptop measurement before/after and screenshots", "Completed. Sections 5–7, raw JSON and captures."],
        ["Git from day one and each member commits own work", "Initial, Before, and After commits recorded. Individual member contributions pending."],
        ["GitHub code repository", REPOSITORY_LINK],
        ["TA change implementation and changed files", "Pending the actual request. Tracking fields prepared."],
        ["One-page peer review with 3 risks and 2 trade-offs", "Pending the other group's design. One-page template prepared."],
        ["Module, runtime, deployment and sequence diagrams", "Completed. Section 4."],
        ["Two major decisions explained", "Completed. Both ADRs in Section 8."],
        ["Git command and technical debt analysis", "Command and source inspection completed. Churn assessment pending more history."],
        ["15-minute defense and individual answers", "Defense guide prepared. Live defense pending."],
    ], [.48, .52])
    h("Submission files")
    p("Use README.md for setup and reproduction, docs/defense.md for the defense, and docs/requirements.md for requirement "
      "tracking. The measurement source is tests/measure.mjs, and the comparison graphs are generated from the recorded trials.")


for section in (cover, scenarios, design, tactics, views, results, analysis, evidence, decisions, checklist):
    section()

document = SimpleDocTemplate(str(REPORT / "Shop Payments - Architecture Report.pdf"), pagesize=A4,
                             leftMargin=46, rightMargin=46, topMargin=44, bottomMargin=59,
                             title="Shop Payments - Software Architecture Project",
                             author="Ahmed Ehab, Mohab Gaber, Yousef Ashraf, Yousef Dagash",
                             subject="AAST Software Architecture Term 7, Client 5")
document.build(story, onFirstPage=footer, onLaterPages=footer)
