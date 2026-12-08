"""Draw the architecture and the paired development-set comparison."""

from pathlib import Path
import json

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch
from matplotlib.ticker import MaxNLocator

ROOT = Path(__file__).resolve().parents[1]
D = json.loads((ROOT / "experiments/measurements.json").read_text(encoding="utf-8"))
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 8.5, "pdf.fonttype": 42,
                     "svg.fonttype": "none", "axes.spines.top": False, "axes.spines.right": False})
INK = "#19334a"
ACCENT = "#286b78"


def save(fig, name):
    for extension in ("pdf", "svg", "png"):
        fig.savefig(ROOT / "figures" / f"{name}.{extension}", dpi=350, facecolor="white")
    plt.close(fig)


def diagram():
    fig, ax = plt.subplots(figsize=(3.46, 3.52))
    fig.subplots_adjust(left=0.01, right=0.99, top=0.99, bottom=0.02)
    ax.set(xlim=(0, 10), ylim=(0, 10))
    ax.axis("off")

    def box(x, y, w, text, *, branch=False):
        height = 1.0
        ax.add_patch(FancyBboxPatch((x, y), w, height, boxstyle="round,pad=.03,rounding_size=.10",
                                   facecolor="#e3f1f0" if branch else "#f4f7fa",
                                   edgecolor=INK, linewidth=0.75))
        ax.text(x + w / 2, y + height / 2, text, va="center", ha="center", color=INK,
                fontsize=8.0, linespacing=1.12)

    def arrow(a, b):
        ax.add_patch(FancyArrowPatch(a, b, arrowstyle="-|>", mutation_scale=8, color=INK,
                                     shrinkA=1.5, shrinkB=1.4, linewidth=0.8))

    box(.18, 8.85, 4.47, "Document, text,\nor supplied link")
    box(5.35, 8.85, 4.47, "Extraction and OCR\nwith layout review")
    box(2.12, 7.40, 5.76, "Evidence store\nPage chunks and source facts")
    box(2.12, 5.95, 5.76, "Task selection\nIntent, sources and recent turns")
    box(.18, 4.25, 2.87, "Understand\nRetrieve or sample", branch=True)
    box(3.57, 4.25, 2.87, "Verify\nReview the claim", branch=True)
    box(6.95, 4.25, 2.87, "Transform\nSet output controls", branch=True)
    box(.18, 2.55, 2.87, "Exact answer or\nlocal inference")
    box(3.57, 2.55, 2.87, "Value, polarity\nand rule checks")
    box(6.95, 2.55, 2.87, "Draft with local\nmodel or fallback")
    box(1.63, .85, 6.74, "Response checks and optional translation\nLinked answer, verdict or reviewable draft")
    arrow((4.65, 9.35), (5.35, 9.35))
    arrow((7.58, 8.85), (6.95, 8.40))
    arrow((5, 7.40), (5, 6.95))
    for x, start, end in [(1.615, 3.25, 2.14), (5, 5, 5), (8.385, 6.75, 7.86)]:
        arrow((start, 5.95), (x, 5.25))
        arrow((x, 4.25), (x, 3.55))
        arrow((x, 2.55), (end, 1.85))
    save(fig, "architecture")


def development():
    fig, ax = plt.subplots(figsize=(3.46, 2.03))
    fig.subplots_adjust(left=.17, right=.98, top=.85, bottom=.18)
    before = [D["dev_pre_builtin_success"], D["dev_pre_ollama_success"]]
    after = [D["dev_post_builtin_success"], D["dev_post_ollama_success"]]
    bars_a = ax.bar([-.18, .82], before, width=.33, color=INK, label="Before repairs")
    bars_b = ax.bar([.18, 1.18], after, width=.33, facecolor="white", edgecolor=ACCENT,
                   hatch="///", label="After repairs")
    ax.bar_label(bars_a, labels=[str(v) for v in before], padding=2, fontsize=8)
    ax.bar_label(bars_b, labels=[str(v) for v in after], padding=2, fontsize=8)
    ax.set(xticks=[0, 1], xticklabels=["Built-in route", "Ollama-configured"],
           ylabel="Joint passes (of 6)", ylim=(0, 6.84))
    ax.yaxis.set_major_locator(MaxNLocator(integer=True))
    ax.legend(loc="lower left", bbox_to_anchor=(-.03, 1.00), ncol=2, frameon=False, fontsize=7.8)
    save(fig, "development")


if __name__ == "__main__":
    diagram()
    development()
