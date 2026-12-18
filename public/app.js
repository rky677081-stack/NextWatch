(() => {
  const CATEGORY_META = {
    movies: { label: "Movies" },
    series: { label: "Web Series" },
    kdrama: { label: "K-Dramas" },
    cdrama: { label: "C-Dramas" },
  };

  const STORAGE_THEME_KEY = "wtw_theme";
  const STORAGE_WATCH_LATER_KEY = "wtw_watch_later_v1";
  const STORAGE_SEEN_KEY = "wtw_seen_session_v1";
  const STORAGE_REGION_KEY = "wtw_region_v1";

  const state = {
    activeCategory: "movies",
    region: loadRegion(),
    genresByCategory: {},
    selectedGenresByCategory: {
      movies: [],
      series: [],
      kdrama: [],
      cdrama: [],
    },
    seenByCategory: loadSeenFromSession(),
    watchLater: loadWatchLater(),
    currentMode: "idle", // "idle" | "suggest" | "search"
    currentItems: [],
    lastQuery: "",
    isLoading: false,
  };

  // DOM References
  const tabButtons = document.querySelectorAll(".tab-btn");
  const searchForm = document.getElementById("search-form");
  const searchInput = document.getElementById("search-input");
  const clearSearchBtn = document.getElementById("clear-search-btn");
  const genreListEl = document.getElementById("genre-list");
  const selectedBarEl = document.getElementById("selected-bar");
  const selectedChipsEl = document.getElementById("selected-chips");
  const clearGenresBtn = document.getElementById("clear-genres-btn");
  const suggestBtn = document.getElementById("suggest-btn");
  const showAnotherBtn = document.getElementById("show-another-btn");
  const resetSeenBtn = document.getElementById("reset-seen-btn");
  const regionSelectEl = document.getElementById("region-select");
  const seenCounterEl = document.getElementById("seen-counter");
  const validationMsgEl = document.getElementById("validation-msg");
  const statusBannerEl = document.getElementById("status-banner");
  const resultsHeaderEl = document.getElementById("results-header");
  const resultsHeadingEl = document.getElementById("results-heading");
  const resultsSubheadingEl = document.getElementById("results-subheading");
  const resultsGridEl = document.getElementById("results-grid");
  const emptyStateEl = document.getElementById("empty-state");
  const ottShowcaseEl = document.getElementById("ott-showcase");
  const ottShowcaseTitleEl = document.getElementById("ott-showcase-title");
  const ottShowcaseListEl = document.getElementById("ott-showcase-list");
  const brandIconEl = document.getElementById("brand-icon");
  const faviconLinkEl = document.getElementById("favicon-link");

  const themeToggleBtn = document.getElementById("theme-toggle");
  const themeIconEl = document.getElementById("theme-icon");

  const watchLaterOpenBtn = document.getElementById("watch-later-open");
  const watchLaterCloseBtn = document.getElementById("watch-later-close");
  const watchLaterCountEl = document.getElementById("watch-later-count");
  const watchLaterDrawer = document.getElementById("watch-later-drawer");
  const drawerBackdrop = document.getElementById("drawer-backdrop");
  const watchLaterBody = document.getElementById("watch-later-body");

  function loadSeenFromSession() {
    try {
      const raw = sessionStorage.getItem(STORAGE_SEEN_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          movies: Array.isArray(parsed.movies) ? parsed.movies : [],
          series: Array.isArray(parsed.series) ? parsed.series : [],
          kdrama: Array.isArray(parsed.kdrama) ? parsed.kdrama : [],
          cdrama: Array.isArray(parsed.cdrama) ? parsed.cdrama : [],
        };
      }
    } catch {
      // Ignore storage errors
    }
    return { movies: [], series: [], kdrama: [], cdrama: [] };
  }

  function saveSeenToSession() {
    try {
      sessionStorage.setItem(STORAGE_SEEN_KEY, JSON.stringify(state.seenByCategory));
    } catch {
      // Ignore storage errors
    }
  }

  function loadRegion() {
    const allowed = new Set(["IN", "US", "GB", "CA", "AU", "SG", "KR", "JP"]);
    try {
      const stored = localStorage.getItem(STORAGE_REGION_KEY);
      if (stored && allowed.has(stored)) return stored;
    } catch {
      // Ignore storage errors
    }
    const lang = (navigator.language || "").toUpperCase();
    const match = lang.match(/-([A-Z]{2})$/);
    if (match && allowed.has(match[1])) return match[1];
    return "IN";
  }

  function sanitizeWatchProviders(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter((p) => p && typeof p.name === "string" && typeof p.watchUrl === "string")
      .filter((p) => p.watchUrl.startsWith("https://"))
      .slice(0, 4)
      .map((p) => ({
        id: Number.isInteger(p.id) ? p.id : 0,
        name: p.name.slice(0, 60),
        logoUrl:
          typeof p.logoUrl === "string" && p.logoUrl.startsWith("https://image.tmdb.org/")
            ? p.logoUrl
            : null,
        watchUrl: p.watchUrl,
        type: typeof p.type === "string" ? p.type.slice(0, 20) : "Stream",
      }));
  }

  function sanitizeWatchLaterEntry(entry, expectedCategory) {
    if (!entry || typeof entry !== "object") return null;
    if (!Number.isInteger(entry.id) || entry.id <= 0) return null;
    if (typeof entry.title !== "string" || !entry.title.trim()) return null;
    const posterUrl =
      typeof entry.posterUrl === "string" && entry.posterUrl.startsWith("https://image.tmdb.org/")
        ? entry.posterUrl
        : null;
    const tmdbUrl =
      typeof entry.tmdbUrl === "string" && entry.tmdbUrl.startsWith("https://www.themoviedb.org/")
        ? entry.tmdbUrl
        : `https://www.themoviedb.org/${expectedCategory === "movies" ? "movie" : "tv"}/${entry.id}`;
    return {
      id: entry.id,
      category: expectedCategory,
      mediaType: expectedCategory === "movies" ? "movie" : "tv",
      title: entry.title.slice(0, 200),
      posterUrl,
      year: typeof entry.year === "string" ? entry.year.slice(0, 10) : "N/A",
      score: typeof entry.score === "number" ? entry.score : 0,
      tmdbUrl,
      watchProviders: sanitizeWatchProviders(entry.watchProviders),
    };
  }

  function loadWatchLater() {
    const empty = { movies: [], series: [], kdrama: [], cdrama: [] };
    try {
      const raw = localStorage.getItem(STORAGE_WATCH_LATER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        for (const cat of Object.keys(empty)) {
          if (Array.isArray(parsed[cat])) {
            empty[cat] = parsed[cat]
              .map((item) => sanitizeWatchLaterEntry(item, cat))
              .filter(Boolean);
          }
        }
      }
    } catch {
      // Ignore storage errors
    }
    return empty;
  }

  function saveWatchLater() {
    try {
      localStorage.setItem(STORAGE_WATCH_LATER_KEY, JSON.stringify(state.watchLater));
    } catch {
      // Ignore storage errors
    }
    updateWatchLaterBadge();
  }

  function initTheme() {
    let saved = "light";
    try {
      const stored = localStorage.getItem(STORAGE_THEME_KEY);
      if (stored === "dark" || stored === "light") saved = stored;
    } catch {
      // Default to light
    }
    applyTheme(saved);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    if (themeIconEl) {
      themeIconEl.textContent = theme === "dark" ? "☀️" : "🌙";
    }
    if (themeToggleBtn) {
      themeToggleBtn.setAttribute(
        "aria-label",
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
      );
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    if (window.BackdropTheme) {
      window.BackdropTheme.refreshContrast();
    }
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  }

  function showValidation(msg) {
    if (!msg) {
      validationMsgEl.textContent = "";
      validationMsgEl.classList.add("hidden");
      return;
    }
    validationMsgEl.textContent = msg;
    validationMsgEl.classList.remove("hidden");
  }

  function showBanner(type, message, retryFn = null) {
    if (!message) {
      statusBannerEl.className = "status-banner hidden";
      statusBannerEl.innerHTML = "";
      return;
    }
    statusBannerEl.className = `status-banner ${type}`;
    statusBannerEl.innerHTML = "";

    const textSpan = document.createElement("span");
    textSpan.textContent = message;
    statusBannerEl.appendChild(textSpan);

    if (retryFn) {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn btn-secondary";
      retryBtn.textContent = "Try again";
      retryBtn.addEventListener("click", retryFn);
      statusBannerEl.appendChild(retryBtn);
    }
  }

  function updateSeenUi() {
    const seenCount = state.seenByCategory[state.activeCategory].length;
    if (seenCount > 0) {
      seenCounterEl.textContent = `${seenCount} seen this session`;
      seenCounterEl.classList.remove("hidden");
      resetSeenBtn.classList.remove("hidden");
    } else {
      seenCounterEl.classList.add("hidden");
      resetSeenBtn.classList.add("hidden");
    }
  }

  function getSelectedIds() {
    return state.selectedGenresByCategory[state.activeCategory];
  }

  function renderGenres() {
    const category = state.activeCategory;
    const genres = state.genresByCategory[category] || [];
    const selectedIds = getSelectedIds();

    genreListEl.innerHTML = "";
    if (genres.length === 0) {
      const note = document.createElement("span");
      note.className = "seen-counter";
      note.textContent = "Loading types...";
      genreListEl.appendChild(note);
    } else {
      for (const genre of genres) {
        const btn = document.createElement("button");
        btn.type = "button";
        const isSelected = selectedIds.includes(genre.id);
        btn.className = `genre-pill${isSelected ? " selected" : ""}`;
        btn.setAttribute("aria-pressed", String(isSelected));
        btn.textContent = genre.name;
        btn.addEventListener("click", () => toggleGenre(genre.id));
        genreListEl.appendChild(btn);
      }
    }

    renderSelectedChips();
  }

  function renderSelectedChips() {
    const category = state.activeCategory;
    const genres = state.genresByCategory[category] || [];
    const selectedIds = getSelectedIds();

    selectedChipsEl.innerHTML = "";
    if (selectedIds.length === 0) {
      selectedBarEl.classList.add("hidden");
      return;
    }

    selectedBarEl.classList.remove("hidden");
    for (const id of selectedIds) {
      const genre = genres.find((g) => g.id === id);
      const label = genre ? genre.name : `Type #${id}`;

      const chip = document.createElement("span");
      chip.className = "selected-chip";

      const text = document.createElement("span");
      text.textContent = label;
      chip.appendChild(text);

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.setAttribute("aria-label", `Remove ${label}`);
      removeBtn.textContent = "×";
      removeBtn.addEventListener("click", () => toggleGenre(id));
      chip.appendChild(removeBtn);

      selectedChipsEl.appendChild(chip);
    }
  }

  function toggleGenre(genreId) {
    const selected = state.selectedGenresByCategory[state.activeCategory];
    const idx = selected.indexOf(genreId);
    if (idx >= 0) {
      selected.splice(idx, 1);
    } else {
      selected.push(genreId);
    }
    showValidation("");
    renderGenres();
  }

  async function loadRegionProviders(category, region) {
    if (!ottShowcaseListEl || !ottShowcaseTitleEl) return;
    ottShowcaseTitleEl.textContent = `OTT Platforms (${region})`;
    try {
      const res = await fetch(
        `/api/providers?category=${encodeURIComponent(category)}&region=${encodeURIComponent(region)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load OTT platforms.");

      const providers = Array.isArray(data.providers) ? data.providers : [];
      ottShowcaseListEl.innerHTML = "";
      if (ottShowcaseEl) {
        ottShowcaseEl.classList.toggle("hidden", providers.length === 0);
      }
      for (const p of providers) {
        const a = document.createElement("a");
        a.className = "ott-showcase-card";
        a.href = p.watchUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.title = `Open ${p.name}`;

        if (p.logoUrl) {
          const img = document.createElement("img");
          img.className = "ott-showcase-logo";
          img.alt = `${p.name} logo`;
          img.loading = "lazy";
          attachImageFallback(img, p.logoUrl, "w92", () => img.remove());
          a.appendChild(img);
        }

        const nameSpan = document.createElement("span");
        nameSpan.textContent = `${p.name} ↗`;
        a.appendChild(nameSpan);
        ottShowcaseListEl.appendChild(a);
      }
    } catch {
      ottShowcaseListEl.innerHTML = "";
      if (ottShowcaseEl) {
        ottShowcaseEl.classList.add("hidden");
      }
    }
  }

  async function loadGenresForCategory(category) {
    if (state.genresByCategory[category]) {
      renderGenres();
      return;
    }

    renderGenres();
    try {
      const res = await fetch(`/api/genres?category=${encodeURIComponent(category)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not load types from TMDB.");
      }

      state.genresByCategory[category] = Array.isArray(data.genres) ? data.genres : [];
      if (data.warning) {
        showBanner("warning", data.warning);
      }
      if (state.activeCategory === category) {
        renderGenres();
      }
    } catch (err) {
      genreListEl.innerHTML = "";
      showBanner("error", err.message, () => loadGenresForCategory(category));
    }
  }

  function setLoading(loading) {
    state.isLoading = loading;
    suggestBtn.disabled = loading;
    showAnotherBtn.disabled = loading;
    if (loading) {
      emptyStateEl.classList.add("hidden");
      resultsGridEl.innerHTML = "";
      for (let i = 0; i < 3; i += 1) {
        const sk = document.createElement("div");
        sk.className = "skeleton-card";
        resultsGridEl.appendChild(sk);
      }
    }
  }

  async function fetchSuggestions({ isShowAnother = false } = {}) {
    const category = state.activeCategory;
    const selectedIds = getSelectedIds();

    if (selectedIds.length === 0) {
      showValidation("Please pick at least one type above before clicking Suggest.");
      return;
    }

    showValidation("");
    showBanner("", "");
    setLoading(true);
    state.currentMode = "suggest";
    clearSearchBtn.classList.add("hidden");

    const seenIds = state.seenByCategory[category];
    const params = new URLSearchParams({
      category,
      genres: selectedIds.join(","),
      region: state.region,
    });
    if (seenIds.length > 0) {
      params.set("exclude", seenIds.join(","));
    }

    try {
      const res = await fetch(`/api/suggest?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not load suggestions.");
      }

      if (data.warning) {
        showBanner("warning", data.warning);
      }

      const items = Array.isArray(data.items) ? data.items : [];
      state.currentItems = items;

      // Record displayed titles as seen in this session
      for (const item of items) {
        if (!seenIds.includes(item.id)) {
          seenIds.push(item.id);
        }
      }
      saveSeenToSession();
      updateSeenUi();

      if (items.length === 0) {
        showAnotherBtn.classList.add("hidden");
        const exhaustedMsg = data.exhausted
          ? "You have seen all matching titles in this session. Reset seen titles or pick different types."
          : "No matching titles were found for that combination. Try selecting fewer or different types.";
        renderEmptyResults(
          data.exhausted ? "All caught up!" : "No matches found",
          exhaustedMsg
        );
      } else {
        showAnotherBtn.classList.remove("hidden");
        const label = CATEGORY_META[category].label;
        const heading = isShowAnother ? `More ${label} for you` : `Suggested ${label}`;
        renderResults(heading, `Showing ${items.length} ${items.length === 1 ? "title" : "titles"} sorted by type match`, items);
        if (window.BackdropTheme) {
          window.BackdropTheme.setTitleTheme(items[0]);
        }
      }
    } catch (err) {
      resultsGridEl.innerHTML = "";
      resultsHeaderEl.classList.add("hidden");
      showBanner("error", err.message, () => fetchSuggestions({ isShowAnother }));
      renderEmptyResults("Could not fetch suggestions", "Check your connection or TMDB API key and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function runSearch(query) {
    const trimmed = query.trim();
    if (!trimmed) return;

    const category = state.activeCategory;
    const selectedIds = getSelectedIds();
    showValidation("");
    showBanner("", "");
    setLoading(true);
    state.currentMode = "search";
    state.lastQuery = trimmed;
    clearSearchBtn.classList.remove("hidden");
    showAnotherBtn.classList.add("hidden");

    const params = new URLSearchParams({ category, q: trimmed, region: state.region });
    if (selectedIds.length > 0) {
      params.set("genres", selectedIds.join(","));
    }

    try {
      const res = await fetch(`/api/search?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Search failed.");
      }

      if (data.warning) {
        showBanner("warning", data.warning);
      }

      const items = Array.isArray(data.items) ? data.items : [];
      state.currentItems = items;

      if (items.length === 0) {
        renderEmptyResults(
          `No ${CATEGORY_META[category].label} found`,
          `No titles matched "${trimmed}" in ${CATEGORY_META[category].label}.`
        );
      } else {
        renderResults(
          `Search results in ${CATEGORY_META[category].label}`,
          `${items.length} ${items.length === 1 ? "result" : "results"} for "${trimmed}"`,
          items
        );
        if (window.BackdropTheme) {
          window.BackdropTheme.setTitleTheme(items[0]);
        }
      }
    } catch (err) {
      resultsGridEl.innerHTML = "";
      resultsHeaderEl.classList.add("hidden");
      showBanner("error", err.message, () => runSearch(trimmed));
      renderEmptyResults("Search failed", "Please try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  function renderEmptyResults(title, desc) {
    resultsGridEl.innerHTML = "";
    resultsHeaderEl.classList.add("hidden");
    emptyStateEl.classList.remove("hidden");
    emptyStateEl.querySelector(".empty-title").textContent = title;
    emptyStateEl.querySelector(".empty-desc").textContent = desc;
  }

  function formatDurationOrSeasons(item) {
    if (item.mediaType === "movie") {
      if (item.runtimeMinutes) {
        const hrs = Math.floor(item.runtimeMinutes / 60);
        const mins = item.runtimeMinutes % 60;
        return hrs > 0 ? `${hrs}h ${mins}m (${item.runtimeMinutes} min)` : `${item.runtimeMinutes} min`;
      }
      return "Runtime N/A";
    }
    if (item.seasons) {
      return `${item.seasons} ${item.seasons === 1 ? "season" : "seasons"}`;
    }
    return "Seasons N/A";
  }

  function isInWatchLater(category, id) {
    const list = state.watchLater[category] || [];
    return list.some((entry) => entry.id === id);
  }

  function toggleWatchLater(item) {
    const list = state.watchLater[item.category] || [];
    const idx = list.findIndex((entry) => entry.id === item.id);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.unshift({
        id: item.id,
        category: item.category,
        mediaType: item.mediaType,
        title: item.title,
        posterUrl: item.posterUrl,
        year: item.year,
        score: item.score,
        tmdbUrl: item.tmdbUrl,
        watchProviders: sanitizeWatchProviders(item.watchProviders),
      });
    }
    state.watchLater[item.category] = list;
    saveWatchLater();
    updateCardSaveButtons();
    renderWatchLaterDrawer();
  }

  function updateCardSaveButtons() {
    const buttons = resultsGridEl.querySelectorAll("[data-save-id]");
    for (const btn of buttons) {
      const id = Number.parseInt(btn.dataset.saveId, 10);
      const cat = btn.dataset.saveCategory;
      const saved = isInWatchLater(cat, id);
      btn.textContent = saved ? "✓ In Watch later" : "+ Watch later";
      btn.className = saved ? "btn btn-saved" : "btn btn-secondary";
    }
  }

  function attachImageFallback(img, url, size, onFinalError) {
    let triedProxy = false;
    img.addEventListener("error", () => {
      if (!triedProxy && typeof url === "string") {
        const match = url.match(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w92|w500)(\/[a-zA-Z0-9._-]+)$/);
        if (match) {
          triedProxy = true;
          img.src = `/api/image?size=${encodeURIComponent(size)}&path=${encodeURIComponent(match[1])}`;
          return;
        }
      }
      if (typeof onFinalError === "function") {
        onFinalError();
      }
    });
    img.src = url;
  }

  function buildOttListElement(item) {
    const listEl = document.createElement("div");
    listEl.className = "ott-list";
    const providers = Array.isArray(item.watchProviders) ? item.watchProviders : [];

    if (providers.length > 0) {
      for (const p of providers) {
        const a = document.createElement("a");
        a.className = "ott-pill";
        a.href = p.watchUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.title = `Watch ${item.title} on ${p.name} (${p.type})`;

        if (p.logoUrl) {
          const logo = document.createElement("img");
          logo.className = "ott-logo";
          logo.alt = "";
          attachImageFallback(logo, p.logoUrl, "w92", () => logo.remove());
          a.appendChild(logo);
        }

        const label = document.createElement("span");
        label.textContent = `${p.name} ↗`;
        a.appendChild(label);
        listEl.appendChild(a);
      }
    } else {
      const fallbackLink = document.createElement("a");
      fallbackLink.className = "ott-pill";
      fallbackLink.href = `https://www.google.com/search?q=${encodeURIComponent(`watch ${item.title} online`)}`;
      fallbackLink.target = "_blank";
      fallbackLink.rel = "noopener noreferrer";
      fallbackLink.textContent = `Search OTT availability ↗`;
      listEl.appendChild(fallbackLink);
    }

    return listEl;
  }

  function renderResults(heading, subheading, items) {
    emptyStateEl.classList.add("hidden");
    resultsHeaderEl.classList.remove("hidden");
    resultsHeadingEl.textContent = heading;
    resultsSubheadingEl.textContent = subheading;
    resultsGridEl.innerHTML = "";

    const selectedIds = getSelectedIds();

    for (const item of items) {
      const card = document.createElement("article");
      card.className = "title-card";
      card.tabIndex = 0;

      const pickCardTheme = () => {
        for (const existing of resultsGridEl.querySelectorAll(".title-card.picked")) {
          existing.classList.remove("picked");
        }
        card.classList.add("picked");
        if (window.BackdropTheme) {
          window.BackdropTheme.setTitleTheme(item);
        }
      };
      card.addEventListener("click", (e) => {
        if (e.target.closest("a, button")) return;
        pickCardTheme();
      });
      card.addEventListener("mouseenter", () => {
        if (window.BackdropTheme) {
          window.BackdropTheme.setTitleTheme(item);
        }
      });
      card.addEventListener("focus", pickCardTheme);

      // Top section: poster + meta
      const top = document.createElement("div");
      top.className = "card-top";

      const posterWrap = document.createElement("div");
      posterWrap.className = "poster-wrap";
      if (item.posterUrl) {
        const img = document.createElement("img");
        img.alt = `${item.title} poster`;
        img.loading = "lazy";
        attachImageFallback(img, item.posterUrl, "w500", () => {
          posterWrap.innerHTML = "";
          const fallback = document.createElement("div");
          fallback.className = "poster-fallback";
          fallback.textContent = "No poster";
          posterWrap.appendChild(fallback);
        });
        posterWrap.appendChild(img);
      } else {
        const fallback = document.createElement("div");
        fallback.className = "poster-fallback";
        fallback.textContent = "No poster";
        posterWrap.appendChild(fallback);
      }
      top.appendChild(posterWrap);

      const metaCol = document.createElement("div");
      metaCol.className = "card-meta-col";

      const titleEl = document.createElement("h3");
      titleEl.className = "card-title";
      titleEl.textContent = item.title;
      metaCol.appendChild(titleEl);

      const factsEl = document.createElement("div");
      factsEl.className = "card-facts";
      const scoreText = item.score > 0 ? `★ ${item.score}` : "★ N/A";
      factsEl.innerHTML = "";
      const yearSpan = document.createElement("span");
      yearSpan.textContent = item.year;
      const scoreSpan = document.createElement("span");
      scoreSpan.className = "score-pill";
      scoreSpan.textContent = scoreText;
      const lengthSpan = document.createElement("span");
      lengthSpan.textContent = formatDurationOrSeasons(item);
      factsEl.append(yearSpan, scoreSpan, lengthSpan);
      metaCol.appendChild(factsEl);

      if (Array.isArray(item.genres) && item.genres.length > 0) {
        const genresEl = document.createElement("div");
        genresEl.className = "card-genres";
        for (const g of item.genres) {
          const tag = document.createElement("span");
          const isMatched = selectedIds.includes(g.id);
          tag.className = `genre-tag${isMatched ? " matched" : ""}`;
          tag.textContent = g.name;
          genresEl.appendChild(tag);
        }
        metaCol.appendChild(genresEl);
      }

      top.appendChild(metaCol);
      card.appendChild(top);

      // Body: overview, match bar, actions
      const body = document.createElement("div");
      body.className = "card-body";

      const overviewEl = document.createElement("p");
      overviewEl.className = "card-overview";
      overviewEl.textContent = item.overview;
      overviewEl.title = item.overview;
      body.appendChild(overviewEl);

      if (item.totalSelected > 0 && item.matchPercent !== null) {
        const matchBox = document.createElement("div");
        matchBox.className = "match-box";

        const labelRow = document.createElement("div");
        labelRow.className = "match-label-row";
        const countSpan = document.createElement("span");
        countSpan.textContent = `Match score: ${item.matchCount}/${item.totalSelected} types`;
        const pctSpan = document.createElement("span");
        pctSpan.textContent = `${item.matchPercent}% match`;
        labelRow.append(countSpan, pctSpan);

        const track = document.createElement("div");
        track.className = "match-bar-track";
        const fill = document.createElement("div");
        fill.className = "match-bar-fill";
        fill.style.width = `${item.matchPercent}%`;
        track.appendChild(fill);

        matchBox.append(labelRow, track);
        body.appendChild(matchBox);
      }

      const ottSection = document.createElement("div");
      ottSection.className = "ott-section";
      const ottLabel = document.createElement("span");
      ottLabel.className = "ott-label";
      ottLabel.textContent = `Watch on (${state.region})`;
      ottSection.append(ottLabel, buildOttListElement(item));
      body.appendChild(ottSection);

      const actions = document.createElement("div");
      actions.className = "card-actions";

      const tmdbLink = document.createElement("a");
      tmdbLink.href = item.tmdbUrl;
      tmdbLink.target = "_blank";
      tmdbLink.rel = "noopener noreferrer";
      tmdbLink.className = "btn btn-ghost";
      tmdbLink.textContent = "TMDB ↗";

      const saved = isInWatchLater(item.category, item.id);
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = saved ? "btn btn-saved" : "btn btn-secondary";
      saveBtn.dataset.saveId = String(item.id);
      saveBtn.dataset.saveCategory = item.category;
      saveBtn.textContent = saved ? "✓ In Watch later" : "+ Watch later";
      saveBtn.addEventListener("click", () => toggleWatchLater(item));

      actions.append(tmdbLink, saveBtn);
      body.appendChild(actions);
      card.appendChild(body);
      resultsGridEl.appendChild(card);
    }
  }

  function updateWatchLaterBadge() {
    const total = Object.values(state.watchLater).reduce(
      (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
      0
    );
    watchLaterCountEl.textContent = String(total);
  }

  function renderWatchLaterDrawer() {
    watchLaterBody.innerHTML = "";
    const categories = ["movies", "series", "kdrama", "cdrama"];
    let hasAny = false;

    for (const cat of categories) {
      const items = state.watchLater[cat] || [];
      if (items.length === 0) continue;
      hasAny = true;

      const section = document.createElement("section");
      const heading = document.createElement("h3");
      heading.className = "wl-group-title";
      heading.textContent = `${CATEGORY_META[cat].label} (${items.length})`;
      section.appendChild(heading);

      const listEl = document.createElement("div");
      listEl.className = "wl-list";

      for (const item of items) {
        const row = document.createElement("div");
        row.className = "wl-item";

        if (item.posterUrl) {
          const thumb = document.createElement("img");
          thumb.className = "wl-thumb";
          thumb.alt = "";
          attachImageFallback(thumb, item.posterUrl, "w500", () => thumb.remove());
          row.appendChild(thumb);
        }

        const info = document.createElement("div");
        info.className = "wl-info";
        const title = document.createElement("div");
        title.className = "wl-title";
        title.textContent = item.title;
        const sub = document.createElement("div");
        sub.className = "wl-sub";
        sub.textContent = `${item.year}${item.score > 0 ? ` · ★ ${item.score}` : ""}`;
        info.append(title, sub);

        if (Array.isArray(item.watchProviders) && item.watchProviders.length > 0) {
          const ottRow = document.createElement("div");
          ottRow.className = "wl-ott-row";
          for (const p of item.watchProviders.slice(0, 2)) {
            const a = document.createElement("a");
            a.className = "ott-pill";
            a.href = p.watchUrl;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.textContent = `${p.name} ↗`;
            ottRow.appendChild(a);
          }
          info.appendChild(ottRow);
        }

        const actions = document.createElement("div");
        actions.className = "wl-actions";

        const link = document.createElement("a");
        link.href = item.tmdbUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "btn btn-ghost";
        link.textContent = "TMDB";

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "btn btn-ghost";
        removeBtn.setAttribute("aria-label", `Remove ${item.title} from Watch later`);
        removeBtn.textContent = "✕";
        removeBtn.addEventListener("click", () => toggleWatchLater(item));

        actions.append(link, removeBtn);
        row.append(info, actions);
        listEl.appendChild(row);
      }

      section.appendChild(listEl);
      watchLaterBody.appendChild(section);
    }

    if (!hasAny) {
      const empty = document.createElement("p");
      empty.className = "empty-desc";
      empty.textContent = "Your Watch later list is empty. Click \"+ Watch later\" on any title card to save it here.";
      watchLaterBody.appendChild(empty);
    }
  }

  function openWatchLater() {
    renderWatchLaterDrawer();
    drawerBackdrop.classList.remove("hidden");
    watchLaterDrawer.classList.add("open");
    watchLaterDrawer.setAttribute("aria-hidden", "false");
  }

  function closeWatchLater() {
    drawerBackdrop.classList.add("hidden");
    watchLaterDrawer.classList.remove("open");
    watchLaterDrawer.setAttribute("aria-hidden", "true");
  }

  const LOGO_THEME_COLORS = {
    movies: { primary: "#b91c1c", accent: "#f59e0b" },
    series: { primary: "#7c3aed", accent: "#06b6d4" },
    kdrama: { primary: "#ec4899", accent: "#c084fc" },
    cdrama: { primary: "#059669", accent: "#f59e0b" },
  };

  function updateLogoTheme(category) {
    document.body.dataset.category = category;
    if (!faviconLinkEl) return;
    const colors = LOGO_THEME_COLORS[category] || LOGO_THEME_COLORS.movies;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 36" fill="none"><rect x="2" y="5" width="31" height="25" rx="7" fill="${colors.primary}"/><path d="M14 11.5L24.5 17.5L14 23.5V11.5Z" fill="#ffffff"/><path d="M33 2L34.4 6.1L38.5 7.5L34.4 8.9L33 13L31.6 8.9L27.5 7.5L31.6 6.1L33 2Z" fill="${colors.accent}"/></svg>`;
    faviconLinkEl.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  function triggerLogoPop() {
    if (!brandIconEl) return;
    brandIconEl.classList.remove("pop");
    void brandIconEl.offsetWidth;
    brandIconEl.classList.add("pop");
  }

  function switchCategory(category) {
    if (!CATEGORY_META[category] || state.activeCategory === category) return;
    state.activeCategory = category;
    state.currentMode = "idle";
    state.currentItems = [];

    for (const btn of tabButtons) {
      const active = btn.dataset.category === category;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    }

    updateLogoTheme(category);

    searchInput.value = "";
    searchInput.placeholder = `Search ${CATEGORY_META[category].label} by name...`;
    clearSearchBtn.classList.add("hidden");
    showAnotherBtn.classList.add("hidden");
    showValidation("");
    showBanner("", "");
    updateSeenUi();

    renderEmptyResults(
      `Explore ${CATEGORY_META[category].label}`,
      "Choose one or more types above and click Suggest, or search for a title by name."
    );

    if (window.BackdropTheme) {
      window.BackdropTheme.setCategory(category);
    }
    loadGenresForCategory(category);
    loadRegionProviders(category, state.region);
  }

  // Event Listeners
  for (const btn of tabButtons) {
    btn.addEventListener("click", () => switchCategory(btn.dataset.category));
  }

  clearGenresBtn.addEventListener("click", () => {
    state.selectedGenresByCategory[state.activeCategory] = [];
    showValidation("");
    renderGenres();
  });

  suggestBtn.addEventListener("click", () => {
    triggerLogoPop();
    fetchSuggestions({ isShowAnother: false });
  });

  showAnotherBtn.addEventListener("click", () => {
    fetchSuggestions({ isShowAnother: true });
  });

  resetSeenBtn.addEventListener("click", () => {
    state.seenByCategory[state.activeCategory] = [];
    saveSeenToSession();
    updateSeenUi();
    showBanner("warning", `Cleared seen history for ${CATEGORY_META[state.activeCategory].label}.`);
  });

  searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (!q) {
      showValidation("Enter a title name to search.");
      return;
    }
    runSearch(q);
  });

  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    clearSearchBtn.classList.add("hidden");
    renderEmptyResults(
      `Explore ${CATEGORY_META[state.activeCategory].label}`,
      "Choose one or more types above and click Suggest, or search for a title by name."
    );
  });

  themeToggleBtn.addEventListener("click", toggleTheme);

  if (regionSelectEl) {
    regionSelectEl.value = state.region;
    regionSelectEl.addEventListener("change", () => {
      state.region = regionSelectEl.value;
      try {
        localStorage.setItem(STORAGE_REGION_KEY, state.region);
      } catch {
        // Ignore storage errors
      }
      loadRegionProviders(state.activeCategory, state.region);
      if (state.currentMode === "search" && state.lastQuery) {
        runSearch(state.lastQuery);
      } else if (state.currentMode === "suggest" && getSelectedIds().length > 0) {
        // Re-fetch current genres without treating it as "show another" skip
        const currentIds = new Set(state.currentItems.map((i) => i.id));
        state.seenByCategory[state.activeCategory] = state.seenByCategory[state.activeCategory].filter(
          (id) => !currentIds.has(id)
        );
        fetchSuggestions({ isShowAnother: false });
      }
    });
  }
  watchLaterOpenBtn.addEventListener("click", openWatchLater);
  watchLaterCloseBtn.addEventListener("click", closeWatchLater);
  drawerBackdrop.addEventListener("click", closeWatchLater);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && watchLaterDrawer.classList.contains("open")) {
      closeWatchLater();
    }
  });

  // Boot
  initTheme();
  updateLogoTheme(state.activeCategory);
  updateWatchLaterBadge();
  updateSeenUi();
  loadGenresForCategory(state.activeCategory);
  loadRegionProviders(state.activeCategory, state.region);
})();
