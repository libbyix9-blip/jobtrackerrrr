import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseMessage,integrateMessages,integrateEvents} from '../gmail-parser.mjs';
import {mergeUpdates} from '../vault.mjs';
const mail=(id,subject,text,from='Recruiter <hiring@example.test>')=>({id,threadId:id,internalDate:String(Date.parse('2026-12-12T12:00:00Z')),payload:{mimeType:'text/plain',headers:[{name:'Subject',value:subject},{name:'From',value:from}],body:{data:Buffer.from(text).toString('base64url')}}});
const empty=()=>({applications:[],reviews:[],dismissed:[]});
test('wrapped rejection wording and role locations match the specific application across threads',()=>{
 const m=mail('decision','Following up on your recent application to Google','A Googler invited you to apply for the Global Threat Analyst - Sunnyvale, Boulder, New York or Reston role. We decided not to proceed with your application\nat this time.','Recruiter <hiring@google.com>');
 const current=empty();current.applications=[{id:'original',company:'Google',title:'Global Threat Analyst',status:'Applied',updatedAt:'2026-12-01',appliedAt:'2026-11-30',notes:'Keep notes',evidence:[]},{id:'other',company:'Google',title:'Security Engineer',status:'Applied',updatedAt:'2026-12-01',evidence:[]}];
 const result=integrateMessages(current,[m]).data;assert.equal(result.applications.length,2);assert.equal(result.applications[0].status,'Rejected');assert.equal(result.applications[0].appliedAt,'2026-11-30');assert.equal(result.applications[0].notes,'Keep notes');assert.equal(result.applications[1].status,'Applied');assert.equal(integrateMessages(result,[m]).added,0);
});
test('a referral decision extracts the bullet role without its location qualifier',()=>{
 const m=mail('referral-decision','Thank you for your interest in Meta!','You were submitted for the opportunity below:\n\n - Security Analyst Investigator (multiple locations)\n\nWe have decided not to move forward with the position(s) mentioned above.','Hiring <recruiting@meta.com>');
 const current=empty();current.applications=[{id:'original',company:'Meta',title:'Security Analyst Investigator',status:'Applied',updatedAt:'2026-12-01',evidence:[]}];
 assert.equal(integrateMessages(current,[m]).data.applications[0].status,'Rejected');
});
test('explicit rejection variants classify as decisions; conditional future rejection does not',()=>{
 for(const phrase of ['decided not to proceed','decided not to\nmove forward','will not be moving forward','won’t be proceeding','not selected'])assert.equal(parseMessage(mail('x','Application update','Thank you for your application. We '+phrase+' with your application.')).status,'Rejected');
 assert.equal(parseMessage(mail('x','Application confirmation','Thank you for applying. If we are not moving forward, we will let you know.')).status,'Applied');
});
test('HTML decision is read even when the plain part is only a long notification footer',()=>{
 const m=mail('html','Your application to Analyst at Example','');m.payload.mimeType='multipart/alternative';m.payload.parts=[{mimeType:'text/plain',body:{data:Buffer.from('Your update. This email was intended for a candidate. Learn more about notification emails.').toString('base64url')}},{mimeType:'text/html',body:{data:Buffer.from('<p>Thank you for applying. We will not be moving forward with your application.</p>').toString('base64url')}}];delete m.payload.body;
 const event=parseMessage(m);assert.equal(event.company,'Example');assert.equal(event.title,'Analyst');assert.equal(event.status,'Rejected');
});
test('specific role extraction excludes employer greetings and supports filled-role notices',()=>{
 assert.equal(parseMessage(mail('x','Update from Example','Thank you for your interest in Example and for applying to the Legal Specialist, Law Enforcement role. We won’t be proceeding with your application.')).title,'Legal Specialist, Law Enforcement');
 assert.equal(parseMessage(mail('x','Application update','Thank you for taking the time to apply for the Trust & Safety Specialist — Content Moderation opportunity with ModSquad. We will not be moving forward.')).title,'Trust & Safety Specialist — Content Moderation');
});
test('manual statuses, newer decisions, duplicate matches and original dates remain protected',()=>{
 const event=parseMessage(mail('x','Thank you for applying to Analyst at Example','We decided not to proceed.'));
 const base={id:'original',company:'Example',title:'Analyst',status:'Interviewing',manualOverride:true,updatedAt:'2026-12-01',appliedAt:'2026-11-01',evidence:[]};
 const current={...empty(),applications:[base]};const first=integrateEvents(current,[event]).data;assert.equal(first.applications[0].status,'Interviewing');assert.equal(first.reviews[0].applicationId,'original');assert.equal(integrateEvents(first,[event]).data.reviews.length,1);
 const newer={...empty(),applications:[{...base,manualOverride:false,status:'Offer',updatedAt:'2026-12-15'}]};assert.equal(integrateEvents(newer,[event]).data.applications[0].status,'Offer');
 const ambiguous={...empty(),applications:[{...base,manualOverride:false},{...base,id:'second',manualOverride:false}]};const result=integrateEvents(ambiguous,[event]).data;assert.equal(result.applications.length,2);assert.equal(result.reviews.length,1);assert.ok(result.applications.every(a=>a.status==='Interviewing'));
});
test('previously misclassified messages and reviews can be repaired without duplicate applications',()=>{
 const m=mail('x','Thank you for applying to Analyst at Example','We decided not to proceed.');const event=parseMessage(m);
 const current={...empty(),applications:[{...event,status:'Applied',kind:'confirmation'}]};const result=integrateMessages(current,[m]).data;assert.equal(result.applications.length,1);assert.equal(result.applications[0].status,'Rejected');
 const review={...empty(),reviews:[{...event,kind:'outreach',status:'Recruiter Contact'}]};const promoted=integrateMessages(review,[m]).data;assert.equal(promoted.applications.length,1);assert.equal(promoted.reviews.length,0);
});
test('encrypted chat event deltas match browser IDs by evidence or role and preserve other data',()=>{
 const event=parseMessage(mail('x','Thank you for applying to Analyst at Example','We decided not to proceed.'));
 const current={...empty(),applications:[{id:'browser-id',company:'Example',title:'Analyst',status:'Applied',updatedAt:'2026-12-01',appliedAt:'2026-11-01',notes:'Keep',evidence:[]}],googleClientId:'preserved'};
 const merged=mergeUpdates(current,{applications:[],reviews:[],gmailEvents:[event]});assert.equal(merged.applications.length,1);assert.equal(merged.applications[0].id,'browser-id');assert.equal(merged.applications[0].status,'Rejected');assert.equal(merged.googleClientId,'preserved');assert.equal(merged.applications[0].notes,'Keep');assert.equal(merged.gmailEvents,undefined);
});
test('a later routine receipt cannot reopen a rejected application or hide its status date',()=>{
 const decision=parseMessage(mail('decision','Thank you for applying to Analyst at Example','We decided not to proceed.'));
 const receipt=mail('receipt','Thank you for applying to Analyst at Example','Your application was received.');receipt.internalDate=String(Date.parse('2026-12-14T12:00:00Z'));
 const current={...empty(),applications:[decision]};const result=integrateMessages(current,[receipt]).data;
 assert.equal(result.applications[0].status,'Rejected');assert.equal(result.applications[0].updatedAt,decision.updatedAt);
});
