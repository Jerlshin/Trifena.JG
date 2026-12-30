import type { ReactNode } from 'react';

function renderInline(text: string, onWikiLink?: (label: string) => void): ReactNode[] {
  const token = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[\[[^\]\n]+\]\])/g;
  return text.split(token).map((part, idx) => {
    const key = `${idx}-${part.slice(0, 12)}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('[[') && part.endsWith(']]') && part.length > 4) {
      const label = part.slice(2, -2).trim();
      return onWikiLink ? (
        <button
          key={key}
          type="button"
          className="wikilink inline cursor-pointer underline"
          style={{ color: 'var(--accent)' }}
          onClick={() => onWikiLink(label)}
        >
          {label}
        </button>
      ) : (
        <span key={key} className="pill accent">
          {label}
        </span>
      );
    }
    return part;
  });
}

/** Rich calm Markdown subset: headings, quotes, lists, numbered lists, checklists, code, italics, bold, and [[wikilinks]]. */
export function Prose({
  body,
  toggle,
  brief,
  onWikiLink,
}: {
  body: string;
  toggle?: (i: number) => void;
  /** A short excerpt for cards: the first lines, in body size. */
  brief?: boolean;
  onWikiLink?: (label: string) => void;
}) {
  const lines = body.split('\n');
  const blocks: ReactNode[] = [];
  let inCode = false;
  let codeLines: string[] = [];
  const source = brief ? lines.filter(Boolean).slice(0, 6) : lines;

  source.forEach((line, i) => {
    const key = `${i}-${line.slice(0, 20)}`;
    if (!brief && line.trim().startsWith('```')) {
      if (inCode) {
        blocks.push(
          <pre key={`code-${i}`}>
            <code>{codeLines.join('\n')}</code>
          </pre>,
        );
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      return;
    }
    if (inCode) {
      codeLines.push(line);
      return;
    }
    if (/^#{1,3} /.test(line)) {
      const text = line.replace(/^#+ /, '');
      blocks.push(
        brief ? (
          <strong key={key}>{text}</strong>
        ) : line.startsWith('### ') ? (
          <h3 key={key} className="font-semibold text-base">
            {renderInline(text, onWikiLink)}
          </h3>
        ) : (
          <h2 key={key}>{renderInline(text, onWikiLink)}</h2>
        ),
      );
      return;
    }
    if (line === '---') {
      blocks.push(<hr key={key} />);
      return;
    }
    if (line.startsWith('> ')) {
      blocks.push(
        <blockquote key={key} className="scope">
          {renderInline(line.slice(2), onWikiLink)}
        </blockquote>,
      );
      return;
    }
    if (/^- \[[ x]\] /.test(line)) {
      blocks.push(
        <label className="line" key={key}>
          <input
            type="checkbox"
            disabled={!toggle}
            checked={line.startsWith('- [x]')}
            onChange={() => toggle?.(i)}
          />
          <span>{renderInline(line.slice(6) || 'Checklist item', onWikiLink)}</span>
        </label>,
      );
      return;
    }
    if (/^\d+\.\s+/.test(line)) {
      blocks.push(<p key={key}>{renderInline(line, onWikiLink)}</p>);
      return;
    }
    blocks.push(<p key={key}>{renderInline(line.replace(/^- /, '• '), onWikiLink)}</p>);
  });

  if (inCode && codeLines.length) {
    blocks.push(
      <pre key="code-tail">
        <code>{codeLines.join('\n')}</code>
      </pre>,
    );
  }

  return <div className={brief ? 'stack tight quiet' : 'prose stack'}>{blocks}</div>;
}
