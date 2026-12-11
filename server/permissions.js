function getVisibleState(state, user) {
  if (user.role === 'admin') return state;
  return {
    leads:(state.leads || []).filter(lead=>String(lead.ownerId)===String(user.id)),
    projects:state.projects || [],
    feedback:[]
  };
}

function mergeEmployeeState(currentState, submittedState, userId) {
  const currentLeads = currentState.leads || [];
  const currentById = new Map(currentLeads.map(lead=>[String(lead.id),lead]));
  const ownLeadIds = new Set(currentLeads
    .filter(lead=>String(lead.ownerId)===String(userId))
    .map(lead=>String(lead.id)));
  const submittedById = new Map();

  for (const lead of submittedState.leads) {
    if (!lead || lead.id == null) {
      const error = new Error('Every customer record must have an ID.');
      error.status = 400;
      throw error;
    }
    const id = String(lead.id);
    if (submittedById.has(id)) {
      const error = new Error('Customer record IDs must be unique.');
      error.status = 400;
      throw error;
    }
    const existing = currentById.get(id);
    if (existing && String(existing.ownerId) !== String(userId)) {
      const error = new Error('You can only manage customer records assigned to your account.');
      error.status = 403;
      throw error;
    }
    submittedById.set(id, { ...lead, ownerId:userId });
  }

  const leads = currentLeads.map(lead => {
    if (String(lead.ownerId) !== String(userId)) return lead;
    return submittedById.get(String(lead.id)) || lead;
  });
  submittedById.forEach((lead,id)=>{
    if (!ownLeadIds.has(id)) leads.unshift(lead);
  });
  return {
    leads,
    projects:currentState.projects || [],
    feedback:currentState.feedback || []
  };
}

function mergeUserState(currentState, submittedState, user) {
  if (user.role === 'admin') {
    return {
      leads:submittedState.leads,
      projects:submittedState.projects,
      feedback:submittedState.feedback
    };
  }
  return mergeEmployeeState(currentState, submittedState, user.id);
}

module.exports = { getVisibleState, mergeEmployeeState, mergeUserState };
