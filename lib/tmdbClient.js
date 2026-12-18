const fs = require("fs");
const path = require("path");

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 2000;
const CACHE_DIR = path.join(__dirname, "..", ".cache");
const CACHE_FILE = path.join(CACHE_DIR, "tmdb-cache.json");

class TmdbError extends Error {
  constructor(message, status = 502, code = "TMDB_ERROR") {
    super(message);
    this.name = "TmdbError";
    this.status = status;
    this.code = code;
  }
}

class TmdbClient {
  constructor(apiKey) {
    this.apiKey = (apiKey || "").trim();
    this.cache = new Map();
    this.saveTimer = null;
    this.loadCacheFromDisk();
  }

  hasValidKeyFormat() {
    return (
      Boolean(this.apiKey) &&
      this.apiKey !== "your_tmdb_api_key_here" &&
      this.apiKey.length >= 16
    );
  }

  loadCacheFromDisk() {
    try {
      if (!fs.existsSync(CACHE_FILE)) return;
      const raw = fs.readFileSync(CACHE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const [key, entry] of Object.entries(parsed)) {
          if (entry && typeof entry.timestamp === "number" && "data" in entry) {
            this.cache.set(key, entry);
          }
        }
      }
    } catch (err) {
      console.warn("Could not load TMDB cache from disk:", err.message);
    }
  }

  scheduleDiskSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        const serialized = JSON.stringify(Object.fromEntries(this.cache.entries()));
        fs.writeFileSync(CACHE_FILE, serialized, { encoding: "utf8", mode: 0o600 });
      } catch (err) {
        console.warn("Could not persist TMDB cache:", err.message);
      }
    }, 300);
  }

  setCacheEntry(key, data) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { data, timestamp: Date.now() });
    this.scheduleDiskSave();
  }

  redactSecret(text) {
    if (typeof text !== "string") return "Unknown error";
    let safe = text.replace(/api_key=[^&\s]+/gi, "api_key=[REDACTED]");
    if (this.apiKey) {
      safe = safe.split(this.apiKey).join("[REDACTED]");
    }
    return safe;
  }

  buildCacheKey(endpoint, params = {}) {
    const normalized = Object.keys(params)
      .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== "")
      .sort()
      .map((k) => `${k}=${params[k]}`)
      .join("&");
    return normalized ? `${endpoint}?${normalized}` : endpoint;
  }

  /**
   * Fetch from TMDB with a 24-hour cache and stale-cache fallback on failure.
   */
  async fetchJson(endpoint, params = {}) {
    const cacheKey = this.buildCacheKey(endpoint, params);
    const cachedEntry = this.cache.get(cacheKey);
    const now = Date.now();

    if (cachedEntry && now - cachedEntry.timestamp < CACHE_TTL_MS) {
      return {
        data: cachedEntry.data,
        cached: true,
        stale: false,
        cachedAt: cachedEntry.timestamp,
      };
    }

    if (!this.hasValidKeyFormat()) {
      if (cachedEntry) {
        return {
          data: cachedEntry.data,
          cached: true,
          stale: true,
          cachedAt: cachedEntry.timestamp,
          warning: "TMDB API key is missing or not configured. Showing cached data.",
        };
      }
      throw new TmdbError(
        "TMDB API key is missing. Add TMDB_API_KEY to your .env file and restart the server.",
        503,
        "MISSING_API_KEY"
      );
    }

    const url = new URL(`${TMDB_BASE_URL}${endpoint}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }

    const headers = { Accept: "application/json" };
    // Support both v4 Bearer tokens (JWT format) and v3 API keys.
    if (this.apiKey.includes(".")) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    } else {
      url.searchParams.set("api_key", this.apiKey);
    }

    try {
      const response = await fetch(url.toString(), {
        headers,
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        let detail = `TMDB responded with HTTP ${response.status}`;
        try {
          const errBody = await response.json();
          if (errBody && errBody.status_message) {
            detail = errBody.status_message;
          }
        } catch {
          // Ignore non-JSON error body
        }

        if (response.status === 401) {
          throw new TmdbError(
            `Invalid TMDB API key: ${detail}`,
            401,
            "INVALID_API_KEY"
          );
        }
        if (response.status === 429) {
          throw new TmdbError(
            "TMDB rate limit reached. Please wait a moment and try again.",
            429,
            "RATE_LIMITED"
          );
        }
        throw new TmdbError(detail, response.status, "TMDB_HTTP_ERROR");
      }

      const data = await response.json();
      this.setCacheEntry(cacheKey, data);

      return {
        data,
        cached: false,
        stale: false,
        cachedAt: Date.now(),
      };
    } catch (err) {
      const safeMessage = this.redactSecret(err.message);
      if (cachedEntry) {
        return {
          data: cachedEntry.data,
          cached: true,
          stale: true,
          cachedAt: cachedEntry.timestamp,
          warning: `TMDB could not be reached (${safeMessage}). Showing cached data instead.`,
        };
      }
      if (err instanceof TmdbError) {
        throw new TmdbError(safeMessage, err.status, err.code);
      }
      throw new TmdbError(
        `Could not connect to TMDB: ${safeMessage}`,
        502,
        "NETWORK_ERROR"
      );
    }
  }
}

module.exports = { TmdbClient, TmdbError, CACHE_TTL_MS };
