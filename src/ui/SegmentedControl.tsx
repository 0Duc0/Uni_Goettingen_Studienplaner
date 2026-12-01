import { useId, type HTMLAttributes, type ReactNode } from "react";

export type SegmentOption = {
  disabled?: boolean;
  icon?: ReactNode;
  label: ReactNode;
  value: string;
};

export type SegmentedControlProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "onChange"
> & {
  disabled?: boolean;
  label: string;
  onChange: (value: string) => void;
  options: readonly SegmentOption[];
  size?: "small" | "medium";
  value: string;
};

export function SegmentedControl({
  className,
  disabled = false,
  label,
  onChange,
  options,
  size = "medium",
  value,
  ...props
}: SegmentedControlProps) {
  const groupId = useId();
  const selectedIndex = options.findIndex((option) => option.value === value);
  const firstEnabledIndex = options.findIndex((option) => !option.disabled);

  const moveSelection = (currentIndex: number, direction: 1 | -1) => {
    for (let step = 1; step <= options.length; step += 1) {
      const nextIndex = (currentIndex + direction * step + options.length) % options.length;
      const option = options[nextIndex];
      if (!option.disabled) {
        onChange(option.value);
        document.getElementById(`${groupId}-${nextIndex}`)?.focus();
        return;
      }
    }
  };

  return (
    <div
      aria-label={label}
      className={[
        "sp-segmented",
        `sp-segmented--${size}`,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      role="radiogroup"
      {...props}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            aria-checked={checked}
            className="sp-segmented__option"
            disabled={disabled || option.disabled}
            id={`${groupId}-${index}`}
            key={option.value}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                event.preventDefault();
                moveSelection(index, 1);
              } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                event.preventDefault();
                moveSelection(index, -1);
              }
            }}
            role="radio"
            tabIndex={
              checked || (selectedIndex < 0 && index === firstEnabledIndex) ? 0 : -1
            }
            type="button"
          >
            {option.icon ? (
              <span aria-hidden="true" className="sp-segmented__icon">
                {option.icon}
              </span>
            ) : null}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

