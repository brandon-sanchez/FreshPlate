-- Migration: seed_kitchen_basic_groups
--
-- Gives every household a starting list of spices and staples in five groups.
-- A household that already has a list keeps what it ticked and gets the rest
-- unticked. Every basic is in a group, and only arrange_kitchen_basics adds,
-- moves or removes one.

DROP FUNCTION public.default_kitchen_basics();

CREATE FUNCTION public.default_kitchen_basics()
RETURNS TABLE (
    group_name TEXT, group_position INTEGER, name TEXT, "position" INTEGER, on_hand BOOLEAN
)
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT g.name, g.position, b.name, (b.ordinality - 1)::integer, g.on_hand
    FROM (VALUES
        (0, 'Everyday spices', false, ARRAY[
            'Garlic powder', 'Cumin', 'Paprika', 'Onion powder', 'Chili powder',
            'Red pepper flakes', 'Cayenne', 'Smoked paprika']),
        (1, 'Dried herbs', false, ARRAY[
            'Oregano', 'Thyme', 'Bay leaves', 'Dried basil', 'Rosemary', 'Dried parsley',
            'Italian seasoning']),
        (2, 'Sauces and staples', false, ARRAY[
            'Soy sauce', 'Vinegar', 'Worcestershire', 'Dijon mustard', 'Honey', 'Sugar',
            'Flour', 'Cornstarch']),
        (3, 'Warm spices', false, ARRAY['Cinnamon', 'Nutmeg', 'Ground ginger', 'Allspice']),
        (4, 'Always on hand', true, ARRAY[
            'Salt', 'Black pepper', 'Neutral oil', 'Olive oil', 'Water'])
    ) AS g (position, name, on_hand, basics),
        unnest(g.basics) WITH ORDINALITY AS b (name, ordinality)
$$;

COMMENT ON FUNCTION public.default_kitchen_basics() IS
    'Returns the kitchen basics every household starts with, one row each, with the group each is in and whether it starts on hand. Positions count from 0. Internal; no client role may call it.';

CREATE OR REPLACE FUNCTION public.seed_kitchen_basics()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    WITH seeded AS (
        INSERT INTO public.kitchen_basic_groups (household_id, name, position)
        SELECT DISTINCT NEW.id, d.group_name, d.group_position
        FROM public.default_kitchen_basics() d
        RETURNING id, name
    )
    INSERT INTO public.kitchen_basics (household_id, group_id, name, on_hand, position)
    SELECT NEW.id, seeded.id, d.name, d.on_hand, d.position
    FROM public.default_kitchen_basics() d
    JOIN seeded ON seeded.name = d.group_name;
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.seed_kitchen_basics() IS
    'Gives a new household the groups and kitchen basics from default_kitchen_basics(). Trigger function on households; SECURITY DEFINER, and no client role may call it.';

CREATE OR REPLACE FUNCTION public.limit_kitchen_basics()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_listed INTEGER;
    v_on_hand INTEGER;
BEGIN
    -- Under READ COMMITTED the count sees every tick committed before this
    -- lock was granted, so two phones can't both take the last place.
    PERFORM pg_advisory_xact_lock(hashtextextended('kitchen_basics:' || NEW.household_id, 0));
    SELECT count(*), count(*) FILTER (WHERE b.on_hand) INTO v_listed, v_on_hand
    FROM public.kitchen_basics b
    WHERE b.household_id = NEW.household_id;
    IF v_listed > 200 OR (NEW.on_hand AND v_on_hand > 60) THEN
        RAISE EXCEPTION 'KITCHEN_BASICS_FULL' USING ERRCODE = 'check_violation',
            HINT = 'A household lists at most 200 kitchen basics and has at most 60 on hand.';
    END IF;
    RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.limit_kitchen_basics() IS
    'Raises KITCHEN_BASICS_FULL when a household lists more than 200 kitchen basics or has more than 60 on hand. The on-hand limit keeps the recipe prompt, which names each one, small. Trigger function; no client role may call it.';

DO $$
DECLARE
    v_end_of_group CONSTANT INTEGER := 200;
BEGIN
    LOCK TABLE public.households, public.kitchen_basic_groups, public.kitchen_basics
        IN SHARE ROW EXCLUSIVE MODE;

    INSERT INTO public.kitchen_basic_groups (household_id, name, position)
    SELECT missing.household_id, missing.name, missing.next_position + missing.place - 1
    FROM (
        SELECT h.id AS household_id, starting.name, own.next_position, own.groups,
            row_number() OVER (PARTITION BY h.id ORDER BY starting.position) AS place
        FROM public.households h
        CROSS JOIN (
            SELECT DISTINCT d.group_name AS name, d.group_position AS position
            FROM public.default_kitchen_basics() d
            UNION ALL
            SELECT 'Other', 5
        ) starting
        CROSS JOIN LATERAL (
            SELECT count(*) AS groups, coalesce(max(g.position) + 1, 0) AS next_position
            FROM public.kitchen_basic_groups g
            WHERE g.household_id = h.id
        ) own
        WHERE NOT EXISTS (
            SELECT 1 FROM public.kitchen_basic_groups g
            WHERE g.household_id = h.id AND g.name_key = public.food_name_key(starting.name)
        ) AND (starting.name <> 'Other' OR EXISTS (
            SELECT 1 FROM public.kitchen_basics b
            WHERE b.household_id = h.id AND b.group_id IS NULL AND b.name_key NOT IN (
                SELECT public.food_name_key(d.name) FROM public.default_kitchen_basics() d)
        ))
    ) missing
    WHERE missing.groups + missing.place <= 30;

    UPDATE public.kitchen_basics b
    SET group_id = g.id, position = v_end_of_group + d.position
    FROM public.default_kitchen_basics() d
    JOIN public.kitchen_basic_groups g ON g.name_key = public.food_name_key(d.group_name)
    WHERE b.group_id IS NULL AND b.household_id = g.household_id
      AND b.name_key = public.food_name_key(d.name);

    UPDATE public.kitchen_basics b
    SET position = v_end_of_group, group_id = (
        SELECT g.id FROM public.kitchen_basic_groups g
        WHERE g.household_id = b.household_id
        ORDER BY g.name_key = 'other' DESC, g.position DESC
        LIMIT 1)
    WHERE b.group_id IS NULL;

    INSERT INTO public.kitchen_basics (household_id, group_id, name, on_hand, position)
    SELECT missing.household_id, missing.group_id, missing.name, false, missing.position
    FROM (
        SELECT g.household_id, g.id AS group_id, d.name, v_end_of_group + d.position AS position,
            row_number() OVER (
                PARTITION BY g.household_id ORDER BY d.group_position, d.position) AS place
        FROM public.kitchen_basic_groups g
        JOIN public.default_kitchen_basics() d
            ON public.food_name_key(d.group_name) = g.name_key
        WHERE NOT EXISTS (
            SELECT 1 FROM public.kitchen_basics b
            WHERE b.household_id = g.household_id AND b.name_key = public.food_name_key(d.name))
    ) missing
    WHERE missing.place + (
        SELECT count(*) FROM public.kitchen_basics b
        WHERE b.household_id = missing.household_id) <= 200;

    UPDATE public.kitchen_basics b
    SET position = placed.position
    FROM (
        SELECT p.id, (row_number() OVER (
            PARTITION BY p.group_id ORDER BY p.position, p.created_at, p.name))::integer - 1
            AS position
        FROM public.kitchen_basics p
    ) placed
    WHERE b.id = placed.id AND b.position <> placed.position;

    UPDATE public.households SET kitchen_basics_revision = kitchen_basics_revision + 1;

    ALTER TABLE public.kitchen_basics ALTER COLUMN group_id SET NOT NULL;
END;
$$;

COMMENT ON COLUMN public.kitchen_basics.group_id IS
    'The group the basic is listed in, always one of the same household.';

REVOKE INSERT, DELETE ON public.kitchen_basics FROM authenticated;
DROP POLICY "Household members can add kitchen basics" ON public.kitchen_basics;
DROP POLICY "Household members can remove kitchen basics" ON public.kitchen_basics;

REVOKE ALL ON FUNCTION public.default_kitchen_basics() FROM PUBLIC, anon, authenticated;
