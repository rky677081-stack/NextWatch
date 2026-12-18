require("dotenv").config();
const path = require("path");
const express = require("express");
const { TmdbClient, TmdbError } = require("./lib/tmdbClient");

const app = express();
app.disable("x-powered-by");
const PORT = Number(process.env.PORT) || 4000;
const tmdb = new TmdbClient(process.env.TMDB_API_KEY);

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";
const TMDB_LOGO_BASE = "https://image.tmdb.org/t/p/w92";
const MAX_SUGGESTIONS = 6;
const DEFAULT_REGION = "IN";
const MAX_GENRES_PARAM = 20;
const MAX_EXCLUDE_PARAM = 500;
const MAX_SEARCH_QUERY_LEN = 120;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 90;
const rateLimitStore = new Map();

function securityHeadersMiddleware(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' https://image.tmdb.org data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join("; ")
  );
  next();
}

function apiRateLimiter(req, res, next) {
  const now = Date.now();
  const key = req.ip || req.socket?.remoteAddress || "unknown";
  const record = rateLimitStore.get(key);

  if (!record || now - record.windowStart >= RATE_LIMIT_WINDOW_MS) {
    if (rateLimitStore.size > 2000) {
      rateLimitStore.clear();
    }
    rateLimitStore.set(key, { windowStart: now, count: 1 });
    return next();
  }

  record.count += 1;
  if (record.count > RATE_LIMIT_MAX_REQUESTS) {
    return res.status(429).json({
      error: "Too many requests. Please wait a moment and try again.",
      code: "RATE_LIMITED",
    });
  }
  return next();
}

app.use(securityHeadersMiddleware);

const CATEGORIES = {
  movies: {
    key: "movies",
    label: "Movies",
    mediaType: "movie",
    discoverPath: "/discover/movie",
    genrePath: "/genre/movie/list",
    searchPath: "/search/movie",
    discoverParams: {
      include_adult: "false",
      sort_by: "popularity.desc",
    },
  },
  series: {
    key: "series",
    label: "Web Series",
    mediaType: "tv",
    discoverPath: "/discover/tv",
    genrePath: "/genre/tv/list",
    searchPath: "/search/tv",
    discoverParams: {
      include_adult: "false",
      sort_by: "popularity.desc",
    },
  },
  kdrama: {
    key: "kdrama",
    label: "K-Dramas",
    mediaType: "tv",
    discoverPath: "/discover/tv",
    genrePath: "/genre/tv/list",
    searchPath: "/search/tv",
    discoverParams: {
      include_adult: "false",
      sort_by: "popularity.desc",
      with_original_language: "ko",
    },
    requiredOriginalLanguage: "ko",
  },
  cdrama: {
    key: "cdrama",
    label: "C-Dramas",
    mediaType: "tv",
    discoverPath: "/discover/tv",
    genrePath: "/genre/tv/list",
    searchPath: "/search/tv",
    discoverParams: {
      include_adult: "false",
      sort_by: "popularity.desc",
      with_original_language: "zh",
    },
    requiredOriginalLanguage: "zh",
  },
};

function getCategory(key) {
  if (typeof key !== "string" || !Object.hasOwn(CATEGORIES, key)) {
    return null;
  }
  return CATEGORIES[key];
}

function parseIntList(raw, maxItems = 50) {
  if (!raw || typeof raw !== "string") return [];
  const parsed = Array.from(
    new Set(
      raw
        .split(",")
        .slice(0, maxItems * 2)
        .map((v) => Number.parseInt(v.trim(), 10))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );
  return parsed.slice(0, maxItems);
}

async function getGenreMap(category) {
  const res = await tmdb.fetchJson(category.genrePath, { language: "en-US" });
  const genres = Array.isArray(res.data?.genres) ? res.data.genres : [];
  const map = new Map(genres.map((g) => [g.id, g.name]));
  return {
    genres,
    map,
    warning: res.warning || null,
    stale: Boolean(res.stale),
  };
}

function parseRegion(raw) {
  if (typeof raw !== "string") return DEFAULT_REGION;
  const trimmed = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(trimmed) ? trimmed : DEFAULT_REGION;
}

function buildOttWatchUrl(providerName, title) {
  const q = encodeURIComponent(title || "");
  const name = (providerName || "").toLowerCase();

  if (name.includes("netflix")) return `https://www.netflix.com/search?q=${q}`;
  if (name.includes("amazon") || name.includes("prime video")) {
    return `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`;
  }
  if (name.includes("jiohotstar") || name.includes("hotstar")) {
    return `https://www.hotstar.com/in/explore?search_query=${q}`;
  }
  if (name.includes("disney")) return `https://www.disneyplus.com/search?q=${q}`;
  if (name.includes("apple tv")) return `https://tv.apple.com/search?term=${q}`;
  if (name.includes("viki")) return `https://www.viki.com/search?q=${q}`;
  if (name.includes("zee5")) return `https://www.zee5.com/search?q=${q}`;
  if (name.includes("sonyliv") || name.includes("sony liv")) {
    return `https://www.sonyliv.com/search?searchTerm=${q}`;
  }
  if (name.includes("mx player")) return `https://www.mxplayer.in/search?q=${q}`;
  if (name.includes("jiocinema")) return `https://www.jiocinema.com/search/${q}`;
  if (name.includes("hulu")) return `https://www.hulu.com/search?q=${q}`;
  if (name === "max" || name.includes("hbo max")) return `https://play.max.com/search?q=${q}`;
  if (name.includes("crunchyroll")) return `https://www.crunchyroll.com/search?q=${q}`;
  if (name.includes("paramount")) return `https://www.paramountplus.com/search/?q=${q}`;
  if (name.includes("peacock")) return `https://www.peacocktv.com/watch/search?q=${q}`;
  if (name.includes("iqiyi")) return `https://www.iq.com/search?query=${q}`;
  if (name.includes("wetv")) return `https://wetv.vip/en/search?keyword=${q}`;
  if (name.includes("viu")) return `https://www.viu.com/ott/sg/en/search?keyword=${q}`;
  if (name.includes("youtube")) return `https://www.youtube.com/results?search_query=${q}`;
  if (name.includes("google play")) {
    return `https://play.google.com/store/search?q=${q}&c=movies`;
  }

  return `https://www.google.com/search?q=${encodeURIComponent(`watch ${title} on ${providerName}`)}`;
}

function buildOttHomeUrl(providerName) {
  const name = (providerName || "").toLowerCase();
  if (name.includes("netflix")) return "https://www.netflix.com/";
  if (name.includes("amazon") || name.includes("prime video")) return "https://www.primevideo.com/";
  if (name.includes("jiohotstar") || name.includes("hotstar")) return "https://www.hotstar.com/";
  if (name.includes("disney")) return "https://www.disneyplus.com/";
  if (name.includes("apple tv")) return "https://tv.apple.com/";
  if (name.includes("viki")) return "https://www.viki.com/";
  if (name.includes("zee5")) return "https://www.zee5.com/";
  if (name.includes("sonyliv") || name.includes("sony liv")) return "https://www.sonyliv.com/";
  if (name.includes("mx player")) return "https://www.mxplayer.in/";
  if (name.includes("jiocinema")) return "https://www.jiocinema.com/";
  if (name.includes("hulu")) return "https://www.hulu.com/";
  if (name === "max" || name.includes("hbo max")) return "https://play.max.com/";
  if (name.includes("crunchyroll")) return "https://www.crunchyroll.com/";
  if (name.includes("paramount")) return "https://www.paramountplus.com/";
  if (name.includes("peacock")) return "https://www.peacocktv.com/";
  if (name.includes("iqiyi")) return "https://www.iq.com/";
  if (name.includes("wetv")) return "https://wetv.vip/";
  if (name.includes("viu")) return "https://www.viu.com/";
  if (name.includes("mubi")) return "https://mubi.com/";
  if (name.includes("youtube")) return "https://www.youtube.com/movies";
  if (name.includes("google play")) return "https://play.google.com/store/movies";
  return `https://www.google.com/search?q=${encodeURIComponent(`${providerName} official streaming`)}`;
}

function extractWatchProviders(providersData, title, region) {
  const regionData = providersData?.results?.[region];
  if (!regionData || typeof regionData !== "object") return [];

  const buckets = [
    { key: "flatrate", label: "Stream" },
    { key: "free", label: "Free" },
    { key: "ads", label: "Free w/ Ads" },
    { key: "rent", label: "Rent" },
  ];

  const seenNames = new Set();
  const output = [];

  for (const bucket of buckets) {
    const list = Array.isArray(regionData[bucket.key]) ? regionData[bucket.key] : [];
    for (const provider of list) {
      if (!provider || typeof provider.provider_name !== "string") continue;
      const baseName = provider.provider_name
        .replace(/\s+(Standard\s+)?with\s+Ads$/i, "")
        .replace(/\s+Amazon\s+Channel$/i, "")
        .trim();
      const dedupeKey = baseName.toLowerCase();
      if (seenNames.has(dedupeKey)) continue;
      seenNames.add(dedupeKey);

      const safeLogoPath =
        typeof provider.logo_path === "string" && /^\/[a-zA-Z0-9._-]+$/.test(provider.logo_path)
          ? provider.logo_path
          : null;

      output.push({
        id: provider.provider_id,
        name: provider.provider_name,
        logoUrl: safeLogoPath ? `${TMDB_LOGO_BASE}${safeLogoPath}` : null,
        watchUrl: buildOttWatchUrl(provider.provider_name, title),
        type: bucket.label,
      });

      if (output.length >= 4) return output;
    }
  }

  return output;
}

function normalizeItem(
  raw,
  category,
  genreMap,
  selectedGenreIds = [],
  detail = null,
  watchProviders = []
) {
  const isMovie = category.mediaType === "movie";
  const title = isMovie ? raw.title || raw.original_title : raw.name || raw.original_name;
  const dateStr = isMovie ? raw.release_date : raw.first_air_date;
  const year = dateStr && dateStr.length >= 4 ? dateStr.slice(0, 4) : "N/A";

  const genreIds = Array.isArray(raw.genre_ids)
    ? raw.genre_ids
    : Array.isArray(detail?.genres)
      ? detail.genres.map((g) => g.id)
      : [];

  const genres = genreIds
    .map((id) => ({ id, name: genreMap.get(id) }))
    .filter((g) => Boolean(g.name));

  const totalSelected = selectedGenreIds.length;
  const matchCount =
    totalSelected > 0
      ? selectedGenreIds.filter((id) => genreIds.includes(id)).length
      : 0;
  const matchPercent =
    totalSelected > 0 ? Math.round((matchCount / totalSelected) * 100) : null;

  const runtimeMinutes = isMovie && typeof detail?.runtime === "number" && detail.runtime > 0
    ? detail.runtime
    : null;
  const seasons = !isMovie && typeof detail?.number_of_seasons === "number" && detail.number_of_seasons > 0
    ? detail.number_of_seasons
    : null;

  const safeId = Number.isInteger(raw.id) && raw.id > 0 ? raw.id : 0;
  const safePosterPath =
    typeof raw.poster_path === "string" && /^\/[a-zA-Z0-9._-]+$/.test(raw.poster_path)
      ? raw.poster_path
      : null;

  return {
    id: safeId,
    category: category.key,
    mediaType: category.mediaType,
    title: title || "Untitled",
    posterUrl: safePosterPath ? `${TMDB_IMAGE_BASE}${safePosterPath}` : null,
    posterThumbUrl: safePosterPath ? `${TMDB_LOGO_BASE}${safePosterPath}` : null,
    overview: raw.overview && raw.overview.trim() ? raw.overview.trim() : "No summary available.",
    year,
    score: typeof raw.vote_average === "number" ? Number(raw.vote_average.toFixed(1)) : 0,
    voteCount: raw.vote_count || 0,
    runtimeMinutes,
    seasons,
    genres,
    matchCount,
    totalSelected,
    matchPercent,
    watchProviders,
    tmdbUrl: `https://www.themoviedb.org/${category.mediaType}/${safeId}`,
  };
}

async function fetchDetailAndProvidersSafe(mediaType, id, title, region) {
  const [detailRes, providersRes] = await Promise.allSettled([
    tmdb.fetchJson(`/${mediaType}/${id}`, { language: "en-US" }),
    tmdb.fetchJson(`/${mediaType}/${id}/watch/providers`),
  ]);

  const detail = detailRes.status === "fulfilled" ? detailRes.value.data : null;
  const warning =
    (detailRes.status === "fulfilled" && detailRes.value.warning) ||
    (providersRes.status === "fulfilled" && providersRes.value.warning) ||
    null;

  const providersData = providersRes.status === "fulfilled" ? providersRes.value.data : null;
  const watchProviders = extractWatchProviders(providersData, title, region);

  return { detail, watchProviders, warning };
}

function sendApiError(res, err) {
  if (err instanceof TmdbError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  console.error("Unexpected API error:", err);
  return res.status(500).json({ error: "Internal server error." });
}

app.use("/api/", apiRateLimiter);
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    hasApiKey: tmdb.hasValidKeyFormat(),
  });
});

app.get("/api/image", async (req, res) => {
  const size = req.query.size === "w92" ? "w92" : req.query.size === "w500" ? "w500" : null;
  const imgPath = typeof req.query.path === "string" ? req.query.path : "";
  if (!size || !/^\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(imgPath)) {
    return res.status(400).json({ error: "Invalid image request." });
  }

  try {
    const upstream = await fetch(`https://image.tmdb.org/t/p/${size}${imgPath}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      return res.status(upstream.status).end();
    }
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return res.status(502).end();
    }
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.send(buffer);
  } catch {
    return res.status(502).end();
  }
});

app.get("/api/genres", async (req, res) => {
  const category = getCategory(req.query.category);
  if (!category) {
    return res.status(400).json({ error: "Invalid category." });
  }

  try {
    const { genres, warning, stale } = await getGenreMap(category);
    return res.json({
      category: category.key,
      genres,
      warning,
      stale,
    });
  } catch (err) {
    return sendApiError(res, err);
  }
});

app.get("/api/providers", async (req, res) => {
  const category = getCategory(req.query.category);
  if (!category) {
    return res.status(400).json({ error: "Invalid category." });
  }

  const region = parseRegion(req.query.region);

  try {
    const providersRes = await tmdb.fetchJson(`/watch/providers/${category.mediaType}`, {
      watch_region: region,
      language: "en-US",
    });

    const rawList = Array.isArray(providersRes.data?.results) ? providersRes.data.results : [];
    const sorted = [...rawList].sort((a, b) => {
      const aPri = a?.display_priorities?.[region] ?? a?.display_priority ?? 999;
      const bPri = b?.display_priorities?.[region] ?? b?.display_priority ?? 999;
      return aPri - bPri;
    });

    const seen = new Set();
    const providers = [];
    for (const p of sorted) {
      if (!p || typeof p.provider_name !== "string") continue;
      if (/justwatch/i.test(p.provider_name)) continue;
      const dedupeKey = p.provider_name
        .replace(/\s+(Standard\s+)?with\s+Ads$/i, "")
        .replace(/\s+Amazon\s+Channel$/i, "")
        .trim()
        .toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const safeLogoPath =
        typeof p.logo_path === "string" && /^\/[a-zA-Z0-9._-]+$/.test(p.logo_path)
          ? p.logo_path
          : null;
      if (!safeLogoPath) continue;

      providers.push({
        id: p.provider_id,
        name: p.provider_name,
        logoUrl: `${TMDB_LOGO_BASE}${safeLogoPath}`,
        watchUrl: buildOttHomeUrl(p.provider_name),
      });

      if (providers.length >= 12) break;
    }

    return res.json({
      category: category.key,
      region,
      providers,
      warning: providersRes.warning || null,
      stale: Boolean(providersRes.stale),
    });
  } catch (err) {
    return sendApiError(res, err);
  }
});

app.get("/api/suggest", async (req, res) => {
  const category = getCategory(req.query.category);
  if (!category) {
    return res.status(400).json({ error: "Invalid category." });
  }

  const selectedGenreIds = parseIntList(req.query.genres, MAX_GENRES_PARAM);
  if (selectedGenreIds.length === 0) {
    return res.status(400).json({
      error: "Please pick at least one type to get suggestions.",
      code: "NO_GENRES_SELECTED",
    });
  }

  const excludeSet = new Set(parseIntList(req.query.exclude, MAX_EXCLUDE_PARAM));
  const region = parseRegion(req.query.region);

  try {
    const genreResult = await getGenreMap(category);
    let warning = genreResult.warning;
    let stale = genreResult.stale;

    const candidateMap = new Map();

    const collectResults = (results) => {
      if (!Array.isArray(results)) return;
      for (const item of results) {
        if (!item || !item.id || excludeSet.has(item.id)) continue;
        if (!candidateMap.has(item.id)) {
          candidateMap.set(item.id, item);
        }
      }
    };

    // If multiple genres are selected, query AND first so titles matching all
    // selected genres are prioritized even if they are on deeper popularity pages.
    if (selectedGenreIds.length > 1) {
      for (let page = 1; page <= 2; page += 1) {
        try {
          const andRes = await tmdb.fetchJson(category.discoverPath, {
            ...category.discoverParams,
            language: "en-US",
            with_genres: selectedGenreIds.join(","),
            page,
          });
          if (andRes.warning && !warning) warning = andRes.warning;
          if (andRes.stale) stale = true;
          collectResults(andRes.data?.results);
          if (candidateMap.size >= MAX_SUGGESTIONS * 2 || page >= (andRes.data?.total_pages || 1)) {
            break;
          }
        } catch (pageErr) {
          if (!warning) warning = pageErr.message;
          break;
        }
      }
    }

    // Query OR across up to 5 pages to gather partial matches and support "Show another".
    const orQueryValue = selectedGenreIds.join("|");
    let primaryError = null;
    for (let page = 1; page <= 5; page += 1) {
      try {
        const orRes = await tmdb.fetchJson(category.discoverPath, {
          ...category.discoverParams,
          language: "en-US",
          with_genres: orQueryValue,
          page,
        });
        if (orRes.warning && !warning) warning = orRes.warning;
        if (orRes.stale) stale = true;
        collectResults(orRes.data?.results);
        if (candidateMap.size >= MAX_SUGGESTIONS * 3 || page >= (orRes.data?.total_pages || 1)) {
          break;
        }
      } catch (pageErr) {
        if (page === 1 && candidateMap.size === 0) {
          primaryError = pageErr;
        } else if (!warning) {
          warning = pageErr.message;
          stale = true;
        }
        break;
      }
    }

    if (primaryError && candidateMap.size === 0) {
      throw primaryError;
    }

    const candidates = Array.from(candidateMap.values());

    // Score and rank candidates: matchCount desc, then quality-weighted rating, then popularity.
    candidates.sort((a, b) => {
      const aIds = Array.isArray(a.genre_ids) ? a.genre_ids : [];
      const bIds = Array.isArray(b.genre_ids) ? b.genre_ids : [];
      const aMatches = selectedGenreIds.filter((id) => aIds.includes(id)).length;
      const bMatches = selectedGenreIds.filter((id) => bIds.includes(id)).length;
      if (bMatches !== aMatches) return bMatches - aMatches;

      const aScore = (a.vote_average || 0) * Math.min(1, (a.vote_count || 0) / 40);
      const bScore = (b.vote_average || 0) * Math.min(1, (b.vote_count || 0) / 40);
      if (Math.abs(bScore - aScore) > 0.25) return bScore - aScore;

      return (b.popularity || 0) - (a.popularity || 0);
    });

    const topCandidates = candidates.slice(0, MAX_SUGGESTIONS);

    // Enrich top results in parallel for runtime/seasons and OTT watch providers.
    const enriched = await Promise.all(
      topCandidates.map(async (item) => {
        const title = category.mediaType === "movie" ? item.title || item.original_title : item.name || item.original_name;
        const { detail, watchProviders, warning: detailWarn } = await fetchDetailAndProvidersSafe(
          category.mediaType,
          item.id,
          title,
          region
        );
        if (detailWarn && !warning) warning = detailWarn;
        return normalizeItem(item, category, genreResult.map, selectedGenreIds, detail, watchProviders);
      })
    );

    return res.json({
      category: category.key,
      region,
      items: enriched,
      exhausted: enriched.length === 0 && excludeSet.size > 0,
      warning,
      stale,
    });
  } catch (err) {
    return sendApiError(res, err);
  }
});

app.get("/api/search", async (req, res) => {
  const category = getCategory(req.query.category);
  if (!category) {
    return res.status(400).json({ error: "Invalid category." });
  }

  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!query) {
    return res.status(400).json({ error: "Please enter a title to search." });
  }
  if (query.length > MAX_SEARCH_QUERY_LEN) {
    return res.status(400).json({
      error: `Search query must be ${MAX_SEARCH_QUERY_LEN} characters or fewer.`,
    });
  }

  const selectedGenreIds = parseIntList(req.query.genres, MAX_GENRES_PARAM);
  const region = parseRegion(req.query.region);

  try {
    const genreResult = await getGenreMap(category);
    let warning = genreResult.warning;
    let stale = genreResult.stale;

    const matched = [];
    const maxPages = category.requiredOriginalLanguage ? 3 : 1;
    let searchError = null;

    for (let page = 1; page <= maxPages; page += 1) {
      try {
        const searchRes = await tmdb.fetchJson(category.searchPath, {
          query,
          include_adult: "false",
          language: "en-US",
          page,
        });
        if (searchRes.warning && !warning) warning = searchRes.warning;
        if (searchRes.stale) stale = true;

        const results = Array.isArray(searchRes.data?.results) ? searchRes.data.results : [];
        for (const item of results) {
          if (
            category.requiredOriginalLanguage &&
            item.original_language !== category.requiredOriginalLanguage
          ) {
            continue;
          }
          matched.push(item);
          if (matched.length >= MAX_SUGGESTIONS) break;
        }

        if (matched.length >= MAX_SUGGESTIONS || page >= (searchRes.data?.total_pages || 1)) {
          break;
        }
      } catch (pageErr) {
        if (page === 1) {
          searchError = pageErr;
        } else if (!warning) {
          warning = pageErr.message;
          stale = true;
        }
        break;
      }
    }

    if (searchError && matched.length === 0) {
      throw searchError;
    }

    const enriched = await Promise.all(
      matched.slice(0, MAX_SUGGESTIONS).map(async (item) => {
        const title = category.mediaType === "movie" ? item.title || item.original_title : item.name || item.original_name;
        const { detail, watchProviders, warning: detailWarn } = await fetchDetailAndProvidersSafe(
          category.mediaType,
          item.id,
          title,
          region
        );
        if (detailWarn && !warning) warning = detailWarn;
        return normalizeItem(item, category, genreResult.map, selectedGenreIds, detail, watchProviders);
      })
    );

    return res.json({
      category: category.key,
      region,
      query,
      items: enriched,
      warning,
      stale,
    });
  } catch (err) {
    return sendApiError(res, err);
  }
});

app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "API endpoint not found." });
  }
  return res.sendFile(path.join(__dirname, "public", "index.html"));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`What To Watch server running at http://localhost:${PORT}`);
  });
}

module.exports = { app, CATEGORIES };
