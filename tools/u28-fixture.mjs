// Independent fictional timetable, exam and classroom examples for U28 only.
const rooms=[
  ['A101',[[1,6],[10,11]]],['A103',[[3,3],[7,8]]],['A106',[[3,5],[7,7]]],
  ['A108',[[1,2],[5,7]]],['A110',[[4,9]]],['A118',[[1,1]]],
  ['A201',[[5,8],[11,12]]],['A203',[[3,3],[6,7]]],['A205',[[3,6]]],
  ['A208',[[2,8]]],['A210',[[2,2],[7,8]]],['A216',[[3,7]]],
  ['A301',[[3,7]]],['A302',[[5,6]]],['A303',[[3,3],[7,9]]],
  ['A305',[[2,3]]],['A306',[[3,7]]],['A308',[[1,2],[9,10]]],
  ['C401',[[1,2],[10,11]]],['C402',[[3,3],[6,8]]],['C403',[[7,9]]],
  ['C405',[[4,4],[8,9]]],['C410',[[3,8]]],['C412',[[5,6]]]
];
const buildingNames={sample:'知行楼',siyuan:'思源楼',tongfang:'通方楼',east:'实验教学楼'};
const chartExampleWeek=[
  [[3,3],[6,7]],[[2,4],[7,9]],[[1,2],[5,6]],[[3,4],[10,12]],[[1,3],[5,9]],[[2,6]],[[4,8]]
];

export function u28Fixture(){
  let changed=false;
  const day=(building='sample',date='2026-10-26')=>{
    const buildingName=buildingNames[building]??buildingNames.sample;
    const shift=date==='2026-10-26'?0:1;
    const exampleDay=(new Date(date).getUTCDay()+6)%7;
    const catalog=rooms.slice(0,building==='sample'?rooms.length:12);
    const checkedAt=new Date().toISOString(),periods={};
    for(let period=1;period<=12;period++){
      periods[period]={complete:true,checkedAt,rooms:catalog.flatMap(([code,spans],index)=>{
        const example=building==='sample'&&code==='A203';
        const ranges=example?chartExampleWeek[exampleDay]:spans.map(([a,b])=>[Math.min(12,a+shift),Math.min(12,b+shift)]);
        return (example&&changed&&date==='2026-10-26'&&period===9||ranges.some(([start,end])=>period>=start&&period<=end))
          ?[{code:building+'-'+code,name:buildingName+' '+code,building,capacity:40+(index%7)*5}]:[];
      })};
      if(building==='sample'&&date==='2026-10-26'&&[9,10,11,12].includes(period)&&!(changed&&period===9))periods[period].demoUnreported=['sample-A203'];
    }
    return {complete:true,periods,completedAt:checkedAt};
  };
  return {
    day,change:()=>{changed=true;},reminderMinutes:15,favorites:['sample-A208','sample-A101','sample-A106','sample-A306'],
    prepare(samples){
      const config=samples['/api/config'];
      config.buildings=Object.entries(buildingNames).map(([value,text])=>({value,text}));
      const data=samples['/api/timetable'],first=data.courses[0];
      const weeks=[2,3,4,5,6,7,8,9,10,11,12,13,14,15,16];
      Object.assign(first,{name:'高等数学',teacher:'周老师',location:'知行楼 A201',credits:4,category:'必修',weeks,weekText:'第2–16周'});
      data.courses.push({...first,weekday:3,periods:[3,4],periodText:'3–4节'});
      Object.assign(data.courses[1],{name:'交通系统导论',teacher:'许老师',location:'知行楼 A305',weeks:[7,8,9,10],weekText:'第7–10周'});
      samples['/api/day']=day();
      samples['/api/exams'].exams.unshift({name:'高等数学',kind:'期末考试',time:'2026-12-01 10:00–12:00',location:'思源楼 B105'});
    }
  };
}
