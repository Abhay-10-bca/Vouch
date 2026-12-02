import { useState, useEffect } from "react";

let cachedSummary = null;
let cacheTimestamp = 0;
let inflightPromise = null;
const CACHE_TTL_MS = 30_000;

/**
 * Fetches aggregated Vouch user review summaries from /api/reviews/summary.
 * Deduplicates concurrent requests and caches briefly for card grids/shelves.
 */
export async function getVouchReviewSummary(force = false) {
  const now = Date.now();
  if (!force && cachedSummary && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedSummary;
  }

  if (!force && inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = fetch("/api/reviews/summary")
    .then((res) => (res.ok ? res.json() : { summary: {}, byTitle: {} }))
    .then((data) => {
      cachedSummary = {
        summary: data?.summary || {},
        byTitle: data?.byTitle || {},
      };
      cacheTimestamp = Date.now();
      return cachedSummary;
    })
    .catch(() => cachedSummary || { summary: {}, byTitle: {} })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

export function useVouchReviewSummary() {
  const [data, setData] = useState(
    () => cachedSummary || { summary: {}, byTitle: {} }
  );

  useEffect(() => {
    let mounted = true;
    getVouchReviewSummary().then((res) => {
      if (mounted) setData(res);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return data;
}

/**
 * Computes the displayed card rating and whether Vouch community reviews exist.
 * - Without Vouch reviews: returns externalRating with isVouchRated = false (gray badge).
 * - With Vouch reviews: weights Vouch's 10-point score heavily (55% for 1 review up to 85% for 4+)
 *   so Vouch community reviews are pushed more as users review the title.
 */
export function computeCardRating(item, summaryData, fallbackExternal = null) {
  const rawExt =
    fallbackExternal ??
    item?.rating ??
    item?.vote_average ??
    item?.imdbRating;
  const extNum =
    rawExt !== undefined && rawExt !== null && rawExt !== "—" && rawExt !== "N/A"
      ? Number(rawExt)
      : NaN;
  const hasExt = !Number.isNaN(extNum) && extNum > 0;

  const summary = summaryData?.summary || {};
  const byTitle = summaryData?.byTitle || {};

  const candidateIds = [item?.id, item?.imdbID, item?.tmdbID]
    .filter(Boolean)
    .map((v) => String(v).trim());

  let vouch = null;
  for (const id of candidateIds) {
    if (summary[id]) {
      vouch = summary[id];
      break;
    }
  }

  if (!vouch) {
    const titleKey = String(item?.title || item?.Title || item?.name || "")
      .trim()
      .toLowerCase();
    if (titleKey && byTitle[titleKey]) {
      vouch = byTitle[titleKey];
    }
  }

  if (vouch && vouch.count > 0) {
    const vouchWeight = Math.min(0.85, 0.55 + (vouch.count - 1) * 0.1);
    const score = hasExt
      ? extNum * (1 - vouchWeight) + vouch.avg10 * vouchWeight
      : vouch.avg10;

    return {
      rating: score.toFixed(1),
      isVouchRated: true,
      vouchCount: vouch.count,
    };
  }

  return {
    rating: hasExt ? extNum.toFixed(1) : null,
    isVouchRated: false,
    vouchCount: 0,
  };
}
