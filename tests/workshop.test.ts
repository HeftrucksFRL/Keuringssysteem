import { test } from "node:test";
import assert from "node:assert/strict";
import { workshopSaveSchema } from "../lib/workshop";

const employees:WorkshopState["employees"]=[{id:"mechanic",name:"Jelle",role:"mechanic"},{id:"driver",name:"Age",role:"driver"}];
const job={id:"one",number:"WB-0001",customer:"Klant",machine:"Machine",serial:"123",task:"Onderhoud",notes:"",employee:"mechanic",date:"2026-11-12",time:"08:00",duration:120,status:"Ingepland",checks:[false,false,false],transport:null};
const parse=(jobs: unknown[])=>workshopSaveSchema.safeParse({version:0,state:{employees,jobs}});
test("workshop enforces employee references, real dates, and complete ready checks",()=>{
  assert.equal(parse([job]).success,true);
  assert.equal(parse([{...job,employee:"driver"}]).success,false);
  assert.equal(parse([{...job,date:"2026-02-30"}]).success,false);
  assert.equal(parse([{...job,status:"Klaar voor transport"}]).success,false);
  assert.equal(parse([{...job,date:"",employee:"",status:"Nieuw"}]).success,true);
});
test("workshop rejects overlaps, permits back-to-back jobs, and rejects duplicate numbers",()=>{
  assert.equal(parse([job,{...job,id:"two",number:"WB-0002",time:"09:00"}]).success,false);
  assert.equal(parse([job,{...job,id:"two",number:"WB-0002",time:"10:00"}]).success,true);
  assert.equal(parse([job,{...job,id:"two",time:"10:00"}]).success,false);
});
test("Age and Renze can save new general and stock jobs before scheduling",()=>{
  for(const approvedBy of ["Age","Renze"]){
    for(const kind of ["Klantreparatie","Voorraadtruck"]){
      const newJob={...job,kind,status:"Nieuw",employee:"",date:"",transportRequired:true};
      const {state}=workshopSaveSchema.parse({version:0,state:{employees,jobs:[newJob]},baseState:{employees,jobs:[]}});
      const saved=prepareWorkshopSave({employees,jobs:[]},state,undefined,{canApprove:true,approvedBy});
      assert.equal(saved.jobs[0].kind,kind);
      assert.equal(saved.jobs[0].status,"Nieuw");
      assert.equal(saved.jobs[0].employee,"");
      assert.equal(saved.jobs[0].date,"");
      assert.equal(saved.transports?.[0].driver,"");
      assert.equal(saved.transports?.[0].date,"");
      assert.equal(parse([{...newJob,date:job.date}]).success,false);
    }
  }
});
test("transport requires a ready machine, assigned chauffeur, full addresses and delivery confirmation",()=>{
  const transport={driver:"driver",date:"2026-11-13",time:"08:00",duration:60,pickup:"Werkplaats",address:"Klantadres",contact:"Klant 0612345678",instructions:"Lader mee",state:"Gepland",confirmation:""};
  assert.equal(parse([{...job,transport}]).success,false);
  const ready={...job,status:"Klaar voor transport",checks:[true,true,true],transport};
  assert.equal(parse([ready]).success,true);
  assert.equal(parse([{...ready,transport:{...transport,address:""}}]).success,false);
  assert.equal(parse([{...ready,transport:{...transport,state:"Afgeleverd"}}]).success,false);
  assert.equal(parse([{...ready,transport:{...transport,state:"Afgeleverd",confirmation:"Ontvangen door Jan"}}]).success,true);
});

import {applyWorkshopActivity,workshopActivitySchema,type WorkshopState} from "../lib/workshop";
const activity={requestId:"d3e82ffa-f8c2-41e1-9c8c-c4f07cb92398",jobId:"one",employeeId:"mechanic",action:"start" as const,text:"Olie vervangen"};
test("tablet activity changes only status and appends a dated named update, safely retryable",()=>{
  const state=parse([job,{...job,id:"two",number:"WB-0002",time:"10:00"}]);assert.equal(state.success,true);if(!state.success)return;
  const at="2026-11-12T12:00:00.000Z",original=state.data.state;
  const next=applyWorkshopActivity(original,activity,at);
  assert.equal(next.jobs[0].status,"Mee bezig");assert.equal(next.jobs[0].date,job.date);assert.equal(next.jobs[1],original.jobs[1]);
  assert.deepEqual(next.jobs[0].updates?.[0],{id:activity.requestId,employeeId:"mechanic",employeeName:"Jelle",action:"start",text:activity.text,at});
  assert.equal(applyWorkshopActivity(next,activity),next);
  for(const [action,status] of [["pause","Pauze"],["parts","Wachten op onderdelen"],["review","Werkbon-controle"],["hold","On hold"]] as const)assert.equal(applyWorkshopActivity(original,{...activity,action}).jobs[0].status,status);
});
test("tablet cannot schedule or release transport, but may leave notes on unplanned jobs and rejects closed legacy jobs",()=>{
  const state={employees,jobs:[job]} as WorkshopState;
  assert.equal(workshopActivitySchema.safeParse({...activity,transport:{}}).success,false);
  assert.equal(workshopActivitySchema.safeParse({...activity,action:"note",text:" "}).success,false);
  assert.throws(()=>applyWorkshopActivity(state,{...activity,employeeId:"unknown"}));
  for(const changed of [{...job,status:"Nieuw",employee:"",date:""},{...job,status:"Klaar voor transport",checks:[true,true,true]}]){
    const current={employees,jobs:[changed]} as WorkshopState;
    assert.throws(()=>applyWorkshopActivity(current,activity));
    if(changed.status==="Klaar voor transport")assert.throws(()=>applyWorkshopActivity(current,{...activity,action:"note"}),/afgerond/);else assert.equal(applyWorkshopActivity(current,{...activity,action:"note"}).jobs[0].status,changed.status);
  }
});

test("actual work time is independent of planning and records the mechanic and timestamp",()=>{
 const state=parse([job]);if(!state.success)throw new Error("fixture");
 const input=workshopActivitySchema.parse({...activity,action:"time",text:"",actualMinutes:135});
 const next=applyWorkshopActivity(state.data.state,input,"2026-11-12T14:00:00.000Z");
 assert.equal(next.jobs[0].actualMinutes,135);assert.equal(next.jobs[0].duration,120);assert.equal(next.jobs[0].time,"08:00");assert.equal(next.jobs[0].status,"Ingepland");
 assert.equal(next.jobs[0].updates?.[0].actualMinutes,135);assert.equal(next.jobs[0].updates?.[0].employeeName,"Jelle");
 assert.equal(workshopSaveSchema.safeParse({state:next,version:1}).success,true);
 assert.equal(applyWorkshopActivity(next,input),next);
 const correction=applyWorkshopActivity(next,{...input,requestId:"d3e82ffa-f8c2-41e1-9c8c-c4f07cb92399",actualMinutes:150});
 assert.equal(correction.jobs[0].actualMinutes,150);assert.equal(correction.jobs[0].updates?.[0].actualMinutes,135);
});
test("time validation rejects missing, negative, fractional and extreme time; review may include actual time",()=>{
 for(const actualMinutes of [undefined,-1,1.5,600001])assert.equal(workshopActivitySchema.safeParse({...activity,action:"time",actualMinutes}).success,false);
 const state={employees,jobs:[job]} as WorkshopState;
 const next=applyWorkshopActivity(state,{...activity,action:"review",actualMinutes:95});
 assert.equal(next.jobs[0].status,"Werkbon-controle");assert.equal(next.jobs[0].actualMinutes,95);
 for(const changed of [{...job,status:"Nieuw",employee:"",date:""},{...job,status:"Klaar voor transport",checks:[true,true,true]}]){
   const current={employees,jobs:[changed]} as WorkshopState;
   if(changed.status==="Klaar voor transport"){assert.throws(()=>applyWorkshopActivity(current,{...activity,action:"time",actualMinutes:60}),/afgerond/);continue;}
   const result=applyWorkshopActivity(current,{...activity,action:"time",actualMinutes:60});
   assert.equal(result.jobs[0].status,changed.status);assert.equal(result.jobs[0].actualMinutes,60);
 }
});

test("work assignments need no machine and reject machine data",()=>{
 const assignment={...job,kind:"Werkopdracht",customer:"Testklant",customerId:"customer-1",machine:"",serial:""};
 assert.equal(parse([assignment]).success,true);
 for(const field of ["machineId","machine","serial","internalNumber","hourReading"])assert.equal(parse([{...assignment,[field]:"machine-data"}]).success,false);
 assert.equal(parse([{...job,machine:""}]).success,false);
 const parsed=parse([assignment]);if(!parsed.success)throw new Error("fixture");
 const active=applyWorkshopActivity(parsed.data.state,activity);
 assert.equal(active.jobs[0].status,"Mee bezig");assert.equal(active.jobs[0].kind,"Werkopdracht");assert.equal(active.jobs[0].customerId,"customer-1");assert.equal(active.jobs[0].customer,"Testklant");
});

import {prepareWorkshopSave,workshopStateSchema} from '../lib/workshop';
test('executed unscheduled work can enter review and close without invented planning or extra checks',()=>{
 const parsed=parse([{...job,date:'',employee:'',status:'Nieuw',requiredChecks:Array(10).fill(false)}]);if(!parsed.success)throw new Error('fixture');
 const reviewed=applyWorkshopActivity(parsed.data.state,{...activity,action:'review',actualMinutes:120},'2026-12-02T10:00:00Z');
 assert.equal(reviewed.jobs[0].status,'Werkbon-controle');assert.equal(reviewed.jobs[0].employee,'');assert.equal(reviewed.jobs[0].date,'');assert.equal(reviewed.jobs[0].updates?.at(-1)?.employeeName,'Jelle');
 assert.equal(workshopStateSchema.safeParse(reviewed).success,true);
 const closed=prepareWorkshopSave(reviewed,{...reviewed,jobs:reviewed.jobs.map(j=>({...j,status:'Afgerond'}))});assert.equal(workshopStateSchema.safeParse(closed).success,true);
 assert.equal(closed.jobs[0].actualMinutes,120);assert.ok(closed.jobs[0].officeApprovedAt);
 const required={...parsed.data.state,jobs:parsed.data.state.jobs.map(j=>({...j,requiredChecks:[true,...Array(9).fill(false)]}))};assert.throws(()=>applyWorkshopActivity(required,{...activity,action:'review'}),/controlepunten/);
});
