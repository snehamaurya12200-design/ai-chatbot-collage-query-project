import React from 'react';

interface AcademicAnswerRendererProps {
  text: string;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-[#141414]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded bg-white/80 font-mono text-[11.5px] text-[#1D1D20]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function parseTableRows(blockLines: string[]): { headers: string[]; rows: string[][] } | null {
  if (blockLines.length < 2) return null;
  const parseCells = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());

  const headers = parseCells(blockLines[0]);
  const separator = parseCells(blockLines[1]);
  const isSeparator = separator.every((cell) => /^:?-{2,}:?$/.test(cell));
  if (!isSeparator) return null;

  const rows = blockLines.slice(2).map(parseCells);
  return { headers, rows };
}

export const AcademicAnswerRenderer: React.FC<AcademicAnswerRendererProps> = ({ text }) => {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code or diagram block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim().toLowerCase();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      elements.push(
        <div
          key={key++}
          className="my-2 rounded-xl bg-white/90 border border-black/[0.06] overflow-x-auto"
        >
          {lang && (
            <div className="px-3 py-1 border-b border-black/[0.05] text-[10px] font-semibold uppercase tracking-wide text-[#555558]">
              {lang === 'diagram' || lang === 'flowchart' ? 'Diagram / Flowchart' : lang}
            </div>
          )}
          <pre className="p-3 text-[11px] leading-[1.45] font-mono text-[#141414] whitespace-pre overflow-x-auto">
            {codeLines.join('\n')}
          </pre>
        </div>
      );
      continue;
    }

    // Markdown table block
    if (trimmed.includes('|') && i + 1 < lines.length && lines[i + 1].includes('|')) {
      const tableLines: string[] = [];
      let j = i;
      while (j < lines.length && lines[j].trim().includes('|')) {
        tableLines.push(lines[j]);
        j++;
      }
      const parsed = parseTableRows(tableLines);
      if (parsed) {
        i = j;
        elements.push(
          <div
            key={key++}
            className="my-2 rounded-xl bg-white/95 border border-black/[0.07] overflow-x-auto"
          >
            <table className="w-full text-left border-collapse text-[11.5px] sm:text-[12px]">
              <thead>
                <tr className="bg-[#FAF8EE] border-b border-black/[0.08]">
                  {parsed.headers.map((h, hIdx) => (
                    <th key={hIdx} className="px-2.5 py-2 font-semibold text-[#141414]">
                      {renderInlineFormatting(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {parsed.rows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="border-b last:border-b-0 border-black/[0.05] align-top"
                  >
                    {parsed.headers.map((_, cIdx) => (
                      <td key={cIdx} className="px-2.5 py-1.5 text-[#222225]">
                        {renderInlineFormatting(row[cIdx] || '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      elements.push(
        <div
          key={key++}
          className={`font-bold text-[#141414] ${
            level <= 2 ? 'text-[13.5px] sm:text-[14px] mt-2.5 mb-1' : 'text-[12.5px] sm:text-[13px] mt-2 mb-0.5'
          }`}
        >
          {renderInlineFormatting(content)}
        </div>
      );
      i++;
      continue;
    }

    // Numbered list block
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const listItems: { num: string; content: string }[] = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(/^(\d+)[.)]\s+(.*)$/);
        if (!m) break;
        listItems.push({ num: m[1], content: m[2] });
        i++;
      }
      elements.push(
        <ol key={key++} className="my-1.5 space-y-1 pl-0.5">
          {listItems.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 text-[12.5px] sm:text-[13px] leading-[1.52] text-[#1D1D20]">
              <span className="font-semibold text-[#141414] tabular-nums shrink-0">{item.num}.</span>
              <span>{renderInlineFormatting(item.content)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Bullet list block
    if (/^[-*•]\s+/.test(trimmed)) {
      const bulletItems: string[] = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(/^[-*•]\s+(.*)$/);
        if (!m) break;
        bulletItems.push(m[1]);
        i++;
      }
      elements.push(
        <ul key={key++} className="my-1.5 space-y-1 pl-1">
          {bulletItems.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 text-[12.5px] sm:text-[13px] leading-[1.52] text-[#1D1D20]">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#4B5542] shrink-0" aria-hidden="true" />
              <span>{renderInlineFormatting(item)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Standard paragraph
    elements.push(
      <p key={key++} className="text-[12.5px] sm:text-[13px] leading-[1.55] text-[#1D1D20] my-1">
        {renderInlineFormatting(trimmed)}
      </p>
    );
    i++;
  }

  return <div className="select-text space-y-0.5 break-words">{elements}</div>;
};
