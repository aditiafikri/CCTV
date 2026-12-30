import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb, RGB } from 'pdf-lib';
import { Response } from 'express';

export interface PdfCol {
  label: string;
  w: number;
  align?: 'left' | 'center' | 'right';
}

export interface PdfCellStyle {
  text: string;
  fillColor?: string;
  textColor?: string;
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
}

export type PdfCellInput = string | PdfCellStyle;

export interface TamPdfContext {
  doc: PDFDocument;
  res: Response;
  filename: string;
  fontRegular: PDFFont;
  fontBold: PDFFont;
  pageW: number;
  pageH: number;
  marginX: number;
  contentW: number;
  page: PDFPage;
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return rgb(r, g, b);
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 0, Number.isFinite(b) ? b : 0);
}

/**
 * Sanitasi karakter di luar WinAnsi agar StandardFonts Helvetica/pdf-lib
 * tidak pernah melempar error encoding saat export PDF.
 */
function safePdfText(raw: string): string {
  return String(raw ?? '')
    .replace(/\u2022/g, '-')
    .replace(/\u00b7/g, '|')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u2212/g, '-')
    .replace(/\u2260/g, '!=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2713|\u2714/g, 'OK')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function fitText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const clean = safePdfText(text).replace(/\s+/g, ' ').trim();
  if (!clean || maxWidth <= 2) return '';
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  const ellipsis = '...';
  const ellW = font.widthOfTextAtSize(ellipsis, size);
  if (ellW >= maxWidth) return '';
  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (font.widthOfTextAtSize(clean.slice(0, mid), size) + ellW <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return clean.slice(0, lo).trimEnd() + ellipsis;
}

function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = safePdfText(text);
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawAlignedText(
  page: PDFPage,
  text: string,
  opts: {
    x: number;
    topY: number;
    pageH: number;
    width: number;
    height: number;
    font: PDFFont;
    size: number;
    color: string;
    align?: 'left' | 'center' | 'right';
    ellipsis?: boolean;
  }
) {
  const display = opts.ellipsis
    ? fitText(text, opts.font, opts.size, opts.width)
    : safePdfText(text);
  if (!display) return;
  const textW = opts.font.widthOfTextAtSize(display, opts.size);
  let tx = opts.x;
  if (opts.align === 'center') tx = opts.x + (opts.width - textW) / 2;
  else if (opts.align === 'right') tx = opts.x + (opts.width - textW);
  const baselineFromTop = opts.topY + opts.height / 2 + opts.size * 0.34;
  page.drawText(display, {
    x: tx,
    y: opts.pageH - baselineFromTop,
    size: opts.size,
    font: opts.font,
    color: hexToRgb(opts.color),
  });
}

function fillRect(
  page: PDFPage,
  pageH: number,
  x: number,
  topY: number,
  w: number,
  h: number,
  colorHex: string,
  borderHex?: string,
  borderWidth = 0.5
) {
  page.drawRectangle({
    x,
    y: pageH - topY - h,
    width: w,
    height: h,
    color: hexToRgb(colorHex),
    ...(borderHex
      ? { borderColor: hexToRgb(borderHex), borderWidth }
      : {}),
  });
}

function strokeLine(
  page: PDFPage,
  pageH: number,
  x1: number,
  topY1: number,
  x2: number,
  topY2: number,
  colorHex: string,
  thickness = 0.4
) {
  page.drawLine({
    start: { x: x1, y: pageH - topY1 },
    end: { x: x2, y: pageH - topY2 },
    color: hexToRgb(colorHex),
    thickness,
  });
}

function addNewPage(ctx: TamPdfContext): PDFPage {
  ctx.page = ctx.doc.addPage([ctx.pageW, ctx.pageH]);
  return ctx.page;
}

export async function createTamPdf(
  res: Response,
  opts: { filename: string; layout?: 'portrait' | 'landscape'; margin?: number }
): Promise<TamPdfContext> {
  const layout = opts.layout || 'portrait';
  const marginX = opts.margin ?? (layout === 'landscape' ? 28 : 36);
  const pageW = layout === 'landscape' ? 841.89 : 595.28;
  const pageH = layout === 'landscape' ? 595.28 : 841.89;
  const contentW = pageW - marginX * 2;

  const doc = await PDFDocument.create();
  doc.setTitle(opts.filename);
  doc.setAuthor('PT. Tunas Antarnusa Muda (PO TAM)');

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([pageW, pageH]);

  return { doc, res, filename: opts.filename, fontRegular, fontBold, pageW, pageH, marginX, contentW, page };
}

export function drawTamLetterhead(
  ctx: TamPdfContext,
  opts: { title: string; subtitle: string; startY?: number }
): number {
  const { page, pageH, marginX, contentW, fontRegular, fontBold } = ctx;
  const y = opts.startY ?? 28;
  const bannerH = 54;

  fillRect(page, pageH, marginX, y, contentW, bannerH, '#2B1A11');
  fillRect(page, pageH, marginX, y + bannerH, contentW, 3.5, '#D4A44C');

  drawAlignedText(page, 'PT. TUNAS ANTARNUSA MUDA (PO TAM)', {
    x: marginX + 12,
    topY: y + 6,
    pageH,
    width: contentW - 24,
    height: 16,
    font: fontBold,
    size: 12,
    color: '#E6C174',
    align: 'center',
    ellipsis: true,
  });

  drawAlignedText(page, opts.title, {
    x: marginX + 12,
    topY: y + 23,
    pageH,
    width: contentW - 24,
    height: 14,
    font: fontBold,
    size: 9.5,
    color: '#FFFFFF',
    align: 'center',
    ellipsis: true,
  });

  drawAlignedText(page, opts.subtitle, {
    x: marginX + 12,
    topY: y + 38,
    pageH,
    width: contentW - 24,
    height: 12,
    font: fontRegular,
    size: 7.6,
    color: '#FAF2E0',
    align: 'center',
    ellipsis: true,
  });

  return y + bannerH + 14;
}

export function drawSectionTitle(ctx: TamPdfContext, title: string, y: number): number {
  const { page, pageH, marginX, contentW, fontBold } = ctx;
  fillRect(page, pageH, marginX, y + 1, 3, 11, '#9A6B3F');
  drawAlignedText(page, title, {
    x: marginX + 8,
    topY: y,
    pageH,
    width: contentW - 8,
    height: 13,
    font: fontBold,
    size: 8.6,
    color: '#2B1A11',
    align: 'left',
    ellipsis: true,
  });
  return y + 16;
}

export function drawInfoBox(
  ctx: TamPdfContext,
  opts: {
    y: number;
    title: string;
    lines: string[];
    bgColor?: string;
    accentColor?: string;
    borderColor?: string;
    fontSize?: number;
  }
): number {
  const { marginX, contentW, pageH, fontRegular, fontBold } = ctx;
  const fontSize = opts.fontSize ?? 7.4;
  const lineH = fontSize + 3.4;
  const innerW = contentW - 22;

  const wrappedAll = opts.lines.flatMap((line) => wrapLines(line, fontRegular, fontSize, innerW));
  const boxH = 22 + wrappedAll.length * lineH + 7;

  let y = opts.y;
  if (y + boxH > pageH - 38) {
    addNewPage(ctx);
    y = 30;
  }

  fillRect(ctx.page, pageH, marginX, y, contentW, boxH, opts.bgColor ?? '#FAF2E0', opts.borderColor ?? '#E0C484', 0.7);
  if (opts.accentColor) {
    fillRect(ctx.page, pageH, marginX, y, 4, boxH, opts.accentColor);
  }

  drawAlignedText(ctx.page, opts.title, {
    x: marginX + 12,
    topY: y + 5,
    pageH,
    width: innerW,
    height: 12,
    font: fontBold,
    size: 8,
    color: '#2B1A11',
    align: 'left',
    ellipsis: true,
  });

  let ly = y + 20;
  for (const line of wrappedAll) {
    drawAlignedText(ctx.page, line, {
      x: marginX + 12,
      topY: ly,
      pageH,
      width: innerW,
      height: lineH,
      font: fontRegular,
      size: fontSize,
      color: '#261B14',
      align: 'left',
    });
    ly += lineH;
  }

  return y + boxH + 10;
}

export function drawKpiStrip(
  ctx: TamPdfContext,
  y: number,
  kpis: { label: string; val: string; sub: string; accentHex: string }[]
): number {
  const { page, pageH, marginX, contentW, fontRegular, fontBold } = ctx;
  const gap = 6;
  const kw = (contentW - gap * (kpis.length - 1)) / kpis.length;
  const kh = 44;

  kpis.forEach((k, i) => {
    const kx = marginX + i * (kw + gap);
    fillRect(page, pageH, kx, y, kw, kh, '#FFFFFF', '#E6DDD2', 0.6);
    fillRect(page, pageH, kx, y, kw, 3, k.accentHex);
    drawAlignedText(page, k.label, {
      x: kx + 4,
      topY: y + 6,
      pageH,
      width: kw - 8,
      height: 10,
      font: fontBold,
      size: 6.1,
      color: '#7C6C5E',
      align: 'center',
      ellipsis: true,
    });
    drawAlignedText(page, k.val, {
      x: kx + 4,
      topY: y + 16,
      pageH,
      width: kw - 8,
      height: 15,
      font: fontBold,
      size: 13,
      color: '#2B1A11',
      align: 'center',
      ellipsis: true,
    });
    drawAlignedText(page, k.sub, {
      x: kx + 4,
      topY: y + 32,
      pageH,
      width: kw - 8,
      height: 9,
      font: fontRegular,
      size: 5.9,
      color: '#78716C',
      align: 'center',
      ellipsis: true,
    });
  });

  return y + kh + 12;
}

export function drawBorderedTable(
  ctx: TamPdfContext,
  opts: {
    y: number;
    columns: PdfCol[];
    rows: PdfCellInput[][];
    footerRow?: PdfCellInput[];
    rowH?: number;
    headerH?: number;
    fontSize?: number;
    headerFontSize?: number;
    emptyText?: string;
    bottomLimit?: number;
  }
): number {
  const { marginX, contentW, pageH, fontRegular, fontBold } = ctx;
  const rowH = opts.rowH ?? 16;
  const headerH = opts.headerH ?? 19;
  const fontSize = opts.fontSize ?? 6.8;
  const headerFontSize = opts.headerFontSize ?? 6.8;
  const bottomLimit = opts.bottomLimit ?? pageH - 36;

  // Normalisasi lebar kolom agar tepat sama dengan contentW
  const rawTotal = opts.columns.reduce((s, c) => s + c.w, 0) || 1;
  const cols = opts.columns.map((c) => ({ ...c, w: (c.w / rawTotal) * contentW }));
  const colXs: number[] = [];
  let cx = marginX;
  for (const c of cols) {
    colXs.push(cx);
    cx += c.w;
  }

  const drawVerticalLines = (topY: number, h: number, colorHex: string) => {
    for (let i = 1; i < cols.length; i++) {
      strokeLine(ctx.page, pageH, colXs[i], topY, colXs[i], topY + h, colorHex, 0.35);
    }
  };

  const drawHeader = (topY: number) => {
    fillRect(ctx.page, pageH, marginX, topY, contentW, headerH, '#2B1A11', '#2B1A11', 0.6);
    drawVerticalLines(topY, headerH, '#4E3120');
    cols.forEach((c, i) => {
      drawAlignedText(ctx.page, c.label, {
        x: colXs[i] + 2.5,
        topY,
        pageH,
        width: Math.max(4, c.w - 5),
        height: headerH,
        font: fontBold,
        size: headerFontSize,
        color: '#FAF2E0',
        align: c.align || 'left',
        ellipsis: true,
      });
    });
    return topY + headerH;
  };

  let y = opts.y;
  if (y + headerH + rowH > bottomLimit) {
    addNewPage(ctx);
    y = 28;
  }

  y = drawHeader(y);

  if (opts.rows.length === 0) {
    fillRect(ctx.page, pageH, marginX, y, contentW, rowH + 4, '#FFFFFF', '#D6CFC7', 0.5);
    drawAlignedText(ctx.page, opts.emptyText || 'Tidak ada data pada filter yang dipilih.', {
      x: marginX + 6,
      topY: y,
      pageH,
      width: contentW - 12,
      height: rowH + 4,
      font: fontRegular,
      size: fontSize,
      color: '#78716C',
      align: 'center',
      ellipsis: true,
    });
    return y + rowH + 4;
  }

  opts.rows.forEach((row, rIdx) => {
    if (y + rowH > bottomLimit) {
      addNewPage(ctx);
      y = drawHeader(28);
    }

    const baseFill = rIdx % 2 === 1 ? '#FAF7F2' : '#FFFFFF';
    fillRect(ctx.page, pageH, marginX, y, contentW, rowH, baseFill);

    row.forEach((cell, cIdx) => {
      if (typeof cell === 'object' && cell.fillColor) {
        fillRect(ctx.page, pageH, colXs[cIdx], y, cols[cIdx].w, rowH, cell.fillColor);
      }
    });

    ctx.page.drawRectangle({
      x: marginX,
      y: pageH - y - rowH,
      width: contentW,
      height: rowH,
      borderColor: hexToRgb('#D6CFC7'),
      borderWidth: 0.4,
    });
    drawVerticalLines(y, rowH, '#E6DDD2');

    row.forEach((cell, cIdx) => {
      const text = typeof cell === 'string' ? cell : cell.text;
      const textColor = typeof cell === 'object' && cell.textColor ? cell.textColor : '#1C1917';
      const bold = typeof cell === 'object' && cell.bold;
      const align = (typeof cell === 'object' && cell.align) || cols[cIdx].align || 'left';

      drawAlignedText(ctx.page, text, {
        x: colXs[cIdx] + 2.5,
        topY: y,
        pageH,
        width: Math.max(4, cols[cIdx].w - 5),
        height: rowH,
        font: bold ? fontBold : fontRegular,
        size: fontSize,
        color: textColor,
        align,
        ellipsis: true,
      });
    });

    y += rowH;
  });

  if (opts.footerRow) {
    const fH = rowH + 2;
    if (y + fH > bottomLimit) {
      addNewPage(ctx);
      y = 28;
    }
    fillRect(ctx.page, pageH, marginX, y, contentW, fH, '#2B1A11', '#2B1A11', 0.6);
    drawVerticalLines(y, fH, '#4E3120');

    opts.footerRow.forEach((cell, cIdx) => {
      const text = typeof cell === 'string' ? cell : cell.text;
      const textColor = typeof cell === 'object' && cell.textColor ? cell.textColor : '#E6C174';
      const align = (typeof cell === 'object' && cell.align) || cols[cIdx].align || 'left';
      if (!text) return;
      drawAlignedText(ctx.page, text, {
        x: colXs[cIdx] + 2.5,
        topY: y,
        pageH,
        width: Math.max(4, cols[cIdx].w - 5),
        height: fH,
        font: fontBold,
        size: fontSize + 0.2,
        color: textColor,
        align,
        ellipsis: true,
      });
    });
    y += fH;
  }

  return y;
}

export async function finalizeTamPdf(ctx: TamPdfContext): Promise<void> {
  const { doc, res, filename, marginX, contentW, pageH, fontRegular, fontBold } = ctx;
  const pages = doc.getPages();
  const total = pages.length;

  let printDate = '';
  try {
    printDate = new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    }).format(new Date());
  } catch {
    printDate = new Date().toISOString().slice(0, 16).replace('T', ' ');
  }

  pages.forEach((page, i) => {
    const fy = pageH - 22;
    strokeLine(page, pageH, marginX, fy - 4, marginX + contentW, fy - 4, '#E6DDD2', 0.5);
    drawAlignedText(page, `PT. Tunas Antarnusa Muda (PO TAM) | Sistem Monitoring CCTV Armada | Dicetak ${printDate} WIB`, {
      x: marginX,
      topY: fy - 1,
      pageH,
      width: contentW * 0.72,
      height: 10,
      font: fontRegular,
      size: 6.4,
      color: '#78716C',
      align: 'left',
      ellipsis: true,
    });
    drawAlignedText(page, `Halaman ${i + 1} dari ${total}`, {
      x: marginX + contentW * 0.72,
      topY: fy - 1,
      pageH,
      width: contentW * 0.28,
      height: 10,
      font: fontBold,
      size: 6.4,
      color: '#57534E',
      align: 'right',
    });
  });

  const pdfBytes = await doc.save();
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', String(pdfBytes.byteLength));
  res.send(Buffer.from(pdfBytes));
}
