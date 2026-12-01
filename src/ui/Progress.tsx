import { useId, type HTMLAttributes, type ReactNode } from "react";
import "../styles/dual-progress.css";

function normalize(value: number, max: number) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
  const safeValue = Number.isFinite(value) ? value : 0;
  return {
    max: safeMax,
    percent: Math.min(100, Math.max(0, (safeValue / safeMax) * 100)),
    value: Math.min(safeMax, Math.max(0, safeValue)),
  };
}

export type ProgressBarProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  label: ReactNode;
  max?: number;
  showValue?: boolean;
  tone?: "accent" | "success" | "warning" | "danger";
  value: number;
  valueLabel?: string;
};

export function ProgressBar({
  className,
  label,
  max = 100,
  showValue = true,
  tone = "accent",
  value,
  valueLabel,
  ...props
}: ProgressBarProps) {
  const labelId = useId();
  const progress = normalize(value, max);
  const displayValue = valueLabel ?? `${Math.round(progress.percent)} %`;

  return (
    <div
      className={["sp-progress", `sp-progress--${tone}`, className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      <div className="sp-progress__header">
        <span className="sp-progress__label" id={labelId}>
          {label}
        </span>
        {showValue ? <span className="sp-progress__value">{displayValue}</span> : null}
      </div>
      <div
        aria-labelledby={labelId}
        aria-valuemax={progress.max}
        aria-valuemin={0}
        aria-valuenow={progress.value}
        aria-valuetext={displayValue}
        className="sp-progress__track"
        role="progressbar"
      >
        <span
          className="sp-progress__fill"
          style={{ width: `${progress.percent}%` }}
        />
      </div>
    </div>
  );
}

export type DualProgressBarProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  label: ReactNode;
  max?: number;
  passedLabel?: string;
  passedValue: number;
  plannedLabel?: string;
  plannedValue: number;
  showValues?: boolean;
  unit?: string;
};

/**
 * One scale with two intentionally distinct states: everything already planned
 * and the subset that has been passed. The visual track is decorative; two
 * hidden progressbar roles expose both values independently to assistive tech.
 */
export function DualProgressBar({
  className,
  label,
  max = 100,
  passedLabel = "Bestanden",
  passedValue,
  plannedLabel = "Geplant",
  plannedValue,
  showValues = true,
  unit = "C",
  ...props
}: DualProgressBarProps) {
  const labelId = useId();
  const planned = normalize(plannedValue, max);
  const passed = normalize(passedValue, max);
  const plannedText = `${plannedValue} ${unit} von ${planned.max} ${unit}`;
  const passedText = `${passedValue} ${unit} von ${passed.max} ${unit}`;
  const accessibleLabel = typeof label === "string" ? label : "Fortschritt";
  const hiddenFromAssistiveTech =
    props["aria-hidden"] === true || props["aria-hidden"] === "true";

  return (
    <div
      className={["sp-dual-progress", className].filter(Boolean).join(" ")}
      {...props}
    >
      <div className="sp-dual-progress__header">
        <span className="sp-dual-progress__label" id={labelId}>{label}</span>
        {showValues ? (
          <span className="sp-dual-progress__legend" aria-hidden="true">
            <span className="sp-dual-progress__legend-item sp-dual-progress__legend-item--planned">
              <i />{plannedLabel} <strong>{plannedValue} {unit}</strong>
            </span>
            <span className="sp-dual-progress__legend-item sp-dual-progress__legend-item--passed">
              <i />{passedLabel} <strong>{passedValue} {unit}</strong>
            </span>
          </span>
        ) : null}
      </div>
      <div className="sp-dual-progress__track" aria-hidden="true">
        {planned.value > 0 ? (
          <span
            className="sp-dual-progress__fill sp-dual-progress__fill--planned"
            style={{ width: `${planned.percent}%` }}
          />
        ) : null}
        {passed.value > 0 ? (
          <span
            className="sp-dual-progress__fill sp-dual-progress__fill--passed"
            style={{ width: `${passed.percent}%` }}
          />
        ) : null}
      </div>
      {!hiddenFromAssistiveTech ? (
        <>
          <span
            aria-label={`${accessibleLabel}: ${plannedLabel}`}
            aria-valuemax={planned.max}
            aria-valuemin={0}
            aria-valuenow={planned.value}
            aria-valuetext={plannedText}
            className="sp-sr-only"
            role="progressbar"
          />
          <span
            aria-label={`${accessibleLabel}: ${passedLabel}`}
            aria-valuemax={passed.max}
            aria-valuemin={0}
            aria-valuenow={passed.value}
            aria-valuetext={passedText}
            className="sp-sr-only"
            role="progressbar"
          />
        </>
      ) : null}
    </div>
  );
}

export type ProgressRingProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  label: string;
  max?: number;
  showValue?: boolean;
  size?: number;
  tone?: "accent" | "success" | "warning" | "danger";
  value: number;
  valueLabel?: ReactNode;
};

export function ProgressRing({
  className,
  label,
  max = 100,
  showValue = true,
  size = 72,
  tone = "accent",
  value,
  valueLabel,
  ...props
}: ProgressRingProps) {
  const progress = normalize(value, max);
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - progress.percent / 100);
  const spokenValue = `${Math.round(progress.percent)} %`;

  return (
    <div
      aria-label={label}
      aria-valuemax={progress.max}
      aria-valuemin={0}
      aria-valuenow={progress.value}
      aria-valuetext={spokenValue}
      className={["sp-progress-ring", `sp-progress-ring--${tone}`, className]
        .filter(Boolean)
        .join(" ")}
      role="progressbar"
      style={{ height: size, width: size }}
      {...props}
    >
      <svg aria-hidden="true" viewBox="0 0 44 44">
        <circle className="sp-progress-ring__track" cx="22" cy="22" r={radius} />
        <circle
          className="sp-progress-ring__value"
          cx="22"
          cy="22"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      {showValue ? (
        <span className="sp-progress-ring__label">
          {valueLabel ?? `${Math.round(progress.percent)}%`}
        </span>
      ) : null}
    </div>
  );
}

