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

export type DrawerProps = {
  children: ReactNode;
  closeLabel?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  description?: ReactNode;
  footer?: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  open: boolean;
  side?: "left" | "right";
  title: ReactNode;
};

export function Drawer({
  children,
  closeLabel = "Seitenbereich schließen",
  closeOnBackdrop = true,
  closeOnEscape = true,
  description,
  footer,
  initialFocusRef,
  onClose,
  open,
  side = "right",
  title,
}: DrawerProps) {
  const titleId = useId();
  const descriptionId = useId();
  const drawerRef = useRef<HTMLElement>(null);
  useOverlayA11y(open, drawerRef, onClose, closeOnEscape, initialFocusRef);

  if (!open) return null;

  const handleBackdrop = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (closeOnBackdrop && event.target === event.currentTarget) onClose();
  };

  return createPortal(
    <div className="sp-overlay sp-overlay--drawer" onMouseDown={handleBackdrop}>
      <aside
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className={`sp-drawer sp-drawer--${side}`}
        ref={drawerRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className="sp-drawer__header">
          <div className="sp-drawer__heading">
            <h2 className="sp-drawer__title" id={titleId}>
              {title}
            </h2>
            {description ? (
              <div className="sp-drawer__description" id={descriptionId}>
                {description}
              </div>
            ) : null}
          </div>
          <IconButton icon={<CloseIcon />} label={closeLabel} onClick={onClose} />
        </header>
        <div className="sp-drawer__body">{children}</div>
        {footer ? <footer className="sp-drawer__footer">{footer}</footer> : null}
      </aside>
    </div>,
    document.body,
  );
}

