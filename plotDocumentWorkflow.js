const STATUS_OPTIONS = ['Available', 'Reserved', 'Sold', 'Needs review'];

const columnAliases = {
  plotNumber: ['plot no', 'plot number', 'plot', 'site no', 'site number', 'unit no', 'unit number', 'flat no', 's no', 'serial no'],
  status: ['availability', 'plot status', 'booking status', 'status'],
  facing: ['road facing', 'facing', 'direction'],
  dimensions: ['dimensions', 'dimension', 'measurements', 'plot size', 'size'],
  areaSqFt: ['area sq ft', 'area sqft', 'sq ft', 'sqft', 'square feet', 'area'],
  areaSqYd: ['area sq yd', 'area sq yds', 'sq yd', 'sq yds', 'square yards'],
  areaSqM: ['area sq m', 'area sqm', 'sq m', 'sqm', 'square meters'],
  areaAnkanam: ['area ankanam', 'ankanams', 'ankanam'],
  phase: ['phase', 'block', 'sector'],
  isCorner: ['corner plot', 'corner'],
  price: ['price', 'amount', 'cost', 'rate']
};

function normalizeHeader(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function getColumnKey(value) {
  const header = normalizeHeader(value);
  for (const [key, aliases] of Object.entries(columnAliases)) {
    if (aliases.includes(header)) return key;
  }
  return '';
}

function parsePlotStatus(value) {
  const status = String(value || '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!status || /\b(not|un)\s+(available|vacant|booked|reserved|sold|registered)\b/.test(status) || /\bunavailable\b/.test(status)) {
    return 'Needs review';
  }
  const isAvailable = /\b(available|vacant|open|unbooked)\b/.test(status);
  const isReserved = /\b(booked|booking|reserved|hold|token)\b/.test(status);
  const isSold = /\b(sold|registered|registration complete)\b/.test(status);
  if ([isAvailable, isReserved, isSold].filter(Boolean).length > 1) return 'Needs review';
  if (isAvailable) return 'Available';
  if (isReserved) return 'Reserved';
  if (isSold) return 'Sold';
  return 'Needs review';
}

function parseNumber(value) {
  const cleaned = String(value || '').replace(/[₹,\s]/g, '').match(/-?\d+(?:\.\d+)?/);
  return cleaned ? Number(cleaned[0]) : null;
}

function normalizeFacing(value) {
  const facing = String(value || '').replace(/\s*\|+\s*$/, '').trim().toLowerCase().replace(/[.\s]+/g, '-');
  const directions = {
    n: 'North', north: 'North', s: 'South', south: 'South', e: 'East', east: 'East', w: 'West', west: 'West',
    ne: 'North-East', 'n-east': 'North-East', 'north-east': 'North-East',
    nw: 'North-West', 'n-west': 'North-West', 'north-west': 'North-West',
    se: 'South-East', 's-east': 'South-East', 'south-east': 'South-East',
    sw: 'South-West', 's-west': 'South-West', 'south-west': 'South-West'
  };
  return directions[facing] || String(value || '').trim();
}

function normalizeRecord(row, index) {
  const plotNumber = String(row.plotNumber ?? row.plot ?? '').trim();
  if (!plotNumber) return null;
  const areaUnit = row.areaUnit || (row.areaSqYd != null ? 'areaSqYd' : row.areaSqM != null ? 'areaSqM' : row.areaAnkanam != null ? 'areaAnkanam' : 'areaSqFt');
  const area = parseNumber(row.area ?? row[areaUnit]);
  const conversions = { areaSqFt: 1, areaSqYd: 9, areaSqM: 10.7639104167, areaAnkanam: 72 };
  const areaSqFt = area == null ? null : area * (conversions[areaUnit] || 1);
  const corner = String(row.isCorner ?? '').trim().toLowerCase();
  return {
    id: `document-row-${index}`,
    plotNumber,
    phase: String(row.phase || '').trim(),
    dimensions: String(row.dimensions || '').trim(),
    areaSqFt,
    facing: normalizeFacing(row.facing),
    isCorner: /^(yes|true|y|1|corner)$/i.test(corner),
    price: parseNumber(row.price) ?? '',
    status: parsePlotStatus(row.status)
  };
}

function recordsFromRows(rows, headers, startIndex = 0, areaUnit = 'areaSqFt') {
  const records = [];
  rows.forEach((values, rowIndex) => {
    if (!values.some(value => String(value || '').trim())) return;
    const row = {};
    Object.entries(headers).forEach(([key, columnIndex]) => {
      row[key] = values[columnIndex] ?? '';
    });
    row.areaUnit = areaUnit;
    const plot = normalizeRecord(row, startIndex + rowIndex);
    if (plot) records.push(plot);
  });
  return records;
}

function parseDelimitedRows(text, delimiter) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === delimiter && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell.trim());
      if (row.some(value => value)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }
  row.push(cell.trim());
  if (row.some(value => value)) rows.push(row);
  return rows;
}

function detectDelimiter(text) {
  const candidates = [',', '\t', ';', '|'];
  const lines = String(text).split(/\r?\n/).filter(line => line.trim()).slice(0, 20);
  let best = ',';
  let bestCount = -1;
  candidates.forEach(delimiter => {
    const count = lines.reduce((maximum, line) => {
      let separators = 0;
      let quoted = false;
      for (const character of line) {
        if (character === '"') quoted = !quoted;
        else if (character === delimiter && !quoted) separators += 1;
      }
      return Math.max(maximum, separators);
    }, 0);
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  });
  return best;
}

function findHeaderRow(rows) {
  for (let rowIndex = 0; rowIndex < Math.min(rows.length, 20); rowIndex += 1) {
    const headers = {};
    rows[rowIndex].forEach((value, columnIndex) => {
      const key = getColumnKey(value);
      if (key && headers[key] == null) headers[key] = columnIndex;
    });
    if (headers.plotNumber != null && (headers.status != null || headers.facing != null || headers.dimensions != null || headers.areaSqFt != null || headers.areaSqYd != null || headers.areaSqM != null || headers.areaAnkanam != null)) {
      const areaKey = ['areaSqFt', 'areaSqYd', 'areaSqM', 'areaAnkanam'].find(key => headers[key] != null);
      if (areaKey) headers.areaUnit = areaKey;
      return { headers, rowIndex };
    }
  }
  return null;
}

function parsePlotDelimitedText(text) {
  const rows = parseDelimitedRows(String(text || '').replace(/^\uFEFF/, ''), detectDelimiter(text));
  const header = findHeaderRow(rows);
  if (!header) throw new Error('Could not find a plot-number header and availability/details columns. Use a table with headers such as Plot No, Status, Facing, and Dimensions.');
  const { areaUnit = 'areaSqFt', ...headers } = header.headers;
  const records = recordsFromRows(rows.slice(header.rowIndex + 1), headers, header.rowIndex + 1, areaUnit);
  if (!records.length) throw new Error('No plot rows with plot numbers were found in this file.');
  return records;
}

function parsePlotJsonText(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error('This JSON file could not be read. Check its formatting and try again.');
  }
  const rows = Array.isArray(parsed) ? parsed : parsed?.plots || parsed?.data;
  if (!Array.isArray(rows)) throw new Error('JSON must contain a plots array or a data array.');
  const records = rows.map((row, index) => {
    const areaSqFt = row.areaSqFt ?? row['Area Sq Ft'] ?? row['Area (sq ft)'];
    const areaSqYd = row.areaSqYd ?? row['Area Sq Yd'];
    const areaSqM = row.areaSqM ?? row['Area Sq M'];
    const areaUnit = areaSqFt != null ? 'areaSqFt' : areaSqYd != null ? 'areaSqYd' : areaSqM != null ? 'areaSqM' : 'areaSqFt';
    return normalizeRecord({
      plotNumber: row.plotNumber ?? row.plotNumber?.value ?? row.plot_no ?? row.plot ?? row['Plot No'] ?? row['Plot Number'],
      phase: row.phase ?? row.block ?? row.Phase,
      dimensions: row.dimensions ?? row.dimension ?? row.size ?? row.Dimensions,
      area: areaSqFt ?? areaSqYd ?? areaSqM ?? row.area,
      areaUnit,
      facing: row.facing ?? row.direction ?? row.Facing,
      isCorner: row.isCorner ?? row.corner ?? row.Corner,
      price: row.price ?? row.amount ?? row.Price,
      status: row.status ?? row.availability ?? row.Status
    }, index);
  }).filter(Boolean);
  if (!records.length) throw new Error('No plot rows with plot numbers were found in this JSON file.');
  return records;
}

function parsePlotPdfPages(pages) {
  const records = [];
  let rowIndex = 0;
  for (const items of pages) {
    const lines = [];
    items.forEach(item => {
      const text = String(item.str || '').trim();
      if (!text) return;
      let line = lines.find(candidate => Math.abs(candidate.y - item.y) <= 2);
      if (!line) {
        line = { y: item.y, items: [] };
        lines.push(line);
      }
      line.items.push({ text, x: item.x });
    });
    lines.sort((first, second) => second.y - first.y);
    const headerIndex = lines.findIndex(line => {
      const keys = line.items.map(item => getColumnKey(item.text)).filter(Boolean);
      return keys.includes('plotNumber') && (keys.includes('status') || keys.includes('facing') || keys.includes('dimensions') || keys.includes('areaSqFt') || keys.includes('areaSqYd') || keys.includes('areaSqM') || keys.includes('areaAnkanam'));
    });
    if (headerIndex < 0) continue;
    const header = lines[headerIndex];
    const anchors = header.items
      .map(item => ({ key: getColumnKey(item.text), x: item.x, text: item.text }))
      .filter(item => item.key)
      .sort((first, second) => first.x - second.x);
    const headers = {};
    anchors.forEach(anchor => {
      if (headers[anchor.key] == null) headers[anchor.key] = anchor.x;
    });
    const columns = Object.entries(headers).map(([key, x]) => ({ key, x })).sort((first, second) => first.x - second.x);
    const tableRows = [];
    lines.slice(headerIndex + 1).forEach(line => {
      const cells = Object.fromEntries(columns.map(column => [column.key, '']));
      line.items.forEach(item => {
        let nearest = 0;
        columns.forEach((column, index) => {
          if (Math.abs(column.x - item.x) < Math.abs(columns[nearest].x - item.x)) nearest = index;
        });
        const key = columns[nearest].key;
        cells[key] = `${cells[key]} ${item.text}`.trim();
      });
      if (cells.plotNumber) tableRows.push(cells);
    });
    const areaUnit = ['areaSqFt', 'areaSqYd', 'areaSqM', 'areaAnkanam'].find(key => headers[key] != null) || 'areaSqFt';
    const pageRecords = tableRows.map(row => normalizeRecord({ ...row, areaUnit }, rowIndex++)).filter(Boolean);
    records.push(...pageRecords);
  }
  if (!records.length) throw new Error('No selectable plot table text was found in this PDF. If it is a scanned document, export the plot table as CSV or Excel and upload that instead.');
  return records;
}

module.exports = {
  STATUS_OPTIONS,
  getColumnKey,
  parsePlotStatus,
  parsePlotDelimitedText,
  parsePlotJsonText,
  parsePlotPdfPages
};
