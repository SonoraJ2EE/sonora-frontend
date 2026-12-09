import {escapeHtml as e,icon,formatDate,formError,clearFormErrors} from '../../shared/ui/format.js';
import {validateCover} from './api/studio-repository.js';
export const releaseRoutes=new Set(['artist-albums','album-editor','release']);
const errors='<p class="field-error" data-form-error role="alert" tabindex="-1" hidden></p>';
export function createAlbumFeature({repository,studioRepository,getUser,requireUser,navigate,showToast,catalog,playTrack,onCatalogChanged=async()=>{}}) {
    let route='',routeId='',generation=0,busy=false,dirty=false,album=null,songs=[],selected=[],requestId='',decision=null,leaveTo='';
    const dialog=document.createElement('dialog');dialog.className='modal';dialog.setAttribute('aria-labelledby','album-decision-title');document.body.append(dialog);
    const discard=document.createElement('dialog');discard.className='modal';discard.setAttribute('aria-labelledby','album-discard-title');discard.innerHTML='<h2 id="album-discard-title">Rời bản nháp album?</h2><p>Thông tin và ảnh chưa lưu sẽ không được giữ.</p><div class="modal-actions"><button class="button button-outline" data-album-action="stay">Ở lại</button><button class="button button-primary" data-album-action="leave">Rời trang</button></div>';document.body.append(discard);
    const root=()=>document.querySelector(`[data-release-management-content="${route}"]`);
    const draw=html=>{if(root())root().innerHTML=html;window.lucide?.createIcons();};
    const note=()=>repository.mode==='demo'?'<p class="premium-demo-notice">Bản xem trước · Album và ảnh bìa lưu trên trình duyệt. Bài đăng chỉ có âm thanh nếu đã có nguồn được máy chủ cấp.</p>':'';
    const failure=error=>draw(`<div class="empty-state" role="alert"><h2>Chưa mở được album</h2><p>${e(error.message)}</p><button class="button button-primary" data-album-action="refresh">Thử lại</button><a class="text-link" href="#artist-albums" data-view-link="artist-albums">Về các album của tôi</a></div>`);
    const stateLabel=status=>status==='PUBLISHED'?'Đã phát hành':'Bản nháp';
    const trackStates={ACTIVE:'Đã duyệt',PENDING:'Chờ duyệt',REJECTED:'Bị từ chối',BLOCKED:'Đã chặn'};
    function renderTracks() {
        const list=document.querySelector('[data-album-selected]');if(!list)return;
        list.innerHTML=selected.length?selected.map((key,index)=>{const song=songs.find(item=>item.id===key);return `<li class="album-order-row"><span>${index+1}</span><div><strong>${e(song?.title||'Bài không còn khả dụng')}</strong><small>${trackStates[song?.status]||'Cần kiểm tra lại'}</small></div><div class="detail-actions"><button class="icon-button" type="button" data-album-action="up" data-index="${index}" ${index===0?'disabled':''} aria-label="Đưa ${e(song?.title)} lên trên">${icon('arrow-up')}</button><button class="icon-button" type="button" data-album-action="down" data-index="${index}" ${index===selected.length-1?'disabled':''} aria-label="Đưa ${e(song?.title)} xuống dưới">${icon('arrow-down')}</button><button class="icon-button" type="button" data-album-action="remove-track" data-index="${index}" aria-label="Gỡ ${e(song?.title)} khỏi album">${icon('x')}</button></div></li>`;}).join(''):'<li class="catalog-empty">Chọn bài của bạn bên dưới để bắt đầu.</li>';
        document.querySelectorAll('[data-album-track]').forEach(input=>{input.checked=selected.includes(input.value);});window.lucide?.createIcons();
    }
    function editor() {
        draw(`${note()}<a class="text-link" href="#artist-albums" data-view-link="artist-albums">${icon('arrow-left')}Về album của tôi</a><form id="release-editor-form" class="surface-panel flow-form album-editor-form">${errors}<fieldset><legend class="sr-only">Thông tin album</legend><div class="album-editor-grid"><div><label for="release-title-input">Tên album<input id="release-title-input" name="title" required maxlength="120" value="${e(album?.title||'')}"></label><label for="release-description-input">Giới thiệu<textarea id="release-description-input" name="description" maxlength="2000" rows="4">${e(album?.description||'')}</textarea></label></div><label class="file-drop" for="release-cover-file">${icon('image')}<strong>Ảnh bìa album</strong><span>JPG, PNG hoặc WebP · Tối đa 5 MB</span><span class="button button-outline file-pick-button">Chọn ảnh bìa</span><input class="sr-only" id="release-cover-file" name="cover" type="file" accept="image/png,image/jpeg,image/webp"><small data-release-file-name>Giữ ảnh hiện tại nếu không chọn ảnh mới.</small><img class="upload-cover-preview" data-release-cover-preview src="${e(album?.coverUrl||'/images/placeholder.svg')}" alt="Ảnh bìa album"></label></div><section><h2>Thứ tự bài hát</h2><p class="section-caption">Dùng mũi tên để đổi thứ tự. Khi phát hành, tất cả bài trong album phải được duyệt.</p><ol class="album-order-list" data-album-selected></ol></section><section><h2>Bài đăng của bạn</h2><div class="album-track-picker">${songs.length?songs.map(song=>`<label class="check-label"><input type="checkbox" value="${e(song.id)}" data-album-track><span>${e(song.title)}<small>${trackStates[song.status]}</small></span></label>`).join(''):'<p class="empty-state">Chưa có bài đăng. Bạn có thể lưu album trống và thêm bài sau.</p>'}</div><a class="text-link" href="#artist-upload" data-view-link="artist-upload">Đăng thêm bài hát</a></section><button class="button button-primary" type="submit">Lưu bản nháp album</button></fieldset><p class="section-caption" data-album-save-status role="status"></p></form>`);renderTracks();
    }
    async function enter(next,key='') {
        if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl='';}
        const oldRoot=root();oldRoot?.querySelectorAll('audio').forEach(audio=>audio.pause());
        route=next;routeId=key;const token=++generation;busy=false;dirty=false;dialog.close();discard.close();
        if(!releaseRoutes.has(route))return;
        if(route!=='release'){
            if(!requireUser(`${route}${key?`/${key}`:''}`))return;
            if(!['ARTIST','ADMIN'].includes(getUser().role)){draw('<div class="empty-state"><h2>Không gian dành cho nghệ sĩ</h2><p>Gửi hồ sơ để có quyền đăng nhạc và quản lý album.</p><a class="button button-primary" href="#artist-application" data-view-link="artist-application">Đăng ký nghệ sĩ</a></div>');return;}
        }
        draw('<p role="status">Đang tải album…</p>');
        try {
            if(route==='artist-albums'){
                const albums=await repository.list();if(token!==generation)return;
                draw(`${note()}<div class="section-heading"><h2>${albums.length} album</h2><div class="detail-actions"><button class="button button-outline" data-album-action="refresh">Làm mới</button><a class="button button-primary" href="#album-editor" data-view-link="album-editor">${icon('plus')}Tạo album</a></div></div><div class="release-grid">${albums.map(item=>`<article class="surface-panel release-card"><img src="${e(item.coverUrl||'/images/placeholder.svg')}" alt="Ảnh bìa ${e(item.title)}"><p class="eyebrow">${stateLabel(item.status)}</p><h2>${e(item.title)}</h2><p>${item.tracks.length} bài hát</p><div class="detail-actions">${item.status==='DRAFT'?`<a class="button button-outline" href="#album-editor/${e(item.id)}" data-view-link="album-editor/${e(item.id)}">Chỉnh sửa</a><button class="button button-primary" data-album-action="publish" data-id="${e(item.id)}">Phát hành</button><button class="button button-outline" data-album-action="delete" data-id="${e(item.id)}">Xóa bản nháp</button>`:`<a class="button button-primary" href="#release/${e(item.id)}" data-view-link="release/${e(item.id)}">Xem album công khai</a><button class="button button-outline" data-album-action="unpublish" data-id="${e(item.id)}">Thu hồi phát hành</button>`}</div></article>`).join('')}</div>${albums.length?'':'<div class="empty-state"><h2>Album đầu tiên đang chờ bạn</h2><p>Tạo bản nháp rồi chọn những bài đã đăng của bạn.</p></div>'}`);
            }
            if (route === 'artist-albums' && repository.spring) {
                root().querySelectorAll('[data-album-action=publish]').forEach(button => button.remove());
                root().querySelectorAll('.release-card').forEach(card => {
                    card.querySelector('.eyebrow').textContent = 'BẢN PHÁT HÀNH';
                    card.querySelector('[data-album-action=delete]').textContent = 'Xóa bản phát hành';
                });
            }
            if(route==='album-editor'){
                const values=await Promise.all([key?repository.get(key):Promise.resolve(null),studioRepository.getSubmissions()]);if(token!==generation)return;[album,songs]=values;
                if (repository.spring) songs = songs.filter(song => song.visibility === 'PUBLIC');
                if(album?.status==='PUBLISHED')throw new Error('Thu hồi bản phát hành trước khi chỉnh sửa album.');selected=album?.tracks.map(track=>track.id)||[];requestId=crypto.randomUUID();editor();
                if (repository.spring) {
                    const form = root().querySelector('form');
                    form.elements.title.maxLength = 100;
                    form.elements.title.closest('label').insertAdjacentHTML('afterend', '<label for="release-kind">Loại bản phát hành<select name="kind" id="release-kind"><option value="ALBUM">Album</option><option value="EP">EP</option></select></label>');
                    form.elements.kind.value = album?.kind || 'ALBUM';
                    form.querySelector('button[type=submit]').textContent = 'Lưu bản phát hành';
                    form.querySelector('section .section-caption').textContent = 'Bài đã được duyệt và đặt công khai sẽ xuất hiện trên trang nghệ sĩ.';
                }
            }
            if(route==='release'){
                const value=await repository.publicRelease(key, catalog.albums.find(item => item.id === key)?.artistId);if(token!==generation)return;
                draw(`<div class="public-release-heading"><img src="${e(value.coverUrl||'/images/placeholder.svg')}" alt="Ảnh bìa ${e(value.title)}"><div><p class="eyebrow">ALBUM ĐÃ PHÁT HÀNH</p><h2>${e(value.title)}</h2><a class="text-link" href="#user/${e(value.ownerId)}" data-view-link="user/${e(value.ownerId)}">${e(value.ownerName)}</a><p>${e(value.description)}</p><small>${formatDate(value.publishedAt)} · ${value.tracks.length} bài công khai</small><button class="button button-outline" data-extra-action="report" data-target-type="ALBUM" data-target-id="${e(value.id)}" data-target-title="${e(value.title)}">Báo cáo album</button></div></div><ol class="public-release-tracks">${value.tracks.map((track,index)=>`<li class="surface-panel"><span>${index+1}</span><div><h3>${e(track.title)}</h3><small>${e(track.genre)}</small></div>${catalog.tracks.some(item=>item.id===track.id)?`<button class="button button-primary" data-album-action="play-track" data-id="${e(track.id)}">${icon('play')}Phát bài</button>`:track.audioUrl?`<audio controls preload="none" src="${e(track.audioUrl)}" aria-label="Nghe ${e(track.title)}"></audio>`:'<p class="section-caption">Chưa có nguồn âm thanh để phát.</p>'}</li>`).join('')}</ol>${value.tracks.length?'':'<div class="empty-state">Album hiện chưa có bài công khai khả dụng.</div>'}`);
                document.querySelector('#release-title').textContent=value.title;document.title=`${value.title} | Sonora`;
            }
        }catch(error){if(token===generation)failure(error);}
    }
    let objectUrl='';
    document.addEventListener('change',event=>{
        if(event.target.matches('[data-album-track]')){dirty=true;selected=event.target.checked?[...new Set([...selected,event.target.value])]:selected.filter(key=>key!==event.target.value);renderTracks();}
        if(event.target.id==='release-cover-file'){
            dirty=true;
            const input=event.target;
            const file=input.files[0];
            if(objectUrl)URL.revokeObjectURL(objectUrl);
            objectUrl='';
            input.setCustomValidity('');
            try {
                validateCover(file);
                if(file)objectUrl=URL.createObjectURL(file);
            } catch(error) {
                input.setCustomValidity(error.message);
                input.reportValidity();
            }
            root().querySelector('[data-release-cover-preview]').src=objectUrl||album?.coverUrl||'/images/placeholder.svg';
            root().querySelector('[data-release-file-name]').textContent=file?.name||'Giữ ảnh hiện tại nếu không chọn ảnh mới.';
        }
    });
    document.addEventListener('input',event=>{if(event.target.closest('#release-editor-form'))dirty=true;});
    document.addEventListener('submit',async(event)=>{
        const form=event.target;if(!['release-editor-form','album-decision-form'].includes(form.id))return;event.preventDefault();if(busy||!form.reportValidity())return;clearFormErrors(form);const token=generation;busy=true;const buttons=[...form.querySelectorAll('button')];buttons.forEach(button=>button.disabled=true);
        try {
            if(form.id==='release-editor-form'){
                const data=Object.fromEntries(new FormData(form));form.querySelector('fieldset').disabled=true;document.querySelector('[data-album-save-status]').textContent='Đang lưu và chờ xác nhận…';
                await repository.save({title:data.title,description:data.description,kind:data.kind,trackIds:selected,version:album?.version||0},{cover:data.cover?.size?data.cover:null,requestId,key:album?.id});
                if(token===generation){dirty=false;showToast(repository.spring ? 'Đã lưu bản phát hành.' : 'Đã lưu bản nháp album.');if (repository.spring) await onCatalogChanged();if(token===generation)navigate('artist-albums');}
            }
            if(form.id==='album-decision-form'){
                if(decision.action==='delete')await repository.remove(decision.album.id,decision.album.version);else await repository.setPublished(decision.album.id,decision.action==='publish',decision.album.version);
                if(token===generation){dialog.close();await onCatalogChanged();if(token!==generation)return;await enter('artist-albums');showToast('Đã cập nhật album sau xác nhận.');}
            }
        }catch(error){if(token===generation){form.querySelector('[data-album-save-status]')?.replaceChildren();formError(form,error);}}finally{if(token===generation){busy=false;buttons.forEach(button=>button.disabled=false);const fieldset=form.querySelector('fieldset');if(fieldset)fieldset.disabled=false;}}
    });
    document.addEventListener('click',async(event)=>{
        const button=event.target.closest('[data-album-action]');if(!button||button.disabled)return;const action=button.dataset.albumAction;
        if(action==='stay'){discard.close();return;}if(action==='leave'){dirty=false;discard.close();navigate(leaveTo);return;}
        if(action==='refresh'){enter(route,routeId);return;}if(action==='play-track'){playTrack(button.dataset.id);return;}
        if(['up','down','remove-track'].includes(action)){const index=Number(button.dataset.index);if(!Number.isInteger(index)||index<0||index>=selected.length)return;dirty=true;if(action==='remove-track')selected.splice(index,1);else{const target=index+(action==='up'?-1:1);if(target<0||target>=selected.length)return;[selected[index],selected[target]]=[selected[target],selected[index]];}renderTracks();return;}
        if(['publish','unpublish','delete'].includes(action)){
            const token=generation;button.disabled=true;
            try {const value=await repository.get(button.dataset.id);if(token!==generation)return;decision={action,album:value};
                const caption=action==='publish'?'Phát hành album?':action==='unpublish'?'Thu hồi album công khai?':'Xóa bản nháp album?';
                const description=action==='publish'?'Album sẽ được công khai cùng những bài đã duyệt, theo đúng thứ tự dưới đây.':action==='unpublish'?'Album sẽ trở về bản nháp để chỉnh sửa. Liên kết công khai sẽ tạm ngừng hoạt động.':'Chỉ xóa album này; các bài hát đã đăng vẫn được giữ.';
                dialog.innerHTML=`<button class="icon-button modal-close" data-action="close-modal" aria-label="Đóng">${icon('x')}</button><h2 id="album-decision-title">${caption}</h2><p>${e(value.title)}</p><p>${description}</p><ol>${value.tracks.map(track=>`<li>${e(track.title)} · ${trackStates[track.status]}</li>`).join('')}</ol><form id="album-decision-form" class="flow-form">${errors}<button class="button ${action==='delete'?'button-danger':'button-primary'}" type="submit">Xác nhận ${action==='publish'?'phát hành':action==='unpublish'?'thu hồi':'xóa album'}</button></form>`;dialog.showModal();window.lucide?.createIcons();
            }catch(error){showToast(error.message);}finally{button.disabled=false;}
        }
    });
    window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
    return {enter,beforeNavigate(destination){if(dirty&&destination!==`${route}${routeId?`/${routeId}`:''}`){leaveTo=destination;discard.showModal();return false;}return true;},invalidate(){dirty=false;generation++;dialog.close();discard.close();if(objectUrl)URL.revokeObjectURL(objectUrl);document.querySelectorAll('[data-release-management-content]').forEach(node=>{node.innerHTML='';});}};
}
