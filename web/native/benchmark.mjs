// Explicit user-run diagnostics. Uses existing login/query paths and four slots.
export function createNativeBenchmark(api,book,exportReport,{clock=()=>performance.now()}={}){
 let running=false;
 return async({building,parallelKeyTrial=false}={})=>{
  if(running)throw Error('测速正在进行');running=true;let credentials;const rounds=[];
  try{
   const initial=await api('/api/config');if(!initial.connected)throw Error('请先登录，再开始测速');
   credentials=await book.load(initial.account,{automatic:true});
   let route=initial.accountRoute;
   await api('/api/timing-reset');
   for(let round=1;round<=3;round++){
    await api('/api/timing-round',{round});const start=clock();
    const config=await api('/api/connect',{...credentials,resumeRoute:route,manualLogin:false,forceLogin:true,parallelKeyTrial});route=config.accountRoute;
    const loginMs=clock()-start,selected=config.buildings.find(b=>b.value===building)||config.buildings[0];
    if(!selected)throw Error('学校未返回教学楼，无法测完整流程');
    const query=async(name,path,body)=>{const t=clock();await api(path,body,null,route);return [name,clock()-t];};
    const durations=await Promise.all([
     query('timetableMs','/api/timetable'),query('examsMs','/api/exams'),
     query('classroomsMs','/api/day',{date:config.schoolDate,building:selected.value,queryId:crypto.randomUUID()}),
    ]);
    rounds.push({round,loginMs,...Object.fromEntries(durations),allMs:clock()-start});
   }
   const report={schema:1,rounds,...await api('/api/timing')};
   if(parallelKeyTrial){
    report.keyTrials=rounds.map(({round})=>{
      const records=report.requests.filter(r=>r.round===round),key=records.find(r=>r.name==='GET 教务公钥'),login=records.find(r=>r.name==='GET 教务登录页');
      return {round,passed:Number.isFinite(key?.sentAtMs)&&Number.isFinite(login?.headersAtMs)&&key.sentAtMs<login.headersAtMs};
    });
    report.keyTrialPassed=report.keyTrials.length===3&&report.keyTrials.every(t=>t.passed);
   }
   await exportReport(report);return report;
  }catch(error){await exportReport({schema:1,rounds,...await api('/api/timing'),failed:true,...(parallelKeyTrial?{keyTrialPassed:false}:{})});throw error;}
  finally{running=false;if(credentials){credentials.account='';credentials.vpnPassword='';credentials.jwPassword='';}}
 };
}
