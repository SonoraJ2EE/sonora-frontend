import {escapeHtml as e,icon,formError,clearFormErrors,safeUrl} from '../../shared/ui/format.js';
export function createPlaylistFeature({repository,getLibrary,setLibrary,getTracks,trackRow,refresh,navigate,showToast,requireUser,isSaving,setSaving,onRendered=()=>{}}) {
    const dialog=document.createElement('dialog');dialog.className='modal';dialog.id='playlist-manage-dialog';dialog.setAttribute('aria-labelledby','playlist-manage-title');document.body.append(dialog);
    let selectedId='',generation=0;
    const current=()=>getLibrary().playlists.find(item=>item.id===selectedId);
    const chrome=(title,body)=>{dialog.innerHTML=`<button class="icon-button modal-close" type="button" data-action="close-modal" aria-label="Đóng">${icon('x')}</button><h2 id="playlist-manage-title">${title}</h2>${body}`;dialog.showModal();window.lucide?.createIcons();};
    const errorRegion='<p class="field-error" data-form-error role="alert" tabindex="-1" hidden></p>';
    const apply=async(change)=>{
        if(isSaving())throw new Error('Đang lưu thay đổi, chờ một chút nhé.');setSaving(true);
        try {const value=await change();setLibrary(value);refresh();return value;}finally{setSaving(false);}
    };
    const share=()=>{
        const list=current();if(!list)return;
        if(list.visibility!=='PUBLIC' || !list.shareId) {chrome('Chia sẻ playlist',`<p>Playlist hiện ở chế độ riêng tư. Đổi thành công khai trong Chỉnh sửa để tạo liên kết chia sẻ.</p><button class="button button-primary" data-playlist-action="edit">Chỉnh sửa playlist</button>`);return;}
        const url=new URL(location.href);url.search='';url.hash=`shared-playlist/${list.shareId}`;
        chrome('Chia sẻ playlist',`<p>Bất kỳ ai có liên kết đều có thể xem các bài public trong playlist. Chuyển về riêng tư sẽ tắt liên kết này.</p><label for="playlist-share-url">Liên kết<input id="playlist-share-url" type="text" readonly value="${e(url.href)}"></label><button class="button button-primary" data-playlist-action="copy">${icon('copy')}Sao chép liên kết</button><p class="section-caption" id="playlist-copy-status" role="status"></p>`);
    };
    function edit() {
        const list=current();if(!list)return;dialog.close();
        chrome('Chỉnh sửa playlist',`<form id="playlist-edit-form" class="flow-form">${errorRegion}<label for="edit-playlist-title">Tên playlist<input id="edit-playlist-title" name="title" required maxlength="80" value="${e(list.title)}"></label><label for="edit-playlist-description">Mô tả<textarea id="edit-playlist-description" name="description" maxlength="500" rows="3">${e(list.description)}</textarea></label><label for="edit-playlist-cover">URL ảnh bìa<input id="edit-playlist-cover" name="cover" maxlength="2000" value="${e(list.cover || '')}" placeholder="https://… hoặc /images/…"></label><label for="edit-playlist-visibility">Quyền xem<select id="edit-playlist-visibility" name="visibility"><option value="PRIVATE" ${list.visibility!=='PUBLIC'?'selected':''}>Riêng tư</option><option value="PUBLIC" ${list.visibility==='PUBLIC'?'selected':''}>Công khai qua liên kết</option></select></label><button class="button button-primary" type="submit">Lưu thay đổi</button></form>`);
    }
    document.addEventListener('submit',async(event)=>{
        if(event.target.id!=='playlist-edit-form')return;event.preventDefault();const form=event.target;if(isSaving() || !form.reportValidity())return;clearFormErrors(form);const button=form.querySelector('button[type=submit]');button.disabled=true;
        try {const list=current();if(!list)throw new Error('Playlist không còn trong thư viện.');const values=Object.fromEntries(new FormData(form));if(values.cover && !safeUrl(values.cover))throw new Error('Ảnh bìa cần URL HTTPS hoặc đường dẫn cùng máy chủ.');await apply(()=>repository.updatePlaylist(list.id,{...list,...values},getLibrary()));dialog.close();showToast('Đã lưu playlist.');}
        catch(error){formError(form,error);}finally{button.disabled=false;}
    });
    document.addEventListener('click',async(event)=>{
        const button=event.target.closest('[data-playlist-action]');if(!button || button.disabled)return;const action=button.dataset.playlistAction;
        if(!requireUser(`playlist/${selectedId}`))return;
        if(action==='edit'){edit();return;}
        if(action==='share'){share();return;}
        if(action==='copy') {const input=document.querySelector('#playlist-share-url');try {await navigator.clipboard.writeText(input.value);document.querySelector('#playlist-copy-status').textContent='Đã sao chép liên kết.';}catch{input.focus();input.select();document.querySelector('#playlist-copy-status').textContent='Chọn Sao chép trong trình duyệt để lấy liên kết.';}return;}
        if(action==='delete'){const list=current();if(list)chrome('Xóa playlist?',`<p>“${e(list.title)}” sẽ rời thư viện. Bài hát đã thích vẫn được giữ.</p><form id="playlist-delete-form">${errorRegion}<div class="modal-actions"><button class="button button-outline" type="button" data-action="close-modal">Giữ playlist</button><button class="button button-danger" type="button" data-playlist-action="confirm-delete">Xóa playlist</button></div></form>`);return;}
        if(isSaving()){showToast('Đang lưu thay đổi, chờ một chút nhé.');return;}button.disabled=true;
        try {
            const list=current();if(!list)throw new Error('Playlist không còn trong thư viện.');
            if(action==='confirm-delete'){await apply(()=>repository.deletePlaylist(list.id,getLibrary()));dialog.close();navigate('library');showToast('Đã xóa playlist.');return;}
            if(['remove','up','down'].includes(action)) {const tracks=[...list.tracks];const index=Number(button.dataset.index);if(!Number.isInteger(index) || index<0 || index>=tracks.length)throw new Error('Vị trí bài hát không hợp lệ.');if(action==='remove')tracks.splice(index,1);else{const target=index+(action==='up'?-1:1);if(target<0 || target>=tracks.length)return;[tracks[index],tracks[target]]=[tracks[target],tracks[index]];}await apply(()=>repository.updatePlaylist(list.id,{...list,tracks},getLibrary()));showToast(action==='remove'?'Đã gỡ bài khỏi playlist.':'Đã đổi thứ tự bài hát.');}
        }catch(error){const form=dialog.querySelector('form');if(dialog.open && form)formError(form,error);else showToast(error.message);}finally{button.disabled=false;}
    });
    return {
        render(list) {
            selectedId=list.id;const owned=getLibrary().playlists.some(item=>item.id===list.id);
            let controls=document.querySelector('#playlist-management');if(!controls){controls=document.createElement('div');controls.id='playlist-management';controls.className='detail-actions';document.querySelector('.playlist-actions').after(controls);}
            controls.innerHTML=owned?`<button class="button button-outline" data-playlist-action="edit">${icon('pencil')}Chỉnh sửa</button><button class="button button-outline" data-playlist-action="share">${icon('share-2')}Chia sẻ</button><button class="button button-outline" data-playlist-action="delete">${icon('trash-2')}Xóa playlist</button><span class="status-pill">${list.visibility==='PUBLIC'?'Công khai':'Riêng tư'}</span>`:'';
            if(owned)document.querySelectorAll('#playlist-tracks .song-row').forEach((row,index)=>{const actions=document.createElement('div');actions.className='playlist-track-edit';actions.innerHTML=`<button class="icon-button" data-playlist-action="up" data-index="${index}" aria-label="Đưa bài lên trên" ${index===0?'disabled':''}>${icon('arrow-up')}</button><button class="icon-button" data-playlist-action="down" data-index="${index}" aria-label="Đưa bài xuống dưới" ${index===list.tracks.length-1?'disabled':''}>${icon('arrow-down')}</button><button class="icon-button" data-playlist-action="remove" data-index="${index}" aria-label="Gỡ ${e(getTracks().find(track=>track.id===list.tracks[index])?.title || 'bài hát')} khỏi playlist">${icon('x')}</button>`;row.append(actions);});
        },
        async enter(route,id) {
            const token=++generation;if(route!=='shared-playlist')return;
            const root=document.querySelector('[data-shared-content]');root.innerHTML='<p role="status">Đang tải playlist chia sẻ…</p>';
            try {const list=await repository.getSharedPlaylist(id);if(token!==generation)return;root.innerHTML=`<div class="surface-panel"><p class="eyebrow">PLAYLIST CÔNG KHAI</p><h2>${e(list.title)}</h2><p>${e(list.description)}</p><span class="section-caption">${list.tracks.length} bài hát</span><button class="button button-outline" data-extra-action="report" data-target-type="PLAYLIST" data-target-id="${e(list.shareId)}" data-target-title="${e(list.title)}">Báo cáo playlist</button></div><div class="song-list">${list.tracks.map(id=>getTracks().find(track=>track.id===id)).filter(Boolean).map(trackRow).join('')}</div>${list.tracks.length?'':'<p class="empty-state">Playlist chưa có bài public để phát.</p>'}`;document.querySelector('#shared-playlist-title').textContent=list.title;document.title=`${list.title} | Sonora`;window.lucide?.createIcons();}
            catch(error){if(token===generation)root.innerHTML=`<div class="empty-state" role="alert"><h2>Chưa mở được playlist</h2><p>${e(error.message)}</p><a class="button button-outline" href="#discover" data-view-link="discover">Khám phá âm nhạc</a></div>`;}
            if(token===generation)onRendered();
        }
    };
}
