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
  FaCheckCircle,
} from "react-icons/fa";
import Navbar from "../components/Navbar";
import AvatarCropModal from "../components/AvatarCropModal";
import LogoutConfirmModal from "../components/LogoutConfirmModal";
import ConfirmModal from "../components/ConfirmModal";
import UndoToast from "../components/UndoToast";
import { supabase } from "../lib/supabase";
import {
  getUserMediaLists,
  addToMediaList,
  removeFromMediaList,
  getUserAllReviews,
  upsertMediaReview,
  deleteMediaReview,
  getProfileById,
  updateProfileById,
  uploadProfileAvatar,
  validateUsername,
} from "../lib/vouchSupabase";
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

  // Live Supabase collections
  const [watchlist, setWatchlist] = useState([]);
  const [watchedMovies, setWatchedMovies] = useState([]);
  const [favoriteMovies, setFavoriteMovies] = useState([]);
  const [customListsCount, setCustomListsCount] = useState(0);
  const [userReviews, setUserReviews] = useState([]);
  const [dbProfile, setDbProfile] = useState(null);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const pointerStartedOnOverlayRef = useRef(false);

  // User profile customization
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editUsername, setEditUsername] = useState("");
  const [editName, setEditName] = useState("");
  const [editBio, setEditBio] = useState("");
  const [profileSaveError, setProfileSaveError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const toastTimerRef = useRef(null);

  const showToast = (msg, options = {}) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const payload = options?.onUndo ? { message: msg, ...options } : msg;
    setToastMessage(payload);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, options?.onUndo ? 6000 : 2800);
  };

  // 1. Sync Supabase user session + auth state changes
  useEffect(() => {
    let mounted = true;
    if (!supabase) {
      setLoading(false);
      return;
    }
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (mounted) setUser(session?.user ?? null);
      })
      .catch((err) => console.warn("Auth check warning:", err))
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  // 2. Load custom lists count from localStorage (custom lists remain local)
  useEffect(() => {
    try {
      const storedLists = JSON.parse(localStorage.getItem("vouch_custom_lists") || "[]");
      setCustomListsCount(Array.isArray(storedLists) ? storedLists.length : 0);
    } catch {
      setCustomListsCount(0);
    }
  }, []);

  // 3. Load profile, lists (watchlist/watched/favorites), and movie+game reviews from Supabase
  useEffect(() => {
    let cancelled = false;

    async function loadUserData() {
      if (!user) {
        setWatchlist([]);
        setWatchedMovies([]);
        setFavoriteMovies([]);
        setUserReviews([]);
        setDbProfile(null);
        return;
      }

      try {
        const [listsRes, reviewsRes, profileRes] = await Promise.allSettled([
          getUserMediaLists(user.id),
          getUserAllReviews(user.id),
          getProfileById(user.id),
        ]);

        if (!cancelled) {
          if (listsRes.status === "fulfilled" && listsRes.value) {
            setWatchlist(listsRes.value.watchlist || []);
            setWatchedMovies(listsRes.value.watched || []);
            setFavoriteMovies(listsRes.value.favorites || []);
          }
          if (reviewsRes.status === "fulfilled") {
            setUserReviews(reviewsRes.value || []);
          }
          if (profileRes.status === "fulfilled" && profileRes.value) {
            setDbProfile(profileRes.value);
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

  // Actions (confirmed + undoable)
  const removeListItemWithUndo = (item, listType, label, setter) => {
    if (!user) return openLogin();
    const mediaId = String(item.movie_id || item.id);
    const mediaType = item.media_type || "movie";

    setConfirmAction({
      title: `Remove from ${label}`,
      message: `Remove "${item.title}" from your ${label}?`,
      confirmLabel: "Remove",
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await removeFromMediaList({
            userId: user.id,
            mediaId,
            mediaType,
            listType,
          });
          setter((list) =>
            list.filter((m) => !(String(m.movie_id || m.id) === mediaId && (m.media_type || "movie") === mediaType))
          );
          setConfirmAction(null);
          showToast(`Removed from ${label}`, {
            onUndo: async () => {
              try {
                const restored = await addToMediaList({
                  userId: user.id,
                  mediaId,
                  mediaType,
                  listType,
                  movieData: item,
                });
                setter((list) => [restored, ...list]);
                showToast(`Restored to ${label}`);
              } catch (err) {
                showToast(err.message || `Could not restore to ${label}`);
              }
            },
          });
        } catch (err) {
          showToast(err.message || `Could not remove from ${label}`);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  const handleRemoveFromWatchlist = (e, item) => {
    e.preventDefault();
    e.stopPropagation();
    removeListItemWithUndo(item, "watchlist", "Watchlist", setWatchlist);
  };

  const handleRemoveFromWatched = (e, item) => {
    e.preventDefault();
    e.stopPropagation();
    removeListItemWithUndo(item, "watched", "Watched History", setWatchedMovies);
  };

  const handleRemoveFromFavorites = (e, item) => {
    e.preventDefault();
    e.stopPropagation();
    removeListItemWithUndo(item, "favorites", "Favourites", setFavoriteMovies);
  };

  const handleDeleteReview = (revOrId) => {
    if (!user) return openLogin();
    const rev =
      typeof revOrId === "object" && revOrId?.id
        ? revOrId
        : userReviews.find((r) => r.id === revOrId);
    if (!rev) return;

    setConfirmAction({
      title: "Delete Review",
      message: `Are you sure you want to delete your ${rev.displayRating10 ?? rev.rating}/10 vouch for "${rev.movieTitle}"?`,
      confirmLabel: "Delete Review",
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await deleteMediaReview({ userId: user.id, reviewId: rev.id });
          setUserReviews((previous) => previous.filter((r) => r.id !== rev.id));
          setConfirmAction(null);
          showToast("Review deleted", {
            onUndo: async () => {
              try {
                const restored = await upsertMediaReview({
                  userId: user.id,
                  mediaId: rev.movieId,
                  mediaType: rev.mediaType || "movie",
                  movieTitle: rev.movieTitle,
                  rating: rev.displayRating10 ?? rev.rating,
                  title: rev.title,
                  reviewText: rev.text || rev.review_text || "",
                });
                setUserReviews((previous) => [
                  restored,
                  ...previous.filter((r) => r.id !== restored.id),
                ]);
                showToast("Review restored");
              } catch (err) {
                showToast(err.message || "Could not restore review");
              }
            },
          });
        } catch (error) {
          console.error("Review deletion failed:", error);
          showToast(error.message || "Could not delete review");
        } finally {
          setConfirmBusy(false);
        }
      },
    });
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
    if (!user) return openLogin();
    setProfileSaveError("");
    setEditUsername(dbProfile?.username || user?.user_metadata?.username || "");
    setEditName(dbProfile?.display_name || displayName);
    setEditBio(dbProfile?.bio || "");
    setIsEditingProfile(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!user) return openLogin();
    setProfileSaveError("");

    const usernameCheck = validateUsername(editUsername);
    if (!usernameCheck.valid) {
      setProfileSaveError(usernameCheck.error);
      return;
    }

    const nextName = editName.trim() || usernameCheck.value;
    const nextBio = editBio.trim();

    setSavingProfile(true);
    try {
      const saved = await updateProfileById(user.id, {
        username: usernameCheck.value,
        display_name: nextName,
        bio: nextBio,
      });
      if (saved) setDbProfile(saved);
      setIsEditingProfile(false);
      showToast("Profile updated successfully!");
    } catch (err) {
      console.error("Profile update failed:", err);
      setProfileSaveError(err.message || "Could not update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveAvatar = async (dataUrl) => {
    if (!user) return openLogin();
    setIsAvatarModalOpen(false);
    try {
      const saved = await uploadProfileAvatar(user.id, dataUrl);
      if (saved) setDbProfile(saved);
      showToast("Profile photo updated!");
    } catch (err) {
      console.error("Avatar upload failed:", err);
      showToast(err.message || "Could not upload profile photo");
    }
  };

  const handleRemoveAvatar = () => {
    if (!user) return openLogin();
    const previousAvatar = dbProfile?.avatar_url || null;
    setIsAvatarModalOpen(false);
    setConfirmAction({
      title: "Remove Profile Photo",
      message: "Are you sure you want to remove your profile photo?",
      confirmLabel: "Remove Photo",
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          const saved = await updateProfileById(user.id, { avatar_url: null });
          if (saved) setDbProfile(saved);
          setConfirmAction(null);
          showToast("Profile photo removed", {
            onUndo: previousAvatar
              ? async () => {
                  try {
                    const restored = await updateProfileById(user.id, { avatar_url: previousAvatar });
                    if (restored) setDbProfile(restored);
                    showToast("Profile photo restored");
                  } catch (err) {
                    showToast(err.message || "Could not restore photo");
                  }
                }
              : undefined,
          });
        } catch (err) {
          console.error("Avatar removal failed:", err);
          showToast(err.message || "Could not remove profile photo");
        } finally {
          setConfirmBusy(false);
        }
      },
    });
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

  // Display fields (real Supabase profile data)
  const displayName =
    dbProfile?.display_name ||
    dbProfile?.username ||
    user?.user_metadata?.display_name ||
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "Guest";

  const avatarUrl =
    dbProfile?.avatar_url ||
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    null;

  const userInitial = displayName.charAt(0).toUpperCase();
  const userHandle = dbProfile?.username
    ? `@${dbProfile.username}`
    : `@${displayName.toLowerCase().replace(/[^a-z0-9]/g, "") || "user"}`;
  const userEmail = user?.email || null;
  const displayBio = dbProfile?.bio || "";

  const allVouches = useMemo(() => {
    return (userReviews || [])
      .map((r) => ({
        ...r,
        kind: r.mediaType === "game" ? "game" : "movie",
        gameId: r.mediaType === "game" ? r.movieId : null,
        sortTime: r.createdAt ? Date.parse(r.createdAt) : 0,
        displayRating10: Number(r.rating ?? 0),
      }))
      .sort((a, b) => b.sortTime - a.sortTime);
  }, [userReviews]);

  const avgVouchScore = useMemo(() => {
    if (allVouches.length === 0) return "—";
    const sum = allVouches.reduce((acc, v) => acc + (v.displayRating10 || 0), 0);
    return `${(sum / allVouches.length).toFixed(1)} / 10`;
  }, [allVouches]);

  const uniqueTrackedCount = useMemo(() => {
    const ids = new Set([
      ...watchlist.map((m) => `${m.media_type || "movie"}:${m.movie_id || m.id}`),
      ...watchedMovies.map((m) => `${m.media_type || "movie"}:${m.movie_id || m.id}`),
      ...favoriteMovies.map((m) => `${m.media_type || "movie"}:${m.movie_id || m.id}`),
    ]);
    return ids.size;
  }, [watchlist, watchedMovies, favoriteMovies]);

  const memberSince = useMemo(() => {
    if (!user?.created_at) return "Guest";
    return new Date(user.created_at).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
    });
  }, [user]);

  if (!loading && !user) {
    return (
      <div className="site">
        <Navbar />
        <main className="profile-page-modern">
          <div className="profile-container">
            <div className="profile-empty-panel" style={{ marginTop: "48px" }}>
              <div className="profile-empty-icon">
                <FaUserEdit />
              </div>
              <h3>Sign in to view your Profile</h3>
              <p>
                Access your Watchlist, Watched history, Favourites, and community Vouches across movies, TV shows, and games.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={openLogin}
                style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}
              >
                <span>Sign In to Vouch</span>
                <FaArrowRight style={{ fontSize: "12px" }} />
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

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
                    <div key={`${movie.media_type || "movie"}-${movie.id}`} className="profile-movie-card">
                      <Link to={movie.media_type === "game" ? `/game/${movie.movie_id || movie.id}` : getTitleUrl(movie)}>
                        <div className="profile-poster-holder">
                          <img
                            src={getProfilePoster(movie)}
                            alt={movie.title}
                            loading="lazy"
                          />
                          {movie.rating && (
                            <span className="profile-poster-badge">
                              <FaStar style={{ color: "#f59e0b", fontSize: "10px" }} />
                              {Number(movie.rating).toFixed(1)}
                            </span>
                          )}

                          <button
                            type="button"
                            className="profile-card-action-btn"
                            title="Remove from Watchlist"
                            onClick={(e) => handleRemoveFromWatchlist(e, movie)}
                            aria-label={`Remove ${movie.title} from Watchlist`}
                          >
                            <FaTimes style={{ fontSize: "11px" }} />
                          </button>
                        </div>

                        <div className="profile-card-details">
                          <span className="profile-card-genre">
                            {movie.media_type === "game" ? "GAME" : Array.isArray(movie.genres) ? movie.genres[0] : "MOVIE / TV"}
                          </span>
                          <h3 className="profile-card-title">{movie.title}</h3>
                          <div className="profile-card-meta">
                            <span>{movie.year || "—"}</span>
                            <span style={{ color: "#10b981" }}>In Watchlist</span>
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
                    <div key={`${movie.media_type || "movie"}-${movie.id}`} className="profile-movie-card">
                      <Link to={movie.media_type === "game" ? `/game/${movie.movie_id || movie.id}` : getTitleUrl(movie)}>
                        <div className="profile-poster-holder">
                          <img
                            src={getProfilePoster(movie)}
                            alt={movie.title}
                            loading="lazy"
                          />
                          <span className="profile-poster-badge" style={{ color: "#3b82f6" }}>
                            <FaCheckCircle style={{ fontSize: "10px" }} />
                            {movie.media_type === "game" ? "Played" : "Watched"}
                          </span>

                          <button
                            type="button"
                            className="profile-card-action-btn"
                            title="Remove from Watched"
                            onClick={(e) => handleRemoveFromWatched(e, movie)}
                            aria-label={`Remove ${movie.title} from Watched`}
                          >
                            <FaTimes style={{ fontSize: "11px" }} />
                          </button>
                        </div>

                        <div className="profile-card-details">
                          <span className="profile-card-genre" style={{ color: "#3b82f6" }}>
                            {movie.media_type === "game" ? "PLAYED GAME" : "WATCHED LOG"}
                          </span>
                          <h3 className="profile-card-title">{movie.title}</h3>
                          <div className="profile-card-meta">
                            <span>{movie.year || "—"}</span>
                            {movie.rating && (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                                <FaStar style={{ color: "#f59e0b", fontSize: "10px" }} />
                                {Number(movie.rating).toFixed(1)}
                              </span>
                            )}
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
                    <div key={`${movie.media_type || "movie"}-${movie.id}`} className="profile-movie-card">
                      <Link to={movie.media_type === "game" ? `/game/${movie.movie_id || movie.id}` : getTitleUrl(movie)}>
                        <div className="profile-poster-holder">
                          <img
                            src={getProfilePoster(movie)}
                            alt={movie.title}
                            loading="lazy"
                          />
                          <span className="profile-poster-badge" style={{ color: "#ec4899" }}>
                            <FaHeart style={{ fontSize: "10px" }} />
                            Favourite
                          </span>

                          <button
                            type="button"
                            className="profile-card-action-btn"
                            title="Remove from Favourites"
                            onClick={(e) => handleRemoveFromFavorites(e, movie)}
                            aria-label={`Remove ${movie.title} from Favourites`}
                          >
                            <FaTimes style={{ fontSize: "11px" }} />
                          </button>
                        </div>

                        <div className="profile-card-details">
                          <span className="profile-card-genre" style={{ color: "#ec4899" }}>
                            {movie.media_type === "game" ? "FAVOURITE GAME" : "ALL-TIME FAVOURITE"}
                          </span>
                          <h3 className="profile-card-title">{movie.title}</h3>
                          <div className="profile-card-meta">
                            <span>{movie.year || "—"}</span>
                            {movie.rating && (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                                <FaStar style={{ color: "#f59e0b", fontSize: "10px" }} />
                                {Number(movie.rating).toFixed(1)}
                              </span>
                            )}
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
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontWeight: 700,
                                color: "#f59e0b",
                                fontSize: "13px",
                              }}
                            >
                              <FaStar style={{ fontSize: "12px" }} />
                              {rev.displayRating10}/10
                            </span>
                            <span style={{ marginLeft: "10px", fontSize: "12px", color: "#a1a1aa" }}>
                              {rev.date || "Verified Vouch"}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="profile-card-action-btn"
                          style={{ position: "static", width: "28px", height: "28px" }}
                          onClick={() => handleDeleteReview(rev)}
                          title="Delete Review"
                          aria-label="Delete Review"
                        >
                          <FaTimes style={{ fontSize: "11px" }} />
                        </button>
                      </div>

                      {rev.title && <h3 className="profile-review-heading">{rev.title}</h3>}
                      {rev.text ? (
                        <p className="profile-review-body">{rev.text}</p>
                      ) : (
                        <p className="profile-review-body" style={{ opacity: 0.6, fontStyle: "italic" }}>
                          Rated {rev.displayRating10}/10 without written review.
                        </p>
                      )}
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
              {profileSaveError && (
                <div
                  role="alert"
                  style={{
                    marginBottom: "14px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "rgba(239, 68, 68, 0.14)",
                    border: "1px solid rgba(239, 68, 68, 0.35)",
                    color: "#fca5a5",
                    fontSize: "13px",
                  }}
                >
                  {profileSaveError}
                </div>
              )}

              <div className="profile-form-group">
                <label htmlFor="edit-username">Username</label>
                <input
                  id="edit-username"
                  type="text"
                  className="profile-form-input"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  placeholder="your_handle"
                  maxLength={20}
                  required
                />
              </div>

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
                <label htmlFor="edit-bio">Bio</label>
                <textarea
                  id="edit-bio"
                  className="profile-form-textarea"
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Share a sentence about your taste in movies and games..."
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
                  disabled={savingProfile}
                  style={{ flex: 1, justifyContent: "center" }}
                >
                  {savingProfile ? "Saving..." : "Save Changes"}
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

      <ConfirmModal
        isOpen={Boolean(confirmAction)}
        title={confirmAction?.title}
        message={confirmAction?.message}
        confirmLabel={confirmAction?.confirmLabel || "Confirm"}
        loading={confirmBusy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => confirmAction?.onConfirm?.()}
      />

      {/* Toast Notification with optional Undo */}
      <UndoToast toast={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>
  );
}

