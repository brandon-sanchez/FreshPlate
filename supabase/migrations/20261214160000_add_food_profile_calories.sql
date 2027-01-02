-- Migration: add_food_profile_calories
--
-- Adds calories per 100 g to shared food profiles, so a cook's calories can be
-- computed from the amounts it used. USDA calories (filled by the seed that
-- follows) sit beside language-model estimates for foods USDA does not cover,
-- and every value says which kind it is. Each profile's calories are estimated
-- at most once, separately from its unit facts, because profiles estimated
-- before this migration were never asked for calories.

ALTER TABLE public.food_profiles
    ADD COLUMN kcal_per_100g NUMERIC
        CHECK (kcal_per_100g >= 0 AND kcal_per_100g <= 1000),
    ADD COLUMN estimated_kcal_per_100g NUMERIC
        CHECK (estimated_kcal_per_100g >= 0 AND estimated_kcal_per_100g <= 1000),
    ADD COLUMN kcal_estimated_at TIMESTAMPTZ,
    ADD COLUMN kcal_estimated_by TEXT,
    ADD CONSTRAINT food_profiles_kcal_estimate_provenance
        CHECK ((kcal_estimated_at IS NULL) = (kcal_estimated_by IS NULL)),
    ADD CONSTRAINT food_profiles_kcal_estimate_needs_estimated_at
        CHECK (kcal_estimated_at IS NOT NULL OR estimated_kcal_per_100g IS NULL);

COMMENT ON COLUMN public.food_profiles.kcal_per_100g IS
    'Sourced kilocalories per 100 g, from USDA FoodData Central for usda profiles. '
    'Zero for foods with no energy, such as salt or water; null when unknown.';
COMMENT ON COLUMN public.food_profiles.estimated_kcal_per_100g IS
    'Language-model estimate of kilocalories per 100 g. Used only when kcal_per_100g is null.';
COMMENT ON COLUMN public.food_profiles.kcal_estimated_at IS
    'When a language model was asked for this profile''s calories. Set even when it '
    'returned none, so each profile is asked only once. Null means never asked.';
COMMENT ON COLUMN public.food_profiles.kcal_estimated_by IS
    'Model id that produced estimated_kcal_per_100g. Set exactly when kcal_estimated_at is set.';

CREATE OR REPLACE VIEW public.food_facts WITH (security_invoker = true) AS
SELECT
    f.id, f.household_id, f.name, f.name_key, f.stock_base, f.each_label,
    f.grams_per_each, f.ml_per_each, f.g_per_ml, f.whole_units_only, f.archived_at,
    resolved.profile_key,
    coalesce(p.g_per_ml, p.estimated_g_per_ml) AS profile_g_per_ml,
    p.estimated_unit_grams || p.unit_grams AS profile_unit_grams,
    p.source AS profile_source,
    coalesce(u.household_units, '{}') AS household_units,
    p.estimated_at AS profile_estimated_at,
    coalesce(p.kcal_per_100g, p.estimated_kcal_per_100g) AS profile_kcal_per_100g,
    (p.kcal_per_100g IS NULL AND p.estimated_kcal_per_100g IS NOT NULL)
        AS profile_kcal_estimated,
    p.kcal_estimated_at AS profile_kcal_estimated_at
FROM public.foods f
LEFT JOIN public.food_profile_aliases a ON a.alias_key = f.name_key
CROSS JOIN LATERAL (
    SELECT coalesce(f.profile_key, a.profile_key) AS profile_key
) resolved
LEFT JOIN public.food_profiles p ON p.profile_key = resolved.profile_key
LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(fu.unit_key, fu.base_per_unit) AS household_units
    FROM public.food_units fu
    WHERE fu.food_id = f.id
) u ON true;

COMMENT ON COLUMN public.food_facts.profile_kcal_per_100g IS
    'The profile''s kilocalories per 100 g, sourced when known, else estimated; null '
    'when the profile has neither or the food has no profile.';
COMMENT ON COLUMN public.food_facts.profile_kcal_estimated IS
    'True when profile_kcal_per_100g is a language-model estimate; null when the food '
    'has no profile.';
COMMENT ON COLUMN public.food_facts.profile_kcal_estimated_at IS
    'When the profile''s calories were estimated; null when never asked or when the '
    'food has no profile.';

DROP FUNCTION public.save_food_profile_estimate(UUID, TEXT, NUMERIC, JSONB, TEXT);

CREATE FUNCTION public.save_food_profile_estimate(
    p_food_id UUID,
    p_profile_name TEXT,
    p_g_per_ml NUMERIC,
    p_unit_grams JSONB,
    p_kcal_per_100g NUMERIC,
    p_estimated_by TEXT
) RETURNS TEXT
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_key TEXT := public.food_name_key(p_profile_name);
    v_name_key_at_read TEXT;
    v_resolved TEXT;
    v_created BOOLEAN;
    v_may_write_estimates BOOLEAN;
BEGIN
    SELECT ff.name_key, ff.profile_key
    INTO v_name_key_at_read, v_resolved
    FROM public.food_facts ff
    WHERE ff.id = p_food_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Food % does not exist', p_food_id USING ERRCODE = 'P0002';
    END IF;

    v_key := coalesce(
        (SELECT a.profile_key FROM public.food_profile_aliases a WHERE a.alias_key = v_key),
        v_key);

    INSERT INTO public.food_profiles (profile_key, source)
    VALUES (v_key, 'llm')
    ON CONFLICT (profile_key) DO NOTHING;
    v_created := FOUND;
    INSERT INTO public.food_profile_aliases (alias_key, profile_key)
    VALUES (v_key, v_key)
    ON CONFLICT (alias_key) DO NOTHING;

    -- First writer wins: a concurrent call waits on the row lock, re-checks
    -- the estimated-at column under READ COMMITTED and updates nothing.
    v_may_write_estimates := v_created OR v_resolved = v_key;
    IF v_may_write_estimates THEN
        UPDATE public.food_profiles
        SET estimated_g_per_ml = p_g_per_ml,
            estimated_unit_grams = coalesce(p_unit_grams, '{}'),
            estimated_at = now(),
            estimated_by = p_estimated_by
        WHERE profile_key = v_key AND estimated_at IS NULL;
        UPDATE public.food_profiles
        SET estimated_kcal_per_100g = p_kcal_per_100g,
            kcal_estimated_at = now(),
            kcal_estimated_by = p_estimated_by
        WHERE profile_key = v_key AND kcal_estimated_at IS NULL AND kcal_per_100g IS NULL;
    END IF;

    IF v_resolved IS NULL AND v_name_key_at_read <> v_key THEN
        UPDATE public.foods
        SET profile_key = v_key
        WHERE id = p_food_id AND name_key = v_name_key_at_read AND profile_key IS NULL;
    END IF;

    SELECT ff.profile_key INTO v_resolved FROM public.food_facts ff WHERE ff.id = p_food_id;
    RETURN v_resolved;
END;
$$;

COMMENT ON FUNCTION public.save_food_profile_estimate(UUID, TEXT, NUMERIC, JSONB, NUMERIC, TEXT) IS
$$Store a language-model estimate of a food's unit facts and calories on its shared profile.

p_profile_name is the profile the facts describe: the food's resolved profile key, or
a generic food name ("peanut butter") for a food with no profile. The name is
normalized with food_name_key and followed through food_profile_aliases; a name with
no profile creates one with source 'llm'. p_g_per_ml (grams per millilitre, nullable)
and p_unit_grams (unit word -> grams) are stored in the estimated_* columns only when
the profile's unit facts were never estimated. p_kcal_per_100g (kilocalories per
100 g, nullable) is stored only when the profile has no sourced calories and its
calories were never estimated. Each part is estimated once and the first writer wins.
Estimates are stored only on the profile the food already resolves to, or on a
profile this call created: an unmatched food that names an existing profile is linked
to it without changing its facts. A food with no profile is then pinned to the profile
when its own name differs; a food named exactly like the profile resolves through the
profile's self-alias. The food is pinned, not aliased, because aliases are readable by
every signed-in user and a household's own food name is household data. A food
renamed since it was read is not pinned.

Returns the profile key the food resolves to after the call, or null when the food was
renamed meanwhile to a name with no profile.

Raises P0002 when the food does not exist; 23514 when a fact is not a positive number,
calories are outside 0 to 1000, the name normalizes to an empty string, or
p_estimated_by is null; and 23502 when p_profile_name is null.

SECURITY INVOKER. Only the backend service role may execute it; the backend calls it
after asking Gemini for a food whose facts are missing.$$;

REVOKE ALL ON FUNCTION public.save_food_profile_estimate(UUID, TEXT, NUMERIC, JSONB, NUMERIC, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_food_profile_estimate(UUID, TEXT, NUMERIC, JSONB, NUMERIC, TEXT)
    TO service_role;
