import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FaStar,
  FaFilm,
  FaArrowRight,
  FaFire,
  FaCheckCircle,
} from "react-icons/fa";
import Navbar from "../components/Navbar";
import SearchBar from "../components/SearchBar";
import MovieShelf from "../components/MovieShelf";
import { useAuthModal } from "../context/AuthModalContext";
import { getMostSearchedMovies, getPopularGenresShelves } from "../api/tmdb";
import { useVouchReviewSummary, computeCardRating } from "../utils/vouchRating";
import "./Home.css";

const TIMED_MOVIE_HERO_SLIDES = [
  {
    id: "movie-27205",
    numericId: 27205,
    type: "movie",
    badge: "CINEMA MASTERPIECE",
    title: "Inception",
    meta: "Christopher Nolan · Sci-Fi / Action · 2010",
    rating: "8.8",
    verifiedSource: "IMDb / Metacritic Consensus",
    synopsis:
      "A skilled thief who steals corporate secrets through dream-sharing technology is offered a chance to erase his criminal past in exchange for an impossible task: inception.",
    backdrop: "/api/image/w1280/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
    fallbackBackdrop: "https://image.tmdb.org/t/p/w1280/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
    poster: "/api/image/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg",
    ctaLink: "/movie/inception",
    ctaText: "View Movie Reviews",
    secondaryLink: "/search?q=Christopher+Nolan",
    secondaryText: "More from Nolan",
  },
  {
    id: "tv-2316",
    numericId: 2316,
    type: "tv",
    badge: "ACCLAIMED TV SERIES",
    title: "The Office",
    meta: "Comedy · 9 Seasons · Peacock / NBC",
    rating: "9.0",
    verifiedSource: "Audience Consensus",
    synopsis:
      "A mockumentary on a group of typical office workers in Scranton, Pennsylvania, where the workday consists of ego clashes, inappropriate behavior, tedium, and romance.",
    backdrop: "/api/image/w780/7DJKHzAi83BmQrWLrYYOqcoKfhR.jpg",
    fallbackBackdrop: "https://image.tmdb.org/t/p/w780/7DJKHzAi83BmQrWLrYYOqcoKfhR.jpg",
    poster: "/api/image/w500/7DJKHzAi83BmQrWLrYYOqcoKfhR.jpg",
    ctaLink: "/tvshow/the-office",
    ctaText: "Explore TV Show & Vouches",
    secondaryLink: "/search?q=The+Office",
    secondaryText: "Search TV Shows",
  },
  {
    id: "movie-155",
    numericId: 155,
    type: "movie",
    badge: "ALL-TIME TOP 10",
    title: "The Dark Knight",
    meta: "Christopher Nolan · Action / Crime · 2008",
    rating: "9.0",
    verifiedSource: "Consensus 9.0 ★",
    synopsis:
      "When the menace known as the Joker wreaks havoc and chaos on the people of Gotham, Batman must accept one of the greatest psychological and physical tests of his ability to fight injustice.",
    backdrop: "/api/image/w1280/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg",
    fallbackBackdrop: "https://image.tmdb.org/t/p/w1280/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg",
    poster: "/api/image/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
    ctaLink: "/movie/the-dark-knight",
    ctaText: "View Consensus & Reviews",
    secondaryLink: "/search?q=Batman",
    secondaryText: "Batman Universe",
  },
  {
    id: "movie-157336",
    numericId: 157336,
    type: "movie",
    badge: "SCI-FI EPIC",
    title: "Interstellar",
    meta: "Christopher Nolan · Sci-Fi / Drama · 2014",
    rating: "8.7",
    verifiedSource: "Audience & Critic Consensus",
    synopsis:
      "When Earth becomes uninhabitable in the future, a farmer and ex-NASA pilot is tasked to pilot a spacecraft along with a team of researchers to find a new planet for humans.",
    backdrop: "/api/image/w1280/rAiYTfKGqDCRIIqo664sY9XZIvQ.jpg",
    fallbackBackdrop: "https://image.tmdb.org/t/p/w1280/rAiYTfKGqDCRIIqo664sY9XZIvQ.jpg",
    poster: "/api/image/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    ctaLink: "/movie/interstellar",
    ctaText: "View Movie Reviews",
    secondaryLink: "/category/movies/sci-fi",
    secondaryText: "Explore Sci-Fi",
  },
  {
    id: "movie-693134",
    numericId: 693134,
    type: "movie",
    badge: "MODERN CLASSIC",
    title: "Dune: Part Two",
    meta: "Denis Villeneuve · Sci-Fi / Adventure · 2024",
    rating: "8.5",
    verifiedSource: "Verified Cinema Consensus",
    synopsis:
      "Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family, facing a choice between love and the fate of the universe.",
    backdrop: "/api/image/w1280/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg",
    fallbackBackdrop: "https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg",
    poster: "/api/image/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg",
    ctaLink: "/movie/dune-part-two",
    ctaText: "View Consensus & Reviews",
    secondaryLink: "/search?q=Dune",
    secondaryText: "Dune Franchise",
  },
];

export default function Movies() {
  const navigate = useNavigate();
  const { openSignup } = useAuthModal();

  const [movieSearchQuery, setMovieSearchQuery] = useState("");
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const [mostSearched, setMostSearched] = useState([]);
  const [loadingMostSearched, setLoadingMostSearched] = useState(true);
  const [genreShelves, setGenreShelves] = useState([]);
  const [loadingGenres, setLoadingGenres] = useState(true);
  const vouchSummary = useVouchReviewSummary();

  const slideDuration = 5000;
  const currentSlide = TIMED_MOVIE_HERO_SLIDES[activeSlide];

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setActiveSlide((cur) => (cur + 1) % TIMED_MOVIE_HERO_SLIDES.length);
    }, slideDuration);
    return () => clearInterval(timer);
  }, [isPaused, activeSlide]);

  useEffect(() => {
    let isMounted = true;

    async function loadMostSearched() {
      try {
        const data = await getMostSearchedMovies();
        if (isMounted) {
          setMostSearched(data.results || []);
        }
      } finally {
        if (isMounted) setLoadingMostSearched(false);
      }
    }

    async function loadPopularGenres() {
      try {
        const shelves = await getPopularGenresShelves(["action", "sci-fi", "drama", "comedy"]);
        if (isMounted) {
          setGenreShelves(shelves);
        }
      } finally {
        if (isMounted) setLoadingGenres(false);
      }
    }

    loadMostSearched();
    loadPopularGenres();

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="home-page">
      <Navbar />

      <main>
        {/* HERO: TIMED CARDS OPENING SLIDER (MOVIES & TV SHOWS ONLY) */}
        <section
          className="timed-slider-section"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          aria-label="Featured Movies & TV Shows Carousel"
        >
          <div className="timed-slider-container">
            <div className="active-card-stage">
              {TIMED_MOVIE_HERO_SLIDES.map((slide, idx) => (
                <img
                  key={slide.id}
                  src={slide.backdrop}
                  alt={slide.title}
                  className={`active-card-backdrop ${idx === activeSlide ? "is-active" : ""}`}
                  onError={(e) => {
                    if (slide.fallbackBackdrop && e.currentTarget.src !== slide.fallbackBackdrop) {
                      e.currentTarget.src = slide.fallbackBackdrop;
                    } else if (slide.poster) {
                      e.currentTarget.src = slide.poster;
                    }
                  }}
                />
              ))}
              <div className="active-card-overlay" />

              <div className="active-card-content" key={currentSlide.id}>
                {(() => {
                  const {
                    rating: slideRating,
                    isVouchRated: slideIsVouchRated,
                    vouchCount: slideVouchCount,
                  } = computeCardRating(
                    { ...currentSlide, id: currentSlide.numericId || currentSlide.id },
                    vouchSummary,
                    currentSlide.rating
                  );
                  return (
                    <div className="slide-badges-row">
                      <span className={`slide-rating-pill ${slideIsVouchRated ? "vouch-rated" : ""}`}>
                        <FaStar style={{ fontSize: "11px" }} />
                        {slideRating || currentSlide.rating}
                        <span className="verified">
                          · {slideIsVouchRated
                            ? `Vouch Consensus (${slideVouchCount})`
                            : currentSlide.verifiedSource}
                        </span>
                      </span>
                    </div>
                  );
                })()}

                <h1 className="slide-title">{currentSlide.title}</h1>
                <div className="slide-meta">{currentSlide.meta}</div>
                <p className="slide-synopsis">{currentSlide.synopsis}</p>

                <div className="slide-actions">
                  <Link
                    to={currentSlide.ctaLink}
                    state={{ prefillMovie: { ...currentSlide, id: currentSlide.numericId, tmdbID: currentSlide.numericId } }}
                    className="slide-primary-btn"
                  >
                    <span>{currentSlide.ctaText}</span>
                    <FaArrowRight style={{ fontSize: "11px" }} />
                  </Link>

                  <Link to={currentSlide.secondaryLink} className="slide-secondary-btn">
                    <span>{currentSlide.secondaryText}</span>
                  </Link>
                </div>
              </div>
            </div>

            <aside className="peek-cards-deck" aria-label="Upcoming Cards">
              {TIMED_MOVIE_HERO_SLIDES.map((slide, idx) => {
                if (idx === activeSlide) return null;
                const { rating: peekRating, isVouchRated: peekIsVouchRated } = computeCardRating(
                  { ...slide, id: slide.numericId || slide.id },
                  vouchSummary,
                  slide.rating
                );
                return (
                  <div
                    key={slide.id}
                    className="peek-card"
                    onClick={() => setActiveSlide(idx)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveSlide(idx);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open ${slide.title}`}
                  >
                    <img
                      src={slide.poster || slide.backdrop}
                      alt={slide.title}
                      className="peek-card-bg"
                    />
                    <div className="peek-card-overlay" />

                    <div className="peek-card-info">
                      <div className="peek-card-top-row">
                        <span className="peek-card-step">0{idx + 1}</span>
                      </div>
                      <h4 className="peek-card-title">{slide.title}</h4>
                      <div className="peek-card-meta">
                        <span className={`peek-card-rating ${peekIsVouchRated ? "vouch-rated" : ""}`}>
                          <FaStar style={{ fontSize: "10px" }} /> {peekRating || slide.rating}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </aside>
          </div>
        </section>

        {/* MOVIES & TV SEARCH BAR */}
        <section
          id="movies-search-bar"
          className="home-section-block"
          style={{ paddingTop: "28px", paddingBottom: "8px" }}
        >
          <div style={{ maxWidth: "720px", margin: "0 auto" }}>
            <SearchBar
              value={movieSearchQuery}
              onChange={(e) => setMovieSearchQuery(e.target.value)}
              onSubmit={(trimmed) => {
                if (trimmed) {
                  navigate(`/search?q=${encodeURIComponent(trimmed)}`);
                }
              }}
              placeholder="Search for a movie or TV show…"
            />
          </div>
        </section>

        {/* SECTION 1: MOST SEARCHED MOVIES & TV SHOWS */}
        <section id="most-searched-section" className="home-section-block">
          <div className="section-hero-header">
            <div className="section-header-left">
              <span className="section-badge movie">
                <FaFire /> LIVE SEARCH TRENDS
              </span>
              <h2 className="section-title">Most Searched</h2>
              <p className="section-subtitle">
                Movies &amp; TV shows ranked by actual searches from Vouch users.
              </p>
            </div>
            <a
              href="#movies-search-bar"
              className="section-view-all-link"
              onClick={(e) => {
                e.preventDefault();
                const el = document.querySelector("#movies-search-bar input");
                if (el) {
                  el.scrollIntoView({ behavior: "smooth", block: "center" });
                  el.focus();
                }
              }}
            >
              <span>Search Movies &amp; TV</span>
              <FaArrowRight style={{ fontSize: "11px" }} />
            </a>
          </div>

          {loadingMostSearched ? (
            <p className="section-subtitle">Loading most searched movies &amp; TV shows...</p>
          ) : mostSearched.length > 0 ? (
            <MovieShelf
              shelfId="shelf-most-searched"
              title="Top Searched Movies & TV Shows"
              exploreLink="/categories"
              exploreText="Explore Categories ›"
              movies={mostSearched}
            />
          ) : (
            <div
              className="empty-most-searched-box"
              style={{
                padding: "28px 24px",
                borderRadius: "14px",
                border: "1px dashed rgba(161, 161, 170, 0.3)",
                textAlign: "center",
              }}
            >
              <p className="section-subtitle" style={{ margin: 0 }}>
                No searches recorded yet. Search for any movie or TV show above to start populating Most Searched.
              </p>
            </div>
          )}
        </section>

        {/* SECTION 2: POPULAR GENRES (MOVIES & TV) */}
        <section id="popular-genres-section" className="home-section-block">
          <div className="section-hero-header">
            <div className="section-header-left">
              <span className="section-badge tv">
                <FaFilm /> POPULAR GENRES
              </span>
              <h2 className="section-title">Popular Genres</h2>
              <p className="section-subtitle">
                Live popular movies across top genres, fetched dynamically from TMDB.
              </p>
            </div>
            <Link to="/categories" className="section-view-all-link">
              <span>All Categories</span>
              <FaArrowRight style={{ fontSize: "11px" }} />
            </Link>
          </div>

          {loadingGenres ? (
            <p className="section-subtitle">Loading popular genres...</p>
          ) : (
            <div className="home-shelves-wrap" style={{ margin: 0, gap: "26px" }}>
              {genreShelves.map((shelf) => (
                <MovieShelf
                  key={shelf.slug}
                  shelfId={`shelf-genre-${shelf.slug}`}
                  title={shelf.genre}
                  exploreLink={`/category/movies/${shelf.slug}`}
                  exploreText="Explore All ›"
                  movies={shelf.movies}
                />
              ))}
            </div>
          )}
        </section>

        {/* VERIFIED SOURCES & REVIEWS */}
        <section className="home-sources-banner">
          <div className="sources-label">Reviews Aggregated Across Cinema Standards</div>
          <div className="sources-logos-row">
            <span className="source-item rt">
              <FaCheckCircle style={{ fontSize: "13px" }} /> Rotten Tomatoes
            </span>
            <span className="source-item imdb">
              <FaCheckCircle style={{ fontSize: "13px" }} /> IMDb
            </span>
            <span className="source-item meta">
              <FaCheckCircle style={{ fontSize: "13px" }} /> Metacritic
            </span>
            <span className="source-item igdb">
              <FaCheckCircle style={{ fontSize: "13px" }} /> TMDB
            </span>
          </div>
        </section>

        {/* HOW VOUCH WORKS */}
        <section className="how-section">
          <div className="how-heading">
            <h2>One place for every film &amp; series opinion.</h2>
          </div>

          <div className="steps">
            <div className="step">
              <span>01</span>
              <h3>Search</h3>
              <p>Find the movie or TV show you&apos;re considering watching next.</p>
            </div>

            <div className="step">
              <span>02</span>
              <h3>Compare</h3>
              <p>See verified ratings, critic consensus, and audience vouches side-by-side.</p>
            </div>

            <div className="step">
              <span>03</span>
              <h3>Vouch</h3>
              <p>Join thousands of cinephiles and vouch for what&apos;s worth watching.</p>
            </div>
          </div>
        </section>

        {/* CALL TO ACTION */}
        <section className="cta">
          <h2>
            Found a film or series
            <br />
            worth talking about?
          </h2>

          <button
            type="button"
            className="home-cta-button"
            onClick={openSignup}
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
          >
            <span>Join Vouch</span>
            <FaArrowRight style={{ marginLeft: "8px", fontSize: "13px" }} />
          </button>
        </section>
      </main>
    </div>
  );
}
