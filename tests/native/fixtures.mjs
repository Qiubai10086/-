// Entirely fictional upstream payloads, shared unchanged with the Python runner.
const html=(text,extra={})=>({text,...extra});
const json=(data,extra={})=>({data,mime:'application/json',...extra});
export const config={account:'synthetic-account',defaults:{xnm:'2026',xqm:'3'}};
export const configuration=`<form id="searchForm"><input name="fwzt" value="k"><input name="xnm" value="2026"><input name="xqm" value="3"></form><select id="lh"><option value="">全部</option><option value="11">测试楼 &amp; 东楼</option></select><script>var dqzc= parseInt("8"); var dqxq= parseInt("1"); ZXRQ=2026-10-26;ZDRQ=2027-01-17;</script>`;
const vpn='<form action="/users/sign_in"><input name="authenticity_token" value="synthetic-csrf"><input name="user[login]"><input name="user[password]"></form>';
const login='<form action="/xtgl/login_slogin.html"><input name="csrftoken" value="synthetic-csrf"><input name="yhm"><input name="mm"></form>';
export const modulus=Buffer.alloc(128,255).toString('base64'),exponent='AQAB';
export const ttPage='<form id="ajaxForm"><input id="xsdm" value="synthetic-selector"><input id="sfxyyzm" value="0"><input id="xskbcxsfklsx" value="1"><input id="kbddsfxsxq" value="1"><input id="kbsfxslh" value="1"><button id="search_go"></button></form>';
export const course={kcmc:'合成课程<br>甲',xm:'测试教师',cdmc:'C101',xqmc:'测试校区',lh:'合成楼',xqj:'1',jcor:'1-2',jcs:'99',jc:'1-2节',zcd:'1-16周(单)',jxbsftkbj:'1',sxbj:'0'};
export const ttData={xsxx:{XNMC:'2026-2027',XQMMC:'1',XNM:'2026',XQM:'3',XH:'synthetic-account',XM:'虚构同学'},xkkg:true,jfckbkg:true,xnxqsfkz:'false',kbList:[course],sjkList:[],jxhjkcList:[]};
export const exPage='<input id="isXs" value="true"><input id="xh_id" value="synthetic-internal"><input id="xskszh" value="1"><select id="cx_xnm"></select><select id="cx_xqm"></select><table id="tabGrid"></table>';
export const exam={kcmc:'合成考试 &amp; 甲',kssj:'2026-12-01 09:00-11:00',cdmc:'合成楼101',zwh:'12',ksmc:'期末考试',ksbz:'带证件',ksfs:'闭卷',khfs:'考试',xnm:'2026',xqm:'3',xh_id:'synthetic-internal',xh:'synthetic-account'};
export const room={cdbh:'TEST-101',cdmc:'合成楼101',lh:'11',xqmc:'测试校区',zws:60};
export const grid=(items,currentPage=1,totalPage=1,totalResult=items.length)=>({items,currentPage,totalPage,totalResult});
const authResponses=()=>[html(vpn),html('VPN ok'),html(login),json({modulus,exponent}),html('JW ok'),html(configuration)];
const timetable=(name,data=ttData,page=ttPage,extra=[])=>({name,operation:'timetable',config,responses:[html(page),json(data),...extra]});
const exams=(name,data=grid([exam]),page=exPage,extra=[])=>({name,operation:'exams',config,responses:[html(page),json(data),...extra]});
export const cases=[
  {name:'auth-success',operation:'auth',responses:authResponses()},
  {name:'auth-redirect-303',operation:'auth',responses:[html(vpn),{status:303,location:'/landing'},html('VPN ok'),...authResponses().slice(2)]},
  {name:'auth-vpn-password-error',operation:'auth',responses:[html(vpn),html(vpn)]},
  {name:'auth-jw-password-error',operation:'auth',responses:[...authResponses().slice(0,4),html(login)]},
  {name:'auth-captcha',operation:'auth',responses:[html(vpn),html('VPN ok'),html(login.replace('</form>','<input name="yzm"></form>'))]},
  {name:'auth-vpn-foreign-form',operation:'auth',responses:[html(vpn.replace('/users/sign_in','https://outside.invalid/steal'))]},
  {name:'auth-jw-foreign-form',operation:'auth',responses:[html(vpn),html('VPN ok'),html(login.replace('/xtgl/login_slogin.html','https://outside.invalid/steal')),json({modulus,exponent})]},
  {name:'auth-expired-config',operation:'auth',responses:[...authResponses().slice(0,5),html(login)]},
  {name:'config',operation:'configuration',responses:[html(configuration)]},
  {name:'config-expired',operation:'configuration',responses:[html(login)]},
  ...['1-16周','1-16周(单)','第1–8周（双）,10周','1、3、5周','2-6双周','集中安排','60周','61周','4-2周',''].map(value=>({name:'weeks:'+value,operation:'weeks',value})),
  {name:'rsa-utf8-padding',operation:'rsa',value:'合成密码',modulus,exponent},
  {name:'rooms-paginated',operation:'rooms',responses:[json(grid([room],1,2,2)),json(grid([{...room,cdbh:'TEST-102',cdmc:'合成楼102'}],2,2,2))]},
  {name:'rooms-empty',operation:'rooms',responses:[json(grid([],1,0,0))]},
  {name:'rooms-duplicate',operation:'rooms',responses:[json(grid([room],1,2,2)),json(grid([room],2,2,2))]},
  {name:'rooms-totals-change',operation:'rooms',responses:[json(grid([room],1,2,2)),json(grid([],2,2,3))]},
  {name:'rooms-incomplete',operation:'rooms',responses:[json(grid([room],1,1,2))]},
  {name:'rooms-expired',operation:'rooms',responses:[html('',{status:401})]},
  {name:'rooms-login-page',operation:'rooms',responses:[html(login)]},
  {name:'rooms-http-failure',operation:'rooms',responses:[html('',{status:503})]},
  {name:'rooms-missing-identity',operation:'rooms',responses:[json(grid([{cdmc:'合成楼'}]))]},
  {name:'rooms-bad-schema',operation:'rooms',responses:[json({items:[]})]},
  timetable('timetable-normal'),
  timetable('timetable-empty',{...ttData,kbList:[]}),
  timetable('timetable-unplaced',{...ttData,kbList:[{...course,xqj:'待定',jcor:'待定',zcd:'集中安排',jc:'另行通知'}]}),
  timetable('timetable-extras',{...ttData,sjkList:[{sfsjk:'1',sjkcgs:'实践<br>17周'},{sfsjk:'0',qtkcgs:'其它'}],jxhjkcList:[{jxhjkcgs:'教学环节'}]}),
  timetable('timetable-labs',ttData,ttPage+'<table id="sycjlrtabGrid"></table><table id="kfxsycjlrtabGrid"></table>',[json(grid([{xmz_id:'a',kcmc:'实验一',sksjdd:'周三'}],1,2,2),{expectedPath:'/xssygl/sykbcx_cxSykbcxxsIndex.html',expectedPage:'1'}),json(grid([{xmz_id:'b',kcmc:'实验二'}],2,2,2),{expectedPath:'/xssygl/sykbcx_cxSykbcxxsIndex.html',expectedPage:'2'}),json(grid([{id:'c',xmmc:'开放实验',sysmc:'实验室'}]),{expectedPath:'/jssygl/sykbcx_cxKfxSykbcxIndex.html',expectedPage:'1'})]),
  timetable('timetable-lab-duplicate',ttData,ttPage+'<table id="sycjlrtabGrid"></table>',[json(grid([{xmz_id:'a',kcmc:'实验一'}],1,2,2)),json(grid([{xmz_id:'a',kcmc:'实验一'}],2,2,2))]),
  timetable('timetable-captcha',ttData,ttPage.replace('id="sfxyyzm" value="0"','id="sfxyyzm" value="1"')),
  timetable('timetable-login-page',ttData,login),
  timetable('timetable-unavailable',{...ttData,xkkg:false}),
  timetable('timetable-flags-missing',{...ttData,jfckbkg:null}),
  timetable('timetable-other-account',{...ttData,xsxx:{...ttData.xsxx,XH:'another-synthetic'}}),
  timetable('timetable-other-term',{...ttData,xsxx:{...ttData.xsxx,XQM:'12'}}),
  timetable('timetable-bad-field',{...ttData,kbList:[{...course,kcmc:{bad:true}}]}),
  exams('exams-normal'),exams('exams-empty',grid([],1,0,0)),
  exams('exams-unarranged',grid([]),exPage+'<table id="wpkskcGrid"></table>',[json(grid([{kcmc:'待定考试',ksmc:'期末',ksfs:'闭卷'}]))]),
  exams('exams-paginated',grid([exam],1,2,2),exPage,[json(grid([{...exam,kcmc:'另一场考试'}],2,2,2))]),
  exams('exams-duplicate',grid([exam],1,2,2),exPage,[json(grid([exam],2,2,2))]),
  exams('exams-wrong-account',grid([{...exam,xh:'different-synthetic'}])),
  exams('exams-wrong-internal',grid([{...exam,xh_id:'different-id'}])),
  exams('exams-wrong-term',grid([{...exam,xnm:'2025'}])),
  exams('exams-no-seat',grid([exam]),exPage.replace('id="xskszh" value="1"','id="xskszh" value="0"')),
  exams('exams-incomplete',grid([exam],1,1,2)),exams('exams-bool-page',{...grid([exam]),totalPage:true}),
  exams('exams-login-page',grid([]),login),exams('exams-not-open',grid([]),exPage.replace('value="true"','value="false"')),
];
