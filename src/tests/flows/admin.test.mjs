import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminRepository} from '../../features/admin/api/admin-repository.js';
import {createAccountRepository} from '../../features/account/api/account-repository.js';
import {createSecurityRepository} from '../../features/account/api/security-repository.js';
import {createStudioRepository} from '../../features/artist/api/studio-repository.js';
import {createEngagementRepository} from '../../features/engagement/api/engagement-repository.js';
import {safeDestination} from '../../shared/ui/format.js';
const memory=()=>{const map=new Map();return {getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value)};};
async function setup(){const storage=memory();const account=createAccountRepository({}, {storage});await account.useDemoIdentity('demo-admin');const options={storage,workspace:account.workspace};const admin=createAdminRepository({},options);await admin.seedDemo();return {storage,account,admin,workspace:account.workspace,studio:createStudioRepository({},options),cases:createEngagementRepository({},options),security:createSecurityRepository({},options)};}
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
test('admin overview derives counts from current data and task links reflect permissions',async()=>{
    const f=await setup();const before=await f.admin.overview();assert.equal(before.counts.pendingSongs,1);assert.equal(before.counts.pendingApplications,1);assert.equal(before.counts.openReports,1);assert.equal(before.counts.paymentAttention,1);
    await f.studio.moderate('admin-demo-song','approve',{note:'Đã kiểm tra',version:1});assert.equal((await f.admin.overview()).counts.pendingSongs,0);
    await f.account.login({email:'admin-demo-moderator@example.test',password:'DemoOnly8'});const moderator=await f.admin.overview();assert.ok(!moderator.tasks.some(row=>row.route==='admin/billing'));assert.equal(moderator.counts.paymentAttention,0);
});
test('artist requests for changes can be revised and resubmitted; actions are audited with before and after',async()=>{
    const f=await setup();const app=await f.admin.application('admin-demo-application');const changed=await f.studio.reviewApplication(app.id,'request-changes',{note:'Bổ sung tác phẩm có quyền sử dụng',version:app.version});assert.equal(changed.status,'CHANGES_REQUESTED');
    await f.account.login({email:'admin-demo-applicant@example.test',password:'DemoOnly8'});const fresh=await f.studio.apply({artistName:'Mai An',bio:'Bổ sung tác phẩm',portfolioUrl:'https://example.com',rightsConfirmed:true},'resubmit-application');assert.equal(fresh.status,'PENDING');
    await f.account.useDemoIdentity('demo-admin');const history=await f.admin.audit({target:app.id});assert.equal(history.total,1);assert.equal((await f.admin.audit({target:app.id,targetType:'APPLICATION'})).total,1);assert.equal((await f.admin.audit({target:app.id,targetType:'SONG'})).total,0);assert.equal(history.items[0].before.status,'PENDING');assert.equal(history.items[0].after.status,'CHANGES_REQUESTED');assert.ok(history.items[0].reason.includes('Bổ sung'));
});
test('timed user locks require reason and version, expire for authentication, and retain the audit trail',async()=>{
    const f=await setup();await assert.rejects(f.admin.setLock('demo-user',{locked:true,reason:'',version:0}));await assert.rejects(f.admin.setLock('demo-user',{locked:true,reason:'Spam',version:4}),error=>error.status===409);
    const until=new Date(Date.now()+86400000).toISOString();const locked=await f.admin.setLock('demo-user',{locked:true,reason:'Spam lặp lại',until,version:0});assert.equal(locked.locked,true);assert.equal(locked.lockedUntil,until);
    await assert.rejects(f.account.login({email:'minhanh@example.test',password:'DemoOnly8'}),error=>error.status===403);
    const state=f.workspace.read();state.adminGovernance.locks['demo-user'].until=new Date(Date.now()-1000).toISOString();f.workspace.write(state);const logged=await f.account.login({email:'minhanh@example.test',password:'DemoOnly8'});assert.equal(logged.locked,false);
    await f.account.useDemoIdentity('demo-admin');const entries=await f.admin.audit({target:'demo-user'});assert.equal(entries.items[0].after.locked,true);assert.equal(entries.items[0].before.locked,false);
});
test('moderator and support roles enforce capability boundaries in both new and legacy adapters',async()=>{
    const f=await setup();await f.account.login({email:'admin-demo-support@example.test',password:'DemoOnly8'});assert.equal((await f.admin.access()).accessRole,'SUPPORT');assert.ok((await f.admin.users()).total>0);await assert.rejects(f.studio.adminSongs(),error=>error.status===403);await assert.rejects(f.studio.moderate('admin-demo-song','approve',{version:1}),error=>error.status===403);await assert.rejects(f.studio.setLocked('demo-user',true),error=>error.status===403);await assert.rejects(f.cases.cases(true),error=>error.status===403);await assert.rejects(f.admin.members(),error=>error.status===403);
    await f.account.login({email:'admin-demo-moderator@example.test',password:'DemoOnly8'});assert.ok((await f.studio.adminSongs()).total>0);await assert.rejects(f.admin.billing(),error=>error.status===403);await assert.rejects(f.admin.setLock('demo-user',{locked:true,reason:'Không đủ quyền',version:0}),error=>error.status===403);
});
test('access changes are versioned, revoke privileges, cannot edit self and preserve the last owner',async()=>{
    const f=await setup();await assert.rejects(f.admin.setMember('demo-admin',{accessRole:'NONE',reason:'Tự đổi quyền',version:0}));
    await assert.rejects(f.security.deleteAccount({confirmation:'XÓA TÀI KHOẢN',currentPassword:'DemoOnly8',acknowledged:true}));
    const added=await f.admin.setMember('demo-user',{accessRole:'SUPPORT',reason:'Bổ sung nhân sự hỗ trợ',version:0});assert.equal(added.role,'ADMIN');assert.equal(added.accessRole,'SUPPORT');
    await assert.rejects(f.admin.setMember('demo-user',{accessRole:'OWNER',reason:'Phiên bản cũ',version:0}),error=>error.status===409);
    const removed=await f.admin.setMember('demo-user',{accessRole:'NONE',reason:'Thu hồi quyền hỗ trợ',version:1});assert.equal(removed.role,'USER');
    await f.account.useDemoIdentity('demo-user');await assert.rejects(f.admin.access(),error=>error.status===403);
    await f.account.useDemoIdentity('demo-admin');const log=await f.admin.audit({target:'demo-user',action:'access.change'});assert.equal(log.total,2);
});
test('payment review is idempotent, auditable, and never changes payment outcome or grants premium',async()=>{
    const f=await setup();const before=await f.admin.order('admin-demo-payment');assert.equal(before.attention,true);const requested=await f.admin.requestReconciliation(before.id,{reason:'Khách báo chưa có gói',version:0,requestId:'payment-review'});assert.equal(requested.review.status,'REQUESTED');assert.equal(requested.status,'SUCCESS');assert.equal(requested.entitlementApplied,false);assert.equal(requested.subscription.status,'FREE');
    const again=await f.admin.requestReconciliation(before.id,{reason:'Khách báo chưa có gói',version:0,requestId:'payment-review'});assert.equal(again.version,1);await assert.rejects(f.admin.requestReconciliation(before.id,{reason:'Khác nội dung',version:0,requestId:'payment-review'}),error=>error.status===409);await assert.rejects(f.admin.requestReconciliation(before.id,{reason:'Yêu cầu trùng',version:1,requestId:'payment-review-2'}),error=>error.status===409);
    assert.equal((await f.admin.audit({target:before.id})).total,1);
});
test('admin lists filter and paginate; detailed IDs must exist and audit is read only',async()=>{
    const f=await setup();const state=f.workspace.read();for(let i=0;i<22;i++)state.users.push({id:`extra-${i}`,fullName:`Thành viên ${i}`,email:`extra${i}@example.test`,role:'USER',locked:false});f.workspace.write(state);
    const all=await f.admin.users({q:'Thành viên',role:'USER',page:1});assert.equal(all.total,22);assert.equal(all.items.length,10);assert.equal(all.page,1);assert.equal((await f.admin.users({q:'Không tồn tại'})).total,0);
    await assert.rejects(f.admin.user('missing'),error=>error.status===404);await assert.rejects(f.admin.order('missing'),error=>error.status===404);await assert.rejects(f.admin.application('missing'),error=>error.status===404);assert.equal(f.admin.deleteAudit,undefined);
    const seed=(await f.admin.audit({action:'demo.seed'})).items[0];assert.equal((await f.admin.auditEntry(seed.id)).actorId,'demo-admin');
});
test('failed storage never reports a successful administrative mutation',async()=>{
    const f=await setup();const broken=createAdminRepository({}, {workspace:{read:f.workspace.read,write(){throw new Error('Không lưu được');}},storage:f.storage});await assert.rejects(broken.setLock('demo-user',{locked:true,reason:'Thử lỗi lưu',version:0}));assert.equal((await f.admin.user('demo-user')).locked,false);
});
test('API adapters reject malformed acknowledgements and errors without touching demo storage',async()=>{
    const f=await setup();const current=await f.admin.user('demo-user');let body;const storage={getItem(){throw new Error('must not read demo');},setItem(){throw new Error('must not write demo');}};
    const api=createAdminRepository({mode:'api',csrfToken:'test-csrf'},{storage,fetcher:async(url,options)=>{body=JSON.parse(options.body||'{}');assert.equal(options.headers['X-CSRF-TOKEN'],'test-csrf');return json(current);}});
    await assert.rejects(api.setLock('demo-user',{locked:true,reason:'Spam',version:0}));assert.deepEqual(Object.keys(body).sort(),['locked','reason','until','version']);
    const failed=createAdminRepository({mode:'api'},{storage,fetcher:async()=>json({},503)});await assert.rejects(failed.overview(),error=>error.status===503);await assert.rejects(failed.seedDemo());
    const bad=createAdminRepository({mode:'api'},{fetcher:async()=>json({})});await assert.rejects(bad.access());await assert.rejects(bad.billing());await assert.rejects(bad.audit());
});
test('admin return destinations allow only known sections and safe detail identifiers',()=>{
    for(const route of ['admin/overview','admin/billing','admin/access','admin-song/song-1','admin-order/order-1','admin-audit/audit-1'])assert.equal(safeDestination(route),route);
    for(const route of ['admin/unknown','admin-order/../secret','admin/access/other','https://example.com'])assert.equal(safeDestination(route),'home');
});
test('audit day filters use Vietnam boundaries, including entries created the previous UTC day',async()=>{
    const f=await setup();const state=f.workspace.read();state.adminGovernance.audit[0].createdAt='2026-11-11T19:00:00.000Z';f.workspace.write(state);
    assert.equal((await f.admin.audit({from:'2026-11-12',to:'2026-11-12'})).total,1);
    assert.equal((await f.admin.audit({from:'2026-11-11',to:'2026-11-11'})).total,0);
    await assert.rejects(f.admin.audit({from:'2026-11-13',to:'2026-11-12'}));
});
test('audit visibility follows the subject permissions, including direct entry lookup',async()=>{
    const f=await setup();await f.admin.requestReconciliation('admin-demo-payment',{reason:'Kiểm tra cấp quyền',version:0,requestId:'scoped-audit'});const paymentLog=(await f.admin.audit({target:'admin-demo-payment'})).items[0];
    await f.account.login({email:'admin-demo-moderator@example.test',password:'DemoOnly8'});assert.equal((await f.admin.audit({target:'admin-demo-payment'})).total,0);await assert.rejects(f.admin.auditEntry(paymentLog.id),error=>error.status===404);assert.ok(!(await f.admin.overview()).recent.some(row=>row.targetType==='PAYMENT'));
});
