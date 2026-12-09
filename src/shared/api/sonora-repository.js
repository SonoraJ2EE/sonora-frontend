import { demoCatalog } from '../../features/music/api/demo-catalog.js';
import { ApiError, createHttpClient } from './http-client.js';
import { extendedCatalog } from '../../features/music/api/extended-catalog.js';

const clone = (value) => structuredClone(value);
const idOf = (value) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const validId = (value) => /^[a-zA-Z0-9_-]+$/.test(value);
export const safeMediaUrl = (value) => typeof value === 'string' && (/^https?:\/\//i.test(value) || /^\/(?!\/)/.test(value)) ? value : null;
export function normalizeCatalog(raw, {allowSingles = false} = {}) {
    if (!raw || !['tracks', 'artists', 'albums', 'collections'].every((key) => Array.isArray(raw[key]))) throw new Error('Danh mục nhạc không hợp lệ.');
    const catalog = clone(raw);
    for (const key of ['tracks', 'artists', 'albums', 'collections']) {
        const ids = new Set();
        for (const item of catalog[key]) {
            item.id = idOf(item.id);
            const label = key === 'artists' ? item.name : item.title;
            if (!validId(item.id) || ids.has(item.id) || typeof label !== 'string' || !label.trim()) throw new Error('Dữ liệu danh mục bị thiếu hoặc trùng mã.');
            ids.add(item.id);
            item.cover = safeMediaUrl(item.cover) || (typeof item.cover==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(item.cover)&&item.cover.length<8*1024*1024?item.cover:demoCatalog.tracks[0].cover);
        }
    }
    for (const album of catalog.albums) {
        album.artistId = idOf(album.artistId);
        album.tracks = Array.isArray(album.tracks) ? album.tracks.map(idOf) : [];
        album.type = typeof album.type === 'string' ? album.type : 'Album';
        album.year = /^\d{4}$/.test(String(album.year)) ? album.year : null;
    }
    for (const track of catalog.tracks) {
        track.artistId = idOf(track.artistId); track.albumId = idOf(track.albumId);
        const artist = catalog.artists.find((item) => item.id === track.artistId);
        const hasAlbum = catalog.albums.some((item) => item.id === track.albumId);
        if (!artist || !(hasAlbum || (allowSingles && !track.albumId)) || !Number.isFinite(track.duration) || track.duration < 0) throw new Error('Bài hát thiếu nghệ sĩ, album hoặc thời lượng hợp lệ.');
        track.artist = artist.name;
        track.audioUrl = safeMediaUrl(track.audioUrl);
    }
    for (const list of [...catalog.collections, ...catalog.albums]) {
        list.description = typeof list.description === 'string' ? list.description : '';
        if (!Array.isArray(list.tracks)) throw new Error('Danh sách bài hát không hợp lệ.');
        list.tracks = list.tracks.map(idOf);
        if (list.tracks.some((id) => !catalog.tracks.some((track) => track.id === id))) throw new Error('Danh sách có bài hát không tồn tại.');
    }
    if (catalog.albums.some((album) => !catalog.artists.some((artist) => artist.id === album.artistId))) throw new Error('Album thiếu nghệ sĩ.');
    return catalog;
}

async function loadSpringCatalog(request) {
    const songs = await request('/songs');
    if (songs.length === 20) {
        for (let page = 1; ; page++) {
            const batch = await request(`/songs?page=${page}&size=20`);
            songs.push(...batch);
            if (batch.length < 20) break;
        }
    }
    const artistIds = [...new Set(songs.map(song => idOf(song.uploaderId)))];
    const artists = await Promise.all(artistIds.map(async id => {
        if (!validId(id)) throw new Error('Mã nghệ sĩ không hợp lệ.');
        try {
            const profile = await request(`/artists/${id}`);
            return {id, name: profile.stageName, bio: profile.bio, cover: profile.avatarUrl};
        } catch (error) {
            if (error.status !== 404) throw error;
            return {id, name: `Nghệ sĩ #${id}`, cover: '/images/placeholder.svg'};
        }
    }));
    const tracks = songs.map(song => ({
        id: song.id, artistId: song.uploaderId, title: song.title, duration: song.durationSeconds ?? 0,
        cover: safeMediaUrl(song.coverUrl) || '/images/placeholder.svg', audioUrl: song.audioUrl
    }));
    const index = new Map(tracks.map(track => [String(track.id), track]));
    const releases = await Promise.all(artists.map(async artist => {
        const rows = [];
        for (let page = 0; ; page++) {
            const batch = await request(`/artists/${artist.id}/releases?page=${page}&size=50`);
            rows.push(...batch);
            if (batch.length < 50) return rows;
        }
    }));
    const albums = releases.flat().flatMap(({release, songs: releaseSongs, coverUrl}) => {
        const albumTracks = releaseSongs.map(song => String(song.id)).filter(id => index.has(id));
        if (!albumTracks.length) return [];
        for (const id of albumTracks) index.get(id).albumId ||= release.id;
        return [{
            id: release.id, artistId: release.userId, title: release.title, description: release.description,
            type: release.kind === 'EP' ? 'EP' : 'Album', tracks: albumTracks,
            cover: safeMediaUrl(coverUrl) || index.get(albumTracks[0]).cover
        }];
    });
    return normalizeCatalog({tracks, artists, albums, collections: []}, {allowSingles: true});
}
export function normalizeLibrary(raw, catalog) {
    const known = (key) => new Set(catalog[key].map((item) => item.id));
    const trackIds = known('tracks'); const collectionIds = known('collections');
    const unique = (values, allowed) => [...new Set((Array.isArray(values) ? values : []).map(idOf).filter((id) => allowed.has(id)))];
    const playlistIds = new Set();
    const playlists = (Array.isArray(raw?.playlists) ? raw.playlists : []).filter((item) => {
        if (!item || !validId(idOf(item.id)) || collectionIds.has(idOf(item.id)) || playlistIds.has(idOf(item.id)) || typeof item.title !== 'string' || !item.title.trim()) return false;
        playlistIds.add(idOf(item.id)); return true;
    }).map((item) => ({ id: idOf(item.id), title: item.title.trim().slice(0, 80), description: typeof item.description === 'string' ? item.description.slice(0, 500) : '', tracks: unique(item.tracks, trackIds), cover: safeMediaUrl(item.cover), visibility: item.visibility === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE', shareId: validId(idOf(item.shareId)) ? idOf(item.shareId) : null, version: Number.isInteger(item.version) && item.version >= 0 ? item.version : 0 }));
    return { likes: unique(raw?.likes, trackIds), saved: unique(raw?.saved, collectionIds), savedAlbums: unique(raw?.savedAlbums, known('albums')), followedArtists: unique(raw?.followedArtists, known('artists')), playlists };
}
export function createSonoraRepository(config = {}, { storage, fetcher, catalogSeed } = {}) {
    const mode = config.mode || 'demo';
    if (!['demo', 'api'].includes(mode)) throw new Error('Chế độ dữ liệu không hợp lệ.');
    const request = createHttpClient({ baseUrl: config.apiBase || '/api', fetcher, csrfToken: config.csrfToken, csrfHeader: config.csrfHeader, onUnauthorized: config.onUnauthorized });
    const spring = mode === 'api' && config.apiContract === 'spring';
    const pendingPlaylists = new Map();
    const key = config.userId ? `sonora.library.v2.${config.userId}` : 'sonora.library.v1';
    let catalog;
    const requireCatalog = () => { if (!catalog) throw new Error('Cần tải danh mục trước khi tải thư viện.'); };
    const readApiLibrary = (value) => {
        if (!value || !['likes', 'saved', 'playlists'].every((key) => Array.isArray(value[key]))) throw new Error('Máy chủ trả về thư viện không hợp lệ.');
        return normalizeLibrary(value, catalog);
    };
    const springPlaylist = (playlist, songs = []) => ({
        id: playlist.id, title: playlist.name, description: playlist.description, tracks: songs.map(song => song.songId)
    });
    const engagementPath = '/me/library/engagement';
    const readSpringLibrary = async () => {
        const [favorites, playlists, engagement] = await Promise.all([
            request('/favorites'), request('/playlists'), request(engagementPath)
        ]);
        if (!Array.isArray(engagement?.savedAlbums) || !Array.isArray(engagement?.followedArtists)) {
            throw new Error('Máy chủ trả về thư viện không hợp lệ.');
        }
        const lists = await Promise.all(playlists.map(async playlist =>
            springPlaylist(playlist, await request(`/playlists/${encodeURIComponent(playlist.id)}/songs`))));
        return normalizeLibrary({...engagement, likes: favorites.map(favorite => favorite.songId), playlists: lists}, catalog);
    };
    return {
        mode, spring,
        async recommendations() {
            return spring ? (await request('/recommendations?limit=10')).songs.map(song => String(song.songId)) : [];
        },
        async getCatalog() {
            if (spring) {
                catalog = await loadSpringCatalog(request);
            } else if (mode === 'api') {
                catalog = normalizeCatalog(await request('/catalog'));
            } else {
                let state;
                try { state = JSON.parse(storage?.getItem('sonora.workspace.demo.v1')); } catch { /* Demo metadata recovery. */ }
                catalog = normalizeCatalog(catalogSeed || extendedCatalog(demoCatalog, state));
            }
            return clone(catalog);
        },
        async getLibrary() {
            requireCatalog();
            if (spring) return readSpringLibrary();
            if (mode === 'api') return readApiLibrary(await request('/me/library'));
            let saved;
            try { saved = JSON.parse(storage?.getItem(key)); if (!saved && config.userId === 'demo-user') saved = JSON.parse(storage?.getItem('sonora.library.v1')); } catch { /* Corrupt/disabled storage does not block browsing. */ }
            return normalizeLibrary(saved || (config.userId && config.userId !== 'demo-user' ? {} : { likes: ['va-em', 'sau-con-mua'], saved: ['indie'] }), catalog);
        },
        async saveLibrary(value, previous) {
            requireCatalog(); const normalized = normalizeLibrary(value, catalog);
            if (spring) {
                const current = previous || await readSpringLibrary();
                if (normalized.saved.length) {
                    throw new ApiError('Máy chủ chưa hỗ trợ lưu bộ sưu tập Sonora.', 422);
                }
                for (const [key, path, add] of [
                    ['likes', '/favorites', 'POST'],
                    ['savedAlbums', `${engagementPath}/albums`, 'PUT'],
                    ['followedArtists', `${engagementPath}/artists`, 'PUT']
                ]) {
                    const entries = current[key] || [];
                    for (const id of normalized[key].filter(id => !entries.includes(id))) {
                        await request(`${path}/${encodeURIComponent(id)}`, {method: add});
                    }
                    for (const id of entries.filter(id => !normalized[key].includes(id))) {
                        await request(`${path}/${encodeURIComponent(id)}`, {method: 'DELETE'});
                    }
                }
                return readSpringLibrary();
            }
            if (mode === 'api') {
                const { likes, saved, savedAlbums, followedArtists } = normalized;
                const result = await request('/me/library', { method: 'PUT', body: { likes, saved, savedAlbums, followedArtists } });
                if (!result) throw new Error('Máy chủ chưa xác nhận thư viện đã lưu.');
                return readApiLibrary(result);
            }
            if (!storage) throw new Error('Trình duyệt không cho phép lưu thư viện.');
            try { storage.setItem(key, JSON.stringify(normalized)); }
            catch { throw new Error('Chưa lưu được thư viện trên trình duyệt này. Hãy kiểm tra dung lượng hoặc quyền lưu và thử lại.'); }
            return clone(normalized);
        },
        async createPlaylist(draft, currentLibrary) {
            requireCatalog();
            const title = typeof draft.title === 'string' ? draft.title.trim() : '';
            if (!title || title.length > 80) throw new Error('Tên playlist phải có từ 1 đến 80 ký tự.');
            if (draft.requestId && !validId(draft.requestId)) throw new Error('Mã yêu cầu tạo playlist không hợp lệ.');
            let springResult;
            if (spring) {
                const trackIds = [...new Set(draft.tracks || [])].map(String);
                if (trackIds.some(id => !catalog.tracks.some(track => track.id === id))) throw new ApiError('Bài hát không còn trong danh mục.', 422);
                let playlist = pendingPlaylists.get(draft.requestId);
                if (playlist) {
                    if (playlist.name !== title) throw new ApiError('Playlist đã được tạo. Tải lại thư viện để đổi tên.', 409);
                } else {
                    playlist = await request('/playlists', {method: 'POST', body: {name: title}});
                    if (draft.requestId) pendingPlaylists.set(draft.requestId, playlist);
                }
                const path = `/playlists/${encodeURIComponent(playlist.id)}/songs`;
                try {
                    const installed = trackIds.length ? await request(path) : [];
                    const current = new Set(installed.map(song => String(song.songId)));
                    for (const id of trackIds) {
                        if (!current.has(id)) installed.push(await request(`${path}/${encodeURIComponent(id)}`, {method: 'POST'}));
                    }
                    springResult = springPlaylist(playlist, installed);
                } catch (error) {
                    throw new ApiError(`Đã tạo playlist. Chưa thêm được bài hát. ${error.message}`, error.status);
                }
            }
            const created = spring ? springResult : mode === 'api'
                ? await request('/me/playlists', { method: 'POST', body: { title, tracks: draft.tracks || [] }, headers: { 'Idempotency-Key': draft.requestId || crypto.randomUUID() } })
                : { id: `user-${globalThis.crypto.randomUUID()}`, title, tracks: draft.tracks || [] };
            const createdId = idOf(created?.id);
            if (!Array.isArray(created?.tracks)) throw new Error('Máy chủ chưa trả về danh sách bài hát của playlist.');
            if (!validId(createdId) || currentLibrary.playlists.some((list) => list.id === createdId) || catalog.collections.some((list) => list.id === createdId)) throw new Error('Máy chủ trả về mã playlist không hợp lệ.');
            const next = normalizeLibrary({ ...currentLibrary, playlists: [...currentLibrary.playlists, created] }, catalog);
            if (!next.playlists.some((list) => list.id === createdId)) throw new Error('Chưa nhận được playlist vừa tạo.');
            if (spring) pendingPlaylists.delete(draft.requestId);
            // The server owns canonical IDs in API mode; do not navigate with a temporary client ID.
            if (mode === 'demo') {
                if (!storage) throw new Error('Trình duyệt không cho phép lưu thư viện.');
                try { storage.setItem(key, JSON.stringify(next)); }
                catch { throw new Error('Chưa lưu được playlist trên trình duyệt này. Vui lòng thử lại.'); }
            }
            return { library: next, playlistId: createdId };
        },
        async getStreamUrl(id) {
            requireCatalog();
            if (!catalog.tracks.some((track) => track.id === id)) throw new Error('Không tìm thấy bài hát.');
            const value = mode === 'api' && !spring ? (await request(`/songs/${encodeURIComponent(id)}/stream-url`))?.url : catalog.tracks.find((track) => track.id === id).audioUrl;
            if (!value) return null;
            const url = safeMediaUrl(value);
            if (!url) throw new Error('Địa chỉ âm thanh không hợp lệ.');
            return url;
        },
        async updatePlaylist(playlistId, draft, currentLibrary) {
            requireCatalog();
            const existing = currentLibrary.playlists.find(item => item.id === playlistId);
            if (!existing) throw new Error('Chỉ có thể sửa playlist của bạn.');
            const title = typeof draft.title === 'string' ? draft.title.trim() : '';
            if (!title || title.length > 80 || typeof draft.description !== 'string' || draft.description.length > 500 || !['PUBLIC','PRIVATE'].includes(draft.visibility) || (draft.cover && !safeMediaUrl(draft.cover)) || !Array.isArray(draft.tracks) || new Set(draft.tracks).size !== draft.tracks.length || draft.tracks.some(id => !catalog.tracks.some(track => track.id === id))) throw new Error('Thông tin playlist không hợp lệ. Kiểm tra tên, ảnh, mô tả và bài hát.');
            const body = { title, description:draft.description.trim(),cover:draft.cover || null,visibility:draft.visibility,tracks:[...draft.tracks],version:existing.version };
            if (spring) {
                const path = `/playlists/${encodeURIComponent(playlistId)}`;
                if (body.cover || body.visibility === 'PUBLIC') throw new ApiError('Máy chủ hiện chỉ hỗ trợ playlist riêng tư và ảnh bìa mặc định.', 422);
                const retained = existing.tracks.filter(id => body.tracks.includes(id));
                const added = body.tracks.filter(id => !existing.tracks.includes(id));
                const previousTrackIds = [...retained, ...added];
                if (title !== existing.title || body.description !== existing.description) {
                    await request(path, {method: 'PUT', body: {name: title, description: body.description}});
                }
                for (const id of existing.tracks.filter(id => !retained.includes(id))) {
                    await request(`${path}/songs/${encodeURIComponent(id)}`, {method: 'DELETE'});
                }
                for (const id of added) await request(`${path}/songs/${encodeURIComponent(id)}`, {method: 'POST'});
                if (previousTrackIds.some((id, index) => id !== body.tracks[index])) {
                    await request(`${path}/songs/order`, {method: 'PUT', body: {previousTrackIds, trackIds: body.tracks}});
                }
                return readSpringLibrary();
            }
            const result = mode === 'api' ? await request(`/me/playlists/${encodeURIComponent(playlistId)}`,{method:'PUT',body}) : { ...existing,...body,version:existing.version+1,shareId:body.visibility==='PUBLIC'?(existing.shareId || crypto.randomUUID()):null };
            if (idOf(result?.id) !== playlistId || !Array.isArray(result.tracks)) throw new Error('Máy chủ chưa xác nhận đúng playlist đã sửa.');
            const next=normalizeLibrary({...currentLibrary,playlists:currentLibrary.playlists.map(item=>item.id===playlistId?result:item)},catalog);
            if (!next.playlists.some(item=>item.id===playlistId)) throw new Error('Thông tin playlist sau khi lưu không hợp lệ.');
            if(mode==='demo') {
                if(!storage)throw new Error('Trình duyệt không cho phép lưu thư viện.');
                try {
                    const shared=next.playlists.find(item=>item.id===playlistId);
                    if(shared.visibility==='PUBLIC' && shared.shareId) {
                        let registry;try{registry=JSON.parse(storage.getItem('sonora.playlists.shared.demo.v1'))||{};}catch{registry={};}
                        registry[shared.shareId]=key;storage.setItem('sonora.playlists.shared.demo.v1',JSON.stringify(registry));
                    }
                    storage.setItem(key,JSON.stringify(next));
                }catch{throw new Error('Chưa lưu được playlist.');}
            }
            return next;
        },
        async deletePlaylist(playlistId,currentLibrary) {
            requireCatalog();const existing=currentLibrary.playlists.find(item=>item.id===playlistId);if(!existing)throw new Error('Chỉ có thể xóa playlist của bạn.');
            if (spring) {
                await request(`/playlists/${encodeURIComponent(playlistId)}`, {method: 'DELETE'});
                return readSpringLibrary();
            }
            if(mode==='api') {const value=await request(`/me/playlists/${encodeURIComponent(playlistId)}`,{method:'DELETE',headers:{'If-Match':String(existing.version)}});if(value!==null && value?.deleted!==true)throw new Error('Máy chủ chưa xác nhận playlist đã xóa.');}
            const next=normalizeLibrary({...currentLibrary,playlists:currentLibrary.playlists.filter(item=>item.id!==playlistId)},catalog);
            if(mode==='demo'){if(!storage)throw new Error('Trình duyệt không cho phép lưu thư viện.');try{storage.setItem(key,JSON.stringify(next));}catch{throw new Error('Chưa xóa được playlist.');}}
            return next;
        },
        async getSharedPlaylist(shareId) {
            requireCatalog();if(!validId(idOf(shareId)))throw new Error('Liên kết chia sẻ không hợp lệ.');
            let value;
            if(mode==='api')value=await request(`/playlists/shared/${encodeURIComponent(shareId)}`);
            else {
                let saved;try{const registry=JSON.parse(storage?.getItem('sonora.playlists.shared.demo.v1'));const ownerKey=registry?.[shareId];const ownerId=typeof ownerKey==='string'&&ownerKey.startsWith('sonora.library.v2.')?ownerKey.slice('sonora.library.v2.'.length):'demo-user';const removed=JSON.parse(storage?.getItem('sonora.workspace.demo.v1'))?.extensions?.deletedUserIds?.includes(ownerId);if(!removed)saved=JSON.parse(storage?.getItem(typeof ownerKey==='string' && /^sonora\.library\.(v1|v2\.[a-zA-Z0-9_-]+)$/.test(ownerKey)?ownerKey:key));}catch{/* Not found. */}
                value=normalizeLibrary(saved,catalog).playlists.find(item=>item.shareId===shareId && item.visibility==='PUBLIC');
            }
            if(!value || value.visibility!=='PUBLIC' || value.shareId!==shareId)throw new Error('Playlist không còn được chia sẻ hoặc liên kết đã hết hiệu lực.');
            const result=normalizeLibrary({playlists:[value]},catalog).playlists[0];if(!result)throw new Error('Playlist chia sẻ không hợp lệ.');return result;
        }
    };
}
