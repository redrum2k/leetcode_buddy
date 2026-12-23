interface ProgressBarProps {
  value: number;
  color?: string;
  label?: string;
}

export function ProgressBar({ value, color = 'var(--color-lit)', label }: ProgressBarProps) {
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className="w-full" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      {label && (
        <div className="flex justify-between text-xs text-theme-muted mb-1.5">
          <span>{label}</span>
          <span className="font-semibold text-theme-text">{pct}%</span>
        </div>
      )}
      <div className="h-2 rounded-full bg-theme-elevated overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}
