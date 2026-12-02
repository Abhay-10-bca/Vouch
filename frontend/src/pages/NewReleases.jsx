import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { FaStar, FaArrowRight } from "react-icons/fa";
import Navbar from "../components/Navbar";
import AnimationLoader from "../components/AnimationLoader";
import { getTitleUrl } from "../utils/slug";
import { getNewReleases, getTrendingMovies, getTMDBImageUrl } from "../api/tmdb";

function NewReleases() {
  const [activeTab, setActiveTab] = useState("theatres"); // "theatres" | "trending"
  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [brokenPosters, setBrokenPosters] = useState(() => new Set());

  const markPosterBroken = (id) => {
    setBrokenPosters((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  useEffect(() => {
    let cancelled = false;
    async function fetchReleases() {
      try {
        setLoading(true);
        setError("");
        const data =
          activeTab === "theatres"
            ? await getNewReleases()
            : await getTrendingMovies("week", { latestOnly: true });

        const currentYear = new Date().getFullYear();
        const sixMonthsAgo = Date.now() - 180 * 24 * 60 * 60 * 1000;
        const latestOnly = (Array.isArray(data) ? data : []).filter((m) => {
          if (m?.release_date) {
            const ts = Date.parse(m.release_date);
            if (!Number.isNaN(ts)) return ts >= sixMonthsAgo;
          }
          const y = parseInt(m?.year, 10);
          return !Number.isNaN(y) && y >= currentYear;
        });

        if (!cancelled) {
          setMovies(latestOnly);
        }
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load releases:", err);
          setError("Could not load latest releases right now.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchReleases();
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  return (
    <div className="site">
      <Navbar />
      <main className="new-releases-page">
        {/* HEADER */}
        <section className="releases-hero">
          <h1>
            What's new.
            <br />
            <em>What's worth your time.</em>
          </h1>
          <p className="releases-subtitle">
            Skip the marketing hype. See verified aggregate reviews and community vouches
            for the latest theatrical and streaming releases.
          </p>

          {/* TAB SWITCHER */}
          <div className="releases-tabs">
            <button
              type="button"
              className={`releases-tab ${activeTab === "theatres" ? "active" : ""}`}
              onClick={() => setActiveTab("theatres")}
            >
              In Theatres Now
            </button>
            <button
              type="button"
              className={`releases-tab ${activeTab === "trending" ? "active" : ""}`}
              onClick={() => setActiveTab("trending")}
            >
              Trending This Week
            </button>
          </div>
        </section>

        {/* RELEASES LIST */}
        <section className="releases-content">
          <div className="releases-header-meta">
            <div>
              <h2>
                {activeTab === "theatres"
                  ? "Box Office & Theatrical Premieres"
                  : "Most Talked About This Week"}
              </h2>
            </div>
            <span className="releases-count">{movies.length} releases tracked</span>
          </div>

          {loading ? (
            <AnimationLoader compact message="Tracking the latest reviews & box office data..." />
          ) : error ? (
            <div className="releases-error">{error}</div>
          ) : movies.length === 0 ? (
            <div className="releases-empty">
              <h3>No releases found.</h3>
              <p>Check back shortly for newly scheduled movies and TV shows.</p>
            </div>
          ) : (
            <div className="releases-grid">
              {movies.map((movie) => {
                const poster =
                  movie.image ||
                  movie.poster ||
                  movie.Poster ||
                  (movie.poster_path ? getTMDBImageUrl(movie.poster_path) : null);
                const rating =
                  movie.rating ||
                  (movie.vote_average
                    ? Number(movie.vote_average).toFixed(1)
                    : "—");
                const releaseYear =
                  movie.year ||
                  (movie.release_date ? movie.release_date.slice(0, 4) : String(new Date().getFullYear()));
                const isTv =
                  movie.type === "tv" ||
                  movie.type === "series" ||
                  movie.media_type === "tv";
                const releaseDateFormatted = movie.release_date
                  ? new Date(movie.release_date).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : null;

                return (
                  <article key={movie.id} className="release-card">
                    <div className="release-poster">
                      {poster && !brokenPosters.has(movie.id) ? (
                        <img
                          src={poster}
                          alt={movie.title}
                          loading="lazy"
                          onError={() => markPosterBroken(movie.id)}
                        />
                      ) : (
                        <div className="release-poster-placeholder">No Poster</div>
                      )}
                      <span className="release-score" style={{ display: "inline-flex", alignItems: "center" }}>
                        <FaStar style={{ color: "#f59e0b", marginRight: "3px", fontSize: "11px" }} />
                        {rating}
                      </span>
                    </div>

                    <div className="release-details">
                      <div className="release-tags">
                        <span className="release-type-badge">{isTv ? "TV SHOW" : "THEATRICAL"}</span>
                        {releaseDateFormatted && (
                          <span className="release-date-badge">
                            {releaseDateFormatted}
                          </span>
                        )}
                      </div>

                      <h3>{movie.title}</h3>

                      {movie.tagline && (
                        <p className="release-tagline">"{movie.tagline}"</p>
                      )}

                      <p className="release-overview">
                        {movie.overview ||
                          "No synopsis provided. Check the full Vouch profile to see aggregate critic and audience breakdown."}
                      </p>

                      <div className="release-footer">
                        <div className="release-meta-items">
                          <span>{releaseYear}</span>
                          {movie.genres && (
                            <span>{movie.genres.slice(0, 2).join(", ")}</span>
                          )}
                        </div>

                        <Link
                          to={getTitleUrl(movie)}
                          state={{ prefillMovie: movie }}
                          className="release-action-link"
                          style={{ display: "inline-flex", alignItems: "center" }}
                        >
                          <span>Check Consensus</span>
                          <FaArrowRight style={{ marginLeft: "5px", fontSize: "11px" }} />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* BOTTOM NEWSLETTER / ALERT CTA */}
        <section className="releases-cta">
          <h2>Want alerts when reviews drop for upcoming films?</h2>
          <p>Create an account to build your personal watchlist and get genuine consensus notifications.</p>
          <div className="releases-cta-actions">
            <Link to="/signup" className="releases-primary-btn" style={{ display: "inline-flex", alignItems: "center" }}>
              <span>Create Free Account</span>
              <FaArrowRight style={{ marginLeft: "6px", fontSize: "12px" }} />
            </Link>
            <Link to="/categories" className="releases-secondary-btn">
              Browse Categories
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

export default NewReleases;

