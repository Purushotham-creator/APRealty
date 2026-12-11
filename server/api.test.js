const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const session = require('express-session');
const { createApp } = require('./index');
const { hashPassword } = require('./auth');

test('API protects administrator routes and scopes employee data server-side', async t => {
  const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-realty-api-test-'));
  const users = [
    {id:'1',username:'owner',role:'admin',active:true,created_at:new Date(),password_hash:await hashPassword('admin-password-long')},
    {id:'2',username:'staff',role:'employee',active:true,created_at:new Date(),password_hash:await hashPassword('employee-password-long')},
    {id:'3',username:'buyer-name',role:'customer',active:true,created_at:new Date(),password_hash:await hashPassword('customer-password-long')}
  ];
  const customerProfile={
    user_id:'3',
    full_name:'Buyer One',
    contact_number:'+91 9876543210',
    username:'buyer-name',
    email:'buyer@example.com',
    requirement:'Plots',
    requirement_details:{plotSize:'200 sq yd',location:'Nellore',budget:'₹20 lakh',visitTimeline:'Within 1 week'}
  };
  const customerProfiles=[customerProfile];
  const database = {
    state:{
      leads:[
        {id:'lead-owned',ownerId:'2',name:'Employee customer'},
        {id:'lead-private',ownerId:'1',name:'Admin customer'}
      ],
      projects:[
        {id:'project-1',name:'Read-only project',type:'Residential',customerCategory:'Plots',location:'Nellore',approvalNote:'Internal data',plots:[{plotNumber:'A1'}]},
        {id:'project-2',name:'Other locality',type:'Plots',location:'Sullurpet'},
        {id:'project-3',name:'Other requirement',type:'Forming land',location:'Nellore'}
      ],
      feedback:[{id:'feedback-1',message:'Admin-only feedback'}]
    },
    version:0
  };
  const pool = {
    async query(sql, values = []) {
      const statement = sql.replace(/\s+/g,' ').toLowerCase();
      if (statement.includes('from customer_profiles where lower(email) = $1')) {
        return {rows:customerProfiles.filter(profile=>profile.email.toLowerCase()===values[0])};
      }
      if (statement.includes('from app_users u left join customer_profiles cp')) {
        return {rows:users.filter(user=>user.username===values[0]||(user.role==='customer'&&customerProfiles.some(profile=>profile.user_id===user.id&&profile.email===values[0])))};
      }
      if (statement.includes('from customer_profiles cp join app_users u')) {
        const profile=customerProfiles.find(item=>item.user_id===String(values[0]));
        return {rows:profile?[{...profile,username:users.find(user=>user.id===profile.user_id).username}]:[]};
      }
      if (statement.includes('from customer_profiles where user_id = $1')) {
        const profile=customerProfiles.find(item=>item.user_id===String(values[0]));
        return {rows:profile?[{requirement:profile.requirement,requirement_details:profile.requirement_details}]:[]};
      }
      if (statement.includes("select state->'projects' as projects from crm_state where id = 1")) {
        return {rows:[{projects:database.state.projects}]};
      }
      if (statement.includes('from app_users where id = $1')) {
        return {rows:users.filter(user=>user.id===String(values[0]))};
      }
      if (statement.includes('from crm_state where id = 1')) {
        return {rows:[{state:database.state,version:database.version,updated_at:new Date()}]};
      }
      if (statement === 'select 1') return {rows:[{'?column?':1}]};
      throw new Error(`Unexpected pool query in API test: ${statement}`);
    },
    async connect() {
      return {
        async query(sql, values = []) {
          const statement = sql.replace(/\s+/g,' ').toLowerCase();
          if (['begin','commit','rollback'].includes(statement) || statement.startsWith('select pg_advisory_xact_lock')) {
            return {rows:[]};
          }
          if (statement.startsWith('insert into app_users')) {
            const user={id:String(users.length+1),username:values[0],password_hash:values[1],role:'customer',active:true,created_at:new Date()};
            users.push(user);
            return {rows:[user]};
          }
          if (statement.startsWith('insert into customer_profiles')) {
            let profile=customerProfiles.find(item=>item.user_id===String(values[5]));
            if (!profile) {
              profile={user_id:String(values[5])};
              customerProfiles.push(profile);
            }
            Object.assign(profile,{
              full_name:values[0],
              contact_number:values[1],
              email:values[2],
              requirement:values[3],
              requirement_details:JSON.parse(values[4])
            });
            return {rows:[profile]};
          }
          if (statement.startsWith('update app_users set username = $1')) {
            const user=users.find(item=>item.id===String(values[1]));
            if (!user) return {rows:[]};
            user.username=values[0];
            return {rows:[{id:user.id,username:user.username}]};
          }
          if (statement.startsWith('update customer_profiles')) {
            const profile=customerProfiles.find(item=>item.user_id===String(values[5]));
            if (!profile) return {rows:[]};
            Object.assign(profile,{
              full_name:values[0],
              contact_number:values[1],
              email:values[2],
              requirement:values[3],
              requirement_details:JSON.parse(values[4])
            });
            return {rows:[profile]};
          }
          if (statement.includes('from crm_state where id = 1 for update')) {
            return {rows:[{state:database.state,version:database.version}]};
          }
          if (statement.startsWith('update crm_state')) {
            database.state=JSON.parse(values[0]);
            database.version+=1;
            return {rows:[{version:database.version,updated_at:new Date()}]};
          }
          throw new Error(`Unexpected client query in API test: ${statement}`);
        },
        release() {}
      };
    }
  };
  const app = createApp({
    pool,
    sessionSecret:'test-session-secret-long-enough-for-the-app',
    production:true,
    sessionStore:new session.MemoryStore(),
    mediaDirectory:tempDirectory
  });
  const server = app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(async()=>{
    await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    fs.rmSync(tempDirectory,{recursive:true,force:true});
  });
  const baseUrl=`http://127.0.0.1:${server.address().port}`;

  async function login(username,password,forwardedProto) {
    const headers={'Content-Type':'application/json'};
    if (forwardedProto) headers['X-Forwarded-Proto']=forwardedProto;
    const response=await fetch(`${baseUrl}/api/auth/login`,{
      method:'POST',
      headers,
      body:JSON.stringify({username,password})
    });
    assert.equal(response.status,200);
    const setCookie=response.headers.get('set-cookie');
    assert.ok(setCookie);
    assert.equal(/;\s*secure(?:;|$)/i.test(setCookie),forwardedProto==='https');
    return setCookie.split(';')[0];
  }

  const employeeCookie=await login('staff','employee-password-long');
  const userList=await fetch(`${baseUrl}/api/users`,{headers:{Cookie:employeeCookie}});
  assert.equal(userList.status,403);

  const visible=await fetch(`${baseUrl}/api/state`,{headers:{Cookie:employeeCookie}});
  const employeeState=await visible.json();
  assert.deepEqual(employeeState.state.leads.map(lead=>lead.id),['lead-owned']);
  assert.equal(employeeState.state.projects[0].name,'Read-only project');
  assert.deepEqual(employeeState.state.feedback,[]);

  const forbiddenWrite=await fetch(`${baseUrl}/api/state`,{
    method:'PUT',
    headers:{Cookie:employeeCookie,'Content-Type':'application/json'},
    body:JSON.stringify({
      version:0,
      state:{
        leads:[{id:'lead-private',ownerId:'2',name:'Tampered'}],
        projects:[],
        feedback:[]
      }
    })
  });
  assert.equal(forbiddenWrite.status,403);
  assert.equal(database.state.leads.find(lead=>lead.id==='lead-private').name,'Admin customer');

  const safeWrite=await fetch(`${baseUrl}/api/state`,{
    method:'PUT',
    headers:{Cookie:employeeCookie,'Content-Type':'application/json'},
    body:JSON.stringify({
      version:0,
      state:{
        leads:[{id:'lead-owned',ownerId:'1',name:'Updated customer'},{id:'lead-new',name:'New customer'}],
        projects:[{id:'project-tampered'}],
        feedback:[{id:'feedback-tampered'}]
      }
    })
  });
  assert.equal(safeWrite.status,200);
  assert.equal(database.state.leads.find(lead=>lead.id==='lead-owned').ownerId,'2');
  assert.equal(database.state.leads.find(lead=>lead.id==='lead-owned').name,'Updated customer');
  assert.equal(database.state.leads.find(lead=>lead.id==='lead-new').ownerId,'2');
  assert.equal(database.state.leads.find(lead=>lead.id==='lead-private').name,'Admin customer');
  assert.equal(database.state.projects[0].name,'Read-only project');
  assert.equal(database.state.feedback[0].message,'Admin-only feedback');

  const adminCookie=await login('owner','admin-password-long','https');
  const adminStateResponse=await fetch(`${baseUrl}/api/state`,{headers:{Cookie:adminCookie}});
  const adminState=await adminStateResponse.json();
  assert.equal(adminState.state.leads.length,3);
  assert.equal(adminState.state.feedback.length,1);

  const customerCookie=await login('buyer-name','customer-password-long');
  const customerProfileResponse=await fetch(`${baseUrl}/api/customer/profile`,{headers:{Cookie:customerCookie}});
  const ownProfile=await customerProfileResponse.json();
  assert.equal(customerProfileResponse.status,200);
  assert.equal(ownProfile.profile.email,'buyer@example.com');
  assert.equal(ownProfile.profile.username,'buyer-name');
  const customerProjectsResponse=await fetch(`${baseUrl}/api/customer/projects`,{headers:{Cookie:customerCookie}});
  const customerProjects=await customerProjectsResponse.json();
  assert.deepEqual(customerProjects.projects.map(project=>project.id),['project-1']);
  assert.equal(customerProjects.projects[0].approvalNote,undefined);
  assert.equal(customerProjects.projects[0].plots,undefined);

  for (const route of ['/api/state','/api/users','/api/media/00000000-0000-0000-0000-000000000000']) {
    const response=await fetch(`${baseUrl}${route}`,{headers:{Cookie:customerCookie}});
    assert.equal(response.status,403,`${route} should be inaccessible to customers`);
  }

  const duplicateRegistration=await fetch(`${baseUrl}/api/auth/register`,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({email:'buyer@example.com',password:'new-customer-password'})
  });
  assert.equal(duplicateRegistration.status,409);

  const registration=await fetch(`${baseUrl}/api/auth/register`,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({email:'new-buyer@example.com',password:'new-customer-password'})
  });
  const registered=await registration.json();
  assert.equal(registration.status,201);
  assert.equal(registered.user.username,'new-buyer@example.com');
  assert.equal(registration.headers.get('set-cookie'),null);
  const registrationCookie=await login('new-buyer@example.com','new-customer-password');
  const incompleteProfile=await fetch(`${baseUrl}/api/customer/profile`,{headers:{Cookie:registrationCookie}});
  assert.equal(incompleteProfile.status,404);
  const incompleteProjects=await fetch(`${baseUrl}/api/customer/projects`,{headers:{Cookie:registrationCookie}});
  assert.equal(incompleteProjects.status,404);

  const updatedProfile=await fetch(`${baseUrl}/api/customer/profile`,{
    method:'PUT',
    headers:{Cookie:registrationCookie,'Content-Type':'application/json'},
    body:JSON.stringify({
      fullName:'New Buyer',
      contactNumber:'+91 9988776655',
      username:'new-buyer',
      email:'new-buyer@example.com',
      requirement:'Plots',
      requirementDetails:{plotSize:'300 sq yd',location:'Nellore',budget:'₹25 lakh',visitTimeline:'Later'}
    })
  });
  assert.equal(updatedProfile.status,200);
  assert.equal((await updatedProfile.json()).profile.fullName,'New Buyer');
  const matchedProjects=await fetch(`${baseUrl}/api/customer/projects`,{headers:{Cookie:registrationCookie}});
  assert.deepEqual((await matchedProjects.json()).projects.map(project=>project.id),['project-1']);
});
