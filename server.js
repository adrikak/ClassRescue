import 'dotenv/config';import express from 'express';import path from 'node:path';import{fileURLToPath}from'node:url';import{schedule}from'./scheduler.js';
const app=express();app.use(express.json());const root=path.dirname(fileURLToPath(import.meta.url));
function fallback(text){const s=text.toLowerCase();return{teacher:s.includes('patil')?'Patil':s.includes('deshmukh')?'Deshmukh':null,room:s.includes('lab 2')?'Lab 2':s.match(/room\s*\d+/i)?.[0]||null,after:/after\s*11|afternoon|later/.test(s),start:Number(s.match(/from\s*(\d{1,2})/i)?.[1])||null,reason:text}}
async function interpret(text){
 const model=process.env.GEMINI_MODEL||'gemini-3.8-flash';
 const useFallback=(category,status,description)=>{
  console.error(`[Gemini] category=${category} status=${status??'n/a'} model=${model} failure=${description}; deterministicFallback=true`);
  return{...fallback(text),mode:'fallback',aiError:category};
 };
 if(!process.env.GEMINI_API_KEY)return useFallback('missing_key',undefined,'GEMINI_API_KEY is not configured');
  const configured=Number(process.env.GEMINI_TIMEOUT_MS);const timeoutMs=Number.isFinite(configured)&&configured>=1000?configured:30000;
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(new Error('Gemini request timeout')),timeoutMs);let r;
  try{
  r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},body:JSON.stringify({contents:[{parts:[{text:`Return JSON only: {"teacher": string|null,"room":string|null,"after":boolean,"start":number|null,"reason":string}. Parse disruption: ${text}`}]}],generationConfig:{responseMimeType:'application/json'}})});
  if(!r.ok){const status=r.status;const category=status===401||status===403?'authentication':status===404?'model_not_found':status===429?'quota_or_rate_limit':status>=500&&status<=599?'gemini_server_error':'http_error';return useFallback(category,status,`Gemini returned HTTP ${status}`)}
  let j;try{j=await r.json()}catch{return useFallback('invalid_response',r.status,'response was not valid JSON')}
  const raw=j?.candidates?.[0]?.content?.parts?.[0]?.text;if(typeof raw!=='string')return useFallback('invalid_response',r.status,'response did not contain candidate text');
  let parsed;try{parsed=JSON.parse(raw)}catch{return useFallback('invalid_response',r.status,'candidate text was malformed JSON')}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return useFallback('invalid_response',r.status,'candidate JSON had an unexpected structure');
  return{...parsed,mode:'gemini'};
 }catch(e){const code=e?.cause?.code||e?.code||'';let category='network_error';if(e?.name==='AbortError'||controller.signal.aborted)category='network_timeout';else if(/^ENOTFOUND|EAI_AGAIN$/.test(code))category='dns_resolution';else if(/^ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH$/.test(code))category='connection_failure';else if(/^CERT_|^ERR_TLS|^UNABLE_TO_VERIFY_LEAF_SIGNATURE/.test(code)||/certificate|tls/i.test(e?.message||''))category='tls_error';const description=category==='network_timeout'?`request or response timed out after ${timeoutMs} ms`:category==='dns_resolution'?`DNS lookup failed (${code})`:category==='connection_failure'?`connection failed (${code})`:category==='tls_error'?`TLS negotiation/certificate failed (${code||'see runtime error'})`:String(e?.message||'fetch failed').slice(0,180);return useFallback(category,undefined,description)}finally{clearTimeout(timer)}
}
app.get('/api/health',(req,res)=>res.json({ok:true}));
app.post('/api/disrupt',async(req,res)=>{try{const{text,entries}=req.body||{};if(!text||!Array.isArray(entries))return res.status(400).json({error:'Disruption text and timetable are required.'});const d=await interpret(text);const result=schedule(entries,d);const message=result.changes.length?`${result.changes.length} of ${result.affected.length} affected classes resolved. ${d.mode==='gemini'?'Interpreted by Gemini.':'Deterministic parser used'+(d.aiError?' (Gemini unavailable)':'')+'.'} Conflicts checked against updated timetable.`:`No valid solution found for ${result.failed.length||'any'} affected class(es). ${d.mode==='gemini'?'Interpreted by Gemini.':'Deterministic parser used.'}`;res.json({...result,message});}catch(e){res.status(500).json({error:e.message||'Scheduling failed.'})}});
app.use(express.static(path.join(root,'dist')));app.get('*',(req,res)=>res.sendFile(path.join(root,'dist','index.html')));
app.listen(process.env.PORT||3000,()=>console.log(`ClassRescue listening on ${process.env.PORT||3000}`));
