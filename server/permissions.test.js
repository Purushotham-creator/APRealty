const test = require('node:test');
const assert = require('node:assert/strict');
const { getVisibleState, mergeUserState } = require('./permissions');

const current = {
  leads:[
    {id:'mine',ownerId:2,name:'Mine'},
    {id:'theirs',ownerId:3,name:'Private customer'}
  ],
  projects:[{id:'project-1',name:'Read-only project'}],
  feedback:[{id:'feedback-1'}]
};

test('employees only receive their leads and can view projects, not feedback', () => {
  assert.deepEqual(getVisibleState(current,{id:2,role:'employee'}), {
    leads:[{id:'mine',ownerId:2,name:'Mine'}],
    projects:current.projects,
    feedback:[]
  });
  assert.equal(getVisibleState(current,{id:1,role:'admin'}), current);
});

test('employee state updates assign new leads and cannot remove existing leads or alter projects', () => {
  const result = mergeUserState(current,{
    leads:[{id:'new',name:'New customer',ownerId:3}],
    projects:[{id:'tampered',name:'Tampered'}],
    feedback:[{id:'tampered'}]
  },{id:2,role:'employee'});

  assert.deepEqual(result.leads,[
    {id:'new',name:'New customer',ownerId:2},
    {id:'mine',ownerId:2,name:'Mine'},
    {id:'theirs',ownerId:3,name:'Private customer'}
  ]);
  assert.equal(result.projects,current.projects);
  assert.equal(result.feedback,current.feedback);
});

test('employee updates reject records owned by another user', () => {
  assert.throws(
    ()=>mergeUserState(current,{
      leads:[{id:'theirs',ownerId:2,name:'Changed'}],
      projects:[],
      feedback:[]
    },{id:2,role:'employee'}),
    {status:403}
  );
});
