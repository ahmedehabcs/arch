"""Generate architecture figures and a comparison from the recorded trial JSON."""
import json
from pathlib import Path
from statistics import mean

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch


ROOT = Path(__file__).resolve().parents[2]
DIAGRAMS = ROOT / "docs" / "diagrams"
RESULTS = ROOT / "results"
DIAGRAMS.mkdir(parents=True, exist_ok=True)
INK = "#162d39"
LINE = "#54717e"
PALE = "#edf4f5"
BLUE = "#0d6170"
BEFORE = "#657c87"
AFTER = "#0d6674"
plt.rcParams.update({"font.family": "DejaVu Sans", "text.color": INK})


def diagram(height):
    fig, ax = plt.subplots(figsize=(10, height))
    ax.set(xlim=(0, 10), ylim=(height, 0), aspect="equal")
    ax.axis("off")
    fig.subplots_adjust(left=0, right=1, top=1, bottom=0)
    return fig, ax


def label(ax, x, y, content, *, size=11, color=INK, weight="normal"):
    ax.text(x, y, content, ha="center", va="center", color=color, fontsize=size,
            weight=weight, linespacing=1.32, zorder=4)


def box(ax, x, y, w, h, title, desc="", *, fill=PALE, title_size=12):
    ax.add_patch(FancyBboxPatch((x - w / 2, y - h / 2), w, h,
                               boxstyle="round,pad=0.035,rounding_size=0.095",
                               linewidth=1, edgecolor=LINE, facecolor=fill, zorder=2))
    label(ax, x, y - (0.16 if desc else 0), title, size=title_size, weight="bold")
    if desc:
        label(ax, x, y + 0.16, desc, size=10)


def arrow(ax, start, end, text=None, *, dashed=False, raise_by=0.14):
    ax.add_patch(FancyArrowPatch(start, end, arrowstyle="-|>", mutation_scale=12, lw=1.2,
                                color=LINE, linestyle="--" if dashed else "-", zorder=3))
    if text:
        label(ax, (start[0] + end[0]) / 2, (start[1] + end[1]) / 2 - raise_by, text, size=9)


def save(fig, name):
    fig.savefig(DIAGRAMS / name, dpi=205, facecolor="white")
    plt.close(fig)


def utility():
    fig, ax = diagram(3.5)
    box(ax, 5, 0.48, 2.7, 0.64, "Shop Payments utility", fill="#dbecee")
    ax.plot([0.99, 9.01], [1.18, 1.18], color=LINE, lw=1.2)
    ax.plot([5, 5], [0.83, 1.18], color=LINE, lw=1.2)
    items = [
        ("Reliability", "High / High", "100 retries\n1 charge"),
        ("Availability", "High / High", "200 payments\n≥99% successful"),
        ("Performance", "High / High", "20× baseline\np95 <500 ms"),
        ("Modifiability", "Medium / Medium", "≤30 min\n≤3 existing files"),
        ("Security", "High / High", "0 raw numbers\n100% audit coverage"),
    ]
    for i, (title, ranks, response) in enumerate(items):
        x = 0.99 + i * 2.005
        arrow(ax, (x, 1.18), (x, 1.60))
        box(ax, x, 2.02, 1.82, 0.75, title, ranks, fill="#dbecee" if i < 2 else PALE, title_size=10.5)
        label(ax, x, 2.86, response, size=10.3)
        if i < 2:
            label(ax, x, 3.27, "Selected", size=9, color=BLUE, weight="bold")
    save(fig, "utility-tree.png")


def modules():
    fig, ax = diagram(3.8)
    box(ax, 1.48, 0.65, 2.36, 0.8, "React console", "Checkout and controls")
    box(ax, 5, 0.65, 2.34, 0.8, "Express API", "Validation and HTTP status")
    box(ax, 5, 1.93, 2.34, 0.82, "Payment service", "Atomic claim and result reuse", fill="#dbecee")
    box(ax, 8.50, 1.93, 2.35, 0.82, "Bank router", "Ordered safe failover", fill="#dbecee")
    box(ax, 8.50, 3.21, 2.35, 0.82, "Bank simulator", "Charge ledger and status")
    box(ax, 1.48, 1.93, 2.36, 0.82, "Webhook simulator", "Delivery outcomes")
    box(ax, 5, 3.21, 2.34, 0.82, "MongoDB collections", "Payments, charges, webhooks")
    arrow(ax, (2.70, 0.65), (3.80, 0.65), "HTTP")
    arrow(ax, (5, 1.09), (5, 1.49))
    arrow(ax, (3.79, 1.93), (2.71, 1.93))
    arrow(ax, (6.21, 1.93), (7.28, 1.93))
    arrow(ax, (8.50, 2.37), (8.50, 2.77))
    arrow(ax, (7.28, 3.21), (6.21, 3.21))
    arrow(ax, (5, 2.37), (5, 2.77))
    arrow(ax, (2.11, 2.37), (3.79, 3.21))
    save(fig, "module-view.png")


def runtime():
    fig, ax = diagram(3.28)
    for x, title, desc in [(1.20, "Shop / React", "Payment request"), (3.74, "Payment API", "Express handler"),
                           (6.29, "Payment service", "Claim and finalize"), (8.84, "Bank simulator", "Attempt or verify")]:
        box(ax, x, 0.75, 2.10, 0.76, title, desc, title_size=10.7)
    arrow(ax, (2.28, 0.66), (2.66, 0.66), "1")
    arrow(ax, (4.82, 0.66), (5.20, 0.66), "2")
    arrow(ax, (7.37, 0.66), (7.75, 0.66), "3")
    arrow(ax, (7.75, 0.85), (7.37, 0.85), dashed=True)
    arrow(ax, (5.20, 0.85), (4.82, 0.85), dashed=True)
    arrow(ax, (2.66, 0.85), (2.28, 0.85), dashed=True)
    box(ax, 3.74, 2.25, 2.32, 0.78, "Shop webhook simulator", "Asynchronous delivery", title_size=10.5)
    box(ax, 6.84, 2.25, 2.56, 0.78, "MongoDB", "Payments, charges and deliveries")
    arrow(ax, (5.96, 1.17), (4.38, 1.84), "4  Notify")
    arrow(ax, (6.45, 1.17), (6.67, 1.84))
    arrow(ax, (8.62, 1.17), (7.58, 1.84))
    arrow(ax, (4.93, 2.25), (5.52, 2.25))
    label(ax, 5, 2.99, "Dashed arrows show the bank reply and HTTP result. Delivery runs separately.", size=10.2)
    save(fig, "runtime-view.png")


def deployment():
    fig, ax = diagram(2.68)
    ax.add_patch(FancyBboxPatch((0.24, 0.22), 9.52, 2.19, boxstyle="round,pad=0.04,rounding_size=.12",
                               edgecolor=LINE, facecolor="#f8fafb", linewidth=1))
    label(ax, 5, 0.53, "One Windows laptop · loopback only", weight="bold", size=13)
    box(ax, 1.76, 1.40, 2.65, 0.86, "Browser", "Built React interface")
    box(ax, 5.01, 1.40, 2.64, 0.86, "Express process", "Bank and shop simulators", fill="#dbecee")
    box(ax, 8.25, 1.40, 2.65, 0.86, "MongoDB", "Separate before / after databases")
    arrow(ax, (3.12, 1.40), (3.66, 1.40))
    arrow(ax, (6.37, 1.40), (6.90, 1.40))
    label(ax, 3.39, 2.08, "HTTP 3101 / 3102", size=9)
    label(ax, 6.63, 2.08, "TCP 27017", size=9)
    save(fig, "deployment-view.png")


def sequence():
    fig, ax = diagram(6.24)
    lanes = [0.83, 3.53, 6.28, 9.06]
    for x, title, width in zip(lanes, ["Shop", "API / payments / router", "MongoDB", "Simulated banks"], [1.45, 2.10, 1.77, 1.68]):
        box(ax, x, 0.30, width, 0.39, title, title_size=10)
        ax.vlines(x, 0.54, 5.78, color="#a3b4bd", linestyle="--", linewidth=1)

    def message(left, right, y, text, response=False):
        arrow(ax, (lanes[left], y), (lanes[right], y), text, dashed=response, raise_by=0.125)

    message(0, 1, .88, "POST with shop + reference")
    message(1, 2, 1.24, "Insert claim under unique index")
    message(2, 1, 1.60, "Inserted or duplicate key", True)
    message(1, 2, 1.96, "Duplicate only: read existing record")
    message(1, 0, 2.32, "Reuse, 202, or 409", True)
    message(1, 3, 2.84, "Owner only: attempt Atlas with deadline")
    message(3, 1, 3.20, "Pre-charge unavailable or timeout", True)
    message(1, 3, 3.56, "On timeout: verify the original attempt")
    message(3, 2, 3.92, "Read attempt outcome")
    message(3, 1, 4.28, "Charged, no charge, or unknown", True)
    message(1, 3, 4.65, "Try Delta / Nile only when safe")
    message(3, 2, 5.01, "Record actual charge")
    message(1, 2, 5.37, "Finalize status and attempts")
    message(1, 0, 5.73, "Return payment status", True)
    label(ax, 5, 6.04, "If verified charged, stop with success. If still unknown, stop with pending.", size=10)
    save(fig, "sequence.png")


def comparison():
    fig, ax = diagram(2.48)
    label(ax, 0.68, .64, "Before", weight="bold", size=11)
    label(ax, 0.68, 1.72, "After", weight="bold", size=11)
    for y, labels, fill in [
        (.64, [("Same payment API", "Optional shop reference"), ("Insert payment", "Per request"),
                ("Attempt Atlas", "Primary only"), ("Save status", "Notify shop")], PALE),
        (1.72, [("Same payment API", "Optional shop reference"), ("Claim by shop + key", "Unique index and reuse"),
                ("Route safely", "Deadline, verify, fail over"), ("Save status", "Notify shop")], "#dbecee"),
    ]:
        for i, (title, subtitle) in enumerate(labels):
            x = 2.38 + 2.13 * i
            box(ax, x, y, 1.85, 0.72, title, subtitle, fill=fill if i in (1, 2) else PALE, title_size=9.6)
            if i:
                arrow(ax, (x - 1.17, y), (x - .96, y))
    label(ax, 5.6, 2.31, "Same bank simulator and independent charge ledger", size=10, color=BLUE)
    save(fig, "before-after.png")


def summarize():
    data = {version: json.loads((RESULTS / f"{version}.json").read_text(encoding="utf-8"))
            for version in ("before", "after")}
    assert data["before"]["environment"] == data["after"]["environment"]
    summary = {}
    numeric = ("totalRequests", "concurrency", "uniqueLogicalPayments", "actualBankCharges", "duplicateCharges",
               "paymentRecords", "successfulResponses", "completedResponses", "processingResponses",
               "successfulPayments", "failedPayments", "successfulPaymentRate", "failovers",
               "avgMs", "p95Ms", "requestsPerSec")
    for version, evidence in data.items():
        summary[version] = {}
        for scenario in ("normal", "reliability", "availability"):
            rows = [trial for trial in evidence["trials"] if trial["scenario"] == scenario]
            assert [row["trial"] for row in rows] == [1, 2, 3]
            result = {field: mean(row[field] for row in rows) for field in numeric}
            result["commands"] = {name: mean(row["paymentCommands"][name] for row in rows)
                                  for name in ("insert", "find", "update")}
            result["p95Range"] = [min(row["p95Ms"] for row in rows), max(row["p95Ms"] for row in rows)]
            summary[version][scenario] = result

    for scenario in ("normal", "reliability", "availability"):
        for field in ("totalRequests", "concurrency", "uniqueLogicalPayments"):
            assert summary["before"][scenario][field] == summary["after"][scenario][field]
    (RESULTS / "comparison.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8", newline="\n")
    return summary


def chart(summary):
    fig, axes = plt.subplots(3, 2, figsize=(10, 8), layout="constrained")
    fields = [
        ("Duplicate bank charges", "reliability", "duplicateCharges", "charges / trial", 0),
        ("Successful payments", "availability", "successfulPayments", "payments / trial", 0),
        ("Failed payments", "availability", "failedPayments", "payments / trial", 0),
        ("Payment success rate", "availability", "successfulPaymentRate", "% of requests", 0),
        ("Average response time", "normal", "avgMs", "milliseconds", 2),
        ("p95 response time", "normal", "p95Ms", "milliseconds", 2),
    ]
    for ax, (title, scenario, field, unit, places) in zip(axes.flat, fields):
        values = [summary[version][scenario][field] for version in ("before", "after")]
        bars = ax.bar(["Before", "After"], values, color=[BEFORE, AFTER], width=.49, zorder=2)
        ax.bar_label(bars, [f"{value:.{places}f}" for value in values], padding=4, fontsize=10)
        ax.set_title(title, loc="left", fontweight="bold", fontsize=11.5)
        ax.set_ylabel(unit, fontsize=9)
        ax.set_ylim(0, max(values) * 1.26)
        ax.grid(axis="y", linewidth=.6, color="#dce6ea", zorder=0)
        ax.spines[["top", "right", "left"]].set_visible(False)
        ax.spines["bottom"].set_color("#a8b9c1")
        ax.tick_params(axis="both", labelsize=9, length=0)
    fig.savefig(RESULTS / "comparison.png", dpi=190, facecolor="white")
    plt.close(fig)


if __name__ == "__main__":
    for create in (utility, modules, runtime, deployment, sequence, comparison):
        create()
    chart(summarize())
