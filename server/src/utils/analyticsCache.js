export const createAnalyticsCache = () => {
  const store = new Map();

  return {
    get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      if (Date.now() > entry.expiresAt) {
        store.delete(key);
        return null;
      }
      return entry.value;
    },
    set(key, value, ttlMs = 30000) {
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
    },
    invalidate() {
      store.clear();
    },
  };
};

export const analyticsCache = createAnalyticsCache();
