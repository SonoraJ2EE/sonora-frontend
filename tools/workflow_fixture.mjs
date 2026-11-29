import {createAdminRepository} from '../src/features/admin/api/admin-repository.js';
// Local HTTP contract fixture, not authentication or storage for production.
// node tools/workflow_fixture.mjs --port 8771
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createAccountRepository,createDemoWorkspace} from '../src/features/account/api/account-repository.js';
import {createStudioRepository} from '../src/features/artist/api/studio-repository.js';
import {createSonoraRepository} from '../src/shared/api/sonora-repository.js';
import {normalizeListening} from '../src/features/music/api/listening-repository.js';
import {createPremiumRepository} from '../src/features/subscription/api/premium-repository.js';
import {demoCatalog} from '../src/features/music/api/demo-catalog.js';
import {createEngagementRepository} from '../src/features/engagement/api/engagement-repository.js';
import {createAlbumRepository} from '../src/features/artist/api/album-repository.js';
import {createSecurityRepository} from '../src/features/account/api/security-repository.js';
import {extendedCatalog} from '../src/features/music/api/extended-catalog.js';
const values=new Map();const storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
const workspace=createDemoWorkspace(storage);const account=createAccountRepository({}, {storage,workspace});const studio=createStudioRepository({}, {storage,workspace});
const root=fileURLToPath(new URL('../',import.meta.url));const src=path.join(root,'src');
const portIndex=process.argv.indexOf('--port');const port=portIndex>=0?Number(process.argv[portIndex+1]):8771;
let csrf='fixture-csrf-1';let control={};const replay=new Map();let requestCount=0;
const wav=Buffer.alloc(44+8000*2*60);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
const server=http.createServer(async(req,res)=>{
    const url=new URL(req.url,`http://127.0.0.1:${port}`);const route=url.pathname;
    const send=(value,status=200,type='application/json')=>{const body=type==='application/json'?Buffer.from(JSON.stringify(value)):Buffer.isBuffer(value)?value:Buffer.from(value);res.writeHead(status,{'Content-Type':type,'Content-Length':body.length,'Cache-Control':'no-store'});res.end(body);};
    try {
        if(route==='/') {
            const index=await readFile(path.join(src,'features/home/pages/index.html'),'utf8');const views=[];
            for(const [,name] of index.matchAll(/th:replace="~\{(features\/[^ ]+) :: view\}"/g)){const template=await readFile(path.join(src,`${name}.html`),'utf8');views.push(template.slice(template.indexOf('<section th:fragment="view"'),template.lastIndexOf('</section>')+10));}
            let layout=await readFile(path.join(src,'app/layouts/demo.html'),'utf8');layout=layout.replace('<div th:replace="${content}"></div>',views.join('\n')).replace('</head>','<script>window.SONORA_CONFIG={mode:"api",apiBase:"/api",paymentHosts:[]};</script></head>').replace('<body class="listening-app">','<body class="listening-app"><div class="fixture-label">HTTP API fixture · Dữ liệu kiểm thử, không xác thực hay thanh toán thật</div>');send(layout,200,'text/html; charset=utf-8');return;
        }
        if(route.startsWith('/assets/') || route.startsWith('/images/')) {
            const base=route.startsWith('/assets/')?src:path.join(root,'public');const target=path.resolve(base,decodeURIComponent(route.startsWith('/assets/')?route.slice(8):route.slice(1)));
            if(!target.startsWith(`${base}${path.sep}`) || target.split(path.sep).includes('tests')) {send({},404);return;}
            const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};send(await readFile(target),200,types[path.extname(target)]||'application/octet-stream');return;
        }
        if(route==='/fixture-audio.wav') {
            if(req.headers.range){const match=/bytes=(\d+)-(\d*)/.exec(req.headers.range);const start=Number(match?.[1]||0),end=Math.min(Number(match?.[2]||wav.length-1),wav.length-1);if(start>=wav.length){res.writeHead(416);res.end();return;}res.writeHead(206,{'Content-Type':'audio/wav','Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${wav.length}`,'Content-Length':end-start+1});res.end(wav.subarray(start,end+1));return;}
            res.setHeader('Accept-Ranges','bytes');send(wav,200,'audio/wav');return;
        }
        let raw=Buffer.alloc(0);if(req.method!=='GET'){const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>106*1024*1024)throw Object.assign(new Error('large'),{status:413});chunks.push(chunk);}raw=Buffer.concat(chunks);}
        const body=req.headers['content-type']?.includes('application/json') && raw.length?JSON.parse(raw):{};
        if(route==='/fixture/control' && req.method==='POST') {
            if(body.identity)await account.useDemoIdentity(body.identity);
            if(body.logout)await account.logout();
            if(body.reset){values.clear();replay.clear();}
            if(body.adminSeed)await createAdminRepository({}, {storage,workspace}).seedDemo();
            if(body.addSession)await createSecurityRepository({}, {storage,workspace}).addDemoSession();
            if(body.nearExpiry){const owner=await account.getSession();if(owner)storage.setItem(`sonora.premium.demo.v1.${owner.id}`,JSON.stringify({subscription:{status:'ACTIVE',expiresAt:new Date(Date.now()+2*86400000).toISOString()}}));}
            control={...body};send({ok:true});return;
        }
        requestCount++;
        if(control.failPath && route===control.failPath){const failure=control;control={};send({fieldErrors:failure.fieldErrors||{}},failure.status||503);return;}
        if(req.method!=='GET' && req.headers['x-csrf-token']!==csrf){send({fieldErrors:{}},403);return;}
        const user=await account.getSession();const publicRoute=route==='/api/catalog' || route.startsWith('/api/auth/') || route.startsWith('/api/playlists/shared/') || route==='/api/users' || route.startsWith('/api/users/') || route.startsWith('/api/releases/') || route==='/api/subscriptions/plans' || /^\/api\/songs\/[^/]+\/stream-url$/.test(route);
        if(!user && !publicRoute){send({},401);return;}
        let multipart=null;
        if(req.headers['content-type']?.includes('multipart/form-data'))multipart=await new Request('http://fixture/upload',{method:'POST',headers:{'content-type':req.headers['content-type']},body:raw}).formData();
        const hash=createHash('sha256');if(multipart){for(const [name,value]of multipart){hash.update(name);if(typeof value==='string')hash.update(value);else{hash.update(value.name);hash.update(Buffer.from(await value.arrayBuffer()));}}}else hash.update(raw);
        const identityKey=req.headers['idempotency-key'];const replayKey=identityKey?`${user?.id}:${req.method}:${route}:${identityKey}`:null;const fingerprint=hash.digest('hex');
        if(replayKey && replay.has(replayKey)){const saved=replay.get(replayKey);if(saved.fingerprint!==fingerprint){send({},409);return;}send(saved.result);return;}
        let result;
        const publicCatalog=extendedCatalog(demoCatalog,workspace.read());publicCatalog.tracks=publicCatalog.tracks.map(track=>({...track,audioUrl:'/fixture-audio.wav',duration:60}));
        const config={userId:user?.id};const music=createSonoraRepository(config,{storage,catalogSeed:publicCatalog});await music.getCatalog();
        const premium=createPremiumRepository(config,{storage});
        const engagement=createEngagementRepository(config,{storage,workspace,catalog:publicCatalog});
        const releases=createAlbumRepository(config,{storage,workspace});
        const security=createSecurityRepository(config,{storage,workspace});
        const admin=createAdminRepository(config,{storage,workspace});
        const filter={...Object.fromEntries(url.searchParams),page:Number(url.searchParams.get('page')||0),attention:url.searchParams.get('attention')==='true'};
        if(req.method==='GET') {
            if(route==='/api/auth/session')result={user,csrf:{token:csrf,headerName:'X-CSRF-TOKEN'}};
            else if(route==='/api/admin/access/me')result=await admin.access();
            else if(route==='/api/admin/overview')result=await admin.overview();
            else if(route==='/api/admin/directory')result=await admin.users(filter);
            else if(/^\/api\/admin\/directory\/[^/]+$/.test(route))result=await admin.user(route.split('/').at(-1));
            else if(/^\/api\/admin\/artist-applications\/[^/]+$/.test(route))result=await admin.application(route.split('/').at(-1));
            else if(/^\/api\/admin\/(reports|appeals)\/[^/]+$/.test(route))result=await admin.case(route.split('/').at(-1),route.includes('/appeals/'));
            else if(route==='/api/admin/payments')result=await admin.billing(filter);
            else if(/^\/api\/admin\/payments\/[^/]+$/.test(route))result=await admin.order(route.split('/').at(-1));
            else if(route==='/api/admin/audit')result=await admin.audit(filter);
            else if(/^\/api\/admin\/audit\/[^/]+$/.test(route))result=await admin.auditEntry(route.split('/').at(-1));
            else if(route==='/api/admin/access/members')result=await admin.members();
            else if(route==='/api/catalog')result=control.emptyCatalog?{tracks:[],artists:[],albums:[],collections:[]}:publicCatalog;
            else if(route==='/api/me/library')result=await music.getLibrary();
            else if(route==='/api/me/settings')result=await account.getSettings();
            else if(route==='/api/me/listening'){const saved=storage.getItem(`sonora.listening.demo.v1.${user.id}`);result=saved?JSON.parse(saved):{history:[],recentSearches:[],version:0};}
            else if(route==='/api/artist/application')result=await studio.getApplication();
            else if(route==='/api/artist/songs')result=await studio.getSubmissions();
            else if(/^\/api\/artist\/songs\/[^/]+$/.test(route))result=await studio.getSubmission(route.split('/').at(-1));
            else if(route==='/api/admin/songs')result=await studio.adminSongs(filter);
            else if(route==='/api/admin/users')result=await studio.adminUsers(filter);
            else if(route==='/api/admin/artist-applications')result=await studio.adminApplications(filter);
            else if(/^\/api\/admin\/songs\/[^/]+$/.test(route))result=await studio.getSubmission(route.split('/').at(-1),true);
            else if(/^\/api\/playlists\/shared\/[^/]+$/.test(route))result=await music.getSharedPlaylist(route.split('/').at(-1));
            else if(/^\/api\/songs\/[^/]+\/stream-url$/.test(route))result={url:'/fixture-audio.wav'};
            else if(route==='/api/subscriptions/plans')result=await premium.getPlans();
            else if(route==='/api/subscriptions/me')result=await premium.getSubscription();
            else if(route==='/api/payments')result=await premium.getOrders();
            else if(/^\/api\/payments\/[^/]+$/.test(route))result=await premium.getOrder(route.split('/').at(-1));
            else if(route==='/api/fixture-stats')result={requests:requestCount};
            else if(route==='/api/me/notifications')result=await engagement.notifications();
            else if(route==='/api/users')result=await engagement.community(filter);
            else if(/^\/api\/users\/[^/]+$/.test(route))result=await engagement.publicProfile(route.split('/').at(-1));
            else if(route==='/api/me/following')result=await engagement.following();
            else if(route==='/api/me/onboarding')result=await engagement.preferences();
            else if(route==='/api/me/reports')result=await engagement.myCases(false);
            else if(route==='/api/me/appeals')result=await engagement.myCases(true);
            else if(route==='/api/admin/reports')result=await engagement.cases(false,filter);
            else if(route==='/api/admin/appeals')result=await engagement.cases(true,filter);
            else if(route==='/api/artist/albums')result=await releases.list();
            else if(/^\/api\/artist\/albums\/[^/]+$/.test(route))result=await releases.get(route.split('/').at(-1));
            else if(/^\/api\/releases\/[^/]+$/.test(route))result=await releases.publicRelease(route.split('/').at(-1));
            else if(route==='/api/me/sessions')result=await security.sessions();
            else if(route==='/api/me/email-change')result=await security.pendingEmail();
        } else if(req.method==='POST') {
            if(route==='/api/auth/login'){const logged=await account.login(body);csrf=`fixture-csrf-${crypto.randomUUID()}`;result={user:logged,csrf:{token:csrf,headerName:'X-CSRF-TOKEN'}};}
            else if(route==='/api/auth/register')result=await account.register({...body,terms:body.termsAccepted,confirmPassword:body.password});
            else if(route==='/api/auth/forgot-password')result=await account.forgot(body);
            else if(route==='/api/auth/resend-verification')result=await account.resendVerification(body);
            else if(route==='/api/auth/reset-password')result=await account.reset({...body,confirmPassword:body.password});
            else if(route==='/api/auth/verify-email')result=await account.verify(body.token);
            else if(route==='/api/auth/logout'){await account.logout();result={ok:true};}
            else if(/^\/api\/admin\/payments\/[^/]+\/review$/.test(route))result=await admin.requestReconciliation(route.split('/').at(-2),{...body,requestId:identityKey});
            else if(route==='/api/me/password')result=await account.changePassword({...body,confirmPassword:body.password});
            else if(route==='/api/me/avatar')result=await account.updateAvatar(multipart.get('avatar'));
            else if(route==='/api/me/playlists'){if((await music.getLibrary()).playlists.length>=5 && (await premium.getSubscription()).status!=='ACTIVE'){send({},403);return;}const created=await music.createPlaylist(body,await music.getLibrary());result=created.library.playlists.find(item=>item.id===created.playlistId);}
            else if(route==='/api/artist/application')result=await studio.apply(body,identityKey);
            else if(route==='/api/artist/songs' || /^\/api\/artist\/songs\/[^/]+\/resubmit$/.test(route)){
                const metadata=JSON.parse(await multipart.get('metadata').text());
                result=await studio.submitSong(metadata,{audio:multipart.get('audio'),cover:multipart.get('cover'),requestId:identityKey,existingId:route==='/api/artist/songs'?undefined:route.split('/').at(-2),version:metadata.version});
                result={...result,audioUrl:'/fixture-audio.wav'};
            }
            else if(/^\/api\/admin\/songs\/[^/]+\/(approve|reject|block|unblock)$/.test(route))result=await studio.moderate(route.split('/').at(-2),route.split('/').at(-1),{note:body.moderationNote,version:body.version});
            else if(/^\/api\/admin\/artist-applications\/[^/]+\/(approve|reject|request-changes)$/.test(route))result=await studio.reviewApplication(route.split('/').at(-2),route.split('/').at(-1),{note:body.moderationNote,version:body.version});
            else if(/^\/api\/admin\/users\/[^/]+\/(lock|unlock)$/.test(route))result=await studio.setLocked(route.split('/').at(-2),route.endsWith('/lock'));
            else if(route==='/api/subscriptions/cancel')result=await premium.cancelRenewal();
            else if(route==='/api/auth/confirm-email-change')result=await security.confirmEmail(body.token);
            else if(route==='/api/me/notifications/read-all')result=await engagement.readAll();
            else if(/^\/api\/me\/notifications\/[^/]+\/read$/.test(route))result=await engagement.readNotification(route.split('/').at(-2));
            else if(route==='/api/me/reports')result=await engagement.report(body,identityKey);
            else if(route==='/api/me/appeals')result=await engagement.appeal(body,identityKey);
            else if(/^\/api\/admin\/(reports|appeals)\/[^/]+\/resolve$/.test(route))result=await engagement.resolveCase(route.split('/').at(-2),{...body,appeal:route.includes('/appeals/')});
            else if(route==='/api/artist/albums'){const metadata=JSON.parse(await multipart.get('metadata').text());result=await releases.save(metadata,{cover:multipart.get('cover'),requestId:identityKey});}
            else if(/^\/api\/artist\/albums\/[^/]+\/(publish|unpublish)$/.test(route))result=await releases.setPublished(route.split('/').at(-2),route.endsWith('/publish'),body.version);
            else if(route==='/api/me/sessions/revoke-others')result=await security.revokeOthers();
            else if(/^\/api\/me\/sessions\/[^/]+\/revoke$/.test(route))result=await security.revoke(route.split('/').at(-2));
            else if(route==='/api/me/email-change')result=await security.changeEmail(body,identityKey);
        } else if(req.method==='PATCH' && route==='/api/me/profile')result=await account.updateProfile(body);
        else if(req.method==='PUT') {
            if(/^\/api\/admin\/directory\/[^/]+\/lock$/.test(route))result=await admin.setLock(route.split('/').at(-2),body);
            else if(/^\/api\/admin\/access\/members\/[^/]+$/.test(route))result=await admin.setMember(route.split('/').at(-1),body);
            else if(route==='/api/me/settings')result=await account.saveSettings(body);
            else if(route==='/api/me/library')result=await music.saveLibrary({...body,playlists:(await music.getLibrary()).playlists});
            else if(/^\/api\/me\/playlists\/[^/]+$/.test(route)){const library=await music.getLibrary();const target=route.split('/').at(-1);if(library.playlists.find(item=>item.id===target)?.version!==body.version){send({},409);return;}const next=await music.updatePlaylist(target,body,library);result=next.playlists.find(item=>item.id===target);}
            else if(route==='/api/me/listening'){const key=`sonora.listening.demo.v1.${user.id}`;const previous=JSON.parse(storage.getItem(key)||'{"version":0}');if(body.version!==previous.version){send({},409);return;}result={...normalizeListening(body,publicCatalog.tracks.map(track=>track.id)),version:body.version+1};storage.setItem(key,JSON.stringify(result));}
            else if(route==='/api/me/public-profile')result=await engagement.setPublic(body.isPublic);
            else if(/^\/api\/users\/[^/]+\/follow$/.test(route))result=await engagement.follow(route.split('/').at(-2),body.following);
            else if(route==='/api/me/onboarding')result=await engagement.savePreferences(body);
            else if(/^\/api\/artist\/albums\/[^/]+$/.test(route)){const metadata=JSON.parse(await multipart.get('metadata').text());result=await releases.save(metadata,{cover:multipart.get('cover'),requestId:identityKey,key:route.split('/').at(-1)});}
        } else if(req.method==='DELETE'){
            if(/^\/api\/me\/playlists\/[^/]+$/.test(route)) {const library=await music.getLibrary();const target=route.split('/').at(-1);if(String(library.playlists.find(item=>item.id===target)?.version)!==req.headers['if-match']){send({},409);return;}await music.deletePlaylist(target,library);result={deleted:true};}
            else if(/^\/api\/artist\/albums\/[^/]+$/.test(route)){await releases.remove(route.split('/').at(-1),Number(req.headers['if-match']));result={deleted:true};}
            else if(route==='/api/me/account')result=await security.deleteAccount(body);
        }
        if(result===undefined){send({},404);return;}
        const preview=value=>value?.uploaderId?{...value,audioUrl:'/fixture-audio.wav'}:value?.ownerId&&Array.isArray(value.tracks)?{...value,tracks:value.tracks.map(track=>({...track,audioUrl:'/fixture-audio.wav'}))}:value;
        if(Array.isArray(result))result=result.map(preview);else if(result?.items)result={...result,items:result.items.map(preview)};else result=preview(result);
        if(replayKey)replay.set(replayKey,{fingerprint,result});send(result);
    }catch(error){send({fieldErrors:error.fields || {}},error.status || (error.code==='ENOENT'?404:422));}
});
server.listen(port,'127.0.0.1',()=>console.log(`Sonora workflow HTTP fixture http://127.0.0.1:${server.address().port} · no real authentication, email, payment or uploaded media storage`));
