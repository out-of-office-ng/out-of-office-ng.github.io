// Order storage interface: { get(key) -> value | null, put(key, value), list(prefix) -> keys }.
// The real store is an open decision (KV, D1 or Supabase). The Worker entry
// takes it from the env.ORDERS binding and refuses to run without one.
// createMemoryStore is for tests only: it is not durable and not atomic.
export function createMemoryStore() {
  const items = new Map();
  return {
    async get(key) {
      return items.has(key) ? structuredClone(items.get(key)) : null;
    },
    async put(key, value) {
      items.set(key, structuredClone(value));
    },
    async list(prefix = '') {
      return [...items.keys()].filter((k) => k.startsWith(prefix));
    }
  };
}
