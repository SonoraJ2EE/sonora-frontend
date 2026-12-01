import { createHttpClient } from '../../../shared/api/http-client.js';
export function normalizeListening(value,trackIds) {
    const known=new Set(trackIds);
    if(!value || !Array.isArray(value.history) || !Array.isArray(value.recentSearches) || !Number.isSafeInteger(value.version) || value.version<0)throw new Error('Lịch sử nghe không hợp lệ.');
    if(value.history.some(item=>!item || !['string','number'].includes(typeof item.trackId) || !Number.isFinite(Date.parse(item.playedAt)) || !Number.isFinite(item.positionSeconds) || item.positionSeconds<0))throw new Error('Thông tin vị trí nghe không hợp lệ.');
    const seen=new Set();
    const history=value.history.filter(item=>item && known.has(String(item.trackId)) && Number.isFinite(Date.parse(item.playedAt)) && Number.isFinite(item.positionSeconds) && item.positionSeconds>=0 && !seen.has(String(item.trackId)) && seen.add(String(item.trackId))).slice(0,50).map(item=>({trackId:String(item.trackId),playedAt:item.playedAt,positionSeconds:Math.floor(item.positionSeconds)}));
    const recentSearches=[...new Set(value.recentSearches.filter(item=>typeof item==='string').map(item=>item.trim().slice(0,120)).filter(Boolean))].slice(0,8);
    return {history,recentSearches,version:value.version};
}
export function createListeningRepository(config={}, {storage,fetcher,trackIds=[]}={}) {
    const mode=config.mode || 'demo';if(!['demo','api'].includes(mode))throw new Error('Chế độ dữ liệu không hợp lệ.');
    const request=createHttpClient({...config,baseUrl:config.apiBase || '/api',fetcher});const key=`sonora.listening.demo.v1.${config.userId || 'guest'}`;
    const spring = mode === 'api' && config.apiContract === 'spring';
    const searchKey = `sonora.recent-searches.${config.userId || 'guest'}`;
    let playback;
    let current=null,tail=Promise.resolve();
    const read=async()=>{
        if(current)return structuredClone(current);
        if (spring) {
            const history = (await request('/history')).map(row => ({
                trackId: row.songId, playedAt: row.listenedAt, positionSeconds: 0
            }));
            let recentSearches = [];
            try { recentSearches = JSON.parse(storage?.getItem(searchKey) || '[]'); } catch { /* Recover local preferences. */ }
            current = normalizeListening({history, recentSearches: Array.isArray(recentSearches) ? recentSearches : [], version: 0}, trackIds);
        }
        else if(mode==='api')current=normalizeListening(await request('/me/listening'),trackIds);
        else {let saved;try{saved=JSON.parse(storage?.getItem(key));}catch{/* Demo recovery. */}try{current=normalizeListening(saved,trackIds);}catch{current={history:[],recentSearches:[],version:0};}}
        return structuredClone(current);
    };
    const mutate=(change)=>{
        const pending=tail.then(async()=>{
            const next=await read();change(next);const normalized=normalizeListening(next,trackIds);
            let saved;
            if (spring) {
                saved = normalized;
                try { storage?.setItem(searchKey, JSON.stringify(saved.recentSearches)); } catch { /* Keep the in-memory searches. */ }
            }
            else if(mode==='api'){saved=normalizeListening(await request('/me/listening',{method:'PUT',body:normalized}),trackIds);if(saved.version<=normalized.version)throw new Error('Máy chủ chưa xác nhận phiên bản lịch sử mới.');}
            else {saved={...normalized,version:normalized.version+1};if(!storage)throw new Error('Trình duyệt không cho phép lưu lịch sử.');try{storage.setItem(key,JSON.stringify(saved));}catch{throw new Error('Chưa lưu được lịch sử trên thiết bị.');}}
            current=saved;return structuredClone(saved);
        });tail=pending.catch(()=>{});return pending;
    };
    return {
        get:read, spring,
        reload(){current=null;return read();},
        record(trackId,positionSeconds=0){
            if(!trackIds.includes(trackId) || !Number.isFinite(positionSeconds) || positionSeconds<0)return Promise.reject(new Error('Thông tin nghe không hợp lệ.'));
            if (spring) {
                if (playback?.trackId !== trackId) playback = {trackId, seconds: 0, recorded: false};
                else if (positionSeconds === 0 && playback.recorded) playback = {trackId, seconds: 0, recorded: false};
                Object.assign(playback, {position: positionSeconds, at: Date.now()});
                return read();
            }
            return mutate(value=>{value.history=[{trackId,positionSeconds,playedAt:new Date().toISOString()},...value.history.filter(item=>item.trackId!==trackId)];});
        },
        async progress(trackId,positionSeconds){
            if (spring) {
                const entry = playback;
                if (entry?.trackId !== trackId || entry.recorded) return read();
                const now = Date.now();
                entry.seconds += Math.max(0, Math.min(positionSeconds - entry.position, (now - entry.at) / 1000));
                Object.assign(entry, {position: positionSeconds, at: now});
                if (entry.seconds < 10) return read();
                entry.recorded = true;
                try {
                    await request('/history', {method: 'POST', body: {songId: Number(trackId), listenedSeconds: Math.floor(entry.seconds)}});
                } catch (error) {
                    entry.recorded = false;
                    throw error;
                }
                current = null;
                return read();
            }
            return mutate(value=>{const item=value.history.find(item=>item.trackId===trackId);if(item && Number.isFinite(positionSeconds) && positionSeconds>=0)item.positionSeconds=positionSeconds;});
        },
        search(query){const text=String(query).trim().slice(0,120);if(!text)return read();return mutate(value=>{value.recentSearches=[text,...value.recentSearches.filter(item=>item!==text)];});},
        removeSearch(query){return mutate(value=>{value.recentSearches=value.recentSearches.filter(item=>item!==query);});},
        clearHistory(){
            if (spring) return Promise.reject(new Error('Máy chủ chưa hỗ trợ xóa lịch sử nghe.'));
            return mutate(value=>{value.history=[];});
        },
        clearSearches(){return mutate(value=>{value.recentSearches=[];});}
    };
}
