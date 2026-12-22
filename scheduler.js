const c=(id,time,cls,subject,teacher,room,type='lecture')=>({id,time,cls,subject,teacher,room,type});
const r=(name,type,from,to)=>({name,type,free:from?[[from,to]]:[]});
export const seed=()=>({entries:[c(1,10,'SY-A','DSA','Patil','301'),c(2,11,'SY-A','DBMS Lab','Kulkarni','Lab 2','lab'),c(3,11,'SY-B','DSA','Patil','302'),c(4,12,'SY-B','Maths','Joshi','302')],
 faculty:[r('Patil'),r('Kulkarni','',12,13),r('Joshi','',10,12),r('Deshmukh','',11,13)],
 rooms:[r('301','classroom'),r('302','classroom'),r('303','classroom',10,13),r('Lab 1','lab',12,13),r('Lab 2','lab')],
 blocks:[],reports:[],notes:[]});
const SLOTS=[10,11,12];
export const hour=h=>`${h>12?h-12:h}:00`;
export const span=h=>`${hour(h)}–${hour(h+1)}`;
const blocked=(s,name,t)=>s.blocks.some(b=>b.name===name&&t<b.to&&t+1>b.from);
// Returns every reason an allocation is invalid. `old` is the entry's present allocation.
export function check(s,e,old){
 const out=[];
 for(const [key,list] of [['teacher',s.faculty],['room',s.rooms]]){
  const x=list.find(i=>i.name===e[key]);
  if(!x){out.push(`unknown ${key}`);continue}
  if(blocked(s,x.name,e.time))out.push(`${x.name} unavailable`);
  const kept=old&&old.time===e.time&&old[key]===e[key];
  if(!kept&&!x.free.some(([a,b])=>e.time>=a&&e.time+1<=b))out.push(`${x.name} not free ${span(e.time)}`);
  if(key==='room'&&x.type!==e.type.replace('lecture','classroom'))out.push(`${x.name} is the wrong room type`);
 }
 for(const o of s.entries)if(o.id!==e.id&&o.time===e.time)for(const k of ['teacher','room','cls'])if(o[k]===e[k])out.push(`${k} clash: ${e[k]}`);
 return out;
}
// Re-tests every class against all blocks so far, so later problems repair earlier fixes.
export function repair(s){
 const changes=[],failed=[];
 for(const old of s.entries.filter(e=>blocked(s,e.teacher,e.time)||blocked(s,e.room,e.time))){
  const teachers=[old.teacher,...s.faculty.map(f=>f.name).filter(n=>n!==old.teacher)];
  const rooms=[old.room,...s.rooms.map(x=>x.name).filter(n=>n!==old.room)];
  const options=[];
  for(const time of [old.time,...SLOTS.filter(t=>t>old.time),...SLOTS.filter(t=>t<old.time)])
   for(const teacher of teachers)for(const room of rooms){const e={...old,time,teacher,room};if(!check(s,e,old).length)options.push(e)}
  // fewest disruption to students: keep time, then teacher, then room
  const cost=e=>(e.time!==old.time)*4+(e.teacher!==old.teacher)*2+(e.room!==old.room);
  const best=options.sort((a,b)=>cost(a)-cost(b))[0];
  if(!best){failed.push(old);continue}
  s.entries=s.entries.map(e=>e.id===old.id?{...best,changed:true}:e);
  const why=[best.teacher!==old.teacher&&`${best.teacher} is free ${span(best.time)}`,best.room!==old.room&&`${best.room} is a free ${old.type==='lab'?'lab':'classroom'} ${span(best.time)}`,best.time!==old.time&&`no valid option at ${span(old.time)}, and ${old.cls} is free ${span(best.time)}`].filter(Boolean).join('; ');
  changes.push({id:old.id,before:old,after:best,why,notice:`${old.cls} update: ${old.subject} (was ${span(old.time)}) ${best.time===old.time?'stays at':'moves to'} ${span(best.time)} in ${best.room} with ${best.teacher}.`});
 }
 return {changes,failed};
}
export function parse(text,s){
 const t=text.toLowerCase().replace(/’/g,"'");
 if(/tomorrow|yesterday|next week|(mon|tues|wednes|thurs|fri|satur|sun)day/.test(t))return{ask:"I can only repair today's timetable. Is this about today?"};
 const found=[...s.faculty,...s.rooms].filter(x=>new RegExp(`\\b${/^\d+$/.test(x.name)?`(room\\s*)?${x.name}`:x.name.toLowerCase()}\\b`).test(t));
 if(found.length!==1)return{ask:'Which one teacher or room is unavailable? Please name exactly one.'};
 if(!/leave|absent|away|unavailable|not (available|working)|won'?t|down|sick|busy|broken|needed|closed|booked/.test(t))return{ask:`What has happened to ${found[0].name}?`};
 const rest=t.replace(found[0].name.toLowerCase(),'');
 const num=re=>{const m=rest.match(re);if(!m)return null;const n=+m[m.length-1];return n<8?n+12:n};
 const from=num(/(?:after|post|from)\s*(\d{1,2})/),to=num(/(?:till|until|to|before)\s*(\d{1,2})/);
 if((/\b(after|post|from|till|until|before|later)\b/.test(rest)&&from===null&&to===null)||/\bat \d/.test(rest))return{ask:'From what time to what time?'};
 const half=/morning/.test(t)?[0,12]:/afternoon/.test(t)?[12,24]:[0,24];
 return{name:found[0].name,from:from??half[0],to:to??half[1]};
}
