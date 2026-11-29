import { ApiError } from '../../../shared/api/http-client.js';
import { validId, safeDestination, safeUrl } from '../../../shared/ui/format.js';
export const clone = value => structuredClone(value);
export const now = () => new Date().toISOString();
export const id = value => { if (!validId(value)) throw new Error('Mã nội dung không hợp lệ.'); return String(value); };
export const text = (value, max, required = true) => { if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw new Error('Nội dung nhập chưa hợp lệ.'); return value.trim(); };
export const imageUrl = value => typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) && value.length < 8*1024*1024 ? value : safeUrl(value);
export function extensions(state) {
    const defaults = { notifications:[], follows:[], reports:[], appeals:[], albums:[], onboarding:{}, privacy:{}, emailChanges:[], sessions:[], deletedUserIds:[] };
    state.extensions = { ...defaults, ...state.extensions };
    if (!state.activeSessionId && state.sessionId) state.activeSessionId = `session-${state.sessionId}`;
    if (state.sessionId && !state.extensions.sessions.some(item => item.id === state.activeSessionId)) {
        state.extensions.sessions.push({ id:state.activeSessionId, userId:state.sessionId, device:'Trình duyệt hiện tại', createdAt:now(), lastSeenAt:now() });
    }
    return state.extensions;
}
export function actor(state, roles) {
    const user=state.users.find(item=>item.id===state.sessionId && !item.locked);
    if (!user) throw new ApiError('Vui lòng đăng nhập để tiếp tục.',401);
    if (roles && !roles.includes(user.role)) throw new ApiError('Bạn không có quyền thực hiện thao tác này.',403);
    return user;
}
export function notify(state, userId, {key,title,body,target='',type='SYSTEM'}) {
    const data=extensions(state);
    if (!state.users.some(user=>user.id===userId && !user.locked) || data.notifications.some(item=>item.eventKey===key && item.userId===userId)) return;
    const hash=[...String(key)].reduce((sum,char)=>Math.imul(sum^char.charCodeAt(0),16777619),2166136261)>>>0;
    data.notifications.unshift({id:`notice-${userId.slice(0,64)}-${hash.toString(36)}`,userId,eventKey:key,title,body,target,type,createdAt:now(),readAt:null});
}
export function checked(value, normalize, expectedId) {
    const result=normalize(value);
    if (expectedId && result.id!==expectedId) throw new Error('Nội dung trả về không khớp yêu cầu.');
    return result;
}
export function normalizeNotification(value) {
    if (!value || !validId(value.id) || typeof value.title!=='string' || typeof value.body!=='string' || !Number.isFinite(Date.parse(value.createdAt)) || (value.readAt!==null && !Number.isFinite(Date.parse(value.readAt)))) throw new Error('Thông báo không hợp lệ.');
    return {id:String(value.id),title:value.title,body:value.body,createdAt:value.createdAt,readAt:value.readAt,type:['MODERATION','SUBSCRIPTION','SOCIAL','ALBUM','SYSTEM'].includes(value.type)?value.type:'SYSTEM',target:safeDestination(value.target,'')};
}
export function normalizeCase(value, appeal=false) {
    if (!value || !validId(value.id) || !validId(value.userId) || !validId(value.targetId) || !['OPEN','RESOLVED','DISMISSED'].includes(value.status) || !Number.isInteger(value.version) || value.version<0 || typeof value.details!=='string' || typeof value.targetTitle!=='string' || !Number.isFinite(Date.parse(value.createdAt))) throw new Error('Hồ sơ xử lý không hợp lệ.');
    if (!appeal && (!['SONG','ALBUM','PLAYLIST','USER'].includes(value.targetType) || typeof value.reason!=='string')) throw new Error('Loại báo cáo không hợp lệ.');
    return {...value,id:String(value.id),userId:String(value.userId),targetId:String(value.targetId),response:typeof value.response==='string'?value.response:''};
}
export function normalizePage(value,normalize) {
    if (!value || !Array.isArray(value.items) || !Number.isInteger(value.total) || value.total<value.items.length || !Number.isInteger(value.page) || value.page<0 || !Number.isInteger(value.pageSize) || value.pageSize<1 || value.items.length>value.pageSize) throw new Error('Danh sách phân trang không hợp lệ.');
    return {...value,items:value.items.map(normalize)};
}
export function paginate(items,{q='',status='',page=0}={}) {
    if (!Number.isInteger(page) || page<0) throw new Error('Trang không hợp lệ.');
    const rows=items.filter(item=>(!status || item.status===status) && `${item.title||item.fullName||item.targetTitle||''} ${item.details||''}`.toLocaleLowerCase('vi').includes(q.trim().toLocaleLowerCase('vi')));
    const last=Math.max(0,Math.ceil(rows.length/10)-1);const current=Math.min(page,last);
    return {items:rows.slice(current*10,current*10+10),total:rows.length,page:current,pageSize:10};
}
export async function rasterData(file,maxMB=5) {
    if (!file || !/\.(png|jpe?g|webp)$/i.test(file.name) || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size<=0 || file.size>maxMB*1024*1024) throw new Error(`Chọn ảnh JPG, PNG hoặc WebP tối đa ${maxMB} MB.`);
    const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return `data:${file.type};base64,${btoa(binary)}`;
}
