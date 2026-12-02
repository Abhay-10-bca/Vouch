import { useEffect } from "react";
import { FaSignOutAlt, FaTimes } from "react-icons/fa";

export default function LogoutConfirmModal({ isOpen, onCancel, onConfirm, loading = false }) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onCancel();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-confirm-title"
    >
      <div
        className="modal-content"
        style={{ maxWidth: "420px", padding: "28px" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ marginBottom: "16px", paddingBottom: "12px" }}>
          <h2 id="logout-confirm-title" style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "19px" }}>
            <FaSignOutAlt style={{ color: "#ef4444", fontSize: "17px" }} />
            <span>Confirm Log Out</span>
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close confirmation modal"
          >
            <FaTimes />
          </button>
        </div>

        <p style={{ margin: "0 0 24px", fontSize: "14.5px", lineHeight: 1.55, opacity: 0.8 }}>
          Are you sure you want to log out of your Vouch account?
        </p>

        <div className="modal-actions" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={onCancel}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            style={{
              background: "#ef4444",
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
            <FaSignOutAlt style={{ fontSize: "13px" }} />
            <span>{loading ? "Logging out..." : "Log Out"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
