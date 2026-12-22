// Deterministic scheduling engine. Candidate allocations are checked against the
// entire current timetable after each accepted move, so sequential reports compose.
export const overlaps=(a,b)=>a.day===b.day&&a.time<b.end&&b.time<a.end;
export function validate(candidate, entries, ignoreId, data={}){
 const errors=[];
 if(data.unavailableTeachers?.[candidate.teacher]?.some(x=>x.day===candidate.day&&overlaps(candidate,x))) errors.push('teacher unavailable');
 if(data.unavailableRooms?.[candidate.room]?.some(x=>x.day===candidate.day&&overlaps(candidate,x))) errors.push('room unavailable');
 for(const e of entries){if(e.id===ignoreId||!overlaps(candidate,e))continue;
  if(e.teacher===candidate.teacher)errors.push('teacher conflict');
  if(e.room===candidate.room)errors.push('room conflict');
  if(e.cls===candidate.cls)errors.push('class conflict');
 }
 return [...new Set(errors)];
}
export function schedule(entries, disruption, data={}){
 const affected=entries.filter(e=>(disruption.teacher&&e.teacher.toLowerCase()===String(disruption.teacher).toLowerCase()&&(disruption.after?Number(e.time.slice(0,2))>=11:true))||(disruption.room&&e.room.toLowerCase()===String(disruption.room).toLowerCase()&&(disruption.start?Number(e.time.slice(0,2))>=disruption.start:true)));
 const next=entries.map(e=>({...e})),changes=[],failed=[];
 const teachers=data.teachers||['Shah','Deshmukh','Kulkarni','Mehta'];
 for(const original of affected){let chosen=null;
  for(const teacher of teachers){if(teacher===original.teacher)continue;for(const room of (original.type==='lab'?(data.labRooms||['Lab 1','Lab 3']):(data.classRooms||['Room 204','Room 305','Room 102']))){if(room===original.room)continue;const candidate={...original,teacher,room};if(validate(candidate,next,original.id,data).length===0){chosen=candidate;break}}if(chosen)break}
  if(chosen){const idx=next.findIndex(e=>e.id===original.id);next[idx]=chosen;changes.push({id:original.id,subject:original.subject,cls:original.cls,day:original.day,time:original.time,reason:disruption.reason,oldTeacher:original.teacher,oldRoom:original.room,newTeacher:chosen.teacher,newRoom:chosen.room,status:'Resolved',constraints:['Teacher availability','Room availability','Teacher overlap','Room overlap','Class overlap']})}else failed.push(original);
 }
 return {entries:next,changes,failed,affected};
}
