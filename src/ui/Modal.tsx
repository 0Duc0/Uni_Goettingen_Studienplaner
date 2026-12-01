import {
  useId,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { IconButton } from "./Button";
import { CloseIcon } from "./icons";
import { useOverlayA11y } from "./overlayA11y";

export type ModalSize = "small" | "medium" | "large";

export type ModalProps = {
  className?: string;
  children: ReactNode;
  closeLabel?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  description?: ReactNode;
  footer?: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  size?: ModalSize;
  title: ReactNode;
};

export function Modal({
  className,
  children,
  closeLabel = "Dialog schließen",
  closeOnBackdrop = true,
  closeOnEscape = true,
  description,
  footer,
  initialFocusRef,
  open,
  onClose,
  size = "medium",
  title,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useOverlayA11y(open, dialogRef, onClose, closeOnEscape, initialFocusRef);

  if (!open) return null;

  const handleBackdrop = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (closeOnBackdrop && event.target === event.currentTarget) onClose();
  };

  return createPortal(
    <div className={["sp-overlay", className].filter(Boolean).join(" ")} onMouseDown={handleBackdrop}>
      <div
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className={`sp-modal sp-modal--${size}`}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className="sp-modal__header">
          <div className="sp-modal__heading">
            <h2 className="sp-modal__title" id={titleId}>
              {title}
            </h2>
            {description ? (
              <div className="sp-modal__description" id={descriptionId}>
                {description}
              </div>
            ) : null}
          </div>
          <IconButton icon={<CloseIcon />} label={closeLabel} onClick={onClose} />
        </header>
        <div className="sp-modal__body">{children}</div>
        {footer ? <footer className="sp-modal__footer">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

