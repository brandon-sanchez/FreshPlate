import { answer } from "./backend";
import { motion, openRoute, scheme } from "./options";
import { DEMO_HOSTS, SESSION_KEY, session } from "./session";

/** Swaps the network, storage and system settings for made-up ones. */
function install() {
  const memory = new Map<string, string>([[SESSION_KEY, JSON.stringify(session)]]);
  const storage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, String(value)),
    removeItem: (key: string) => void memory.delete(key),
    clear: () => memory.clear(),
    key: (index: number) => [...memory.keys()][index] ?? null,
    get length() {
      return memory.size;
    },
  };
  Object.defineProperty(window, "localStorage", { configurable: true, value: storage });
  Object.defineProperty(navigator, "locks", { configurable: true, value: undefined });

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    return DEMO_HOSTS.includes(url.host) ? answer(request, url) : realFetch(input, init);
  };

  const forced: Record<string, boolean | undefined> = {
    "(prefers-color-scheme: dark)": scheme ? scheme === "dark" : undefined,
    "(prefers-color-scheme: light)": scheme ? scheme === "light" : undefined,
    "(prefers-reduced-motion: reduce)": motion ? motion === "reduce" : undefined,
  };
  const realMatchMedia = window.matchMedia.bind(window);
  window.matchMedia = (media) => {
    const list = realMatchMedia(media);
    const matches = forced[media];
    if (matches === undefined) return list;
    return new Proxy(list, {
      get(target, key) {
        if (key === "matches") return matches;
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  };

  if (openRoute) window.history.replaceState(null, "", openRoute);
}

if (typeof window !== "undefined") install();
