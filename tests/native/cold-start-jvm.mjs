// JVM invokes the actual foreground JS entry with a fake SchoolHttp boundary.
// No Android device, credentials, network, or duplicate login implementation.
import {createNativeApi} from '../../web/native/api.mjs';
import {cases,configuration} from './fixtures.mjs';
const mode=process.argv[2];if(!['valid','expired'].includes(mode))throw Error('Unknown fictional cold-start case');
const responses=mode==='valid'?[{text:configuration}]:[{status:401,text:''},...structuredClone(cases.find(c=>c.name==='auth-success').responses)];
const calls=[];let discarded=0;
const api=createNativeApi({async clearAll(){},async clearAccount(){},async beginSession(){return {restored:true};},async endSession(){},async discardSession(){discarded++;},async request(request){const response=responses.shift();if(!response)throw Error('Unexpected school request');calls.push({method:request.method,path:new URL(request.url).pathname});return {status:response.status??200,body:response.text??JSON.stringify(response.data),headers:{'Content-Type':response.mime||'text/html'}};}});
const value=await api('/api/connect',{account:'synthetic-account',vpnPassword:'synthetic-vpn',jwPassword:'synthetic-jw',manualLogin:false});
console.log(JSON.stringify({sessionReused:value.sessionReused,calls,discarded,unconsumedResponses:responses.length}));
