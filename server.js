import 'dotenv/config';import express from 'express';import fs from 'node:fs';import path from 'node:path';import{fileURLToPath}from'node:url';
import{seed,parse,repair,check,span}from'./scheduler.js';
const root=path.dirname(fileURLToPath(import.meta.url)),file=process.env.DATA_FILE||path.join(root,'data.json');
let state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):seed();
const save=()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(state));fs.renameSync(file+'.tmp',file)};
const note=text=>state.notes.unshift({id:Date.now()+Math.random(),text,at:new Date().toISOString(),read:false});
// Gemini only rephrases the message; the local parser and checks still decide.
async function rephrase(text){
 if(!process.env.GEMINI_API_KEY)return null;
 try{const names=[...state.faculty,...state.rooms].map(x=>x.name);
  const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL||'gemini-3.8-flash'}:generateContent`,{method:'POST',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},body:JSON.stringify({contents:[{parts:[{text:`Rewrite as "<name> unavailable from <hour> to <hour>" (omit times not stated; keep any day words). Names: ${names}. If unclear, reply UNCLEAR. Message: ${text}`}]}]})});
  return (await r.json()).candidates[0].content.parts[0].text;
 }catch{return null}
}
const app=express();app.use(express.json());
const done=(res,extra={})=>{save();res.json({...state,...extra})};
const fail=(res,error)=>res.status(400).json({error});
app.get('/api/health',(q,res)=>res.json({ok:true}));
app.get('/api/state',(q,res)=>res.json(state));
app.post('/api/disrupt',async(req,res)=>{
 const text=String(req.body?.text||'').trim().slice(0,500);if(!text)return fail(res,'Type what has gone wrong.');
 let d=parse(text,state);if(d.ask){const again=await rephrase(text);if(again){const p=parse(again,state);if(!p.ask)d=p}}
 const report={id:Date.now(),text,at:new Date().toISOString(),changes:[],failed:[]};
 if(d.ask){report.status='Needs clarification';report.message=d.ask}
 else{state.blocks.push(d);const out=repair(state);Object.assign(report,out);
  const n=out.changes.length,m=out.failed.length;
  report.status=m?(n?'Partially resolved':'Unresolved'):'Resolved';
  report.message=m?`No solution for: ${out.failed.map(e=>`${e.cls} ${e.subject} (${span(e.time)})`).join(', ')}.`:n?`${n} class(es) rescheduled.`:'No classes affected.';
  out.changes.forEach(c=>note(c.notice));out.failed.forEach(e=>note(`${e.cls}: ${e.subject} at ${span(e.time)} could not be rescheduled.`))}
 state.reports.unshift(report);done(res,{report});
});
app.post('/api/entry',(req,res)=>{
 const old=state.entries.find(e=>e.id===req.body.id);if(!old)return fail(res,'Class not found.');
 const e={...old,time:Number(req.body.time),teacher:req.body.teacher,room:req.body.room,changed:true};
 const errors=check(state,e,old);if(errors.length)return fail(res,errors.join(', '));
 state.entries=state.entries.map(x=>x.id===e.id?e:x);note(`${e.cls}: ${e.subject} is now ${span(e.time)} in ${e.room} with ${e.teacher}.`);done(res);
});
app.post('/api/resource',(req,res)=>{
 const{kind,name,type='',from,to,remove}=req.body;if(!['faculty','rooms'].includes(kind)||!name?.trim())return fail(res,'Name is required.');
 if(remove){if(state.entries.some(e=>e.teacher===name||e.room===name))return fail(res,`${name} is still on the timetable. Reassign those classes first.`);state[kind]=state[kind].filter(x=>x.name!==name)}
 else{if([...state.faculty,...state.rooms].some(x=>x.name.toLowerCase()===name.trim().toLowerCase()))return fail(res,'That name already exists.');
  if(!(+from<+to))return fail(res,'Free period end must be after start.');if(kind==='rooms'&&!['classroom','lab'].includes(type))return fail(res,'Choose a room type.');
  state[kind].push({name:name.trim(),type,free:[[+from,+to]]})}
 done(res);
});
app.post('/api/read',(q,res)=>{state.notes.forEach(n=>n.read=true);done(res)});
app.post('/api/reset',(q,res)=>{state=seed();done(res)});
app.use(express.static(path.join(root,'dist')));app.get('*',(q,res)=>res.sendFile(path.join(root,'dist','index.html')));
app.listen(process.env.PORT||3000,()=>console.log(`ClassRescue listening on ${process.env.PORT||3000}`));
