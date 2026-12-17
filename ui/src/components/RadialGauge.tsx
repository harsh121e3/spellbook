interface RadialGaugeProps {
  label: string;
  valueText: string;
  subText: string;
  percent: number;
  accentVar?: string;
}

export function RadialGauge({
  label,
  valueText,
  subText,
  percent,
  accentVar = "var(--accent)",
}: RadialGaugeProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 46;
  const c = 2 * Math.PI * r;
  const arcLen = c * 0.75;
  const dashOffset = arcLen - (arcLen * clamped) / 100;
  const valueFontSize = valueText.length > 6 ? 13 : valueText.length > 4 ? 17 : 22;

  return (
    <div
      className="card"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
        padding: "16px 14px 14px",
      }}
    >
      <div
        style={{
          fontSize: 11,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: "var(--text-muted)",
          fontWeight: 700,
        }}
      >
        {label}
      </div>
      <svg width="120" height="102" viewBox="0 0 120 112" style={{ overflow: "visible" }}>
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth="7.5"
          strokeDasharray={`${arcLen} ${c}`}
          strokeLinecap="round"
          transform="rotate(135 60 60)"
        />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={accentVar}
          strokeWidth="7.5"
          strokeDasharray={`${arcLen} ${c}`}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          transform="rotate(135 60 60)"
          style={{ transition: "stroke-dashoffset 0.35s ease" }}
        />
        <text
          x="60"
          y="65"
          textAnchor="middle"
          fill="var(--text-primary)"
          fontSize={valueFontSize}
          fontWeight="700"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {valueText}
        </text>
      </svg>
      <div
        style={{
          fontSize: 11.5,
          color: "var(--text-secondary)",
          textAlign: "center",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
          maxWidth: "100%",
        }}
      >
        {subText}
      </div>
    </div>
  );
}
