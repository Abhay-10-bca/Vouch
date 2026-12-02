import { useEffect, useRef, useState, useCallback } from "react";
import { useLocation } from "react-router-dom";
import "./CustomScrollbar.css";

export default function CustomScrollbar() {
  const location = useLocation();
  const trackRef = useRef(null);
  const hideTimerRef = useRef(null);
  const dragStateRef = useRef({ dragging: false, startY: 0, startScrollTop: 0 });

  const [thumbHeight, setThumbHeight] = useState(0);
  const [thumbTop, setThumbTop] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const updateMetrics = useCallback(() => {
    const doc = document.documentElement;
    const scrollHeight = doc.scrollHeight;
    const clientHeight = window.innerHeight;
    const scrollTop = window.scrollY || doc.scrollTop || 0;

    if (scrollHeight <= clientHeight + 2) {
      setIsVisible(false);
      return;
    }

    setIsVisible(true);
    const trackHeight = trackRef.current?.clientHeight || clientHeight - 16;
    const ratio = clientHeight / scrollHeight;
    const calculatedHeight = Math.max(38, Math.round(trackHeight * ratio));
    const maxThumbTop = Math.max(1, trackHeight - calculatedHeight);
    const maxScroll = Math.max(1, scrollHeight - clientHeight);
    const top = Math.min(maxThumbTop, Math.max(0, (scrollTop / maxScroll) * maxThumbTop));

    setThumbHeight(calculatedHeight);
    setThumbTop(top);
  }, []);

  useEffect(() => {
    let rafId = null;

    const scheduleUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateMetrics);
    };

    const handleScroll = () => {
      scheduleUpdate();
      setIsScrolling(true);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(() => {
        setIsScrolling(false);
      }, 1100);
    };

    updateMetrics();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    const resizeObserver = new ResizeObserver(scheduleUpdate);
    resizeObserver.observe(document.body);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", scheduleUpdate);
      resizeObserver.disconnect();
    };
  }, [updateMetrics, location.pathname, location.search]);

  useEffect(() => {
    const handlePointerMove = (e) => {
      if (!dragStateRef.current.dragging) return;
      const trackHeight = trackRef.current?.clientHeight || window.innerHeight - 16;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const maxThumbTravel = Math.max(1, trackHeight - thumbHeight);
      const deltaY = e.clientY - dragStateRef.current.startY;
      const scrollDelta = (deltaY / maxThumbTravel) * maxScroll;
      window.scrollTo({
        top: Math.min(maxScroll, Math.max(0, dragStateRef.current.startScrollTop + scrollDelta)),
        behavior: "instant",
      });
    };

    const handlePointerUp = () => {
      if (!dragStateRef.current.dragging) return;
      dragStateRef.current.dragging = false;
      setIsDragging(false);
      document.body.style.userSelect = "";
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [thumbHeight]);

  const handleThumbPointerDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragStateRef.current = {
      dragging: true,
      startY: e.clientY,
      startScrollTop: window.scrollY || document.documentElement.scrollTop || 0,
    };
    setIsDragging(true);
    document.body.style.userSelect = "none";
  };

  const handleTrackClick = (e) => {
    if (!trackRef.current || e.target !== trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const clickY = e.clientY - rect.top - thumbHeight / 2;
    const maxThumbTravel = Math.max(1, rect.height - thumbHeight);
    const ratio = Math.min(1, Math.max(0, clickY / maxThumbTravel));
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo({
      top: ratio * maxScroll,
      behavior: "smooth",
    });
  };

  if (!isVisible) return null;

  const active = isScrolling || isHovered || isDragging;

  return (
    <div
      ref={trackRef}
      className={`vouch-custom-scrollbar-track ${active ? "active" : ""} ${
        isHovered || isDragging ? "expanded" : ""
      }`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={handleTrackClick}
      aria-hidden="true"
    >
      <div
        className="vouch-custom-scrollbar-thumb"
        style={{
          height: `${thumbHeight}px`,
          transform: `translate3d(0, ${thumbTop}px, 0)`,
        }}
        onPointerDown={handleThumbPointerDown}
      />
    </div>
  );
}
