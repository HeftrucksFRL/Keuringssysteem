import {test} from "node:test";
import assert from "node:assert/strict";
import {applyWorkshopActivity,prepareWorkshopSave,workshopSaveSchema,workshopActivitySchema,type WorkshopState} from "../lib/workshop";
const employees=[{id:"mechanic",name:"Jelle",role:"mechanic" as const},{id:"driver",name:"Age",role:"driver" as const}];
const job={transportRequired:true,id:"one",number:"WB-0001",customer:"Klant",machine:"Machine",customerId:"customer",machineId:"machine",serial:"123",task:"Mast controleren. Hefkettingen smeren.",notes:"",employee:"mechanic",date:"2026-11-18",time:"08:00",duration:60,status:"Ingepland" as const,checks:[false,false,false] as [boolean,boolean,boolean],transport:null,requiredChecks:Array.from({length:10},(_,i)=>i===3),checkedPoints:Array(10).fill(false) as boolean[]};
const state:WorkshopState={employees,jobs:[job]};
const activity={requestId:"d3e82ffa-f8c2-41e1-9c8c-c4f07cb92398",jobId:"one",employeeId:"mechanic",action:"review" as const,text:""};
test("review is blocked until every planner-selected check is complete, including direct API calls",()=>{
 assert.throws(()=>applyWorkshopActivity(state,activity),/controlepunten/);
 const checked=job.checkedPoints.map((_,i)=>i===3);
 const next=applyWorkshopActivity(state,{...activity,checkedPoints:checked});
 assert.equal(next.jobs[0].status,"Werkbon-controle");assert.deepEqual(next.jobs[0].requiredChecks,job.requiredChecks);
 assert.equal(workshopSaveSchema.safeParse({version:1,state:next}).success,true);
 assert.throws(()=>applyWorkshopActivity(next,{...activity,requestId:"d3e82ffa-f8c2-41e1-9c8c-c4f07cb92399",action:"check",checkedPoints:Array(10).fill(false)}),/onvolledige/);
 assert.equal(workshopActivitySchema.safeParse({...activity,checkedPoints:[true]}).success,false);
});
test("only selected checks are required; the planner cannot release or archive incomplete work",()=>{
 for(const status of ["Werkbon-controle","Klaar voor transport","Afgerond"]){assert.equal(workshopSaveSchema.safeParse({version:0,state:{...state,jobs:[{...job,status,checks:[true,true,true]}]}}).success,false);}
 const checkedPoints=Array.from({length:10},(_,i)=>i===3);
 assert.equal(workshopSaveSchema.safeParse({version:0,state:{...state,jobs:[{...job,status:"Afgerond",checkedPoints}]}}).success,true);
 assert.equal(workshopSaveSchema.safeParse({version:0,state:{...state,jobs:[{...job,machineId:undefined}]}}).success,false);
});
test("archived jobs retain IDs, timestamps, updates and learned sentences and free planning slots",()=>{
 const done={...job,status:"Afgerond" as const,checkedPoints:Array(10).fill(true),actualMinutes:75};
 const next=prepareWorkshopSave({...state,jobs:[{...job,status:"Werkbon-controle",checkedPoints:Array(10).fill(true)}]},{...state,jobs:[done]},"2026-11-18T14:00:00.000Z");
 assert.equal(next.jobs[0].completedAt,"2026-11-18T14:00:00.000Z");assert.equal(next.jobs[0].machineId,"machine");assert.equal(next.jobs[0].customerId,"customer");assert.equal(next.jobs[0].actualMinutes,75);
 assert.deepEqual(next.taskSuggestions,["Mast controleren","Hefkettingen smeren"]);
 assert.equal(prepareWorkshopSave(next,next,"2026-11-19T14:00:00.000Z").jobs[0].completedAt,next.jobs[0].completedAt);
 assert.throws(()=>prepareWorkshopSave(next,{...next,jobs:[]}),/bewaard/);
 assert.throws(()=>applyWorkshopActivity(next,{...activity,action:"start"}),/afgerond/);
 assert.equal(workshopSaveSchema.safeParse({version:0,state:{...next,jobs:[...next.jobs,{...job,id:"two",number:"WB-0002"}]}}).success,true);
 const reopened=prepareWorkshopSave(next,{...next,jobs:[job]});assert.equal(reopened.jobs[0].completedAt,undefined);
});
test("all work orders resist deletion; cancellation preserves history, number and server audit",()=>{
 const learned=prepareWorkshopSave({employees,jobs:[]},state);
 assert.throws(()=>prepareWorkshopSave(learned,{employees,jobs:[]}),/bewaard/);
 assert.throws(()=>prepareWorkshopSave(learned,{...learned,jobs:[{...learned.jobs[0],status:'Geannuleerd'}]}),/reden/);
 const at='2026-11-25T11:00:00.000Z';
 const cancelled=prepareWorkshopSave(learned,{...learned,jobs:[{...learned.jobs[0],status:'Geannuleerd',task:'tampered',cancellationReason:'Dubbele bon',cancelledBy:'fake'}]},at,{canApprove:true,approvedBy:'Age'});
 assert.equal(cancelled.jobs[0].task,job.task);assert.equal(cancelled.jobs[0].cancelledBy,'Age');assert.equal(cancelled.jobs[0].cancelledAt,at);
 assert.equal(cancelled.jobs[0].status,'Geannuleerd');assert.ok(cancelled.transports?.[0].deletedAt);
 assert.equal(workshopSaveSchema.safeParse({version:1,state:cancelled}).success,true);
 assert.deepEqual(prepareWorkshopSave(cancelled,{...cancelled,jobs:[{...cancelled.jobs[0],status:'Nieuw'}]}).jobs,cancelled.jobs);
 assert.equal(cancelled.nextJobNumber,2);assert.deepEqual(cancelled.taskSuggestions,learned.taskSuggestions);
 assert.throws(()=>applyWorkshopActivity(cancelled,{...activity,action:'start'}),/afgerond/);
 assert.equal(filterWorkshopDocuments(cancelled.jobs,{status:'open'}).length,0);
 assert.equal(filterWorkshopDocuments(cancelled.jobs,{status:'cancelled'}).length,1);
});

test("mechanics can claim stock work once; scheduling skips occupied slots and rejects wrong job types or drivers",()=>{
 const stock={...job,id:"stock",number:"WB-0002",kind:"Voorraadtruck" as const,status:"Nieuw" as const,employee:"",date:"",estimatedMinutes:60};
 const original={employees,jobs:[job,stock]};
 const claim={...activity,jobId:"stock",action:"claim" as const};
 const next=applyWorkshopActivity(original,claim,"2026-11-18T07:00:00.000Z");
 assert.equal(next.jobs[1].employee,"mechanic");assert.equal(next.jobs[1].date,"2026-11-18");assert.equal(next.jobs[1].time,"09:00");assert.equal(next.jobs[1].status,"Mee bezig");assert.equal(workshopSaveSchema.safeParse({version:0,state:next}).success,true);
 assert.equal(applyWorkshopActivity(next,claim),next);
 assert.throws(()=>applyWorkshopActivity(next,{...claim,requestId:"d3e82ffa-f8c2-41e1-9c8c-c4f07cb92399"}),/niet meer/);
 assert.throws(()=>applyWorkshopActivity(original,{...claim,employeeId:"driver"}),/niet meer/);
 assert.throws(()=>applyWorkshopActivity({...original,jobs:[{...stock,kind:"Klantreparatie"}]},claim),/niet meer/);
});
import {filterWorkshopDocuments,workshopDocumentDate} from "../lib/workshop";
test("work order archive filters by Amsterdam closing date, month, year, status and invoice",()=>{
 const closed={...job,id:"closed",number:"WB-0002",status:"Afgerond" as const,completedAt:"2026-12-31T23:30:00.000Z",invoiceReference:"FACT-2027-01"};
 const open={...job,date:"2026-11-18"};
 assert.equal(workshopDocumentDate(closed),"2027-01-01");assert.equal(workshopDocumentDate(open),"2026-11-18");
 assert.deepEqual(filterWorkshopDocuments([open,closed],{year:"2027",month:"01",date:"2027-01-01",status:"completed",query:"fact-2027"}).map(j=>j.id),["closed"]);
 assert.deepEqual(filterWorkshopDocuments([open,closed],{year:"2026",month:"11",status:"open"}).map(j=>j.id),["one"]);
 assert.equal(filterWorkshopDocuments([open,closed],{status:"all"}).length,2);
 assert.equal(filterWorkshopDocuments([open,closed],{date:"2027-01-02"}).length,0);
});

test("stock sale requires office permission, same machine, buyer and invoice reference; preserves audit",()=>{
 const previous:WorkshopState={...state,jobs:[{...job,kind:'Voorraadtruck'}]};
 const sale={...job,kind:'Verkooptruck' as const,customerId:'buyer',customer:'Koper',stockInvoiced:true,stockInvoiceReference:'M-2026-123'};
 const next:WorkshopState={...state,jobs:[sale]};
 assert.throws(()=>prepareWorkshopSave(previous,next,undefined,{canApprove:false,approvedBy:'Monteur'}),/Alleen kantoor/);
 for(const change of [{stockInvoiceReference:''},{machineId:'other'},{customerId:'customer'},{kind:'Voorraadtruck' as const}]){
  assert.throws(()=>prepareWorkshopSave(previous,{...next,jobs:[{...sale,...change}]}),/koper/);
 }
 const saved=prepareWorkshopSave(previous,next,'2026-11-25T12:00:00.000Z');
 assert.equal(saved.jobs[0].stockSourceCustomerId,'customer');
 assert.equal(saved.jobs[0].stockTransferredAt,'2026-11-25T12:00:00.000Z');
 assert.equal(saved.jobs[0].machineId,'machine');
 assert.equal(workshopSaveSchema.safeParse({version:1,state:saved}).success,true);
 const edited=prepareWorkshopSave(saved,{...saved,jobs:[{...saved.jobs[0],stockInvoiced:false,stockInvoiceReference:''}]});
 assert.equal(edited.jobs[0].stockInvoiceReference,'M-2026-123');
 assert.equal(edited.jobs[0].stockInvoiced,true);
});

test('billing filters distinguish completed, ready to invoice, sent and paid without treating completion as invoicing',()=>{
 const completed={...job,status:'Afgerond' as const,completedAt:'2026-12-02T10:00:00Z'};
 const sent={...completed,id:'sent',number:'WB-0100',invoiceReference:'F-100',invoiceSentAt:'2026-12-02T11:00:00Z'};
 const paid={...sent,id:'paid',number:'WB-0101',invoicePaidAt:'2026-12-02T12:00:00Z'};
 const all=[completed,sent,paid];
 assert.deepEqual(filterWorkshopDocuments(all,{status:'toInvoice'}).map(j=>j.id),[completed.id]);
 assert.equal(filterWorkshopDocuments(all,{status:'invoiced'}).length,2);assert.equal(filterWorkshopDocuments(all,{status:'paid'}).length,1);
});

test('new invoice registration requires a completed order and a reference',()=>{
 assert.throws(()=>prepareWorkshopSave(state,{...state,jobs:[{...job,invoiceSentAt:'2026-12-02T10:00:00Z',invoiceReference:'F-1'}]}),/Sluit de werkbon/);
});
