import { supabase } from "./supabase";

export function getMediaProvider(mediaType) {
  return mediaType === "game"
    ? { media_type: "game", provider: "igdb" }
    : { media_type: "movie", provider: "tmdb" };
}

export function validateUsername(username) {
  const clean = String(username || "").trim();
  if (!clean) {
    return { valid: false, error: "Username is required." };
  }
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) {
    return {
      valid: false,
      error: "Username must be 3–20 characters (letters, numbers, underscores only).",
    };
  }
  return { valid: true, value: clean };
}

// ============================================================
// USER MEDIA LISTS (user_movie_lists)
// ============================================================

function formatListRow(row) {
  const data = row.movie_data && typeof row.movie_data === "object" ? row.movie_data : {};
  const mediaType = row.media_type === "game" ? "game" : "movie";
  return {
    ...data,
    rowId: row.id,
    id: row.movie_id,
    movie_id: row.movie_id,
    list_type: row.list_type,
    media_type: mediaType,
    provider: row.provider || (mediaType === "game" ? "igdb" : "tmdb"),
    title: data.title || data.name || (mediaType === "game" ? `Game #${row.movie_id}` : `Title #${row.movie_id}`),
    poster: data.poster || data.cover || data.image || null,
    year: data.year || "",
    rating: data.rating ?? null,
    url:
      data.url ||
      (mediaType === "game" ? `/game/${row.movie_id}` : `/movie/${row.movie_id}`),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function getUserMediaLists(userId) {
  if (!userId) {
    return { watchlist: [], watched: [], favorites: [], raw: [] };
  }

  const { data, error } = await supabase
    .from("user_movie_lists")
    .select("id, user_id, movie_id, list_type, movie_data, created_at, updated_at, media_type, provider")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  const rows = (data || []).map(formatListRow);
  return {
    watchlist: rows.filter((r) => r.list_type === "watchlist"),
    watched: rows.filter((r) => r.list_type === "watched"),
    favorites: rows.filter((r) => r.list_type === "favorites"),
    raw: rows,
  };
}

export async function getMediaListStatus(userId, mediaId, mediaType = "movie") {
  if (!userId || !mediaId) {
    return { watchlist: false, watched: false, favorites: false };
  }

  const { media_type } = getMediaProvider(mediaType);
  const { data, error } = await supabase
    .from("user_movie_lists")
    .select("list_type")
    .eq("user_id", userId)
    .eq("movie_id", String(mediaId))
    .eq("media_type", media_type);

  if (error) throw error;

  const types = new Set((data || []).map((r) => r.list_type));
  return {
    watchlist: types.has("watchlist"),
    watched: types.has("watched"),
    favorites: types.has("favorites"),
  };
}

export async function addToMediaList({
  userId,
  mediaId,
  mediaType = "movie",
  listType,
  movieData = {},
}) {
  if (!userId) throw new Error("Please sign in to save to your lists.");
  if (!["watchlist", "watched", "favorites"].includes(listType)) {
    throw new Error("Invalid list type.");
  }

  const { media_type, provider } = getMediaProvider(mediaType);
  const cleanId = String(mediaId);
  const cleanData = {
    ...movieData,
    id: cleanId,
    media_type,
    provider,
  };

  const { data: existing, error: findErr } = await supabase
    .from("user_movie_lists")
    .select("id")
    .eq("user_id", userId)
    .eq("movie_id", cleanId)
    .eq("list_type", listType)
    .eq("media_type", media_type)
    .maybeSingle();

  if (findErr) throw findErr;

  if (existing?.id) {
    const { data, error } = await supabase
      .from("user_movie_lists")
      .update({
        movie_data: cleanData,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .eq("user_id", userId)
      .select()
      .single();
    if (error) throw error;
    return formatListRow(data);
  }

  const { data, error } = await supabase
    .from("user_movie_lists")
    .insert({
      user_id: userId,
      movie_id: cleanId,
      list_type: listType,
      media_type,
      provider,
      movie_data: cleanData,
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      return formatListRow({
        user_id: userId,
        movie_id: cleanId,
        list_type: listType,
        media_type,
        provider,
        movie_data: cleanData,
      });
    }
    throw error;
  }

  return formatListRow(data);
}

export async function removeFromMediaList({
  userId,
  mediaId,
  mediaType = "movie",
  listType,
}) {
  if (!userId) throw new Error("Please sign in to modify your lists.");
  const { media_type } = getMediaProvider(mediaType);

  const { error } = await supabase
    .from("user_movie_lists")
    .delete()
    .eq("user_id", userId)
    .eq("movie_id", String(mediaId))
    .eq("media_type", media_type)
    .eq("list_type", listType);

  if (error) throw error;
  return true;
}

// ============================================================
// RATINGS & REVIEWS (movie_reviews, 0-10 scale)
// ============================================================

function formatReviewRow(row, profileMap = new Map()) {
  const prof = profileMap.get(row.user_id);
  const displayName =
    prof?.display_name ||
    prof?.username ||
    "Vouch Member";

  return {
    id: row.id,
    user: row.user_id,
    userId: row.user_id,
    username: prof?.username || null,
    name: displayName,
    avatarUrl: prof?.avatar_url || null,
    rating: Number(row.rating ?? 0),
    title: row.title || "",
    text: row.review_text || "",
    review_text: row.review_text || "",
    date: row.created_at
      ? new Date(row.created_at).toLocaleDateString()
      : "Recently",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    movieId: row.movie_id,
    movieTitle: row.movie_title,
    mediaType: row.media_type === "game" ? "game" : "movie",
    provider: row.provider || (row.media_type === "game" ? "igdb" : "tmdb"),
    likes: 0,
    isLiked: false,
    verified: Boolean(prof),
  };
}

async function fetchProfilesMap(userIds) {
  const uniqueIds = Array.from(new Set((userIds || []).filter(Boolean)));
  const map = new Map();
  if (uniqueIds.length === 0) return map;

  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .in("id", uniqueIds);

  if (!error && Array.isArray(data)) {
    for (const p of data) {
      map.set(p.id, p);
    }
  }
  return map;
}

export async function getMediaReviews(mediaId, mediaType = "movie") {
  if (!mediaId) return [];
  const { media_type } = getMediaProvider(mediaType);

  const { data, error } = await supabase
    .from("movie_reviews")
    .select("id, user_id, movie_id, movie_title, rating, title, review_text, created_at, updated_at, media_type, provider")
    .eq("movie_id", String(mediaId))
    .eq("media_type", media_type)
    .order("created_at", { ascending: false });

  if (error) throw error;

  const profileMap = await fetchProfilesMap((data || []).map((r) => r.user_id));
  return (data || []).map((row) => formatReviewRow(row, profileMap));
}

export async function getUserAllReviews(userId) {
  if (!userId) return [];

  const { data, error } = await supabase
    .from("movie_reviews")
    .select("id, user_id, movie_id, movie_title, rating, title, review_text, created_at, updated_at, media_type, provider")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  const profileMap = await fetchProfilesMap([userId]);
  return (data || []).map((row) => formatReviewRow(row, profileMap));
}

export async function upsertMediaReview({
  userId,
  mediaId,
  mediaType = "movie",
  movieTitle,
  rating,
  title,
  reviewText,
}) {
  if (!userId) throw new Error("Please sign in to submit a rating or review.");

  const numericRating = Math.round(Number(rating));
  if (Number.isNaN(numericRating) || numericRating < 0 || numericRating > 10) {
    throw new Error("Rating must be between 0 and 10.");
  }

  const { media_type, provider } = getMediaProvider(mediaType);
  const cleanId = String(mediaId);
  const cleanTitle = title && String(title).trim() ? String(title).trim() : null;
  const cleanText = reviewText ? String(reviewText).trim() : "";

  const { data: existing, error: findErr } = await supabase
    .from("movie_reviews")
    .select("id")
    .eq("user_id", userId)
    .eq("movie_id", cleanId)
    .eq("media_type", media_type)
    .maybeSingle();

  if (findErr) throw findErr;

  let savedRow;
  if (existing?.id) {
    const { data, error } = await supabase
      .from("movie_reviews")
      .update({
        movie_title: movieTitle || "Untitled",
        rating: numericRating,
        title: cleanTitle,
        review_text: cleanText,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .eq("user_id", userId)
      .select()
      .single();
    if (error) throw error;
    savedRow = data;
  } else {
    const { data, error } = await supabase
      .from("movie_reviews")
      .insert({
        user_id: userId,
        movie_id: cleanId,
        movie_title: movieTitle || "Untitled",
        rating: numericRating,
        title: cleanTitle,
        review_text: cleanText,
        media_type,
        provider,
      })
      .select()
      .single();
    if (error) {
      if (error.code === "23505") {
        throw new Error("You have already reviewed this title. Edit your existing review instead.");
      }
      throw error;
    }
    savedRow = data;
  }

  const profileMap = await fetchProfilesMap([userId]);
  return formatReviewRow(savedRow, profileMap);
}

export async function deleteMediaReview({ userId, reviewId }) {
  if (!userId) throw new Error("Please sign in to delete your review.");

  const { error } = await supabase
    .from("movie_reviews")
    .delete()
    .eq("id", reviewId)
    .eq("user_id", userId);

  if (error) throw error;
  return true;
}

// ============================================================
// PROFILES & AVATAR STORAGE (profiles + avatars bucket)
// ============================================================

export async function getProfileById(userId) {
  if (!userId) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, bio, avatar_url, created_at, updated_at")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function updateProfileById(userId, updates) {
  if (!userId) throw new Error("Please sign in to update your profile.");

  const payload = {
    updated_at: new Date().toISOString(),
  };

  if (updates.username !== undefined) {
    const check = validateUsername(updates.username);
    if (!check.valid) throw new Error(check.error);
    payload.username = check.value;
  }
  if (updates.display_name !== undefined) {
    payload.display_name = String(updates.display_name || "").trim() || null;
  }
  if (updates.bio !== undefined) {
    payload.bio = String(updates.bio || "").trim();
  }
  if (updates.avatar_url !== undefined) {
    payload.avatar_url = updates.avatar_url || null;
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(payload)
    .eq("id", userId)
    .select("id, username, display_name, bio, avatar_url, created_at, updated_at")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("That username is already taken. Please choose another.");
    }
    throw error;
  }

  window.dispatchEvent(new Event("vouch-profile-updated"));
  return data;
}

export async function uploadProfileAvatar(userId, dataUrl) {
  if (!userId) throw new Error("Please sign in to upload an avatar.");

  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const ext = blob.type === "image/png" ? "png" : "jpg";
  const filePath = `${userId}/avatar-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(filePath, blob, {
      contentType: blob.type || "image/jpeg",
      upsert: true,
    });

  if (uploadError) throw uploadError;

  const { data: urlData } = supabase.storage
    .from("avatars")
    .getPublicUrl(filePath);

  const publicUrl = urlData?.publicUrl;
  if (!publicUrl) throw new Error("Could not resolve uploaded avatar URL.");

  return updateProfileById(userId, { avatar_url: publicUrl });
}
