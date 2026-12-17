import { memo } from 'react';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { columns, crossContamination, formatChartDate, referenceWidths, type ChartDocument } from '@/lib/allergen-chart/document';

import { formatSigningDate, type ChartVerification } from '@/lib/allergen-chart/signature';
import { SignatureInk } from './signature-ink';

type Category = ChartDocument['categories'][number];
type Editor = {
  category: (category: Category, index: number) => ReactNode;
  dish: (category: Category, dish: Category['dishes'][number], index: number) => ReactNode;
  cell: (dish: Category['dishes'][number], column: number) => ReactNode;
};

export const ChartTable = memo(function ChartTable({ chart, verified, editor }: {
  chart: ChartDocument;
  verified?: ChartVerification;
  editor?: Editor;
}) {
  return <div className={`allergen-document${editor ? ' allergen-document-edit' : ''}`}>
    <div className="allergen-logo"><Image unoptimized src="/allergen-chart/cocotte-original.png" alt="Cocotte" width={828} height={150} /></div>
    <table className="allergen-grid" aria-label="Cocotte Allergen Chart">
      <colgroup>{referenceWidths.map((width, index) => <col key={index} style={{ width: width / 760.32 * 100 + '%' }} />)}</colgroup>
      <thead><tr className="allergen-title"><th scope="col" className="allergen-sticky">Name Of Dish</th><th colSpan={14}>Allergen Chart</th></tr></thead>
      {chart.categories.map((category, categoryIndex) => <tbody key={category.id}>
        {editor && <tr className="allergen-edit-row"><td colSpan={15}>{editor.category(category, categoryIndex)}</td></tr>}
        <tr className="allergen-category">
          <th scope="rowgroup" className="allergen-sticky">{category.name}</th>
          {columns.map(column => <th key={column} scope="col">{column}</th>)}
        </tr>
        {category.dishes.map((dish, dishIndex) => (editor || !dish.archived) && <tr key={dish.id} className="allergen-dish">
          <th scope="row" className={`allergen-sticky${dish.underlined ? ' allergen-underlined' : ''}`}>
            {editor ? editor.dish(category, dish, dishIndex) : dish.name}
          </th>
          {dish.cells.map((cell, index) => <td key={columns[index]}
            className={cell.removable ? 'allergen-removable' : undefined}>
            {editor ? editor.cell(dish, index) : <>
              {cell.value}
              {!cell.value && <span className="sr-only">{cell.confirmedAbsent ? 'No identified allergen' : 'Unknown'}</span>}
              {cell.removable && <span className="sr-only"> · Can be removed</span>}
            </>}
          </td>)}
        </tr>)}
      </tbody>)}
    </table>
    <div className="allergen-cross">{crossContamination}</div>
    <div className="allergen-legend">
      <div className="allergen-index"><u>Index:</u></div>
      <div className="allergen-key">
        <div>M= May Contain</div>
        <div>C= Cross Contamination</div>
        <div><span className="allergen-removable" />Can Be removed</div>
      </div>
      <div className="allergen-signature">
        <div>Head Chef to Sign &amp; Date:</div>
        {verified?.signature && <SignatureInk className="allergen-published-signature" strokes={verified.signature}
          role="img" aria-label={`Handwritten signature of ${verified.name}`} />}
        {verified && <p>{verified.name} · <time dateTime={verified.publishedAt}>{formatSigningDate(verified.publishedAt)}</time></p>}
        {chart.chartDate && <p>Chart date · {formatChartDate(chart.chartDate)}</p>}
      </div>
    </div>
  </div>;
});
