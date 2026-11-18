export const examCalendarFilename='chazhi-exams.ics';

export const calendarExamRows=rows=>rows.filter(row=>!row.past&&row.date&&row.start&&row.end&&row.end>row.start);

const escapeText=value=>String(value??'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/([;,])/g,'\\$1');
const utcStamp=date=>date.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
const localStamp=(date,time)=>date.replaceAll('-','')+'T'+time.replace(':','')+'00';
const encoder=new TextEncoder();
function fold(line){
  let result='',bytes=0;
  for(const char of line){
    const size=encoder.encode(char).length;
    if(bytes+size>75){result+='\r\n ';bytes=1;}
    result+=char;bytes+=size;
  }
  return result;
}
function uid(parts){
  let hash=0xcbf29ce484222325n;
  for(const byte of encoder.encode(JSON.stringify(parts)))hash=BigInt.asUintN(64,(hash^BigInt(byte))*0x100000001b3n);
  return hash.toString(16).padStart(16,'0')+'@chazhi';
}

export function makeExamCalendar(rows,{term='',now=new Date()}={}){
  const items=calendarExamRows(rows);
  if(!items.length)return '';
  const starts=new Map();
  for(const row of rows){
    if(!row.date||!row.start)continue;
    const group=starts.get(row.key)||new Set();
    group.add(JSON.stringify([row.date,row.start,row.exam.location??'']));
    starts.set(row.key,group);
  }
  const stamp=utcStamp(now),seen=new Set();
  const timezone=['BEGIN:VTIMEZONE','TZID:Asia/Shanghai','X-LIC-LOCATION:Asia/Shanghai','BEGIN:STANDARD',
    'DTSTART:19920101T000000','TZOFFSETFROM:+0800','TZOFFSETTO:+0800','TZNAME:CST','END:STANDARD','END:VTIMEZONE'];
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Chazhi//Exam Calendar//ZH','CALSCALE:GREGORIAN',...timezone];
  for(const {exam,key,date,start,end} of items){
    const identity=starts.get(key)?.size>1?[term,key,date,start,exam.location??'']:[term,key];
    const id=uid(identity);
    if(seen.has(id))continue;
    seen.add(id);
    // 20:00 in Shanghai is 12:00 UTC. Absolute VALARM triggers use UTC.
    const precedingDay=new Date(Date.parse(date+'T12:00:00Z')-86_400_000);
    lines.push('BEGIN:VEVENT','UID:'+id,'DTSTAMP:'+stamp,
      'DTSTART;TZID=Asia/Shanghai:'+localStamp(date,start),'DTEND;TZID=Asia/Shanghai:'+localStamp(date,end),
      'SUMMARY:'+escapeText(exam.name),'LOCATION:'+escapeText(exam.location),
      'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER;VALUE=DATE-TIME:'+utcStamp(precedingDay),'DESCRIPTION:考前一天','END:VALARM',
      'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT60M','DESCRIPTION:开考前 1 小时','END:VALARM','END:VEVENT');
  }
  return [...lines,'END:VCALENDAR',''].map(fold).join('\r\n');
}

export function downloadExamCalendar(contents){
  const url=URL.createObjectURL(new Blob([contents],{type:'text/calendar;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download=examCalendarFilename;
  link.target='_blank';link.rel='noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // iOS may consume the Blob after the click dispatch has returned.
  setTimeout(()=>URL.revokeObjectURL(url),60_000);
}
