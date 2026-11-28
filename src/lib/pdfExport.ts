import { jsPDF } from 'jspdf';
import { parseSourceCitation } from './seedData';

export interface PdfExportPayload {
  title: string;
  question?: string;
  answer: string;
  subject?: string;
  course?: string;
  semester?: string;
  marksFormat?: string;
  sources?: string[];
}

function stripMarkdownForPdf(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,4}\s+/gm, '')
    .trim();
}

export function downloadAnswerAsPdf(payload: PdfExportPayload): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(20, 20, 20);
  const titleLines = doc.splitTextToSize(payload.title || 'Academic Study Note', maxWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 19 + 4;

  // Academic Metadata line
  const metaParts = [
    payload.course && payload.course !== 'All Courses' ? payload.course : null,
    payload.semester && payload.semester !== 'All Semesters' ? payload.semester : null,
    payload.subject && payload.subject !== 'General Academic' ? payload.subject : null,
    payload.marksFormat && payload.marksFormat !== 'Auto' ? payload.marksFormat : null,
  ].filter(Boolean);

  if (metaParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(95, 95, 100);
    doc.text(metaParts.join('  |  '), margin, y);
    y += 16;
  }

  doc.setDrawColor(215, 210, 185);
  doc.line(margin, y, pageWidth - margin, y);
  y += 16;

  // Question Block
  if (payload.question) {
    ensureSpace(36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(35, 35, 38);
    const qLines = doc.splitTextToSize(`Question: ${payload.question}`, maxWidth);
    doc.text(qLines, margin, y);
    y += qLines.length * 14 + 10;
  }

  // Structured Answer Lines
  const lines = payload.answer.replace(/\r\n/g, '\n').split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      y += 6;
      continue;
    }

    const isHeading = /^#{1,4}\s+/.test(line);
    const isCodeFence = line.trim().startsWith('```');
    if (isCodeFence) {
      y += 3;
      continue;
    }

    const cleanLine = stripMarkdownForPdf(line);
    if (isHeading) {
      ensureSpace(26);
      y += 4;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(20, 20, 20);
      const wrapped = doc.splitTextToSize(cleanLine, maxWidth);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 15 + 4;
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(35, 35, 38);
      const wrapped = doc.splitTextToSize(cleanLine, maxWidth);
      ensureSpace(wrapped.length * 14 + 4);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 14 + 2;
    }
  }

  if (payload.sources && payload.sources.length > 0) {
    const formattedSources = payload.sources.map((raw, idx) => {
      const parsed = parseSourceCitation(raw);
      if (parsed.sourceType === 'web') {
        return `${idx + 1}. ${parsed.title} (${parsed.siteName})${
          parsed.publishedDate ? ` [${parsed.publishedDate}]` : ''
        }${parsed.url ? ` — ${parsed.url}` : ''}`;
      }
      return `${idx + 1}. [College Doc] ${parsed.title}`;
    });
    ensureSpace(34);
    y += 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(60, 70, 52);
    doc.text('Sources:', margin, y);
    y += 13;
    doc.setFont('helvetica', 'normal');
    for (const line of formattedSources) {
      const wrapped = doc.splitTextToSize(line, maxWidth);
      ensureSpace(wrapped.length * 12 + 4);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 12 + 2;
    }
  }

  const slug = (payload.title || 'arobix-study-note')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  doc.save(`${slug || 'arobix-answer'}.pdf`);
}
