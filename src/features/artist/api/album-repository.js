import {createHttpClient,ApiError} from '../../../shared/api/http-client.js';
import {createDemoWorkspace} from '../../account/api/account-repository.js';
import {extensions,actor,id,text,now,notify,checked,imageUrl,rasterData} from '../../engagement/api/extension-core.js';
import {validId,safeUrl} from '../../../shared/ui/format.js';
import {validateCover} from './studio-repository.js';
export function normalizeRelease(value) {
    if(!value||!validId(value.id)||!validId(value.ownerId)||typeof value.title!=='string'||!value.title.trim()||typeof value.description!=='string'||!['DRAFT','PUBLISHED'].includes(value.status)||!Number.isInteger(value.version)||value.version<0||!Array.isArray(value.tracks)||!Number.isFinite(Date.parse(value.createdAt)))throw new Error('Thông tin album không hợp lệ.');
    if(value.status==='PUBLISHED'&&!Number.isFinite(Date.parse(value.publishedAt)))throw new Error('Bản phát hành thiếu thời điểm công khai.');
    const seen=new Set();const tracks=value.tracks.map(track=>{if(!track||!validId(track.id)||typeof track.title!=='string'||!['PENDING','ACTIVE','REJECTED','BLOCKED'].includes(track.status)||seen.has(String(track.id)))throw new Error('Danh sách bài trong album không hợp lệ.');seen.add(String(track.id));return {id:String(track.id),title:track.title,status:track.status,audioUrl:safeUrl(track.audioUrl),genre:typeof track.genre==='string'?track.genre:''};});
    return {id:String(value.id),ownerId:String(value.ownerId),ownerName:typeof value.ownerName==='string'?value.ownerName:'Nghệ sĩ Sonora',title:value.title,description:value.description,status:value.status,coverUrl:imageUrl(value.coverUrl),version:value.version,tracks,createdAt:value.createdAt,publishedAt:Number.isFinite(Date.parse(value.publishedAt))?value.publishedAt:null};
}
export function createAlbumRepository(config={}, {storage,fetcher,workspace=createDemoWorkspace(storage)}={}) {
    const mode=config.mode||'demo';if(!['demo','api'].includes(mode))throw new Error('Chế độ dữ liệu không hợp lệ.');
    const request=createHttpClient({...config,baseUrl:config.apiBase||'/api',fetcher});
    const spring = mode === 'api' && config.apiContract === 'spring';
    const pendingReleaseIds = new Map();
    const mapSpringRelease = ({release, songs, coverUrl}, published = false) => ({
        ...normalizeRelease({
            ...release, ownerId: release.userId, description: release.description || '', version: 0, coverUrl,
            status: published ? 'PUBLISHED' : 'DRAFT', publishedAt: published ? release.createdAt : null, tracks: songs
        }),
        kind: release.kind
    });
    const springList = async (path, published = false) => {
        const entries = [];
        for (let page = 0; ; page++) {
            const rows = await request(`${path}?page=${page}&size=50`);
            entries.push(...rows.map(row => mapSpringRelease(row, published)));
            if (rows.length < 50) return entries;
        }
    };
    const materialize=(state,album,isPublic=false)=>normalizeRelease({...album,ownerName:state.users.find(user=>user.id===album.ownerId)?.fullName||'Nghệ sĩ Sonora',tracks:album.trackIds.map(key=>state.submissions.find(track=>track.id===key&&track.uploaderId===album.ownerId)).filter(track=>track&&(!isPublic||track.status==='ACTIVE'))});
    const owner=(state,key)=>{const user=actor(state,['ARTIST','ADMIN']);const album=extensions(state).albums.find(item=>item.id===key&&item.ownerId===user.id);if(!album)throw new ApiError('Không tìm thấy album của bạn.',404);return album;};
    const own=(value,key)=>{const result=checked(value,normalizeRelease,key);if(config.userId&&result.ownerId!==String(config.userId))throw new Error('Album không thuộc nghệ sĩ hiện tại.');return result;};
    return {
        mode, spring,
        async list(){if(spring)return springList('/artists/me/releases');if(mode==='api'){const rows=await request('/artist/albums');if(!Array.isArray(rows))throw new Error('Danh sách album không hợp lệ.');return rows.map(row=>own(row));}const state=workspace.read();const user=actor(state,['ARTIST','ADMIN']);return extensions(state).albums.filter(album=>album.ownerId===user.id).map(album=>materialize(state,album));},
        async get(key){key=id(key);if(spring){const result=(await springList('/artists/me/releases')).find(row=>row.id===key);if(!result)throw new ApiError('Không tìm thấy bản phát hành.',404);return result;}if(mode==='api')return own(await request(`/artist/albums/${key}`),key);const state=workspace.read();return materialize(state,owner(state,key));},
        async publicRelease(key, artistId){key=id(key);if(spring){const result=artistId && (await springList(`/artists/${id(artistId)}/releases`, true)).find(row=>row.id===key);if(!result)throw new ApiError('Không tìm thấy bản phát hành.',404);return result;}if(mode==='api'){const value=checked(await request(`/releases/${key}`),normalizeRelease,key);if(value.status!=='PUBLISHED'||value.tracks.some(track=>track.status!=='ACTIVE'))throw new Error('Album chưa có bản phát hành công khai hợp lệ.');return value;}const state=workspace.read();const album=extensions(state).albums.find(item=>item.id===key&&item.status==='PUBLISHED'&&state.users.some(user=>user.id===item.ownerId&&!user.locked));if(!album)throw new ApiError('Album chưa phát hành hoặc đã được thu hồi.',404);return materialize(state,album,true);},
        async save(draft,{cover,requestId,key}={}) {
            id(requestId);if(key)key=id(key);const body={title:text(draft.title,120),description:text(draft.description,2000,false),trackIds:draft.trackIds,version:draft.version};
            if(!Array.isArray(body.trackIds)||body.trackIds.some(value=>!validId(value))||new Set(body.trackIds).size!==body.trackIds.length||body.trackIds.length>100||!Number.isInteger(body.version)||body.version<0)throw new Error('Chọn tối đa 100 bài hát, mỗi bài một lần.');
            if (spring) {
                validateCover(cover);
                const metadata = {title: text(draft.title, 100), description: body.description, kind: draft.kind === 'EP' ? 'EP' : 'ALBUM'};
                const songIds = body.trackIds.map(Number);
                if (songIds.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error('Danh sách bài hát không hợp lệ.');
                const path = '/artists/me/releases';
                const existing = key || pendingReleaseIds.get(requestId);
                const release = await request(existing ? `${path}/${existing}` : path, {method: existing ? 'PUT' : 'POST', body: metadata});
                if (!key) pendingReleaseIds.set(requestId, id(release.id));
                const releasePath = `${path}/${id(release.id)}`;
                let saved;
                try {
                    saved = await request(`${releasePath}/songs`, {method: 'PUT', body: {songIds}});
                } catch (error) {
                    throw new Error(`Đã lưu thông tin bản phát hành. Chưa lưu được danh sách bài hát. ${error.message}`);
                }
                if (cover) {
                    const upload = new FormData();
                    upload.append('cover', cover);
                    try {
                        saved = await request(`${releasePath}/cover`, {method: 'PUT', body: upload, timeoutMs: 60000});
                        if (!imageUrl(saved?.coverUrl)) throw new Error('Máy chủ chưa xác nhận ảnh bìa.');
                    } catch (error) {
                        throw new Error(`Đã lưu bản phát hành và danh sách bài hát. Chưa lưu được ảnh bìa. ${error.message}`);
                    }
                }
                const result = mapSpringRelease(saved);
                if (result.id !== id(release.id) || (config.userId && result.ownerId !== String(config.userId))) {
                    throw new Error('Bản phát hành không khớp với yêu cầu lưu.');
                }
                pendingReleaseIds.delete(requestId);
                return result;
            }
            const image=cover?await rasterData(cover):null;
            if(mode==='api'){
                const data=new FormData();data.append('metadata',new Blob([JSON.stringify(body)],{type:'application/json'}));if(cover)data.append('cover',cover);
                const value=own(await request(key?`/artist/albums/${key}`:'/artist/albums',{method:key?'PUT':'POST',body:data,headers:{'Idempotency-Key':requestId},timeoutMs:60000}),key);
                if(value.status!=='DRAFT'||(key&&value.version<=body.version))throw new Error('Máy chủ chưa xác nhận bản nháp album.');return value;
            }
            const state=workspace.read();const user=actor(state,['ARTIST','ADMIN']);const data=extensions(state);
            const fingerprint=JSON.stringify(body)+`${cover?.name||''}:${cover?.size||0}`;
            const replay=data.albums.find(album=>album.ownerId===user.id&&album.requestId===requestId);if(replay){if(replay.requestFingerprint!==fingerprint)throw new ApiError('Mã yêu cầu đã được dùng cho một bản nháp khác.',409);return materialize(state,replay);}
            if(body.trackIds.some(trackId=>!state.submissions.some(track=>track.id===trackId&&track.uploaderId===user.id)))throw new Error('Chỉ thêm những bài do bạn đăng.');
            let album=key?owner(state,key):null;if(album&&(album.status!=='DRAFT'||album.version!==body.version))throw new ApiError('Album đã thay đổi. Thu hồi bản phát hành và làm mới trước khi sửa.',409);
            if(!album){album={id:`release-${crypto.randomUUID()}`,ownerId:user.id,createdAt:now(),status:'DRAFT',version:0,coverUrl:'',publishedAt:null};data.albums.push(album);}
            Object.assign(album,body,{version:album.version+1,requestId,requestFingerprint:fingerprint});if(image)album.coverUrl=image;workspace.write(state);return materialize(state,album);
        },
        async setPublished(key,published,version) {
            key=id(key);if(typeof published!=='boolean'||!Number.isInteger(version))throw new Error('Trạng thái phát hành không hợp lệ.');
            if(mode==='api'){const row=own(await request(`/artist/albums/${key}/${published?'publish':'unpublish'}`,{method:'POST',body:{version}}),key);if(row.status!==(published?'PUBLISHED':'DRAFT')||row.version<=version)throw new Error('Máy chủ chưa xác nhận trạng thái phát hành.');return row;}
            const state=workspace.read();const album=owner(state,key);if(album.version!==version||album.status===(published?'PUBLISHED':'DRAFT'))throw new ApiError('Album đã thay đổi. Làm mới để kiểm tra.',409);
            if(published&&(!album.trackIds.length||album.trackIds.some(trackId=>!state.submissions.some(track=>track.id===trackId&&track.uploaderId===album.ownerId&&track.status==='ACTIVE'))))throw new Error('Album cần ít nhất một bài đã được duyệt; bỏ các bài chưa được phát hành trước khi đăng album.');
            album.status=published?'PUBLISHED':'DRAFT';album.version++;if(published){album.publishedAt=now();const data=extensions(state);for(const follow of data.follows.filter(item=>item.to===album.ownerId))notify(state,follow.from,{key:`release-${album.id}-${album.version}`,title:'Album mới từ người bạn theo dõi',body:album.title,target:`release/${album.id}`,type:'ALBUM'});}workspace.write(state);return materialize(state,album);
        },
        async remove(key,version) {key=id(key);if(spring){await request(`/artists/me/releases/${key}`, {method:'DELETE',allowEmpty:true});return;}if(mode==='api'){const result=await request(`/artist/albums/${key}`,{method:'DELETE',headers:{'If-Match':String(version)}});if(result!==null&&result?.deleted!==true)throw new Error('Máy chủ chưa xác nhận xóa album.');return;}
            const state=workspace.read();const album=owner(state,key);if(album.status!=='DRAFT'||album.version!==version)throw new ApiError('Chỉ xóa bản nháp đúng phiên bản. Thu hồi album trước khi xóa.',409);const data=extensions(state);data.albums=data.albums.filter(item=>item.id!==key);workspace.write(state);
        }
    };
}
