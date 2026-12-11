const test = require('node:test');
const assert = require('node:assert/strict');
const { classifySourcePlotStatus, formatPlotFacing, sourcePlotStatuses, summarizeSourcePlotStatuses, getAvailableSourcePlots, getAvailableProjectPlots, summarizePlots, validatePlot, applyProjectApprovalDefaults, getProjectPlotPrice, summarizeProjectInventory, calculatePlotMeasurements, formatPlotMeasurements } = require('./projectWorkflow');
const anjaniSrikaramImport = require('./anjaniSrikaramLayout.json');

test('summarizePlots counts statuses, corner plots, and facing breakdowns', () => {
  const summary = summarizePlots([
    { status: 'Available', facing: 'East', isCorner: true },
    { status: 'Reserved', facing: 'East' },
    { status: 'Sold', facing: 'North' }
  ]);
  assert.deepEqual(summary, {
    total: 3,
    available: 1,
    reserved: 1,
    sold: 1,
    corners: 1,
    areaSqFt: 0,
    areaCount: 0,
    byFacing: { East: 2, North: 1 },
    byStatus: { Available: 1, Reserved: 1, Sold: 1 },
    byPhase: { Unassigned: 3 },
    byColor: {}
  });
});

test('validatePlot requires area and rejects duplicate plot numbers case-insensitively', () => {
  assert.equal(validatePlot({ plotNumber: 'A1', areaSqFt: 1200, status: 'Available' }), '');
  assert.equal(validatePlot({ plotNumber: 'A1', areaSqFt: '', status: 'Available' }), 'Enter a valid plot area or complete E, W, N, and S dimensions.');
  assert.equal(validatePlot(
    { plotNumber: 'a1', areaSqFt: 1200, status: 'Available' },
    [{ id: 'existing', plotNumber: 'A1' }]
  ), 'That plot number already exists in this project and phase.');
});

test('plot area conversions use average opposite sides and the requested unit ratios', () => {
  const measurements = calculatePlotMeasurements({ dimensions: "E: 33', W: 33', N: 60', S: 60'" });
  assert.equal(measurements.areaSqFt, 1980);
  assert.equal(measurements.squareYards, 220);
  assert.equal(measurements.ankanams, 27.5);
  assert.equal(measurements.guntas.toFixed(2), '1.82');
  assert.equal(formatPlotMeasurements({ dimensions: "E: 33', W: 33', N: 60', S: 60'" }), 'Area: 1,980 sq ft · 220 sq yd · 1.82 guntas · 27.5 ankanams');
  assert.equal(calculatePlotMeasurements({ dimensions: "E: 39'-6\", W: 39'-6\", N: 60', S: 60'" }).areaSqFt, 2370);
  assert.equal(calculatePlotMeasurements({ dimensions: "W: 33', N: 60', S: 60'" }), null);
});

test('manual plots can calculate square feet from complete dimensions', () => {
  assert.equal(validatePlot({
    plotNumber: 'A1',
    dimensions: 'E: 33, W: 33, N: 60, S: 60',
    areaSqFt: '',
    status: 'Available'
  }), '');
});

test('plot numbers are scoped to their phase', () => {
  const plot = { plotNumber: '01', areaSqFt: 1200, status: 'Available', phase: 'Phase-II' };
  assert.equal(validatePlot(plot, [{ id: 'phase-one', plotNumber: '01', phase: 'Phase-I' }]), '');
  assert.equal(validatePlot(plot, [{ id: 'same-phase', plotNumber: '01', phase: 'Phase-II' }]), 'That plot number already exists in this project and phase.');
});

test('imported layout plot entries use its three supported status categories', () => {
  const plot = { plotNumber: 'New-1', areaSqFt: 1200, status: 'Booked' };
  assert.equal(validatePlot(plot, [], '', sourcePlotStatuses), '');
  assert.equal(validatePlot({ ...plot, status: 'Reserved' }, [], '', sourcePlotStatuses), 'Choose Available, Booked for the plot status.');
  assert.equal(validatePlot({ ...plot, status: 'Registered' }, [], '', sourcePlotStatuses), 'Choose Available, Booked for the plot status.');
});

test('imported layout preserves source records and allows edits without calculated area', () => {
  const project = anjaniSrikaramImport;
  assert.equal(project.mapRecordCount, 683);
  assert.equal(project.plots.length, project.mapRecordCount);
  assert.equal(project.plots.filter(plot => calculatePlotMeasurements(plot)).length, 681);
  assert.ok(project.plots.every(plot => plot.sourceShapeId && plot.statusColor && plot.sourceTooltip));
  const irregularPlot = project.plots.find(plot => plot.areaSqFt == null);
  assert.ok(irregularPlot);
  assert.equal(validatePlot(irregularPlot, project.plots, irregularPlot.id), '');
  const summary = summarizePlots(project.plots);
  assert.equal(summary.total, 683);
  assert.equal(summary.areaCount, 639);
  assert.deepEqual(summary.byPhase, { 'Phase-II': 283, 'Phase-III': 155, 'Phase-I': 242, 'Needs review': 3 });
  assert.deepEqual(summarizeSourcePlotStatuses(project.plots), {
    Available: 177,
    Booked: 43,
    hidden: 463
  });
  const availablePlots = getAvailableSourcePlots(project.plots);
  assert.equal(availablePlots.length, 177);
  assert.ok(availablePlots.every(plot => classifySourcePlotStatus(plot.statusColor) === 'Available'));
});

test('Anjani project gets clear type and approval details while preserving later edits', () => {
  const project = applyProjectApprovalDefaults({
    id: anjaniSrikaramImport.id,
    websiteUrl: anjaniSrikaramImport.websiteUrl,
    type: anjaniSrikaramImport.type
  });
  assert.equal(project.type, 'Residential Plots');
  assert.equal(project.approvalStatus, 'NUDA Approved');
  assert.equal(project.approvalAuthority, 'Nellore Urban Development Authority (NUDA)');
  assert.match(project.approvalNote, /claims NUDA approval but also describes the layout as proposed/);

  const edited = applyProjectApprovalDefaults({
    ...project,
    type: 'Gated Community',
    approvalStatus: 'Pending',
    approvalAuthority: 'Local planning authority',
    approvalNote: ''
  });
  assert.equal(edited.type, 'Gated Community');
  assert.equal(edited.approvalStatus, 'Pending');
  assert.equal(edited.approvalAuthority, 'Local planning authority');
  assert.equal(edited.approvalNote, '');
});

test('Anjani plots use phase prices unless a plot-specific price overrides them', () => {
  const project = { id: anjaniSrikaramImport.id, websiteUrl: anjaniSrikaramImport.websiteUrl };
  assert.deepEqual(getProjectPlotPrice({ phase: 'Phase-I', price: '' }, project), { amount: 130000, source: 'phase' });
  assert.deepEqual(getProjectPlotPrice({ phase: 'Phase-II', price: null }, project), { amount: 120000, source: 'phase' });
  assert.deepEqual(getProjectPlotPrice({ phase: 'Phase-III', price: undefined }, project), { amount: 115000, source: 'phase' });
  assert.deepEqual(getProjectPlotPrice({ phase: 'Phase-I', price: 140000 }, project), { amount: 140000, source: 'plot' });
  assert.equal(getProjectPlotPrice({ phase: 'Needs review', price: '' }, project), null);
  assert.equal(getProjectPlotPrice({ phase: 'Phase-I', price: '' }, { id: 'another-project' }), null);
});

test('project inventory summary counts available facing, marked corners, and average available price', () => {
  const project = {
    ...anjaniSrikaramImport,
    plots: anjaniSrikaramImport.plots
  };
  const summary = summarizeProjectInventory(project);
  assert.equal(summary.totalPlots, 683);
  assert.equal(summary.availablePlots, 177);
  assert.deepEqual(summary.facingCounts, { East: 28, West: 149, South: 0, North: 0 });
  assert.equal(summary.cornerPlots, null);
  assert.equal(summary.pricedAvailablePlots, 176);
  assert.equal(summary.averagePrice.toFixed(2), '123210.23');
});

test('project inventory summary marks absent values as unavailable', () => {
  const noInventory = summarizeProjectInventory({ plots: [] });
  assert.deepEqual(noInventory, {
    totalPlots: null,
    availablePlots: null,
    facingCounts: null,
    cornerPlots: null,
    averagePrice: null,
    pricedAvailablePlots: 0
  });
  const noDetails = summarizeProjectInventory({ plots: [{ status: 'Available', facing: '', isCorner: false }] });
  assert.equal(noDetails.totalPlots, 1);
  assert.equal(noDetails.availablePlots, 1);
  assert.equal(noDetails.facingCounts, null);
  assert.equal(noDetails.cornerPlots, null);
  assert.equal(noDetails.averagePrice, null);
});

test('source plot status summary uses background fills rather than text color or tooltip wording', () => {
  assert.equal(classifySourcePlotStatus('#008000'), 'Available');
  assert.equal(classifySourcePlotStatus('#fff000'), 'Booked');
  assert.equal(classifySourcePlotStatus('#E32227'), 'Registered');
  assert.equal(classifySourcePlotStatus('#545AA7'), '');
  assert.deepEqual(summarizeSourcePlotStatuses([
    { status: 'Registered', statusColor: '#008000' },
    { status: 'Available', statusColor: '#FFF000' },
    { status: 'House Construction', statusColor: '#FF0000' },
    { status: 'Booked', statusColor: '#545AA7' }
  ]), { Available: 1, Booked: 1, hidden: 2 });
});

test('project inventory display includes only available plots for manual, document, and map imports', () => {
  const available = { id: 'available', status: 'Available' };
  const hidden = [{ id: 'booked', status: 'Reserved' }, { id: 'sold', status: 'Sold' }, { id: 'unknown', status: 'Needs review' }];
  assert.deepEqual(getAvailableProjectPlots({ plots: [available, ...hidden] }), [available]);
  assert.deepEqual(getAvailableProjectPlots({ plots: [
    { id: 'map-available', sourceShapeId: 'shape-1', statusColor: '#008000' },
    { id: 'map-booked', sourceShapeId: 'shape-2', statusColor: '#FFF000' },
    available
  ] }), [{ id: 'map-available', sourceShapeId: 'shape-1', statusColor: '#008000' }, available]);
});

test('imported plot facing is cleaned and shown as the road-facing direction', () => {
  const plot75 = anjaniSrikaramImport.plots.find(plot => plot.plotNumber.startsWith('75') && plot.phase === 'Phase-II');
  const plot93 = anjaniSrikaramImport.plots.find(plot => plot.plotNumber.startsWith('93') && plot.phase === 'Phase-II');
  assert.equal(formatPlotFacing(plot75.facing), 'West');
  assert.equal(formatPlotFacing(plot93.facing), 'East');
  assert.equal(formatPlotFacing('N.West |'), 'North-West');
});
