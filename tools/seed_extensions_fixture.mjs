// Development fixture only. Creates actual API test requests, never production data.
import {createAccountRepository} from '../src/features/account/api/account-repository.js';
import {createStudioRepository} from '../src/features/artist/api/studio-repository.js';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8771');
if(!['127.0.0.1','localhost'].includes(origin.hostname)||origin.protocol!=='http:')throw new Error('Only a local HTTP contract fixture can be seeded.');
let csrf='';const fetcher=async(url,options)=>{const response=await fetch(url,options);if(response.ok&&response.headers.get('content-type')?.includes('application/json')){const data=await response.clone().json();if(data?.csrf)csrf=data.csrf.token;}return response;};
const config={mode:'api',apiBase:`${origin.origin}/api`,csrfToken:()=>csrf};const account=createAccountRepository(config,{fetcher});const studio=createStudioRepository(config,{fetcher});
const identity=async value=>{const response=await fetch(`${origin.origin}/fixture/control`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identity:value})});if(!response.ok)throw new Error('The server is not the contract fixture.');await account.getSession();};
const rows=[];
for(const [index,title]of ['Bản nhạc đầu tiên','Bản nhạc thứ hai','Bài cần xem xét lại'].entries()){
    await identity('demo-artist');const pending=await studio.submitSong({title,album:'',genre:'Acoustic',lyrics:'Lời bài minh họa',rightsConfirmed:true},{audio:new File([new Uint8Array([1,2,3])],'test.wav',{type:'audio/wav'}),requestId:crypto.randomUUID()});
    await identity('demo-admin');let value=await studio.moderate(pending.id,'approve',{version:pending.version});if(index===2)value=await studio.moderate(value.id,'block',{version:value.version,note:'Bài minh họa để kiểm tra luồng khiếu nại.'});rows.push({id:value.id,title:value.title,status:value.status});
}
await identity('demo-artist');console.log(JSON.stringify({user:'demo-artist',songs:rows},null,2));
