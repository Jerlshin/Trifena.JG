/** The small Markdown subset Trifena writes: headings, quotes, lists, checklists and bold. */
export function Prose({
  body,
  toggle,
  brief,
}: {
  body: string;
  toggle?: (i: number) => void;
  /** A short excerpt for cards: the first lines, in body size. */
  brief?: boolean;
}) {
  const lines = body.split('\n');
  return (
    <div className={brief ? 'stack tight quiet' : 'prose stack'}>
      {(brief ? lines.filter(Boolean).slice(0, 6) : lines).map((line, i) => {
        const key = `${i}-${line}`;
        if (/^#{1,3} /.test(line)) {
          const text = line.replace(/^#+ /, '');
          return brief ? <strong key={key}>{text}</strong> : <h2 key={key}>{text}</h2>;
        }
        if (line === '---') return <hr key={key} />;
        if (line.startsWith('> '))
          return (
            <blockquote key={key} className="scope">
              {line.slice(2)}
            </blockquote>
          );
        if (/^- \[[ x]\] /.test(line))
          return (
            <label className="line" key={key}>
              <input
                type="checkbox"
                disabled={!toggle}
                checked={line.startsWith('- [x]')}
                onChange={() => toggle?.(i)}
              />
              {line.slice(6) || 'Checklist item'}
            </label>
          );
        return (
          <p key={key}>
            {line
              .replace(/^- /, '• ')
              .split(/(\*\*[^*]+\*\*)/g)
              .map((part, j) =>
                part.startsWith('**') ? (
                  <strong key={`${j}-${part}`}>{part.slice(2, -2)}</strong>
                ) : (
                  part
                ),
              )}
          </p>
        );
      })}
    </div>
  );
}
