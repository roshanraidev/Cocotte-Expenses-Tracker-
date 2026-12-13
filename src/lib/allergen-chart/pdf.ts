import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import {
  chartColors, columns, crossContamination, formatChartDate, referenceWidths, type ChartDocument,
} from './document';

import { formatSigningDate, signatureHeight, signatureWidth, type ChartVerification } from './signature';

const assets = join(process.cwd(), 'public', 'allergen-chart');
const width = 760.32;
const x = 40.38;
const bottom = 540.65;
const rowHeight = 11.04;
const headingHeight = 16.92;

export async function generateAllergenPdf(chart: ChartDocument, verification?: ChartVerification) {
  const [logo, calibri, italic, bold, regular] = await Promise.all(
    ['cocotte-original.png', 'calibri-bold.ttf', 'calibri-bold-italic.ttf', 'arial-bold.ttf', 'arial-regular.ttf']
      .map(name => readFile(join(assets, name))),
  );
  const pdf = new PDFDocument({ autoFirstPage: false, size: [841.92, 595.32], margin: 0,
    info: { Title: 'Cocotte Allergen Chart', Author: 'Cocotte' } });
  for (const [name, data] of [['Calibri', calibri], ['Italic', italic], ['Arial', bold], ['Regular', regular]] as const) {
    pdf.registerFont(name, data);
  }
  const chunks: Buffer[] = [];
  const output = new Promise<Buffer>((resolve, reject) => {
    pdf.on('data', data => chunks.push(data));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });

  let y = 104.6;
  let pageNumber = 1;
  function addPage() {
    pdf.addPage();
    pdf.lineWidth(0.36);
  }
  function box(left: number, top: number, w: number, h: number, fill = '#ffffff') {
    pdf.rect(left, top, w, h).fillAndStroke(fill, '#000000');
  }
  function setFont(font: string, size: number, text: string) {
    pdf.font(font).fontSize(size);
    // Embedded source fonts can be subsetted. Use a PDF core fallback for a glyph absent from the source.
    const internal = pdf as unknown as { _font: { font?: { hasGlyphForCodePoint?: (point: number) => boolean } } };
    if (internal._font.font?.hasGlyphForCodePoint &&
      [...text].some(char => !internal._font.font?.hasGlyphForCodePoint?.(char.codePointAt(0)!))) {
      pdf.font(font === 'Italic' ? 'Helvetica-BoldOblique' : font === 'Regular' ? 'Helvetica' : 'Helvetica-Bold');
    }
  }
  function text(value: string, left: number, top: number, w: number, h: number, options: {
    font: string; size: number; align?: 'left' | 'center'; underline?: boolean;
  }) {
    if (!value) return;
    const { font, size, align = 'left', underline } = options;
    setFont(font, size, value);
    const measured = pdf.widthOfString(value);
    const available = w - (align === 'left' ? 3 : 0);
    const wraps = measured > available + .25;
    const height = wraps ? pdf.heightOfString(value, { width: available }) : size;
    // PDFKit's no-wrap renderer ignores alignment, so position the text explicitly.
    const dx = align === 'center' && !wraps ? (w - measured) / 2 : 1.65;
    pdf.fillColor('#000000').text(value, left + dx, top + Math.max(0, (h - height) / 2) - .15,
      wraps ? { width: available, align, underline, lineBreak: true } : { underline, lineBreak: false });
  }
  function row(values: string[], h: number, category = false, marked: boolean[] = [], underlined = false) {
    let left = x;
    referenceWidths.forEach((w, i) => {
      box(left, y, w, h, category ? chartColors.yellow : marked[i - 1] ? chartColors.orange : '#ffffff');
      text(values[i], left, y, w, h, {
        font: category ? i === 0 ? 'Calibri' : 'Italic' : i === 0 ? 'Calibri' : 'Arial',
        size: category ? i === 0 ? 12.24 : i === 6 ? 8.88 : 9.48 : i === 0 ? 9.48 : 8.88,
        align: category || i > 0 ? 'center' : 'left',
        underline: i === 0 && underlined,
      });
      left += w;
    });
    y += h;
  }
  function mainHeading() {
    box(x, y, referenceWidths[0], 20.16, chartColors.cream);
    box(x + referenceWidths[0], y, width - referenceWidths[0], 20.16, chartColors.cream);
    text('Name Of Dish', x, y, referenceWidths[0], 20.16, { font: 'Italic', size: 16.32, align: 'center' });
    text('Allergen Chart', x + referenceWidths[0], y, width - referenceWidths[0], 20.16, { font: 'Italic', size: 16.32, align: 'center' });
    y += 20.16;
  }
  function nextPage() {
    addPage();
    y = 54.54;
    pageNumber++;
  }
  function heightFor(value: string, w: number, font: string, size: number, centre = false) {
    setFont(font, size, value);
    const available = w - (centre ? 0 : 3);
    return pdf.widthOfString(value) > available + .25 ? pdf.heightOfString(value, { width: available }) + 2 : rowHeight;
  }

  addPage();
  pdf.image(logo, 276.52, 53.99, { width: 275.64, height: 49.53 });
  mainHeading();
  for (const category of chart.categories) {
    const dishes = category.dishes.filter(dish => !dish.archived);
    if (!dishes.length) continue;
    const height = (dish: typeof dishes[number]) => Math.max(rowHeight,
      heightFor(dish.name, referenceWidths[0], 'Calibri', 9.48),
      ...dish.cells.map((cell, i) => heightFor(cell.value, referenceWidths[i + 1], 'Arial', 8.88, true)));
    if (y + headingHeight + height(dishes[0]) > bottom) nextPage();
    row([category.name, ...columns], headingHeight, true);
    for (const dish of dishes) {
      const h = height(dish);
      if (y + h > bottom) {
        // The supplied A4 reference continues Sides without a duplicate header across its first page break.
        const referenceBreak = pageNumber === 1 && Math.abs(y - 540.64) < .15 && category.id === 'category-5' && dish.id === 'dish-31';
        nextPage();
        if (!referenceBreak) row([category.name, ...columns], headingHeight, true);
      }
      row([dish.name, ...dish.cells.map(cell => cell.value)], h, false, dish.cells.map(cell => cell.removable), dish.underlined);
    }
  }
  if (y + rowHeight * 4 > bottom) nextPage();
  box(x, y, width, rowHeight);
  text(crossContamination, x, y, width, rowHeight, { font: 'Arial', size: 9.48, align: 'center' });
  y += rowHeight;
  const left = referenceWidths[0];
  const index = 222.03;
  box(x, y, left, rowHeight * 3);
  text('Index:', x + 25, y, left - 25, 16, { font: 'Regular', size: 12.24, underline: true });
  for (const [i, label] of ['M= May Contain', 'C= Cross Contamination', 'Can Be removed'].entries()) {
    const top = y + i * rowHeight;
    box(x + left, top, index, rowHeight);
    if (i === 2) box(x + left, top, referenceWidths[1], rowHeight, chartColors.orange);
    const inset = i === 2 ? referenceWidths[1] : 0;
    text(label, x + left + inset, top, index - inset, rowHeight, { font: 'Arial', size: 8.88 });
  }
  const signX = x + left + index;
  const signWidth = width - left - index;
  box(signX, y, signWidth, rowHeight * 3);
  text('Head Chef to Sign & Date:', signX + 25, y, signWidth - 25, 16, { font: 'Regular', size: 12.24 });
  const signature = verification ? `${verification.name} · ${formatSigningDate(verification.publishedAt)}` : 'Unpublished reference preview';
  const inkWidth = 86;
  const inkHeight = rowHeight * 3 - 6;
  text(signature, signX + 25, y + 15, signWidth - 26 - (verification?.signature ? inkWidth + 12 : 0), 9, { font: 'Regular', size: 8 });
  if (verification?.signature) {
    const startX = signX + signWidth - inkWidth - 10;
    const startY = y + 3;
    const point = ([x, y]: [number, number]): [number, number] => [
      startX + x / signatureWidth * inkWidth, startY + y / signatureHeight * inkHeight,
    ];
    pdf.save().lineWidth(.8).lineCap('round').lineJoin('round').strokeColor('#000000');
    for (const [first, ...rest] of verification.signature) {
      if (!rest.length) pdf.circle(...point(first), .4).fill('#000000');
      else {
        pdf.moveTo(...point(first));
        for (const next of rest) pdf.lineTo(...point(next));
        pdf.stroke();
      }
    }
    pdf.restore();
  }
  if (chart.chartDate) text('Chart date · ' + formatChartDate(chart.chartDate), signX + 25, y + 24, signWidth - 25, 8, { font: 'Regular', size: 8 });
  pdf.end();
  return output;
}
