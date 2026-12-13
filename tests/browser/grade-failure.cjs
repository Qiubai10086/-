// Exercises the real exam/grade UI against frontend_preview.py with fictional responses.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=process.env.GRADE_TEST_ORIGIN||'http://127.0.0.1:3097';
assert(['127.0.0.1','localhost'].includes(new URL(origin).hostname),'Run against a local fictional frontend preview');
const failure='成绩暂时取不到';
const folder=process.env.GRADE_SCREENSHOTS||'.local/artifacts/u33-grade-failure';
fs.mkdirSync(folder,{recursive:true});

(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  for(const finished of [false,true]){
   const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/preview-boot.mjs',async route=>{
    const response=await route.fetch(),text=await response.text();
    const fixture=`globalThis.__chazhiGradePreview=false;
window.gradeHttp=401;
window.examHttp=200;
samples['/api/exams'].exams=[{name:'虚构课程',time:'2026-${finished?'10-20':'12-15'} 08:00–10:00',location:'示例楼 A101',kind:'考试',seat:'',note:''}];
const realFetch=window.fetch;
window.fetch=(input,options)=>{
 const path=new URL(typeof input==='string'?input:input.url,location.href).pathname;
 if(path.endsWith('/grades')){
  if(window.gradeHttp!==200)return Promise.resolve(Response.json({error:'虚构请求失败',code:window.gradeHttp===401?'AUTH_EXPIRED':'UPSTREAM_NETWORK'},{status:window.gradeHttp}));
  const data={complete:true,checkedAt:'2026-10-26T01:00:00Z',terms:[{year:'2026',term:'3',rows:[{name:'虚构课程',code:'A',score:'合格',failed:false}]}]};
  return Promise.resolve(Response.json(data));
 }
 if(path.endsWith('/exams')&&window.examHttp!==200)return Promise.resolve(Response.json({error:'虚构考试登录过期',code:'AUTH_EXPIRED'},{status:window.examHttp}));
 return realFetch(input,options);
};
`;
    await route.fulfill({response,body:text.replace("await import('/app.mjs');",fixture+"await import('/app.mjs');")});
   });
   await page.goto(origin+'/exams?exams=normal&theme=light');
   await page.locator('#exams-status').getByText(/已读取/).waitFor();
   const grade=page.locator(finished?'.u33-grade-card':'.u33-grade-entry');
   const warning=grade.getByText(failure,{exact:true});
   await warning.waitFor({timeout:10000});
   const loggedIn=async()=>{
    assert.equal(await page.locator('#login-section').isVisible(),false);
    assert.equal(await page.getByRole('tab',{name:'考试',exact:true}).getAttribute('aria-selected'),'true');
    assert.match(page.url(),/\/exams/);
   };
   await loggedIn();
   await page.evaluate(()=>scrollTo(0,0));
   await page.waitForFunction(()=>document.fonts.status==='loaded');
   await page.screenshot({
    path:folder+(finished?'/grade-failure-finished-390.jpg':'/grade-failure-ongoing-390.jpg'),
    type:'jpeg',quality:87,animations:'disabled',fullPage:true,
   });
   if(finished)await grade.getByRole('button',{name:'全部成绩 ›',exact:true}).click();
   else await grade.click();
   await page.locator('.u33-grade-term-results').getByText(failure,{exact:true}).waitFor();
   await page.keyboard.press('Escape');
   await page.evaluate(()=>{window.gradeHttp=200;});
   await page.locator('#exams-refresh').click();
   const count=finished?grade.locator('.u33-grade-summary>p strong').getByText(/^1\//):grade.getByText(/1 门已出分/);
   await count.waitFor();
   assert.equal(await warning.count(),0);
   await page.evaluate(()=>{window.gradeHttp=502;});
   await page.locator('#exams-refresh').click();
   await warning.waitFor();
   await count.waitFor();
   await loggedIn();
   assert.deepEqual(errors,[]);
   if(!finished){
    await page.evaluate(()=>{window.examHttp=401;});
    await page.locator('#exams-refresh').click();
    await page.locator('#login-section').waitFor({state:'visible',timeout:10000});
   }
   await page.close();
  }
  console.log('Grade 401 keeps the session (regular and finished), retry clears the message, 502 retains cached scores, exam 401 still prompts for login.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
