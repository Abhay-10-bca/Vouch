function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: h * 360, s, l };
}

function hslToCss(h, s, l) {
  return `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

function toSampleableUrl(url) {
  if (!url) return null;
  if (url.startsWith("/") || url.startsWith("data:") || url.startsWith("blob:")) {
    return url;
  }
  if (url.includes("images.igdb.com") || url.includes("media-amazon.com")) {
    return `/api/image/omdb?url=${encodeURIComponent(url)}`;
  }
  return url;
}

export function extractPosterAccentColor(imageUrl) {
  return new Promise((resolve) => {
    const src = toSampleableUrl(imageUrl);
    if (!src) {
      resolve(null);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Bucket by hue (12 buckets of 30deg) weighted by saturation & mid-brightness
        const buckets = new Array(12).fill(null).map(() => ({
          weight: 0,
          r: 0,
          g: 0,
          b: 0,
        }));

        let fallbackR = 0;
        let fallbackG = 0;
        let fallbackB = 0;
        let fallbackCount = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const { h, s, l } = rgbToHsl(r, g, b);
          if (l > 0.12 && l < 0.9) {
            fallbackR += r;
            fallbackG += g;
            fallbackB += b;
            fallbackCount += 1;
          }

          // Ignore near-black, near-white, and dull grays for vibrant accent
          if (l < 0.14 || l > 0.88 || s < 0.18) continue;

          const idx = Math.floor(h / 30) % 12;
          const weight = s * (1 - Math.abs(l - 0.5) * 1.1);
          buckets[idx].weight += weight;
          buckets[idx].r += r * weight;
          buckets[idx].g += g * weight;
          buckets[idx].b += b * weight;
        }

        let best = null;
        for (const b of buckets) {
          if (b.weight > 0 && (!best || b.weight > best.weight)) {
            best = b;
          }
        }

        if (best) {
          const avgR = best.r / best.weight;
          const avgG = best.g / best.weight;
          const avgB = best.b / best.weight;
          const { h, s, l } = rgbToHsl(avgR, avgG, avgB);
          // Clamp lightness & saturation so scrollbar is vivid and readable on dark bg
          const finalS = Math.max(0.55, Math.min(0.92, s));
          const finalL = Math.max(0.52, Math.min(0.68, l));
          resolve(hslToCss(h, finalS, finalL));
          return;
        }

        if (fallbackCount > 0) {
          const { h, s, l } = rgbToHsl(
            fallbackR / fallbackCount,
            fallbackG / fallbackCount,
            fallbackB / fallbackCount
          );
          resolve(hslToCss(h, Math.max(0.25, s), Math.max(0.55, Math.min(0.72, l))));
          return;
        }

        resolve(null);
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function setGlobalScrollbarColor(color) {
  if (color) {
    document.documentElement.style.setProperty("--vouch-scrollbar-color", color);
  } else {
    document.documentElement.style.removeProperty("--vouch-scrollbar-color");
  }
}
