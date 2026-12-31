/** Where the sun stands on its way over the horizon, for a share of the way between 0 and 1. */
export function sunAt(share: number) {
  const angle = Math.PI * (1 - Math.min(1, Math.max(0, share)));
  return { x: 160 + 140 * Math.cos(angle), y: 116 - 92 * Math.sin(angle) };
}
const way = 'M20 116A140 92 0 0 1 300 116';
/**
 * The session as one day of light: it rises with the first minute and sets with the last. The time
 * is written beneath, so this is only the picture of it.
 */
export function Arc({ share, resting }: { share: number; resting: boolean }) {
  const { x, y } = sunAt(share);
  const gone = Math.min(1, Math.max(0, share));
  const trail = gone >= 1 ? way : `M20 116A140 92 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`;
  return (
    <svg className="task-arc" viewBox="0 0 320 132" aria-hidden="true" data-resting={resting}>
      <path className="task-arc-way" d={way} />
      {gone > 0 && <path className="task-arc-gone" d={trail} />}
      <path className="task-arc-land" d="M4 116H316" />
      <circle className="task-arc-halo" cx={x} cy={y} r={17} />
      <circle className="task-arc-sun" cx={x} cy={y} r={8} />
    </svg>
  );
}
