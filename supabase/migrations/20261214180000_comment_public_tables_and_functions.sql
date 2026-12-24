-- Adds COMMENT ON for every public table, view and client-callable function that
-- had none, so the generated API docs describe each one. Comments only; no schema change.

COMMENT ON TABLE public.profiles IS
    'One row per signed-up user: the display name and avatar the app shows. Created by handle_new_user().';
COMMENT ON TABLE public.households IS
    'A shared kitchen. Foods, lots, saved recipes and cook history belong to a household, not a user.';
COMMENT ON TABLE public.household_members IS
    'Which users belong to which household, and each member''s role (owner or member). RLS checks membership here.';
COMMENT ON TABLE public.demo_households IS
    'Households designated as demo kitchens, which reset_demo_household() may wipe and reseed. Service role only.';
COMMENT ON TABLE public.food_categories IS
    'Global list of food categories with their default shelf lives and icon names.

fridge_days, freezer_days and pantry_days are days until expiry when stored there; NULL means that storage is not
recommended and the app warns instead of suggesting a date. default_shelf_life_days is one storage-independent default.';
COMMENT ON TABLE public.food_profiles IS
    'Global reference facts about a generic food: density and grams per unit, which convert amounts, and calories per 100 g.

Service role writes only.';
COMMENT ON TABLE public.foods IS
    'A food a household stocks, such as "Milk". Its stock base sets the unit every lot amount uses.

Clients archive a food instead of deleting it, so its lots and cook history keep resolving. Rows are deleted only with
their household or by reset_demo_household().';
COMMENT ON TABLE public.food_units IS
    'Household-specific unit conversions for a food: how many stock-base units one unit_key holds.';
COMMENT ON TABLE public.lots IS
    'One physical batch of a food, with its remaining quantity in the food''s stock base, location and expiry.';
COMMENT ON TABLE public.recipe_embeddings IS
    'The RAG recipe corpus: one Food.com recipe with its 768-dimension Gemini embedding. Read-only to API roles.';
COMMENT ON TABLE public.recipe_feed_sessions IS
    'A user''s recipe feed generation session: the inventory and preferences snapshot it generates from. Expires after 2 hours.';
COMMENT ON TABLE public.recipe_feed_items IS
    'One generated recipe card in a feed session, at its position in the feed.';
COMMENT ON TABLE public.saved_recipes IS
    'A recipe a household saved, stored as a full snapshot so it survives its feed session expiring.';

COMMENT ON VIEW public.food_stock IS
    'Per-food stock for every unarchived food, summed from its undepleted lots in the food''s stock base.

available counts unexpired and undated lots, and expired_quantity counts expired ones. SECURITY INVOKER, so RLS on foods and lots
limits rows to the caller''s households.';

COMMENT ON FUNCTION public.update_updated_at() IS
    'Trigger function that sets updated_at to now() on each updated row. Not called directly.';
COMMENT ON FUNCTION public.handle_new_user() IS
    'Trigger function on auth.users insert that creates the profile, a default household and an owner membership.

SECURITY DEFINER, because it writes tables the new user cannot yet access. Not called directly.';
COMMENT ON FUNCTION public.food_name_key(TEXT) IS
    'Returns the duplicate-detection key for a food name: lowercased, trimmed, inner whitespace collapsed.

Immutable; foods.name_key is generated from it, so "Milk" and " milk " are one food.';
COMMENT ON FUNCTION public.match_recipe_embeddings(extensions.vector, DOUBLE PRECISION, INTEGER) IS
    'Returns up to match_count corpus recipes whose cosine similarity to query_embedding is at least match_threshold.

Results are ordered most similar first. Raises 22023 when query_embedding is null, match_threshold is outside
-1 to 1, or match_count is outside 1 to 200. SECURITY INVOKER; callable by anon, authenticated and service_role.';
