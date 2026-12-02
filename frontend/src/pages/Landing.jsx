import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FaFilm,
  FaGamepad,
  FaFire,
  FaArrowRight,
  FaChartBar,
  FaLayerGroup,
  FaCheckCircle,
  FaTimes,
} from "react-icons/fa";
import Navbar from "../components/Navbar";
import SearchBar from "../components/SearchBar";
import { searchMovies } from "../api/tmdb";
import { searchGames } from "../api/igdb";
import "./Landing.css";

export default function Landing() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [checkingSearch, setCheckingSearch] = useState(false);
  const [searchChoice, setSearchChoice] = useState(null); // { query, movieCount, gameCount }

  useEffect(() => {
    if (!searchChoice) return;
    const onKey = (e) => {
      if (e.key === "Escape") setSearchChoice(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchChoice]);

  const handleMainSearch = async (trimmed) => {
    if (!trimmed || checkingSearch) return;
    setCheckingSearch(true);
    try {
      const [movieResults, gameResults] = await Promise.all([
        searchMovies(trimmed).catch(() => []),
        searchGames(trimmed).catch(() => []),
      ]);
      const movieCount = Array.isArray(movieResults) ? movieResults.length : 0;
      const gameCount = Array.isArray(gameResults) ? gameResults.length : 0;

      if (movieCount > 0 && gameCount > 0) {
        setSearchChoice({ query: trimmed, movieCount, gameCount });
      } else if (gameCount > 0 && movieCount === 0) {
        navigate(`/search?q=${encodeURIComponent(trimmed)}&type=games`);
      } else {
        navigate(`/search?q=${encodeURIComponent(trimmed)}`);
      }
    } finally {
      setCheckingSearch(false);
    }
  };

  return (
    <div className="landing-page">
      <Navbar />

      <main className="landing-hero">
        <div className="landing-hero-grid">
          <section className="landing-content">
            <span className="landing-eyebrow">
              Movies · TV Shows · Video Games
            </span>

            <h1 className="landing-title">
              The internet&apos;s opinion.
              <br />
              <em>Cut down to the truth.</em>
            </h1>

            <p className="landing-subtitle">
              Compare Rotten Tomatoes, IMDb, Metacritic, TMDB, and IGDB scores alongside
              verified community vouches.
            </p>

            <div className="landing-ctas">
              <Link to="/movies" className="landing-btn-primary">
                <FaFilm />
                <span>Explore Movies &amp; TV</span>
                <FaArrowRight style={{ fontSize: "12px" }} />
              </Link>

              <Link to="/games" className="landing-btn-games">
                <FaGamepad />
                <span>Explore Video Games</span>
                <FaArrowRight style={{ fontSize: "12px" }} />
              </Link>

              <Link to="/new-releases" className="landing-btn-ghost">
                <FaFire style={{ color: "#f59e0b" }} />
                <span>New Releases</span>
              </Link>
            </div>
          </section>

          <div className="landing-video-stage" aria-hidden="true">
            <video
              className="landing-stage-video"
              src="/videos/vouch-hero-bg.mp4"
              autoPlay
              loop
              muted
              playsInline
            />
          </div>
        </div>
      </main>

      <section className="landing-below-fold">
        <div className="landing-below-inner">
          <div className="landing-search-wrap">
            <SearchBar
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onSubmit={handleMainSearch}
              placeholder={
                checkingSearch
                  ? "Checking movies, TV shows & games…"
                  : "Search movies, TV shows, or games…"
              }
            />
          </div>

          <div className="landing-pillars">
            <div className="landing-pillar">
              <div className="landing-pillar-head">
                <FaChartBar style={{ color: "#ff5436" }} />
                <span>Platform Comparison</span>
              </div>
              <p>
                Rotten Tomatoes, IMDb, Metacritic, TMDB, and IGDB verdicts unified in one glance.
              </p>
            </div>

            <div className="landing-pillar">
              <div className="landing-pillar-head">
                <FaLayerGroup style={{ color: "#8b5cf6" }} />
                <span>Franchise Timelines</span>
              </div>
              <p>
                Jump directly between prequels, sequels, and upcoming releases in every series.
              </p>
            </div>

            <div className="landing-pillar">
              <div className="landing-pillar-head">
                <FaCheckCircle style={{ color: "#10b981" }} />
                <span>Real Community Vouches</span>
              </div>
              <p>
                No review-bombing or fluff—just honest takes from people who actually watched or played.
              </p>
            </div>
          </div>
        </div>
      </section>

      {searchChoice && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSearchChoice(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="landing-search-choice-title"
        >
          <div
            className="modal-content landing-choice-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header" style={{ marginBottom: "14px", paddingBottom: "12px" }}>
              <h2 id="landing-search-choice-title" style={{ fontSize: "19px" }}>
                What are you looking for?
              </h2>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSearchChoice(null)}
                aria-label="Close choice modal"
              >
                <FaTimes />
              </button>
            </div>

            <p className="landing-choice-sub">
              We found both movies/TV shows and video games matching{" "}
              <strong>&ldquo;{searchChoice.query}&rdquo;</strong>.
            </p>

            <div className="landing-choice-actions">
              <button
                type="button"
                className="landing-choice-btn movie"
                onClick={() => {
                  const q = searchChoice.query;
                  setSearchChoice(null);
                  navigate(`/search?q=${encodeURIComponent(q)}`);
                }}
              >
                <span className="landing-choice-icon movie">
                  <FaFilm />
                </span>
                <span className="landing-choice-meta">
                  <strong>Movies &amp; TV Shows</strong>
                  <small>{searchChoice.movieCount} matches found</small>
                </span>
                <FaArrowRight className="landing-choice-arrow" />
              </button>

              <button
                type="button"
                className="landing-choice-btn game"
                onClick={() => {
                  const q = searchChoice.query;
                  setSearchChoice(null);
                  navigate(`/search?q=${encodeURIComponent(q)}&type=games`);
                }}
              >
                <span className="landing-choice-icon game">
                  <FaGamepad />
                </span>
                <span className="landing-choice-meta">
                  <strong>Video Games</strong>
                  <small>{searchChoice.gameCount} matches found</small>
                </span>
                <FaArrowRight className="landing-choice-arrow" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
