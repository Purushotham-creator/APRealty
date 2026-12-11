const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parsePlotStatus,
  parsePlotDelimitedText,
  parsePlotJsonText,
  parsePlotPdfPages
} = require('./plotDocumentWorkflow');

test('CSV import reads quoted fields, plot details, and area units', () => {
  const plots = parsePlotDelimitedText([
    'Plot No,Phase,Dimensions,Area Sq Yd,Facing,Corner,Price,Status',
    'A-01,Phase I,"E: 30, W: 30, N: 40, S: 40",200,East,Yes,"₹1,20,000",Available',
    'A-02,Phase I,,180,West,No,110000,Booked'
  ].join('\n'));

  assert.equal(plots.length, 2);
  assert.equal(plots[0].plotNumber, 'A-01');
  assert.equal(plots[0].areaSqFt, 1800);
  assert.equal(plots[0].facing, 'East');
  assert.equal(plots[0].isCorner, true);
  assert.equal(plots[0].price, 120000);
  assert.equal(plots[0].status, 'Available');
  assert.equal(plots[1].status, 'Reserved');
});

test('tab-separated imports find headers after a title row and convert square metres', () => {
  const plots = parsePlotDelimitedText([
    'Current inventory',
    'Unit No\tAvailability\tDirection\tArea Sq M',
    'C-12\tVacant\tN.West\t100'
  ].join('\n'));

  assert.equal(plots.length, 1);
  assert.equal(plots[0].plotNumber, 'C-12');
  assert.equal(plots[0].status, 'Available');
  assert.equal(plots[0].facing, 'North-West');
  assert.ok(Math.abs(plots[0].areaSqFt - 1076.39104167) < 0.0001);
});

test('status parsing never treats unavailable or negated availability as available', () => {
  assert.equal(parsePlotStatus('Open for sale'), 'Available');
  assert.equal(parsePlotStatus('Not available'), 'Needs review');
  assert.equal(parsePlotStatus('Unavailable'), 'Needs review');
  assert.equal(parsePlotStatus('Reserved'), 'Reserved');
  assert.equal(parsePlotStatus('Not registered'), 'Needs review');
  assert.equal(parsePlotStatus('Available / Booked'), 'Needs review');
  assert.equal(parsePlotStatus(''), 'Needs review');
});

test('JSON import accepts common plot object aliases', () => {
  const plots = parsePlotJsonText(JSON.stringify({ plots: [
    { 'Plot No': 'B-10', Facing: 'South', 'Area Sq Ft': '1200', availability: 'Vacant' },
    { plot_no: 'B-11', status: 'Registered', areaSqYd: 100 },
    { plot: 'B-12', status: 'Available', areaSqFt: 900, areaSqYd: 200 }
  ] }));

  assert.equal(plots.length, 3);
  assert.equal(plots[0].plotNumber, 'B-10');
  assert.equal(plots[0].areaSqFt, 1200);
  assert.equal(plots[0].status, 'Available');
  assert.equal(plots[1].areaSqFt, 900);
  assert.equal(plots[1].status, 'Sold');
  assert.equal(plots[2].areaSqFt, 900);
});

test('PDF text items are aligned into columns and only explicit availability is classified available', () => {
  const plots = parsePlotPdfPages([[
    { str: 'Plot No', x: 20, y: 700 },
    { str: 'Facing', x: 120, y: 700 },
    { str: 'Status', x: 220, y: 700 },
    { str: '101', x: 20, y: 680 },
    { str: 'East', x: 120, y: 680 },
    { str: 'Available', x: 220, y: 680 },
    { str: '102', x: 20, y: 660 },
    { str: 'West', x: 120, y: 660 },
    { str: 'Booked', x: 220, y: 660 }
  ]]);

  assert.equal(plots.length, 2);
  assert.equal(plots[0].facing, 'East');
  assert.equal(plots[0].status, 'Available');
  assert.equal(plots[1].status, 'Reserved');
});

test('document import rejects files with no usable plot table', () => {
  assert.throws(() => parsePlotDelimitedText('This file has no plot data'), /Could not find a plot-number header/);
  assert.throws(() => parsePlotJsonText('{"customers": []}'), /plots array or a data array/);
  assert.throws(() => parsePlotPdfPages([[]]), /No selectable plot table text/);
});
