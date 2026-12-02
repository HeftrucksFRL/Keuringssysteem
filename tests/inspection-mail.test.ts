
import assert from 'node:assert/strict';
import test from 'node:test';
import {sendInspectionEmails} from '../lib/mailer';
import type {InspectionRecord} from '../lib/domain';

test('initial and resent inspection mails include every photo with the correct report',async()=>{
 const previousFetch=globalThis.fetch,previousKey=process.env.RESEND_API_KEY;
 process.env.RESEND_API_KEY='re_test_only';
 const messages:any[]=[];
 globalThis.fetch=async (_url,options)=>{messages.push(JSON.parse(String(options?.body)));return new Response(JSON.stringify({id:'test'}),{status:200,headers:{'Content-Type':'application/json'}});};
 try{
  const inspection={inspectionNumber:'TEST',sendPdfToCustomer:true} as InspectionRecord;
  const files={pdf:{filename:'rapport.pdf',content:Buffer.from('pdf')},word:{filename:'rapport.docx',content:Buffer.from('word')},photos:[{filename:'voorzijde.jpg',content:Buffer.from('foto1')},{filename:'typeplaatje.jpg',content:Buffer.from('foto2')}]};
  assert.deepEqual(await sendInspectionEmails(inspection,'klant@example.com','Test','Testbedrijf',files),{internal:'sent',customer:'sent'});
  assert.deepEqual(messages[0].attachments.map((a:any)=>a.filename),['rapport.docx','voorzijde.jpg','typeplaatje.jpg']);
  assert.deepEqual(messages[1].attachments.map((a:any)=>a.filename),['rapport.pdf','voorzijde.jpg','typeplaatje.jpg']);
  assert.equal(Buffer.from(messages[1].attachments[1].content,'base64').toString(),'foto1');
  await sendInspectionEmails(inspection,'klant@example.com','Test','Testbedrijf',files,{sendInternalMail:false});
  assert.equal(messages.length,3);assert.equal(messages[2].attachments.length,3);
  globalThis.fetch=async()=>new Response(JSON.stringify({name:'validation_error',message:'Bijlagen geweigerd'}),{status:422,headers:{'Content-Type':'application/json'}});
  const failed=await sendInspectionEmails(inspection,'klant@example.com','Test','Testbedrijf',files,{sendInternalMail:false});assert.equal(failed.customer,'failed');
 }finally{globalThis.fetch=previousFetch;if(previousKey===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=previousKey;}
});
