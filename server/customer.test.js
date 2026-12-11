const test = require('node:test');
const assert = require('node:assert/strict');
const { getCustomerProjects, validateCustomerProfile } = require('./customer');

const plotProfile = {
  fullName:'Buyer One',
  contactNumber:'+91 9876543210',
  email:'buyer@example.com',
  requirement:'Plots',
  requirementDetails:{
    plotSize:'200 sq yd',
    location:'Nellore',
    budget:'₹20 lakh',
    visitTimeline:'Within 1 week'
  }
};

test('validates plot and forming-land customer requirements', () => {
  assert.equal(validateCustomerProfile(plotProfile).profile.requirement, 'Plots');
  assert.equal(validateCustomerProfile(plotProfile).profile.username, 'buyer@example.com');
  assert.equal(validateCustomerProfile({...plotProfile,username:'Buyer One'}).profile.username, 'buyer one');
  assert.ok(validateCustomerProfile({...plotProfile,requirementDetails:{...plotProfile.requirementDetails,plotSize:''}}).error);
  const landProfile = validateCustomerProfile({
    ...plotProfile,
    requirement:'Forming land',
    requirementDetails:{
      landSize:'2 acres',
      landType:'Padi',
      intendedUse:'Godown',
      location:'Nellore',
      budget:'₹1 crore',
      visitTimeline:'Later'
    }
  });
  assert.equal(landProfile.profile.requirementDetails.intendedUse, 'Godown');
});

test('customer project results require both matching project type and locality', () => {
  const projects = [
    {id:'plot-nearby',name:'Nellore Plots',type:'Residential',customerCategory:'Plots',location:'Nellore'},
    {id:'plot-far',name:'Sullurpet Plots',type:'Plots',location:'Sullurpet'},
    {id:'land-nearby',name:'Nellore Land',type:'Forming land',location:'Nellore'},
    {id:'private',name:'Private type',type:'Commercial',location:'Nellore'}
  ];
  assert.deepEqual(getCustomerProjects(projects,plotProfile).map(project=>project.id),['plot-nearby']);
  assert.equal(getCustomerProjects(projects,{
    ...plotProfile,
    requirement:'Forming land'
  }).length, 1);
  assert.equal(getCustomerProjects(projects,{
    ...plotProfile,
    requirementDetails:{...plotProfile.requirementDetails,location:'xy'}
  }).length, 0);
});

test('customer project summaries omit CRM-only project data', () => {
  const [project] = getCustomerProjects([{
    id:'plot-nearby',
    name:'Nellore Plots',
    type:'Plots',
    location:'Nellore',
    plots:[{plotNumber:'1'}],
    approvalNote:'Internal verification notes',
    approvalStatus:'Approved',
    approvalAuthority:'Local authority',
    media:[{id:'secret-media'}]
  }],plotProfile);
  assert.equal(project.approvalNote, undefined);
  assert.equal(project.approvalStatus, 'Approved');
  assert.equal(project.approvalAuthority, 'Local authority');
  assert.equal(project.plots, undefined);
  assert.equal(project.media, undefined);
});
