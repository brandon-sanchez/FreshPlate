# Recipe feed

The Recipes tab generates recipe ideas grounded in what's in the household's kitchen. The user can generate straight from the fridge, add a short context, or answer a few questions first. Recipes appear as a vertical carousel of cards that refills as the user nears the end, and each card opens a preview and then the full recipe.

## Sub-features

- `feed-generate` makes a first batch from "Generate from my fridge".
- `feed-context` generates with typed context ("Occasion or recipe context").
- `feed-questions` goes through "Ask me questions first" (meal, cuisine vibe, diet goals, anything else) and then generates.
- `feed-carousel` moves between cards with swipes or "Next recipe" and "Previous recipe", and refills ("Finding more recipes").
- `feed-less-like-this` removes the card with "Less like this", along with the alike cards below it. Later batches avoid that style.
- `feed-more-like-this` keeps the alike cards below a card with "More like this", removes the rest below it, and loads a batch steered toward it under a "Finding a few more ideas" card. It costs one paid generation, photos included.
- `feed-preview` opens the ingredients preview from a card.
- `feed-detail` opens the full recipe ("View full recipe") with steps.
- `feed-empty` shows "Add some items to your inventory first" when the kitchen is empty.
- While recipes cook, switch to another tab: a round window with the chef sits above the tab bar on the right. It opens into "Your recipes are ready" (or "Couldn’t make your recipes"), and a tap goes to the recipes.
- `feed-error` shows the chef with an empty pan, "We couldn’t make your recipes", "Change answers" and "Try again".

## How to get to it (user POV)

- Tap the Recipes tab, then the "For you" segment.
- Type in Home's "What do you want to cook?" card, or tap a suggestion chip ("Something quick with chicken", "Use what's expiring", "Low effort dinner") to fill it, then tap the send arrow.
- Tap "Ask me instead" on Home.

## Driving it with the iOS simulator

Preconditions:

- Baseline preconditions from the index, with at least 5 inventory items so meals are possible.
- Know where the API log is, so the requests can be quoted. If `launch.sh` started the API, it's `api.log` in the run directory. If it reused one an earlier verify run started, `launch.sh` printed that run's log path. If it reused Brandon's server, the log is in his terminal: ask him for the lines, or cleanup and launch again so this run owns the API.
- One generation per run. Each one costs Gemini calls.

- **Open.** Tap the Recipes tab. "Let's find something to cook" with "Generate from my fridge" and "Ask me questions first" shows. `shot.sh feed-start`.
- **Generate.** Tap "Generate from my fridge". The fridge chef cooks under "Cooking up ideas", then the first card shows. Usually 8–15 s, and the budget is 30 s. `shot.sh feed-loading`, then `shot.sh feed-first-card`.
- **API proof.** `grep -E 'POST /api/recipes/sessions' <api log>` (the log found in the preconditions) shows `POST /api/recipes/sessions` (and `/sessions/<id>/pages` on refill) with `200`.
- **Grounding.** Every ingredient on the card's preview is in the inventory (compare with `db.py food_stock "household_id=eq.<id>&available=gt.0&select=name"`). Pantry staples are the only exception.
- **Carousel.** Swipe up on the card (start mid-screen) or tap "Next recipe". The next card centers. `shot.sh feed-next`.
- **Steer.** On a card, tap "More like this": the cards below that aren't alike slide out, the alike ones close up under it, and the "Finding a few more ideas" card holds the tail until the steered batch lands. `api.log` shows a `/sessions/<id>/pages` request. Tap "Less like this" on another card: it and the alike cards below slide out, and the list closes the gap. Record each with `record.sh`. Don't repeat More: each press is a paid generation.
- **Preview and detail.** Tap anywhere on the card outside its buttons (VoiceOver reads it as "<title>. N minutes, serves M"), then "View full recipe". Steps render with timing and doneness cues. `shot.sh feed-detail`. Close with "Close recipe details".
- **Home entry.** From Home, tap "Use what's expiring" to fill the text box, then tap the send arrow in the card (accessibility label "Generate recipes for this request"). The Recipes tab opens and generates with that text as the session context. Prove it with a second `POST /api/recipes/sessions` line only if this entry point is the one under test.

## Gotchas

- "Loading your fridge..." on this tab is the inventory query, not generation. If it hangs, Supabase is down (doctor).
- `RECIPE_FEED_UNAVAILABLE` in `api.log` means the backend is missing `SUPABASE_SECRET_KEY`.
- Refill happens near the end of the set ("Finding more recipes"). Swiping fast to the end triggers a second paid generation.
- Recipe photos come from the image cache and budget. A card with no photo is expected once the monthly image budget is spent.
