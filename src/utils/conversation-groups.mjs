const GROUP_LABELS = ['Heute', 'Gestern', 'Letzte 7 Tage', 'Älter'];
export function groupConversationsByDate(conversations, query = '', now = Date.now()) {
  const needle=String(query||'').trim().toLocaleLowerCase('de'); const today=new Date(now); today.setHours(0,0,0,0);
  const yesterday=today.getTime()-86400000, week=today.getTime()-6*86400000; const groups=GROUP_LABELS.map(label=>({label,items:[]}));
  for(const item of Array.isArray(conversations)?conversations:[]) { if(!item||typeof item.id!=='string') continue; const title=String(item.title||'Neues Gespräch'); if(needle&&!title.toLocaleLowerCase('de').includes(needle)) continue; const stamp=Number(item.updatedAt); const updatedAt=Number.isFinite(stamp)?stamp:Date.parse(item.updatedAt||'')||0; const index=updatedAt>=today.getTime()?0:updatedAt>=yesterday?1:updatedAt>=week?2:3; groups[index].items.push(item); }
  return groups.filter(group=>group.items.length>0);
}
