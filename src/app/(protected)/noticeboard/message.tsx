import { Fragment } from 'react';

function inline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part.startsWith('*') && part.endsWith('*') && part.length > 2 ? <em key={index}>{part.slice(1, -1)}</em>
        : <Fragment key={index}>{part}</Fragment>);
}

export function NoticeMessage({ message }: { message: string }) {
  const blocks = message.trim().split(/\n{2,}/);
  return <div className="notice-message">{blocks.map((block, index) => {
    const lines = block.split('\n');
    return lines.every(line => line.startsWith('- '))
      ? <ul key={index}>{lines.map((line, i) => <li key={i}>{inline(line.slice(2))}</li>)}</ul>
      : <p key={index}>{lines.map((line, i) => <Fragment key={i}>{i > 0 && <br />}{inline(line)}</Fragment>)}</p>;
  })}</div>;
}
