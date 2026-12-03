import {effectiveAccess} from '../../admin/api/governance.js';
import {createHttpClient,ApiError} from '../../../shared/api/http-client.js';
import {createDemoWorkspace} from './account-repository.js';
import {extensions,actor,id,text,now,notify,checked} from '../../engagement/api/extension-core.js';
import {validId} from '../../../shared/ui/format.js';
export function normalizeSession(value) {if(!value||!validId(value.id)||typeof value.device!=='string'||typeof value.current!=='boolean'||!Number.isFinite(Date.parse(value.createdAt))||!Number.isFinite(Date.parse(value.lastSeenAt)))throw new Error('Phiên đăng nhập không hợp lệ.');return {id:String(value.id),device:value.device,current:value.current,createdAt:value.createdAt,lastSeenAt:value.lastSeenAt};}
export function normalizeEmailChange(value) {if(!value||!validId(value.id)||!['PENDING','CONFIRMED'].includes(value.status)||typeof value.email!=='string'||!Number.isFinite(Date.parse(value.expiresAt)))throw new Error('Yêu cầu đổi email không hợp lệ.');return {id:String(value.id),email:value.email,status:value.status,expiresAt:value.expiresAt};}
export function createSecurityRepository(config={}, {storage,fetcher,workspace=createDemoWorkspace(storage)}={}) {
    const mode=config.mode||'demo';if(!['demo','api'].includes(mode))throw new Error('Chế độ dữ liệu không hợp lệ.');const request=createHttpClient({...config,baseUrl:config.apiBase||'/api',fetcher});
    const sessions=state=>{const user=actor(state);return extensions(state).sessions.filter(row=>row.userId===user.id).map(row=>normalizeSession({...row,current:row.id===state.activeSessionId}));};
    const sessionResult=(value)=>{if(!value||!Array.isArray(value.sessions)||typeof value.currentSessionRevoked!=='boolean')throw new Error('Máy chủ chưa xác nhận thu hồi phiên.');return {...value,sessions:value.sessions.map(normalizeSession)};};
    return {
        mode,
        async sessions(){if(mode==='api'){const value=await request('/me/sessions');if(!Array.isArray(value))throw new Error('Danh sách phiên không hợp lệ.');return value.map(normalizeSession);}return sessions(workspace.read());},
        async revoke(key) {key=id(key);if(mode==='api'){const value=sessionResult(await request(`/me/sessions/${key}/revoke`,{method:'POST',body:{}}));if(value.sessions.some(row=>row.id===key))throw new Error('Phiên vẫn chưa được thu hồi.');return value;}
            const state=workspace.read();const user=actor(state);const data=extensions(state);const row=data.sessions.find(item=>item.id===key&&item.userId===user.id);if(!row)throw new ApiError('Không tìm thấy phiên của bạn.',404);const current=state.activeSessionId===key;data.sessions=data.sessions.filter(item=>item.id!==key);const remaining=data.sessions.filter(item=>item.userId===user.id).map(item=>normalizeSession({...item,current:item.id===state.activeSessionId}));if(current){state.sessionId=null;state.activeSessionId=null;}workspace.write(state);return {sessions:remaining,currentSessionRevoked:current};
        },
        async revokeOthers() {if(mode==='api'){const value=sessionResult(await request('/me/sessions/revoke-others',{method:'POST',body:{}}));if(value.currentSessionRevoked||value.sessions.some(row=>!row.current))throw new Error('Máy chủ chưa xác nhận giữ phiên hiện tại và thu hồi các phiên khác.');return value;}
            const state=workspace.read();const user=actor(state);const data=extensions(state);data.sessions=data.sessions.filter(row=>row.userId!==user.id||row.id===state.activeSessionId);workspace.write(state);return {sessions:sessions(state),currentSessionRevoked:false};
        },
        async pendingEmail(){
            if(mode==='api'){
                try {
                    const value=await request('/me/email-change');
                    return value===null?null:normalizeEmailChange(value);
                } catch(error) {
                    if(config.apiContract==='spring'&&error.status===404)return null;
                    throw error;
                }
            }
            const state=workspace.read();const user=actor(state);const row=extensions(state).emailChanges.filter(item=>item.userId===user.id&&item.status==='PENDING').at(-1);return row?normalizeEmailChange(row):null;
        },
        async changeEmail(draft,requestId) {
            id(requestId);const email=text(draft.email,254);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!draft.currentPassword||draft.currentPassword.length>128)throw new Error('Nhập email mới hợp lệ và mật khẩu hiện tại.');
            if(mode==='api'){const value=normalizeEmailChange(await request('/me/email-change',{method:'POST',body:{email,currentPassword:draft.currentPassword},headers:{'Idempotency-Key':requestId}}));if(value.status!=='PENDING'||value.email.toLowerCase()!==email.toLowerCase())throw new Error('Máy chủ chưa xác nhận yêu cầu đổi email.');return value;}
            const state=workspace.read();const user=actor(state);const data=extensions(state);const replay=data.emailChanges.find(row=>row.userId===user.id&&row.requestId===requestId);if(replay){if(replay.email.toLowerCase()!==email.toLowerCase())throw new ApiError('Mã yêu cầu đã được dùng cho một email khác.',409);return normalizeEmailChange(replay);}
            if(state.users.some(item=>item.email.toLowerCase()===email.toLowerCase()))throw new ApiError('Email này đang được sử dụng.',409);
            data.emailChanges=data.emailChanges.filter(item=>item.userId!==user.id||item.status!=='PENDING');const row={id:`email-${crypto.randomUUID()}`,userId:user.id,email,status:'PENDING',createdAt:now(),expiresAt:new Date(Date.now()+3600000).toISOString(),requestId};data.emailChanges.push(row);workspace.write(state);return normalizeEmailChange(row);
        },
        async confirmEmail(token) {
            if(typeof token!=='string'||!token||token.length>2048)throw new Error('Liên kết xác minh thiếu mã hợp lệ.');
            if(mode==='api'){const value=await request('/auth/confirm-email-change',{method:'POST',body:{token}});if(value?.ok!==true)throw new Error('Máy chủ chưa xác nhận đổi email.');return value;}
            const state=workspace.read();const row=extensions(state).emailChanges.find(item=>`demo-${item.id}`===token&&item.status==='PENDING'&&Date.parse(item.expiresAt)>Date.now());if(!row)throw new ApiError('Liên kết đã dùng hoặc hết hạn. Yêu cầu lại từ cài đặt tài khoản.',410);
            const user=state.users.find(item=>item.id===row.userId&&!item.locked);if(!user)throw new ApiError('Tài khoản không còn khả dụng.',404);if(state.users.some(item=>item.id!==user.id&&item.email.toLowerCase()===row.email.toLowerCase()))throw new ApiError('Email đã được sử dụng. Yêu cầu địa chỉ khác.',409);
            user.email=row.email;row.status='CONFIRMED';notify(state,user.id,{key:`email-${row.id}`,title:'Email tài khoản đã thay đổi',body:'Địa chỉ email mới đã được xác minh.',target:'account-security'});workspace.write(state);return {ok:true};
        },
        async deleteAccount(draft) {
            if(draft.confirmation!=='XÓA TÀI KHOẢN'||!draft.currentPassword||!draft.acknowledged)throw new Error('Nhập mật khẩu, dòng xác nhận và đánh dấu đã hiểu để tiếp tục.');
            if(mode==='api'){const value=await request('/me/account',{method:'DELETE',body:{currentPassword:draft.currentPassword,confirmation:draft.confirmation,acknowledged:true}});if(value?.deleted!==true)throw new Error('Máy chủ chưa xác nhận xóa tài khoản.');return value;}
            const state=workspace.read();const user=actor(state);if(effectiveAccess(state,user)==='OWNER'&&state.users.filter(item=>effectiveAccess(state,item)==='OWNER').length<=1)throw new Error('Cần một quản trị viên khác đang hoạt động trước khi xóa tài khoản này.');
            const data=extensions(state);data.deletedUserIds.push(user.id);for(const key of ['notifications','sessions','emailChanges','reports','appeals'])data[key]=data[key].filter(row=>row.userId!==user.id);data.follows=data.follows.filter(row=>row.from!==user.id&&row.to!==user.id);data.albums=data.albums.filter(row=>row.ownerId!==user.id);delete data.onboarding[user.id];delete data.privacy[user.id];
            state.users=state.users.filter(item=>item.id!==user.id);state.applications=state.applications.filter(item=>item.userId!==user.id);state.submissions=state.submissions.filter(item=>item.uploaderId!==user.id);delete state.settings[user.id];state.sessionId=null;state.activeSessionId=null;
            workspace.write(state);
            for(const key of [`sonora.library.v2.${user.id}`,`sonora.listening.demo.v1.${user.id}`,`sonora.premium.demo.v1.${user.id}`]){try{storage?.removeItem?storage.removeItem(key):storage?.setItem(key,'null');}catch{/* Tombstone prevents public access even if cleanup is blocked. */}}
            return {deleted:true};
        },
        async addDemoSession(){if(mode!=='demo')throw new Error('Chỉ thêm phiên minh họa trong demo.');const state=workspace.read();const user=actor(state);extensions(state).sessions.push({id:`device-${crypto.randomUUID()}`,userId:user.id,device:'Điện thoại · Phiên minh họa',createdAt:now(),lastSeenAt:now()});workspace.write(state);return sessions(state);}
    };
}
