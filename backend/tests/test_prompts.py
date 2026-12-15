"""Behavior tests for prompt loading and trace metadata."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.ai.prompts.loader import PromptLoadError, load_prompt
from app.ai.prompts.tracing import build_trace_config


def test_load_prompt_reads_the_versioned_generate_recipes_prompt() -> None:
    prompt = load_prompt("generate_recipes")

    assert prompt.name == "generate_recipes"
    assert prompt.version == 12
    assert prompt.model == "gemini-3.6-flash"
    assert prompt.thinking == "minimal"
    assert "inventory" in prompt.system.lower()


def test_card_prompt_asks_for_the_card_and_every_ingredient_the_method_needs() -> None:
    system = load_prompt("generate_recipes").system

    for field in (
        "main_component",
        "headnote",
        "active_minutes",
        "total_minutes",
        "display_amount",
        "prep",
    ):
        assert field in system
    for steps_field in ("equipment", "doneness_cue", "phase:", "uses:"):
        assert steps_field not in system
    assert "realistic servings" in system
    assert "Write only the recipe's card" in system
    assert "list every ingredient that method needs" in system
    assert "order the method will first use them" in system


def test_steps_prompt_writes_only_the_planned_recipe() -> None:
    prompt = load_prompt("write_recipe_steps")
    system = prompt.system

    assert (prompt.version, prompt.thinking) == (1, "minimal")
    assert "Cook the recipe as planned" in system
    assert "never add a food, seasoning, fat, garnish, or condiment" in system
    assert "Do not change the dish, the servings, or the amounts" in system
    assert "feedback" in system


def test_steps_prompt_requires_observable_instruction_cues() -> None:
    system = load_prompt("write_recipe_steps").system.lower()

    assert "observable cue" in system
    assert "165°f" in system
    assert "145°f" in system
    assert "at least three" not in system
    assert "additional cues, not substitutes" in system
    assert "action heading" in system


def test_steps_prompt_teaches_cookbook_structure_without_step_numbers() -> None:
    system = load_prompt("write_recipe_steps").system

    for field in ("equipment", "phase", "doneness_cue", "minutes", "why", "uses"):
        assert field in system
    assert "Never number a step" in system
    assert "Step 1" not in system
    assert not any(
        line.strip().lower().startswith("step ") for line in system.splitlines()
    )


def test_steps_prompt_splits_steps_at_checkpoints_with_no_fixed_count() -> None:
    system = load_prompt("write_recipe_steps").system.lower()

    assert "ends at something they can check or hand off" in system
    assert "split any step that would need two doneness cues" in system
    assert "let each dish decide its own count" in system
    assert "never merge stages to keep a recipe short" in system
    assert "too crammed" in system


def test_steps_judge_prompt_checks_unlisted_foods_and_the_method() -> None:
    prompt = load_prompt("assess_recipe_steps")

    assert (prompt.version, prompt.thinking) == (1, "minimal")
    assert "may use only the recipe's ingredients" in prompt.system
    assert "kitchen_basics are always available" in prompt.system
    assert "The method is coherent when" in prompt.system


def test_load_prompt_rejects_a_prompt_without_a_version(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    (tmp_path / "broken.yaml").write_text(
        "name: broken\nmodel: gemini-3.6-flash\nsystem: test\n",
        encoding="utf-8",
    )

    from app.ai.prompts import loader

    monkeypatch.setattr(loader, "PROMPTS_DIR", tmp_path)

    with pytest.raises(PromptLoadError, match="version"):
        load_prompt("broken")


def test_load_prompt_rejects_multiple_runtime_versions(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    for version in (1, 2):
        (tmp_path / f"recipes_v{version}.yaml").write_text(
            "name: recipes\n"
            f"version: {version}\n"
            "model: gemini-3.6-flash\n"
            "system: test\n",
            encoding="utf-8",
        )

    from app.ai.prompts import loader

    monkeypatch.setattr(loader, "PROMPTS_DIR", tmp_path)

    with pytest.raises(PromptLoadError, match="multiple"):
        load_prompt("recipes")


def test_load_prompt_ignores_non_numeric_versioned_filenames(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    (tmp_path / "recipes_v1.yaml").write_text(
        "name: recipes\nversion: 1\nmodel: gemini-3.6-flash\nsystem: test\n",
        encoding="utf-8",
    )
    (tmp_path / "recipes_vdraft.yaml").write_text(
        "this is not a runtime prompt\n",
        encoding="utf-8",
    )

    from app.ai.prompts import loader

    monkeypatch.setattr(loader, "PROMPTS_DIR", tmp_path)

    prompt = load_prompt("recipes")

    assert prompt.version == 1


def test_trace_config_contains_prompt_and_request_metadata() -> None:
    prompt = load_prompt("generate_recipes")

    config = build_trace_config(prompt, request_id="request-123")

    assert set(config) == {"metadata"}
    assert config["metadata"] == {
        "prompt_name": "generate_recipes",
        "prompt_version": 12,
        "request_id": "request-123",
    }


def test_trace_config_rejects_an_empty_request_id() -> None:
    prompt = load_prompt("generate_recipes")

    with pytest.raises(ValueError, match="request_id"):
        build_trace_config(prompt, request_id=" ")


def test_meal_judge_prompt_is_a_minimal_thinking_checklist() -> None:
    prompt = load_prompt("assess_meals")

    assert prompt.version == 7
    assert "Its steps are written and checked later" in prompt.system
    assert "whether one recipe is the requested_dish" in prompt.system
    assert prompt.thinking == "minimal"
    assert "reasoning fields before the yes/no fields" in prompt.system
    assert "kitchen_basics are always available" in prompt.system


def test_generate_prompt_allows_a_snack_or_dessert_only_when_asked() -> None:
    system = load_prompt("generate_recipes").system.lower()

    assert "a real snack or a real dessert only when the cook asks for one" in system
    assert "a meal has a main component" in system
    assert "a mix of two vegetables is not a meal" in system
    assert "celery with peanut butter" in system
    assert "never pass off a side dish, a snack, or a dessert as a meal" in system


def test_meal_judge_asks_whether_people_would_eat_it_on_its_own() -> None:
    system = load_prompt("assess_meals").system.lower()

    assert "would most people eat this on its own as the requested_dish" in system
    assert "a garnish plate" in system
    assert "is not a meal" in system


def test_generator_and_judge_share_one_definition_of_a_meal() -> None:
    meal = (
        "a main component, either a protein such as meat, fish, eggs, tofu, "
        "beans, or cheese, or a substantial dish such as pasta, a stew, a soup "
        "with body, or a grain or rice bowl, and enough food for a full plate "
        "per serving"
    )
    snack = (
        "celery with peanut butter, apple slices with cheese, or hummus with crackers"
    )

    dessert = "a fruit crumble, rice pudding, or yogurt with berries and honey"

    for name in ("generate_recipes", "assess_meals"):
        system = load_prompt(name).system
        assert meal in system, name
        assert snack in system, name
        assert dessert in system, name
