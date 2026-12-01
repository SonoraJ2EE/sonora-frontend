import {escapeHtml as e,icon,formatDate} from '../../shared/ui/format.js';
export function createListeningFeature({repository,getUser,tracks,trackRow,navigate,search,play,showToast,onRendered=()=>{}}) {
    let snapshot=null,error='',saving=false,lastProgress=0,epoch=0;
    const recent=document.createElement('section');recent.className='recent-searches';recent.setAttribute('aria-label','Tìm kiếm gần đây');document.querySelector('[data-view="search"] .page-heading').append(recent);
    const continuation=document.createElement('section');continuation.className='section-block';continuation.hidden=true;document.querySelector('[data-view="home"] .welcome-row')?.after(continuation);
    if(!continuation.isConnected)document.querySelector('[data-view="home"]').append(continuation);
    const confirm=document.createElement('dialog');confirm.className='modal';confirm.setAttribute('aria-labelledby','clear-history-title');confirm.innerHTML='<h2 id="clear-history-title">Xóa lịch sử nghe?</h2><p>Bài hát đã thích và playlist vẫn được giữ.</p><p class="field-error" role="alert" data-history-error hidden></p><div class="modal-actions"><button class="button button-outline" data-action="close-modal">Giữ lịch sử</button><button class="button button-danger" data-listening-action="confirm-clear">Xóa lịch sử</button></div>';document.body.append(confirm);
    function render() {
        const root=document.querySelector('[data-listening-content]');
        const focused=document.activeElement;const focusData=focused && root?.contains(focused)?{...focused.dataset}:null;
        const history=snapshot?.history || [];
        if(root)root.innerHTML=error?`<div class="empty-state" role="alert"><h2>Chưa tải được lịch sử nghe</h2><p>${e(error)}</p><button class="button button-primary" data-listening-action="reload">Thử lại</button></div>`:!snapshot?'<p role="status">Đang tải lịch sử…</p>':`<div class="section-heading"><h2>${history.length} bài gần đây</h2><div class="detail-actions"><button class="button button-outline" data-listening-action="reload">Làm mới</button>${repository.spring ? '' : `<button class="button button-outline" data-listening-action="clear" ${history.length?'':'disabled'}>Xóa lịch sử</button>`}</div></div>${history.length?`<div class="history-list">${history.map((item,index)=>{const track=tracks.find(track=>track.id===item.trackId);return `<article class="history-entry"><div class="song-list">${trackRow(track,index)}</div><div class="history-meta"><small>${formatDate(item.playedAt)}${repository.spring ? '' : ` · Đã nghe ${Math.floor(item.positionSeconds/60)}:${String(item.positionSeconds%60).padStart(2,'0')}`}</small><button class="button button-outline" data-listening-action="resume" data-id="${e(item.trackId)}">${icon('play')}${repository.spring ? 'Nghe lại' : 'Tiếp tục nghe'}</button></div></article>`;}).join('')}</div>`:`<div class="empty-state"><h2>Những lần nghe sẽ ở đây</h2><p>${repository.spring ? 'Lượt nghe được ghi sau ít nhất 10 giây phát nhạc.' : 'Lịch sử chỉ ghi lại khi âm thanh thực sự bắt đầu phát.'}</p><a class="button button-primary" href="#discover" data-view-link="discover">Khám phá âm nhạc</a></div>`}`;
        recent.innerHTML=snapshot?.recentSearches.length?`<div class="section-heading"><h2>Tìm kiếm gần đây</h2><button class="text-link" data-listening-action="clear-searches">Xóa tất cả</button></div><div class="recent-search-list">${snapshot.recentSearches.map((query,index)=>`<div><button class="button button-outline" data-listening-action="search" data-index="${index}">${icon('history')}${e(query)}</button><button class="icon-button" data-listening-action="remove-search" data-index="${index}" aria-label="Xóa tìm kiếm ${e(query)}">${icon('x')}</button></div>`).join('')}</div>`:'';
        const latest=history[0];const track=latest && tracks.find(track=>track.id===latest.trackId);continuation.hidden=!track;
        if(track)continuation.innerHTML=`<div class="section-heading"><h2>Trở lại giai điệu gần nhất</h2><a class="text-link" href="#history" data-view-link="history">Lịch sử nghe ${icon('arrow-right')}</a></div><div class="resume-card surface-panel"><img src="${e(track.cover)}" alt=""><span><strong>${e(track.title)}</strong><small>${e(track.artist)}</small></span><button class="button button-primary" data-listening-action="resume" data-id="${e(track.id)}">${icon('play')}${repository.spring ? 'Nghe lại' : 'Tiếp tục nghe'}</button></div>`;
        window.lucide?.createIcons();
        onRendered();
        if(focusData && !focused.isConnected) [...root.querySelectorAll('[data-action],[data-listening-action]')].find(node=>Object.entries(focusData).every(([key,value])=>node.dataset[key]===value))?.focus({preventScroll:true});
    }
    const update=async(work,{quiet=false}={})=>{
        if(!getUser())return;
        const token=epoch;
        try {const value=await work();if(token!==epoch || !getUser())return;snapshot=value;error='';render();}
        catch(reason){if(token!==epoch || !getUser())return;error=reason.message;if(!quiet)showToast(reason.message);render();}
    };
    document.addEventListener('click',async(event)=>{
        const control=event.target.closest('[data-listening-action]');if(!control || control.disabled)return;const action=control.dataset.listeningAction;
        if(action==='resume'){const item=snapshot?.history.find(item=>item.trackId===control.dataset.id);if(item)play(item.trackId,item.positionSeconds);return;}
        if(action==='search'){const query=snapshot?.recentSearches[Number(control.dataset.index)];if(query){search(query);update(()=>repository.search(query));navigate('search');}return;}
        if(action==='clear'){confirm.querySelector('[data-history-error]').hidden=true;confirm.showModal();return;}
        if(saving)return;saving=true;control.disabled=true;
        try {
            if(action==='reload')await update(()=>repository.reload());
            if(action==='clear-searches')await update(()=>repository.clearSearches());
            if(action==='remove-search')await update(()=>repository.removeSearch(snapshot.recentSearches[Number(control.dataset.index)]));
            if(action==='confirm-clear'){snapshot=await repository.clearHistory();error='';confirm.close();render();showToast('Đã xóa lịch sử nghe.');}
        }catch(reason){const region=confirm.querySelector('[data-history-error]');region.textContent=reason.message;region.hidden=false;}finally{saving=false;control.disabled=false;}
    });
    return {
        reset(){epoch++;snapshot={history:[],recentSearches:[],version:0};error='';render();},
        init(){if(getUser())return update(()=>repository.get(),{quiet:true});snapshot={history:[],recentSearches:[],version:0};render();},
        render,
        record(id,position){return update(()=>repository.record(id,position),{quiet:true});},
        progress(id,position,force=false){if(!getUser() || (!force && Date.now()-lastProgress<15000))return;lastProgress=Date.now();return update(()=>repository.progress(id,position),{quiet:true});},
        rememberSearch(query){return update(()=>repository.search(query));}
    };
}
