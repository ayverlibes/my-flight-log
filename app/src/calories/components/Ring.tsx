interface Props {
  value: number;
  max: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: React.ReactNode;
  label?: string;
}

/** A thin progress ring; past 100 % it wraps once more in a deeper tone. */
export default function Ring({ value, max, size = 120, stroke = 8, color = 'var(--ink)', track = 'var(--track)', children, label }: Props) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = max > 0 ? value / max : 0;
  const first = Math.min(p, 1);
  const over = Math.min(Math.max(p - 1, 0), 1);
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${first * c} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="ring__arc"
        />
        {over > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--over)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${over * c} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            className="ring__arc"
          />
        )}
      </svg>
      <div className="ring__center">{children}</div>
    </div>
  );
}
