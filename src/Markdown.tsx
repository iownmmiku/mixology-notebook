import type { ReactNode } from "react";

/**
 * A small Markdown renderer for chat replies. It builds React elements only
 * (no HTML injection) and covers what chat models usually send: headings,
 * paragraphs, lists, tables, quotes, code, bold, italics and https links.
 */
export function Markdown({ text }: { text: string }) {
  return <>{blocks(text.replace(/\r\n?/g, "\n"))}</>;
}

const listItem = /^\s*(?:[-*+•]|\d+[.)、])\s+/;
const orderedItem = /^\s*(\d+)[.)、]\s+/;
const tableDivider = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function cells(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function blocks(text: string): ReactNode[] {
  const lines = text.split("\n");
  const output: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const key = output.length;
    if (!line.trim()) {
      index++;
      continue;
    }
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      index++;
      while (index < lines.length && !/^\s*```/.test(lines[index])) code.push(lines[index++]);
      index++;
      output.push(<pre key={key}><code>{code.join("\n")}</code></pre>);
      continue;
    }
    const heading = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      output.push(<h4 key={key} className={`md-h${Math.min(heading[1].length, 3)}`}>{inline(heading[2])}</h4>);
      index++;
      continue;
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      output.push(<hr key={key} />);
      index++;
      continue;
    }
    if (line.includes("|") && tableDivider.test(lines[index + 1] ?? "")) {
      const head = cells(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) rows.push(cells(lines[index++]));
      output.push(
        <div className="md-table" key={key}>
          <table>
            <thead><tr>{head.map((cell, column) => <th key={column}>{inline(cell)}</th>)}</tr></thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>{head.map((_, column) => <td key={column}>{inline(row[column] ?? "")}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ""));
      output.push(<blockquote key={key}>{blocks(quote.join("\n"))}</blockquote>);
      continue;
    }
    if (listItem.test(line)) {
      const ordered = orderedItem.exec(line);
      const items: string[] = [];
      while (index < lines.length) {
        const current = lines[index];
        if (listItem.test(current) && !!orderedItem.test(current) === !!ordered) {
          items.push(current.replace(listItem, ""));
        } else if (current.trim() && /^\s{2,}/.test(current) && items.length) {
          // Indented continuation or nested bullet: keep it with the item above.
          items[items.length - 1] += `\n${current.trim().replace(listItem, "· ")}`;
        } else break;
        index++;
      }
      const children = items.map((item, itemIndex) => <li key={itemIndex}>{lineBreaks(item)}</li>);
      output.push(ordered
        ? <ol key={key} start={Number(ordered[1])}>{children}</ol>
        : <ul key={key}>{children}</ul>);
      continue;
    }
    const paragraph: string[] = [];
    while (
      index < lines.length && lines[index].trim() && !listItem.test(lines[index])
      && !/^\s*(?:#{1,6}\s|```|>)/.test(lines[index])
      && !(lines[index].includes("|") && tableDivider.test(lines[index + 1] ?? ""))
    ) paragraph.push(lines[index++]);
    output.push(<p key={key}>{lineBreaks(paragraph.join("\n"))}</p>);
  }
  return output;
}

function lineBreaks(text: string): ReactNode[] {
  return text.split("\n").flatMap((part, index) => (index ? [<br key={`br${index}`} />, ...inline(part, `l${index}`)] : inline(part, "l0")));
}

const inlinePattern = /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|(?<![\w*])\*[^*\s][^*\n]*\*(?!\w))/g;

function inline(text: string, prefix = "i"): ReactNode[] {
  return text.split(inlinePattern).filter(Boolean).map((part, index) => {
    const key = `${prefix}-${index}`;
    if (/^(\*\*|__).+\1$/.test(part)) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (/^`.+`$/.test(part)) return <code key={key}>{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) return <a key={key} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>;
    if (/^\*[^*].*\*$/.test(part)) return <em key={key}>{part.slice(1, -1)}</em>;
    return part;
  });
}
