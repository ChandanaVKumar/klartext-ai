"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

/**
 * Native <dialog> with the behaviour people expect: Escape, a close button, and a click
 * on the backdrop all close it. `dismissible={false}` keeps it open (for example while a
 * live call runs inside it) so a stray click cannot end something important.
 */
export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  dismissible = true,
  size = "md",
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  dismissible?: boolean;
  size?: "md" | "lg";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnBackdrop = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`modal modal-${size}`}
      aria-labelledby={titleId}
      onClose={() => { if (open) onClose(); }}
      onCancel={(event) => { if (!dismissible) event.preventDefault(); }}
      // The dialog element itself is only hit on the backdrop: the content fills it.
      // Track press and release so a text selection dragged outside does not close it.
      onMouseDown={(event) => { pressedOnBackdrop.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        if (dismissible && pressedOnBackdrop.current && event.target === event.currentTarget) onClose();
        pressedOnBackdrop.current = false;
      }}
    >
      {open && (
        <div className="modal-inner">
          <header className="modal-head">
            <div className="modal-titles">
              <h2 id={titleId}>{title}</h2>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <button className="icon-btn" type="button" aria-label="Close" onClick={onClose} disabled={!dismissible} title={dismissible ? "Close (Esc)" : "End the call first"}>
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div className="modal-body">{children}</div>
        </div>
      )}
    </dialog>
  );
}
