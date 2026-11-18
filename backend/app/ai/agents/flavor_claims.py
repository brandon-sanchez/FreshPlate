"""Find seasonings a recipe's text names that its ingredient list lacks.

A headnote such as "toasting the warm spices unlocks their aromas" promises
flavor that only the ingredient list can supply. The model sometimes
writes one for a recipe seasoned with salt and pepper alone, and the cook
then looks for spices the recipe never uses. The check covers seasonings,
herbs, garlic and ginger, the flavors a headnote most often claims, and
skips a clause with a negation, such as "no garlic needed".
"""

from __future__ import annotations

import re
from collections.abc import Iterable

from app.ai.agents.models import Recipe

# Each entry is the word the text may name and the word an ingredient's name
# must contain to supply it. A spice may also back the generic word "spices".
_SPICES = (
    ("allspice", "allspice"),
    ("cardamom", "cardamom"),
    ("cayenne", "cayenne"),
    ("chili flakes", "chil"),
    ("chili powder", "chil"),
    ("chilli flakes", "chil"),
    ("chipotle", "chipotle"),
    ("cinnamon", "cinnamon"),
    ("coriander", "coriander"),
    ("cumin", "cumin"),
    ("curry paste", "curry"),
    ("curry powder", "curry"),
    ("fennel seeds", "fennel"),
    ("five-spice", "five-spice"),
    ("garam masala", "masala"),
    ("mustard seeds", "mustard"),
    ("nutmeg", "nutmeg"),
    ("paprika", "paprika"),
    ("red pepper flakes", "pepper flakes"),
    ("saffron", "saffron"),
    ("star anise", "anise"),
    ("sumac", "sumac"),
    ("turmeric", "turmeric"),
    ("za'atar", "za"),
)
_HERBS = (
    ("bay leaves", "bay"),
    ("cilantro", "cilantro"),
    ("dill", "dill"),
    ("mint", "mint"),
    ("oregano", "oregano"),
    ("parsley", "parsley"),
    ("rosemary", "rosemary"),
    ("sage", "sage"),
    ("tarragon", "tarragon"),
    ("thyme", "thyme"),
)
_AROMATICS = (("garlic", "garlic"), ("ginger", "ginger"))
_SPICE_TOKENS = ("spice", "seasoning", *(token for _, token in _SPICES))
# Basil is left out of the herbs: "basil pesto" names a herb the pesto holds.
_HERB_TOKENS = ("herb", "pesto", *(token for _, token in _HERBS))
_CLAUSE_BREAK = re.compile(r"[,.;:!?()\n]")
_NEGATION = re.compile(r"\b(?:no|not|without|instead of|skip)\b", re.IGNORECASE)


def _claim(
    word: str, pattern: str, tokens: tuple[str, ...]
) -> tuple[str, re.Pattern[str], tuple[str, ...]]:
    return word, re.compile(rf"\b{pattern}\b", re.IGNORECASE), tokens


_CLAIMS = (
    *(
        _claim(word, rf"{re.escape(word.removesuffix('s'))}s?", (token,))
        for word, token in (*_SPICES, *_HERBS, *_AROMATICS)
    ),
    _claim("spices", r"spic(?:e|es|ed|y)", _SPICE_TOKENS),
    _claim("herbs", r"herb(?:s|y|ed)?", _HERB_TOKENS),
)


def unlisted_flavors(recipe: Recipe) -> list[str]:
    """Return the seasonings the recipe's text names but no ingredient supplies.

    The title, headnote and step instructions are read. A seasoning counts
    as supplied when some ingredient's name contains its word, such as
    "ground cumin" for cumin. "Spices", "spiced" and "spicy" need a listed
    spice, and "herbs" a listed herb or a pesto, so salt and pepper alone
    never back them.

    Returns:
        The words as the check names them, such as "cumin" or "spices", in
        the order the check lists them. Empty when every claim is backed.
    """
    names = " | ".join(item.name.casefold() for item in recipe.ingredients)
    clauses = [
        clause
        for text in _texts(recipe)
        for clause in _CLAUSE_BREAK.split(text)
        if not _NEGATION.search(clause)
    ]
    return [
        word
        for word, pattern, tokens in _CLAIMS
        if not any(token in names for token in tokens)
        and any(pattern.search(clause) for clause in clauses)
    ]


def _texts(recipe: Recipe) -> Iterable[str]:
    yield recipe.title
    if recipe.headnote:
        yield recipe.headnote
    for step in recipe.steps:
        yield step.instruction
