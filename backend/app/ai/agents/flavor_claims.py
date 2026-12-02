"""Find seasonings a recipe's text names that its ingredient list lacks.

A headnote such as "toasting the warm spices unlocks their aromas" promises
flavor that only the ingredient list can supply. The model sometimes
writes one for a recipe seasoned with salt and pepper alone, and the cook
then looks for spices the recipe never uses. The check covers spices,
herbs, garlic and ginger, the flavors a headnote most often claims, and
skips a clause with a negation, such as "no garlic needed".

A false rejection drops a good recipe, because a feed's first page
rewrites a rejected slot only when no slot kept a recipe. So the check
names only words whose meaning is clear: "spicy", which describes heat a
chile or hot sauce can bring, is not a claim, and basil is not checked,
because "basil pesto" names a herb that the pesto holds.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping

from app.ai.agents.models import Recipe

# Each word the text may name, mapped to other words an ingredient's name
# may hold to supply it. The word itself always supplies it.
_SPICES: Mapping[str, tuple[str, ...]] = {
    "allspice": (),
    "cardamom": (),
    "cayenne": (),
    "chili flakes": ("chili", "chilli", "chile", "pepper flakes"),
    "chili powder": ("chili", "chilli", "chile"),
    "chipotle": (),
    "cinnamon": (),
    "coriander": ("cilantro",),
    "cumin": (),
    "curry powder": ("curry",),
    "fennel seeds": ("fennel",),
    "five-spice": (),
    "garam masala": ("masala",),
    "mustard seeds": (),
    "nutmeg": (),
    "paprika": (),
    "red pepper flakes": ("pepper flakes", "chili", "chilli"),
    "saffron": (),
    "star anise": ("anise",),
    "sumac": (),
    "turmeric": (),
    "za'atar": ("zaatar",),
}
_HERBS: Mapping[str, tuple[str, ...]] = {
    "bay leaves": ("bay leaf",),
    "cilantro": ("coriander",),
    "dill": (),
    "mint": (),
    "oregano": (),
    "parsley": (),
    "rosemary": (),
    "sage": (),
    "tarragon": (),
    "thyme": (),
}
_AROMATICS: Mapping[str, tuple[str, ...]] = {"garlic": (), "ginger": ()}
_OTHER_HERBS = ("basil", "chive", "lemongrass", "scallion", "pesto")
_GENERIC_CLAIMS: Mapping[str, tuple[str, tuple[str, ...]]] = {
    "spices": (
        r"spic(?:e|es|ed)",
        ("spice", "seasoning", *(w for k, v in _SPICES.items() for w in (k, *v))),
    ),
    "herbs": (
        r"herb(?:s|y|ed)?",
        (
            "herb",
            "seasoning",
            *_OTHER_HERBS,
            *(w for k, v in _HERBS.items() for w in (k, *v)),
        ),
    ),
}
_CLAUSE_BREAK = re.compile(r"[,.;:!?()\n]")
# Mirrors the negation in ``dish.py``, so "garlic-free" is no garlic claim.
_NEGATION = re.compile(
    r"\b(?:no|not|without|instead of|skip)\b|-free\b", flags=re.IGNORECASE
)


def _whole_word(word: str) -> re.Pattern[str]:
    """Return a pattern for ``word`` as a whole word, singular or plural."""
    stem = re.escape(word.removesuffix("s"))
    return re.compile(rf"\b{stem}(?:s|es)?\b", flags=re.IGNORECASE)


_Claim = tuple[str, re.Pattern[str], tuple[re.Pattern[str], ...]]
_CLAIMS: tuple[_Claim, ...] = (
    *(
        (word, _whole_word(word), tuple(map(_whole_word, (word, *others))))
        for table in (_SPICES, _HERBS, _AROMATICS)
        for word, others in table.items()
    ),
    *(
        (
            word,
            re.compile(rf"\b{pattern}\b", flags=re.IGNORECASE),
            tuple(map(_whole_word, backers)),
        )
        for word, (pattern, backers) in _GENERIC_CLAIMS.items()
    ),
)


def unlisted_flavors(recipe: Recipe) -> list[str]:
    """Return the seasonings the recipe's text names but no ingredient supplies.

    The title, headnote and step instructions are read. A seasoning counts
    as supplied when some ingredient's name holds its word, or a word that
    supplies it, as a whole word, such as "ground cumin" for cumin or
    "cilantro" for coriander. "Spices" and "spiced" need a listed spice,
    and "herbs" a listed herb, pesto or seasoning blend, so salt and pepper
    alone never back them.

    Returns:
        The words as the check names them, such as "cumin" or "spices", in
        the order the check lists them. Empty when every claim is backed.
    """
    names = [item.name for item in recipe.ingredients]
    clauses = [
        clause
        for text in _texts(recipe)
        for clause in _CLAUSE_BREAK.split(text)
        if not _NEGATION.search(clause)
    ]
    return [
        word
        for word, claim, backers in _CLAIMS
        if any(claim.search(clause) for clause in clauses)
        and not any(backer.search(name) for backer in backers for name in names)
    ]


def _texts(recipe: Recipe) -> Iterable[str]:
    yield recipe.title
    if recipe.headnote:
        yield recipe.headnote
    for step in recipe.steps:
        yield step.instruction
