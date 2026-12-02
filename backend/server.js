const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
require("dotenv").config();

const app = express();

const reviewsRouter = require("./reviews");
const authRouter = require("./auth");
const profilesRouter = require("./profiles");
app.use(cors());
app.use(express.json());

app.use("/api/reviews", reviewsRouter);
app.use("/api/auth", authRouter);
app.use("/api/profile", profilesRouter);

const PORT = process.env.PORT || 5000;

// ============================================================
// CONFIG
// ============================================================

const OMDB_BASE_URL = "https://www.omdbapi.com";
const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_IMAGE_URL = "https://image.tmdb.org/t/p";

const OMDB_API_KEY = process.env.OMDB_API_KEY;
const TMDB_TOKEN = process.env.TMDB_TOKEN;

// ============================================================
// HELPERS
// ============================================================

function hasOMDb() {
  return Boolean(OMDB_API_KEY);
}

function hasTMDB() {
  return Boolean(TMDB_TOKEN);
}

const KNOWN_TV_IDS = new Set([
  2316,   // The Office
  238234, // High Potential
  88785,  // Why Women Kill
  63688,  // Crazy Ex-Girlfriend
  57243,  // Doctor Who
  2919,   // The Tonight Show
  2912,   // Jeopardy!
  60574,  // Peaky Blinders
  1104,   // Mad Men
  1399,   // Game of Thrones
  1396,   // Breaking Bad
]);

function isKnownTvShow(idOrSlug) {
  if (!idOrSlug) return false;
  const num = Number(idOrSlug);
  if (!isNaN(num) && KNOWN_TV_IDS.has(num)) return true;
  const clean = String(idOrSlug).toLowerCase();
  if (clean === "the-office" || clean.includes("the-office")) return true;
  return false;
}

let tmdbBlockedUntil = 0;

async function tmdbRequest(path) {
  if (!TMDB_TOKEN) {
    throw new Error("TMDB_TOKEN is missing from .env");
  }
  if (Date.now() < tmdbBlockedUntil) {
    throw new Error("TMDB temporarily bypassed after timeout");
  }

  try {
    return await fetch(`${TMDB_BASE_URL}${path}`, {
      headers: {
        Authorization: `Bearer ${TMDB_TOKEN}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(2500),
    });
  } catch (err) {
    if (err.name === "TimeoutError" || err.name === "AbortError" || err.cause?.code === "UND_ERR_CONNECT_TIMEOUT") {
      tmdbBlockedUntil = Date.now() + 60_000;
    }
    throw err;
  }
}

// ------------------------------------------------------------
// OMDb request
// ------------------------------------------------------------

async function omdbRequest(params) {
  if (!OMDB_API_KEY) {
    throw new Error("OMDB_API_KEY is missing from .env");
  }

  const searchParams = new URLSearchParams({
    apikey: OMDB_API_KEY,
    ...params,
  });

  return fetch(`${OMDB_BASE_URL}/?${searchParams.toString()}`);
}

// ------------------------------------------------------------
// Convert OMDb search results into a shape your frontend can use
// ------------------------------------------------------------

function normalizeOMDbSearchResults(data) {
  if (!data || data.Response !== "True" || !Array.isArray(data.Search)) {
    return [];
  }

  return data.Search.map((movie) => ({
    // IMPORTANT:
    // Use the OMDb IMDb ID as the route ID.
    // Example: tt0468569
    id: movie.imdbID,

    imdbID: movie.imdbID,

    title: movie.Title || "Untitled",

    release_date:
      movie.Year && movie.Year !== "N/A"
        ? `${movie.Year}-01-01`
        : "",

    year: movie.Year || "",

    // Keep OMDb poster URL.
    Poster:
      movie.Poster && movie.Poster !== "N/A"
        ? movie.Poster
        : null,

    poster:
      movie.Poster && movie.Poster !== "N/A"
        ? movie.Poster
        : null,

    // Useful for the existing frontend if it expects poster_path.
    poster_path: null,

    type: movie.Type || "movie",

    source: "omdb",
  }));
}

// ------------------------------------------------------------
// Convert TMDB search results into the same basic shape
// ------------------------------------------------------------

function normalizeTMDBSearchResults(data) {
  if (!data || !Array.isArray(data.results)) {
    return [];
  }

  return data.results.map((movie) => ({
    id: movie.id,

    tmdbID: movie.id,

    title: movie.title || movie.name || "Untitled",

    release_date:
      movie.release_date ||
      movie.first_air_date ||
      "",

    year:
      movie.release_date?.slice(0, 4) ||
      movie.first_air_date?.slice(0, 4) ||
      "",

    poster_path: movie.poster_path || null,

    poster: movie.poster_path
      ? `/api/image/w500${movie.poster_path}`
      : null,

    Poster: null,

    rating: movie.vote_average
      ? Number(movie.vote_average).toFixed(1)
      : null,

    type: movie.media_type || "movie",

    source: "tmdb",
  }));
}

// ============================================================
// REAL SEARCH HISTORY TRACKER (PERSISTED TO JSON)
// ============================================================

const SEARCH_HISTORY_DIR = path.join(__dirname, "data");
const SEARCH_HISTORY_FILE = path.join(SEARCH_HISTORY_DIR, "search-history.json");

function readSearchHistory() {
  try {
    if (!fs.existsSync(SEARCH_HISTORY_FILE)) {
      return {};
    }
    const raw = fs.readFileSync(SEARCH_HISTORY_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    console.warn("Failed to read search history:", err.message);
    return {};
  }
}

function writeSearchHistory(history) {
  try {
    if (!fs.existsSync(SEARCH_HISTORY_DIR)) {
      fs.mkdirSync(SEARCH_HISTORY_DIR, { recursive: true });
    }
    fs.writeFileSync(SEARCH_HISTORY_FILE, JSON.stringify(history, null, 2), "utf8");
  } catch (err) {
    console.warn("Failed to write search history:", err.message);
  }
}

function recordMovieSearch(query, results) {
  const cleanQuery = String(query || "").trim();
  if (cleanQuery.length < 2 || !Array.isArray(results) || results.length === 0) {
    return;
  }

  // Pick the best match with a poster if possible, otherwise the first result
  const top =
    results.find((r) => r.poster || r.Poster || r.poster_path) || results[0];
  if (!top || !top.title) return;

  const key = String(top.id || top.imdbID || top.title).toLowerCase();
  const history = readSearchHistory();
  const existing = history[key];

  const poster =
    top.poster ||
    (top.Poster && top.Poster !== "N/A" ? top.Poster : null) ||
    (top.poster_path ? `/api/image/w500${top.poster_path}` : null);

  history[key] = {
    id: top.id,
    imdbID: top.imdbID || null,
    title: top.title,
    year: top.year || (top.release_date ? top.release_date.slice(0, 4) : ""),
    rating: top.rating || null,
    poster: poster || existing?.poster || null,
    type: top.type || "movie",
    searchCount: (existing?.searchCount || 0) + 1,
    lastQuery: cleanQuery,
    lastSearchedAt: Date.now(),
  };

  writeSearchHistory(history);
}

// ============================================================
// HEALTH
// ============================================================

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    service: "vouch-api",
    omdb: hasOMDb(),
    tmdb: hasTMDB(),
  });
});

// ============================================================
// SEARCH MOVIES
// ============================================================
//
// ------------------------------------------------------------
// SEARCH: OMDb PRIMARY + SMART RELAXATION + TMDB FALLBACK
// ------------------------------------------------------------

const NUMBER_EQUIVALENTS = [
  { digit: "1", word: "one", roman: "i" },
  { digit: "2", word: "two", roman: "ii" },
  { digit: "3", word: "three", roman: "iii" },
  { digit: "4", word: "four", roman: "iv" },
  { digit: "5", word: "five", roman: "v" },
  { digit: "6", word: "six", roman: "vi" },
  { digit: "7", word: "seven", roman: "vii" },
  { digit: "8", word: "eight", roman: "viii" },
  { digit: "9", word: "nine", roman: "ix" },
  { digit: "10", word: "ten", roman: "x" },
];

function normalizeForSearchMatch(text) {
  let s = String(text || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  // Normalize "part two" / "two" / "ii" -> "2" so "dune 2" matches "Dune: Part Two"
  s = s.replace(/\bpart\s+/g, "");
  for (const { digit, word, roman } of NUMBER_EQUIVALENTS) {
    s = s.replace(new RegExp(`\\b(${word}|${roman})\\b`, "g"), digit);
  }
  return s.replace(/\s+/g, " ").trim();
}

function buildRelaxedSearchQueries(rawQuery) {
  const q = rawQuery.trim();
  const variants = [];
  const seen = new Set([q.toLowerCase()]);

  const add = (candidate) => {
    const c = String(candidate || "").trim();
    if (!c || c.length < 2) return;
    const key = c.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      variants.push(c);
    }
  };

  // Strip trailing noise words like "movie", "film", "series", "show"
  const withoutNoise = q.replace(/\b(movie|film|series|tv\s*show|show)\b$/i, "").trim();
  if (withoutNoise && withoutNoise !== q) add(withoutNoise);

  // Common missing-hyphen / merged-word patterns
  add(q.replace(/\bspiderman\b/gi, "Spider-Man"));
  add(q.replace(/\bxmen\b/gi, "X-Men"));
  add(q.replace(/\bantman\b/gi, "Ant-Man"));
  add(q.replace(/\bironman\b/gi, "Iron Man"));
  add(q.replace(/\bscifi\b/gi, "Sci-Fi"));

  // Replace trailing/standalone numbers with word / "part word" / Roman numeral and vice-versa
  for (const { digit, word, roman } of NUMBER_EQUIVALENTS) {
    const digitRe = new RegExp(`\\b${digit}\\b`, "i");
    if (digitRe.test(q)) {
      add(q.replace(digitRe, `part ${word}`));
      add(q.replace(digitRe, word));
      add(q.replace(digitRe, roman.toUpperCase()));
    }
    const wordRe = new RegExp(`\\b${word}\\b`, "i");
    if (wordRe.test(q)) {
      add(q.replace(wordRe, digit));
      add(q.replace(wordRe, `part ${word}`));
    }
  }

  // Progressive base-title fallback (e.g. "dune 2" -> "dune", "john wick 4" -> "john wick")
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    add(tokens.slice(0, tokens.length - 1).join(" "));
    if (tokens.length >= 3) {
      add(tokens.slice(0, 2).join(" "));
    }
  }

  return variants.slice(0, 5);
}

function scoreSearchCandidate(item, rawQuery) {
  const normQuery = normalizeForSearchMatch(rawQuery);
  const normTitle = normalizeForSearchMatch(item.title || "");
  if (!normQuery || !normTitle) return 0;

  let score = 0;

  if (normTitle === normQuery) {
    score += 120;
  } else if (normTitle.startsWith(normQuery)) {
    score += 75;
  } else if (normTitle.includes(normQuery)) {
    score += 55;
  }

  // Token overlap (handles "dune 2" -> "dune 2" after normalization of "Dune: Part Two")
  const qTokens = normQuery.split(" ").filter(Boolean);
  const tTokens = new Set(normTitle.split(" ").filter(Boolean));
  if (qTokens.length > 0) {
    let matched = 0;
    for (const qt of qTokens) {
      if (tTokens.has(qt)) {
        matched += 1;
      } else {
        for (const tt of tTokens) {
          if (tt.startsWith(qt) || qt.startsWith(tt)) {
            matched += 0.65;
            break;
          }
        }
      }
    }
    score += Math.round((matched / qTokens.length) * 50);
  }

  if (item.poster || item.Poster) score += 18;
  if (item.type === "movie" || item.type === "series") score += 10;

  const yearNum = parseInt(String(item.year || "").slice(0, 4), 10);
  if (!Number.isNaN(yearNum) && yearNum >= 2000) {
    score += Math.min(8, Math.floor((yearNum - 2000) / 4));
  }

  return score;
}

async function omdbSafeJson(params) {
  const res = await omdbRequest(params);
  return res.json();
}

function normalizeSingleOMDbTitle(item) {
  if (!item || item.Response !== "True" || !item.imdbID) return [];
  return normalizeOMDbSearchResults({ Response: "True", Search: [item] });
}

app.get("/api/search/movie", async (req, res) => {
  try {
    const query = String(req.query.query || "").trim();

    if (!query) {
      return res.status(400).json({
        error: "Query is required.",
      });
    }

    // --------------------------------------------------------
    // 1. TRY OMDb (Primary + Smart Relaxation for strict queries)
    // --------------------------------------------------------
    let omdbResponded = false;

    if (hasOMDb()) {
      try {
        console.log(`OMDb search: "${query}"`);

        const collected = new Map();
        const mergeItems = (items) => {
          for (const item of items) {
            if (item?.imdbID && !collected.has(item.imdbID)) {
              collected.set(item.imdbID, item);
            }
          }
        };

        const yearMatch = query.match(/^(.+?)\s+((?:19|20)\d{2})$/);
        let primaryData = null;

        if (yearMatch) {
          const cleanTitle = yearMatch[1].trim();
          const yearParam = yearMatch[2];
          const yearData = await omdbSafeJson({ s: cleanTitle, y: yearParam });
          omdbResponded = true;
          if (yearData.Response === "True" && Array.isArray(yearData.Search)) {
            primaryData = yearData;
          }
        }

        if (!primaryData) {
          primaryData = await omdbSafeJson({ s: query });
          omdbResponded = true;
        }

        if (primaryData.Response === "True" && Array.isArray(primaryData.Search)) {
          mergeItems(normalizeOMDbSearchResults(primaryData));
        } else {
          const errText = String(primaryData.Error || "");
          console.warn("OMDb primary search note:", errText || "No results");

          // Short queries like "f1", "up", "it" trigger "Too many results." in OMDb `s=`
          if (/too many results/i.test(errText) || query.length <= 3) {
            const shortLookups = await Promise.allSettled([
              omdbSafeJson({ t: query }),
              omdbSafeJson({ t: query, type: "movie" }),
              omdbSafeJson({ t: query, type: "series" }),
              omdbSafeJson({ s: `${query} movie` }),
            ]);
            for (const r of shortLookups) {
              if (r.status !== "fulfilled" || !r.value) continue;
              const val = r.value;
              if (Array.isArray(val.Search)) {
                mergeItems(normalizeOMDbSearchResults(val));
              } else if (val.Response === "True") {
                mergeItems(normalizeSingleOMDbTitle(val));
              }
            }
          }
        }

        // If still 0 results (or only 1 result for a multi-word/numbered query like "dune 2"),
        // run relaxed variants ("dune part two", "dune two", "dune") + exact `t=` lookup.
        if (collected.size === 0 || (collected.size <= 1 && /\d|\s/.test(query))) {
          const relaxedQueries = buildRelaxedSearchQueries(query);
          const relaxedCalls = [
            ...(collected.size === 0 ? [omdbSafeJson({ t: query })] : []),
            ...relaxedQueries.map((rq) => omdbSafeJson({ s: rq })),
          ];

          const relaxedResults = await Promise.allSettled(relaxedCalls);
          for (const r of relaxedResults) {
            if (r.status !== "fulfilled" || !r.value) continue;
            const val = r.value;
            if (val.Response === "True" && Array.isArray(val.Search)) {
              mergeItems(normalizeOMDbSearchResults(val));
            } else if (val.Response === "True" && val.imdbID) {
              mergeItems(normalizeSingleOMDbTitle(val));
            }
          }
        }

        if (collected.size > 0) {
          const ranked = Array.from(collected.values()).sort(
            (a, b) => scoreSearchCandidate(b, query) - scoreSearchCandidate(a, query)
          );
          console.log(`OMDb returned ${ranked.length} ranked result(s) for "${query}"`);
          recordMovieSearch(query, ranked);

          return res.json({
            source: "omdb",
            results: ranked,
          });
        }
      } catch (error) {
        console.error("OMDb SEARCH ERROR:", error.message);
      }
    } else {
      console.warn("OMDB_API_KEY is missing. Skipping OMDb search.");
    }

    // --------------------------------------------------------
    // 2. FALL BACK TO TMDB
    // --------------------------------------------------------

    if (hasTMDB()) {
      try {
        console.log(`TMDB fallback search: "${query}"`);

        // Use multi-search to cover movies and series seamlessly
        const response = await tmdbRequest(
          `/search/multi?query=${encodeURIComponent(
            query
          )}&include_adult=false&language=en-US`
        );

        if (!response.ok) {
          const body = await response.text();

          console.error(
            `TMDB search failed: ${response.status}`,
            body
          );

          if (omdbResponded) {
            return res.json({ source: "omdb", results: [] });
          }

          return res.status(response.status).json({
            error: "TMDB search failed.",
          });
        }

        const data = await response.json();
        const filteredResults = {
          ...data,
          results: (data.results || []).filter(
            (item) => item.media_type === "movie" || item.media_type === "tv"
          ),
        };

        const normalized = normalizeTMDBSearchResults(filteredResults);
        recordMovieSearch(query, normalized);

        return res.json({
          source: "tmdb",
          results: normalized,
        });
      } catch (error) {
        console.error("TMDB SEARCH ERROR:", error.message, error.cause || "");
      }
    }

    // If OMDb responded cleanly with no matches (and TMDB is unavailable/timed out),
    // return an empty result list (200) instead of a 503 outage error.
    if (omdbResponded) {
      return res.json({
        source: "omdb",
        results: [],
      });
    }

    // --------------------------------------------------------
    // Nothing available
    // --------------------------------------------------------

    return res.status(503).json({
      error:
        "Movie search is currently unavailable. Configure OMDB_API_KEY or TMDB_TOKEN.",
      results: [],
    });
  } catch (error) {
    console.error("SEARCH ERROR:", error);

    res.status(500).json({
      error: "Failed to search movies.",
      details: error.message,
      results: [],
    });
  }
});

// ============================================================
// TMDB GENRE MAP & MOVIE DISCOVERY ENDPOINTS
// ============================================================

const TMDB_GENRES = {
  action: 28,
  adventure: 12,
  animation: 16,
  comedy: 35,
  crime: 80,
  documentary: 99,
  drama: 18,
  family: 10751,
  fantasy: 14,
  history: 36,
  horror: 27,
  music: 10402,
  mystery: 9648,
  romance: 10749,
  "sci-fi": 878,
  scifi: 878,
  sciencefiction: 878,
  thriller: 53,
  war: 10752,
  western: 37,
};

// ------------------------------------------------------------
// MOST SEARCHED MOVIES (from actual user searches)
// ------------------------------------------------------------
app.get("/api/movies/most-searched", (req, res) => {
  try {
    const history = readSearchHistory();
    const entries = Object.values(history)
      .sort((a, b) => {
        if ((b.searchCount || 0) !== (a.searchCount || 0)) {
          return (b.searchCount || 0) - (a.searchCount || 0);
        }
        return (b.lastSearchedAt || 0) - (a.lastSearchedAt || 0);
      })
      .slice(0, 15);

    res.json({
      results: entries,
      totalTracked: Object.keys(history).length,
    });
  } catch (error) {
    console.error("MOST SEARCHED ERROR:", error);
    res.status(500).json({ error: error.message, results: [], totalTracked: 0 });
  }
});

// ------------------------------------------------------------
// POPULAR GENRES (live from TMDB Discover)
// ------------------------------------------------------------
const POPULAR_GENRE_LIST = [
  { name: "Action", slug: "action" },
  { name: "Sci-Fi", slug: "sci-fi" },
  { name: "Drama", slug: "drama" },
  { name: "Comedy", slug: "comedy" },
  { name: "Thriller", slug: "thriller" },
  { name: "Horror", slug: "horror" },
];

app.get("/api/movies/popular-genres", async (req, res) => {
  try {
    if (!hasTMDB()) {
      return res.status(503).json({
        error: "TMDB_TOKEN is required for popular genres.",
        shelves: [],
      });
    }

    const requested = req.query.genres
      ? String(req.query.genres)
          .split(",")
          .map((g) => g.trim().toLowerCase())
          .filter(Boolean)
      : ["action", "sci-fi", "drama", "comedy"];

    const genreConfigs = requested
      .map((slug) => POPULAR_GENRE_LIST.find((g) => g.slug === slug) || { name: slug, slug })
      .filter((g) => TMDB_GENRES[g.slug]);

    const shelves = await Promise.all(
      genreConfigs.map(async (g) => {
        try {
          const genreId = TMDB_GENRES[g.slug];
          const response = await tmdbRequest(
            `/discover/movie?with_genres=${genreId}&sort_by=popularity.desc&include_adult=false&language=en-US&page=1`
          );
          if (!response.ok) return { genre: g.name, slug: g.slug, movies: [] };
          const data = await response.json();
          const movies = (data.results || []).slice(0, 15).map((m) => ({
            id: m.id,
            tmdbID: m.id,
            title: m.title || "Untitled",
            year: m.release_date?.slice(0, 4) || "",
            rating: m.vote_average ? Number(m.vote_average).toFixed(1) : null,
            poster: m.poster_path ? `/api/image/w500${m.poster_path}` : null,
            poster_path: m.poster_path || null,
            genres: [g.name],
            type: "movie",
          }));
          return { genre: g.name, slug: g.slug, movies };
        } catch {
          return { genre: g.name, slug: g.slug, movies: [] };
        }
      })
    );

    res.json({
      shelves: shelves.filter((s) => s.movies.length > 0),
    });
  } catch (error) {
    console.error("POPULAR GENRES ERROR:", error);
    res.status(500).json({ error: error.message, shelves: [] });
  }
});

// ------------------------------------------------------------
// LATEST RELEASES FILTER & OMDb FALLBACK (NO OLD MOVIES)
// ------------------------------------------------------------
const LATEST_RELEASE_SEED_TITLES = [
  "Project Hail Mary",
  "The Odyssey",
  "The Hunger Games: Sunrise on the Reaping",
  "Avengers: Doomsday",
  "Violent Night 2",
  "Supergirl",
  "Toy Story 5",
  "Wildwood",
  "Ramayana",
  "Behemoth!",
  "The Man With the Bag",
  "La Bola Negra",
];

let omdbLatestCache = { fetchedAt: 0, results: [] };

function isLatestReleaseItem(item) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const sixMonthsAgoMs = now.getTime() - 180 * 24 * 60 * 60 * 1000;

  if (item?.release_date) {
    const ts = Date.parse(item.release_date);
    if (!Number.isNaN(ts)) {
      return ts >= sixMonthsAgoMs;
    }
  }
  const y = parseInt(item?.year, 10);
  return !Number.isNaN(y) && y >= currentYear;
}

function filterAndSortLatestReleases(items) {
  return (Array.isArray(items) ? items : [])
    .filter(isLatestReleaseItem)
    .sort((a, b) => {
      const ta = a?.release_date ? Date.parse(a.release_date) || 0 : 0;
      const tb = b?.release_date ? Date.parse(b.release_date) || 0 : 0;
      return tb - ta;
    });
}

async function getOmdbLatestReleasesFallback() {
  const now = Date.now();
  if (omdbLatestCache.results.length > 0 && now - omdbLatestCache.fetchedAt < 6 * 60 * 60 * 1000) {
    return omdbLatestCache.results;
  }
  if (!hasOMDb()) return [];

  const currentYear = String(new Date().getFullYear());
  const fetched = await Promise.all(
    LATEST_RELEASE_SEED_TITLES.map(async (title) => {
      try {
        const res = await omdbRequest({ t: title, y: currentYear, plot: "short" });
        const d = await res.json();
        if (d.Response !== "True" || !d.imdbID) return null;
        const poster =
          d.Poster && d.Poster !== "N/A"
            ? d.Poster.includes("media-amazon.com")
              ? `/api/image/omdb?url=${encodeURIComponent(d.Poster)}`
              : d.Poster
            : null;
        const parsedDate =
          d.Released && d.Released !== "N/A" && !Number.isNaN(Date.parse(d.Released))
            ? new Date(d.Released).toISOString().slice(0, 10)
            : `${currentYear}-01-01`;
        return {
          id: d.imdbID,
          imdbID: d.imdbID,
          title: d.Title || title,
          year: d.Year || currentYear,
          release_date: parsedDate,
          rating: d.imdbRating && d.imdbRating !== "N/A" ? d.imdbRating : null,
          poster,
          image: poster,
          genres: d.Genre && d.Genre !== "N/A" ? d.Genre.split(",").map((g) => g.trim()) : [],
          overview: d.Plot && d.Plot !== "N/A" ? d.Plot : "",
          type: d.Type || "movie",
          source: "omdb",
        };
      } catch {
        return null;
      }
    })
  );

  const valid = filterAndSortLatestReleases(fetched.filter(Boolean));
  if (valid.length > 0) {
    omdbLatestCache = { fetchedAt: now, results: valid };
  }
  return valid;
}

// ------------------------------------------------------------
// TRENDING MOVIES
// ------------------------------------------------------------
app.get("/api/movies/trending", async (req, res) => {
  try {
    const timeWindow = req.query.timeWindow === "day" ? "day" : "week";
    const latestOnly = req.query.latestOnly === "1" || req.query.latestOnly === "true";

    if (hasTMDB()) {
      try {
        const response = await tmdbRequest(`/trending/movie/${timeWindow}`);

        if (response.ok) {
          const data = await response.json();
          const normalized = normalizeTMDBSearchResults(data);
          return res.json({
            source: "tmdb",
            results: latestOnly ? filterAndSortLatestReleases(normalized) : normalized,
          });
        }
      } catch (e) {
        console.warn("TMDB trending fallback:", e.message);
      }
    }

    const omdbLatest = await getOmdbLatestReleasesFallback();
    if (omdbLatest.length > 0) {
      return res.json({
        source: "omdb",
        results: omdbLatest,
      });
    }

    return res.status(503).json({
      error: "Trending movies unavailable.",
      results: [],
    });
  } catch (error) {
    console.error("TRENDING ERROR:", error);
    res.status(500).json({ error: error.message, results: [] });
  }
});

// ------------------------------------------------------------
// NEW RELEASES / NOW PLAYING
// ------------------------------------------------------------
app.get("/api/movies/new-releases", async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;

    if (hasTMDB()) {
      try {
        const response = await tmdbRequest(`/movie/now_playing?language=en-US&page=${page}`);

        if (response.ok) {
          const data = await response.json();
          const latest = filterAndSortLatestReleases(normalizeTMDBSearchResults(data));
          if (latest.length > 0) {
            return res.json({
              source: "tmdb",
              results: latest,
            });
          }
        }
      } catch (e) {
        console.warn("TMDB new-releases fallback:", e.message);
      }
    }

    const omdbLatest = await getOmdbLatestReleasesFallback();
    if (omdbLatest.length > 0) {
      return res.json({
        source: "omdb",
        results: omdbLatest,
      });
    }

    return res.status(503).json({
      error: "New releases unavailable.",
      results: [],
    });
  } catch (error) {
    console.error("NEW RELEASES ERROR:", error);
    res.status(500).json({ error: error.message, results: [] });
  }
});

// ------------------------------------------------------------
// DISCOVER MOVIES
// ------------------------------------------------------------
app.get("/api/movies/discover", async (req, res) => {
  try {
    const { genre, sortBy = "popularity.desc", page = 1 } = req.query;

    if (hasTMDB()) {
      const params = new URLSearchParams({
        include_adult: "false",
        include_video: "false",
        language: "en-US",
        page: String(page),
        sort_by: String(sortBy),
      });

      if (genre) {
        const genreId = TMDB_GENRES[genre.toLowerCase()] || genre;
        params.append("with_genres", String(genreId));
      }

      const response = await tmdbRequest(`/discover/movie?${params.toString()}`);

      if (response.ok) {
        const data = await response.json();
        return res.json({
          source: "tmdb",
          results: normalizeTMDBSearchResults(data),
        });
      }
    }

    return res.status(503).json({
      error: "Discover unavailable.",
      results: [],
    });
  } catch (error) {
    console.error("DISCOVER ERROR:", error);
    res.status(500).json({ error: error.message, results: [] });
  }
});

// ------------------------------------------------------------
// CATEGORY MOVIES (for Category.jsx)
// ------------------------------------------------------------
app.get("/api/movies/category/:subcategory", async (req, res) => {
  try {
    const sub = (req.params.subcategory || "").toLowerCase();
    const genreId = TMDB_GENRES[sub];

    if (hasTMDB() && genreId) {
      const response = await tmdbRequest(
        `/discover/movie?with_genres=${genreId}&sort_by=popularity.desc&include_adult=false&language=en-US`
      );

      if (response.ok) {
        const data = await response.json();
        const movies = (data.results || []).map((m) => ({
          id: m.id,
          title: m.title || "Untitled",
          year: m.release_date?.slice(0, 4) || "",
          rating: m.vote_average ? Number(m.vote_average).toFixed(1) : "—",
          image: m.poster_path ? `/api/image/w500${m.poster_path}` : null,
        }));

        return res.json({
          movies,
          totalResults: data.total_results || movies.length,
        });
      }
    }

    return res.status(503).json({
      error: "Category unavailable.",
      movies: [],
      totalResults: 0,
    });
  } catch (error) {
    console.error("CATEGORY ERROR:", error);
    res.status(500).json({ error: error.message, movies: [], totalResults: 0 });
  }
});

// ============================================================
// MOVIE DETAILS
// ============================================================
//
// IMPORTANT:
//
// /api/movie/tt0468569
//        ↑
//        OMDb IMDb ID
//
// /api/movie/550
//        ↑
//        TMDB numeric ID
//
// This route automatically determines which database to use.
//

function isUpcomingRelease(releaseDate, year, explicitFlag = false) {
  if (explicitFlag) return true;
  if (releaseDate) {
    const parsed = Date.parse(releaseDate);
    if (!Number.isNaN(parsed)) {
      return parsed > Date.now();
    }
  }
  if (!year || String(year).toUpperCase() === "TBA") return true;
  const numYear = Number(year);
  if (!Number.isNaN(numYear) && numYear > new Date().getFullYear()) return true;
  return false;
}

const CURATED_MOVIE_SERIES = [
  {
    name: "Dune Collection",
    parts: [
      { id: 438631, title: "Dune", year: "2021", poster: "/api/image/w500/d5NXSklXo0qyIYkgV94XAgMIckC.jpg" },
      { id: 693134, title: "Dune: Part Two", year: "2024", poster: "/api/image/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg" },
      { id: 1170608, title: "Dune: Part Three", year: "2026", release_date: "2026-12-18", upcoming: true, poster: null },
    ],
  },
  {
    name: "The Dark Knight Collection",
    parts: [
      { id: 272, title: "Batman Begins", year: "2005", poster: "/api/image/w500/4MpN4kIEqUjW8OPtOQJXlTdHiJV.jpg" },
      { id: 155, title: "The Dark Knight", year: "2008", poster: "/api/image/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg" },
      { id: 49026, title: "The Dark Knight Rises", year: "2012", poster: "/api/image/w500/hr0L2aueqlP2BYUblTTjmtn0hw4.jpg" },
    ],
  },
  {
    name: "The Amazing Spider-Man Collection",
    parts: [
      { id: 1930, title: "The Amazing Spider-Man", year: "2012", poster: "/api/image/w500/fSbqPbqXa7ePo8bcnZYN9AHv6zA.jpg" },
      { id: 102382, title: "The Amazing Spider-Man 2", year: "2014", poster: "/api/image/w500/c3e9e18SSlvFd1cQaGmUj5tqL5P.jpg" },
    ],
  },
  {
    name: "Spider-Verse Collection",
    parts: [
      { id: 324857, title: "Spider-Man: Into the Spider-Verse", year: "2018", poster: "/api/image/w500/iiZZdoQBEYBv6id8su7ImL0oCbD.jpg" },
      { id: 569094, title: "Spider-Man: Across the Spider-Verse", year: "2023", poster: "/api/image/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg" },
      { id: 911916, title: "Spider-Man: Beyond the Spider-Verse", year: "2027", release_date: "2027-06-18", upcoming: true, poster: null },
    ],
  },
  {
    name: "Blade Runner Collection",
    parts: [
      { id: 78, title: "Blade Runner", year: "1982", poster: "/api/image/w500/63N9uy8nd9j7Eog2axPQ8lbr3Wj.jpg" },
      { id: 335984, title: "Blade Runner 2049", year: "2017", poster: "/api/image/w500/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg" },
    ],
  },
  {
    name: "John Wick Collection",
    parts: [
      { id: 245891, title: "John Wick", year: "2014", poster: "/api/image/w500/fZPSd91yGE9fCcCe6OoQr6E3Bev.jpg" },
      { id: 324552, title: "John Wick: Chapter 2", year: "2017", poster: "/api/image/w500/hXWBc0ioZP3cN4zCu6SN3YHXZVO.jpg" },
      { id: 458156, title: "John Wick: Chapter 3 - Parabellum", year: "2019", poster: "/api/image/w500/ziEuG1essDuWuC5lpWUaw1uXY2O.jpg" },
      { id: 603692, title: "John Wick: Chapter 4", year: "2023", poster: "/api/image/w500/vZloFAK7NmvMGKE7VkF5UHaz0I.jpg" },
    ],
  },
  {
    name: "The Godfather Collection",
    parts: [
      { id: 238, title: "The Godfather", year: "1972", poster: "/api/image/w500/3bhkrj58Vtu7enYsRolD1fZdja1.jpg" },
      { id: 240, title: "The Godfather Part II", year: "1974", poster: "/api/image/w500/hek3koDUyRQk7FIhPXsa6mT2Zc3.jpg" },
      { id: 242, title: "The Godfather Part III", year: "1990", poster: "/api/image/w500/lm3pQ2QoQ16pextRsmnUbG2onES.jpg" },
    ],
  },
  {
    name: "The Matrix Collection",
    parts: [
      { id: 603, title: "The Matrix", year: "1999", poster: "/api/image/w500/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg" },
      { id: 604, title: "The Matrix Reloaded", year: "2003", poster: "/api/image/w500/9TGHDvWrqKBzwDxDodHYXEmOE6J.jpg" },
      { id: 605, title: "The Matrix Revolutions", year: "2003", poster: "/api/image/w500/t1wm4PgOQ8e4z1C6tk1yDNrps4T.jpg" },
    ],
  },
  {
    name: "The Lord of the Rings Collection",
    parts: [
      { id: 120, title: "The Lord of the Rings: The Fellowship of the Ring", year: "2001", poster: "/api/image/w500/6oom5QYQ2yQTMJIbnvbkBL9cHo6.jpg" },
      { id: 121, title: "The Lord of the Rings: The Two Towers", year: "2002", poster: "/api/image/w500/5VTN0pR8gcqV3EPUHHfMGnJYN9L.jpg" },
      { id: 122, title: "The Lord of the Rings: The Return of the King", year: "2003", poster: "/api/image/w500/rCzpDGLbOoPwLjy3OAm5NUPOTrC.jpg" },
    ],
  },
  {
    name: "Top Gun Collection",
    parts: [
      { id: 744, title: "Top Gun", year: "1986", poster: "/api/image/w500/xUuHj3CgmZQ9P2cMaqQs4J0d4Zc.jpg" },
      { id: 361743, title: "Top Gun: Maverick", year: "2022", poster: "/api/image/w500/62HCnUTziyWcpDaBO2i1DX17ljH.jpg" },
    ],
  },
  {
    name: "Gladiator Collection",
    parts: [
      { id: 98, title: "Gladiator", year: "2000", poster: "/api/image/w500/ty8TGRuvJLPUmAR1H1nRIsgwvim.jpg" },
      { id: 558449, title: "Gladiator II", year: "2024", poster: "/api/image/w500/2cxhvwyEwRlysAmRH4iodkvo0z5.jpg" },
    ],
  },
  {
    name: "Inside Out Collection",
    parts: [
      { id: 150540, title: "Inside Out", year: "2015", poster: "/api/image/w500/2H1TmgdfNtsKlU9jKdeNyYL5y8T.jpg" },
      { id: 1022789, title: "Inside Out 2", year: "2024", poster: "/api/image/w500/vpnVM9B6NMmQpWeZvzLvDESb2QY.jpg" },
    ],
  },
];

function getCuratedSeriesFallback(movieData) {
  const mId = Number(movieData?.tmdbID || movieData?.id);
  const mTitle = String(movieData?.Title || movieData?.title || "")
    .trim()
    .toLowerCase();

  for (const col of CURATED_MOVIE_SERIES) {
    const idx = col.parts.findIndex(
      (p) =>
        (mId && Number(p.id) === mId) ||
        (mTitle && p.title.toLowerCase() === mTitle)
    );
    if (idx !== -1) {
      const mapCuratedPart = (p) => ({
        ...p,
        type: "movie",
        upcoming: isUpcomingRelease(p.release_date, p.year, p.upcoming),
      });
      const prequels = col.parts.slice(0, idx).map(mapCuratedPart);
      const sequels = col.parts.slice(idx + 1).map(mapCuratedPart);
      if (prequels.length > 0 || sequels.length > 0) {
        return {
          name: col.name,
          prequels,
          sequels,
          prequel: prequels[prequels.length - 1] || null,
          sequel: sequels[0] || null,
        };
      }
    }
  }
  return null;
}

async function getMovieSeriesLinks(tmdbData) {
  try {
    const colId = tmdbData?.belongs_to_collection?.id;
    if (colId && hasTMDB()) {
      const colRes = await tmdbRequest(`/collection/${colId}?language=en-US`);
      if (colRes.ok) {
        const col = await colRes.json();
        const parts = Array.isArray(col.parts) ? col.parts : [];
        if (parts.length >= 2) {
          const sorted = [...parts].sort((a, b) => {
            const da = a.release_date ? Date.parse(a.release_date) : Number.MAX_SAFE_INTEGER;
            const db = b.release_date ? Date.parse(b.release_date) : Number.MAX_SAFE_INTEGER;
            return da - db;
          });

          const idx = sorted.findIndex((p) => Number(p.id) === Number(tmdbData.id));
          if (idx !== -1) {
            const formatPart = (p) => ({
              id: p.id,
              tmdbID: p.id,
              title: p.title || p.name || "Untitled",
              year: p.release_date ? p.release_date.slice(0, 4) : "TBA",
              releaseDate: p.release_date || null,
              upcoming: isUpcomingRelease(p.release_date, p.release_date?.slice(0, 4)),
              poster: p.poster_path ? `/api/image/w500${p.poster_path}` : null,
              type: "movie",
            });

            const prequels = sorted.slice(0, idx).map(formatPart);
            const sequels = sorted.slice(idx + 1).map(formatPart);
            if (prequels.length > 0 || sequels.length > 0) {
              return {
                name: col.name || tmdbData.belongs_to_collection.name || "Series",
                prequels,
                sequels,
                prequel: prequels[prequels.length - 1] || null,
                sequel: sequels[0] || null,
              };
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn("Movie series lookup error:", err.message);
  }
  return getCuratedSeriesFallback(tmdbData);
}

app.get(["/api/movie/:id", "/api/tv/:id", "/api/title/:id"], async (req, res) => {
  const movieId = String(req.params.id || "").trim();

  if (!movieId) {
    return res.status(400).json({
      error: "Movie ID is required.",
    });
  }

  // Extract trailing numeric/IMDb ID from slug (e.g. "the-dark-knight-155" -> "155")
  const trailingMatch = movieId.match(/-(\d+|tt\d+)$/i);
  const effectiveId = trailingMatch ? trailingMatch[1] : movieId;
  const wantsTv = req.path.startsWith("/api/tv") || req.query.type === "tv" || isKnownTvShow(effectiveId);

  // ==========================================================
  // OMDb IMDb ID
  // ==========================================================
  //
  // IMDb IDs look like:
  //
  // tt0468569
  // tt1375666
  // tt0816692
  //
  // ==========================================================

  const isIMDbId = /^tt\d+$/i.test(effectiveId);

  if (isIMDbId) {
    // --------------------------------------------------------
    // Try OMDb
    // --------------------------------------------------------

    if (hasOMDb()) {
      try {
        console.log(`OMDb movie request: ${effectiveId}`);

        const response = await omdbRequest({
          i: effectiveId,
          plot: "full",
        });

        const data = await response.json();

        // Successful OMDb response
        if (data.Response === "True") {
          // If TMDB is available, enrich with trailers (videos), credits, and backdrops
          if (hasTMDB()) {
            try {
              let tmdbId = null;
              const findRes = await tmdbRequest(`/find/${encodeURIComponent(data.imdbID || effectiveId)}?external_source=imdb_id`);
              if (findRes.ok) {
                const findJson = await findRes.json();
                if (Array.isArray(findJson.movie_results) && findJson.movie_results.length > 0) {
                  tmdbId = findJson.movie_results[0].id;
                }
              }

              if (!tmdbId && data.Title) {
                const searchRes = await tmdbRequest(`/search/movie?query=${encodeURIComponent(data.Title)}&language=en-US`);
                if (searchRes.ok) {
                  const searchJson = await searchRes.json();
                  if (Array.isArray(searchJson.results) && searchJson.results.length > 0) {
                    tmdbId = searchJson.results[0].id;
                  }
                }
              }

              if (tmdbId) {
                const detailsRes = await tmdbRequest(`/movie/${tmdbId}?append_to_response=credits,videos,recommendations,watch/providers&language=en-US&include_video_language=en,null`);
                if (detailsRes.ok) {
                  const tmdbData = await detailsRes.json();
                  const series = await getMovieSeriesLinks(tmdbData);
                  return res.json({
                    ...tmdbData,
                    ...data,
                    videos: tmdbData.videos || null,
                    credits: tmdbData.credits || null,
                    watch_providers: tmdbData["watch/providers"] || tmdbData.watch_providers || null,
                    backdrop_path: tmdbData.backdrop_path || null,
                    poster_path: tmdbData.poster_path || null,
                    tmdbID: tmdbData.id,
                    id: data.imdbID || tmdbData.id,
                    series,
                    source: "omdb+tmdb",
                  });
                }
              }
            } catch (enrichErr) {
              console.warn("Could not enrich OMDb movie with TMDB details:", enrichErr.message);
            }
          }

          return res.json({
            ...data,

            // Helpful metadata for frontend/debugging
            series: getCuratedSeriesFallback(data),
            source: "omdb",
            id: data.imdbID || movieId,
          });
        }

        console.warn(
          `OMDb could not find ${movieId}:`,
          data.Error || "Unknown error"
        );
      } catch (error) {
        console.error(
          `OMDb MOVIE ERROR (${movieId}):`,
          error.message
        );
      }
    } else {
      console.warn(
        "OMDB_API_KEY is missing. Skipping OMDb."
      );
    }

    // --------------------------------------------------------
    // OMDb failed.
    //
    // IMDb IDs cannot directly be sent to TMDB's:
    //
    // /movie/:id
    //
    // because TMDB expects its own numeric movie ID.
    //
    // So we use TMDB's find endpoint to translate:
    //
    // tt0468569
    //      ↓
    // TMDB
    //      ↓
    // numeric TMDB ID
    //
    // --------------------------------------------------------

    if (hasTMDB()) {
      try {
        console.log(
          `TMDB fallback lookup for IMDb ID: ${movieId}`
        );

        const response = await tmdbRequest(
          `/find/${encodeURIComponent(
            movieId
          )}?external_source=imdb_id`
        );

        if (!response.ok) {
          const body = await response.text();

          console.error(
            `TMDB find failed: ${response.status}`,
            body
          );

          return res.status(response.status).json({
            error: "Movie lookup failed.",
          });
        }

        const data = await response.json();

        const movie =
          data.movie_results &&
          data.movie_results.length > 0
            ? data.movie_results[0]
            : null;

        if (!movie) {
          return res.status(404).json({
            error: "Movie not found.",
            id: movieId,
          });
        }

        try {
          const fullRes = await tmdbRequest(
            `/movie/${movie.id}?append_to_response=credits,videos,recommendations,watch/providers&language=en-US&include_video_language=en,null`
          );
          if (fullRes.ok) {
            const detailed = await fullRes.json();
            const series = await getMovieSeriesLinks(detailed);
            return res.json({
              ...detailed,
              source: "tmdb",
              imdbID: movieId,
              id: detailed.id,
              series,
              watch_providers: detailed["watch/providers"] || detailed.watch_providers || null,
            });
          }
        } catch (detailErr) {
          console.warn("TMDB full detail lookup failed:", detailErr.message);
        }

        return res.json({
          ...movie,

          source: "tmdb",

          // Preserve the original IMDb ID
          imdbID: movieId,

          id: movie.id,
        });
      } catch (error) {
        console.error(
          `TMDB IMDb FALLBACK ERROR (${movieId}):`,
          error.message
        );
      }
    }

    return res.status(404).json({
      error: "Movie not found.",
      id: movieId,
    });
  }

  // ==========================================================
  // TMDB numeric ID
  // ==========================================================
  //
  // Example:
  //
  // /api/movie/550
  //
  // ==========================================================

  if (/^\d+$/.test(effectiveId)) {
    if (!hasTMDB()) {
      return res.status(500).json({
        error:
          "TMDB_TOKEN is missing from .env. Cannot load numeric TMDB ID.",
      });
    }

    try {
      console.log(`TMDB request: ${effectiveId} (wantsTv: ${wantsTv})`);

      const primaryEndpoint = wantsTv ? "tv" : "movie";
      const fallbackEndpoint = wantsTv ? "movie" : "tv";

      let isTv = wantsTv;
      let response = await tmdbRequest(
        `/${primaryEndpoint}/${encodeURIComponent(
          effectiveId
        )}?append_to_response=credits,videos,recommendations,watch/providers&language=en-US&include_video_language=en,null`
      );

      // If not found in primary endpoint, try the other endpoint
      if (!response.ok && response.status === 404) {
        console.log(`TMDB item not found on /${primaryEndpoint}/${effectiveId}, trying /${fallbackEndpoint}...`);
        const fallbackRes = await tmdbRequest(
          `/${fallbackEndpoint}/${encodeURIComponent(
            effectiveId
          )}?append_to_response=credits,videos,recommendations,watch/providers&language=en-US&include_video_language=en,null`
        );
        if (fallbackRes.ok) {
          response = fallbackRes;
          isTv = !wantsTv;
        }
      }

      if (!response.ok) {
        const body = await response.text();

        console.error(
          `TMDB item failed: ${response.status}`,
          body
        );

        return res.status(response.status).json({
          error: "Failed to get title details from TMDB.",
        });
      }

      const data = await response.json();
      const series = !isTv ? await getMovieSeriesLinks(data) : null;

      return res.json({
        ...data,
        title: data.name || data.title || data.original_name || data.original_title,
        release_date: data.first_air_date || data.release_date,
        runtime: Array.isArray(data.episode_run_time) && data.episode_run_time.length > 0
          ? `${data.episode_run_time[0]}m`
          : data.runtime || "45m",
        source: "tmdb",
        media_type: isTv ? "tv" : "movie",
        tmdbID: data.id,
        series,
        watch_providers: data["watch/providers"] || data.watch_providers || null,
      });
    } catch (error) {
      console.error(
        `TMDB ITEM ERROR (${effectiveId}):`,
        error.message
      );

      return res.status(500).json({
        error: "Failed to get title details.",
        details: error.message,
      });
    }
  }

  // ==========================================================
  // Slug / Title Search Fallback (e.g. /api/movie/the-dark-knight)
  // ==========================================================
  if (hasTMDB() || hasOMDb()) {
    try {
      const searchTitle = effectiveId.replace(/-/g, " ");
      console.log(`Searching title fallback for slug: "${searchTitle}"`);
      if (hasTMDB()) {
        const searchRes = await tmdbRequest(`/search/multi?query=${encodeURIComponent(searchTitle)}&language=en-US`);
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          if (Array.isArray(searchData.results) && searchData.results.length > 0) {
            const topMatch =
              searchData.results.find((r) => r.media_type === "movie" || r.media_type === "tv") ||
              searchData.results[0];
            const endpoint = topMatch.media_type === "tv" ? "tv" : "movie";
            const detailsRes = await tmdbRequest(`/${endpoint}/${topMatch.id}?append_to_response=credits,videos,recommendations,watch/providers&language=en-US&include_video_language=en,null`);
            if (detailsRes.ok) {
              const details = await detailsRes.json();
              const series = endpoint === "movie" ? await getMovieSeriesLinks(details) : null;
              return res.json({
                ...details,
                title: details.name || details.title || details.original_name,
                release_date: details.first_air_date || details.release_date,
                runtime: Array.isArray(details.episode_run_time) && details.episode_run_time.length > 0
                  ? `${details.episode_run_time[0]}m`
                  : details.runtime || "45m",
                source: "tmdb",
                media_type: endpoint,
                tmdbID: details.id,
                series,
                watch_providers: details["watch/providers"] || details.watch_providers || null,
              });
            }
          }
        }
      }
      if (hasOMDb()) {
        const omdbRes = await omdbRequest({ t: searchTitle, plot: "full" });
        const omdbData = await omdbRes.json();
        if (omdbData.Response === "True") {
          return res.json({
            ...omdbData,
            series: getCuratedSeriesFallback(omdbData),
            source: "omdb",
            id: omdbData.imdbID,
          });
        }
      }
    } catch (slugErr) {
      console.error("Slug fallback error:", slugErr);
    }
  }

  // ==========================================================
  // Unknown ID format
  // ==========================================================

  return res.status(400).json({
    error:
      "Invalid movie ID. Expected an IMDb ID such as tt0468569 or a numeric TMDB ID.",
  });
});

// ============================================================
// RATINGS COMPARISON ENRICHMENT (OMDb: IMDb, Rotten Tomatoes, Metacritic)
// ============================================================

const ratingsCache = new Map();

app.get("/api/ratings", async (req, res) => {
  try {
    const title = String(req.query.title || "").trim();
    const year = String(req.query.year || "").trim();
    const imdbId = String(req.query.imdbId || "").trim();

    if (!title && !imdbId) {
      return res.json({ Ratings: [], imdbRating: null, Metascore: null });
    }

    const cacheKey = imdbId
      ? `id:${imdbId.toLowerCase()}`
      : `t:${title.toLowerCase()}|${year}`;
    if (ratingsCache.has(cacheKey)) {
      return res.json(ratingsCache.get(cacheKey));
    }

    if (!hasOMDb()) {
      return res.json({ Ratings: [], imdbRating: null, Metascore: null });
    }

    let data = null;
    if (imdbId && /^tt\d+$/i.test(imdbId)) {
      const r = await omdbRequest({ i: imdbId });
      const j = await r.json();
      if (j.Response === "True") data = j;
    }

    if (!data && title) {
      const params = year && /^\d{4}$/.test(year) ? { t: title, y: year } : { t: title };
      const r = await omdbRequest(params);
      const j = await r.json();
      if (j.Response === "True") {
        data = j;
      } else if (params.y) {
        const r2 = await omdbRequest({ t: title });
        const j2 = await r2.json();
        if (j2.Response === "True") data = j2;
      }
    }

    const result = {
      Ratings: Array.isArray(data?.Ratings) ? data.Ratings : [],
      imdbRating: data?.imdbRating && data.imdbRating !== "N/A" ? data.imdbRating : null,
      Metascore: data?.Metascore && data.Metascore !== "N/A" ? data.Metascore : null,
      imdbID: data?.imdbID || imdbId || null,
      Actors: data?.Actors && data.Actors !== "N/A" ? data.Actors : null,
      Director: data?.Director && data.Director !== "N/A" ? data.Director : null,
      Writer: data?.Writer && data.Writer !== "N/A" ? data.Writer : null,
      Plot: data?.Plot && data.Plot !== "N/A" ? data.Plot : null,
      Runtime: data?.Runtime && data.Runtime !== "N/A" ? data.Runtime : null,
      Genre: data?.Genre && data.Genre !== "N/A" ? data.Genre : null,
      Released: data?.Released && data.Released !== "N/A" ? data.Released : null,
      Language: data?.Language && data.Language !== "N/A" ? data.Language : null,
      Rated: data?.Rated && data.Rated !== "N/A" ? data.Rated : null,
    };

    if (ratingsCache.size >= 500) {
      const first = ratingsCache.keys().next().value;
      ratingsCache.delete(first);
    }
    ratingsCache.set(cacheKey, result);
    res.json(result);
  } catch (err) {
    console.warn("RATINGS LOOKUP ERROR:", err.message);
    res.json({ Ratings: [], imdbRating: null, Metascore: null });
  }
});

// ============================================================
// TRAILER LOOKUP FALLBACK (TMDB + YouTube search)
// ============================================================

const trailerCache = new Map();

app.get("/api/trailer", async (req, res) => {
  try {
    const title = String(req.query.title || "").trim();
    const year = String(req.query.year || "").trim();
    const type = String(req.query.type || "").trim().toLowerCase();
    if (!title) {
      return res.json({ key: null, videoId: null });
    }

    const cacheKey = `${type}|${title.toLowerCase()}|${year}`;
    if (trailerCache.has(cacheKey)) {
      const cached = trailerCache.get(cacheKey);
      return res.json({ key: cached, videoId: cached });
    }

    let videoKey = null;

    if (type !== "game" && hasTMDB()) {
      try {
        const searchRes = await tmdbRequest(
          `/search/multi?query=${encodeURIComponent(title)}&include_adult=false&language=en-US`
        );
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          const match = (searchData.results || []).find(
            (r) => r.media_type === "movie" || r.media_type === "tv"
          );
          if (match?.id) {
            const ep = match.media_type === "tv" ? "tv" : "movie";
            const vidRes = await tmdbRequest(
              `/${ep}/${match.id}/videos?include_video_language=en,null`
            );
            if (vidRes.ok) {
              const vidData = await vidRes.json();
              const vids = vidData.results || [];
              const found =
                vids.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.key) ||
                vids.find((v) => v.site === "YouTube" && v.key);
              if (found) videoKey = found.key;
            }
          }
        }
      } catch (e) {
        console.warn("TMDB trailer lookup error:", e.message);
      }
    }

    if (!videoKey) {
      try {
        const ytQuery =
          type === "game"
            ? `${title} ${year} official game trailer`.trim()
            : `${title} ${year} official trailer`.trim();
        const ytRes = await fetch(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(ytQuery)}`,
          {
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
              "Accept-Language": "en-US,en;q=0.9",
            },
          }
        );
        if (ytRes.ok) {
          const html = await ytRes.text();
          const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
          if (match && match[1]) {
            videoKey = match[1];
          }
        }
      } catch (e) {
        console.warn("YouTube trailer fallback error:", e.message);
      }
    }

    if (trailerCache.size >= 500) {
      const firstKey = trailerCache.keys().next().value;
      trailerCache.delete(firstKey);
    }
    trailerCache.set(cacheKey, videoKey);

    return res.json({ key: videoKey, videoId: videoKey });
  } catch (error) {
    console.error("TRAILER ENDPOINT ERROR:", error);
    return res.json({ key: null });
  }
});

// ============================================================
// IGDB / TWITCH OAUTH & GAMING API
// ============================================================

const IGDB_CLIENT_ID = process.env.IGDB_CLIENT_ID;
const IGDB_CLIENT_SECRET = process.env.IGDB_CLIENT_SECRET;
const IGDB_BASE_URL = "https://api.igdb.com/v4";

let igdbToken = null;
let igdbTokenExpiresAt = 0;

async function getIGDBToken() {
  if (!IGDB_CLIENT_ID || !IGDB_CLIENT_SECRET) {
    throw new Error("IGDB credentials missing. Please set IGDB_CLIENT_ID and IGDB_CLIENT_SECRET in .env");
  }

  const now = Date.now();
  if (igdbToken && now < igdbTokenExpiresAt - 60000) {
    return igdbToken;
  }

  const tokenUrl = `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(
    IGDB_CLIENT_ID
  )}&client_secret=${encodeURIComponent(
    IGDB_CLIENT_SECRET
  )}&grant_type=client_credentials`;

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Twitch OAuth failed (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  igdbToken = data.access_token;
  igdbTokenExpiresAt = now + (data.expires_in || 3600) * 1000;
  return igdbToken;
}

async function igdbRequest(endpoint, bodyQuery) {
  const token = await getIGDBToken();

  const response = await fetch(`${IGDB_BASE_URL}/${endpoint}`, {
    method: "POST",
    headers: {
      "Client-ID": IGDB_CLIENT_ID,
      "Authorization": `Bearer ${token}`,
      "Accept": "application/json",
      "Content-Type": "text/plain",
    },
    body: bodyQuery,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`IGDB query failed (${response.status}): ${errorText}`);
  }

  return await response.json();
}

function formatGameCover(imageId, size = "cover_big") {
  if (!imageId) return null;
  return `https://images.igdb.com/igdb/image/upload/t_${size}/${imageId}.jpg`;
}

function formatGameCard(g) {
  return {
    id: g.id,
    name: g.name,
    title: g.name,
    media_type: "game",
    cover: formatGameCover(g.cover?.image_id, "cover_big"),
    cover_small: formatGameCover(g.cover?.image_id, "cover_small"),
    image: formatGameCover(g.cover?.image_id, "cover_big"),
    release_date: g.first_release_date
      ? new Date(g.first_release_date * 1000).toISOString().split("T")[0]
      : null,
    year: g.first_release_date
      ? new Date(g.first_release_date * 1000).getFullYear()
      : null,
    rating: g.rating ? (g.rating / 10).toFixed(1) : (g.total_rating ? (g.total_rating / 10).toFixed(1) : null),
    platforms: Array.isArray(g.platforms) ? g.platforms.map((p) => p.name) : [],
    genres: Array.isArray(g.genres) ? g.genres.map((gen) => gen.name) : [],
    summary: g.summary || "",
    slug: g.slug || String(g.id),
  };
}

// 1. Search games: GET /api/search/game?q=GAME_NAME
app.get("/api/search/game", async (req, res) => {
  try {
    const query = String(req.query.q || req.query.query || "").trim();
    if (!query) {
      return res.json({ results: [] });
    }

    const sanitized = query.replace(/["\\]/g, "");
    const body = `search "${sanitized}"; fields id,name,cover.image_id,first_release_date,rating,total_rating,platforms.name,genres.name,summary,slug; limit 24;`;
    const data = await igdbRequest("games", body);

    res.json({
      results: Array.isArray(data) ? data.map(formatGameCard) : [],
    });
  } catch (error) {
    console.error("IGDB SEARCH ERROR:", error);
    res.status(500).json({ error: error.message || "Failed to search games." });
  }
});

// 2. Popular games: GET /api/games/popular
app.get("/api/games/popular", async (req, res) => {
  try {
    const body = `fields id,name,cover.image_id,first_release_date,rating,total_rating_count,total_rating,platforms.name,genres.name,summary,slug; sort total_rating_count desc; where total_rating_count > 30 & cover != null; limit 24;`;
    const data = await igdbRequest("games", body);
    res.json({
      results: Array.isArray(data) ? data.map(formatGameCard) : [],
    });
  } catch (error) {
    console.error("IGDB POPULAR ERROR:", error);
    res.status(500).json({ error: error.message || "Failed to fetch popular games." });
  }
});

// 3. Upcoming games: GET /api/games/upcoming
app.get("/api/games/upcoming", async (req, res) => {
  try {
    const now = Math.floor(Date.now() / 1000);
    const body = `fields id,name,cover.image_id,first_release_date,platforms.name,genres.name,summary,slug,hypes; where first_release_date > ${now} & cover != null; sort first_release_date asc; limit 24;`;
    const data = await igdbRequest("games", body);
    res.json({
      results: Array.isArray(data) ? data.map(formatGameCard) : [],
    });
  } catch (error) {
    console.error("IGDB UPCOMING ERROR:", error);
    res.status(500).json({ error: error.message || "Failed to fetch upcoming games." });
  }
});

// 4. Trending games: GET /api/games/trending
app.get("/api/games/trending", async (req, res) => {
  try {
    const now = Math.floor(Date.now() / 1000);
    const body = `fields id,name,cover.image_id,first_release_date,rating,total_rating_count,total_rating,hypes,platforms.name,genres.name,summary,slug; where first_release_date < ${now} & hypes != null & cover != null; sort hypes desc; limit 24;`;
    const data = await igdbRequest("games", body);
    res.json({
      results: Array.isArray(data) ? data.map(formatGameCard) : [],
    });
  } catch (error) {
    console.error("IGDB TRENDING ERROR:", error);
    res.status(500).json({ error: error.message || "Failed to fetch trending games." });
  }
});

// 5. Game details: GET /api/game/:id
app.get("/api/game/:id", async (req, res) => {
  try {
    const rawId = String(req.params.id || "").trim();
    const match = rawId.match(/(\d+)$/);
    const gameId = match ? match[1] : rawId;

    if (!gameId || isNaN(Number(gameId))) {
      return res.status(400).json({ error: "Invalid game ID." });
    }

    const body = `where id = ${gameId}; fields id,name,summary,storyline,cover.image_id,screenshots.image_id,artworks.image_id,rating,aggregated_rating,genres.name,platforms.name,first_release_date,involved_companies.company.name,involved_companies.developer,involved_companies.publisher,game_modes.name,websites.url,websites.category,websites.type,slug,videos.video_id,videos.name,collection,collections,franchises,parent_game.id,parent_game.name,parent_game.first_release_date,parent_game.cover.image_id;`;
    const data = await igdbRequest("games", body);

    if (!Array.isArray(data) || data.length === 0) {
      return res.status(404).json({ error: "Game not found." });
    }

    const g = data[0];
    const developers = [];
    const publishers = [];
    if (Array.isArray(g.involved_companies)) {
      for (const comp of g.involved_companies) {
        const name = comp.company?.name;
        if (name) {
          if (comp.developer && !developers.includes(name)) developers.push(name);
          if (comp.publisher && !publishers.includes(name)) publishers.push(name);
        }
      }
    }

    const categoryNames = {
      1: "Official Website",
      2: "Wikia",
      3: "Wikipedia",
      4: "Facebook",
      5: "Twitter / X",
      6: "Twitch",
      8: "Instagram",
      9: "YouTube",
      10: "App Store",
      11: "iPad",
      12: "Google Play",
      13: "Steam",
      14: "Reddit",
      15: "Discord",
      16: "Epic Games",
      17: "GOG",
      18: "itch.io",
      19: "Nintendo",
      20: "PlayStation",
      21: "Xbox",
    };

    const inferCategoryFromUrl = (url) => {
      try {
        const host = new URL(url).hostname.toLowerCase();
        if (host.includes("steampowered.com")) return "Steam";
        if (host.includes("playstation.com")) return "PlayStation";
        if (host.includes("xbox.com")) return "Xbox";
        if (host.includes("nintendo.com")) return "Nintendo";
        if (host.includes("epicgames.com")) return "Epic Games";
        if (host.includes("gog.com")) return "GOG";
        if (host.includes("wikipedia.org")) return "Wikipedia";
        if (host.includes("fandom.com") || host.includes("wikia.com")) return "Fandom Wiki";
        if (host.includes("youtube.com") || host.includes("youtu.be")) return "YouTube";
        if (host.includes("twitch.tv")) return "Twitch";
        if (host.includes("twitter.com") || host === "x.com" || host.endsWith(".x.com")) return "X";
        if (host.includes("facebook.com")) return "Facebook";
        if (host.includes("instagram.com")) return "Instagram";
        if (host.includes("reddit.com")) return "Reddit";
        if (host.includes("discord.gg") || host.includes("discord.com")) return "Discord";
        if (host.includes("apps.apple.com")) return "App Store";
        if (host.includes("play.google.com")) return "Google Play";
        if (host.includes("itch.io")) return "itch.io";
        if (host.includes("bsky.app")) return "Bluesky";
        if (host.includes("tiktok.com")) return "TikTok";
      } catch {}
      return "Official Website";
    };

    const seenUrls = new Set();
    const websites = Array.isArray(g.websites)
      ? g.websites
          .filter((w) => {
            if (!w || !w.url) return false;
            const norm = w.url.replace(/\/+$/, "").toLowerCase();
            if (seenUrls.has(norm)) return false;
            seenUrls.add(norm);
            return true;
          })
          .map((w) => ({
            url: w.url,
            category: categoryNames[w.category ?? w.type] || inferCategoryFromUrl(w.url),
          }))
      : [];

    const screenshots = Array.isArray(g.screenshots)
      ? g.screenshots.map((s) => ({
          thumb: `https://images.igdb.com/igdb/image/upload/t_screenshot_med/${s.image_id}.jpg`,
          big: `https://images.igdb.com/igdb/image/upload/t_screenshot_big/${s.image_id}.jpg`,
          huge: `https://images.igdb.com/igdb/image/upload/t_1080p/${s.image_id}.jpg`,
        }))
      : [];

    const artworks = Array.isArray(g.artworks)
      ? g.artworks.map((a) => ({
          big: `https://images.igdb.com/igdb/image/upload/t_1080p/${a.image_id}.jpg`,
        }))
      : [];

    const scoreTrailerVideo = (v) => {
      const name = String(v?.name || "").toLowerCase();
      if (!name.includes("trailer")) return -1;
      if (/\b(reaction|parody|fan|review|breakdown|analysis|walkthrough|guide)\b/.test(name)) {
        return -1;
      }
      if (name.includes("official") && (name.includes("launch") || name.includes("reveal") || name.includes("announcement"))) return 5;
      if (name.includes("official")) return 4;
      if (name.includes("launch trailer") || name.includes("reveal trailer") || name.includes("announcement trailer") || name.includes("story trailer")) return 3;
      if (name.includes("teaser")) return 2;
      return 1;
    };

    const rawVideos = Array.isArray(g.videos) ? g.videos.filter((v) => v?.video_id) : [];
    const officialTrailers = rawVideos
      .map((v) => ({ ...v, _score: scoreTrailerVideo(v) }))
      .filter((v) => v._score > 0)
      .sort((a, b) => b._score - a._score);

    const officialTrailer = officialTrailers[0]?.video_id || null;
    const videos = rawVideos.map((v) => v.video_id);

    // Resolve Prequel & Sequel from IGDB collections or franchises (2-step query so IGDB returns full game metadata)
    let series = null;
    try {
      const colId =
        (Array.isArray(g.collections) && g.collections[0]) || g.collection || null;
      const franId = Array.isArray(g.franchises) && g.franchises[0] ? g.franchises[0] : null;

      let groupObj = null;
      if (colId) {
        const colData = await igdbRequest(
          "collections",
          `where id = ${colId}; fields name,games.id,games.name,games.first_release_date,games.cover.image_id,games.game_type,games.category,games.parent_game;`
        );
        if (Array.isArray(colData) && colData[0]?.games?.length > 1) {
          groupObj = colData[0];
        }
      }
      if (!groupObj && franId) {
        const franData = await igdbRequest(
          "franchises",
          `where id = ${franId}; fields name,games.id,games.name,games.first_release_date,games.cover.image_id,games.game_type,games.category,games.parent_game;`
        );
        if (Array.isArray(franData) && franData[0]?.games?.length > 1) {
          groupObj = franData[0];
        }
      }

      if (groupObj && Array.isArray(groupObj.games)) {
        const seenGameIds = new Set();
        const mainGames = groupObj.games.filter((item) => {
          if (!item || !item.id || !item.name || seenGameIds.has(item.id)) return false;
          const typeVal = item.game_type ?? item.category;
          const isMainOrCurrent =
            Number(item.id) === Number(g.id) ||
            ((typeVal === undefined || typeVal === 0 || typeVal === 8 || typeVal === 9) &&
              !item.parent_game);
          if (!isMainOrCurrent) return false;
          seenGameIds.add(item.id);
          return true;
        });

        const sortedGames = mainGames.sort(
          (a, b) =>
            (a.first_release_date || Number.MAX_SAFE_INTEGER) -
            (b.first_release_date || Number.MAX_SAFE_INTEGER)
        );

        const idx = sortedGames.findIndex((item) => Number(item.id) === Number(g.id));
        const nowSec = Math.floor(Date.now() / 1000);
        const formatSeriesGame = (item) =>
          item
            ? {
                id: item.id,
                name: item.name,
                year: item.first_release_date
                  ? new Date(item.first_release_date * 1000).getFullYear()
                  : "TBA",
                upcoming: !item.first_release_date || item.first_release_date > nowSec,
                cover:
                  formatGameCover(item.cover?.image_id, "cover_small") ||
                  formatGameCover(item.cover?.image_id, "cover_big"),
              }
            : null;

        if (idx !== -1) {
          const prequels = sortedGames.slice(0, idx).map(formatSeriesGame);
          const sequels = sortedGames.slice(idx + 1).map(formatSeriesGame);
          if (prequels.length > 0 || sequels.length > 0) {
            series = {
              name: groupObj.name || "Series",
              prequels,
              sequels,
              prequel: prequels[prequels.length - 1] || null,
              sequel: sequels[0] || null,
            };
          }
        }
      }
    } catch (seriesErr) {
      console.warn("IGDB series lookup error:", seriesErr.message);
    }

    if (!series && g.parent_game?.id && g.parent_game?.name) {
      const pEntry = {
        id: g.parent_game.id,
        name: g.parent_game.name,
        year: g.parent_game.first_release_date
          ? new Date(g.parent_game.first_release_date * 1000).getFullYear()
          : null,
        cover: formatGameCover(g.parent_game.cover?.image_id, "cover_small"),
      };
      series = {
        name: "Related Entry",
        prequels: [pEntry],
        sequels: [],
        prequel: pEntry,
        sequel: null,
      };
    }

    const result = {
      id: g.id,
      name: g.name,
      title: g.name,
      media_type: "game",
      series,
      summary: g.summary || "",
      storyline: g.storyline || "",
      cover: formatGameCover(g.cover?.image_id, "cover_big_2x") || formatGameCover(g.cover?.image_id, "cover_big"),
      cover_small: formatGameCover(g.cover?.image_id, "cover_small"),
      backdrop: artworks[0]?.big || screenshots[0]?.huge || formatGameCover(g.cover?.image_id, "1080p"),
      screenshots,
      artworks,
      rating: g.rating ? (g.rating / 10).toFixed(1) : null,
      aggregated_rating: g.aggregated_rating ? (g.aggregated_rating / 10).toFixed(1) : null,
      genres: Array.isArray(g.genres) ? g.genres.map((gen) => gen.name) : [],
      platforms: Array.isArray(g.platforms) ? g.platforms.map((p) => p.name) : [],
      release_date: g.first_release_date
        ? new Date(g.first_release_date * 1000).toISOString().split("T")[0]
        : null,
      year: g.first_release_date
        ? new Date(g.first_release_date * 1000).getFullYear()
        : null,
      developers,
      publishers,
      game_modes: Array.isArray(g.game_modes) ? g.game_modes.map((gm) => gm.name) : [],
      websites,
      videos,
      officialTrailer,
      slug: g.slug || String(g.id),
    };

    res.json(result);
  } catch (error) {
    console.error("IGDB GAME DETAILS ERROR:", error);
    res.status(500).json({ error: error.message || "Failed to fetch game details." });
  }
});

// ============================================================
// OMDb POSTER PROXY
// ============================================================
//
// Example:
//
// /api/image/omdb?url=https%3A%2F%2Fm.media-amazon.com%2Fimages%2F...
//
// This prevents the browser from having to request OMDb poster
// URLs directly.
//

app.get("/api/image/omdb", async (req, res) => {
  try {
    const imageUrl = String(req.query.url || "").trim();

    if (!imageUrl) {
      return res.status(400).json({
        error: "Poster URL is required.",
      });
    }

    // Gracefully handle TMDB paths accidentally routed to OMDb proxy
    if (imageUrl.startsWith("/api/image/")) {
      return res.redirect(imageUrl);
    }
    if (imageUrl.startsWith("/") && !imageUrl.startsWith("//")) {
      return res.redirect(`/api/image/w500${imageUrl}`);
    }

    let parsedUrl;

    try {
      parsedUrl = new URL(imageUrl);
    } catch {
      return res.status(400).json({
        error: "Invalid poster URL.",
      });
    }

    // Gracefully handle full TMDB URLs
    if (parsedUrl.hostname === "image.tmdb.org") {
      const cleanPath = parsedUrl.pathname.replace(/^\/t\/p\/(w\d+|original)?\/?/, "/");
      return res.redirect(`/api/image/w500${cleanPath.startsWith("/") ? cleanPath : "/" + cleanPath}`);
    }

    // Only allow Amazon's image host.
    // OMDb commonly returns posters from this host.
    const allowedHosts = new Set([
      "m.media-amazon.com",
      "images-na.ssl-images-amazon.com",
      "images.igdb.com",
    ]);

    if (!allowedHosts.has(parsedUrl.hostname)) {
      return res.status(403).json({
        error: "Poster host is not allowed.",
      });
    }

    const response = await fetch(parsedUrl.toString());

    if (!response.ok) {
      return res.status(response.status).end();
    }

    res.setHeader(
      "Content-Type",
      response.headers.get("Content-Type") ||
        "image/jpeg"
    );

    res.setHeader(
      "Cache-Control",
      "public, max-age=86400"
    );

    const buffer = await response.arrayBuffer();

    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("OMDb IMAGE ERROR:", error);

    res.status(500).end();
  }
});

// ============================================================
// TMDB POSTER PROXY
// ============================================================
//
// Existing frontend URLs such as:
//
// /api/image/w500/abc123.jpg
//
// continue to work.
//

app.get(/^\/api\/image\/([^/]+)\/(.+)$/, async (req, res) => {
  try {
    const size = req.params[0];
    const imagePath = req.params[1];

    const allowedSizes = new Set([
      "w45",
      "w92",
      "w154",
      "w185",
      "w300",
      "w342",
      "w500",
      "w780",
      "w1280",
      "original",
    ]);

    if (!allowedSizes.has(size) || !imagePath) {
      return res.status(400).json({
        error: "Invalid image request.",
      });
    }

    const response = await fetch(
      `${TMDB_IMAGE_URL}/${size}/${imagePath}`
    );

    if (!response.ok) {
      return res.status(response.status).end();
    }

    res.setHeader(
      "Content-Type",
      response.headers.get("Content-Type") ||
        "image/jpeg"
    );

    res.setHeader(
      "Cache-Control",
      "public, max-age=86400"
    );

    const buffer = await response.arrayBuffer();

    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("TMDB IMAGE ERROR:", error);
    res.status(500).end();
  }
});

// ============================================================
// ROOT
// ============================================================

app.get("/", (req, res) => {
  res.send("Vouch API server is running");
});

// ============================================================
// START SERVER
// ============================================================

// ============================================================
// START SERVER
// ============================================================

function startServer(port = PORT) {
  return app.listen(port, () => {
    console.log(`Vouch API server running on http://localhost:${port}`);
    console.log(`OMDb: ${hasOMDb() ? "configured" : "NOT configured"}`);
    console.log(`TMDB: ${hasTMDB() ? "configured" : "NOT configured"}`);
  });
}

// Start normally during local development (unless running as serverless function on Vercel)
const isVercelServerless = Boolean(process.env.VERCEL || process.env.NOW_REGION);
if (!isVercelServerless && require.main === module) {
  startServer();
}

app.startServer = startServer;
module.exports = app;