import { createHttpClient, ApiError } from '../../../shared/api/http-client.js';
import { createDemoWorkspace, normalizeUser } from '../../account/api/account-repository.js';
import { validId, safeUrl } from '../../../shared/ui/format.js';
import {notify} from '../../engagement/api/extension-core.js';
import {requireCapability,audit,effectiveAccess,governance} from '../../admin/api/governance.js';
const clone=(value)=>structuredClone(value);
const statuses=['PENDING','ACTIVE','REJECTED','BLOCKED'];
export const validateUpload = (file, required = true) => {
    if (!file && !required) return;
    if (!file || !/\.(mp3|wav|flac)$/i.test(file.name) || file.size<=0 || file.size>100*1024*1024) throw new Error('Chọn tệp MP3, WAV hoặc FLAC từ 1 byte đến 100 MB.');
};
export const validateCover = (file) => { if (file && (!/\.(png|jpe?g|webp)$/i.test(file.name) || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size<=0 || file.size>5*1024*1024)) throw new Error('Ảnh bìa cần JPG, PNG hoặc WebP, tối đa 5 MB.'); };
export function normalizeSubmission(value) {
    if (!value || !validId(value.id) || !validId(value.uploaderId) || typeof value.title!=='string' || !value.title.trim() || !statuses.includes(value.status) || !Number.isInteger(value.version) || value.version<0 || !Number.isFinite(Date.parse(value.createdAt))) throw new Error('Thông tin bài đăng không hợp lệ.');
    return {...value,id:String(value.id),uploaderId:String(value.uploaderId),artistName:typeof value.artistName==='string'?value.artistName:'',album:typeof value.album==='string'?value.album:'',genre:typeof value.genre==='string'?value.genre:'',lyrics:typeof value.lyrics==='string'?value.lyrics:'',moderationNote:typeof value.moderationNote==='string'?value.moderationNote:'',audioUrl:safeUrl(value.audioUrl),coverUrl:safeUrl(value.coverUrl)};
}
export function normalizeApplication(value) {
    if (!value || !validId(value.id) || !validId(value.userId) || !['PENDING','APPROVED','REJECTED','CHANGES_REQUESTED'].includes(value.status) || typeof value.artistName!=='string' || typeof value.bio!=='string' || !Number.isInteger(value.version)) throw new Error('Hồ sơ nghệ sĩ không hợp lệ.');
    return {...value,id:String(value.id),userId:String(value.userId),portfolioUrl:safeUrl(value.portfolioUrl),moderationNote:typeof value.moderationNote==='string'?value.moderationNote:''};
}
export function validateApplication(data) {
    if (!data.artistName?.trim() || data.artistName.trim().length>120 || !data.bio?.trim() || data.bio.trim().length>2000 || (data.portfolioUrl && !safeUrl(data.portfolioUrl)) || !data.rightsConfirmed) throw new Error('Nhập nghệ danh, giới thiệu và xác nhận quyền sở hữu; liên kết cần HTTPS.');
}
export function createStudioRepository(config={}, {storage,fetcher,workspace=createDemoWorkspace(storage)}={}) {
    const mode=config.mode || 'demo';if(!['demo','api'].includes(mode)) throw new Error('Chế độ dữ liệu không hợp lệ.');
    const request=createHttpClient({...config,baseUrl:config.apiBase || '/api',fetcher});
    const actor=(state,roles)=>{ const user=state.users.find(user=>user.id===state.sessionId && !user.locked); if(!user) throw new ApiError('Vui lòng đăng nhập.',401);if(roles && !roles.includes(user.role)) throw new ApiError('Bạn không có quyền thực hiện thao tác này.',403);return user; };
    const id=(value)=>{if(!validId(value)) throw new Error('Mã nội dung không hợp lệ.');return String(value);};
    const matching=(value,target,normalize)=>{const result=normalize(value);if(result.id!==target) throw new Error('Máy chủ trả về nội dung không khớp yêu cầu.');return result;};
    const pageOf=(items,{q='',status='',page=0}={})=>{ const filtered=items.filter(item=>(!status || item.status===status) && `${item.title || item.fullName || item.artistName} ${item.email || ''}`.toLocaleLowerCase('vi').includes(q.toLocaleLowerCase('vi')));return {items:filtered.slice(page*10,page*10+10),total:filtered.length,page,pageSize:10}; };
    const readPage=(value,normalize)=>{if(!value || !Array.isArray(value.items) || !Number.isSafeInteger(value.total) || value.total<0 || !Number.isInteger(value.page) || value.page<0 || !Number.isInteger(value.pageSize) || value.pageSize<=0) throw new Error('Danh sách phân trang không hợp lệ.');return {...value,items:value.items.map(normalize)};};
    const query=(filter)=>`?${new URLSearchParams({q:filter.q||'',status:filter.status||'',page:String(filter.page||0),size:'10'})}`;
    return {
        mode,
        async getApplication() { if(mode==='api') {const value=await request('/artist/application');return value===null?null:normalizeApplication(value);}const state=workspace.read();const user=actor(state);return state.applications.filter(item=>item.userId===user.id).map(normalizeApplication).at(-1)||null; },
        async apply(data,requestId) {
            validateApplication(data);id(requestId);const body={artistName:data.artistName.trim(),bio:data.bio.trim(),portfolioUrl:data.portfolioUrl.trim(),rightsConfirmed:true};
            if(mode==='api') return normalizeApplication(await request('/artist/application',{method:'POST',body,headers:{'Idempotency-Key':requestId}}));
            const state=workspace.read();const user=actor(state,['USER']);const previous=state.applications.filter(item=>item.userId===user.id).at(-1);
            if(previous?.requestId===requestId) return normalizeApplication(previous);
            if(previous && !['REJECTED','CHANGES_REQUESTED'].includes(previous.status)) throw new Error('Hồ sơ hiện tại đã được gửi. Làm mới để xem trạng thái.');
            const value={id:`application-${crypto.randomUUID()}`,userId:user.id,...body,status:'PENDING',moderationNote:'',version:0,createdAt:new Date().toISOString(),requestId};state.applications.push(value);workspace.write(state);return normalizeApplication(value);
        },
        async getSubmissions() { if(mode==='api') {const value=await request('/artist/songs');if(!Array.isArray(value)) throw new Error('Danh sách bài đăng không hợp lệ.');return value.map(normalizeSubmission);}const state=workspace.read();const user=actor(state,['ARTIST','ADMIN']);return state.submissions.filter(item=>item.uploaderId===user.id).map(normalizeSubmission); },
        async getSubmission(target,admin=false) { target=id(target);if(mode==='api') return matching(await request(`${admin?'/admin':'/artist'}/songs/${target}`),target,normalizeSubmission);const state=workspace.read();const user=admin?requireCapability(state,'song.review'):actor(state,['ARTIST','ADMIN']);const found=state.submissions.find(item=>item.id===target && (admin || item.uploaderId===user.id));return normalizeSubmission(found); },
        async submitSong(data,{audio,cover,requestId,existingId,version,signal}={}) {
            id(requestId);if(existingId)id(existingId);validateUpload(audio,!existingId);validateCover(cover);
            if(!data.title?.trim() || data.title.trim().length>120 || !data.genre?.trim() || !data.rightsConfirmed || String(data.lyrics||'').length>20000 || String(data.album||'').length>120) throw new Error('Kiểm tra tên bài, thể loại, album, lời bài hát và xác nhận quyền sở hữu.');
            const metadata={title:data.title.trim(),album:String(data.album||'').trim(),genre:data.genre.trim(),lyrics:String(data.lyrics||''),rightsConfirmed:true,...(existingId?{version}:{})};
            if(mode==='api') {
                const body=new FormData();body.append('metadata',new Blob([JSON.stringify(metadata)],{type:'application/json'}));if(audio)body.append('audio',audio);if(cover)body.append('cover',cover);
                const result=await request(existingId?`/artist/songs/${existingId}/resubmit`:'/artist/songs',{method:'POST',body,headers:{'Idempotency-Key':requestId},signal,timeoutMs:120000});
                const normalized=existingId?matching(result,existingId,normalizeSubmission):normalizeSubmission(result);if(normalized.status!=='PENDING')throw new Error('Máy chủ chưa xác nhận bài hát đã gửi duyệt.');return normalized;
            }
            const state=workspace.read();const user=actor(state,['ARTIST','ADMIN']);const replay=state.submissions.find(item=>item.requestId===requestId && item.uploaderId===user.id);if(replay)return normalizeSubmission(replay);
            let song=existingId?state.submissions.find(item=>item.id===existingId && item.uploaderId===user.id):null;
            if(existingId && (!song || song.status!=='REJECTED' || song.version!==version)) throw new ApiError('Bài hát đã thay đổi hoặc không còn được sửa.',409);
            if(!song) {song={id:`submission-${crypto.randomUUID()}`,uploaderId:user.id,artistName:user.fullName,createdAt:new Date().toISOString(),version:0};state.submissions.push(song);}
            Object.assign(song,metadata,{status:'PENDING',moderationNote:'',version:song.version+1,requestId,audioName:audio?.name || song.audioName,coverName:cover?.name || song.coverName});workspace.write(state);return normalizeSubmission(song);
        },
        async adminSongs(filter={}) {if(mode==='api')return readPage(await request(`/admin/songs${query(filter)}`),normalizeSubmission);const state=workspace.read();requireCapability(state,'song.review');return pageOf(state.submissions.map(normalizeSubmission),filter);},
        async adminUsers(filter={}) {if(mode==='api')return readPage(await request(`/admin/users${query(filter)}`),normalizeUser);const state=workspace.read();requireCapability(state,'user.read');return pageOf(state.users.map(normalizeUser),filter);},
        async adminApplications(filter={}) {if(mode==='api')return readPage(await request(`/admin/artist-applications${query(filter)}`),normalizeApplication);const state=workspace.read();requireCapability(state,'artist.review');return pageOf(state.applications.map(normalizeApplication),filter);},
        async moderate(target,action,{note='',version}={}) {
            target=id(target);if(!['approve','reject','block','unblock'].includes(action))throw new Error('Thao tác kiểm duyệt không hợp lệ.');
            if(['reject','block'].includes(action) && (!note.trim() || note.trim().length>2000))throw new Error('Nhập lý do từ 1 đến 2.000 ký tự.');
            if(mode==='api'){const result=matching(await request(`/admin/songs/${target}/${action}`,{method:'POST',body:{moderationNote:note.trim(),version}}),target,normalizeSubmission);if(result.version<=version||result.status!=={approve:'ACTIVE',reject:'REJECTED',block:'BLOCKED',unblock:'ACTIVE'}[action])throw new Error('Máy chủ chưa xác nhận trạng thái kiểm duyệt mới.');return result;}
            const state=workspace.read();const moderator=requireCapability(state,'song.review');const song=state.submissions.find(item=>item.id===target);if(!song || song.version!==version)throw new ApiError('Bài hát đã thay đổi. Làm mới trước khi duyệt.',409);
            const permitted={approve:'PENDING',reject:'PENDING',block:'ACTIVE',unblock:'BLOCKED'};
            if(song.status!==permitted[action])throw new ApiError('Bài hát không còn ở trạng thái phù hợp.',409);
            const before={status:song.status,version:song.version};song.status={approve:'ACTIVE',reject:'REJECTED',block:'BLOCKED',unblock:'ACTIVE'}[action];song.moderationNote=['reject','block'].includes(action)?note.trim():'';song.version++;audit(state,moderator,{action:'song.'+action,targetType:'SONG',targetId:song.id,targetLabel:song.title,reason:note.trim(),before,after:{status:song.status,version:song.version}});notify(state,song.uploaderId,{key:`song-${song.id}-${song.version}`,title:'Bài hát đã có kết quả kiểm duyệt',body:`${song.title}: ${{ACTIVE:'được phát hành',REJECTED:'chưa được duyệt',BLOCKED:'đã bị chặn'}[song.status]}.${song.moderationNote?` Lý do: ${song.moderationNote}`:''}`,target:'artist-studio',type:'MODERATION'});workspace.write(state);return normalizeSubmission(song);
        },
        async reviewApplication(target,action,{note='',version}={}) {
            target=id(target);if(!['approve','reject','request-changes'].includes(action) || (action!=='approve' && (!note.trim() || note.length>2000)))throw new Error('Nhập lý do từ chối hợp lệ.');
            if(mode==='api'){const result=matching(await request(`/admin/artist-applications/${target}/${action}`,{method:'POST',body:{moderationNote:note.trim(),version}}),target,normalizeApplication);if(result.version<=version||result.status!==({approve:'APPROVED',reject:'REJECTED','request-changes':'CHANGES_REQUESTED'}[action]))throw new Error('Máy chủ chưa xác nhận kết quả hồ sơ.');return result;}
            const state=workspace.read();const moderator=requireCapability(state,'artist.review');const application=state.applications.find(item=>item.id===target);if(!application || application.version!==version || application.status!=='PENDING')throw new ApiError('Hồ sơ đã thay đổi. Làm mới trước khi duyệt.',409);
            const before={status:application.status,version:application.version};application.status={approve:'APPROVED',reject:'REJECTED','request-changes':'CHANGES_REQUESTED'}[action];application.moderationNote=note.trim();application.version++;audit(state,moderator,{action:'artist.'+action,targetType:'APPLICATION',targetId:application.id,targetLabel:application.artistName,reason:note.trim(),before,after:{status:application.status,version:application.version}});
            if(action==='approve')state.users.find(user=>user.id===application.userId).role='ARTIST';notify(state,application.userId,{key:`application-${application.id}-${application.version}`,title:'Hồ sơ nghệ sĩ đã có kết quả',body:application.status==='APPROVED'?'Hồ sơ đã được chấp thuận. Đăng nhập lại để cập nhật quyền nghệ sĩ.':`Hồ sơ chưa được duyệt. ${application.moderationNote}`,target:'artist-application',type:'MODERATION'});workspace.write(state);return normalizeApplication(application);
        },
        async setLocked(target,locked) {
            target=id(target);if(typeof locked!=='boolean')throw new Error('Trạng thái tài khoản không hợp lệ.');
            if(mode==='api'){const result=matching(await request(`/admin/users/${target}/${locked?'lock':'unlock'}`,{method:'POST',body:{}}),target,normalizeUser);if(result.locked!==locked)throw new Error('Máy chủ chưa xác nhận trạng thái khóa tài khoản.');return result;}
            const state=workspace.read();const user=requireCapability(state,'user.manage');if(user.id===target)throw new Error('Không thể khóa chính tài khoản đang dùng.');const subject=state.users.find(user=>user.id===target);if(!subject)throw new Error('Không tìm thấy người dùng.');if(locked&&effectiveAccess(state,subject)==='OWNER'&&state.users.filter(item=>effectiveAccess(state,item)==='OWNER').length<=1)throw new ApiError('Không thể khóa quản trị viên toàn quyền cuối cùng.',409);const before={locked:subject.locked};subject.locked=locked;governance(state).userVersions[target]=(governance(state).userVersions[target]||0)+1;audit(state,user,{action:locked?'user.lock':'user.unlock',targetType:'USER',targetId:target,targetLabel:subject.fullName,before,after:{locked}});workspace.write(state);return normalizeUser(subject);
        }
    };
}
