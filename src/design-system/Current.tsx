/** The river widens with the number of moments on each recorded day.
 * The native range is the entire touch and keyboard surface. */
export function Current({
  values,
  index,
  choose,
}: {
  values: { label: string; count: number }[];
  index: number;
  choose: (index: number) => void;
}) {
  const current = values[index];
  if (!current || values.length < 2) return null;
  const unit = 600 / (values.length - 1);
  const peak = Math.max(1, ...values.map((v) => v.count));
  const banks = (side: number) => {
    const height = (i: number) => 32 + side * (5 + (21 * (values[i]?.count ?? 0)) / peak);
    return values.slice(1).reduce(
      (path, _, i) => {
        const middle = (i + 0.5) * unit;
        return `${path} C${middle} ${height(i)} ${middle} ${height(i + 1)} ${(i + 1) * unit} ${height(i + 1)}`;
      },
      `M0 ${height(0)}`,
    );
  };
  const description = `${current.label} · ${current.count} ${current.count === 1 ? 'moment' : 'moments'}`;
  return (
    <label className="day-slider">
      <span className="line">
        <span className="grow">Move back through the days</span>
        <strong>{description}</strong>
      </span>
      <span className="current">
        <svg aria-hidden="true" viewBox="0 0 600 64" preserveAspectRatio="none">
          <path d={`${banks(-1)} V32 H0 Z`} fill="var(--water)" opacity=".18" />
          <path d={`${banks(1)} V32 H0 Z`} fill="var(--water)" opacity=".35" />
          {[-1, 1].map((side) => (
            <path key={side} d={banks(side)} fill="none" stroke="var(--water)" strokeWidth="1.5" />
          ))}
          <path d="M0 32H600" stroke="var(--water)" strokeDasharray="2 5" />
        </svg>
        <i style={{ left: `${(index / (values.length - 1)) * 100}%` }} />
        <input
          type="range"
          min={0}
          max={values.length - 1}
          value={index}
          aria-valuetext={description}
          aria-label="Move back through the days"
          onChange={(e) => choose(Number(e.target.value))}
        />
      </span>
      <span className="line">
        <span className="grow">{values[0]?.label}</span>
        {values.at(-1)?.label}
      </span>
    </label>
  );
}
