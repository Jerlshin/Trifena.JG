export function Ring({ value, size = 46 }: { value: number; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className="ring-print"
      fill="none"
    >
      <circle cx="24" cy="24" r="20" stroke="var(--border-subtle)" strokeWidth="4" />
      {value > 0 && (
        <circle
          cx="24"
          cy="24"
          r="20"
          stroke="var(--accent)"
          strokeWidth="4"
          strokeLinecap="round"
          transform="rotate(-90 24 24)"
          pathLength="1"
          strokeDasharray="1"
          strokeDashoffset={1 - Math.max(0, Math.min(1, value))}
        />
      )}
      {value >= 1 ? (
        <path d="M16 24l6 6 11-12" stroke="var(--accent)" strokeWidth="3" />
      ) : (
        <circle cx="24" cy="24" r="13" stroke="var(--border-strong)" strokeDasharray="1 3" />
      )}
    </svg>
  );
}
