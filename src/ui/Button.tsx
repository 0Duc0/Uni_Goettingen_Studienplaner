import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "small" | "medium" | "large";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  endIcon?: ReactNode;
  loading?: boolean;
  size?: ButtonSize;
  startIcon?: ReactNode;
  variant?: ButtonVariant;
};

export function Button({
  children,
  className,
  disabled,
  endIcon,
  loading = false,
  size = "medium",
  startIcon,
  type = "button",
  variant = "secondary",
  ...props
}: ButtonProps) {
  const classes = [
    "sp-button",
    `sp-button--${variant}`,
    `sp-button--${size}`,
    loading ? "is-loading" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      aria-busy={loading || undefined}
      className={classes}
      disabled={disabled || loading}
      type={type}
      {...props}
    >
      {loading ? <span aria-hidden="true" className="sp-spinner" /> : startIcon}
      <span className="sp-button__label">{children}</span>
      {endIcon}
    </button>
  );
}

export type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label" | "children" | "title"
> & {
  icon: ReactNode;
  ref?: Ref<HTMLButtonElement>;
  label: string;
  size?: ButtonSize;
  tooltip?: string;
  variant?: ButtonVariant;
};

export function IconButton({
  className,
  icon,
  label,
  size = "medium",
  tooltip,
  type = "button",
  variant = "ghost",
  ...props
}: IconButtonProps) {
  return (
    <button
      aria-label={label}
      className={[
        "sp-icon-button",
        `sp-icon-button--${variant}`,
        `sp-icon-button--${size}`,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      title={tooltip ?? label}
      type={type}
      {...props}
    >
      {icon}
    </button>
  );
}

