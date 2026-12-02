import { formatDateDisplay, formatINR, round2, todayISO } from './format.js';

const textEncoder = new TextEncoder();

// Standard IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const file of files) {
    const nameBytes = textEncoder.encode(file.name);
    const dataBytes =
      typeof file.content === 'string' ? textEncoder.encode(file.content) : file.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression: 0 (stored)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, endRecord], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(index) {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function sanitizeSheetName(name, fallback) {
  const cleaned = String(name || fallback)
    .replace(/[\\/*?:[\]]/g, ' ')
    .trim()
    .slice(0, 31);
  return cleaned || fallback;
}

function buildWorksheetXml(headers, rows) {
  const allRows = [headers, ...rows];
  const colWidths = headers.map((h, colIdx) => {
    let maxLen = String(h ?? '').length;
    for (const row of rows) {
      const len = String(row[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(42, Math.max(11, maxLen + 4));
  });

  const colsXml = colWidths
    .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const rowsXml = allRows
    .map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const isHeader = rIdx === 0;
      const cellsXml = row
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rowNum}`;
          const styleAttr = isHeader ? ' s="1"' : '';
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
          }
          const str = String(val ?? '');
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(
            str
          )}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

export function buildXlsxBlob(sheets) {
  const normalized = sheets.map((s, idx) => ({
    name: sanitizeSheetName(s.name, `Sheet${idx + 1}`),
    headers: s.headers || [],
    rows: s.rows || [],
  }));

  const contentTypesOverrides = normalized
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  const workbookSheets = normalized
    .map(
      (s, i) =>
        `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join('');

  const workbookRels = normalized
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');

  const files = [
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${contentTypesOverrides}
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${workbookSheets}</sheets>
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${workbookRels}
  <Relationship Id="rId${normalized.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/styles.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF064E3B"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`,
    },
    ...normalized.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      content: buildWorksheetXml(s.headers, s.rows),
    })),
  ];

  return createStoredZip(files);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getVisitPaymentModeLabel(visit) {
  const paid = Number(visit?.amount_paid) || 0;
  if (paid <= 0) return 'Unpaid';
  return visit?.payment_method || 'Cash';
}

const VISIT_HEADERS = [
  'Case No.',
  'Patient Name',
  'Mobile Number',
  'Visit Date',
  'Visit Type',
  'Reference',
  'Next Follow-up',
  'Consultation Fees (INR)',
  'Medicine Fees (INR)',
  'Total Fees (INR)',
  'Amount Paid (INR)',
  'Payment Mode',
  'Pending Amount (INR)',
  'Payment Status',
  'Notes',
];

function visitToExcelRow(v) {
  return [
    String(v.case_number || ''),
    String(v.patient_name || ''),
    String(v.mobile || ''),
    String(v.visit_date || ''),
    String(v.visit_type || ''),
    String(v.reference || ''),
    String(v.next_followup_date || ''),
    round2(v.consultation_fees),
    round2(v.medicine_fees),
    round2(v.total_fees),
    round2(v.amount_paid),
    getVisitPaymentModeLabel(v),
    round2(v.pending_amount),
    String(v.payment_status || ''),
    String(v.notes || ''),
  ];
}

export function downloadVisitsExcel(visits, filenamePrefix = 'atharva-patient-visits') {
  const rows = (visits || []).map(visitToExcelRow);
  const blob = buildXlsxBlob([
    {
      name: 'Patient Visits',
      headers: VISIT_HEADERS,
      rows,
    },
  ]);
  triggerDownload(blob, `${filenamePrefix}-${todayISO()}.xlsx`);
}

export function buildVisitsNotepadText(visits, options = {}) {
  const list = visits || [];
  const title = options.title || 'PATIENT VISIT & PAYMENT REGISTER';
  const lines = [
    '====================================================================',
    '               ATHARVA HOMOEOPATHY CLINIC - MORBI, GUJARAT          ',
    '           Dr. Kishan Vasaniya  |  Dr. Nandini Vasaniya             ',
    '====================================================================',
    `Report        : ${title}`,
    `Downloaded On : ${new Date().toLocaleString('en-IN')}`,
    `Total Records : ${list.length}`,
  ];

  const totalFees = round2(list.reduce((s, v) => s + (Number(v.total_fees) || 0), 0));
  const totalPaid = round2(list.reduce((s, v) => s + (Number(v.amount_paid) || 0), 0));
  const totalPending = round2(list.reduce((s, v) => s + (Number(v.pending_amount) || 0), 0));
  const cashPaid = round2(
    list
      .filter((v) => (v.payment_method || 'Cash') === 'Cash')
      .reduce((s, v) => s + (Number(v.amount_paid) || 0), 0)
  );
  const upiPaid = round2(
    list
      .filter((v) => v.payment_method === 'UPI')
      .reduce((s, v) => s + (Number(v.amount_paid) || 0), 0)
  );
  const mixedPaid = round2(totalPaid - cashPaid - upiPaid);

  lines.push(
    '--------------------------------------------------------------------',
    `Total Billed  : ${formatINR(totalFees)}`,
    `Total Paid    : ${formatINR(totalPaid)} (Cash: ${formatINR(cashPaid)} | UPI: ${formatINR(upiPaid)}${
      mixedPaid > 0 ? ` | Cash + UPI: ${formatINR(mixedPaid)}` : ''
    })`,
    `Total Pending : ${formatINR(totalPending)}`,
    '====================================================================',
    ''
  );

  if (list.length === 0) {
    lines.push('No patient visit records found.');
  } else {
    list.forEach((v, idx) => {
      lines.push(
        `[${idx + 1}] Case #${v.case_number} - ${v.patient_name}`,
        `    Mobile          : ${v.mobile}`,
        `    Visit Date      : ${formatDateDisplay(v.visit_date)} (${v.visit_type})`,
        `    Next Follow-up  : ${v.next_followup_date ? formatDateDisplay(v.next_followup_date) : 'Not set'}`,
        `    Consultation    : ${formatINR(v.consultation_fees)} | Medicine: ${formatINR(v.medicine_fees)} | Total: ${formatINR(v.total_fees)}`,
        `    Amount Paid     : ${formatINR(v.amount_paid)} (${getVisitPaymentModeLabel(v)})`,
        `    Pending Amount  : ${formatINR(v.pending_amount)} | Status: ${v.payment_status}`
      );
      if (v.reference) lines.push(`    Reference       : ${v.reference}`);
      if (v.notes) lines.push(`    Notes           : ${v.notes}`);
      lines.push('--------------------------------------------------------------------');
    });
  }

  return lines.join('\r\n');
}

export function downloadVisitsNotepad(visits, options = {}) {
  const filenamePrefix = options.filenamePrefix || 'atharva-patient-visits';
  const content = buildVisitsNotepadText(visits, options);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${filenamePrefix}-${todayISO()}.txt`);
}

export function downloadFullClinicExcel(backupData) {
  const visits = Array.isArray(backupData?.visits) ? backupData.visits : [];
  const payments = Array.isArray(backupData?.payments) ? backupData.payments : [];
  const expenses = Array.isArray(backupData?.expenses) ? backupData.expenses : [];

  const visitById = new Map(visits.map((v) => [v.id, v]));

  const paymentHeaders = [
    'Payment Date',
    'Case No.',
    'Patient Name',
    'Mobile Number',
    'Amount (INR)',
    'Payment Mode',
    'Note',
  ];
  const paymentRows = payments.map((p) => {
    const v = visitById.get(p.visit_id);
    return [
      String(p.payment_date || ''),
      String(v?.case_number || ''),
      String(v?.patient_name || ''),
      String(v?.mobile || ''),
      round2(p.amount),
      String(p.payment_method || 'Cash'),
      String(p.note || ''),
    ];
  });

  const expenseHeaders = ['Expense Date', 'Category', 'Description', 'Amount (INR)'];
  const expenseRows = expenses.map((e) => [
    String(e.expense_date || ''),
    String(e.category || ''),
    String(e.description || ''),
    round2(e.amount),
  ]);

  const blob = buildXlsxBlob([
    { name: 'Patient Visits', headers: VISIT_HEADERS, rows: visits.map(visitToExcelRow) },
    { name: 'Payments', headers: paymentHeaders, rows: paymentRows },
    { name: 'Expenses', headers: expenseHeaders, rows: expenseRows },
  ]);
  triggerDownload(blob, `atharva-clinic-report-${todayISO()}.xlsx`);
}

export function downloadFullClinicNotepad(backupData) {
  const visits = Array.isArray(backupData?.visits) ? backupData.visits : [];
  const payments = Array.isArray(backupData?.payments) ? backupData.payments : [];
  const expenses = Array.isArray(backupData?.expenses) ? backupData.expenses : [];

  const sections = [
    buildVisitsNotepadText(visits, { title: 'FULL CLINIC REPORT (VISITS, PAYMENTS & EXPENSES)' }),
  ];

  if (payments.length > 0) {
    const cashSum = round2(
      payments
        .filter((p) => (p.payment_method || 'Cash') === 'Cash')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0)
    );
    const upiSum = round2(
      payments
        .filter((p) => p.payment_method === 'UPI')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0)
    );
    sections.push(
      '',
      'PAYMENT TRANSACTIONS BY MODE',
      `Total Cash Received : ${formatINR(cashSum)}`,
      `Total UPI Received  : ${formatINR(upiSum)}`,
      '===================================================================='
    );
  }

  if (expenses.length > 0) {
    const totalExp = round2(expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0));
    sections.push(
      '',
      `CLINIC EXPENSES (${expenses.length} entries | Total: ${formatINR(totalExp)})`,
      '--------------------------------------------------------------------',
      ...expenses.map(
        (e, i) =>
          `[${i + 1}] ${formatDateDisplay(e.expense_date)} | ${e.category} | ${formatINR(e.amount)}${
            e.description ? ` | ${e.description}` : ''
          }`
      ),
      '===================================================================='
    );
  }

  const blob = new Blob([sections.join('\r\n')], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `atharva-clinic-report-${todayISO()}.txt`);
}
