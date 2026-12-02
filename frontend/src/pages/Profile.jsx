import { useState, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FaStar,
  FaTimes,
  FaCamera,
  FaBookmark,
  FaEye,
  FaHeart,
  FaPen,
  FaArrowRight,
  FaShareAlt,
  FaUserEdit,
  FaSignOutAlt,
  FaFilm,
  FaGamepad,
  FaLayerGroup,
  FaCalendarAlt,
  FaSlidersH,
} from "react-icons/fa";
import Navbar from "../components/Navbar";
import AvatarCropModal from "../components/AvatarCropModal";
import LogoutConfirmModal from "../components/LogoutConfirmModal";
import { supabase } from "../lib/supabase";
import {
  getMyMovieReviews,
  deleteMovieReview,
  getUserProfile,
  updateUserProfile,
} from "../lib/api";
import { ALL_CURATED_MOVIES, FALLBACK_TRENDING, getTMDBImageUrl } from "../api/tmdb";
import { CURATED_SHELVES } from "../data/shelfData";
import { useAuthModal } from "../context/AuthModalContext";
import { getTitleUrl, slugify } from "../utils/slug";
import "./Profile.css";

// Helper to resolve full movie/tv title and metadata from all available catalogs
function getProfilePoster(movie) {
  if (!movie) return "/api/image/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg";
  const raw = movie.image || movie.poster || (movie.poster_path ? getTMDBImageUrl(movie.poster_path) : null);
  if (!raw) return "/api/image/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg";
  if (raw.includes("media-amazon.com") || raw.includes("images-amazon.com")) {
    return `/api/image/omdb?url=${encodeURIComponent(raw)}`;
  }
  return raw;
}

function resolveMovieMetadata(identifier, fallbackTitle) {
  if (!identifier && !fallbackTitle) return null;
  const cleanId = String(identifier || "").trim();
  const cleanSlug = slugify(fallbackTitle || identifier || "");

  // 1. Search ALL_CURATED_MOVIES
  let match = ALL_CURATED_MOVIES.find(
    (m) => String(m.id) === cleanId || slugify(m.title) === cleanSlug
  );
  if (match) return match;

  // 2. Search all CURATED_SHELVES
  for (const list of Object.values(CURATED_SHELVES)) {
    match = list.find(
      (m) => String(m.id) === cleanId || slugify(m.title) === cleanSlug
    );
    if (match) return match;
  }

  // 3. Search FALLBACK_TRENDING
  match = FALLBACK_TRENDING.find(
    (m) => String(m.id) === cleanId || slugify(m.title) === cleanSlug
  );
  if (match) return match;

  // 4. Search user's watchlist
  try {
    const wl = JSON.parse(localStorage.getItem("vouch_watchlist") || "[]");
    match = wl.find(
      (m) => String(m.id) === cleanId || slugify(m.title) === cleanSlug
    );
    if (match) return match;
  } catch {}

  return null;
}

export default function Profile() {
  const navigate = useNavigate();
  const { openLogin } = useAuthModal();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Active tab state: "watchlist" | "watched" | "favorites" | "vouches"
  const [activeTab, setActiveTab] = useState("watchlist");
  const [sortBy, setSortBy] = useState("default"); // "default" | "rating" | "year"

  // Live storage collections
  const [watchlist, setWatchlist] = useState([]);
  const [watchedIds, setWatchedIds] = useState([]);
  const [favoriteIds, setFavoriteIds] = useState([]);
  const [customListsCount, setCustomListsCount] = useState(0);
  const [userReviews, setUserReviews] = useState([]);
  const [gameReviews, setGameReviews] = useState([]);
  const [dbProfile, setDbProfile] = useState(null);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const pointerStartedOnOverlayRef = useRef(false);

  // User profile customization
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [customProfile, setCustomProfile] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("vouch_user_profile") || "{}");
    } catch {
      return {};
    }
  });

  const [editName, setEditName] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editGenre, setEditGenre] = useState("");
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2800);
  };

  // 1. Sync Supabase user session
  useEffect(() => {
    async function initUser() {
      if (!supabase) {
        setLoading(false);
        return;
      }
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        setUser(session?.user ?? null);
      } catch (err) {
        console.warn("Auth check warning:", err);
      } finally {
        setLoading(false);
      }
    }
    initUser();
  }, []);

  // 2. Load and sync user collections from localStorage
  const refreshStorage = () => {
    try {
      // A. Watchlist
      const storedWatchlist = JSON.parse(localStorage.getItem("vouch_watchlist") || "[]");
      setWatchlist(Array.isArray(storedWatchlist) ? storedWatchlist : []);

      // B. Watched
      const storedWatched = JSON.parse(localStorage.getItem("vouch_watched") || "[]");
      setWatchedIds(Array.isArray(storedWatched) ? storedWatched : []);

      // C. Favorites
      const storedFavs = JSON.parse(localStorage.getItem("vouch_favorites") || "[]");
      setFavoriteIds(Array.isArray(storedFavs) ? storedFavs : []);

      // D. Custom Lists count
      const storedLists = JSON.parse(localStorage.getItem("vouch_custom_lists") || "[]");
      setCustomListsCount(Array.isArray(storedLists) ? storedLists.length : 0);
    } catch (e) {
      console.warn("Storage sync error:", e);
    }
  };

  useEffect(() => {
    refreshStorage();
    window.addEventListener("storage", refreshStorage);
    return () => window.removeEventListener("storage", refreshStorage);
  }, []);

  // Load profile, movie reviews, and game reviews belonging to the currently logged-in user
  useEffect(() => {
    let cancelled = false;

    async function loadUserData() {
      if (!user) {
        setUserReviews([]);
        setGameReviews([]);
        setDbProfile(null);
        return;
      }

      try {
        const [reviewsRes, profileRes, gameReviewsRes] = await Promise.allSettled([
          getMyMovieReviews(user.id),
          getUserProfile(),
          supabase
            ? supabase
                .from("game_reviews")
                .select("*")
                .eq("user_id", user.id)
                .order("created_at", { ascending: false })
            : Promise.resolve({ data: [] }),
        ]);

        if (!cancelled) {
          if (reviewsRes.status === "fulfilled") {
            setUserReviews(reviewsRes.value || []);
          }
          if (profileRes.status === "fulfilled" && profileRes.value) {
            setDbProfile(profileRes.value);
          }
          if (gameReviewsRes.status === "fulfilled" && Array.isArray(gameReviewsRes.value?.data)) {
            setGameReviews(gameReviewsRes.value.data);
          }
        }
      } catch (error) {
        console.error("Failed to load user data:", error);
        if (!cancelled) showToast("Could not load your profile data");
      }
    }

    loadUserData();

    return () => {
      cancelled = true;
    };
  }, [user]);

  // Compute full movie objects for Watched & Favorites
  const watchedMovies = useMemo(() => {
    return watchedIds
      .map((id) => {
        const info = resolveMovieMetadata(id);
        if (info) return info;
        return (
          watchlist.find((m) => String(m.id) === String(id)) || {
            id,
            title: isNaN(Number(id))
              ? String(id).replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
              : `Movie #${id}`,
            year: "",
            rating: null,
            image: null,
            genres: [],
          }
        );
      })
      .filter(Boolean);
  }, [watchedIds, watchlist]);

  const favoriteMovies = useMemo(() => {
    return favoriteIds
      .map((id) => {
        const info = resolveMovieMetadata(id);
        if (info) return info;
        return (
          watchlist.find((m) => String(m.id) === String(id)) || {
            id,
            title: isNaN(Number(id))
              ? String(id).replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
              : `Movie #${id}`,
            year: "",
            rating: null,
            image: null,
            genres: [],
          }
        );
      })
      .filter(Boolean);
  }, [favoriteIds, watchlist]);

  // Sorting helper for card grids
  const sortMoviesList = (list) => {
    const copy = [...list];
    if (sortBy === "rating") {
      return copy.sort((a, b) => Number(b.rating || b.vote_average || 0) - Number(a.rating || a.vote_average || 0));
    }
    if (sortBy === "year") {
      return copy.sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
    }
    return copy;
  };

  // Actions
  const handleRemoveFromWatchlist = (e, movieId) => {
    e.preventDefault();
    e.stopPropagation();
    const updated = watchlist.filter((m) => String(m.id) !== String(movieId));
    setWatchlist(updated);
    localStorage.setItem("vouch_watchlist", JSON.stringify(updated));
    showToast("Removed from Watchlist");
  };

  const handleRemoveFromWatched = (e, movieId) => {
    e.preventDefault();
    e.stopPropagation();
    const updated = watchedIds.filter((id) => String(id) !== String(movieId));
    setWatchedIds(updated);
    localStorage.setItem("vouch_watched", JSON.stringify(updated));
    showToast("Removed from Watched History");
  };

  const handleRemoveFromFavorites = (e, movieId) => {
    e.preventDefault();
    e.stopPropagation();
    const updated = favoriteIds.filter((id) => String(id) !== String(movieId));
    setFavoriteIds(updated);
    localStorage.setItem("vouch_favorites", JSON.stringify(updated));
    showToast("Removed from Favorites");
  };

  const handleDeleteReview = async (reviewId, isGame = false) => {
    try {
      if (isGame && supabase) {
        const { error } = await supabase
          .from("game_reviews")
          .delete()
          .eq("id", reviewId)
          .eq("user_id", user?.id);
        if (error) throw error;
        setGameReviews((prev) => prev.filter((r) => r.id !== reviewId));
      } else {
        await deleteMovieReview(reviewId);
        setUserReviews((previous) =>
          previous.filter((review) => review.id !== reviewId)
        );
      }

      showToast("Review deleted successfully");
    } catch (error) {
      console.error("Review deletion failed:", error);
      showToast(error.message || "Could not delete review");
    }
  };

  const handleShareProfile = () => {
    try {
      navigator.clipboard.writeText(window.location.href);
      showToast("Profile link copied to clipboard!");
    } catch {
      showToast("Profile URL ready to share!");
    }
  };

  const handleOpenEdit = () => {
    setEditName(customProfile.name || displayName);
    setEditBio(customProfile.bio || dbProfile?.bio || "");
    setEditGenre(customProfile.genre || "");
    setIsEditingProfile(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const nextName = editName.trim() || displayName;
    const nextBio = editBio.trim();
    const nextGenre = editGenre.trim();

    const updated = {
      ...customProfile,
      name: nextName,
      bio: nextBio,
      genre: nextGenre,
    };
    setCustomProfile(updated);
    localStorage.setItem("vouch_user_profile", JSON.stringify(updated));
    window.dispatchEvent(new Event("vouch-profile-updated"));

    if (user) {
      try {
        const saved = await updateUserProfile({
          display_name: nextName,
          bio: nextBio,
        });
        if (saved) setDbProfile(saved);
      } catch (err) {
        console.warn("Backend profile sync warning:", err.message);
      }
    }

    setIsEditingProfile(false);
    showToast("Profile updated successfully!");
  };

  const handleSaveAvatar = async (dataUrl) => {
    const updated = { ...customProfile, avatar_url: dataUrl };
    setCustomProfile(updated);
    localStorage.setItem("vouch_user_profile", JSON.stringify(updated));
    window.dispatchEvent(new Event("vouch-profile-updated"));
    setIsAvatarModalOpen(false);
    showToast("Profile photo updated!");

    if (user) {
      try {
        const saved = await updateUserProfile({ avatar_url: dataUrl });
        if (saved) setDbProfile(saved);
      } catch {}
    }
  };

  const handleRemoveAvatar = async () => {
    const updated = { ...customProfile, avatar_url: "" };
    setCustomProfile(updated);
    localStorage.setItem("vouch_user_profile", JSON.stringify(updated));
    window.dispatchEvent(new Event("vouch-profile-updated"));
    setIsAvatarModalOpen(false);
    showToast("Profile photo removed");

    if (user) {
      try {
        const saved = await updateUserProfile({ avatar_url: "" });
        if (saved) setDbProfile(saved);
      } catch {}
    }
  };

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      if (supabase) {
        await supabase.auth.signOut();
        navigate("/");
      }
    } finally {
      setLoggingOut(false);
      setShowLogoutConfirm(false);
    }
  };

  // Display fields (real user data only — no hardcoded fake badges or bios)
  const displayName =
    customProfile.name ||
    dbProfile?.display_name ||
    user?.user_metadata?.display_name ||
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "Guest";

  const avatarUrl =
    customProfile.avatar_url !== undefined
      ? customProfile.avatar_url || null
      : dbProfile?.avatar_url ||
        user?.user_metadata?.avatar_url ||
        user?.user_metadata?.picture ||
        null;

  const userInitial = displayName.charAt(0).toUpperCase();
  const userHandle = dbProfile?.username
    ? `@${dbProfile.username}`
    : `@${displayName.toLowerCase().replace(/[^a-z0-9]/g, "") || "user"}`;
  const userEmail = user?.email || null;
  const displayBio = customProfile.bio || dbProfile?.bio || "";
  const favoriteGenre = customProfile.genre || "";

  const allVouches = useMemo(() => {
    const movies = userReviews.map((r) => ({
      ...r,
      kind: "movie",
      sortTime: r.createdAt ? Date.parse(r.createdAt) : 0,
      displayRating10: Number(r.rating || 0) * 2,
    }));
    const games = gameReviews.map((r) => ({
      id: r.id,
      kind: "game",
      gameId: r.game_id,
      movieTitle: r.game_title || "Game",
      rating: Math.max(1, Math.min(5, Math.round(Number(r.rating || 8) / 2))),
      displayRating10: Number(r.rating || 0),
      title: `${Number(r.rating || 0).toFixed(1)}/10 Game Vouch`,
      text: r.review_text,
      date: r.created_at ? new Date(r.created_at).toLocaleDateString() : "Verified Vouch",
      sortTime: r.created_at ? Date.parse(r.created_at) : 0,
    }));
    return [...movies, ...games].sort((a, b) => b.sortTime - a.sortTime);
  }, [userReviews, gameReviews]);

  const avgVouchScore = useMemo(() => {
    if (allVouches.length === 0) return "—";
    const sum = allVouches.reduce((acc, v) => acc + (v.displayRating10 || 0), 0);
    return `${(sum / allVouches.length).toFixed(1)} / 10`;
  }, [allVouches]);

  const uniqueTrackedCount = useMemo(() => {
    const ids = new Set([
      ...watchlist.map((m) => String(m.id)),
      ...watchedIds.map((id) => String(id)),
      ...favoriteIds.map((id) => String(id)),
    ]);
    return ids.size;
  }, [watchlist, watchedIds, favoriteIds]);

  const memberSince = useMemo(() => {
    if (!user?.created_at) return "Guest";
    return new Date(user.created_at).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
    });
  }, [user]);

  return (
    <div className="site">
      <Navbar />

      <main className="profile-page-modern">
        <div className="profile-container">
          {/* 1. HERO PROFILE CARD */}
          <section className="profile-card-glass">
            <div className="profile-avatar-wrap">
              <button
                type="button"
                className="profile-avatar-edit-trigger"
                onClick={() => setIsAvatarModalOpen(true)}
                title="Change or crop profile photo"
                aria-label="Edit profile photo"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    className="profile-avatar-core"
                    style={{ objectFit: "cover" }}
                  />
                ) : (
                  <div className="profile-avatar-core">{userInitial}</div>
                )}
                <span className="profile-avatar-hover-badge">
                  <FaCamera />
                </span>
              </button>
              <div className="profile-online-dot" title="Active on Vouch" />
            </div>

            <div className="profile-details-col">
              <div className="profile-title-row">
                <h1>{displayName}</h1>
              </div>

              <div className="profile-submeta-row">
                <span className="profile-handle-tag">{userHandle}</span>
                {userEmail && <span className="profile-email-tag">{userEmail}</span>}
                {favoriteGenre && (
                  <span className="profile-badge-pill" style={{ color: "#f59e0b", borderColor: "rgba(245, 158, 11, 0.3)", background: "rgba(245, 158, 11, 0.1)" }}>
                    <FaFilm style={{ fontSize: "11px" }} />
                    {favoriteGenre}
                  </span>
                )}
              </div>

              {displayBio && <p className="profile-bio-text">{displayBio}</p>}

              {/* Unique Insights Bar (non-repeated stats) */}
              <div className="profile-metrics-row">
                <div
                  className="profile-metric-card"
                  onClick={() => setActiveTab("vouches")}
                  title="Average score across all your Vouches"
                >
                  <div className="profile-metric-header">
                    <span>Avg Vouch</span>
                    <FaStar className="profile-metric-icon" style={{ color: "#f59e0b" }} />
                  </div>
                  <span className="profile-metric-number">{avgVouchScore}</span>
                </div>

                <div
                  className="profile-metric-card"
                  onClick={() => setActiveTab("watchlist")}
                  title="Unique movies & TV shows across Watchlist, Watched & Favorites"
                >
                  <div className="profile-metric-header">
                    <span>Movies Tracked</span>
                    <FaFilm className="profile-metric-icon" style={{ color: "#3b82f6" }} />
                  </div>
                  <span className="profile-metric-number">{uniqueTrackedCount}</span>
                </div>

                <div
                  className="profile-metric-card"
                  onClick={() => navigate("/lists")}
                  title="Open your Custom Lists"
                >
                  <div className="profile-metric-header">
                    <span>Custom Lists</span>
                    <FaLayerGroup className="profile-metric-icon" style={{ color: "#8b5cf6" }} />
                  </div>
                  <span className="profile-metric-number">{customListsCount}</span>
                </div>

                <div className="profile-metric-card" style={{ cursor: "default" }}>
                  <div className="profile-metric-header">
                    <span>Member Since</span>
                    <FaCalendarAlt className="profile-metric-icon" style={{ color: "#10b981" }} />
                  </div>
                  <span className="profile-metric-number" style={{ fontSize: "20px" }}>
                    {memberSince}
                  </span>
                </div>
              </div>
            </div>

            {/* Actions Toolbar */}
            <div className="profile-actions-toolbar">
              <button
                type="button"
                className="profile-edit-btn"
                onClick={handleOpenEdit}
                aria-label="Edit Profile Bio & Details"
              >
                <FaUserEdit />
                <span>Edit Profile</span>
              </button>

              <button
                type="button"
                className="profile-share-btn"
                onClick={handleShareProfile}
                aria-label="Share Profile"
              >
                <FaShareAlt />
                <span>Share Profile</span>
              </button>

              {user ? (
                <button
                  type="button"
                  className="profile-signout-btn"
                  onClick={() => setShowLogoutConfirm(true)}
                  aria-label="Sign Out"
                >
                  <FaSignOutAlt />
                  <span>Sign Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="profile-edit-btn"
                  style={{ background: "#ff5436", color: "#ffffff", borderColor: "#ff5436" }}
                  onClick={openLogin}
                >
                  <span>Sign In</span>
                </button>
              )}
            </div>
          </section>

          {/* 2. NAVIGATION TABS BAR */}
          <div className="profile-tabs-container">
            <div className="profile-tabs-list" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "watchlist"}
                className={`profile-nav-tab ${activeTab === "watchlist" ? "active" : ""}`}
                onClick={() => setActiveTab("watchlist")}
              >
                <FaBookmark />
                <span>Saved Watchlist</span>
                <span className="profile-tab-count">{watchlist.length}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "watched"}
                className={`profile-nav-tab ${activeTab === "watched" ? "active" : ""}`}
                onClick={() => setActiveTab("watched")}
              >
                <FaEye />
                <span>Watched History</span>
                <span className="profile-tab-count">{watchedMovies.length}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "favorites"}
                className={`profile-nav-tab ${activeTab === "favorites" ? "active" : ""}`}
                onClick={() => setActiveTab("favorites")}
              >
                <FaHeart />
                <span>Favorites</span>
                <span className="profile-tab-count">{favoriteMovies.length}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "vouches"}
                className={`profile-nav-tab ${activeTab === "vouches" ? "active" : ""}`}
                onClick={() => setActiveTab("vouches")}
              >
                <FaPen />
                <span>My Vouches</span>
                <span className="profile-tab-count">{allVouches.length}</span>
              </button>
            </div>

            {/* Sort Filter (for movie grids) */}
            {activeTab !== "vouches" && (
              <div className="profile-sort-wrap">
                <FaSlidersH style={{ fontSize: "12px" }} />
                <span>Sort by:</span>
                <select
                  className="profile-sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="default">Recently Added</option>
                  <option value="rating">Highest Rated</option>
                  <option value="year">Release Year</option>
                </select>
              </div>
            )}
          </div>

          {/* 3. TAB PANELS */}

          {/* TAB 1: WATCHLIST */}
          {activeTab === "watchlist" && (
            <section className="profile-tab-panel">
              {watchlist.length === 0 ? (
                <div className="profile-empty-panel">
                  <div className="profile-empty-icon">
                    <FaBookmark />
                  </div>
                  <h3>Your watchlist is empty</h3>
                  <p>
                    Browse movies and click "+ Watchlist" on any movie or TV show to save it for later.
                  </p>
                  <Link to="/lists" className="btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <span>Explore Movie Lists</span>
                    <FaArrowRight style={{ fontSize: "12px" }} />
                  </Link>
                </div>
              ) : (
                <div className="profile-cards-grid">
                  {sortMoviesList(watchlist).map((movie) => (
                    <div key={movie.id} className="profile-movie-card">
                      <Link to={getTitleUrl(movie)}>
                        <div className="profile-poster-holder">
                          <img
                            src={getProfilePoster(movie)}
                            alt={movie.title}
                            loading="lazy"
                          />
                          <span className="profile-poster-badge">
                            <FaStar style={{ color: "#f59e0b", fontSize: "10px" }} />
                            {Number(movie.rating || movie.vote_average || 8.5).toFixed(1)}
                          </span>

                          <button
                            type="button"
                            className="profile-card-action-btn"
                            title="Remove from Watchlist"
                            onClick={(e) => handleRemoveFromWatchlist(e, movie.id)}
                            aria-label={`Remove ${movie.title} from Watchlist`}
                          >
                            <FaTimes style={{ fontSize: "11px" }} />
                          </button>
                        </div>

                        <div className="profile-card-details">
                          <span className="profile-card-genre">
                            {Array.isArray(movie.genres) ? movie.genres[0] : "SAVED"}
                          </span>
                          <h3 className="profile-card-title">{movie.title}</h3>
                          <div className="profile-card-meta">
                            <span>{movie.year || "2024"}</span>
                            <span style={{ color: "#10b981" }}>Ready to Watch</span>
                          </div>
                        </div>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: WATCHED HISTORY */}
          {activeTab === "watched" && (
            <section className="profile-tab-panel">
              {watchedMovies.length === 0 ? (
                <div className="profile-empty-panel">
                  <div className="profile-empty-icon" style={{ background: "rgba(59, 130, 246, 0.1)", color: "#3b82f6" }}>
                    <FaEye />
                  </div>
                  <h3>No watched movies logged yet</h3>
                  <p>
                    Track movies you've completed! Click "Mark Watched" on any movie page to build your film log.
                  </p>
                  <Link to="/" className="btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <span>Browse Popular Titles</span>
                    <FaArrowRight style={{ fontSize: "12px" }} />
                  </Link>
                </div>
              ) : (
                <div className="profile-cards-grid">
                  {sortMoviesList(watchedMovies).map((movie) => (
                    <div key={movie.id} className="profile-movie-card">
                      <Link to={getTitleUrl(movie)}>
                        <div className="profile-poster-holder">
                          <img
                            src={getProfilePoster(movie)}
                            alt={movie.title}
                            loading="lazy"
                          />
                          <span className="profile-poster-badge" style={{ color: "#3b82f6" }}>
                            <FaCheckCircle style={{ fontSize: "10px" }} />
                            Watched
                          </span>

                          <button
                            type="button"
                            className="profile-card-action-btn"
                            title="Remove from Watched"
                            onClick={(e) => handleRemoveFromWatched(e, movie.id)}
                            aria-label={`Remove ${movie.title} from Watched`}
                          >
                            <FaTimes style={{ fontSize: "11px" }} />
                          </button>
                        </div>

                        <div className="profile-card-details">
                          <span className="profile-card-genre" style={{ color: "#3b82f6" }}>WATCHED LOG</span>
                          <h3 className="profile-card-title">{movie.title}</h3>
                          <div className="profile-card-meta">
                            <span>{movie.year || "2024"}</span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                              <FaStar style={{ color: "#f59e0b", fontSize: "10px" }} />
                              {Number(movie.rating || movie.vote_average || 8.5).toFixed(1)}
                            </span>
                          </div>
                        </div>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: FAVORITES */}
          {activeTab === "favorites" && (
            <section className="profile-tab-panel">
              {favoriteMovies.length === 0 ? (
                <div className="profile-empty-panel">
                  <div className="profile-empty-icon" style={{ background: "rgba(236, 72, 153, 0.1)", color: "#ec4899" }}>
                    <FaHeart />
                  </div>
                  <h3>No favorites saved yet</h3>
                  <p>
                    Tap the heart icon on films that blew you away to pin them to your personal Hall of Fame.
                  </p>
                  <Link to="/lists" className="btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <span>Explore Great Lists</span>
                    <FaArrowRight style={{ fontSize: "12px" }} />
                  </Link>
                </div>
              ) : (
                <div className="profile-cards-grid">
                  {sortMoviesList(favoriteMovies).map((movie) => (
                    <div key={movie.id} className="profile-movie-card">
                      <Link to={getTitleUrl(movie)}>
                        <div className="profile-poster-holder">
                          <img
                            src={getProfilePoster(movie)}
                            alt={movie.title}
                            loading="lazy"
                          />
                          <span className="profile-poster-badge" style={{ color: "#ec4899" }}>
                            <FaHeart style={{ fontSize: "10px" }} />
                            Favorite
                          </span>

                          <button
                            type="button"
                            className="profile-card-action-btn"
                            title="Remove from Favorites"
                            onClick={(e) => handleRemoveFromFavorites(e, movie.id)}
                            aria-label={`Remove ${movie.title} from Favorites`}
                          >
                            <FaTimes style={{ fontSize: "11px" }} />
                          </button>
                        </div>

                        <div className="profile-card-details">
                          <span className="profile-card-genre" style={{ color: "#ec4899" }}>ALL-TIME FAVORITE</span>
                          <h3 className="profile-card-title">{movie.title}</h3>
                          <div className="profile-card-meta">
                            <span>{movie.year || "2024"}</span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                              <FaStar style={{ color: "#f59e0b", fontSize: "10px" }} />
                              {Number(movie.rating || movie.vote_average || 9.0).toFixed(1)}
                            </span>
                          </div>
                        </div>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 4: MY VOUCHES / REVIEWS (MOVIES & GAMES) */}
          {activeTab === "vouches" && (
            <section className="profile-tab-panel">
              {allVouches.length === 0 ? (
                <div className="profile-empty-panel">
                  <div className="profile-empty-icon" style={{ background: "rgba(16, 185, 129, 0.1)", color: "#10b981" }}>
                    <FaPen />
                  </div>
                  <h3>No reviews written yet</h3>
                  <p>
                    Watched a movie or played a game recently? Write a vouch on any movie, TV show, or game page.
                  </p>
                  <Link to="/search" className="btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <span>Find a Movie or Game to Review</span>
                    <FaArrowRight style={{ fontSize: "12px" }} />
                  </Link>
                </div>
              ) : (
                <div className="profile-reviews-list">
                  {allVouches.map((rev) => (
                    <article key={`${rev.kind}-${rev.id}`} className="profile-review-card">
                      <div className="profile-review-header">
                        <div>
                          <Link
                            to={
                              rev.kind === "game"
                                ? `/game/${rev.gameId}`
                                : getTitleUrl({
                                    id: rev.movieId,
                                    title: rev.movieTitle,
                                    movieSlug: rev.movieSlug,
                                    type: rev.mediaType,
                                  })
                            }
                            className="profile-review-film-link"
                          >
                            {rev.kind === "game" ? (
                              <FaGamepad style={{ fontSize: "12px", color: "#a78bfa" }} />
                            ) : (
                              <FaFilm style={{ fontSize: "11px", color: "#ff684d" }} />
                            )}
                            <span>{rev.movieTitle}</span>
                            <FaArrowRight style={{ fontSize: "11px" }} />
                          </Link>

                          <div className="profile-review-stars">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <FaStar
                                key={i}
                                style={{
                                  color: i < rev.rating ? "#f59e0b" : "#4b5563",
                                  fontSize: "12px",
                                }}
                              />
                            ))}
                            <span style={{ marginLeft: "8px", fontSize: "12px", color: "#a1a1aa" }}>
                              {rev.date || "Verified Vouch"}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="profile-card-action-btn"
                          style={{ position: "static", width: "28px", height: "28px" }}
                          onClick={() => handleDeleteReview(rev.id, rev.kind === "game")}
                          title="Delete Review"
                          aria-label="Delete Review"
                        >
                          <FaTimes style={{ fontSize: "11px" }} />
                        </button>
                      </div>

                      <h3 className="profile-review-heading">{rev.title}</h3>
                      <p className="profile-review-body">{rev.text}</p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      {/* 4. EDIT PROFILE MODAL */}
      {isEditingProfile && (
        <div
          className="profile-modal-overlay"
          onMouseDown={(e) => {
            pointerStartedOnOverlayRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            if (pointerStartedOnOverlayRef.current && e.target === e.currentTarget) {
              setIsEditingProfile(false);
            }
            pointerStartedOnOverlayRef.current = false;
          }}
        >
          <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-header">
              <h2>Customize Profile</h2>
              <button
                type="button"
                className="profile-modal-close"
                onClick={() => setIsEditingProfile(false)}
                aria-label="Close edit profile dialog"
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSaveProfile}>
              <div className="profile-form-group">
                <label htmlFor="edit-name">Display Name</label>
                <input
                  id="edit-name"
                  type="text"
                  className="profile-form-input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Your Name or Alias"
                  maxLength={40}
                  required
                />
              </div>

              <div className="profile-form-group">
                <label htmlFor="edit-genre">Favorite Genre / Cinema Focus</label>
                <input
                  id="edit-genre"
                  type="text"
                  className="profile-form-input"
                  value={editGenre}
                  onChange={(e) => setEditGenre(e.target.value)}
                  placeholder="e.g. Sci-Fi, Psychological Thrillers, Nolan Fan"
                  maxLength={50}
                />
              </div>

              <div className="profile-form-group">
                <label htmlFor="edit-bio">Bio Tagline</label>
                <textarea
                  id="edit-bio"
                  className="profile-form-textarea"
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Share a sentence about your film taste..."
                  maxLength={160}
                />
              </div>

              <div style={{ display: "flex", gap: "10px", marginTop: "24px" }}>
                <button
                  type="button"
                  className="profile-edit-btn"
                  style={{ flex: 1 }}
                  onClick={() => setIsEditingProfile(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ flex: 1, justifyContent: "center" }}
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. AVATAR CROP / UPLOAD MODAL */}
      <AvatarCropModal
        isOpen={isAvatarModalOpen}
        currentAvatar={avatarUrl}
        onSave={handleSaveAvatar}
        onRemove={handleRemoveAvatar}
        onClose={() => setIsAvatarModalOpen(false)}
      />

      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        onCancel={() => setShowLogoutConfirm(false)}
        onConfirm={handleLogout}
        loading={loggingOut}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="profile-toast-pill" role="status">
          {toastMessage}
        </div>
      )}
    </div>
  );
}

