const plotStatuses = ['Available', 'Reserved', 'Sold'];
const plotFacings = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'];
const plotPhases = ['Phase-I', 'Phase-II', 'Phase-III', 'Needs review'];
const sourcePlotStatuses = ['Available', 'Booked'];
const sourcePlotStatusColors = { Available: '#008000', Booked: '#FFF000', Registered: '#FF0000' };
const anjaniProjectUrl = 'https://srearealestates.com/anjani-srikaram/';
const anjaniApprovalNote = 'The source website claims NUDA approval but also describes the layout as proposed. Verify official approval documents.';
const anjaniPhasePlotPrices = { 'Phase-I': 130000, 'Phase-II': 120000, 'Phase-III': 115000 };
const plotSideLabels = ['E', 'W', 'N', 'S'];

function getProjectPlotPrice(plot, project) {
  const savedPrice = Number(plot.price);
  if (plot.price !== '' && plot.price != null && Number.isFinite(savedPrice) && savedPrice >= 0) {
    return { amount: savedPrice, source: 'plot' };
  }
  const isAnjaniProject = project.id === 'P-ANJANI-SRIKARAM' || project.websiteUrl === anjaniProjectUrl;
  const phasePrice = isAnjaniProject ? anjaniPhasePlotPrices[plot.phase] : null;
  return phasePrice == null ? null : { amount: phasePrice, source: 'phase' };
}

function summarizeProjectInventory(project) {
  const plots = Array.isArray(project.plots) ? project.plots : [];
  const isImportedLayout = Boolean(project.mapRecordCount);
  const availablePlots = isImportedLayout
    ? getAvailableSourcePlots(plots)
    : plots.filter(plot => plot.status === 'Available');
  const hasAvailabilityData = isImportedLayout
    ? plots.some(plot => classifySourcePlotStatus(plot.statusColor))
    : plots.some(plot => String(plot.status || '').trim());
  const hasFacingData = availablePlots.length > 0 && availablePlots.every(plot => Boolean(formatPlotFacing(plot.facing)));
  const facingCounts = { East: 0, West: 0, South: 0, North: 0 };
  availablePlots.forEach(plot => {
    const facing = formatPlotFacing(plot.facing);
    if (Object.prototype.hasOwnProperty.call(facingCounts, facing)) facingCounts[facing] += 1;
  });
  const prices = availablePlots
    .map(plot => getProjectPlotPrice(plot, project))
    .filter(Boolean)
    .map(price => price.amount);
  const cornerPlots = availablePlots.filter(plot => plot.isCorner === true).length;
  return {
    totalPlots: plots.length || null,
    availablePlots: hasAvailabilityData ? availablePlots.length : null,
    facingCounts: hasFacingData ? facingCounts : null,
    cornerPlots: cornerPlots || null,
    averagePrice: prices.length ? prices.reduce((total, price) => total + price, 0) / prices.length : null,
    pricedAvailablePlots: prices.length
  };
}

function parsePlotDimensions(dimensions) {
  const sides = {};
  String(dimensions || '').split(',').forEach(item => {
    const match = item.match(/^\s*([ENWS])\s*:\s*(\d+(?:\.\d+)?)(.*)$/i);
    if (!match) return;
    let length = Number(match[2]);
    const suffix = match[3].trim();
    const feetAndInches = suffix.match(/^['′]\s*-\s*(\d+(?:\.\d+)?)/);
    if (feetAndInches) length += Number(feetAndInches[1]) / 12;
    else if (/^["”]/.test(suffix)) length /= 12;
    sides[match[1].toUpperCase()] = length;
  });
  return sides;
}

function calculatePlotMeasurements(plot) {
  const sides = parsePlotDimensions(plot.dimensions);
  const hasAllSides = plotSideLabels.every(side => Number.isFinite(sides[side]) && sides[side] > 0);
  const storedArea = Number(plot.areaSqFt);
  const areaSqFt = hasAllSides
    ? ((sides.E + sides.W) / 2) * ((sides.N + sides.S) / 2)
    : Number.isFinite(storedArea) && storedArea > 0 ? storedArea : 0;
  if (!areaSqFt) return null;
  return {
    areaSqFt,
    squareYards: areaSqFt / 9,
    guntas: areaSqFt / 1089,
    ankanams: areaSqFt / 72
  };
}

function formatPlotMeasurements(plot) {
  const measurements = calculatePlotMeasurements(plot);
  if (!measurements) return 'Area unavailable: enter valid E, W, N, and S dimensions.';
  const format = value => Number(value.toFixed(2)).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return `Area: ${format(measurements.areaSqFt)} sq ft · ${format(measurements.squareYards)} sq yd · ${format(measurements.guntas)} guntas · ${format(measurements.ankanams)} ankanams`;
}

function applyProjectApprovalDefaults(project) {
  if (project.id !== 'P-ANJANI-SRIKARAM' && project.websiteUrl !== anjaniProjectUrl) return project;
  const projectType = String(project.type || '');
  const hasOwn = key => Object.prototype.hasOwnProperty.call(project, key);
  return {
    ...project,
    type: !projectType || projectType.toLowerCase().includes('nuda layout') ? 'Residential Plots' : projectType,
    approvalStatus: hasOwn('approvalStatus') ? project.approvalStatus : 'NUDA Approved',
    approvalAuthority: hasOwn('approvalAuthority') ? project.approvalAuthority : 'Nellore Urban Development Authority (NUDA)',
    approvalNote: hasOwn('approvalNote') ? project.approvalNote : anjaniApprovalNote
  };
}

function formatPlotFacing(facing) {
  const cleaned = String(facing || '').replace(/\s*\|+\s*$/, '').trim();
  const direction = cleaned.toLowerCase().replace(/[\s.]+/g, '-');
  const directions = {
    north: 'North',
    south: 'South',
    east: 'East',
    west: 'West',
    'north-east': 'North-East',
    'north-west': 'North-West',
    'south-east': 'South-East',
    'south-west': 'South-West',
    'n-east': 'North-East',
    'n-west': 'North-West',
    's-east': 'South-East',
    's-west': 'South-West'
  };
  return directions[direction] || cleaned;
}

function classifySourcePlotStatus(backgroundColor) {
  const color = String(backgroundColor || '').trim().toUpperCase();
  if (color === sourcePlotStatusColors.Available) return 'Available';
  if (color === sourcePlotStatusColors.Booked) return 'Booked';
  if (color === sourcePlotStatusColors.Registered || color === '#E32227') return 'Registered';
  return '';
}

function summarizeSourcePlotStatuses(plots = []) {
  const summary = { Available: 0, Booked: 0, hidden: 0 };
  plots.forEach(plot => {
    const status = classifySourcePlotStatus(plot.statusColor);
    if (sourcePlotStatuses.includes(status)) summary[status] += 1;
    else summary.hidden += 1;
  });
  return summary;
}

function getAvailableSourcePlots(plots = []) {
  return plots.filter(plot => classifySourcePlotStatus(plot.statusColor) === 'Available');
}

function getAvailableProjectPlots(project) {
  const plots = Array.isArray(project?.plots) ? project.plots : [];
  return plots.filter(plot => plot.sourceShapeId
    ? classifySourcePlotStatus(plot.statusColor) === 'Available'
    : plot.status === 'Available');
}

function summarizePlots(plots = []) {
  const summary = {
    total: plots.length,
    available: 0,
    reserved: 0,
    sold: 0,
    corners: 0,
    areaSqFt: 0,
    areaCount: 0,
    byFacing: {},
    byStatus: {},
    byPhase: {},
    byColor: {}
  };
  plots.forEach(plot => {
    const rawStatus = String(plot.status || 'Not specified').trim() || 'Not specified';
    const status = rawStatus.toLowerCase();
    summary.byStatus[rawStatus] = (summary.byStatus[rawStatus] || 0) + 1;
    if (Object.prototype.hasOwnProperty.call(summary, status)) summary[status] += 1;
    if (plot.isCorner) summary.corners += 1;
    if (Number.isFinite(Number(plot.areaSqFt)) && Number(plot.areaSqFt) > 0) {
      summary.areaSqFt += Number(plot.areaSqFt);
      summary.areaCount += 1;
    }
    const facing = plot.facing || 'Unspecified';
    summary.byFacing[facing] = (summary.byFacing[facing] || 0) + 1;
    const phase = plot.phase || 'Unassigned';
    summary.byPhase[phase] = (summary.byPhase[phase] || 0) + 1;
    if (plot.statusColor) summary.byColor[plot.statusColor] = (summary.byColor[plot.statusColor] || 0) + 1;
  });
  return summary;
}

function validatePlot(plot, existingPlots = [], editingId = '', allowedStatuses = plotStatuses) {
  const plotNumber = String(plot.plotNumber || '').trim();
  if (!plotNumber) return 'Enter a plot number.';
  const duplicate = existingPlots.some(item => item.id !== editingId
    && String(item.plotNumber).toLowerCase() === plotNumber.toLowerCase()
    && String(item.phase || '') === String(plot.phase || ''));
  if (duplicate && !plot.sourceShapeId) {
    return 'That plot number already exists in this project and phase.';
  }
  const area = Number(plot.areaSqFt);
  if ((!Number.isFinite(area) || area <= 0) && !plot.sourceShapeId && !calculatePlotMeasurements({ ...plot, areaSqFt: null })) return 'Enter a valid plot area or complete E, W, N, and S dimensions.';
  if (!String(plot.status || '').trim()) return 'Enter a plot status.';
  if (!plot.sourceShapeId && !allowedStatuses.includes(plot.status)) return `Choose ${allowedStatuses.join(', ')} for the plot status.`;
  if (plot.facing && !plotFacings.includes(plot.facing) && !plot.sourceShapeId) return 'Choose a valid plot facing.';
  if (plot.price !== '' && plot.price !== undefined && (!Number.isFinite(Number(plot.price)) || Number(plot.price) < 0)) {
    return 'Enter a valid plot price.';
  }
  return '';
}

module.exports = { plotStatuses, plotFacings, plotPhases, sourcePlotStatuses, sourcePlotStatusColors, formatPlotFacing, classifySourcePlotStatus, summarizeSourcePlotStatuses, getAvailableSourcePlots, getAvailableProjectPlots, summarizePlots, validatePlot, applyProjectApprovalDefaults, getProjectPlotPrice, summarizeProjectInventory, parsePlotDimensions, calculatePlotMeasurements, formatPlotMeasurements };
