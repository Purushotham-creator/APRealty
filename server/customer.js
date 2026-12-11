const { validateEmail, validateUsername } = require('./auth');

const CUSTOMER_REQUIREMENTS = ['Plots', 'Forming land'];
const VISIT_TIMELINES = ['Immediately', 'Within 1 week', 'Within 1 month', 'Later'];
const LAND_TYPES = ['Padi', 'Semi-padi'];
const LAND_USES = ['Forming', 'Future layout plan', 'Factory construction', 'Godown', 'Other'];

function boundedText(value, label, maximum, required = true) {
  if (typeof value !== 'string') return required ? { error: `Enter ${label}.` } : { value: '' };
  const text = value.trim();
  if (required && !text) return { error: `Enter ${label}.` };
  if (text.length > maximum) return { error: `${label} must be ${maximum} characters or fewer.` };
  return { value: text };
}

function validateCustomerProfile(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Customer details are required.' };
  }

  const fullName = boundedText(input.fullName, 'your full name', 100);
  if (fullName.error) return fullName;
  if (fullName.value.length < 2) return { error: 'Full name must be at least 2 characters.' };

  const contactNumber = boundedText(input.contactNumber, 'a contact number', 24);
  if (contactNumber.error) return contactNumber;
  const digits = contactNumber.value.replace(/\D/g, '');
  if (!/^[+()\d\s.-]+$/.test(contactNumber.value) || digits.length < 7 || digits.length > 15) {
    return { error: 'Enter a valid contact number.' };
  }

  const emailResult = validateEmail(input.email);
  if (emailResult.error) return emailResult;
  const usernameValue = typeof input.username === 'string' && input.username.trim()
    ? input.username
    : emailResult.email;
  const usernameResult = usernameValue.includes('@')
    ? validateEmail(usernameValue)
    : validateUsername(usernameValue);
  if (usernameResult.error) return usernameResult;
  const username = usernameResult.email || usernameResult.username;

  if (!CUSTOMER_REQUIREMENTS.includes(input.requirement)) {
    return { error: 'Choose Plots or Forming land as your requirement.' };
  }
  const details = input.requirementDetails;
  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    return { error: 'Requirement details are required.' };
  }

  const location = boundedText(details.location, 'your preferred location', 120);
  if (location.error) return location;
  const budget = boundedText(details.budget, 'your budget', 80);
  if (budget.error) return budget;
  if (!VISIT_TIMELINES.includes(details.visitTimeline)) {
    return { error: 'Choose when you expect to visit.' };
  }

  let requirementDetails;
  if (input.requirement === 'Plots') {
    const plotSize = boundedText(details.plotSize, 'the plot size you need', 80);
    if (plotSize.error) return plotSize;
    requirementDetails = {
      plotSize:plotSize.value,
      location:location.value,
      budget:budget.value,
      visitTimeline:details.visitTimeline
    };
  } else {
    const landSize = boundedText(details.landSize, 'land size', 80, false);
    if (landSize.error) return landSize;
    if (!LAND_TYPES.includes(details.landType)) return { error: 'Choose a land type.' };
    if (!LAND_USES.includes(details.intendedUse)) return { error: 'Choose how you plan to use the land.' };
    const otherUse = boundedText(details.otherUse, 'your intended land use', 120, details.intendedUse === 'Other');
    if (otherUse.error) return otherUse;
    requirementDetails = {
      landSize:landSize.value,
      landType:details.landType,
      intendedUse:details.intendedUse,
      otherUse:otherUse.value,
      location:location.value,
      budget:budget.value,
      visitTimeline:details.visitTimeline
    };
  }

  return {
    profile:{
      fullName:fullName.value,
      contactNumber:contactNumber.value,
      username,
      email:emailResult.email,
      requirement:input.requirement,
      requirementDetails
    }
  };
}

function projectMatchesRequirement(project, requirement) {
  const type = String(project.customerCategory || project.type || '').toLowerCase();
  if (requirement === 'Plots') return /\bplots?\b/.test(type);
  if (requirement === 'Forming land') return /\bforming\s+land\b|\bpadi\b|agricultural\s+land/.test(type);
  return false;
}

function projectMatchesLocation(project, location) {
  const keywords = String(location || '').toLowerCase().split(/[^a-z0-9]+/)
    .filter(word => word.length >= 3 && !['near', 'around', 'district', 'state'].includes(word));
  const projectWords = `${project.location || ''} ${project.nearbyDevelopments || ''}`.toLowerCase()
    .split(/[^a-z0-9]+/).filter(Boolean);
  const locationWords = keywords.length
    ? keywords
    : String(location || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return locationWords.length > 0 && locationWords.some(keyword => projectWords.includes(keyword));
}

function getCustomerProjects(projects, profile) {
  return (Array.isArray(projects) ? projects : [])
    .filter(project => projectMatchesRequirement(project, profile.requirement)
      && projectMatchesLocation(project, profile.requirementDetails?.location))
    .map(project => ({
      id:project.id,
      name:project.name,
      type:project.type,
      customerCategory:project.customerCategory,
      status:project.status,
      location:project.location,
      description:project.description,
      facilities:project.facilities,
      nearbyDevelopments:project.nearbyDevelopments,
      approvalStatus:project.approvalStatus,
      approvalAuthority:project.approvalAuthority
    }));
}

module.exports = {
  CUSTOMER_REQUIREMENTS,
  LAND_TYPES,
  LAND_USES,
  VISIT_TIMELINES,
  getCustomerProjects,
  validateCustomerProfile
};
