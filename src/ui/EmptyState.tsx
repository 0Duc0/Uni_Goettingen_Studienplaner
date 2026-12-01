import type { HTMLAttributes, ReactNode } from "react";

export type EmptyStateProps = HTMLAttributes<HTMLDivElement> & {
  action?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  secondaryAction?: ReactNode;
  title: ReactNode;
};

export function EmptyState({
  action,
  className,
  description,
  icon,
  secondaryAction,
  title,
  ...props
}: EmptyStateProps) {
  return (
    <section
      className={["sp-empty-state", className].filter(Boolean).join(" ")}
      {...props}
    >
      {icon ? (
        <div aria-hidden="true" className="sp-empty-state__icon">
          {icon}
        </div>
      ) : null}
      <h2 className="sp-empty-state__title">{title}</h2>
      {description ? (
        <div className="sp-empty-state__description">{description}</div>
      ) : null}
      {action || secondaryAction ? (
        <div className="sp-empty-state__actions">
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </section>
  );
}

