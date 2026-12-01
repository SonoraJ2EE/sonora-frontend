import { createHttpClient, ApiError } from '../../../shared/api/http-client.js';
import { validId, safeUrl } from '../../../shared/ui/format.js';
import {extensions,now} from '../../engagement/api/extension-core.js';
import {applyExpiredLocks} from '../../admin/api/governance.js';
const clone = (value) => structuredClone(value);
const avatarUrl = (value) => typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) && value.length < 3 * 1024 * 1024 ? value : safeUrl(value);
export const normalizeUser = (value) => {
    if (!value || !validId(value.id) || typeof value.fullName !== 'string' || !value.fullName.trim() || typeof value.email !== 'string' || !['USER','ARTIST','ADMIN'].includes(value.role) || typeof value.locked !== 'boolean') throw new Error('Thông tin tài khoản không hợp lệ.');
    return { id: String(value.id), fullName: value.fullName, email: value.email, role: value.role, locked: value.locked, avatarUrl: avatarUrl(value.avatarUrl), bio: typeof value.bio === 'string' ? value.bio : '' };
};
export const normalizeSettings = (value) => {
    if (!value || typeof value.autoplay !== 'boolean' || typeof value.reducedMotion !== 'boolean' || !Number.isInteger(value.volume) || value.volume < 0 || value.volume > 100) throw new Error('Cài đặt không hợp lệ.');
    return { autoplay: value.autoplay, reducedMotion: value.reducedMotion, volume: value.volume };
};
export function validateAccountForm(kind, data) {
    const email = String(data.email || '').trim();
    if (['login','register','forgot'].includes(kind) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Nhập địa chỉ email hợp lệ.');
    if (['register','profile'].includes(kind) && (!String(data.fullName || '').trim() || data.fullName.trim().length > 120)) throw new Error('Tên hiển thị cần từ 1 đến 120 ký tự.');
    if (['login','register','reset','password'].includes(kind) && (typeof data.password !== 'string' || data.password.length < 8 || data.password.length > 128)) throw new Error('Mật khẩu cần từ 8 đến 128 ký tự.');
    if (['register','reset','password'].includes(kind) && data.password !== data.confirmPassword) throw new Error('Hai mật khẩu chưa khớp.');
    if (kind === 'password' && !data.currentPassword) throw new Error('Nhập mật khẩu hiện tại.');
    if (kind === 'profile' && String(data.bio || '').length > 500) throw new Error('Giới thiệu tối đa 500 ký tự.');
    if (kind === 'profile' && data.avatarUrl && !safeUrl(data.avatarUrl)) throw new Error('Ảnh đại diện cần URL HTTPS hoặc đường dẫn cùng máy chủ.');
}
export const defaultSettings = () => ({ autoplay: true, volume: 70, reducedMotion: false });
const demoUsers = () => [
    { id:'demo-user',fullName:'Minh Anh',email:'minhanh@example.test',role:'USER',locked:false,avatarUrl:'',bio:'' },
    { id:'demo-artist',fullName:'Nghệ sĩ Sonora',email:'artist@example.test',role:'ARTIST',locked:false,avatarUrl:'',bio:'Những giai điệu đang thành hình.' },
    { id:'demo-admin',fullName:'Quản trị Sonora',email:'admin@example.test',role:'ADMIN',locked:false,avatarUrl:'',bio:'' }
];
export function createDemoWorkspace(storage) {
    const key = 'sonora.workspace.demo.v1';
    const read = () => {
        let value; try { value = JSON.parse(storage?.getItem(key)); } catch { /* Recover corrupted demo only. */ }
        if (!value || value.version !== 1 || !Array.isArray(value.users)) return { version:1,sessionId:'demo-user',users:demoUsers(),settings:{},applications:[],submissions:[] };
        return applyExpiredLocks(clone(value));
    };
    const write = (value) => {
        if (!storage) throw new Error('Trình duyệt không cho phép lưu bản xem trước.');
        try { storage.setItem(key,JSON.stringify(value)); } catch { throw new Error('Chưa lưu được dữ liệu minh họa. Kiểm tra dung lượng hoặc quyền lưu.'); }
    };
    return { read, write, key };
}
export function createAccountRepository(config = {}, { storage, fetcher, workspace = createDemoWorkspace(storage) } = {}) {
    const mode = config.mode || 'demo';
    if (!['demo','api'].includes(mode)) throw new Error('Chế độ dữ liệu không hợp lệ.');
    const request = createHttpClient({ ...config, baseUrl:config.apiBase || '/api',fetcher });
    const spring = mode === 'api' && config.apiContract === 'spring';
    const settingsKey = () => `sonora.settings.${sessionId}`;
    let sessionId = null;
    const ownProfile = (value) => { const user=normalizeUser(value);if(!sessionId || user.id!==sessionId)throw new Error('Máy chủ trả về hồ sơ không khớp tài khoản.');return user; };
    const ack = (value) => { if (value?.ok !== true) throw new Error('Máy chủ chưa xác nhận thao tác.'); return value; };
    const sessionUser = (state) => { const user=state.users.find(user=>user.id===state.sessionId && !user.locked); if (!user) throw new ApiError('Vui lòng đăng nhập để tiếp tục.',401); return user; };
    const updateCsrf = (csrf) => {
        if (typeof document === 'undefined' || !csrf) return;
        if (typeof csrf.token !== 'string' || typeof csrf.headerName !== 'string' || !/^[A-Za-z0-9_-]+$/.test(csrf.headerName)) throw new Error('Thông tin CSRF không hợp lệ.');
        for (const [name,content] of [['_csrf',csrf.token],['_csrf_header',csrf.headerName]]) { let meta=document.querySelector(`meta[name="${name}"]`); if (!meta) { meta=document.createElement('meta'); meta.name=name; document.head.append(meta); } meta.content=content; }
    };
    const refreshCsrf = async () => updateCsrf(await request('/auth/csrf'));
    const googleAuthorizationUrl = value => {
        const path = '/oauth2/authorization/google';
        if (typeof value !== 'string' || (value !== path && !value.startsWith(`${path}?link=`))) {
            throw new Error('Đường dẫn đăng nhập Google không hợp lệ.');
        }
        return value;
    };
    const readSpringUser = (value) => {
        const user = normalizeUser({...value, locked: false});
        sessionId = user.id;
        return user;
    };
    return {
        mode, workspace, spring,
        async getGoogleLoginUrl() {
            if (!spring) return null;
            const providers = await request('/auth/providers');
            return providers.googleEnabled === true ? googleAuthorizationUrl(providers.googleAuthorizationUrl) : null;
        },
        async getGoogleStatus() {
            return spring ? request('/auth/google/status') : null;
        },
        async unlinkGoogle() {
            await refreshCsrf();
            await request('/auth/google/link', {method: 'DELETE', allowEmpty: true});
        },
        async getEmailVerification() {
            return spring && sessionId ? request('/auth/email-verification/status') : null;
        },
        async getProfile() {
            const value = await request('/users/me');
            return ownProfile({...value, locked: false});
        },
        async startGoogleLink() {
            await refreshCsrf();
            const value = await request('/auth/google/link', {method: 'POST'});
            return googleAuthorizationUrl(value.authorizationUrl);
        },
        async getSession() {
            if (spring) {
                await refreshCsrf();
                try {
                    return readSpringUser(await request('/auth/me'));
                } catch (error) {
                    if (error.status !== 401) throw error;
                    sessionId = null;
                    return null;
                }
            }
            if (mode==='api') {
                const value=await request('/auth/session');
                if (!value || !Object.hasOwn(value,'user')) throw new Error('Phiên đăng nhập không hợp lệ.');
                updateCsrf(value.csrf); const user=value.user===null?null:normalizeUser(value.user);sessionId=user?.locked?null:user?.id || null;return user?.locked ? null : user;
            }
            const state=workspace.read(); const user=state.users.find(user=>user.id===state.sessionId && !user.locked); return user?normalizeUser(user):null;
        },
        async login(data) {
            validateAccountForm('login',data);
            if (spring) {
                await refreshCsrf();
                const value = await request('/auth/login', {method: 'POST', body: {email: data.email.trim(), password: data.password}});
                await refreshCsrf();
                return readSpringUser(value);
            }
            if (mode==='api') { const value=await request('/auth/login',{method:'POST',body:{email:data.email.trim(),password:data.password}}); updateCsrf(value?.csrf);const user=normalizeUser(value?.user);if(user.locked)throw new ApiError('Tài khoản đang bị khóa.',403);sessionId=user.id;return user; }
            const state=workspace.read(); let user=state.users.find(user=>user.email.toLowerCase()===data.email.trim().toLowerCase());
            if (!user) { user={id:`demo-${crypto.randomUUID()}`,fullName:data.email.split('@')[0],email:data.email.trim(),role:'USER',locked:false,avatarUrl:'',bio:''}; state.users.push(user);extensions(state).onboarding[user.id]={completed:false,artistIds:[],genres:[],version:0}; }
            if (user.locked) throw new ApiError('Tài khoản minh họa này đang bị khóa.',403);
            const extra=extensions(state);extra.sessions=extra.sessions.filter(row=>row.id!==state.activeSessionId);state.sessionId=user.id;state.activeSessionId=`session-${crypto.randomUUID()}`;extra.sessions.push({id:state.activeSessionId,userId:user.id,device:'Trình duyệt hiện tại',createdAt:now(),lastSeenAt:now()});workspace.write(state); return normalizeUser(user);
        },
        async register(data) {
            validateAccountForm('register',data);
            if (!data.terms) throw new Error('Bạn cần đồng ý điều khoản để đăng ký.');
            if (mode==='api') {
                if (spring) await refreshCsrf();
                const value = await request('/auth/register', {method: 'POST', body: {email: data.email.trim(), fullName: data.fullName.trim(), password: data.password, ...(!spring && {termsAccepted: true})}});
                return spring ? {ok: true} : ack(value);
            }
            // No real credentials, secrets, auth tokens or passwords are stored in demo mode.
            const state=workspace.read(); if (state.users.some(user=>user.email.toLowerCase()===data.email.trim().toLowerCase())) throw new Error('Email minh họa đã tồn tại. Hãy đăng nhập hoặc thử email khác.');
            const user={id:`demo-${crypto.randomUUID()}`,email:data.email.trim(),fullName:data.fullName.trim(),role:'USER',locked:false,avatarUrl:'',bio:''};state.users.push(user);extensions(state).onboarding[user.id]={completed:false,artistIds:[],genres:[],version:0};workspace.write(state); return {ok:true};
        },
        async forgot(data) {
            validateAccountForm('forgot', data);
            const body = {email: data.email.trim()};
            if (spring) {
                await refreshCsrf();
                await request('/auth/password-reset/request', {method: 'POST', body});
                return {ok: true};
            }
            return mode === 'api' ? ack(await request('/auth/forgot-password', {method: 'POST', body})) : {ok: true};
        },
        async resendVerification(data) {
            if (spring) {
                await refreshCsrf();
                await request('/auth/email-verification/request', {method: 'POST', allowEmpty: true});
                return {ok: true};
            }
            validateAccountForm('forgot', data);
            return mode === 'api' ? ack(await request('/auth/resend-verification', {method: 'POST', body: {email: data.email.trim()}})) : {ok: true};
        },
        async reset(data) {
            validateAccountForm('reset', data);
            if (!data.token) throw new Error('Liên kết đặt lại mật khẩu thiếu mã xác nhận.');
            const body = {token: data.token, password: data.password};
            if (spring) {
                await refreshCsrf();
                await request('/auth/password-reset/complete', {method: 'POST', body});
                return {ok: true};
            }
            if (mode === 'api') return ack(await request('/auth/reset-password', {method: 'POST', body}));
            if (data.token !== 'demo-reset') throw new Error('Liên kết minh họa không hợp lệ hoặc đã hết hạn.');
            return {ok: true};
        },
        async verify(token) {
            if (!token) throw new Error('Liên kết xác minh thiếu mã xác nhận.');
            if (spring) {
                await refreshCsrf();
                await request('/auth/email-verification/complete', {method: 'POST', body: {token}});
                return {ok: true};
            }
            if (mode === 'api') return ack(await request('/auth/verify-email', {method: 'POST', body: {token}}));
            if (token !== 'demo-verify') throw new Error('Liên kết minh họa không hợp lệ hoặc đã hết hạn.');
            return {ok: true};
        },
        async logout() { if (mode==='api') { const value=await request('/auth/logout',{method:'POST',body:{}}); if (value!==null) ack(value); return; } const state=workspace.read();extensions(state).sessions=extensions(state).sessions.filter(row=>row.id!==state.activeSessionId);state.sessionId=null;state.activeSessionId=null;workspace.write(state); },
        async updateProfile(data) {
            validateAccountForm('profile',data); const body={fullName:data.fullName.trim(),bio:(data.bio || '').trim(),...(data.avatarUrl !== undefined ? {avatarUrl:data.avatarUrl.trim()} : {})};
            if (spring) {
                const value = await request('/users/me', {method: 'PUT', body: {fullName: body.fullName}});
                return ownProfile({...value, locked: false});
            }
            if (mode==='api') return ownProfile(await request('/me/profile',{method:'PATCH',body}));
            const state=workspace.read(); const user=sessionUser(state); Object.assign(user,body); workspace.write(state); return normalizeUser(user);
        },
        async updateAvatar(file) {
            if (!file || !/\.(png|jpe?g|webp)$/i.test(file.name) || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size <= 0 || file.size > 2*1024*1024) throw new Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 2 MB.');
            if (mode === 'api') { const body=new FormData();body.append('avatar',file);return ownProfile(await request('/me/avatar',{method:'POST',body,timeoutMs:60000})); }
            const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
            const state=workspace.read();const user=sessionUser(state);user.avatarUrl=`data:${file.type};base64,${btoa(binary)}`;workspace.write(state);return normalizeUser(user);
        },
        async changePassword(data) { validateAccountForm('password',data); return mode==='api'?ack(await request('/me/password',{method:'POST',body:{currentPassword:data.currentPassword,password:data.password}})):{ok:true}; },
        async getSettings() {
            if (spring) {
                try { return normalizeSettings(JSON.parse(storage?.getItem(settingsKey()))); }
                catch { return defaultSettings(); }
            }
            if (mode==='api') return normalizeSettings(await request('/me/settings')); const state=workspace.read(); const user=sessionUser(state); return normalizeSettings(state.settings[user.id] || defaultSettings());
        },
        async saveSettings(data) {
            const value = normalizeSettings(data);
            if (spring) {
                if (!storage) throw new Error('Trình duyệt chưa cho phép lưu cài đặt trên thiết bị.');
                storage.setItem(settingsKey(), JSON.stringify(value));
                return value;
            }
            if (mode==='api') return normalizeSettings(await request('/me/settings',{method:'PUT',body:value})); const state=workspace.read(); const user=sessionUser(state); state.settings[user.id]=value; workspace.write(state); return value;
        },
        async useDemoIdentity(id) { if (mode!=='demo') throw new Error('Chỉ đổi vai trò trong bản xem trước.'); const state=workspace.read(); if (!['demo-user','demo-artist','demo-admin'].includes(id)) throw new Error('Tài khoản minh họa không hợp lệ.'); state.sessionId=id;state.activeSessionId=`session-${id}`;extensions(state);workspace.write(state); return this.getSession(); }
    };
}
