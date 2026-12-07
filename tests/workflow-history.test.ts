import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { resolve } from "node:path";
import { recordCompleted, canReplaceCurrent, documentTrashedAt, type StageRecord } from "../src/lib/workflow-history.ts";
import { projectWorkflowHistory } from "../src/features/workflow-history/project.ts";

const dependencies: Record<string, string> = {
  "server-only": "",
  "@/lib/prisma": "export let prisma; export function setPrisma(value) { prisma = value; }",
  "@/lib/authorization": `export let allowDelete = true; export function setDelete(value){allowDelete=value;} export function officeScope(){return {}} export async function can(){return true;} export async function requireFilePermission(session,file,action){if(action==='delete'&&!allowDelete)throw Object.assign(new Error('Delete forbidden'),{code:'FORBIDDEN'});}`,
  "@/server/storage": "export const removed=[]; export function privateStorage(){return {remove:async(key)=>removed.push(key),get:async()=>new Uint8Array([1,2,3])}}",
  "@prisma/client": "export const Prisma={TransactionIsolationLevel:{ReadCommitted:'ReadCommitted'}};",
};
const built = await build({ stdin: { contents: `export { mutateWorkflowHistory } from ${JSON.stringify(resolve("src/features/workflow-history/mutate.ts"))}; export {readWorkflowHistory} from ${JSON.stringify(resolve("src/features/workflow-history/read.ts"))}; export { setPrisma } from '@/lib/prisma'; export {setDelete} from '@/lib/authorization'; export {removed} from '@/server/storage'; export {getPrivateDocument} from ${JSON.stringify(resolve("src/features/documents/service.ts"))};`, resolveDir: process.cwd() }, bundle: true, platform: "node", format: "esm", write: false, plugins: [{ name: "history-test", setup(builder) { builder.onResolve({filter:/^(server-only|@\/lib\/(prisma|authorization)|@\/server\/storage|@prisma\/client)$/}, args=>({path:args.path,namespace:"history-test"})); builder.onLoad({filter:/.*/,namespace:"history-test"}, args=>({contents:dependencies[args.path],loader:"js"})); } }] });
const { mutateWorkflowHistory, readWorkflowHistory, setPrisma, setDelete, removed, getPrivateDocument } = await import("data:text/javascript;base64,"+Buffer.from(built.outputFiles[0].text + "\n//# sourceURL=workflow-history-test-bundle.mjs").toString("base64"));
const session = {userId:"officer",user:{name:"Officer",role:{name:"Processing Officer"}}};
const createdAt = new Date("2026-11-01T08:00:00Z");
function fixture(legacy = true) {
  let state: any = {
    file:{id:"file-1",country:"Saudi Arabia",currentStage:"Medical",status:"ACTIVE",assignedToId:"officer",candidateId:"candidate-1"},
    events:[], audits:[], documents:[{id:"doc-1",fileId:"file-1",type:"Medical",fileName:"old-report.pdf",url:"/old.pdf",createdAt,history:[],versions:[{id:"version-1",version:1,storedObjectId:"object-1",storedObject:{objectKey:"old-report"},createdAt}]}],
    medical: legacy ? [{id:"med-1",fileId:"file-1",center:"Old Center",testDate:createdAt,result:"Unfit",createdAt,updatedAt:createdAt,metadata:{tenFingerDone:true}}] : [],
    police:[],takamul:[],mofa:[],visas:[],manpower:[],biometrics:[],flights:[],passport:null,
  };
  let queue = Promise.resolve(); let applies = 0; let shouldFail = false;
  const whereMatch = (row:any,where:any) => (!where?.id || row.id===where.id) && (!where?.fileId||row.fileId===where.fileId);
  const model=(key:string)=>({
    findFirst:async()=>state[key][0]||null,
    updateMany:async({data}:any)=>{for(const row of state[key])Object.assign(row,data);return {count:state[key].length}},
    deleteMany:async({where}:any)=>{state[key]=state[key].filter((row:any)=>!whereMatch(row,where));return {count:1}},
  });
  const db:any={
    $queryRaw:async()=>[],
    processingFile:{findFirst:async()=>({...state.file}),findUniqueOrThrow:async()=>({...state.file,passport:state.passport,...Object.fromEntries(["medical","police","takamul","mofa","visas","manpower","biometrics","flights"].map(key=>[key,state[key]])),workflowEvents:[...state.events].reverse()}),update:async({data}:any)=>Object.assign(state.file,data)},
    workflowEvent:{
      upsert:async({where,create,update}:any)=>{const existing=state.events.find((e:any)=>e.id===where.id);if(existing){Object.assign(existing,structuredClone(update));return existing}const event={...structuredClone(create),createdAt:new Date()};state.events.push(event);return event},
      create:async({data}:any)=>{const event={...structuredClone(data),id:'event-'+crypto.randomUUID(),createdAt:new Date()};state.events.push(event);return event},
      findFirst:async({where}:any)=>[...state.events].reverse().find((e:any)=>e.fileId===where.fileId&&(where.stage?.in||[]).includes(e.stage))||null,
      findMany:async({where}:any)=>state.events.filter((e:any)=>e.fileId===where.fileId&&e.stage===where.stage),
      update:async({where,data}:any)=>Object.assign(state.events.find((e:any)=>e.id===where.id),structuredClone(data)),
      updateMany:async({where,data}:any)=>{for(const e of state.events)if(e.fileId===where.fileId&&(where.stage?.in||[]).includes(e.stage))Object.assign(e,data);return {count:1}},
      delete:async({where}:any)=>{state.events=state.events.filter((e:any)=>e.id!==where.id)},
      deleteMany:async({where}:any)=>{state.events=state.events.filter((e:any)=>!whereMatch(e,where));return {count:1}},
    },
    document:{findMany:async()=>state.documents.map((d:any)=>({...d,history:d.history.slice(-1)})),delete:async({where}:any)=>{state.documents=state.documents.filter((d:any)=>d.id!==where.id)}},
    documentHistory:{findFirst:async({where}:any)=>state.documents.find((d:any)=>d.id===where.documentId)?.history.slice(-1)[0]||null,create:async({data}:any)=>{state.documents.find((d:any)=>d.id===data.documentId).history.push({...data,createdAt:data.createdAt||new Date()});return data}},
    documentVersion:{findUnique:async({where}:any)=>{for(const d of state.documents){const v=d.versions.find((v:any)=>v.id===where.id);if(v)return {...v,document:{...d,file:state.file}}}return null},findMany:async({where}:any)=>state.documents.find((d:any)=>d.id===where.documentId)?.versions||[],count:async()=>0},
    storedObject:{update:async()=>({}),deleteMany:async()=>({count:1})},agent:{count:async()=>0},
    passportProcess:{updateMany:async()=>({count:0}),findFirst:async()=>state.passport,deleteMany:async()=>{state.passport=null}},
    medicalProcess:model("medical"),policeClearance:model("police"),takamulProcess:model("takamul"),mofaProcess:model("mofa"),visaProcess:model("visas"),manpowerProcess:model("manpower"),biometricProcess:model("biometrics"),
    country:{findFirst:async()=>({workflow:[{code:"BIOMETRIC",name:"Biometric",isCustom:true}]})},countryWorkflowStage:{findFirst:async()=>({code:"BIOMETRIC"})},
    flightPassenger:{findFirst:async()=>state.flights[0]||null,deleteMany:async()=>{state.flights=[];return {count:1}}},flight:{deleteMany:async()=>({count:1})},
    auditLog:{create:async({data}:any)=>{state.audits.push(data);return data}},candidate:{updateMany:async()=>({count:0})},
  };
  const root={...db,$transaction:async(callback:any)=>{const previous=queue;let release!:()=>void;queue=new Promise<void>(r=>release=r);await previous;const snapshot=structuredClone(state);try{return await callback(db)}catch(error){state=snapshot;throw error}finally{release()}}};
  const apply=async(_db:any,payload:any)=>{applies++;if(shouldFail)return Response.json({error:{message:"projection failed"}},{status:422});if(payload.action==='update-medical'){
    if(!state.medical[0])state.medical.push({id:'projection-med',fileId:'file-1',createdAt:new Date()});Object.assign(state.medical[0],{center:payload.centerName,result:payload.result,testDate:new Date(payload.testDate||createdAt)});
  }if(payload.action==='book-flight'){if(!payload._projectionFlightId)state.flights.unshift({flightId:'flight-'+crypto.randomUUID(),flight:{id:'source-flight',createdAt,departureAt:createdAt}})}return Response.json({ok:true})};
  setPrisma(root);setDelete(true);removed.length=0;
  return {get state(){return state},db,root,get applies(){return applies},setFail(value:boolean){shouldFail=value},history:()=>readWorkflowHistory(db,'file-1'),mutate:(body:any)=>mutateWorkflowHistory({file:{...state.file},body,session,apply})};
}
const medical=(overrides:any={})=>({action:"update-medical",recordMode:"new",centerName:"New Center",testDate:"2026-11-22",result:"FIT",documentIds:[],...overrides});

test("read-only legacy history includes every old attempt and document without writing",async()=>{
  const f=fixture();for(let n=2;n<=8;n++)f.state.medical.push({...f.state.medical[0],id:'med-'+n});
  const h=await f.history();assert.equal(h.records.filter((r:StageRecord)=>r.stageKey==='MEDICAL').length,8);assert.equal(h.documents[0].fileName,'old-report.pdf');assert.equal(f.state.events.length,0);
});
test("new attempts preserve old data, documents, and one current record",async()=>{
  const f=fixture();await f.mutate(medical());const h=await f.history();assert.equal(h.records.length,2);assert.equal(h.records.filter((r:StageRecord)=>r.isCurrent).length,1);assert.equal(h.records.find((r:StageRecord)=>r.id.startsWith('legacy:')).data.centerName,'Old Center');assert.equal(h.documents.length,1);assert.deepEqual(h.records.find((r:StageRecord)=>r.id.startsWith('legacy:')).documentIds,['doc-1']);
});
test("editing saves a prior revision; correcting history leaves the current projection alone",async()=>{
  const f=fixture();await f.mutate(medical());let h=await f.history();const current=h.records.find((r:StageRecord)=>r.isCurrent);await f.mutate(medical({recordMode:'edit',recordId:current.id,recordVersion:current.revision,centerName:'Corrected Center'}));h=await f.history();assert.ok(h.revisions.some((r:any)=>r.snapshot?.data.centerName==='New Center'));
  const historical=h.records.find((r:StageRecord)=>!r.isCurrent);const calls=f.applies;await f.mutate(medical({recordMode:'edit',recordId:historical.id,recordVersion:historical.revision,centerName:'Historical Correction',documentIds:['doc-1']}));assert.equal(f.applies,calls);assert.equal(f.state.medical[0].center,'Corrected Center');
});
test("deleting current requires a replacement, Trash restores records without making them current",async()=>{
  const f=fixture();await f.mutate(medical());let h=await f.history();const current=h.records.find((r:StageRecord)=>r.isCurrent),old=h.records.find((r:StageRecord)=>!r.isCurrent);
  await assert.rejects(f.mutate({action:'trash-stage-record',recordId:current.id,recordVersion:current.revision}),/Select which record/);
  await f.mutate({action:'trash-stage-record',recordId:current.id,recordVersion:current.revision,replacementId:old.id});h=await f.history();const deleted=h.records.find((r:StageRecord)=>r.id===current.id);assert.ok(deleted.trashedAt);assert.equal(h.records.find((r:StageRecord)=>r.id===old.id).isCurrent,true);
  await f.mutate({action:'restore-stage-record',recordId:deleted.id,recordVersion:deleted.revision});h=await f.history();assert.equal(h.records.find((r:StageRecord)=>r.id===current.id).trashedAt,null);assert.equal(h.records.find((r:StageRecord)=>r.id===current.id).isCurrent,false);
});
test("Trash and Restore include exclusively linked files; permanent delete erases snapshots and file versions",async()=>{
  const f=fixture();let h=await f.history();const record=h.records[0];await f.mutate({action:'trash-stage-record',recordId:record.id,recordVersion:record.revision});h=await f.history();assert.ok(h.documents[0].trashedAt);assert.equal(f.state.file.currentStage,'Medical');
  let trashed=h.records[0];await f.mutate({action:'restore-stage-record',recordId:trashed.id,recordVersion:trashed.revision});h=await f.history();assert.equal(h.documents[0].trashedAt,null);
  trashed=h.records[0];await f.mutate({action:'trash-stage-record',recordId:trashed.id,recordVersion:trashed.revision});h=await f.history();trashed=h.records[0];await f.mutate({action:'purge-stage-record',recordId:trashed.id,recordVersion:trashed.revision});h=await f.history();assert.equal(h.records.length,0);assert.equal(h.documents.length,0);assert.equal(h.revisions.some((r:any)=>r.snapshot?.data.centerName==='Old Center'),false);assert.ok(h.managedStages.includes('MEDICAL'));assert.deepEqual(removed,['old-report']);assert.equal(f.state.medical.length,0);
});
test("shared documents survive permanent deletion of one record",async()=>{
  const f=fixture();await f.mutate(medical({documentIds:['doc-1']}));let h=await f.history();const old=h.records.find((r:StageRecord)=>!r.isCurrent);await f.mutate({action:'trash-stage-record',recordId:old.id,recordVersion:old.revision});h=await f.history();assert.equal(h.documents[0].trashedAt,null);const deleted=h.records.find((r:StageRecord)=>r.id===old.id);await f.mutate({action:'purge-stage-record',recordId:deleted.id,recordVersion:deleted.revision});h=await f.history();assert.equal(h.documents.length,1);assert.equal(h.records[0].documentIds[0],'doc-1');assert.equal(removed.length,0);
});
test("stale edits and projection failures roll back the complete operation",async()=>{
  const f=fixture();const legacy=(await f.history()).records[0];await assert.rejects(f.mutate(medical({recordMode:'edit',recordId:legacy.id,recordVersion:999})),{code:'CONFLICT'});assert.equal(f.state.events.length,0);
  f.setFail(true);await assert.rejects(f.mutate(medical()),/projection failed/);assert.equal(f.state.events.length,0);assert.equal(f.state.medical[0].center,'Old Center');
});
test("delete permissions, file ownership, and Trash-first permanent deletion are enforced",async()=>{
  const f=fixture();const record=(await f.history()).records[0];setDelete(false);await assert.rejects(f.mutate({action:'trash-stage-record',recordId:record.id,recordVersion:1}),{code:'FORBIDDEN'});setDelete(true);
  await assert.rejects(f.mutate({action:'purge-stage-record',recordId:record.id,recordVersion:1}),/Move the record to Trash/);
  await assert.rejects(f.mutate({action:'restore-stage-record',recordId:'another-file-record',recordVersion:1}),{code:'NOT_FOUND'});assert.equal(f.state.events.length,0);
});
test("individual document deletion is reversible and keeps its stage record",async()=>{
  const f=fixture();await f.mutate({action:'trash-stage-document',documentId:'doc-1'});let h=await f.history();assert.equal(h.records.length,1);assert.ok(h.documents[0].trashedAt);await f.mutate({action:'restore-stage-document',documentId:'doc-1'});h=await f.history();assert.equal(h.documents[0].trashedAt,null);
});
test("concurrent new records serialize with exactly one current record",async()=>{
  const f=fixture(false);await Promise.all([f.mutate(medical({centerName:'Attempt A'})),f.mutate(medical({centerName:'Attempt B'}))]);const h=await f.history();assert.equal(h.records.length,2);assert.equal(h.records.filter((r:StageRecord)=>r.isCurrent).length,1);
});
test("every built-in step and a custom biometric step can keep separate attempts",async()=>{
  const samples=[
    {action:'update-passport',passportNumber:'A123456',verificationStatus:'Pending'},
    {action:'update-police',applicationNumber:'PCC-1',result:'Clear / Verified'},
    {action:'update-takamul',certificateNumber:'SVP-1',reportStatus:'Passed'},
    {action:'update-mofa',mofaNumber:'MOFA-1',status:'Submitted'},
    {action:'update-evisa',visaNumber:'VISA-1',visaStatus:'Processing'},
    {action:'update-approval',applicationNo:'MOHRE-1',approvalStatus:'Under Process'},
    {action:'update-manpower',reference:'BMET-1',status:'Pending'},
    {action:'book-flight',airline:'Test Airline',flightNumber:'TEST-100',departureDate:'2026-11-25T18:45',pnr:'ABC123'},
    {action:'update-custom-stage',stageCode:'BIOMETRIC',stageName:'Biometric',verificationStatus:'In Progress',formData:{appointmentNumber:'BIO-1'}},
  ];
  for(const payload of samples){const f=fixture(false);await f.mutate({...payload,recordMode:'new',documentIds:[]});await f.mutate({...payload,recordMode:'new',documentIds:[]});const h=await f.history();assert.equal(h.records.length,2,payload.action);assert.equal(h.records.filter((r:StageRecord)=>r.isCurrent).length,1,payload.action);}
});
test("progress uses current outcome, never counts UNFIT, cancelled or pending records as complete",()=>{
  const r: StageRecord={id:'test-record',stageKey:'MEDICAL',stageName:'Medical',saveAction:'update-medical',data:{result:'UNFIT'},documentIds:[],isCurrent:true,trashedAt:null,createdAt:createdAt.toISOString(),updatedAt:createdAt.toISOString(),revision:1,actorName:'Officer'};assert.equal(recordCompleted(r),false);assert.equal(recordCompleted({...r,data:{result:'FIT'}}),true);assert.equal(recordCompleted({...r,data:{result:'IN_PROGRESS'}}),false);assert.equal(recordCompleted({...r,data:{result:'FIT'},trashedAt:'2026-11-22'}),false);
  assert.throws(()=>canReplaceCurrent([{...r,id:'other',stageKey:'PCC'}],{...r,id:'target'},'other'));
});
test("dossier projection removes trashed files and uses the selected current record",()=>{
  const h:any={records:[{id:'current',stageKey:'MEDICAL',stageName:'Medical',data:{centerName:'Current Center',result:'FIT'},isCurrent:true,trashedAt:null,documentIds:['active']}],managedStages:['MEDICAL'],documents:[{id:'deleted',trashedAt:'2026-11-22'},{id:'active',trashedAt:null,type:'Medical',url:'/active',fileName:'active.png'}],revisions:[]};
  const p=projectWorkflowHistory({medical:[{center:'Old'}],documents:[{id:'deleted'},{id:'active'}],attachedFiles:{medical:{documentId:'deleted'}},workflowEvents:[]},h);assert.equal(p.medical[0].center,'Current Center');assert.equal(p.documents.length,1);assert.equal(p.attachedFiles.medical.documentId,'active');
  assert.equal(documentTrashedAt([{action:'TRASH',createdAt:'2026-11-20'},{action:'RESTORE',createdAt:'2026-11-21'}]),null);
});

test("trashed private documents cannot be downloaded until restored", async()=>{
  const f=fixture();await getPrivateDocument('version-1',session);await f.mutate({action:'trash-stage-document',documentId:'doc-1'});await assert.rejects(getPrivateDocument('version-1',session),{code:'DOCUMENT_TRASHED',status:410});await f.mutate({action:'restore-stage-document',documentId:'doc-1'});const result=await getPrivateDocument('version-1',session);assert.deepEqual(result.bytes,new Uint8Array([1,2,3]));
});
test("permanent file deletion keeps the record and removes references from its revisions",async()=>{
  const f=fixture();await f.mutate({action:'trash-stage-document',documentId:'doc-1'});await f.mutate({action:'purge-stage-document',documentId:'doc-1'});const h=await f.history();assert.equal(h.records.length,1);assert.deepEqual(h.records[0].documentIds,[]);assert.equal(h.documents.length,0);assert.deepEqual(removed,['old-report']);
});
test("invalid historical corrections are rejected without losing prior values",async()=>{
  const f=fixture();const r=(await f.history()).records[0];await assert.rejects(f.mutate(medical({recordMode:'edit',recordId:r.id,recordVersion:r.revision,result:'FIT',testDate:'2026-02-31'})));assert.equal(f.state.events.length,0);assert.equal((await f.history()).records[0].data.centerName,'Old Center');
});

test("recordCompleted rejects negative lookalikes and honours Dhaka end-of-day expiry", () => {
  const base: StageRecord = { id: "r", stageKey: "MEDICAL", stageName: "Medical", saveAction: "update-medical", data: {}, documentIds: [], isCurrent: true, trashedAt: null, createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", revision: 1, actorName: "Officer" };
  for (const bad of ["Incomplete", "Not Fit", "Unverified", "No", "NOT_FIT"]) assert.equal(recordCompleted({ ...base, data: { result: bad } }), false, bad);
  for (const good of ["Fit", "Verified", "Completed", "Approved"]) assert.equal(recordCompleted({ ...base, data: { result: good } }), true, good);
  const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10); // today's date in Dhaka
  assert.equal(recordCompleted({ ...base, data: { result: "Fit", expiryDate: today } }), true);
  assert.equal(recordCompleted({ ...base, data: { result: "Fit", expiryDate: "2020-01-01" } }), false);
});
