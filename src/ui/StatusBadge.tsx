import type { HTMLAttributes, ReactNode } from "react";

export type StatusBadgeProps = HTMLAttributes<HTMLSpanElement> & {
  icon?: ReactNode;
  tone?: "neutral" | "info" | "success" | "warning" | "danger";
};

export function StatusBadge({
  children,
  className,
  icon,
  tone = "neutral",
  ...props
}: StatusBadgeProps) {
  return (
    <span
      className={["sp-badge", `sp-badge--${tone}`, className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {icon ? <span className="sp-badge__icon">{icon}</span> : null}
      {children}
    </span>
  );
}

