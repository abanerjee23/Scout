import { Fragment } from 'react';

// The policy source uses paragraphs, emphasis, lists and simple tables.
// Render that subset as React nodes; source text never becomes executable HTML.
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : <Fragment key={index}>{part}</Fragment>);
}
export default function PolicyText({ text }: { text: string }) {
  return <div className="w-policy-text">{text.split(/\n\s*\n/).map((block, index) => {
    const lines = block.trim().split('\n');
    if (lines.every(line => line.startsWith('|')) && lines.length > 2) {
      const cells = (line: string) => line.split('|').slice(1, -1).map(cell => cell.trim());
      return <div className="w-policy-table" key={index}><table><thead><tr>{cells(lines[0]).map((cell, i) => <th scope="col" key={i}>{inline(cell)}</th>)}</tr></thead><tbody>{lines.slice(2).map((line, i) => <tr key={i}>{cells(line).map((cell, j) => <td key={j}>{inline(cell)}</td>)}</tr>)}</tbody></table></div>;
    }
    if (lines.every(line => line.startsWith('- '))) return <ul key={index}>{lines.map((line, i) => <li key={i}>{inline(line.slice(2))}</li>)}</ul>;
    return <p key={index}>{inline(block)}</p>;
  })}</div>;
}
