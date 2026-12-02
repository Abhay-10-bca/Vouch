import { FaUndo } from "react-icons/fa";

export default function UndoToast({ toast, onDismiss }) {
  if (!toast) return null;

  const message = typeof toast === "string" ? toast : toast.message;
  const onUndo = typeof toast === "object" ? toast.onUndo : null;
  const undoLabel = (typeof toast === "object" && toast.undoLabel) || "Undo";

  return (
    <div
      className="vouch-toast-pill"
      role="status"
      aria-live="polite"
      style={{
        position: "fixed",
        bottom: "24px",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 10040,
        display: "inline-flex",
        alignItems: "center",
        gap: "12px",
      }}
    >
      <span>{message}</span>
      {onUndo && (
        <button
          type="button"
          onClick={() => {
            onUndo();
            if (onDismiss) onDismiss();
          }}
          style={{
            background: "rgba(255, 84, 54, 0.2)",
            border: "1px solid rgba(255, 84, 54, 0.5)",
            color: "#ff856e",
            borderRadius: "999px",
            padding: "4px 12px",
            fontSize: "12.5px",
            fontWeight: 700,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <FaUndo style={{ fontSize: "10px" }} />
          <span>{undoLabel}</span>
        </button>
      )}
    </div>
  );
}
