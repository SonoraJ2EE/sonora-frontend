import { escapeHtml as e, icon, formatDate, formError, clearFormErrors, safeUrl } from '../../shared/ui/format.js';
import { validateUpload, validateCover } from './api/studio-repository.js';
export const studioRoutes=new Set(['artist-application','artist-studio','artist-upload']);
const label={PENDING:'Chờ duyệt',ACTIVE:'Đang phát hành',REJECTED:'Bị từ chối',BLOCKED:'Đã chặn',APPROVED:'Đã chấp thuận'};
const errorRegion='<p class="field-error" data-form-error role="alert" tabindex="-1" hidden></p>';
const input=(name,title,value='',extra='')=>`<label for="studio-${name}">${title}<input id="studio-${name}" name="${name}" value="${e(value)}" ${extra}></label>`;
const status=(state)=>`<span class="payment-status status-${state.toLowerCase()}">${label[state]}</span>`;
export function createStudioFeature({repository,getUser,requireUser,navigate,showToast}) {
    let route='',routeId='',generation=0,busy=false,dirty=false,uploadController,previews=[],requestId='',draft=null,selected=null,adminSection='songs',page=0,filter={q:'',status:''};
    let leaveDestination='';
    const discard=document.createElement('dialog');discard.className='modal';discard.setAttribute('aria-labelledby','discard-title');discard.innerHTML='<h2 id="discard-title">Rời bản nháp?</h2><p>Thông tin và tệp chưa gửi sẽ không được giữ sau khi rời trang.</p><div class="modal-actions"><button class="button button-outline" data-studio-action="keep-draft">Ở lại</button><button class="button button-primary" data-studio-action="discard-draft">Rời trang</button></div>';document.body.append(discard);
    const root=()=>document.querySelector(`[data-studio-content="${route}"]`);
    const draw=(html)=>{if(root())root().innerHTML=html;window.lucide?.createIcons();};
    const note=()=>repository.mode==='demo'?'<p class="premium-demo-notice">Bản xem trước · Hồ sơ và trạng thái lưu trên trình duyệt. Tệp nhạc/ảnh chỉ xem trước trong phiên, không tải lên máy chủ.</p>':'';
    const failure=(error)=>draw(`<div class="empty-state" role="alert"><h2>Chưa lấy được thông tin</h2><p>${e(error.message)}</p><button class="button button-primary" data-studio-action="retry">Thử lại</button></div>`);
    const clearPreviews=()=>{document.querySelectorAll('[data-studio-content] audio').forEach(audio=>audio.pause());previews.forEach(url=>URL.revokeObjectURL(url));previews=[];};
    async function renderSpringStudio(user, songs, token) {
        const target = root();
        target.querySelectorAll('a[href^="#appeals"], a[href^="#artist-upload/"]').forEach(link => link.remove());
        if (user.role !== 'ARTIST') target.querySelector('a[href="#artist-albums"]')?.remove();
        target.querySelectorAll('.studio-song').forEach((row, index) => {
            const song = songs[index];
            row.insertAdjacentHTML('beforeend', `<div class="detail-actions"><a class="button button-outline" href="#artist-upload/${e(song.id)}" data-view-link="artist-upload/${e(song.id)}">Chỉnh sửa</a><button class="button button-outline" data-studio-action="delete-song" data-id="${e(song.id)}">Xóa bài hát</button></div>`);
        });
        const panels = document.createElement('div');
        panels.className = 'section-block';
        target.append(panels);
        const loadStats = async () => {
            const rights = await repository.entitlements();
            const {totals, daily, top} = await repository.statistics(rights);
            if (token !== generation) return;
            const tracks = items => `<ul>${items.map(item => `<li>${e(item.title)} · ${e(item.plays)} lượt</li>`).join('')}</ul>`;
            panels.insertAdjacentHTML('beforeend', `<section class="surface-panel section-block"><h2>Thống kê lượt nghe</h2><p>Tổng lượt nghe: <strong>${e(totals.totalPlays)}</strong></p>${tracks(totals.tracks)}${rights.canViewDailyStats && daily.length ? `<h3>Theo ngày</h3><ul>${daily.map(item => `<li>${e(item.date)} · ${e(item.plays)} lượt</li>`).join('')}</ul>` : ''}${rights.canViewTopTracks && top.length ? `<h3>Bài nghe nhiều nhất</h3>${tracks(top)}` : ''}<p class="section-caption">Còn ${Math.floor(rights.remainingUploadSeconds / 60)} phút tải lên.</p></section>`);
        };
        const loadArtist = async () => {
            if (user.role !== 'ARTIST') return;
            const [profile, pinned] = await Promise.all([repository.getArtistProfile(), repository.getPinnedSong(user.id)]);
            if (token !== generation) return;
            const songsToPin = songs.filter(song => song.status === 'ACTIVE' && song.visibility === 'PUBLIC');
            panels.insertAdjacentHTML('afterbegin', `<div class="settings-grid"><form id="studio-artist-profile" class="flow-form surface-panel">${errorRegion}<h2>Hồ sơ nghệ sĩ</h2>${input('stageName','Nghệ danh',profile.stageName,'required maxlength="100"')}<label>Tiểu sử<textarea name="bio" maxlength="5000" rows="4">${e(profile.bio)}</textarea></label><button class="button button-primary" type="submit">Lưu hồ sơ</button></form><form id="studio-artist-avatar" class="flow-form surface-panel">${errorRegion}<h2>Ảnh đại diện nghệ sĩ</h2>${safeUrl(profile.avatarUrl) ? `<img class="profile-avatar-preview" src="${e(profile.avatarUrl)}" alt="Ảnh đại diện nghệ sĩ">` : ''}<label>Chọn ảnh<input name="avatar" type="file" required accept="image/jpeg,image/png,image/webp"></label><button class="button button-primary" type="submit">Đổi ảnh</button>${profile.avatarUrl ? '<button class="button button-outline" type="button" data-studio-action="remove-artist-avatar">Gỡ ảnh</button>' : ''}</form><form id="studio-artist-pin" class="flow-form surface-panel">${errorRegion}<h2>Bài hát ghim</h2><label>Bài hát<select name="songId"><option value="">Không ghim</option>${songsToPin.map(song => `<option value="${e(song.id)}" ${String(pinned?.id) === song.id ? 'selected' : ''}>${e(song.title)}</option>`).join('')}</select></label><button class="button button-primary" type="submit">Lưu bài ghim</button></form></div>`);
            panels.querySelector('#studio-artist-profile').dataset.avatarUrl = profile.avatarUrl || '';
        };
        const results = await Promise.allSettled([loadStats(), loadArtist()]);
        if (token !== generation) return;
        results.filter(result => result.status === 'rejected').forEach(result => {
            panels.insertAdjacentHTML('beforeend', `<p role="alert">${e(result.reason.message)}</p>`);
        });
    }
    const showApplication=(application)=>{
        if(application && !['REJECTED','CHANGES_REQUESTED'].includes(application.status)) {draw(`${note()}<section class="surface-panel"><h2>${e(application.artistName)}</h2>${status(application.status)}<p>${application.status==='PENDING'?'Hồ sơ đã được tiếp nhận. Bạn có thể quay lại kiểm tra kết quả.':'Hồ sơ đã được chấp thuận. Đăng xuất rồi đăng nhập lại để cập nhật quyền từ máy chủ.'}</p><p>${e(application.bio)}</p><button class="button button-outline" data-studio-action="retry">Kiểm tra lại</button></section>`);return;}
        draw(`${note()}${application?`<p class="review-note" role="status">Hồ sơ trước chưa được duyệt: ${e(application.moderationNote || 'Chưa có lý do chi tiết.')}. Bạn có thể bổ sung và gửi lại.</p>`:''}<form id="artist-application-form" class="surface-panel flow-form">${errorRegion}${input('artistName','Nghệ danh',application?.artistName || '', 'required maxlength="120"')}<label for="application-bio">Giới thiệu và định hướng âm nhạc<textarea id="application-bio" name="bio" required maxlength="2000" rows="5">${e(application?.bio || '')}</textarea></label>${input('portfolioUrl','Liên kết tác phẩm / hồ sơ',application?.portfolioUrl || '','type="url" maxlength="2000" placeholder="https://…"')}<label class="check-label"><input type="checkbox" name="rightsConfirmed" required> Tôi xác nhận có quyền sử dụng những tác phẩm trong hồ sơ.</label><button class="button button-primary" type="submit">Gửi hồ sơ xét duyệt</button></form>`);
    };
    const showUpload=(song)=>{
        draft=song;requestId=crypto.randomUUID();
        draw(`${note()}<a class="text-link" href="#artist-studio" data-view-link="artist-studio">${icon('arrow-left')}Về bài đăng của tôi</a>${song?`<p class="review-note">Gửi lại “${e(song.title)}” · Lý do trước: ${e(song.moderationNote)}</p>`:''}<form id="studio-upload-form" class="upload-form surface-panel">${errorRegion}<fieldset><legend class="sr-only">Thông tin bài hát</legend><div class="upload-grid"><div><label class="file-drop" for="studio-audio">${icon('music-2')}<strong>${song?'Thay tệp nhạc (không bắt buộc)':'Tệp nhạc'}</strong><span>MP3, WAV, FLAC · tối đa 100 MB</span><span class="button button-outline file-pick-button">Chọn tệp nhạc</span><input class="sr-only" id="studio-audio" type="file" name="audio" accept=".mp3,.wav,.flac" ${song?'':'required'}><small data-file-status="audio">${song?e(song.audioName || 'Giữ tệp đã gửi trên máy chủ'):'Chưa chọn tệp'}</small></label><audio class="upload-audio-preview" controls preload="none" data-audio-preview hidden></audio></div><div><label class="file-drop" for="studio-cover">${icon('image')}<strong>Ảnh bìa (không bắt buộc)</strong><span>JPG, PNG, WebP · tối đa 5 MB</span><span class="button button-outline file-pick-button">Chọn ảnh bìa</span><input class="sr-only" id="studio-cover" type="file" name="cover" accept="image/jpeg,image/png,image/webp"><small data-file-status="cover">${e(song?.coverName || 'Chưa chọn ảnh')}</small></label><img class="upload-cover-preview" data-cover-preview alt="Ảnh bìa đã chọn" hidden></div></div><div class="form-grid">${input('title','Tên bài hát',song?.title || '','required maxlength="120"')}${input('album','Album (không bắt buộc)',song?.album || '','maxlength="120"')}<label for="studio-genre">Thể loại<select id="studio-genre" name="genre" required>${['Indie pop','R&B','Acoustic','Hip-hop','Khác'].map(genre=>`<option ${song?.genre===genre?'selected':''}>${e(genre)}</option>`).join('')}</select></label></div><label for="studio-lyrics">Lời bài hát (không bắt buộc)<textarea id="studio-lyrics" name="lyrics" maxlength="20000" rows="6">${e(song?.lyrics || '')}</textarea></label><label class="check-label"><input type="checkbox" name="rightsConfirmed" required> Tôi sở hữu hoặc được phép đăng tác phẩm này và đồng ý gửi để kiểm duyệt.</label><button class="button button-primary" type="submit">${song?'Gửi lại để duyệt':'Gửi bài hát để duyệt'}</button></fieldset><p data-upload-status role="status" aria-live="polite"></p><button class="button button-outline" type="button" data-studio-action="cancel-upload" hidden>Dừng chờ phản hồi</button></form>`);
    };
    const showStudio=(songs)=>draw(`${note()}<nav class="flow-tabs" aria-label="Không gian nghệ sĩ"><a class="button button-outline" href="#artist-albums" data-view-link="artist-albums">Quản lý album</a><a class="button button-outline" href="#appeals" data-view-link="appeals">Khiếu nại bài đăng</a><a class="button button-outline" href="#notifications" data-view-link="notifications">Thông báo xét duyệt</a></nav><div class="section-heading"><h2>${songs.length} bài đăng</h2><div class="detail-actions"><button class="button button-outline" data-studio-action="retry">Làm mới</button><a class="button button-primary" href="#artist-upload" data-view-link="artist-upload">${icon('plus')}Đăng bài hát</a></div></div>${songs.length?`<div class="studio-song-list">${songs.map(song=>`<article class="surface-panel studio-song"><div><h3>${e(song.title)}</h3><p class="section-caption">${e(song.genre)} · ${formatDate(song.createdAt)}</p>${status(song.status)}${song.moderationNote?`<p class="review-note">Lý do: ${e(song.moderationNote)}</p>`:''}</div>${song.audioUrl?`<audio controls preload="none" src="${e(song.audioUrl)}" aria-label="Nghe ${e(song.title)}"></audio>`:''}${['REJECTED','BLOCKED'].includes(song.status)?`<a class="button button-outline" href="#appeals/${e(song.id)}" data-view-link="appeals/${e(song.id)}">Khiếu nại</a>`:''}${song.status==='REJECTED'?`<a class="button button-outline" href="#artist-upload/${e(song.id)}" data-view-link="artist-upload/${e(song.id)}">Chỉnh sửa và gửi lại</a>`:''}</article>`).join('')}</div>`:'<div class="empty-state"><h2>Giai điệu đầu tiên đang chờ bạn</h2><p>Gửi bản nhạc để đội ngũ Sonora xét duyệt. Bạn sẽ xem được trạng thái và lý do phản hồi tại đây.</p></div>'}`);
    const showAdmin=(result)=>{
        page=result.page;
        const options=adminSection==='songs'?['PENDING','ACTIVE','REJECTED','BLOCKED']:adminSection==='applications'?['PENDING','APPROVED','REJECTED']:[];
        draw(`${note()}<a class="text-link" href="#moderation-cases" data-view-link="moderation-cases">Báo cáo nội dung và khiếu nại nghệ sĩ</a><nav class="flow-tabs" aria-label="Khu vực quản trị">${[['songs','Bài hát'],['applications','Hồ sơ nghệ sĩ'],['users','Người dùng']].map(([id,title])=>`<a class="button ${adminSection===id?'button-primary':'button-outline'}" ${adminSection===id?'aria-current="page"':''} href="#admin/${id}" data-view-link="admin/${id}">${title}</a>`).join('')}</nav><form id="admin-filter-form" class="admin-filter"><label for="admin-search">Tìm kiếm<input id="admin-search" name="q" type="search" value="${e(filter.q)}" maxlength="120" placeholder="Tên hoặc email…"></label>${options.length?`<label for="admin-status">Trạng thái<select id="admin-status" name="status"><option value="">Tất cả trạng thái</option>${options.map(state=>`<option value="${state}" ${filter.status===state?'selected':''}>${label[state]}</option>`).join('')}</select></label>`:''}<button class="button button-primary" type="submit">Lọc danh sách</button><button class="button button-outline" type="button" data-studio-action="reset-filter">Đặt lại</button></form><div class="section-heading"><h2>${adminSection==='songs'?'Nội dung':adminSection==='users'?'Tài khoản':'Hồ sơ nghệ sĩ'}</h2><span class="section-caption" role="status">${result.total} kết quả</span></div>${result.items.length?`<div class="admin-records">${result.items.map(item=>`<article class="surface-panel admin-record"><div><h3>${e(item.title || item.fullName || item.artistName)}</h3><p>${e(item.email || item.artistName || item.bio)}</p><small>${e(item.id)}${item.createdAt?` · ${formatDate(item.createdAt)}`:''}</small></div>${adminSection==='users'?`<span class="status-pill">${e(item.role)} · ${item.locked?'Đã khóa':'Hoạt động'}</span><button class="button button-outline" data-studio-action="review-user" data-id="${e(item.id)}" ${item.id===getUser()?.id?'disabled':''}>${item.locked?'Mở khóa':'Khóa tài khoản'}</button>`:`${status(item.status)}<button class="button button-outline" data-studio-action="review-${adminSection==='songs'?'song':'application'}" data-id="${e(item.id)}">Xem chi tiết</button>`}</article>`).join('')}</div>`:'<div class="empty-state"><h3>Chưa có kết quả phù hợp</h3><p>Thử đổi bộ lọc hoặc quay lại sau khi có nội dung được gửi.</p></div>'}<div class="pagination"><button class="button button-outline" data-studio-action="previous-page" ${result.page===0?'disabled':''}>Trang trước</button><span>Trang ${result.page+1}</span><button class="button button-outline" data-studio-action="next-page" ${(result.page+1)*result.pageSize>=result.total?'disabled':''}>Trang sau</button></div><dialog class="modal review-dialog" id="studio-review-dialog" aria-labelledby="review-title"></dialog>`);
        root().dataset.records=JSON.stringify(result.items);
    };
    async function enter(next,id='') {
        const oldRoute=route;route=next;routeId=id;const token=++generation;busy=false;uploadController?.abort();clearPreviews();dirty=false;
        if(!studioRoutes.has(route))return;
        if(!requireUser(`${route}${id?`/${id}`:''}`))return;
        const user=getUser();
        if(route==='admin' && user.role!=='ADMIN') {draw('<div class="empty-state"><h2>Khu vực dành cho quản trị viên</h2><p>Tài khoản hiện tại chưa có quyền truy cập.</p><a class="button button-outline" href="#settings" data-view-link="settings">Về cài đặt tài khoản</a></div>');return;}
        if(!repository.spring && ['artist-studio','artist-upload'].includes(route) && !['ARTIST','ADMIN'].includes(user.role)) {draw('<div class="empty-state"><h2>Bạn muốn trở thành nghệ sĩ?</h2><p>Gửi hồ sơ trước khi đăng tác phẩm lên Sonora.</p><a class="button button-primary" href="#artist-application" data-view-link="artist-application">Đăng ký nghệ sĩ</a></div>');return;}
        if(route==='artist-application' && ['ARTIST','ADMIN'].includes(user.role)) {draw('<div class="empty-state"><h2>Bạn đã có quyền đăng nhạc</h2><a class="button button-primary" href="#artist-studio" data-view-link="artist-studio">Mở không gian nghệ sĩ</a></div>');return;}
        draw('<p role="status">Đang tải thông tin…</p>');
        try {
            if(route==='artist-application') {const value=await repository.getApplication();if(token===generation){requestId=crypto.randomUUID();showApplication(value);}}
            if(route==='artist-studio') {
                const [value, genres] = await Promise.all([repository.getSubmissions(), repository.genres()]);
                if (token !== generation) return;
                showStudio(repository.spring ? value.map(song => ({...song, genre: genres.find(item => String(item.id) === song.genre)?.name || ''})) : value);
                if (repository.spring) await renderSpringStudio(user, value, token);
            }
            if(route==='artist-upload') {
                const [value, genres] = await Promise.all([id ? repository.getSubmission(id) : null, repository.genres()]);
                if(token!==generation)return;
                if (value && !repository.spring && value.status!=='REJECTED') throw new Error('Chỉ chỉnh sửa và gửi lại bài bị từ chối.');
                showUpload(value);
                if (repository.spring) {
                    const form = root().querySelector('form');
                    form.querySelector('[name=album]').closest('label').remove();
                    form.querySelector('[name=lyrics]').closest('label').remove();
                    form.elements.genre.replaceChildren(new Option('Chọn thể loại', ''), ...genres.map(item => new Option(item.name, item.id)));
                    form.elements.genre.value = value?.genre || '';
                    form.elements.genre.closest('label').insertAdjacentHTML('afterend', '<label for="studio-visibility">Quyền nghe<select id="studio-visibility" name="visibility"><option value="PUBLIC">Công khai</option><option value="PRIVATE">Riêng tư</option></select></label>');
                    form.elements.visibility.value = value?.visibility || 'PUBLIC';
                    form.querySelector('button[type=submit]').textContent = value ? 'Lưu bài hát' : 'Gửi bài hát';
                    if (value?.coverUrl) form.querySelector('[data-file-status=cover]').closest('label').insertAdjacentHTML('afterend',
                        '<button class="button button-outline" type="button" data-studio-action="remove-song-cover">Gỡ ảnh bìa hiện tại</button>');
                }
            }
            if(route==='admin') {const section=['songs','users','applications'].includes(id)?id:'songs';if(oldRoute!=='admin' || adminSection!==section){page=0;filter={q:'',status:''};}adminSection=section;const value=await ({songs:()=>repository.adminSongs({...filter,page}),users:()=>repository.adminUsers({...filter,page}),applications:()=>repository.adminApplications({...filter,page})}[section])();if(token===generation)showAdmin(value);}
        }catch(error){if(token===generation)failure(error);}
    }
    document.addEventListener('click', async event => {
        const button = event.target.closest('[data-studio-action=delete-song], [data-studio-action=remove-artist-avatar], [data-studio-action=remove-song-cover]');
        if (!button || busy) return;
        const action = button.dataset.studioAction;
        const prompts = {'delete-song': 'Xóa bài hát này?', 'remove-artist-avatar': 'Gỡ ảnh đại diện nghệ sĩ?', 'remove-song-cover': 'Gỡ ảnh bìa bài hát?'};
        if (!window.confirm(prompts[action])) return;
        button.disabled = true;
        busy = true;
        try {
            if (action === 'remove-song-cover') {
                const saved = await repository.removeCover(draft.id);
                if (button.isConnected) {
                    draft = saved;
                    button.remove();
                    showToast('Đã gỡ ảnh bìa.');
                }
                return;
            }
            if (action === 'delete-song') await repository.removeSong(button.dataset.id);
            else await repository.setArtistAvatar(null);
            if (route === 'artist-studio') await enter(route);
        } catch (error) { showToast(error.message); }
        finally { busy = false; button.disabled = false; }
    });
    document.addEventListener('submit', async event => {
        const form = event.target;
        if (!['studio-artist-profile','studio-artist-avatar','studio-artist-pin'].includes(form.id)) return;
        event.preventDefault();
        if (busy || !form.reportValidity()) return;
        const data = Object.fromEntries(new FormData(form));
        const button = form.querySelector('button[type=submit]');
        busy = true;
        button.disabled = true;
        clearFormErrors(form);
        try {
            if (form.id === 'studio-artist-profile') await repository.saveArtistProfile({...data, avatarUrl: form.dataset.avatarUrl});
            if (form.id === 'studio-artist-avatar') await repository.setArtistAvatar(data.avatar);
            if (form.id === 'studio-artist-pin') await repository.setPinnedSong(data.songId);
            showToast('Đã lưu thay đổi.');
            if (route === 'artist-studio') await enter(route);
        } catch (error) { formError(form, error); }
        finally { busy = false; button.disabled = false; }
    });
    document.addEventListener('input',(event)=>{if(event.target.closest('#studio-upload-form, #artist-application-form'))dirty=true;});
    document.addEventListener('change',(event)=>{
        if(!['studio-audio','studio-cover'].includes(event.target.id))return;dirty=true;
        const isAudio=event.target.id==='studio-audio';const file=event.target.files[0];const kind=isAudio?'audio':'cover';event.target.setCustomValidity('');
        try {if(isAudio)validateUpload(file,!draft);else validateCover(file);const text=document.querySelector(`[data-file-status="${kind}"]`);if(text)text.textContent=file?`${file.name} · ${(file.size/1024/1024).toFixed(2)} MB`:'Chưa chọn tệp';const preview=document.querySelector(isAudio?'[data-audio-preview]':'[data-cover-preview]');if(preview){if(preview.dataset.objectUrl){URL.revokeObjectURL(preview.dataset.objectUrl);previews=previews.filter(url=>url!==preview.dataset.objectUrl);}preview.hidden=!file;if(file){const url=URL.createObjectURL(file);previews.push(url);preview.dataset.objectUrl=url;preview.src=url;}else preview.removeAttribute('src');}}
        catch(error){event.target.setCustomValidity(error.message);event.target.reportValidity();document.querySelector(`[data-file-status="${kind}"]`).textContent=error.message;}
    });
    document.addEventListener('submit',async(event)=>{
        const form=event.target;if(!['artist-application-form','studio-upload-form','admin-filter-form','moderation-form'].includes(form.id))return;
        event.preventDefault();if(busy || !form.reportValidity())return;clearFormErrors(form);const token=generation;const data=Object.fromEntries(new FormData(form));
        if(form.id==='admin-filter-form'){filter={q:data.q.trim(),status:data.status || ''};page=0;enter(route,routeId);return;}
        busy=true;const buttons=[...form.querySelectorAll('button')];buttons.forEach(button=>button.disabled=true);
        try {
            if(form.id==='artist-application-form'){await repository.apply({...data,rightsConfirmed:data.rightsConfirmed==='on'},requestId);if(token===generation){dirty=false;await enter(route,routeId);showToast('Đã gửi hồ sơ nghệ sĩ.');}}
            if(form.id==='studio-upload-form') {
                uploadController=new AbortController();const fieldset=form.querySelector('fieldset');fieldset.disabled=true;form.querySelector('[data-upload-status]').textContent='Đang gửi và chờ máy chủ xác nhận…';form.querySelector('[data-studio-action="cancel-upload"]').hidden=false;form.querySelector('[data-studio-action="cancel-upload"]').disabled=false;
                const result=await repository.submitSong({...data,rightsConfirmed:data.rightsConfirmed==='on'},{audio:data.audio?.size?data.audio:null,cover:data.cover?.size?data.cover:null,requestId,existingId:draft?.id,version:draft?.version,signal:uploadController.signal});
                if(token===generation){dirty=false;showToast(`Đã gửi “${result.title}” để duyệt.`);navigate('artist-studio');}
            }
            if(form.id==='moderation-form') {
                const action=data.decision;
                if(selected.kind==='song')await repository.moderate(selected.value.id,action,{note:data.moderationNote,version:selected.value.version});
                if(selected.kind==='application')await repository.reviewApplication(selected.value.id,action,{note:data.moderationNote,version:selected.value.version});
                if(selected.kind==='user')await repository.setLocked(selected.value.id,!selected.value.locked);
                if(token===generation){document.querySelector('#studio-review-dialog').close();await enter(route,routeId);showToast('Đã cập nhật sau xác nhận của máy chủ.');}
            }
        } catch(error) {if(token===generation)formError(form,error);}
        finally {if(token===generation){busy=false;buttons.forEach(button=>button.disabled=false);const fieldset=form.querySelector('fieldset');if(fieldset)fieldset.disabled=false;const cancel=form.querySelector('[data-studio-action="cancel-upload"]');if(cancel)cancel.hidden=true;const status=form.querySelector('[data-upload-status]');if(status)status.textContent='Nếu kết nối bị ngắt, kiểm tra Bài đăng của tôi trước khi gửi lại.';}}
    });
    document.addEventListener('click',async(event)=>{
        const control=event.target.closest('[data-studio-action]');if(!control || control.disabled)return;const action=control.dataset.studioAction;
        if(action==='keep-draft')discard.close();
        if(action==='discard-draft'){dirty=false;discard.close();navigate(leaveDestination);}
        if(action==='cancel-upload')uploadController?.abort();
        if(action==='retry')enter(route,routeId);
        if(action==='reset-filter'){filter={q:'',status:''};page=0;enter(route,routeId);}
        if(action==='previous-page' || action==='next-page'){page+=action==='next-page'?1:-1;enter(route,routeId);}
        if(action.startsWith('review-')) {
            const token=generation;control.disabled=true;
            try {
                const records=JSON.parse(root().dataset.records || '[]');let value=records.find(item=>item.id===control.dataset.id);const kind=action.slice(7);if(kind==='song')value=await repository.getSubmission(control.dataset.id,true);if(token!==generation)return;if(!value)throw new Error('Không tìm thấy nội dung cần xử lý.');selected={kind,value};
                const dialog=document.querySelector('#studio-review-dialog');const actions=kind==='song'?({PENDING:[['approve','Duyệt bài'],['reject','Từ chối']],ACTIVE:[['block','Chặn bài']],BLOCKED:[['unblock','Bỏ chặn']],REJECTED:[]}[value.status]):kind==='application'?(value.status==='PENDING'?[['approve','Chấp thuận'],['reject','Từ chối']]:[]):[['lock',value.locked?'Mở khóa':'Khóa tài khoản']];
                dialog.innerHTML=`<button class="icon-button modal-close" data-action="close-modal" aria-label="Đóng">${icon('x')}</button><h2 id="review-title">${e(value.title || value.fullName || value.artistName)}</h2>${kind==='user'?`<p>${e(value.email)} · ${e(value.role)}</p><p>${value.locked?'Mở lại quyền đăng nhập cho tài khoản này?':'Khóa tài khoản sẽ ngăn người dùng đăng nhập. Xác nhận sau khi kiểm tra thông tin.'}</p>`:`${status(value.status)}<p>${e(value.bio || value.artistName)}</p>${value.moderationNote?`<p class="review-note">${e(value.moderationNote)}</p>`:''}${kind==='application' && value.portfolioUrl?`<a class="text-link" href="${e(value.portfolioUrl)}" target="_blank" rel="noopener noreferrer">Xem hồ sơ tác phẩm ${icon('arrow-up-right')}</a>`:''}${kind==='song'?`<p>${e(value.album)} · ${e(value.genre)}</p>${value.coverUrl?`<img class="upload-cover-preview" src="${e(value.coverUrl)}" alt="Ảnh bìa bài đăng">`:''}${value.audioUrl?`<audio controls preload="none" src="${e(value.audioUrl)}" aria-label="Nghe thử bản gửi"></audio>`:'<p class="section-caption">Chưa có nguồn nghe thử. Bản demo không lưu tệp âm thanh sau khi rời trang.</p>'}<details><summary>Lời bài hát</summary><p class="song-lyrics">${e(value.lyrics || 'Chưa cung cấp lời bài hát.')}</p></details>`:''}`}${actions.length?`<form id="moderation-form" class="flow-form">${errorRegion}<label for="review-decision">Thao tác<select id="review-decision" name="decision">${actions.map(([id,title])=>`<option value="${id}">${title}</option>`).join('')}</select></label>${kind!=='user'?'<label for="review-note">Lý do (bắt buộc khi từ chối hoặc chặn)<textarea id="review-note" name="moderationNote" maxlength="2000" rows="3"></textarea></label>':''}<button class="button button-primary" type="submit">Xác nhận thao tác</button></form>`:'<p class="section-caption">Nội dung ở trạng thái này không có thao tác kiểm duyệt thêm.</p>'}`;
                dialog.showModal();window.lucide?.createIcons();
            }catch(error){showToast(error.message);}finally{control.disabled=false;}
        }
    });
    window.addEventListener('beforeunload',(event)=>{if(dirty){event.preventDefault();event.returnValue='';}});
    return {enter,beforeNavigate(destination){if(dirty && destination!==`${route}${routeId?`/${routeId}`:''}`){leaveDestination=destination;discard.showModal();return false;}return true;}};
}
