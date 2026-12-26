import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openStore} from '../src/store.js';
import * as views from '../src/views.js';

test('public and authentication views render required controls and safe error states',()=>{
  assert.equal(views.icon('unknown'),views.icon('activity'));
  assert.match(views.landing(),/support@ahmershah\.dev/);assert.match(views.privacy(),/Synthetic-data demonstration/);
  assert.match(views.login('csrf',[{id:'patient',name:'Alex',role:'patient'}],true),/Choose your workspace/);
  assert.match(views.login('csrf',[],false,true,{version:'v2',site:'public-fixture'},'Invalid sign-in'),/Complete the verification/);
  assert.match(views.login('csrf',[],true,true,{version:'v3',site:'public-fixture'}),/Google reCAPTCHA/);
  assert.match(views.acceptInvite('csrf',null,'Invalid code'),/Accept your invitation/);
  const pending={email:'patient@example.invalid',created:Date.now(),expires:Date.now()+600000,attempts:0};
  assert.match(views.verifyEmail('csrf',pending,true),/A fresh code has been sent/);
  assert.match(views.verifyEmail('csrf',{...pending,attempts:5},false,'Invalid code'),/Too many incorrect attempts/);
  assert.match(views.verifyEmail('csrf',{...pending,expires:Date.now()-1}),/0:00/);
  const options={title:'Page',body:'<main>Page</main>',nonce:'nonce',publicUrl:'https://careplank.ahmershah.dev',assets:{css:'/style.css',js:'/script.js'}};
  assert.match(views.layout({...options,privatePage:true}),/noindex/);assert.match(views.layout({...options,structured:{name:'Careplank'},captchaWidget:{version:'v3'}}),/application\/ld\+json/);
  for(const status of [400,403,404,409])assert.match(views.errorPage(status,'<script>'),/&lt;script&gt;/);
  assert.equal(views.allowedPage('unknown','overview'),false);assert.equal(views.pageName('unknown'),'Consultation');
});

test('role-specific views show empty, populated, editable and denied capabilities',()=>{
  const s=openStore(':memory:');s.seed();const csrf='csrf';const user=id=>s.get('SELECT * FROM users WHERE id=?',id);const mutate=(id,action,data)=>s.mutate(user(id),action,{request_id:randomUUID(),...data});const url=path=>new URL(path,'http://127.0.0.1:3000');
  try{
    for(const id of ['patient','patient2','clinician','clinician2','caregiver','scheduler','records','admin'])assert.match(views.overview(s,user(id),csrf),/Hello,/);
    assert.match(views.providers(s,user('patient'),csrf,url('/app/providers?q=no-match')),/No providers found/);
    assert.match(views.providers(s,user('scheduler'),csrf,url('/app/providers?provider=maya')),/Appointment time/);
    s.run("DELETE FROM slots WHERE provider_id='elias'");assert.match(views.providers(s,user('patient'),csrf,url('/app/providers?provider=elias')),/No appointments available/);
    assert.match(views.appointments(s,user('patient2'),csrf),/No upcoming visits/);
    mutate('patient','waitlist',{id:'maya'});assert.match(views.appointments(s,user('patient'),csrf),/Leave waitlist/);
    const booked=mutate('patient','book',{id:'maya-6-9',mode:'In person',reason:'Synthetic room'});
    mutate('scheduler','assign-room',{id:booked,room:'northwood-a',version:'1'});assert.match(views.operations(s,user('scheduler'),csrf),/Change assigned room/);
    assert.match(views.operations(s,user('admin'),csrf),/Invite an account/);mutate('admin','suspend-account',{id:'patient2',days:1,reason:'Synthetic'});assert.match(views.operations(s,user('admin'),csrf),/Reinstate access/);
    assert.match(views.messages(s,user('clinician2'),csrf,url('/app/messages')),/No conversations/);
    assert.match(views.messages(s,user('patient'),csrf,url('/app/messages')),/Mark read/);mutate('patient','read',{id:'clinician'});assert.doesNotMatch(views.messages(s,user('patient'),csrf,url('/app/messages')),/Mark read/);
    assert.match(views.records(s,user('clinician'),csrf),/Save revision/);assert.match(views.records(s,user('caregiver'),csrf),/Annual wellness visit/);mutate('patient','revoke',{id:'grant-1'});assert.match(views.records(s,user('caregiver'),csrf),/No accessible records/);
    assert.match(views.tasks(s,user('patient2'),csrf),/No care tasks/);mutate('patient','task-toggle',{id:'task-1',version:1});assert.match(views.tasks(s,user('patient'),csrf),/Reopen/);
    assert.match(views.sharing(s,user('caregiver'),csrf),/Inactive/);assert.match(views.sharing(s,user('patient'),csrf),/Grant caregiver access/);
    assert.match(views.notifications(s,user('records'),csrf),/All caught up/);assert.match(views.notifications(s,user('patient'),csrf),/Mark all read/);
    assert.match(views.profile(s,user('patient'),csrf),/Export my data/);assert.doesNotMatch(views.profile(s,user('caregiver'),csrf),/Export my data/);
    assert.match(views.shell(user('patient'),csrf,'notifications','Content','Saved',101),/99\+/);
    assert.match(views.consultation(s,user('patient'),csrf,s.appointment('visit-1')),/Confirm readiness/);
    mutate('patient','join',{id:'visit-1'});mutate('clinician','end',{id:'visit-1'});assert.match(views.consultation(s,user('patient'),csrf,s.appointment('visit-1')),/This consultation has ended/);
    assert.match(views.audit(s,user('admin')),/invitation|appointment|suspend|book/);
  }finally{s.db.close();}
});

test('account, reminder and operational states stay scoped to the selected clinic',()=>{
  const store=openStore(':memory:');
  store.seed();
  const user=id=>store.get('SELECT * FROM users WHERE id=?',id);
  const csrf=randomUUID();
  try{
    assert.match(views.login(csrf,[],true,true,null,'',true),/Password updated/);
    assert.match(views.acceptInvite(csrf,null,'',true),/latest code/);
    assert.match(views.operations(store,{...user('admin'),clinic:'other'},csrf),/No managed accounts/);
    assert.match(views.operations(store,{...user('admin'),clinic:'other'},csrf),/No sharing grants/);
    store.run("UPDATE appointments SET mode='In person' WHERE id='visit-1'");
    assert.match(views.operations(store,user('scheduler'),csrf),/Assign a consultation room/);
    store.run("UPDATE grants SET revoked=1");
    assert.match(views.operations(store,user('admin'),csrf),/Inactive/);
    store.run("INSERT INTO notifications VALUES(?,?,?,?,?,?)",randomUUID(),'patient','other','test',new Date().toISOString(),new Date().toISOString());
    store.run("UPDATE notifications SET read_at=created");
    const alerts=views.notifications(store,user('patient'),csrf);
    assert.match(alerts,/Workspace update/);
    assert.doesNotMatch(alerts,/Mark all read/);
    store.run("INSERT INTO requests VALUES(?,?,?,?,?,?)",randomUUID(),"patient","Request","Details","Resolved",new Date().toISOString());
    assert.match(views.support(store,user('patient'),csrf),/Resolved/);
    assert.equal(views.escape(null),'');
  }finally{store.db.close()}
});

test("visit completion, message receipts and inactive consent states",()=>{
  const s=openStore(":memory:");
  try{
    s.seed();
    const user=id=>s.get("SELECT * FROM users WHERE id=?",id);
    const patient=user("patient"),doctor=user("clinician"),csrf=randomUUID();
    s.run("UPDATE providers SET color='unknown' WHERE user_id='clinician'");
    s.run("UPDATE slots SET starts=? WHERE id=(SELECT slot_id FROM appointments WHERE id='visit-1')",new Date(Date.now()-3600000).toISOString());
    assert.match(views.appointments(s,doctor,csrf),/Mark completed/);
    s.run("UPDATE appointments SET status='Completed' WHERE id='visit-1'");
    assert.match(views.appointments(s,patient,csrf),/Completed/);
    const url=new URL("http://localhost/app/messages?with=patient");
    s.mutate(patient,"book",{id:"nora-7-9",reason:"Additional care",mode:"Video",request_id:randomUUID()});
    const empty=views.messages(s,patient,csrf,new URL("http://localhost/app/messages?with=clinician3"));
    assert.match(empty,/Start the conversation/);
    assert.match(views.messages(s,doctor,csrf,url),/Sent/);
    s.run("UPDATE messages SET read_at=created");
    assert.match(views.messages(s,doctor,csrf,url),/Read/);
    assert.match(views.sharing(s,user("patient2"),csrf),/Care circle/);
    s.run("INSERT INTO requests VALUES(?,?,?,?,?,?)",randomUUID(),"patient","Request","Details","Open",new Date().toISOString());
    assert.match(views.support(s,patient,csrf),/Open/);
    assert.match(views.consultation(s,doctor,csrf,s.appointment("visit-1")),/Start call/);
  }finally{s.db.close()}
});
