"""Label the meal judge set in the terminal, one recipe at a time.

Usage:
    cd backend
    venv/bin/python -m scripts.label_judge_set               # next unlabeled
    venv/bin/python -m scripts.label_judge_set --case feed-007   # relabel one

Shows each unlabeled case's request, the kitchen foods it uses and the
recipe, then asks the three questions in ``docs/judge-labels.md``. Answer
``y`` or ``n``; ``s`` skips the case and ``q`` quits. Each answer is
appended to ``app/ai/eval/judge_labels.jsonl`` as it is given, so quitting
loses nothing. The script makes no model calls.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Callable, Sequence
from pathlib import Path

from app.ai.agents.dish import dish_request
from app.ai.eval.judge_set import (
    CRITERIA,
    JUDGE_LABELS_PATH,
    JUDGE_SET_PATH,
    HumanLabel,
    JudgeCase,
    append_label,
    current_labels,
    load_judge_set,
    load_labels,
)

_QUESTIONS = {
    "is_requested_dish": "Would most people eat this on its own as the {kind}?",
    "realistic_portions": "Is the food per serving a realistic {kind} portion?",
    "coherent_method": "Do the steps make sense as a way to cook it?",
}
"""The question asked for each criterion; ``{kind}`` is meal, snack or dessert."""


class QuitLabeling(Exception):
    """The labeler typed ``q``."""


def render_case(case: JudgeCase) -> str:
    """Return the case as the labeler reads it: request, kitchen, then recipe."""
    request = dish_request(case.preferences)
    recipe = case.recipe
    asked = ", ".join(f"{key}: {value}" for key, value in case.preferences.items())
    stock = {item.id: item for item in case.kitchen}
    lines = [
        f"[{case.id}]  Asked for a {request.kind}"
        + (f" ({asked})" if asked else " (no answers given)"),
        "",
        f"{recipe.title}  ·  serves {recipe.servings}  ·  "
        f"{recipe.cook_time_minutes} min",
    ]
    if recipe.headnote:
        lines.append(recipe.headnote)
    lines += ["", "Ingredients (amount per serving in brackets)"]
    for ingredient in recipe.ingredients:
        amount = ingredient.display_amount or (
            f"{ingredient.use_amount:g} {ingredient.unit}"
            if ingredient.use_amount is not None
            else ingredient.unit
        )
        per_serving = (
            f" [{ingredient.use_amount / recipe.servings:g} {ingredient.unit}]"
            if ingredient.use_amount is not None
            else ""
        )
        item = stock.get(ingredient.inventory_item_id or "")
        source = (
            f"  from {item.name}, {item.quantity:g} {item.unit} on hand"
            if item
            else "  kitchen basic"
        )
        prep = f", {ingredient.prep}" if ingredient.prep else ""
        lines.append(f"  - {amount} {ingredient.name}{prep}{per_serving}{source}")
    lines += ["", "Steps"]
    for number, step in enumerate(recipe.steps, start=1):
        text = step.instruction.replace("\n", ": ", 1)
        lines.append(f"  {number}. {text}")
    return "\n".join(lines)


def ask_label(
    case: JudgeCase,
    read: Callable[[str], str] | None = None,
    write: Callable[[str], None] = print,
) -> HumanLabel | None:
    """Ask the three questions about ``case`` and return the answers.

    Args:
        case: The case to show.
        read: Prompts for one answer; None means ``input``.
        write: Shows text to the labeler.

    Returns:
        The label, or None when the labeler skipped the case.

    Raises:
        QuitLabeling: The labeler typed ``q``.
    """
    read = read or input
    write(render_case(case))
    kind = dish_request(case.preferences).kind
    answers: dict[str, bool] = {}
    for criterion in CRITERIA:
        while True:
            reply = read(f"\n{_QUESTIONS[criterion].format(kind=kind)} [y/n/s/q] ")
            reply = reply.strip().lower()
            if reply == "q":
                raise QuitLabeling
            if reply == "s":
                return None
            if reply in ("y", "n"):
                answers[criterion] = reply == "y"
                break
            write("Type y, n, s to skip this recipe, or q to quit.")
    note = read("Note for a close call (Enter for none): ").strip()
    return HumanLabel(
        case_id=case.id, recipe_hash=case.recipe_hash, note=note or None, **answers
    )


def main(argv: Sequence[str] | None = None) -> None:
    """Label unlabeled cases, or the one ``--case`` names, until done or quit."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--case", help="relabel this case id")
    parser.add_argument("--cases", type=Path, default=JUDGE_SET_PATH)
    parser.add_argument("--labels", type=Path, default=JUDGE_LABELS_PATH)
    args = parser.parse_args(argv)

    cases = load_judge_set(args.cases)
    labeled, stale = current_labels(cases, load_labels(args.labels))
    if stale:
        print(f"Relabeling {len(stale)} cases whose recipe changed: {', '.join(stale)}")
    if args.case:
        todo = [case for case in cases if case.id == args.case]
        if not todo:
            sys.exit(f"No case {args.case} in {args.cases}.")
    else:
        todo = [case for case in cases if case.id not in labeled]

    done = len(labeled)
    for case in todo:
        print(f"\n{'=' * 72}\n{done}/{len(cases)} labeled\n")
        try:
            label = ask_label(case)
        except (QuitLabeling, EOFError, KeyboardInterrupt):
            break
        if label is not None:
            append_label(label, args.labels)
            done += case.id not in labeled
    print(f"\n{done}/{len(cases)} labeled. Labels are in {args.labels}.")


if __name__ == "__main__":
    main()
