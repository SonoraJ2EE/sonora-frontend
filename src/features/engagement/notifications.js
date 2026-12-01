import {escapeHtml as e,icon,formatDate} from '../../shared/ui/format.js';
const types={SYSTEM:'Hệ thống',MODERATION:'Xét duyệt',SUBSCRIPTION:'Gói dịch vụ',SOCIAL:'Kết nối',ALBUM:'Album mới'};
export function createNotificationsFeature({repository,getUser,requireUser,navigate,showToast}) {
    let generation=0,rows=[],error='',filter='all',kind='',active=false,lastRefresh=0,refreshing=null;
    let stream;
    const badge=()=>{const count=rows.filter(item=>!item.readAt).length;document.querySelectorAll('[data-notification-count]').forEach(node=>{node.textContent=count>99?'99+':String(count);node.hidden=!count;});const link=document.querySelector('[data-notification-link]');if(link)link.setAttribute('aria-label',error?'Thông báo, chưa tải được dữ liệu':`Thông báo, ${count} chưa đọc`);};
    const root=()=>document.querySelector('[data-engagement-content="notifications"]');
    function render(){if(!active)return;
        const visible=rows.filter(item=>(filter!=='unread'||!item.readAt)&&(!kind||item.type===kind));
        root().innerHTML=error?`<div class="empty-state" role="alert"><h2>Chưa tải được thông báo</h2><p>${e(error)}</p><button class="button button-primary" data-notice-action="refresh">Thử lại</button></div>`:`<div class="section-heading"><div class="detail-actions"><button class="button ${filter==='all'?'button-primary':'button-outline'}" data-notice-action="all" aria-pressed="${filter==='all'}">Tất cả</button><button class="button ${filter==='unread'?'button-primary':'button-outline'}" data-notice-action="unread" aria-pressed="${filter==='unread'}">Chưa đọc</button></div><button class="button button-outline" data-notice-action="read-all" ${rows.some(item=>!item.readAt)?'':'disabled'}>Đánh dấu tất cả đã đọc</button></div><label class="notice-filter" for="notification-kind">Loại thông báo<select id="notification-kind"><option value="">Mọi cập nhật</option>${Object.entries(types).map(([value,title])=>`<option value="${value}" ${kind===value?'selected':''}>${title}</option>`).join('')}</select></label><div class="notification-list">${visible.map(row=>`<article class="surface-panel notification-row ${row.readAt?'':'is-unread'}"><div class="notification-symbol">${icon(row.type==='SUBSCRIPTION'?'badge-check':row.type==='ALBUM'?'disc-3':row.type==='SOCIAL'?'users':'bell')}</div><div><p class="eyebrow">${types[row.type]} · ${row.readAt?'Đã đọc':'Chưa đọc'}</p><h2>${e(row.title)}</h2><p>${e(row.body)}</p><small>${formatDate(row.createdAt)}</small><div class="detail-actions">${row.target?`<button class="button button-outline" data-notice-action="open" data-id="${e(row.id)}">Xem chi tiết ${icon('arrow-right')}</button>`:''}${!row.readAt?`<button class="text-link" data-notice-action="read" data-id="${e(row.id)}">Đánh dấu đã đọc</button>`:''}</div></div></article>`).join('')}</div>${visible.length?'':'<div class="empty-state"><h2>Đã xem hết những cập nhật này</h2><p>Khi có kết quả mới, bạn có thể tìm lại ở đây.</p></div>'}`;window.lucide?.createIcons();}
    async function refresh(force=false){
        if(!getUser()){rows=[];error='';badge();return;}
        if(refreshing)return refreshing;if(!force&&Date.now()-lastRefresh<15000)return;
        const userId=getUser().id;const token=generation;refreshing=(async()=>{try{const value=await repository.notifications();if(getUser()?.id!==userId||token!==generation)return;rows=value;error='';lastRefresh=Date.now();}catch(reason){if(token===generation)error=reason.message;}finally{if(token===generation){badge();render();}refreshing=null;}})();return refreshing;
    }
    document.addEventListener('change',event=>{if(event.target.id==='notification-kind'){kind=event.target.value;render();}});
    document.addEventListener('click',async(event)=>{
        const button=event.target.closest('[data-notice-action]');if(!button||button.disabled)return;const action=button.dataset.noticeAction;
        if(action==='all'||action==='unread'){filter=action;render();return;}if(action==='refresh'){await refresh(true);return;}
        const token=generation;button.disabled=true;
        try{if(action==='read-all'){const saved=await repository.readAll();if(token!==generation)return;rows=saved;}else{const old=rows.find(row=>row.id===button.dataset.id);if(!old)throw new Error('Thông báo đã thay đổi. Làm mới để cập nhật.');const saved=await repository.readNotification(old.id);if(token!==generation)return;rows=rows.map(row=>row.id===saved.id?saved:row);if(action==='open'&&saved.target){badge();navigate(saved.target);return;}}if(token===generation){badge();render();}}
        catch(reason){showToast(reason.message);}finally{button.disabled=false;}
    });
    return {
        refresh,
        async enter(route) {
            active = route === 'notifications';
            if (active) {
                if (!requireUser('notifications')) return;
                root().innerHTML = '<p role="status">Đang tải thông báo…</p>';
            }
            const token = generation;
            await refresh(active);
            if (token === generation && getUser() && !error && !stream) {
                stream = repository.watchNotifications?.(async () => {
                    if (refreshing) await refreshing;
                    if (token === generation) refresh(true);
                });
            }
        },
        invalidate() {
            generation++;
            stream?.close();
            stream = null;
            rows=[];error='';badge();root().innerHTML='';
        }
    };
}
