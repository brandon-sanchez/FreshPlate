-- Adds the RPC that stores a feed recipe's steps after its card. A feed
-- recipe is stored as soon as its card passes review, and its steps are
-- written by a second model call that may finish in a later request.

CREATE FUNCTION public.set_recipe_feed_item_steps(
    p_user_id UUID, p_session_id UUID, p_recipe JSONB
) RETURNS TABLE (recipe JSONB)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    v_recipe_id UUID;
    v_stored JSONB;
BEGIN
    IF p_recipe IS NULL OR jsonb_typeof(p_recipe) <> 'object'
        OR p_recipe->>'recipe_id' IS NULL
        OR p_recipe->>'steps_status' IS NULL
        OR p_recipe->>'steps_status' NOT IN ('ready', 'failed') THEN
        RAISE EXCEPTION 'A recipe with a recipe_id and ready or failed steps is required'
            USING ERRCODE = '22023';
    END IF;
    v_recipe_id := (p_recipe->>'recipe_id')::UUID;
    SELECT i.recipe INTO v_stored
    FROM public.recipe_feed_items i
    JOIN public.recipe_feed_sessions s ON s.id = i.session_id
    WHERE i.id = v_recipe_id AND i.session_id = p_session_id
        AND i.user_id = p_user_id AND s.expires_at > now()
    FOR UPDATE OF i;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    IF COALESCE(v_stored->>'steps_status', 'ready') <> 'ready' THEN
        UPDATE public.recipe_feed_items i SET recipe = p_recipe
        WHERE i.id = v_recipe_id;
        v_stored := p_recipe;
    END IF;
    RETURN QUERY SELECT v_stored;
END;
$$;

REVOKE ALL ON FUNCTION public.set_recipe_feed_item_steps(UUID, UUID, JSONB)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_recipe_feed_item_steps(UUID, UUID, JSONB)
    TO service_role;

COMMENT ON FUNCTION public.set_recipe_feed_item_steps(UUID, UUID, JSONB) IS
    'Stores the outcome of writing a feed recipe''s steps, unless the stored recipe already has its steps.

p_recipe is the whole recipe with its recipe_id and a steps_status of ready or failed; it replaces the stored recipe whose steps_status is pending or failed. A stored recipe whose steps are ready is left as it is, so the first ready write wins and a retry or a concurrent write changes nothing. Returns one row holding the recipe as stored after the call, or no row when the session or recipe does not exist, belongs to another user or the session has expired. Raises 22023 when p_recipe is not an object, has no recipe_id, or has a steps_status other than ready or failed. SECURITY INVOKER; only the backend''s service role may execute it.';
