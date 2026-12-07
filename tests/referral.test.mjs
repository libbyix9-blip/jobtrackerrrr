import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateApplication,toCSV} from '../validation.mjs';

test('referral details are optional, validated, and included in application exports',()=>{
 const base={company:'Example Co',title:'Analyst',status:'Applied',appliedAt:'2026-12-01'};
 assert.equal(validateApplication(base).referral,'');
 const application=validateApplication({...base,referral:'Jordan Lee'});
 assert.equal(application.referral,'Jordan Lee');
 assert.match(toCSV([application],['company','title','referral']),/Example Co.*Analyst.*Jordan Lee/);
 assert.throws(()=>validateApplication({...base,referral:'x'.repeat(201)}),/referral/);
});
