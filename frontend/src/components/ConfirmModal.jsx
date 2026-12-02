import { useEffect } from "react";
import { FaExclamationTriangle, FaTimes, FaTrash } from "react-icons/fa";

export default function ConfirmModal({
  isOpen,
  title = "Confirm Action",
  message = "Are you sure you want to proceed?",
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  danger = true,
  loading = false,
  onCancel,
  onConfirm,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === "Escape" && !loading) onCancel();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, loading, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 10050 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onCancel();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div
        className="modal-content"
        style={{ maxWidth: "430px", padding: "28px" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ marginBottom: "14px", paddingBottom: "12px" }}>
          <h2
            id="confirm-modal-title"
            style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "19px" }}
          >
            <FaExclamationTriangle
              style={{ color: danger ? "#ef4444" : "#f59e0b", fontSize: "17px", flexShrink: 0 }}
            />
            <span>{title}</span>
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close confirmation dialog"
          >
            <FaTimes />
          </button>
        </div>

        <p style={{ margin: "0 0 24px", fontSize: "14.5px", lineHeight: 1.55, opacity: 0.85 }}>
          {message}
        </p>

        <div className="modal-actions" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            style={{
              background: danger ? "#ef4444" : "#ff5436",
              color: "#ffffff",
              border: "none",
              borderRadius: "10px",
              padding: "10px 18px",
              fontSize: "14px",
              fontWeight: 700,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.7 : 1,
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            {danger && <FaTrash style={{ fontSize: "12px" }} />}
            <span>{loading ? "Processing..." : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
