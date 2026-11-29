import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountRepository} from '../../features/account/api/account-repository.js';
import {createStudioRepository} from '../../features/artist/api/studio-repository.js';
import {createSonoraRepository} from '../../shared/api/sonora-repository.js';
import {createEngagementRepository,normalizePublicUser} from '../../features/engagement/api/engagement-repository.js';
import {createAlbumRepository,normalizeRelease} from '../../features/artist/api/album-repository.js';
import {createSecurityRepository} from '../../features/account/api/security-repository.js';
import {normalizeNotification,extensions} from '../../features/engagement/api/extension-core.js';
import {demoCatalog as catalog} from '../../features/music/api/demo-catalog.js';
const memory=()=>{const data=new Map();return {getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key),data};};
const setup=()=>{const storage=memory();const account=createAccountRepository({}, {storage});const options={storage,workspace:account.workspace};return {storage,account,workspace:account.workspace,studio:createStudioRepository({},options),engagement:createEngagementRepository({}, {...options,catalog}),albums:createAlbumRepository({},options),security:createSecurityRepository({},options)};};
const sound=()=>new File([new Uint8Array([1,2,3])],'demo.wav',{type:'audio/wav'});
const song=(title='Bản nhạc')=>({title,album:'',genre:'Acoustic',lyrics:'Lời bài',rightsConfirmed:true});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
test('API private profiles are concealed and an own-profile claim must match the session identity',async()=>{
    const f=setup();const source=await f.engagement.publicProfile('demo-artist');
    const privateValue={...source,isPublic:false,fullName:'Private name',bio:'Private bio',email:'private@example.test',playlists:[{id:'private-list',shareId:'private-share',title:'Private playlist',trackCount:1}]};
    const api=createEngagementRepository({mode:'api',userId:'demo-user'},{catalog,fetcher:async()=>json(privateValue)});
    assert.equal(normalizePublicUser(privateValue).fullName,'Hồ sơ riêng tư');
    assert.deepEqual(normalizePublicUser(privateValue).playlists,[]);
    await assert.rejects(api.publicProfile('demo-artist'),error=>error.status===404);
    const wrongOwner=createEngagementRepository({mode:'api',userId:'demo-user'},{catalog,fetcher:async()=>json({...source,isOwn:true})});
    await assert.rejects(wrongOwner.publicProfile('demo-artist'),/khớp/);
});
test('published albums join the canonical catalog and blocked tracks disappear without fabricating audio',async()=>{
    const f=setup();const trackId=await approved(f);const music=createSonoraRepository({userId:'demo-artist'},{storage:f.storage});
    const before=await music.getCatalog();assert.ok(before.tracks.some(track=>track.id===trackId));assert.equal(before.tracks.find(track=>track.id===trackId).audioUrl,null);
    let album=await f.albums.save({title:'Catalog lifecycle',description:'',trackIds:[trackId],version:0},{requestId:'catalog-release'});
    assert.ok(!(await music.getCatalog()).albums.some(item=>item.id===album.id));
    album=await f.albums.setPublished(album.id,true,album.version);assert.equal((await music.getCatalog()).tracks.find(track=>track.id===trackId).albumId,album.id);
    await f.account.useDemoIdentity('demo-admin');const row=f.workspace.read().submissions.find(item=>item.id===trackId);await f.studio.moderate(trackId,'block',{version:row.version,note:'Kiểm tra lại quyền sử dụng'});
    const blocked=await music.getCatalog();assert.ok(!blocked.tracks.some(track=>track.id===trackId));assert.deepEqual(blocked.albums.find(item=>item.id===album.id).tracks,[]);
    await f.account.useDemoIdentity('demo-artist');await f.albums.setPublished(album.id,false,album.version);assert.ok(!(await music.getCatalog()).albums.some(item=>item.id===album.id));
});
test('reports reject a shared playlist whose owner was deleted even when stale storage remains',async()=>{
    const f=setup();const state=f.workspace.read();extensions(state).deletedUserIds.push('deleted-owner');f.workspace.write(state);
    f.storage.setItem('sonora.playlists.shared.demo.v1',JSON.stringify({'stale-share':'sonora.library.v2.deleted-owner'}));
    f.storage.setItem('sonora.library.v2.deleted-owner',JSON.stringify({playlists:[{id:'stale-list',shareId:'stale-share',title:'Stale',visibility:'PUBLIC'}]}));
    await assert.rejects(f.engagement.report({targetType:'PLAYLIST',targetId:'stale-share',reason:'SPAM',details:'Stale target'},'stale-target'),error=>error.status===404);
});
async function approved(f,title='Bản nhạc',key=crypto.randomUUID()) {await f.account.useDemoIdentity('demo-artist');const pending=await f.studio.submitSong(song(title),{audio:sound(),requestId:key});await f.account.useDemoIdentity('demo-admin');await f.studio.moderate(pending.id,'approve',{version:pending.version});await f.account.useDemoIdentity('demo-artist');return pending.id;}

test('derived notices have stable IDs, persist read acknowledgments and cannot read another users notice',async()=>{
    const f=setup();const a=await f.engagement.notifications();const b=await f.engagement.notifications();assert.equal(a[0].id,b[0].id);
    assert.equal((await f.engagement.readNotification(a[0].id)).id,a[0].id);assert.ok((await f.engagement.notifications())[0].readAt);
    await f.account.useDemoIdentity('demo-artist');await assert.rejects(f.engagement.readNotification(a[0].id));
    const rows=await f.engagement.notifications();assert.notEqual(rows[0].id,a[0].id);await f.engagement.readAll();assert.ok((await f.engagement.notifications()).every(row=>row.readAt));
});
test('moderation and near-expiry notices reflect actual state, not a sample success',async()=>{
    const f=setup();await f.account.useDemoIdentity('demo-artist');const pending=await f.studio.submitSong(song(),{audio:sound(),requestId:'song-notice'});
    await f.account.useDemoIdentity('demo-admin');await f.studio.moderate(pending.id,'reject',{note:'Sửa lời bài',version:pending.version});await f.account.useDemoIdentity('demo-artist');
    assert.ok((await f.engagement.notifications()).some(row=>row.type==='MODERATION'&&row.body.includes('Sửa lời bài')));
    f.storage.setItem('sonora.premium.demo.v1.demo-artist',JSON.stringify({subscription:{status:'ACTIVE',expiresAt:new Date(Date.now()+2*86400000).toISOString()}}));
    assert.equal((await f.engagement.notifications()).filter(row=>row.type==='SUBSCRIPTION').length,1);
    await f.engagement.readAll();assert.equal((await f.engagement.notifications()).filter(row=>row.type==='SUBSCRIPTION').length,1);
});
test('public DTOs strip email, private follows remain removable and repeated follow does not inflate counts',async()=>{
    const f=setup();const profile=await f.engagement.publicProfile('demo-artist');assert.equal(profile.email,undefined);
    await assert.rejects(f.engagement.follow('demo-user',true));await f.engagement.follow('demo-artist',true);await f.engagement.follow('demo-artist',true);assert.equal((await f.engagement.publicProfile('demo-artist')).followerCount,1);
    await f.account.useDemoIdentity('demo-artist');assert.ok((await f.engagement.notifications()).some(row=>row.type==='SOCIAL'));await f.engagement.setPublic(false);
    await f.account.useDemoIdentity('demo-user');await assert.rejects(f.engagement.publicProfile('demo-artist'),error=>error.status===404);
    const hidden=(await f.engagement.following())[0];assert.equal(hidden.fullName,'Hồ sơ riêng tư');assert.equal(hidden.bio.includes('hiện không'),true);assert.equal(hidden.email,undefined);
    assert.equal((await f.engagement.follow('demo-artist',false)).following,false);assert.equal((await f.engagement.following()).length,0);
});
test('public profiles expose only public playlists and published releases',async()=>{
    const f=setup();const music=createSonoraRepository({userId:'demo-user'},{storage:f.storage});await music.getCatalog();let library=await music.getLibrary();
    const created=await music.createPlaylist({title:'Riêng tư',tracks:['pho-dem']},library);library=created.library;assert.equal((await f.engagement.publicProfile('demo-user')).playlists.length,0);
    const list=library.playlists[0];library=await music.updatePlaylist(list.id,{...list,title:'Công khai',visibility:'PUBLIC'},library);assert.equal((await f.engagement.publicProfile('demo-user')).playlists[0].title,'Công khai');
    const trackId=await approved(f);let release=await f.albums.save({title:'Album thử',description:'',trackIds:[trackId],version:0},{requestId:'release-profile'});
    assert.equal((await f.engagement.publicProfile('demo-artist')).releases.length,0);release=await f.albums.setPublished(release.id,true,release.version);assert.equal((await f.engagement.publicProfile('demo-artist')).releases[0].id,release.id);
});
test('onboarding is incomplete for a new account, merges follows without replacing a library and rejects stale saves',async()=>{
    const f=setup();await f.account.register({fullName:'Mới',email:'new-extra@example.test',password:'DemoOnly8',confirmPassword:'DemoOnly8',terms:true});const user=await f.account.login({email:'new-extra@example.test',password:'DemoOnly8'});
    const prefs=await f.engagement.preferences();assert.equal(prefs.completed,false);
    const music=createSonoraRepository({userId:user.id},{storage:f.storage});await music.getCatalog();let library=await music.getLibrary();library.likes=['va-em'];library.followedArtists=['vstra'];await music.saveLibrary(library);
    const result=await f.engagement.savePreferences({...prefs,completed:true,artistIds:['ngot'],genres:['Acoustic']});assert.deepEqual(result.library.likes,['va-em']);assert.deepEqual(result.library.followedArtists,['vstra','ngot']);assert.equal(result.preferences.version,1);
    await assert.rejects(f.engagement.savePreferences({...prefs,completed:true,artistIds:[],genres:[]}),error=>error.status===409);
    const skipped=await f.engagement.savePreferences({...result.preferences,artistIds:[],genres:[]});assert.equal(skipped.preferences.completed,true);assert.deepEqual(skipped.library.followedArtists,['vstra','ngot']);
});
test('reports enforce a public target, stable request identity, open uniqueness and admin versioned response',async()=>{
    const f=setup();const body={targetType:'SONG',targetId:'pho-dem',reason:'COPYRIGHT',details:'Đề nghị kiểm tra'};
    const report=await f.engagement.report(body,'report-one');assert.equal((await f.engagement.report(body,'report-one')).id,report.id);
    await assert.rejects(f.engagement.report({...body,details:'Đổi nội dung'},'report-one'),error=>error.status===409);
    await assert.rejects(f.engagement.report(body,'report-two'),error=>error.status===409);await assert.rejects(f.engagement.report({...body,targetId:'missing'},'report-three'),error=>error.status===404);
    await assert.rejects(f.engagement.cases(false),error=>error.status===403);await f.account.useDemoIdentity('demo-admin');
    await assert.rejects(f.engagement.resolveCase(report.id,{status:'RESOLVED',response:'',version:0}));const done=await f.engagement.resolveCase(report.id,{status:'RESOLVED',response:'Đã xem xét',version:0});assert.equal(done.status,'RESOLVED');
    await assert.rejects(f.engagement.resolveCase(report.id,{status:'DISMISSED',response:'Cũ',version:0}),error=>error.status===409);
    await f.account.useDemoIdentity('demo-user');assert.equal((await f.engagement.myCases())[0].response,'Đã xem xét');assert.ok((await f.engagement.notifications()).some(row=>row.target==='reports'));
});
test('appeals require ownership and a blocked/rejected song; acceptance returns to pending review, not publication',async()=>{
    const f=setup();await f.account.useDemoIdentity('demo-artist');const pending=await f.studio.submitSong(song(),{audio:sound(),requestId:'appeal-song'});
    await assert.rejects(f.engagement.appeal({targetId:pending.id,details:'Xem lại'},'too-soon'));
    await f.account.useDemoIdentity('demo-admin');await f.studio.moderate(pending.id,'reject',{note:'Lý do',version:pending.version});
    await assert.rejects(f.engagement.appeal({targetId:pending.id,details:'Không sở hữu'},'foreign'));
    await f.account.useDemoIdentity('demo-artist');const appeal=await f.engagement.appeal({targetId:pending.id,details:'Đề nghị xem xét lại'},'appeal-one');
    await assert.rejects(f.engagement.appeal({targetId:pending.id,details:'Lần nữa'},'appeal-two'),error=>error.status===409);
    await f.account.useDemoIdentity('demo-admin');const accepted=await f.engagement.resolveCase(appeal.id,{appeal:true,status:'RESOLVED',response:'Đã có đủ thông tin để duyệt lại',version:0});assert.equal(accepted.targetStatus,'PENDING');
    assert.equal((await f.studio.getSubmission(pending.id,true)).status,'PENDING');
});
test('a changed song cannot be restored by a stale appeal and dismissing leaves the song untouched',async()=>{
    const f=setup();const trackId=await approved(f);await f.account.useDemoIdentity('demo-admin');const active=await f.studio.getSubmission(trackId,true);const blocked=await f.studio.moderate(trackId,'block',{note:'Cần kiểm tra',version:active.version});
    await f.account.useDemoIdentity('demo-artist');const appeal=await f.engagement.appeal({targetId:trackId,details:'Xin xem lại'},'stale-appeal');
    await f.account.useDemoIdentity('demo-admin');await f.studio.moderate(trackId,'unblock',{version:blocked.version});await assert.rejects(f.engagement.resolveCase(appeal.id,{appeal:true,status:'RESOLVED',response:'Thông tin mới',version:0}),error=>error.status===409);
    await f.engagement.resolveCase(appeal.id,{appeal:true,status:'DISMISSED',response:'Bài đã được bỏ chặn',version:0});assert.equal((await f.studio.getSubmission(trackId,true)).status,'ACTIVE');
});
test('album drafts enforce owner, request identity and publication rules; ordering and withdrawal are canonical',async()=>{
    const f=setup();await f.account.useDemoIdentity('demo-artist');const a=await f.studio.submitSong(song('A'),{audio:sound(),requestId:'album-a'});const b=await f.studio.submitSong(song('B'),{audio:sound(),requestId:'album-b'});
    const draft={title:'Hai bài',description:'Album thử',trackIds:[a.id,b.id],version:0};let album=await f.albums.save(draft,{requestId:'album-create'});
    assert.equal((await f.albums.save(draft,{requestId:'album-create'})).id,album.id);await assert.rejects(f.albums.save({...draft,title:'Khác'},{requestId:'album-create'}),error=>error.status===409);
    await assert.rejects(f.albums.setPublished(album.id,true,album.version));await assert.rejects(f.albums.publicRelease(album.id),error=>error.status===404);
    await f.account.useDemoIdentity('demo-admin');await assert.rejects(f.albums.get(album.id),error=>error.status===404);await f.studio.moderate(a.id,'approve',{version:a.version});await f.studio.moderate(b.id,'approve',{version:b.version});
    await f.account.useDemoIdentity('demo-artist');album=await f.albums.save({...draft,trackIds:[b.id,a.id],version:album.version},{key:album.id,requestId:'album-reorder'});assert.deepEqual(album.tracks.map(row=>row.title),['B','A']);
    album=await f.albums.setPublished(album.id,true,album.version);assert.equal((await f.albums.publicRelease(album.id)).status,'PUBLISHED');await assert.rejects(f.albums.remove(album.id,album.version));
    album=await f.albums.setPublished(album.id,false,album.version);await assert.rejects(f.albums.publicRelease(album.id));await f.albums.remove(album.id,album.version);assert.equal((await f.studio.getSubmissions()).length,2);
});
test('a later content block hides the song in public release data and followers receive a release notice',async()=>{
    const f=setup();await f.engagement.follow('demo-artist',true);const trackId=await approved(f);let album=await f.albums.save({title:'Ra mắt',description:'',trackIds:[trackId],version:0},{requestId:'launch'});album=await f.albums.setPublished(album.id,true,album.version);
    await f.account.useDemoIdentity('demo-user');assert.ok((await f.engagement.notifications()).some(row=>row.type==='ALBUM'&&row.target===`release/${album.id}`));
    await f.account.useDemoIdentity('demo-admin');const song=await f.studio.getSubmission(trackId,true);await f.studio.moderate(trackId,'block',{note:'Đang kiểm tra',version:song.version});assert.equal((await f.albums.publicRelease(album.id)).tracks.length,0);
});
test('session revocation distinguishes this device and other devices and cannot revoke another users session',async()=>{
    const f=setup();const current=(await f.security.sessions())[0];assert.equal(current.current,true);const all=await f.security.addDemoSession();const other=all.find(row=>!row.current);
    const reduced=await f.security.revoke(other.id);assert.equal(reduced.currentSessionRevoked,false);assert.equal(reduced.sessions[0].current,true);
    await f.security.addDemoSession();const kept=await f.security.revokeOthers();assert.equal(kept.sessions.length,1);assert.equal(kept.sessions[0].current,true);
    await f.account.useDemoIdentity('demo-artist');await assert.rejects(f.security.revoke(current.id),error=>error.status===404);
    const own=(await f.security.sessions()).find(row=>row.current);assert.equal((await f.security.revoke(own.id)).currentSessionRevoked,true);assert.equal(await f.account.getSession(),null);
});
test('email changes keep the old address until a single-use confirmation, never persist the current password',async()=>{
    const f=setup();const pending=await f.security.changeEmail({email:'updated@example.test',currentPassword:'OnlyADemo8'},'email-one');assert.equal((await f.account.getSession()).email,'minhanh@example.test');
    assert.equal((await f.security.changeEmail({email:'updated@example.test',currentPassword:'OnlyADemo8'},'email-one')).id,pending.id);
    await assert.rejects(f.security.changeEmail({email:'other@example.test',currentPassword:'OnlyADemo8'},'email-one'),error=>error.status===409);
    assert.ok(!JSON.stringify([...f.storage.data.values()]).includes('OnlyADemo8'));await f.security.confirmEmail(`demo-${pending.id}`);assert.equal((await f.account.getSession()).email,'updated@example.test');await assert.rejects(f.security.confirmEmail(`demo-${pending.id}`),error=>error.status===410);
    const next=await f.security.changeEmail({email:'expire@example.test',currentPassword:'Demo'},'expire-one');const state=f.workspace.read();extensions(state).emailChanges.find(row=>row.id===next.id).expiresAt='2020-01-01T00:00:00Z';f.workspace.write(state);await assert.rejects(f.security.confirmEmail(`demo-${next.id}`),error=>error.status===410);
});
test('account deletion requires explicit confirmation, removes public access and prevents deleting the last admin',async()=>{
    const f=setup();const music=createSonoraRepository({userId:'demo-user'},{storage:f.storage});await music.getCatalog();let library=await music.getLibrary();library=(await music.createPlaylist({title:'Sẽ xóa',tracks:['pho-dem']},library)).library;library=await music.updatePlaylist(library.playlists[0].id,{...library.playlists[0],visibility:'PUBLIC'},library);const share=library.playlists[0].shareId;
    await assert.rejects(f.security.deleteAccount({confirmation:'sai',currentPassword:'Demo',acknowledged:true}));
    await f.security.deleteAccount({confirmation:'XÓA TÀI KHOẢN',currentPassword:'Demo',acknowledged:true});assert.equal(await f.account.getSession(),null);await assert.rejects(f.engagement.publicProfile('demo-user'));await assert.rejects(music.getSharedPlaylist(share));
    await f.account.useDemoIdentity('demo-admin');await assert.rejects(f.security.deleteAccount({confirmation:'XÓA TÀI KHOẢN',currentPassword:'Demo',acknowledged:true}));
});
test('API adapters reject malformed acknowledgments and never persist demo data on failures',async()=>{
    const storage={setItem(){assert.fail('API cannot write demo storage');}};
    const engagement=createEngagementRepository({mode:'api'},{storage,catalog,fetcher:async()=>json({},403)});await assert.rejects(engagement.follow('someone',true));await assert.rejects(engagement.notifications());await assert.rejects(engagement.savePreferences({completed:true,artistIds:[],genres:[],version:0}));
    const security=createSecurityRepository({mode:'api'},{storage,fetcher:async()=>json({})});await assert.rejects(security.revokeOthers());await assert.rejects(security.deleteAccount({confirmation:'XÓA TÀI KHOẢN',currentPassword:'Demo',acknowledged:true}));
    assert.throws(()=>normalizeNotification({id:'one',title:'X',body:'x',createdAt:new Date().toISOString(),readAt:'bad'}));assert.throws(()=>normalizePublicUser({id:'a',email:'private'}));assert.throws(()=>normalizeRelease({id:'a'}));
});
test('notification links are restricted to application routes and album API upload excludes owner/status from caller data',async()=>{
    const normalized=normalizeNotification({id:'notice',title:'X',body:'x',createdAt:new Date().toISOString(),readAt:null,target:'https://evil.test',type:'SYSTEM'});assert.equal(normalized.target,'');
    let captured;const album={id:'album',ownerId:'artist',title:'Title',description:'',status:'DRAFT',version:1,tracks:[],createdAt:new Date().toISOString()};
    const repo=createAlbumRepository({mode:'api',userId:'artist',csrfToken:'csrf'},{fetcher:async(url,options)=>{captured=options;return json(album);}});
    await repo.save({title:'Title',description:'',trackIds:[],version:0,ownerId:'evil',status:'PUBLISHED'},{requestId:'request'});
    assert.equal(captured.headers['Content-Type'],undefined);assert.equal(captured.headers['X-CSRF-TOKEN'],'csrf');const body=JSON.parse(await captured.body.get('metadata').text());assert.equal(body.ownerId,undefined);assert.equal(body.status,undefined);
});
