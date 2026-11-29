import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountRepository,normalizeUser,validateAccountForm} from '../../features/account/api/account-repository.js';
import {createStudioRepository,validateUpload,validateCover} from '../../features/artist/api/studio-repository.js';
import {createListeningRepository} from '../../features/music/api/listening-repository.js';
import {createSonoraRepository} from '../../shared/api/sonora-repository.js';
import {createHttpClient} from '../../shared/api/http-client.js';
import {safeDestination,safeUrl} from '../../shared/ui/format.js';
import {demoCatalog} from '../../features/music/api/demo-catalog.js';
const memory=()=>{const values=new Map();return {getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),values};};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const audio=()=>new File([new Uint8Array([1,2,3])],'sample.wav',{type:'audio/wav'});
const songDraft={title:'Bài thử',album:'',genre:'Acoustic',lyrics:'Lời bài hát',rightsConfirmed:true};
const appDraft={artistName:'Nghệ sĩ thử',bio:'Âm nhạc của mình',portfolioUrl:'https://example.test/work',rightsConfirmed:true};
test('account demo flows never persist passwords; logout survives reload and identities are separate',async()=>{
    const storage=memory();const repo=createAccountRepository({}, {storage});
    const initial=await repo.getSession();assert.equal(initial.role,'USER');
    await repo.logout();assert.equal(await createAccountRepository({}, {storage}).getSession(),null);
    await repo.register({email:'new@example.test',fullName:'Người mới',password:'ExamplePass9',confirmPassword:'ExamplePass9',terms:true});
    await repo.verify('demo-verify');await repo.forgot({email:'new@example.test'});await repo.reset({token:'demo-reset',password:'OtherPass9',confirmPassword:'OtherPass9'});
    const user=await repo.login({email:'new@example.test',password:'ExamplePass9'});assert.equal(user.fullName,'Người mới');assert.notEqual(user.id,initial.id);
    assert.ok(!JSON.stringify([...storage.values.values()]).includes('ExamplePass9'));assert.ok(!JSON.stringify([...storage.values.values()]).includes('OtherPass9'));
    const profile=await repo.updateProfile({fullName:'Tên mới',bio:'Giới thiệu',avatarUrl:'/images/avatar.png'});assert.equal(profile.fullName,'Tên mới');
    const settings={autoplay:false,volume:30,reducedMotion:true};await repo.saveSettings(settings);assert.deepEqual(await createAccountRepository({}, {storage}).getSettings(),settings);
});
test('account validation prevents mismatched passwords, malformed identities and unsafe redirects/media',()=>{
    assert.throws(()=>validateAccountForm('register',{email:'bad',fullName:'X',password:'12345678',confirmPassword:'12345678'}));
    assert.throws(()=>validateAccountForm('reset',{password:'12345678',confirmPassword:'different'}));
    assert.throws(()=>normalizeUser({id:undefined,fullName:'X',email:'x',role:'ADMIN',locked:false}));
    assert.equal(safeDestination('https://evil.test'),'home');assert.equal(safeDestination('checkout/premium-month'),'checkout/premium-month');
    for(const value of ['javascript:alert(1)','//evil.test/image','http://example.test/image'])assert.equal(safeUrl(value),'');
});
test('API session is authoritative, auth errors do not use demo data, role switching is disabled',async()=>{
    const repo=createAccountRepository({mode:'api'}, {storage:{setItem(){assert.fail('API cannot persist accounts');}},fetcher:async()=>json({user:null})});
    assert.equal(await repo.getSession(),null);await assert.rejects(repo.useDemoIdentity('demo-admin'));
    await assert.rejects(createAccountRepository({mode:'api'},{fetcher:async()=>json({})}).getSession());
    await assert.rejects(createAccountRepository({mode:'api'},{fetcher:async()=>json({},401)}).getSession(),error=>error.status===401);
});
test('HTTP supports CSRF rotation, multipart boundary and structured field errors without exposing server messages',async()=>{
    let token='one',captured;const request=createHttpClient({csrfToken:()=>token,fetcher:async(url,options)=>{captured=options;return json({fieldErrors:{title:'Tên đã tồn tại'},message:'internal secret'},422);}});
    token='two';const body=new FormData();body.append('audio',audio());
    await assert.rejects(request('/upload',{method:'POST',body}),error=>error.fields.title==='Tên đã tồn tại' && !error.message.includes('secret'));
    assert.equal(captured.headers['X-CSRF-TOKEN'],'two');assert.equal(captured.headers['Content-Type'],undefined);assert.ok(captured.body instanceof FormData);
});
test('artist request, admin rejection, resubmission and approval update the canonical role only after confirmation',async()=>{
    const storage=memory();const account=createAccountRepository({}, {storage});const repo=createStudioRepository({}, {storage,workspace:account.workspace});
    const first=await repo.apply(appDraft,'request-one');assert.equal(first.status,'PENDING');assert.equal((await account.getSession()).role,'USER');
    assert.equal((await repo.apply(appDraft,'request-one')).id,first.id);await assert.rejects(repo.apply(appDraft,'request-two'));
    await assert.rejects(repo.adminApplications(),error=>error.status===403);
    await account.useDemoIdentity('demo-admin');await assert.rejects(repo.reviewApplication(first.id,'reject',{note:'',version:0}));
    await repo.reviewApplication(first.id,'reject',{note:'Bổ sung tác phẩm',version:0});
    await account.useDemoIdentity('demo-user');const second=await repo.apply(appDraft,'request-two');
    await account.useDemoIdentity('demo-admin');await repo.reviewApplication(second.id,'approve',{version:0});
    await assert.rejects(repo.reviewApplication(second.id,'approve',{version:0}),error=>error.status===409);
    await account.useDemoIdentity('demo-user');assert.equal((await account.getSession()).role,'ARTIST');
});
test('upload and moderation cover ownership, replay, required reasons, stale versions, resubmit, block/unblock',async()=>{
    const storage=memory();const account=createAccountRepository({}, {storage});const repo=createStudioRepository({}, {storage,workspace:account.workspace});
    await assert.rejects(repo.submitSong(songDraft,{audio:audio(),requestId:'one'}),error=>error.status===403);
    await account.useDemoIdentity('demo-artist');const pending=await repo.submitSong(songDraft,{audio:audio(),requestId:'one'});
    assert.equal((await repo.submitSong(songDraft,{audio:audio(),requestId:'one'})).id,pending.id);assert.equal((await repo.getSubmissions()).length,1);
    await account.useDemoIdentity('demo-admin');await assert.rejects(repo.moderate(pending.id,'reject',{note:'',version:pending.version}));
    const rejected=await repo.moderate(pending.id,'reject',{note:'Sửa lời bài hát',version:pending.version});
    await account.useDemoIdentity('demo-artist');await assert.rejects(repo.submitSong(songDraft,{requestId:'two',existingId:pending.id,version:0}),error=>error.status===409);
    const revised=await repo.submitSong({...songDraft,title:'Bản chỉnh sửa'},{requestId:'two',existingId:pending.id,version:rejected.version});
    await account.useDemoIdentity('demo-user');await assert.rejects(repo.getSubmission(pending.id),error=>error.status===403);
    await account.useDemoIdentity('demo-admin');const approved=await repo.moderate(pending.id,'approve',{version:revised.version});assert.equal(approved.status,'ACTIVE');
    await assert.rejects(repo.moderate(pending.id,'approve',{version:approved.version}),error=>error.status===409);
    const blocked=await repo.moderate(pending.id,'block',{note:'Vi phạm quyền tác giả',version:approved.version});assert.equal(blocked.status,'BLOCKED');
    assert.equal((await repo.moderate(pending.id,'unblock',{version:blocked.version})).status,'ACTIVE');
});
test('admin user lock rejects self-lock, prevents locked demo login and supports unlock',async()=>{
    const storage=memory();const account=createAccountRepository({}, {storage});const repo=createStudioRepository({}, {storage,workspace:account.workspace});await account.useDemoIdentity('demo-admin');
    await assert.rejects(repo.setLocked('demo-admin',true));assert.equal((await repo.setLocked('demo-user',true)).locked,true);
    await assert.rejects(account.login({email:'minhanh@example.test',password:'testpass9'}),error=>error.status===403);
    await repo.setLocked('demo-user',false);assert.equal((await account.login({email:'minhanh@example.test',password:'testpass9'})).id,'demo-user');
});
test('file validation rejects oversized audio and incorrect image types before network',()=>{
    assert.throws(()=>validateUpload({name:'bad.exe',size:2}));assert.throws(()=>validateUpload({name:'sound.mp3',size:101*1024*1024}));
    assert.throws(()=>validateCover({name:'cover.svg',size:100,type:'image/svg+xml'}));validateUpload(audio());validateCover(new File(['image'],'cover.png',{type:'image/png'}));
});
test('API upload sends metadata and files as multipart with idempotency, never caller-controlled role/uploader',async()=>{
    let captured;const result={id:'song-42',uploaderId:'artist-1',title:'Bài thử',status:'PENDING',version:1,createdAt:new Date().toISOString()};
    const repo=createStudioRepository({mode:'api',csrfToken:'csrf'}, {fetcher:async(url,options)=>{captured={url,options};return json(result);}});
    await repo.submitSong({...songDraft,role:'ADMIN',uploaderId:'evil'},{audio:audio(),requestId:'attempt-one'});
    assert.equal(captured.url,'/api/artist/songs');assert.equal(captured.options.headers['Idempotency-Key'],'attempt-one');assert.equal(captured.options.headers['Content-Type'],undefined);
    const metadata=JSON.parse(await captured.options.body.get('metadata').text());assert.equal(metadata.title,'Bài thử');assert.equal(metadata.role,undefined);assert.equal(metadata.uploaderId,undefined);
});
test('API mutation rejects mismatched canonical IDs and malformed admin pagination',async()=>{
    const repo=createStudioRepository({mode:'api'},{fetcher:async()=>json({id:'different',uploaderId:'a',title:'T',status:'ACTIVE',version:1,createdAt:new Date().toISOString()})});
    await assert.rejects(repo.moderate('wanted','approve',{version:0}));await assert.rejects(repo.adminSongs());await assert.rejects(repo.getSubmission('../admin',true));
});
test('playlist edit/reorder/share/delete persist without mutating the previous snapshot or allowing foreign edits',async()=>{
    const storage=memory();const repo=createSonoraRepository({userId:'test-user'}, {storage});await repo.getCatalog();let library=await repo.getLibrary();
    const created=await repo.createPlaylist({title:'Playlist',tracks:['pho-dem','va-em']},library);library=created.library;const before=structuredClone(library);const list=library.playlists[0];
    library=await repo.updatePlaylist(list.id,{...list,title:'Tên mới',description:'Mô tả',visibility:'PUBLIC',tracks:['va-em','pho-dem']},library);
    assert.deepEqual(before.playlists[0].tracks,['pho-dem','va-em']);assert.deepEqual(library.playlists[0].tracks,['va-em','pho-dem']);
    const publicList=await repo.getSharedPlaylist(library.playlists[0].shareId);assert.equal(publicList.title,'Tên mới');
    const shareId=publicList.shareId;library=await repo.updatePlaylist(list.id,{...library.playlists[0],visibility:'PRIVATE'},library);await assert.rejects(repo.getSharedPlaylist(shareId));
    await assert.rejects(repo.updatePlaylist('someone-else',{...list},library));library=await repo.deletePlaylist(list.id,library);assert.equal(library.playlists.length,0);
});
test('failed playlist update/delete leave prior library untouched and cannot claim success from a malformed response',async()=>{
    const library={likes:[],saved:[],savedAlbums:[],followedArtists:[],playlists:[{id:'owned',title:'T',description:'',tracks:[],visibility:'PRIVATE',version:0}]};
    const repo=createSonoraRepository({mode:'api'}, {fetcher:async(url)=>url.endsWith('/catalog')?json(demoCatalog):json({},403)});await repo.getCatalog();const before=structuredClone(library);
    await assert.rejects(repo.updatePlaylist('owned',{...library.playlists[0]},library));await assert.rejects(repo.deletePlaylist('owned',library));assert.deepEqual(library,before);
});
test('listening history/search mutations serialize, isolate users, remove stale tracks and preserve history on search deletion',async()=>{
    const storage=memory();const repo=createListeningRepository({userId:'one'},{storage,trackIds:['a','b']});
    await Promise.all([repo.record('a',12),repo.search('Ngọt'),repo.record('b',4),repo.progress('a',20),repo.search('Ngọt')]);
    const value=await repo.get();assert.equal(value.history.length,2);assert.equal(value.history.find(item=>item.trackId==='a').positionSeconds,20);assert.deepEqual(value.recentSearches,['Ngọt']);
    await repo.clearSearches();assert.equal((await repo.get()).history.length,2);
    assert.equal((await createListeningRepository({userId:'two'},{storage,trackIds:['a','b']}).get()).history.length,0);
    assert.equal((await createListeningRepository({userId:'one'},{storage,trackIds:['b']}).get()).history.length,1);
    await repo.clearHistory();assert.equal((await repo.get()).history.length,0);
});
test('listening API errors and malformed revisions do not report local success',async()=>{
    const initial={history:[],recentSearches:[],version:2};const repo=createListeningRepository({mode:'api'},{trackIds:['a'],fetcher:async(url,options)=>options.method==='GET'?json(initial):json({},409)});
    await repo.get();await assert.rejects(repo.record('a'),error=>error.status===409);assert.deepEqual(await repo.get(),initial);
    await assert.rejects(createListeningRepository({mode:'api'},{fetcher:async()=>json({history:[],recentSearches:[]})}).get());
});

test('avatar upload validates raster files and profile APIs reject another user identity',async()=>{
    const storage=memory();const account=createAccountRepository({}, {storage});
    await assert.rejects(account.updateAvatar(new File(['svg'],'image.svg',{type:'image/svg+xml'})));
    const updated=await account.updateAvatar(new File([new Uint8Array([1,2,3])],'image.png',{type:'image/png'}));assert.match(updated.avatarUrl,/^data:image\/png;base64,/);
    assert.equal((await createAccountRepository({}, {storage}).getSession()).avatarUrl,updated.avatarUrl);
    const user={id:'me',fullName:'Me',email:'me@example.test',role:'USER',locked:false};
    const api=createAccountRepository({mode:'api'},{fetcher:async url=>json(url.endsWith('/auth/session')?{user}:{...user,id:'someone-else'})});
    await api.getSession();await assert.rejects(api.updateProfile({fullName:'Name',bio:''}));
});

test('admin mutations require the requested state in the server confirmation',async()=>{
    const user={id:'target',fullName:'User',email:'user@example.test',role:'USER',locked:false};
    const api=createStudioRepository({mode:'api'},{fetcher:async()=>json(user)});
    await assert.rejects(api.setLocked('target',true));
    const pending={id:'song',uploaderId:'artist',title:'Song',status:'PENDING',version:0,createdAt:new Date().toISOString()};
    const songs=createStudioRepository({mode:'api'},{fetcher:async()=>json(pending)});await assert.rejects(songs.moderate('song','approve',{version:0}));
});

test('history updates require a new server revision and aborted HTTP requests reject',async()=>{
    const initial={version:0,history:[],recentSearches:[]};const repo=createListeningRepository({mode:'api'},{trackIds:['a'],fetcher:async()=>json(initial)});
    await repo.get();await assert.rejects(repo.record('a'));assert.deepEqual(await repo.get(),initial);
    const controller=new AbortController();const request=createHttpClient({fetcher:async(url,{signal})=>new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));})});
    const pending=request('/upload',{method:'POST',body:{},signal:controller.signal});controller.abort();await assert.rejects(pending,error=>error.message.includes('lịch sử'));
});
