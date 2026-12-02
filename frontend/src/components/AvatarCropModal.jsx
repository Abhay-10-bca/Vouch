import { useState, useRef, useEffect } from "react";
import { FaTimes, FaCamera, FaTrash, FaSearchPlus, FaCheck } from "react-icons/fa";

const VIEWPORT_SIZE = 240;
const OUTPUT_SIZE = 256;

export default function AvatarCropModal({
  isOpen,
  currentAvatar,
  onSave,
  onRemove,
  onClose,
}) {
  const [imageSrc, setImageSrc] = useState(null);
  const [imgDims, setImgDims] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const pointerStartedOnOverlayRef = useRef(false);
  const fileInputRef = useRef(null);
  const imgRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      setImageSrc(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        setImgDims({ w: img.naturalWidth, h: img.naturalHeight });
        setZoom(1);
        setOffset({ x: 0, y: 0 });
        setImageSrc(result);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  // Base scale so the shortest side covers the 240x240 crop circle
  const baseScale =
    imgDims.w && imgDims.h
      ? Math.max(VIEWPORT_SIZE / imgDims.w, VIEWPORT_SIZE / imgDims.h)
      : 1;
  const effectiveScale = baseScale * zoom;

  const clampOffset = (nx, ny, scale) => {
    const maxX = Math.max(0, (imgDims.w * scale - VIEWPORT_SIZE) / 2);
    const maxY = Math.max(0, (imgDims.h * scale - VIEWPORT_SIZE) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  };

  const handlePointerDown = (e) => {
    if (!imageSrc) return;
    e.preventDefault();
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: offset.x,
      oy: offset.y,
    };
  };

  const handlePointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(
      clampOffset(dragStartRef.current.ox + dx, dragStartRef.current.oy + dy, effectiveScale)
    );
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const handleZoomChange = (e) => {
    const nextZoom = Number(e.target.value);
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, baseScale * nextZoom));
  };

  const handleSaveCropped = () => {
    if (!imgRef.current || !imageSrc) return;
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const ratio = OUTPUT_SIZE / VIEWPORT_SIZE;
    const drawW = imgDims.w * effectiveScale * ratio;
    const drawH = imgDims.h * effectiveScale * ratio;
    const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
    const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

    ctx.fillStyle = "#18181b";
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.drawImage(imgRef.current, drawX, drawY, drawW, drawH);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
    onSave(dataUrl);
  };

  return (
    <div
      className="profile-modal-overlay"
      onMouseDown={(e) => {
        pointerStartedOnOverlayRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pointerStartedOnOverlayRef.current && e.target === e.currentTarget) {
          onClose();
        }
        pointerStartedOnOverlayRef.current = false;
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="profile-modal-header">
          <h2>Profile Photo</h2>
          <button
            type="button"
            className="profile-modal-close"
            onClick={onClose}
            aria-label="Close photo editor"
          >
            <FaTimes />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          style={{ display: "none" }}
        />

        {imageSrc ? (
          <div className="avatar-crop-stage">
            <div
              className="avatar-crop-viewport"
              onPointerDown={handlePointerDown}
              style={{ cursor: dragging ? "grabbing" : "grab" }}
            >
              <img
                ref={imgRef}
                src={imageSrc}
                alt="Crop preview"
                draggable={false}
                style={{
                  width: imgDims.w * effectiveScale,
                  height: imgDims.h * effectiveScale,
                  transform: `translate(${offset.x}px, ${offset.y}px)`,
                }}
              />
              <div className="avatar-crop-circle-guide" />
            </div>

            <div className="avatar-crop-controls">
              <FaSearchPlus style={{ fontSize: "13px", color: "#a1a1aa" }} />
              <input
                type="range"
                min="1"
                max="3"
                step="0.05"
                value={zoom}
                onChange={handleZoomChange}
                aria-label="Zoom photo"
              />
              <span className="avatar-zoom-val">{zoom.toFixed(1)}×</span>
            </div>

            <div className="avatar-modal-actions">
              <button
                type="button"
                className="profile-edit-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <FaCamera /> <span>Choose Another</span>
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleSaveCropped}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <FaCheck style={{ fontSize: "12px" }} /> <span>Save Photo</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="avatar-empty-picker">
            {currentAvatar ? (
              <img
                src={currentAvatar}
                alt="Current profile"
                className="avatar-current-preview"
              />
            ) : (
              <div className="avatar-current-placeholder">
                <FaCamera />
              </div>
            )}
            <p className="avatar-picker-hint">
              Upload an image to crop and set your profile photo across Vouch.
            </p>
            <div className="avatar-modal-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => fileInputRef.current?.click()}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <FaCamera style={{ fontSize: "12px" }} />
                <span>{currentAvatar ? "Change Photo" : "Upload Photo"}</span>
              </button>
              {currentAvatar && (
                <button
                  type="button"
                  className="profile-signout-btn"
                  onClick={onRemove}
                >
                  <FaTrash style={{ fontSize: "12px" }} />
                  <span>Remove Photo</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
