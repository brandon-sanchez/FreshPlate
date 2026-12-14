-- Migration: add_delete_account
--
-- Adds delete_account, which the backend calls with the secret key when a
-- user deletes their account in the app. It removes the user's data and their
-- auth user in one transaction.

CREATE FUNCTION public.delete_account(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_households UUID[];
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'User id is required' USING ERRCODE = '22023';
    END IF;

    -- A new membership row takes a key-share lock on its household, so these
    -- row locks keep anyone from joining a household between the membership
    -- check below and the delete.
    SELECT array_agg(locked.id) INTO v_households
    FROM (
        SELECT h.id FROM public.households h
        WHERE h.id IN (
            SELECT hm.household_id FROM public.household_members hm
            WHERE hm.user_id = p_user_id)
        ORDER BY h.id
        FOR UPDATE
    ) locked;

    DELETE FROM public.households h
    WHERE h.id = ANY(v_households)
      AND NOT EXISTS (
          SELECT 1 FROM public.household_members other
          WHERE other.household_id = h.id AND other.user_id <> p_user_id);

    DELETE FROM public.cook_events WHERE user_id = p_user_id;

    DELETE FROM auth.users WHERE id = p_user_id;
END;
$$;

COMMENT ON FUNCTION public.delete_account(UUID) IS
$$Deletes a user's account and data permanently: households they alone belong to, their cooks, and their auth user.

p_user_id: the auth user to delete. A household that other members share
stays, without this user's membership, cooks or saved recipes. Generated images
stay, because they are a cache shared by every user. Calling it for a user that
no longer exists does nothing.

Errors: 22023 when p_user_id is null.

SECURITY DEFINER, because it deletes from auth.users. Only service_role may
execute it; the backend calls it for the user in the request's verified JWT.$$;

REVOKE ALL ON FUNCTION public.delete_account(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_account(UUID) TO service_role;
