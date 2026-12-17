/** Short-lived doc cache (memory + sessionStorage) with inflight dedup. */

const TTL_MS = 90_000;
const PREFIX = "ftDoc.v1.";
const mem = new Map();
const inflight = new Map();

function isFresh(entry) {
  return entry && Date.now() - entry.at < TTL_MS;
}

export function peekDocCache(key) {
  const hit = mem.get(key);
  if (isFresh(hit)) return hit.value;
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    if (!isFresh(parsed)) return undefined;
    mem.set(key, parsed);
    return parsed.value;
  } catch {
    return undefined;
  }
}

export function setDocCache(key, value) {
  const entry = { value, at: Date.now() };
  mem.set(key, entry);
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    /* quota */
  }
}

export function invalidateDocCache(key) {
  mem.delete(key);
  try {
    sessionStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

/** Return cached value immediately when fresh; otherwise load once (deduped). */
export async function loadDocCached(key, loader) {
  const cached = peekDocCache(key);
  if (cached !== undefined) return cached;
  if (!inflight.has(key)) {
    inflight.set(
      key,
      Promise.resolve()
        .then(loader)
        .then((value) => {
          setDocCache(key, value);
          return value;
        })
        .finally(() => inflight.delete(key))
    );
  }
  return inflight.get(key);
}

/** Stale-while-revalidate: return cache now, refresh in background. */
export function loadDocStale(key, loader, onUpdate) {
  const cached = peekDocCache(key);
  const refresh = () =>
    Promise.resolve()
      .then(loader)
      .then((value) => {
        setDocCache(key, value);
        onUpdate?.(value);
        return value;
      })
      .catch(() => cached);

  if (cached !== undefined) {
    refresh();
    return Promise.resolve(cached);
  }
  return loadDocCached(key, loader);
}
