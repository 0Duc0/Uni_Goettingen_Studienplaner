import type { HTMLAttributes, ReactNode } from "react";
import { IconButton } from "./Button";
import {
  CheckIcon,
  CloseIcon,
  ErrorIcon,
  InfoIcon,
  WarningIcon,
} from "./icons";

export type ToastTone = "info" | "success" | "warning" | "error";

export type ToastProps = Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  action?: ReactNode;
  children?: ReactNode;
  closeLabel?: string;
  onClose?: () => void;
  title: ReactNode;
  tone?: ToastTone;
};

const toneIcons: Record<ToastTone, ReactNode> = {
  error: <ErrorIcon />,
  info: <InfoIcon />,
  success: <CheckIcon />,
  warning: <WarningIcon />,
};

export function Toast({
  action,
  children,
  className,
  closeLabel = "Meldung schließen",
  onClose,
  title,
  tone = "info",
  ...props
}: ToastProps) {
  return (
    <div
      aria-atomic="true"
      className={["sp-toast", `sp-toast--${tone}`, className]
        .filter(Boolean)
        .join(" ")}
      role={tone === "error" || tone === "warning" ? "alert" : "status"}
      {...props}
    >
      <span aria-hidden="true" className="sp-toast__icon">
        {toneIcons[tone]}
      </span>
      <div className="sp-toast__content">
        <div className="sp-toast__title">{title}</div>
        {children ? <div className="sp-toast__message">{children}</div> : null}
        {action ? <div className="sp-toast__action">{action}</div> : null}
      </div>
      {onClose ? (
        <IconButton
          className="sp-toast__close"
          icon={<CloseIcon />}
          label={closeLabel}
          onClick={onClose}
          size="small"
        />
      ) : null}
    </div>
  );
}

export type ToastViewportProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  label?: string;
};

export function ToastViewport({
  children,
  className,
  label = "Benachrichtigungen",
  ...props
}: ToastViewportProps) {
  return (
    <div
      aria-label={label}
      className={["sp-toast-viewport", className].filter(Boolean).join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}

