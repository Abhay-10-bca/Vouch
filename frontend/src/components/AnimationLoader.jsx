import { useEffect, useState } from "react";
import "./AnimationLoader.css";

/**
 * Framer-inspired Animation Loader (adapted from Framer Animation-loader)
 * Features brand mark reveal, smooth progress bar, and animated 0–100% counter.
 */
export default function AnimationLoader({
  brandName = "VOUCH®",
  message = "Loading...",
  duration = 2.4,
  compact = false,
}) {
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    let rafId;
    const start = performance.now();
    const totalMs = duration * 1000;

    // Cubic-bezier-like ease-out curve matching Framer [0.12, 0.23, 0.5, 1]
    const easeOut = (t) => 1 - Math.pow(1 - t, 2.4);

    const tick = (now) => {
      const elapsed = now - start;
      const rawProgress = Math.min(1, elapsed / totalMs);
      const eased = easeOut(rawProgress);
      const next = Math.min(99, Math.round(eased * 99));
      setPercent(next);

      if (rawProgress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [duration]);

  return (
    <div
      className={`vouch-anim-loader ${compact ? "compact" : ""}`}
      role="status"
      aria-live="polite"
      aria-label={message}
    >
      <div className="vouch-anim-loader-inner">
        <div className="vouch-anim-loader-top">
          <span className="vouch-anim-loader-brand">{brandName}</span>
          {message && <span className="vouch-anim-loader-msg">{message}</span>}
        </div>

        <div className="vouch-anim-loader-bar-wrap">
          <div className="vouch-anim-loader-bar-track">
            <div
              className="vouch-anim-loader-bar-fill"
              style={{ width: `${Math.max(4, percent)}%` }}
            />
          </div>
        </div>

        <div className="vouch-anim-loader-counter-row">
          <span className="vouch-anim-loader-number">{percent}</span>
          <span className="vouch-anim-loader-percent">%</span>
        </div>
      </div>
    </div>
  );
}
