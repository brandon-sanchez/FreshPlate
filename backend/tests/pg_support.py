"""Disposable PostgreSQL helpers shared by the database contract tests.

The tests run only when ``FRESHPLATE_TEST_POSTGRES_DSN`` points at a local
cluster. Each module creates its own throwaway database with Supabase
stand-ins (roles, ``auth.uid()``, households) and the migrations it needs.
"""

# SQL fixture strings are intentionally kept readable at their database shape.
# ruff: noqa: E501

from __future__ import annotations

import json
import os
import subprocess
import time
from collections.abc import Iterator
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from uuid import uuid4

DSN = os.environ.get("FRESHPLATE_TEST_POSTGRES_DSN", "")
MIGRATIONS = Path(__file__).parents[2] / "supabase/migrations"
USER = "00000000-0000-0000-0000-000000000001"
OTHER = "00000000-0000-0000-0000-000000000002"
PSQL = ["psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-d"]


def q(value: object) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def lit(value: object) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "true" if value else "false"
    return q(value)


def session_prefix(role: str | None, user: str | None) -> str:
    prefix = f"SET ROLE {role};" if role else ""
    if user:
        prefix += f"SET request.jwt.claim.sub = {q(user)};"
    return prefix


class DB:
    def __init__(self, dsn: str):
        self.dsn = dsn

    def run(
        self, sql: str, *, role: str | None = None, user: str | None = None, check=True
    ):
        result = subprocess.run(
            [*PSQL, self.dsn],
            input=session_prefix(role, user) + sql,
            text=True,
            capture_output=True,
            timeout=15,
        )
        if check:
            assert result.returncode == 0, result.stderr
            return result.stdout.strip()
        return result

    def json(self, sql: str, **kwargs):
        out = self.run(sql, **kwargs)
        return json.loads(out) if out else None

    def apply(self, migrations: tuple[str, ...]) -> None:
        for migration in migrations:
            self.run((MIGRATIONS / migration).read_text())


FOODS_MIGRATIONS = (
    "20260329180000_create_inventory_tables.sql",
    "20260516224316_fix_household_members_rls.sql",
    "20260905071100_add_cook_deduction_rpc.sql",
    "20261107120000_add_foods_and_lots.sql",
)

UNGROUPED_BASICS_MIGRATIONS = (
    *FOODS_MIGRATIONS,
    "20260804220854_recipe_feed_sessions.sql",
    "20260805190000_recipe_feed_retrieval_cursor.sql",
    "20260905063603_secure_atomic_recipe_feed_refills.sql",
    "20261116140000_add_kitchen_basics.sql",
)
BASIC_GROUPS_MIGRATION = "20261223120000_add_kitchen_basic_groups.sql"
SEED_BASIC_GROUPS_MIGRATION = "20261223130000_seed_kitchen_basic_groups.sql"
KITCHEN_BASICS_MIGRATIONS = (
    *UNGROUPED_BASICS_MIGRATIONS,
    BASIC_GROUPS_MIGRATION,
    SEED_BASIC_GROUPS_MIGRATION,
)


_HOSTED_TABLES_NO_MIGRATION_CREATES = """
  CREATE TABLE public.profiles(id uuid primary key references auth.users(id) on delete cascade);
  CREATE TABLE public.households(
    id uuid primary key default gen_random_uuid(),
    created_by uuid references public.profiles(id) on delete set null,
    name text NOT NULL DEFAULT 'My Household',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
  CREATE POLICY "Authenticated users can create households" ON public.households
    FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
  CREATE POLICY "Creator can update household" ON public.households
    FOR UPDATE USING (created_by = auth.uid());
  CREATE TABLE public.household_members(
    household_id uuid references public.households(id) on delete cascade,
    user_id uuid references public.profiles(id) on delete cascade,
    role text NOT NULL DEFAULT 'member'
  );
  CREATE POLICY "Users can read own households" ON public.households
    FOR SELECT USING (id IN (
      SELECT household_id FROM public.household_members WHERE user_id = auth.uid()));
"""


def disposable_database(migrations: tuple[str, ...]) -> Iterator[DB]:
    """Yield a DB with Supabase stand-ins and ``migrations`` applied, then drop it."""
    parsed = urlsplit(DSN)
    assert parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    admin = DB(DSN)
    name = "freshplate_foods_lots_test_" + uuid4().hex
    admin.run("""
        DO $$ BEGIN
          IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
          IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
          IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
        END $$;
    """)
    admin.run(f"CREATE DATABASE {name}")
    db = DB(urlunsplit(parsed._replace(path="/" + name)))
    try:
        # Stand-ins for what Supabase provides, including its default grants of
        # every new public object to anon, authenticated and service_role.
        db.run(f"""
          ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
          ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
          ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
          GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
          CREATE EXTENSION pgcrypto;
          CREATE SCHEMA auth;
          CREATE TABLE auth.users(id uuid primary key);
          CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
          GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
          GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
          INSERT INTO auth.users VALUES ({q(USER)}), ({q(OTHER)});
        """)
        db.run(_HOSTED_TABLES_NO_MIGRATION_CREATES)
        db.run(f"INSERT INTO public.profiles VALUES ({q(USER)}), ({q(OTHER)});")
        db.apply(migrations)
        yield db
    finally:
        admin.run(f"DROP DATABASE {name} WITH (FORCE)")


def household(db: DB, member: str = USER) -> str:
    household_id = str(uuid4())
    db.run(
        f"INSERT INTO households VALUES ({q(household_id)}, {q(member)}); INSERT INTO household_members VALUES ({q(household_id)}, {q(member)});"
    )
    return household_id


def add_lot_sql(
    household_id, name, stock_base, quantity, location="fridge", **kwargs
) -> str:
    args = {
        "p_household_id": household_id,
        "p_name": name,
        "p_stock_base": stock_base,
        "p_quantity": quantity,
        "p_storage_location": location,
        **{f"p_{key}": value for key, value in kwargs.items()},
    }
    named = ", ".join(f"{key} => {lit(value)}" for key, value in args.items())
    return f"SELECT public.add_lot({named});"


def add_lot(
    db: DB,
    household_id,
    name,
    stock_base,
    quantity,
    location="fridge",
    *,
    user=USER,
    role="authenticated",
    check=True,
    **kwargs,
):
    sql = add_lot_sql(household_id, name, stock_base, quantity, location, **kwargs)
    if check:
        return db.json(sql, role=role, user=user)
    return db.run(sql, role=role, user=user, check=False)


@contextmanager
def holding(db: DB, sql: str, *, role=None, user=None) -> Iterator[None]:
    """Keep sql's locks in another session's open transaction, then commit it."""
    proc = subprocess.Popen(
        [*PSQL, db.dsn],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    try:
        proc.stdin.write(session_prefix(role, user) + f"BEGIN; {sql} SELECT 'holding';\n")
        proc.stdin.flush()
        while (line := proc.stdout.readline()) and line.strip() != "holding":
            pass
        assert line.strip() == "holding", proc.stderr.read()
        yield
        proc.stdin.write("COMMIT;\n")
    finally:
        proc.stdin.close()
        returncode = proc.wait(timeout=10)
    assert returncode == 0, proc.stderr.read()


def wait_until_blocked(db: DB, *actions: Future) -> None:
    """Return once every action has finished or is waiting on a lock."""
    deadline = time.monotonic() + 5
    waiting = "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
    while int(db.run(waiting)) < sum(not action.done() for action in actions):
        assert time.monotonic() < deadline, "an action neither finished nor waited"
        time.sleep(0.05)


def while_holding(db: DB, hold_sql: str, action, *, role=None, user=None):
    """Run action while another session holds hold_sql's locks in an open transaction.

    Commits the holder only after action is seen waiting on a lock, so every
    caller exercises real overlap, then returns action's result.
    """
    with ThreadPoolExecutor(max_workers=1) as pool:
        with holding(db, hold_sql, role=role, user=user):
            future = pool.submit(action)
            wait_until_blocked(db, future)
            assert not future.done(), "action never waited on the held lock"
        return future.result(timeout=10)
