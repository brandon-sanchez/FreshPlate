/** The made-up household. */
export const HOUSEHOLD_ID = "10000000-0000-4000-8000-000000000001";
/** The made-up user. */
export const USER_ID = "20000000-0000-4000-8000-000000000001";
/** Hosts answered inside the page. */
export const DEMO_HOSTS = ["demo.freshplate.invalid", "api.freshplate.invalid"];
/** Where Supabase keeps its session. */
export const SESSION_KEY = "sb-demo-auth-token";

const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "");
const expiresAt = 4102444800;

/** A made-up signed-in user. Nothing outside this page accepts the token. */
export const session = {
  access_token: `${part({ alg: "none", typ: "JWT" })}.${part({ sub: USER_ID, exp: expiresAt, role: "authenticated" })}.demo`,
  refresh_token: "demo",
  token_type: "bearer",
  expires_in: 86400,
  expires_at: expiresAt,
  user: {
    id: USER_ID,
    aud: "authenticated",
    role: "authenticated",
    email: "sam@example.com",
    app_metadata: {},
    user_metadata: { given_name: "Sam", full_name: "Sam Rivera" },
    created_at: "2026-01-01T00:00:00Z",
  },
};
