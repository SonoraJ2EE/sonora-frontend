import {requireCapability,audit} from '../../admin/api/governance.js';
import {createHttpClient,ApiError} from '../../../shared/api/http-client.js';
import {createDemoWorkspace} from '../../account/api/account-repository.js';
import {normalizeLibrary} from '../../../shared/api/sonora-repository.js';
import {safeUrl,validId} from '../../../shared/ui/format.js';
import {extensions,actor,id,text,now,notify,normalizeNotification,normalizeCase,normalizePage,paginate,checked,imageUrl} from './extension-core.js';
export const genres=['Indie pop','R&B','Acoustic','Hip-hop','Rock','Điện tử','Nhạc Việt'];
export const reportReasons={COPYRIGHT:'Quyền tác giả',HARMFUL:'Nội dung không phù hợp',SPAM:'Spam hoặc mạo danh',OTHER:'Lý do khác'};
const read=(storage,key)=>{try{return JSON.parse(storage?.getItem(key));}catch{return null;}};
export function normalizePublicUser(value) {
    if(!value || !validId(value.id) || typeof value.fullName!=='string' || typeof value.bio!=='string' || typeof value.following!=='boolean' || typeof value.isOwn!=='boolean' || typeof value.isPublic!=='boolean' || !Number.isInteger(value.followerCount) || value.followerCount<0 || !Number.isInteger(value.followingCount) || value.followingCount<0 || !Array.isArray(value.playlists))throw new Error('Hồ sơ công khai không hợp lệ.');
    if(value.releases!==undefined&&!Array.isArray(value.releases))throw new Error('Danh sách phát hành công khai không hợp lệ.');
    if(!value.isPublic&&!value.isOwn)return {id:String(value.id),fullName:'Hồ sơ riêng tư',bio:'Hồ sơ này hiện không được công khai.',avatarUrl:'',following:value.following,isOwn:false,isPublic:false,followerCount:0,followingCount:0,releases:[],playlists:[]};
    const releases=(value.releases||[]).map(item=>{if(!validId(item.id)||typeof item.title!=='string'||!Number.isInteger(item.trackCount)||item.trackCount<0)throw new Error('Album công khai không hợp lệ.');return {id:String(item.id),title:item.title,trackCount:item.trackCount};});
    return {id:String(value.id),fullName:value.fullName,bio:value.bio,avatarUrl:imageUrl(value.avatarUrl),following:value.following,isOwn:value.isOwn,isPublic:value.isPublic,followerCount:value.followerCount,followingCount:value.followingCount,releases,playlists:value.playlists.map(item=>{if(!validId(item.id)||!validId(item.shareId)||typeof item.title!=='string'||!Number.isInteger(item.trackCount)||item.trackCount<0)throw new Error('Playlist công khai không hợp lệ.');return {id:String(item.id),shareId:String(item.shareId),title:item.title,trackCount:item.trackCount,cover:safeUrl(item.cover)};})};
}
export function normalizePreferences(value,catalog) {
    if(!value || typeof value.completed!=='boolean' || !Array.isArray(value.artistIds) || !Array.isArray(value.genres) || !Number.isInteger(value.version) || value.version<0)throw new Error('Gu âm nhạc chưa hợp lệ.');
    return {completed:value.completed,artistIds:[...new Set(value.artistIds.map(String))].filter(key=>catalog.artists.some(artist=>artist.id===key)),genres:[...new Set(value.genres)].filter(genre=>genres.includes(genre)),version:value.version};
}
export function createEngagementRepository(config={}, {storage,fetcher,workspace=createDemoWorkspace(storage),catalog={artists:[],tracks:[],albums:[],collections:[]}}={}) {
    const mode=config.mode||'demo';if(!['demo','api'].includes(mode))throw new Error('Chế độ dữ liệu không hợp lệ.');
    const spring = mode === 'api' && config.apiContract === 'spring';
    const noticeKey = `sonora.notifications.read.${config.userId}`;
    let readNotices = {};
    if (spring) {
        try { readNotices = JSON.parse(storage?.getItem(noticeKey) || '{}') || {}; } catch { /* Recover local read markers. */ }
    }
    const notices = new Map();
    let cursor = 0;
    const assortedNotices = () => [...notices.values()].reverse().map(row => ({...row, readAt: readNotices[row.id] || null}));
    const titles = {
        PAYMENT_SUCCESS: 'Thanh toán Premium thành công', ARTIST_APPROVED: 'Hồ sơ nghệ sĩ đã được duyệt',
        ARTIST_REJECTED: 'Hồ sơ nghệ sĩ chưa được duyệt', SONG_APPROVED: 'Bài hát đã được duyệt',
        SONG_REJECTED: 'Bài hát chưa được duyệt', SONG_BLOCKED: 'Bài hát đã bị chặn', SONG_UNBLOCKED: 'Bài hát đã được mở lại'
    };
    const rememberNotice = row => {
        if (!Number.isSafeInteger(row.id) || row.id <= cursor) return;
        const payload = row.payload || {};
        const billing = row.type === 'PAYMENT_SUCCESS';
        const artist = typeof row.type === 'string' && row.type.startsWith('ARTIST_');
        const type = billing ? 'SUBSCRIPTION' : Object.hasOwn(titles, row.type) ? 'MODERATION' : 'SYSTEM';
        const target = billing ? 'subscription' : artist ? 'artist-application' : type === 'MODERATION' ? 'artist-studio' : '';
        notices.set(String(row.id), normalizeNotification({
            id: String(row.id), type, target, title: titles[row.type] || 'Cập nhật từ Sonora',
            body: [payload.title || payload.stageName, payload.note].filter(item => typeof item === 'string').join(' · '),
            createdAt: row.createdAt, readAt: null
        }));
        cursor = row.id;
    };
    const markRead = keys => {
        keys.forEach(key => { readNotices[key] ||= now(); });
        try { storage?.setItem(noticeKey, JSON.stringify(readNotices)); } catch { /* Keep read markers in memory. */ }
    };
    const request=createHttpClient({...config,baseUrl:config.apiBase||'/api',fetcher});
    const ownCases=(items,appeal=false)=>{if(!Array.isArray(items))throw new Error('Danh sách hồ sơ không hợp lệ.');return items.map(value=>{const row=normalizeCase(value,appeal);if(config.userId && row.userId!==String(config.userId))throw new Error('Hồ sơ không thuộc tài khoản hiện tại.');return row;});};
    const deriveNotices=(state,user)=>{
        notify(state,user.id,{key:'welcome',title:'Chào mừng đến Sonora',body:'Quản lý gu âm nhạc và tìm những giai điệu của riêng bạn.',target:'onboarding'});
        const plan=read(storage,`sonora.premium.demo.v1.${user.id}`)?.subscription;
        if(plan?.status==='ACTIVE'&&Date.parse(plan.expiresAt)>Date.now()&&Date.parse(plan.expiresAt)-Date.now()<=7*86400000)notify(state,user.id,{key:`expiry-${plan.expiresAt}`,title:'Gói Premium sắp hết hạn',body:'Xem thời hạn và các gói gia hạn khi bạn sẵn sàng.',target:'subscription',type:'SUBSCRIPTION'});
    };
    const publicUser=(state,user)=>{
        const data=extensions(state);const own=state.sessionId===user.id;
        const isPublic=data.privacy[user.id]!==false;
        if(user.locked || (!isPublic && !own))throw new ApiError('Hồ sơ hiện không được công khai.',404);
        const saved=read(storage,`sonora.library.v2.${user.id}`) || (user.id==='demo-user'?read(storage,'sonora.library.v1'):null);
        const playlists=(saved?.playlists||[]).filter(item=>item.visibility==='PUBLIC' && validId(item.shareId)).map(item=>({id:item.id,title:item.title,shareId:item.shareId,cover:item.cover,trackCount:Array.isArray(item.tracks)?item.tracks.length:0}));
        const releases=data.albums.filter(item=>item.ownerId===user.id&&item.status==='PUBLISHED').map(item=>({id:item.id,title:item.title,trackCount:item.trackIds.filter(key=>state.submissions.some(song=>song.id===key&&song.status==='ACTIVE')).length}));
        return normalizePublicUser({id:user.id,fullName:user.fullName,bio:user.bio||'',avatarUrl:user.avatarUrl||'',isOwn:own,isPublic,following:data.follows.some(item=>item.from===state.sessionId && item.to===user.id),followerCount:data.follows.filter(item=>item.to===user.id).length,followingCount:data.follows.filter(item=>item.from===user.id).length,playlists,releases});
    };
    const target=(state,type,key)=>{
        let value;
        if(type==='SONG'){value=catalog.tracks.find(item=>item.id===key) || state.submissions.find(item=>item.id===key && item.status==='ACTIVE');}
        if(type==='ALBUM'){value=catalog.albums.find(item=>item.id===key) || extensions(state).albums.find(item=>item.id===key && item.status==='PUBLISHED');}
        if(type==='USER'){const user=state.users.find(item=>item.id===key);if(user){publicUser(state,user);value={title:user.fullName};}}
        if(type==='PLAYLIST'){const owner=read(storage,'sonora.playlists.shared.demo.v1')?.[key];const ownerId=typeof owner==='string'&&owner.startsWith('sonora.library.v2.')?owner.slice('sonora.library.v2.'.length):'demo-user';const list=owner&&!extensions(state).deletedUserIds.includes(ownerId)&&read(storage,owner)?.playlists?.find(item=>item.shareId===key && item.visibility==='PUBLIC');if(list)value=list;}
        if(!value)throw new ApiError('Nội dung không còn khả dụng để báo cáo.',404);return value.title;
    };
    return {
        mode,
        watchNotifications(refresh) {
            if (!spring || typeof EventSource === 'undefined') return null;
            const stream = new EventSource(`${(config.apiBase || '/api').replace(/\/$/, '')}/notifications/stream?after=${cursor}`);
            stream.addEventListener('notification', refresh);
            stream.addEventListener('session-invalidated', () => {
                stream.close();
                config.onUnauthorized?.();
            });
            return stream;
        },
        async notifications() {
            if (spring) {
                for (;;) {
                    const batch = await request(`/notifications?after=${cursor}&limit=50`);
                    const previous = cursor;
                    batch.forEach(rememberNotice);
                    if (batch.length < 50 || previous === cursor) return assortedNotices();
                }
            }
            if(mode==='api'){const value=await request('/me/notifications');if(!Array.isArray(value))throw new Error('Danh sách thông báo không hợp lệ.');return value.map(normalizeNotification);}
            const state=workspace.read();const user=actor(state);const data=extensions(state);
            deriveNotices(state,user);
            // A read can display derived notices even if storage is read-only; mutations still require persistence.
            return data.notifications.filter(item=>item.userId===user.id).map(normalizeNotification);
        },
        async readNotification(key) {
            if (spring) {
                if (!notices.has(key)) throw new ApiError('Không tìm thấy thông báo.', 404);
                markRead([key]);
                return {...notices.get(key), readAt: readNotices[key]};
            }
            key=id(key);if(mode==='api'){const result=checked(await request(`/me/notifications/${key}/read`,{method:'POST',body:{}}),normalizeNotification,key);if(!result.readAt)throw new Error('Máy chủ chưa xác nhận đã đọc.');return result;}
            const state=workspace.read();const user=actor(state);deriveNotices(state,user);
            const record=extensions(state).notifications.find(item=>item.id===key && item.userId===user.id);
            if(!record)throw new ApiError('Thông báo không còn khả dụng. Làm mới để cập nhật.',404);record.readAt=record.readAt||now();workspace.write(state);return normalizeNotification(record);
        },
        async readAll() {
            if (spring) {
                markRead([...notices.keys()]);
                return assortedNotices();
            }
            if(mode==='api'){const value=await request('/me/notifications/read-all',{method:'POST',body:{}});if(!Array.isArray(value))throw new Error('Máy chủ chưa xác nhận danh sách đã đọc.');const rows=value.map(normalizeNotification);if(rows.some(row=>!row.readAt))throw new Error('Vẫn có thông báo chưa được xác nhận đã đọc.');return rows;}
            const state=workspace.read();const user=actor(state);deriveNotices(state,user);const data=extensions(state);data.notifications.filter(item=>item.userId===user.id).forEach(item=>{item.readAt=item.readAt||now();});workspace.write(state);return data.notifications.filter(item=>item.userId===user.id).map(normalizeNotification);
        },
        async community(filter={}) {if(mode==='api')return normalizePage(await request(`/users?${new URLSearchParams({q:filter.q||'',page:String(filter.page||0),size:'10'})}`),normalizePublicUser);const state=workspace.read();return paginate(state.users.filter(user=>!user.locked && user.role!=='ADMIN' && extensions(state).privacy[user.id]!==false).map(user=>publicUser(state,user)),filter);},
        async publicProfile(key) {
            key=id(key);
            if(mode==='api'){
                let raw;try{raw=await request(`/users/${key}`);}catch(error){if(error.status===404)throw new ApiError('Hồ sơ không tồn tại hoặc hiện không được công khai.',404);throw error;}
                const value=checked(raw,normalizePublicUser,key);
                if(value.isOwn&&config.userId&&String(config.userId)!==key)throw new Error('Hồ sơ không khớp tài khoản hiện tại.');
                if(!value.isOwn&&!value.isPublic)throw new ApiError('Hồ sơ hiện không được công khai.',404);
                return value;
            }
            const state=workspace.read();const user=state.users.find(item=>item.id===key);if(!user)throw new ApiError('Không tìm thấy hồ sơ.',404);return publicUser(state,user);
        },
        async follow(key,following) {
            key=id(key);if(typeof following!=='boolean')throw new Error('Trạng thái theo dõi không hợp lệ.');
            if(mode==='api'){const row=checked(await request(`/users/${key}/follow`,{method:'PUT',body:{following}}),normalizePublicUser,key);if(row.following!==following)throw new Error('Máy chủ chưa xác nhận trạng thái theo dõi.');return row;}
            const state=workspace.read();const user=actor(state);if(key===user.id)throw new Error('Bạn không thể theo dõi chính mình.');const subject=state.users.find(item=>item.id===key);if(!subject)throw new ApiError('Không tìm thấy hồ sơ.',404);if(following)publicUser(state,subject);
            const data=extensions(state);const existed=data.follows.some(item=>item.from===user.id && item.to===key);data.follows=data.follows.filter(item=>!(item.from===user.id && item.to===key));if(following)data.follows.push({from:user.id,to:key});
            if(following&&!existed)notify(state,key,{key:`follow-${user.id}-${crypto.randomUUID()}`,title:'Có người theo dõi bạn',body:`${user.fullName} đang theo dõi hồ sơ công khai của bạn.`,target:`user/${user.id}`,type:'SOCIAL'});
            workspace.write(state);return !following&&(subject.locked||data.privacy[subject.id]===false)?normalizePublicUser({id:subject.id,fullName:'Hồ sơ riêng tư',bio:'Hồ sơ này hiện không được công khai.',avatarUrl:'',isOwn:false,isPublic:false,following:false,followerCount:0,followingCount:0,playlists:[],releases:[]}):publicUser(state,subject);
        },
        async setPublic(isPublic) {if(typeof isPublic!=='boolean')throw new Error('Quyền xem hồ sơ không hợp lệ.');if(mode==='api'){const value=await request('/me/public-profile',{method:'PUT',body:{isPublic}});if(value?.isPublic!==isPublic)throw new Error('Máy chủ chưa xác nhận quyền xem hồ sơ.');return value;}const state=workspace.read();const user=actor(state);extensions(state).privacy[user.id]=isPublic;workspace.write(state);return {isPublic};},
        async following() {if(mode==='api'){const value=await request('/me/following');if(!Array.isArray(value))throw new Error('Danh sách theo dõi không hợp lệ.');return value.map(normalizePublicUser);}const state=workspace.read();const user=actor(state);return extensions(state).follows.filter(item=>item.from===user.id).map(item=>state.users.find(subject=>subject.id===item.to)).filter(subject=>subject&&!subject.locked).map(subject=>extensions(state).privacy[subject.id]===false?normalizePublicUser({id:subject.id,fullName:'Hồ sơ riêng tư',bio:'Hồ sơ này hiện không được công khai.',avatarUrl:'',isOwn:false,isPublic:false,following:true,followerCount:0,followingCount:0,playlists:[],releases:[]}):publicUser(state,subject));},
        async preferences() {if(mode==='api')return normalizePreferences(await request('/me/onboarding'),catalog);const state=workspace.read();const user=actor(state);return normalizePreferences(extensions(state).onboarding[user.id]||{completed:true,artistIds:[],genres:[],version:0},catalog);},
        async savePreferences(draft) {
            const value=normalizePreferences(draft,catalog);if(!value.completed || value.artistIds.length>20 || value.genres.length>genres.length)throw new Error('Chọn tối đa 20 nghệ sĩ hoặc bỏ qua để bắt đầu.');
            if (spring) {
                const result = await request('/me/onboarding', {method: 'PUT', body: value});
                const preferences = normalizePreferences(result?.preferences, catalog);
                if (!preferences.completed || preferences.version <= value.version || !Array.isArray(result?.followedArtists)) {
                    throw new Error('Máy chủ chưa xác nhận gu âm nhạc và nghệ sĩ theo dõi.');
                }
                const {followedArtists} = normalizeLibrary(result, catalog);
                return {preferences, library: {followedArtists}};
            }
            if(mode==='api'){const result=await request('/me/onboarding',{method:'PUT',body:value});const preferences=normalizePreferences(result?.preferences,catalog);if(!preferences.completed || preferences.version<=value.version || !['likes','saved','playlists'].every(key=>Array.isArray(result?.library?.[key])))throw new Error('Máy chủ chưa xác nhận gu âm nhạc và thư viện.');return {preferences,library:normalizeLibrary(result.library,catalog)};}
            const state=workspace.read();const user=actor(state);const data=extensions(state);const previous=data.onboarding[user.id]||{version:0};if(previous.version!==value.version)throw new ApiError('Gu âm nhạc đã thay đổi. Làm mới trước khi lưu.',409);
            const key=`sonora.library.v2.${user.id}`;const old=read(storage,key) || (user.id==='demo-user'?read(storage,'sonora.library.v1'):null);const library=normalizeLibrary(old||{},catalog);library.followedArtists=[...new Set([...library.followedArtists,...value.artistIds])];
            data.onboarding[user.id]={...value,version:value.version+1};if(!storage)throw new Error('Không lưu được gu âm nhạc.');storage.setItem(key,JSON.stringify(library));workspace.write(state);return {preferences:data.onboarding[user.id],library};
        },
        async myCases(appeal=false) {if(mode==='api')return ownCases(await request(appeal?'/me/appeals':'/me/reports'),appeal);const state=workspace.read();const user=actor(state);return extensions(state)[appeal?'appeals':'reports'].filter(row=>row.userId===user.id).map(row=>normalizeCase(row,appeal));},
        async report(draft,requestId) {
            id(requestId);const body={targetType:draft.targetType,targetId:id(draft.targetId),reason:draft.reason,details:text(draft.details,2000)};if(!['SONG','ALBUM','PLAYLIST','USER'].includes(body.targetType) || !reportReasons[body.reason])throw new Error('Chọn loại nội dung và lý do báo cáo.');
            if(mode==='api'){const result=normalizeCase(await request('/me/reports',{method:'POST',body,headers:{'Idempotency-Key':requestId}}));if(result.targetId!==body.targetId||result.targetType!==body.targetType)throw new Error('Máy chủ chưa xác nhận đúng báo cáo.');return result;}
            const state=workspace.read();const user=actor(state);const data=extensions(state);const existing=data.reports.find(row=>row.userId===user.id && row.requestId===requestId);if(existing){if(['targetType','targetId','reason','details'].some(key=>existing[key]!==body[key]))throw new ApiError('Mã yêu cầu đã được dùng cho một báo cáo khác.',409);return normalizeCase(existing);}
            if(data.reports.some(row=>row.userId===user.id&&row.targetId===body.targetId&&row.targetType===body.targetType&&row.status==='OPEN'))throw new ApiError('Bạn đã có báo cáo đang được xử lý cho nội dung này.',409);
            const row={...body,id:`report-${crypto.randomUUID()}`,userId:user.id,targetTitle:target(state,body.targetType,body.targetId),status:'OPEN',response:'',version:0,createdAt:now(),requestId};data.reports.unshift(row);workspace.write(state);return normalizeCase(row);
        },
        async appeal(draft,requestId) {
            id(requestId);const body={targetId:id(draft.targetId),details:text(draft.details,2000)};
            if(mode==='api'){const result=normalizeCase(await request('/me/appeals',{method:'POST',body,headers:{'Idempotency-Key':requestId}}),true);if(result.status!=='OPEN'||result.targetId!==body.targetId)throw new Error('Máy chủ chưa xác nhận đúng khiếu nại.');return result;}
            const state=workspace.read();const user=actor(state,['ARTIST','ADMIN']);const data=extensions(state);const song=state.submissions.find(item=>item.id===body.targetId&&item.uploaderId===user.id&&['REJECTED','BLOCKED'].includes(item.status));if(!song)throw new ApiError('Chỉ khiếu nại bài của bạn đang bị từ chối hoặc chặn.',403);
            const existing=data.appeals.find(row=>row.userId===user.id&&row.requestId===requestId);if(existing){if(existing.targetId!==body.targetId||existing.details!==body.details)throw new ApiError('Mã yêu cầu đã được dùng cho một khiếu nại khác.',409);return normalizeCase(existing,true);}if(data.appeals.some(row=>row.targetId===song.id&&row.status==='OPEN'))throw new ApiError('Bài hát đã có khiếu nại đang xử lý.',409);
            const row={...body,id:`appeal-${crypto.randomUUID()}`,userId:user.id,targetType:'SONG',targetTitle:song.title,targetVersion:song.version,status:'OPEN',response:'',version:0,createdAt:now(),requestId};data.appeals.unshift(row);workspace.write(state);return normalizeCase(row,true);
        },
        async cases(appeal=false,filter={}) {if(mode==='api')return normalizePage(await request(`/admin/${appeal?'appeals':'reports'}?${new URLSearchParams({q:filter.q||'',status:filter.status||'',page:String(filter.page||0),size:'10'})}`),row=>normalizeCase(row,appeal));const state=workspace.read();requireCapability(state,appeal?'appeal.review':'case.review');return paginate(extensions(state)[appeal?'appeals':'reports'].map(row=>normalizeCase(row,appeal)),filter);},
        async resolveCase(key,{appeal=false,status,response,version}) {
            key=id(key);response=text(response,2000);if(!['RESOLVED','DISMISSED'].includes(status)||!Number.isInteger(version))throw new Error('Chọn kết quả xử lý và nhập phản hồi.');
            if(mode==='api'){const value=checked(await request(`/admin/${appeal?'appeals':'reports'}/${key}/resolve`,{method:'POST',body:{status,response,version}}),row=>normalizeCase(row,appeal),key);if(value.status!==status || value.version<=version)throw new Error('Máy chủ chưa xác nhận kết quả xử lý.');return value;}
            const state=workspace.read();const moderator=requireCapability(state,appeal?'appeal.review':'case.review');const data=extensions(state);const row=data[appeal?'appeals':'reports'].find(item=>item.id===key);if(!row||row.status!=='OPEN'||row.version!==version)throw new ApiError('Hồ sơ đã thay đổi. Làm mới trước khi xử lý.',409);
            if(appeal&&status==='RESOLVED'){const song=state.submissions.find(item=>item.id===row.targetId);if(!song||song.version!==row.targetVersion||!['REJECTED','BLOCKED'].includes(song.status))throw new ApiError('Bài hát đã thay đổi. Kiểm tra lại trước khi chấp nhận.',409);song.status='PENDING';song.version++;song.moderationNote=response;row.targetStatus='PENDING';}
            const before={status:row.status,version:row.version};row.status=status;row.response=response;row.version++;row.resolvedAt=now();audit(state,moderator,{action:appeal?'appeal.resolve':'report.resolve',targetType:appeal?'APPEAL':'REPORT',targetId:row.id,targetLabel:row.targetTitle,reason:response,before,after:{status:row.status,version:row.version,...(row.targetStatus?{targetStatus:row.targetStatus}:{})}});notify(state,row.userId,{key:`case-${row.id}-${row.version}`,title:appeal?'Khiếu nại đã có phản hồi':'Báo cáo đã có phản hồi',body:response,target:appeal?'appeals':'reports',type:'MODERATION'});workspace.write(state);return normalizeCase(row,appeal);
        }
    };
}
