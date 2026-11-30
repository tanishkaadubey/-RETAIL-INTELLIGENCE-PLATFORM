import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Sanitize a label into lowercase snake_case for filenames.
 */
function slugifySegment(value) {
  return String(value || 'all')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'all';
}

/**
 * Format today's local date as YYYY-MM-DD.
 */
export function getExportDateStamp(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Build a meaningful, consistent export filename:
 * e.g. retail_dashboard_indore_2026-11-30.xlsx
 */
export function buildExportFilename(prefix, scopeLabel, extension) {
  const cleanPrefix = slugifySegment(prefix);
  const cleanScope = slugifySegment(scopeLabel);
  const stamp = getExportDateStamp();
  return `${cleanPrefix}_${cleanScope}_${stamp}.${extension}`;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value) {
  const str = value == null ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Export tabular data to UTF-8 CSV (with BOM so ₹ renders properly in Excel).
 */
export function exportToCsv({ filename, columns, rows }) {
  const headerLine = columns.map((col) => escapeCsvCell(col.label)).join(',');
  const dataLines = (rows || []).map((row) =>
    columns
      .map((col) => {
        const raw = typeof col.value === 'function' ? col.value(row) : row[col.key];
        return escapeCsvCell(raw);
      })
      .join(',')
  );

  const csvContent = `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename);
  return { filename };
}

/**
 * Export one or more sheets to an Excel (.xlsx) workbook.
 */
export function exportToExcel({ filename, sheets }) {
  const workbook = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const safeName = String(sheet.name || 'Sheet1')
      .replace(/[\\/?*[\]:]/g, ' ')
      .slice(0, 31);

    const headers = sheet.columns.map((col) => col.label);
    const body = (sheet.rows || []).map((row) =>
      sheet.columns.map((col) => {
        const raw = typeof col.value === 'function' ? col.value(row) : row[col.key];
        return raw == null ? '' : raw;
      })
    );

    const aoa = [headers, ...body];
    const worksheet = XLSX.utils.aoa_to_sheet(aoa);

    // Auto-size column widths based on header & content
    worksheet['!cols'] = sheet.columns.map((col, colIdx) => {
      let maxLen = String(col.label || '').length;
      for (let r = 0; r < Math.min(body.length, 250); r += 1) {
        const cellLen = String(body[r][colIdx] ?? '').length;
        if (cellLen > maxLen) maxLen = cellLen;
      }
      return { wch: Math.min(Math.max(maxLen + 4, 12), 48) };
    });

    XLSX.utils.book_append_sheet(workbook, worksheet, safeName);
  }

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename);
  return { filename };
}

/**
 * Render an SVG chart element inside a container ref to a crisp PNG data URL.
 */
async function captureSvgChartAsPng(containerEl) {
  if (!containerEl) return null;
  const svg = containerEl.querySelector('svg');
  if (!svg) return null;

  const rect = svg.getBoundingClientRect();
  const width = Math.max(Math.round(rect.width), 600);
  const height = Math.max(Math.round(rect.height), 260);

  const cloned = svg.cloneNode(true);
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('width', String(width));
  cloned.setAttribute('height', String(height));

  const svgText = new XMLSerializer().serializeToString(cloned);
  const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    return {
      dataUrl: canvas.toDataURL('image/png'),
      aspectRatio: height / width,
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Generate and download a structured PDF report with metadata, optional KPIs,
 * captured charts, and repeated-header tables.
 *
 * Note: Replaces ₹ with "Rs. " in jsPDF standard Helvetica font so currency
 * never renders as garbled glyphs in built-in PDF fonts.
 */
function sanitizePdfText(value) {
  if (value == null) return '';
  return String(value).replace(/₹/g, 'INR ');
}

export async function exportToPdf({
  filename,
  title,
  subtitle = '',
  metadata = [],
  kpis = [],
  charts = [],
  sections = [],
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Header Banner
  doc.setFillColor(37, 99, 235); // Electric Blue #2563EB
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(sanitizePdfText(title), margin, 11);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(sanitizePdfText(subtitle), margin, 18);
  }

  let cursorY = 31;

  // Metadata Box
  if (metadata.length > 0) {
    doc.setFillColor(244, 246, 252);
    const metaRows = Math.ceil(metadata.length / 2);
    const boxHeight = metaRows * 7 + 6;
    doc.roundedRect(margin, cursorY, contentWidth, boxHeight, 2, 2, 'F');

    doc.setFontSize(8.5);
    metadata.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = margin + 4 + col * (contentWidth / 2);
      const y = cursorY + 6 + row * 7;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text(`${sanitizePdfText(item.label)}:`, x, y);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(item.value), x + 28, y);
    });

    cursorY += boxHeight + 6;
  }

  // KPI Summary Cards
  if (kpis.length > 0) {
    const gap = 3;
    const cardW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
    const cardH = 18;

    kpis.forEach((kpi, idx) => {
      const x = margin + idx * (cardW + gap);
      doc.setDrawColor(226, 232, 240);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(x, cursorY, cardW, cardH, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(sanitizePdfText(kpi.label).toUpperCase(), x + 3, cursorY + 6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(kpi.value), x + 3, cursorY + 13.5);
    });

    cursorY += cardH + 7;
  }

  // Embedded Charts
  for (const chart of charts) {
    const captured = await captureSvgChartAsPng(chart.ref?.current);
    if (!captured) continue;

    const imgWidth = contentWidth;
    const imgHeight = Math.min(imgWidth * captured.aspectRatio, 75);

    if (cursorY + imgHeight + 12 > pageHeight - 16) {
      doc.addPage();
      cursorY = 16;
    }

    if (chart.title) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(chart.title), margin, cursorY);
      cursorY += 4;
    }

    doc.addImage(captured.dataUrl, 'PNG', margin, cursorY, imgWidth, imgHeight);
    cursorY += imgHeight + 7;
  }

  // Table Sections
  for (const section of sections) {
    if (!section.rows || section.rows.length === 0) continue;

    if (cursorY + 24 > pageHeight - 16) {
      doc.addPage();
      cursorY = 16;
    }

    if (section.title) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(section.title), margin, cursorY);
      cursorY += 3;
    }

    const head = [section.columns.map((col) => sanitizePdfText(col.label))];
    const body = section.rows.map((row) =>
      section.columns.map((col) => {
        const raw = typeof col.value === 'function' ? col.value(row) : row[col.key];
        return sanitizePdfText(raw);
      })
    );

    autoTable(doc, {
      startY: cursorY,
      head,
      body,
      margin: { left: margin, right: margin },
      styles: {
        fontSize: 8.5,
        cellPadding: 2.5,
        textColor: [15, 23, 42],
        lineColor: [226, 232, 240],
        lineWidth: 0.1,
      },
      headStyles: {
        fillColor: [37, 99, 235],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
    });

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 8;
  }

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Retail Intelligence Platform · Generated ${getExportDateStamp()}`,
      margin,
      pageHeight - 8
    );
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth - margin,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  doc.save(filename);
  return { filename };
}

export function triggerPrintReport() {
  window.print();
}
