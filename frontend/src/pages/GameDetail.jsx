import React, { useState, useEffect, useRef } from "react";
import { useParams, Link, useLocation } from "react-router-dom";
import {
  FaStar,
  FaCalendarAlt,
  FaExternalLinkAlt,
  FaGamepad,
  FaUsers,
  FaBuilding,
  FaArrowLeft,
  FaCheck,
  FaCheckCircle,
  FaBookmark,
  FaSteam,
  FaPlaystation,
  FaXbox,
  FaWikipediaW,
  FaFacebookF,
  FaTwitch,
  FaYoutube,
  FaRedditAlien,
  FaDiscord,
  FaInstagram,
  FaApple,
  FaGooglePlay,
  FaTiktok,
  FaGlobe,
  FaPlay,
  FaTimes,
  FaChevronLeft,
  FaChevronRight,
  FaExpand,
  FaEye,
  FaHeart,
  FaRegHeart,
  FaPen,
  FaTrash,
} from "react-icons/fa";
import {
  SiEpicgames,
  SiGogdotcom,
  SiX,
  SiBluesky,
  SiItchdotio,
  SiFandom,
} from "react-icons/si";
import Navbar from "../components/Navbar";
import AnimationLoader from "../components/AnimationLoader";
import ConfirmModal from "../components/ConfirmModal";
import UndoToast from "../components/UndoToast";
import { getGameDetails } from "../api/igdb";
import { supabase } from "../lib/supabase";
import { useAuthModal } from "../context/AuthModalContext";
import { extractPosterAccentColor, setGlobalScrollbarColor } from "../utils/posterColor";
import {
  getMediaListStatus,
  addToMediaList,
  removeFromMediaList,
  getMediaReviews,
  upsertMediaReview,
  deleteMediaReview,
} from "../lib/vouchSupabase";
import "./GameDetail.css";

function getWebsiteMeta(url, category) {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {}

  if (host.includes("steampowered.com")) return { label: "Steam", icon: <FaSteam />, group: "download" };
  if (host.includes("playstation.com")) return { label: "PlayStation", icon: <FaPlaystation />, group: "download" };
  if (host.includes("xbox.com")) return { label: "Xbox", icon: <FaXbox />, group: "download" };
  if (host.includes("nintendo.com")) return { label: "Nintendo", icon: <FaGamepad />, group: "download" };
  if (host.includes("epicgames.com")) return { label: "Epic Games", icon: <SiEpicgames />, group: "download" };
  if (host.includes("gog.com")) return { label: "GOG", icon: <SiGogdotcom />, group: "download" };
  if (host.includes("apps.apple.com")) return { label: "App Store", icon: <FaApple />, group: "download" };
  if (host.includes("play.google.com")) return { label: "Google Play", icon: <FaGooglePlay />, group: "download" };
  if (host.includes("itch.io")) return { label: "itch.io", icon: <SiItchdotio />, group: "download" };

  if (host.includes("twitter.com") || host === "x.com" || host.endsWith(".x.com")) return { label: "X / Twitter", icon: <SiX />, group: "social" };
  if (host.includes("facebook.com")) return { label: "Facebook", icon: <FaFacebookF />, group: "social" };
  if (host.includes("instagram.com")) return { label: "Instagram", icon: <FaInstagram />, group: "social" };
  if (host.includes("youtube.com") || host.includes("youtu.be")) return { label: "YouTube", icon: <FaYoutube />, group: "social" };
  if (host.includes("twitch.tv")) return { label: "Twitch", icon: <FaTwitch />, group: "social" };
  if (host.includes("reddit.com")) return { label: "Reddit", icon: <FaRedditAlien />, group: "social" };
  if (host.includes("discord.gg") || host.includes("discord.com")) return { label: "Discord", icon: <FaDiscord />, group: "social" };
  if (host.includes("bsky.app")) return { label: "Bluesky", icon: <SiBluesky />, group: "social" };
  if (host.includes("tiktok.com")) return { label: "TikTok", icon: <FaTiktok />, group: "social" };

  if (host.includes("wikipedia.org")) return { label: "Wikipedia", icon: <FaWikipediaW />, group: "official" };
  if (host.includes("fandom.com") || host.includes("wikia.com")) return { label: "Fandom Wiki", icon: <SiFandom />, group: "official" };

  return { label: host || category || "Official Website", icon: <FaGlobe />, group: "official" };
}

export default function GameDetail() {
  const { id } = useParams();
  const location = useLocation();
  const { openLogin } = useAuthModal();

  const [game, setGame] = useState(() => location.state?.prefillGame || null);
  const [loading, setLoading] = useState(() => !location.state?.prefillGame);
  const [error, setError] = useState(null);

  // User interaction states
  const [currentUser, setCurrentUser] = useState(null);
  const [userRating, setUserRating] = useState(8);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewText, setReviewText] = useState("");
  const [reviews, setReviews] = useState([]);
  const [inWishlist, setInWishlist] = useState(false);
  const [inWatched, setInWatched] = useState(false);
  const [inFavorites, setInFavorites] = useState(false);
  const [listBusy, setListBusy] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [confirmDeleteReview, setConfirmDeleteReview] = useState(null);
  const [deletingReview, setDeletingReview] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showGameToast = (msg, options = {}) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const payload = options?.onUndo ? { message: msg, ...options } : msg;
    setToast(payload);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, options?.onUndo ? 6000 : 2800);
  };
  const [activeMediaTab, setActiveMediaTab] = useState("screenshots"); // 'screenshots' | 'artworks'
  const [lightboxMedia, setLightboxMedia] = useState(null); // { tab: 'screenshots' | 'artworks', index: number } | null

  // Background trailer states
  const [bgTrailerId, setBgTrailerId] = useState(null);
  const [trailerCountdown, setTrailerCountdown] = useState(5);
  const [bgTrailerPlaying, setBgTrailerPlaying] = useState(false);
  const [bgTrailerReady, setBgTrailerReady] = useState(false);
  const [bgTrailerMuted, setBgTrailerMuted] = useState(true);
  const trailerIframeRef = useRef(null);
  const trailerReadyTimerRef = useRef(null);

  const lightboxItems = lightboxMedia
    ? (lightboxMedia.tab === "screenshots" ? game?.screenshots : game?.artworks) || []
    : [];

  useEffect(() => {
    if (!lightboxMedia) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setLightboxMedia(null);
      } else if (e.key === "ArrowRight" && lightboxItems.length > 1) {
        setLightboxMedia((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % lightboxItems.length } : null
        );
      } else if (e.key === "ArrowLeft" && lightboxItems.length > 1) {
        setLightboxMedia((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + lightboxItems.length) % lightboxItems.length }
            : null
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [lightboxMedia, lightboxItems.length]);

  useEffect(() => {
    let isMounted = true;
    async function fetchGame() {
      if (location.state?.prefillGame && String(location.state.prefillGame.id) === String(id)) {
        setGame(location.state.prefillGame);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setError(null);
      window.scrollTo({ top: 0, behavior: "instant" });
      try {
        const data = await getGameDetails(id);
        if (isMounted) {
          setGame(data);
          setLoading(false);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.message || "Failed to load game details.");
          setLoading(false);
        }
      }
    }

    fetchGame();
    return () => {
      isMounted = false;
    };
  }, [id, location.state]);

  // Resolve trailer ID (IGDB videos or /api/trailer fallback) & reset 5s countdown on game change
  useEffect(() => {
    let active = true;
    if (trailerReadyTimerRef.current) clearTimeout(trailerReadyTimerRef.current);
    setBgTrailerId(null);
    setBgTrailerPlaying(false);
    setBgTrailerReady(false);
    setBgTrailerMuted(true);
    setTrailerCountdown(5);

    if (!game?.name) return;

    const directTrailer = game.officialTrailer || null;
    if (directTrailer) {
      setBgTrailerId(directTrailer);
      return;
    }

    fetch(
      `/api/trailer?title=${encodeURIComponent(game.name)}&year=${encodeURIComponent(
        game.year && game.year !== "TBA" ? game.year : ""
      )}&type=game`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const key = data?.key || data?.videoId;
        if (active && key) {
          setBgTrailerId(key);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [game?.id, game?.name, game?.year, game?.officialTrailer]);

  // 5-second countdown before playing background trailer
  useEffect(() => {
    if (!bgTrailerId || bgTrailerPlaying) return;
    if (trailerCountdown <= 0) {
      setBgTrailerPlaying(true);
      return;
    }
    const timer = setTimeout(() => {
      setTrailerCountdown((prev) => prev - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [bgTrailerId, trailerCountdown, bgTrailerPlaying]);

  // Listen for YouTube iframe API state events so we only fade in after playback starts & initial OSD fades out
  useEffect(() => {
    if (!bgTrailerPlaying || !bgTrailerId) return;

    const handleYtMessage = (e) => {
      if (!e.origin || !e.origin.includes("youtube.com")) return;
      let payload = e.data;
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }
      if (!payload || typeof payload !== "object") return;

      const state =
        payload.event === "onStateChange"
          ? payload.info
          : payload.event === "infoDelivery"
          ? payload.info?.playerState
          : undefined;

      if (state === 1 && !bgTrailerReady) {
        if (trailerReadyTimerRef.current) clearTimeout(trailerReadyTimerRef.current);
        trailerReadyTimerRef.current = setTimeout(() => {
          setBgTrailerReady(true);
        }, 3200);
      } else if (state === 0) {
        // Loop cleanly without playlist= parameter
        const win = trailerIframeRef.current?.contentWindow;
        if (win) {
          win.postMessage(JSON.stringify({ event: "command", func: "seekTo", args: [0, true] }), "*");
          win.postMessage(JSON.stringify({ event: "command", func: "playVideo", args: [] }), "*");
        }
      }
    };

    window.addEventListener("message", handleYtMessage);
    return () => window.removeEventListener("message", handleYtMessage);
  }, [bgTrailerPlaying, bgTrailerId, bgTrailerReady]);

  const toggleTrailerMute = () => {
    const nextMuted = !bgTrailerMuted;
    setBgTrailerMuted(nextMuted);
    const win = trailerIframeRef.current?.contentWindow;
    if (win) {
      win.postMessage(
        JSON.stringify({
          event: "command",
          func: nextMuted ? "mute" : "unMute",
          args: [],
        }),
        "*"
      );
      if (!nextMuted) {
        win.postMessage(
          JSON.stringify({
            event: "command",
            func: "setVolume",
            args: [85],
          }),
          "*"
        );
      }
    }
  };

  // Sync scrollbar accent color with game cover poster
  useEffect(() => {
    let active = true;
    const coverSrc = game?.cover || game?.image;
    if (!coverSrc) {
      setGlobalScrollbarColor(null);
      return () => setGlobalScrollbarColor(null);
    }
    extractPosterAccentColor(coverSrc).then((color) => {
      if (active) setGlobalScrollbarColor(color);
    });
    return () => {
      active = false;
      setGlobalScrollbarColor(null);
    };
  }, [game?.cover, game?.image]);

  // Sync Supabase auth user
  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (mounted) setCurrentUser(session?.user ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setCurrentUser(session?.user ?? null);
    });
    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  // Load game reviews and user's list state from Supabase
  useEffect(() => {
    let cancelled = false;
    const targetId = String(game?.id || id || "");
    if (!targetId) return;

    async function loadReviewsAndLists() {
      try {
        const fetchedReviews = await getMediaReviews(targetId, "game");
        if (!cancelled) {
          setReviews(fetchedReviews);
          const own = currentUser
            ? fetchedReviews.find((r) => r.userId === currentUser.id)
            : null;
          if (own) {
            setUserRating(Number(own.rating ?? 8));
            setReviewTitle(own.title || "");
            setReviewText(own.text || "");
          }
        }
      } catch (err) {
        console.error("Failed to load game reviews:", err);
      }

      if (!currentUser) {
        if (!cancelled) {
          setInWishlist(false);
          setInWatched(false);
          setInFavorites(false);
        }
        return;
      }

      try {
        const status = await getMediaListStatus(currentUser.id, targetId, "game");
        if (!cancelled) {
          setInWishlist(status.watchlist);
          setInWatched(status.watched);
          setInFavorites(status.favorites);
        }
      } catch (err) {
        console.error("Failed to load game list status:", err);
      }
    }

    loadReviewsAndLists();
    return () => {
      cancelled = true;
    };
  }, [id, game?.id, currentUser]);

  const myExistingReview = currentUser
    ? reviews.find((r) => r.userId === currentUser.id)
    : null;

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setReviewFeedback("");

    if (!currentUser) {
      openLogin();
      return;
    }

    setSubmittingReview(true);
    try {
      const saved = await upsertMediaReview({
        userId: currentUser.id,
        mediaId: String(game.id),
        mediaType: "game",
        movieTitle: game.name,
        rating: userRating,
        title: reviewTitle,
        reviewText,
      });

      setReviews((prev) => {
        const exists = prev.some((r) => r.id === saved.id || r.userId === currentUser.id);
        if (exists) {
          return prev.map((r) =>
            r.id === saved.id || r.userId === currentUser.id ? saved : r
          );
        }
        return [saved, ...prev];
      });
      setReviewFeedback(myExistingReview ? "Review updated!" : "Review posted!");
    } catch (err) {
      setReviewFeedback(err.message || "Could not save your review.");
    } finally {
      setSubmittingReview(false);
    }
  };

  const requestDeleteOwnReview = (review) => {
    if (!currentUser) {
      openLogin();
      return;
    }
    if (review) setConfirmDeleteReview(review);
  };

  const executeDeleteOwnReview = async () => {
    if (!currentUser || !confirmDeleteReview) return;
    const deletedSnapshot = { ...confirmDeleteReview };
    setDeletingReview(true);
    try {
      await deleteMediaReview({ userId: currentUser.id, reviewId: deletedSnapshot.id });
      setReviews((prev) => prev.filter((r) => r.id !== deletedSnapshot.id));
      setUserRating(8);
      setReviewTitle("");
      setReviewText("");
      setConfirmDeleteReview(null);
      setReviewFeedback("Review deleted.");

      showGameToast("Review deleted", {
        onUndo: async () => {
          try {
            const restored = await upsertMediaReview({
              userId: currentUser.id,
              mediaId: String(game.id),
              mediaType: "game",
              movieTitle: game.name,
              rating: deletedSnapshot.rating,
              title: deletedSnapshot.title,
              reviewText: deletedSnapshot.text || deletedSnapshot.review_text || "",
            });
            setReviews((prev) => [
              restored,
              ...prev.filter((r) => r.userId !== currentUser.id),
            ]);
            setUserRating(Number(restored.rating ?? 8));
            setReviewTitle(restored.title || "");
            setReviewText(restored.text || "");
            setReviewFeedback("Review restored!");
            showGameToast("Review restored");
          } catch (err) {
            showGameToast(err.message || "Could not restore review");
          }
        },
      });
    } catch (err) {
      setReviewFeedback(err.message || "Could not delete review.");
    } finally {
      setDeletingReview(false);
    }
  };

  const buildGameListPayload = () => ({
    id: String(game.id),
    title: game.name,
    year: game.year || "",
    poster: game.cover || game.image || null,
    rating: game.rating || game.aggregated_rating || null,
    url: `/game/${game.id}`,
  });

  const toggleGameList = async (listType) => {
    if (!game || listBusy) return;
    if (!currentUser) {
      openLogin();
      return;
    }

    const mediaId = String(game.id);
    const current =
      listType === "watchlist"
        ? inWishlist
        : listType === "watched"
        ? inWatched
        : inFavorites;
    const nextState = !current;

    const applyState = (type, val) => {
      if (type === "watchlist") setInWishlist(val);
      if (type === "watched") setInWatched(val);
      if (type === "favorites") setInFavorites(val);
    };

    setListBusy(true);
    applyState(listType, nextState);

    try {
      if (nextState) {
        await addToMediaList({
          userId: currentUser.id,
          mediaId,
          mediaType: "game",
          listType,
          movieData: buildGameListPayload(),
        });
        if (listType === "watched" && inWishlist) {
          await removeFromMediaList({
            userId: currentUser.id,
            mediaId,
            mediaType: "game",
            listType: "watchlist",
          });
          setInWishlist(false);
          showGameToast("Moved to Played");
        } else {
          const label =
            listType === "watchlist"
              ? "Watchlist"
              : listType === "watched"
              ? "Played"
              : "Favourites";
          showGameToast(`Added to ${label}`);
        }
      } else {
        await removeFromMediaList({
          userId: currentUser.id,
          mediaId,
          mediaType: "game",
          listType,
        });
        const label =
          listType === "watchlist"
            ? "Watchlist"
            : listType === "watched"
            ? "Played"
            : "Favourites";
        showGameToast(`Removed from ${label}`, {
          onUndo: async () => {
            applyState(listType, true);
            try {
              await addToMediaList({
                userId: currentUser.id,
                mediaId,
                mediaType: "game",
                listType,
                movieData: buildGameListPayload(),
              });
              showGameToast(`Restored to ${label}`);
            } catch {
              applyState(listType, false);
            }
          },
        });
      }
    } catch (err) {
      applyState(listType, current);
      setReviewFeedback(err.message || "Could not update list.");
    } finally {
      setListBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="game-detail-page">
        <Navbar />
        <div className="game-detail-loading">
          <AnimationLoader message="Loading game details from IGDB..." />
        </div>
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="game-detail-page">
        <Navbar />
        <div className="game-detail-error">
          <FaGamepad className="error-icon" />
          <h2>Game Not Found</h2>
          <p>{error || "Unable to retrieve game information from IGDB."}</p>
          <Link to="/games" className="back-btn">
            <FaArrowLeft /> Back to Games
          </Link>
        </div>
      </div>
    );
  }

  const bgImage = game.backdrop || game.cover;
  const vouchRating10 =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviews.length
      : 0;
  const isVerifiedVouch = reviews.length > 0 && vouchRating10 >= 9.5;

  return (
    <div className="game-detail-page">
      <Navbar />

      {/* BACKDROP HERO */}
      <section className="game-backdrop-hero">
        {bgImage && (
          <div
            className="game-backdrop-bg"
            style={{ backgroundImage: `url(${bgImage})` }}
          />
        )}
        {bgTrailerPlaying && bgTrailerId && (
          <div className="game-backdrop-video-wrap" aria-hidden="true">
            <iframe
              ref={trailerIframeRef}
              className={`game-backdrop-video ${bgTrailerReady ? "ready" : ""}`}
              src={`https://www.youtube.com/embed/${bgTrailerId}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&playsinline=1&rel=0&showinfo=0&modestbranding=1&iv_load_policy=3&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
              title={`${game.name} Background Trailer`}
              allow="autoplay; encrypted-media"
              tabIndex={-1}
              onLoad={() => {
                const win = trailerIframeRef.current?.contentWindow;
                if (win) {
                  win.postMessage(JSON.stringify({ event: "listening" }), "*");
                }
                if (trailerReadyTimerRef.current) clearTimeout(trailerReadyTimerRef.current);
                // Fallback in case postMessage is blocked
                trailerReadyTimerRef.current = setTimeout(() => {
                  setBgTrailerReady(true);
                }, 4800);
              }}
            />
          </div>
        )}
        <div className="game-backdrop-overlay" />

        <div className="game-hero-inner">
          <div className="game-hero-top-bar">
            <Link to="/games" className="game-back-link">
              <FaArrowLeft /> All Games
            </Link>

            {bgTrailerId && (
              !bgTrailerPlaying ? (
                <button
                  type="button"
                  className="game-trailer-ctrl-btn countdown"
                  onClick={() => {
                    setTrailerCountdown(0);
                    setBgTrailerPlaying(true);
                  }}
                  title="Play background trailer now"
                >
                  <FaPlay style={{ fontSize: "10px" }} />
                  <span>Trailer in {trailerCountdown}s</span>
                </button>
              ) : (
                <button
                  type="button"
                  className={`game-trailer-icon-btn ${bgTrailerMuted ? "muted" : "unmuted"}`}
                  onClick={toggleTrailerMute}
                  aria-label={bgTrailerMuted ? "Unmute trailer" : "Mute trailer"}
                  title={bgTrailerMuted ? "Unmute trailer" : "Mute trailer"}
                >
                  {bgTrailerMuted ? (
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M13.5 5.5L8.5 9.5H5.5a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1h3l5 4V5.5z" />
                      <line x1="4.5" y1="4.5" x2="19.5" y2="19.5" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M13.5 5.5L8.5 9.5H5.5a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1h3l5 4V5.5z" />
                      <path d="M16.8 8.8a4.5 4.5 0 0 1 0 6.4" />
                    </svg>
                  )}
                </button>
              )
            )}
          </div>

          <div className="game-header-grid">
            {/* COVER IMAGE */}
            <div className="game-cover-container" style={{ position: "relative" }}>
              <img
                src={game.cover || game.image}
                alt={game.name}
                className="game-cover-img"
              />
              {isVerifiedVouch && (
                <div className="poster-vouch-badge">
                  <FaCheckCircle style={{ color: "#10b981", fontSize: "11px" }} />
                  <span>VERIFIED VOUCH</span>
                </div>
              )}
            </div>

            {/* HEADER DETAILS */}
            <div className="game-header-info">
              <div className="game-meta-tags">
                <span className="game-type-chip">VIDEO GAME</span>
                {game.year && <span className="game-year-chip">{game.year}</span>}
              </div>

              <h1 className="game-title">{game.name}</h1>

              {/* RATINGS STRIP */}
              <div className="game-ratings-row">
                {game.rating && (
                  <div className="rating-box user-rating">
                    <FaStar className="star-icon" />
                    <div className="rating-values">
                      <span className="rating-score">{game.rating}</span>
                      <span className="rating-label">IGDB RATING</span>
                    </div>
                  </div>
                )}
                {game.aggregated_rating && (
                  <div className="rating-box critic-rating">
                    <FaStar className="star-icon critic" />
                    <div className="rating-values">
                      <span className="rating-score">{game.aggregated_rating}</span>
                      <span className="rating-label">CRITIC SCORE</span>
                    </div>
                  </div>
                )}
              </div>

              {/* ACTION BUTTONS */}
              <div className="game-actions-row" style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`wishlist-btn ${inWishlist ? "active" : ""}`}
                  onClick={() => toggleGameList("watchlist")}
                  disabled={listBusy}
                >
                  {inWishlist ? (
                    <>
                      <FaCheck /> In Watchlist
                    </>
                  ) : (
                    <>
                      <FaBookmark /> Add to Watchlist
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className={`wishlist-btn ${inWatched ? "active" : ""}`}
                  onClick={() => toggleGameList("watched")}
                  disabled={listBusy}
                >
                  {inWatched ? (
                    <>
                      <FaCheck /> Played
                    </>
                  ) : (
                    <>
                      <FaEye /> Mark Played
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className={`wishlist-btn ${inFavorites ? "active" : ""}`}
                  onClick={() => toggleGameList("favorites")}
                  disabled={listBusy}
                >
                  {inFavorites ? (
                    <>
                      <FaHeart style={{ color: "#ef4444" }} /> Favourited
                    </>
                  ) : (
                    <>
                      <FaRegHeart /> Add to Favourites
                    </>
                  )}
                </button>
              </div>

              {/* QUICK SPECS */}
              <div className="game-specs-grid">
                {game.platforms && game.platforms.length > 0 && (
                  <div className="spec-item">
                    <span className="spec-label">Platforms</span>
                    <span className="spec-val">{game.platforms.join(", ")}</span>
                  </div>
                )}
                {game.developers && game.developers.length > 0 && (
                  <div className="spec-item">
                    <span className="spec-label">Developer</span>
                    <span className="spec-val">{game.developers.join(", ")}</span>
                  </div>
                )}
                {game.publishers && game.publishers.length > 0 && (
                  <div className="spec-item">
                    <span className="spec-label">Publisher</span>
                    <span className="spec-val">{game.publishers.join(", ")}</span>
                  </div>
                )}
                {game.release_date && (
                  <div className="spec-item">
                    <span className="spec-label">Release Date</span>
                    <span className="spec-val">{game.release_date}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CONTENT BODY */}
      <div className="game-body-wrapper">
        <div className="game-body-grid">
          {/* LEFT: SUMMARY, STORYLINE, SCREENSHOTS, REVIEWS */}
          <div className="game-main-col">
            {/* SUMMARY */}
            {game.summary && (
              <section className="game-section">
                <h2 className="section-title">Overview</h2>
                <p className="game-text">{game.summary}</p>
              </section>
            )}

            {/* STORYLINE */}
            {game.storyline && (
              <section className="game-section">
                <h2 className="section-title">Storyline</h2>
                <p className="game-text storyline">{game.storyline}</p>
              </section>
            )}

            {/* SCREENSHOTS & ARTWORK GALLERY */}
            {((game.screenshots && game.screenshots.length > 0) ||
              (game.artworks && game.artworks.length > 0)) && (
              <section className="game-section">
                <div className="gallery-header">
                  <h2 className="section-title">Visual Media</h2>
                  <div className="media-tabs">
                    {game.screenshots?.length > 0 && (
                      <button
                        className={`media-tab ${activeMediaTab === "screenshots" ? "active" : ""}`}
                        onClick={() => setActiveMediaTab("screenshots")}
                      >
                        Screenshots ({game.screenshots.length})
                      </button>
                    )}
                    {game.artworks?.length > 0 && (
                      <button
                        className={`media-tab ${activeMediaTab === "artworks" ? "active" : ""}`}
                        onClick={() => setActiveMediaTab("artworks")}
                      >
                        Artwork ({game.artworks.length})
                      </button>
                    )}
                  </div>
                </div>

                <div className="game-media-gallery">
                  {activeMediaTab === "screenshots"
                    ? game.screenshots.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="gallery-item"
                          onClick={() => setLightboxMedia({ tab: "screenshots", index: idx })}
                          aria-label={`View ${game.name} screenshot ${idx + 1} of ${game.screenshots.length}`}
                        >
                          <img src={s.big || s.huge} alt={`${game.name} screenshot ${idx + 1}`} loading="lazy" />
                          <span className="gallery-item-overlay" aria-hidden="true">
                            <FaExpand />
                          </span>
                        </button>
                      ))
                    : game.artworks.map((a, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="gallery-item"
                          onClick={() => setLightboxMedia({ tab: "artworks", index: idx })}
                          aria-label={`View ${game.name} artwork ${idx + 1} of ${game.artworks.length}`}
                        >
                          <img src={a.big} alt={`${game.name} artwork ${idx + 1}`} loading="lazy" />
                          <span className="gallery-item-overlay" aria-hidden="true">
                            <FaExpand />
                          </span>
                        </button>
                      ))}
                </div>
              </section>
            )}

            {/* VOUCH REVIEWS & VERDICTS */}
            <section className="game-section reviews-section">
              <h2 className="section-title">Community Vouch Reviews</h2>

              {/* WRITE / EDIT REVIEW FORM */}
              <form className="game-review-form" onSubmit={handleReviewSubmit}>
                <div className="review-rating-picker">
                  <label>Your Score (0–10): <strong>{userRating}/10</strong></label>
                  <div className="rating-buttons">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                      <button
                        key={num}
                        type="button"
                        className={`score-btn ${userRating === num ? "selected" : ""}`}
                        onClick={() => setUserRating(num)}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  className="review-textarea"
                  style={{ minHeight: "auto", marginBottom: "10px", padding: "10px 14px" }}
                  placeholder="Review headline (optional)"
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                />

                <textarea
                  className="review-textarea"
                  placeholder={`Write your honest review and verdict for ${game.name} (optional — leave blank to submit rating only)...`}
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  rows={4}
                />

                {reviewFeedback && (
                  <p style={{ margin: "8px 0 0", fontSize: "13px", color: "#c4b5fd" }}>
                    {reviewFeedback}
                  </p>
                )}

                <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", marginTop: "12px" }}>
                  <button
                    type="submit"
                    className="submit-review-btn"
                    style={{ marginTop: 0 }}
                    disabled={submittingReview}
                  >
                    {submittingReview
                      ? "Saving..."
                      : myExistingReview
                      ? "Update Review"
                      : "Post Review"}
                  </button>
                  {myExistingReview && (
                    <button
                      type="button"
                      className="wishlist-btn"
                      onClick={() => requestDeleteOwnReview(myExistingReview)}
                      style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                    >
                      <FaTrash /> Delete My Review
                    </button>
                  )}
                </div>
              </form>

              {/* REVIEWS LIST */}
              <div className="game-reviews-list">
                {reviews.length === 0 ? (
                  <p className="no-reviews-note">No community reviews yet. Be the first to vouch for {game.name}!</p>
                ) : (
                  reviews.map((rev) => {
                    const isOwn = Boolean(currentUser && rev.userId === currentUser.id);
                    return (
                      <div key={rev.id} className="game-review-card">
                        <div className="review-card-header">
                          <span className="reviewer-tag">
                            {rev.name || "Vouch Member"}
                            {rev.username ? ` (@${rev.username})` : ""}
                          </span>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <div className="review-card-rating">
                              <FaStar className="star-icon" /> {rev.rating} / 10
                            </div>
                            {isOwn && (
                              <button
                                type="button"
                                onClick={() => requestDeleteOwnReview(rev)}
                                title="Delete review"
                                aria-label="Delete review"
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  color: "#f87171",
                                  cursor: "pointer",
                                  padding: "4px",
                                }}
                              >
                                <FaTrash style={{ fontSize: "12px" }} />
                              </button>
                            )}
                          </div>
                        </div>
                        {rev.title && (
                          <h4 style={{ margin: "6px 0 4px", fontSize: "15px", color: "#f8fafc" }}>
                            {rev.title}
                          </h4>
                        )}
                        {rev.text || rev.review_text ? (
                          <p className="review-card-text">{rev.text || rev.review_text}</p>
                        ) : (
                          <p className="review-card-text" style={{ opacity: 0.6, fontStyle: "italic" }}>
                            Rated {rev.rating}/10 without written review.
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>

          {/* RIGHT SIDEBAR: SERIES, DETAILS & LINKS */}
          <aside className="game-sidebar-col">
            {/* PREQUEL & SEQUEL LINKS */}
            {(game.series?.prequels?.length || game.series?.sequels?.length || game.series?.prequel || game.series?.sequel) && (() => {
              const prequels = game.series.prequels?.length
                ? game.series.prequels
                : game.series.prequel
                ? [game.series.prequel]
                : [];
              const sequels = game.series.sequels?.length
                ? game.series.sequels
                : game.series.sequel
                ? [game.series.sequel]
                : [];
              const entries = [
                ...prequels.map((item) => ({ label: "Prequel", item })),
                ...sequels.map((item) => ({ label: "Sequel", item })),
              ];

              return (
                <div className="sidebar-widget">
                  <h3 className="widget-title">{game.series.name || "Series"}</h3>
                  <div className="series-links-list">
                    {entries.map(({ label, item }) => {
                      const isUpcoming = Boolean(
                        item.upcoming ||
                          !item.year ||
                          String(item.year).toUpperCase() === "TBA" ||
                          Number(item.year) > new Date().getFullYear()
                      );
                      return (
                        <Link
                          key={`${label}-${item.id}`}
                          to={`/game/${item.id}`}
                          state={{ prefillGame: item }}
                          className="series-link-card"
                        >
                          {item.cover ? (
                            <img src={item.cover} alt={item.name} className="series-link-thumb" />
                          ) : (
                            <div className="series-link-thumb placeholder" aria-hidden="true">
                              {(item.name || "?").charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="series-link-meta">
                            <div className="series-link-badges">
                              <span className="series-link-badge">{label}</span>
                              {isUpcoming && (
                                <span className="series-link-badge upcoming">Upcoming</span>
                              )}
                            </div>
                            <strong className="series-link-title">{item.name}</strong>
                            <span className="series-link-year">{item.year || "TBA"}</span>
                          </div>
                          <FaArrowLeft className="series-link-arrow" style={{ transform: "rotate(180deg)" }} />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* GENRES */}
            {game.genres && game.genres.length > 0 && (
              <div className="sidebar-widget">
                <h3 className="widget-title">Genres</h3>
                <div className="widget-chips">
                  {game.genres.map((g) => (
                    <span key={g} className="sidebar-chip">
                      {g}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* GAME MODES */}
            {game.game_modes && game.game_modes.length > 0 && (
              <div className="sidebar-widget">
                <h3 className="widget-title">Game Modes</h3>
                <div className="widget-chips">
                  {game.game_modes.map((gm) => (
                    <span key={gm} className="sidebar-chip mode">
                      <FaUsers style={{ marginRight: 4 }} /> {gm}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* OFFICIAL WEBSITES, DOWNLOADS & SOCIAL MEDIA */}
            {game.websites && game.websites.length > 0 && (() => {
              const grouped = {
                download: [],
                official: [],
                social: [],
              };
              game.websites.forEach((w) => {
                const meta = getWebsiteMeta(w.url, w.category);
                grouped[meta.group].push({ ...w, ...meta });
              });

              const sections = [
                { key: "download", title: "Download From", items: grouped.download },
                { key: "official", title: "Official & Info", items: grouped.official },
                { key: "social", title: "Social Media", items: grouped.social },
              ].filter((s) => s.items.length > 0);

              return (
                <div className="sidebar-widget">
                  {sections.map((section) => (
                    <div key={section.key} className="links-group">
                      <h3 className="widget-title">{section.title}</h3>
                      <div className="links-list">
                        {section.items.map((item, idx) => (
                          <a
                            key={idx}
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="external-link-btn"
                            title={item.label}
                            aria-label={item.label}
                          >
                            {item.icon}
                          </a>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </aside>
        </div>
      </div>

      {/* MEDIA LIGHTBOX MODAL */}
      {lightboxMedia && lightboxItems[lightboxMedia.index] && (
        <div
          className="game-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${game.name} ${lightboxMedia.tab === "screenshots" ? "Screenshot" : "Artwork"} viewer`}
          onClick={() => setLightboxMedia(null)}
        >
          <div className="game-lightbox-shell" onClick={(e) => e.stopPropagation()}>
            <div className="game-lightbox-topbar">
              <div className="game-lightbox-meta">
                <span className="game-lightbox-badge">
                  {lightboxMedia.tab === "screenshots" ? "Screenshot" : "Artwork"}
                </span>
                <span className="game-lightbox-title">{game.name}</span>
                <span className="game-lightbox-counter">
                  {lightboxMedia.index + 1} / {lightboxItems.length}
                </span>
              </div>
              <button
                type="button"
                className="game-lightbox-close"
                onClick={() => setLightboxMedia(null)}
                aria-label="Close viewer"
              >
                <FaTimes />
              </button>
            </div>

            <div className="game-lightbox-stage">
              {lightboxItems.length > 1 && (
                <button
                  type="button"
                  className="game-lightbox-nav game-lightbox-prev"
                  onClick={() =>
                    setLightboxMedia((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index - 1 + lightboxItems.length) % lightboxItems.length,
                          }
                        : null
                    )
                  }
                  aria-label="Previous image"
                >
                  <FaChevronLeft />
                </button>
              )}

              <img
                src={
                  lightboxItems[lightboxMedia.index].huge ||
                  lightboxItems[lightboxMedia.index].big ||
                  lightboxItems[lightboxMedia.index].thumb
                }
                alt={`${game.name} ${lightboxMedia.tab === "screenshots" ? "screenshot" : "artwork"} ${lightboxMedia.index + 1}`}
                className="game-lightbox-img"
              />

              {lightboxItems.length > 1 && (
                <button
                  type="button"
                  className="game-lightbox-nav game-lightbox-next"
                  onClick={() =>
                    setLightboxMedia((prev) =>
                      prev
                        ? { ...prev, index: (prev.index + 1) % lightboxItems.length }
                        : null
                    )
                  }
                  aria-label="Next image"
                >
                  <FaChevronRight />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmDeleteReview)}
        title="Delete Review"
        message={`Are you sure you want to delete your ${confirmDeleteReview?.rating ?? ""}/10 review for "${game.name}"?`}
        confirmLabel="Delete Review"
        loading={deletingReview}
        onCancel={() => setConfirmDeleteReview(null)}
        onConfirm={executeDeleteOwnReview}
      />

      <UndoToast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

