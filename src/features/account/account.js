import { escapeHtml as e, icon, formError, clearFormErrors, safeDestination } from '../../shared/ui/format.js';
export const accountRoutes = new Set(['login','register','forgot-password','reset-password','verify-email','profile','settings']);
const field = (name,label,type='text',value='',extra='') => `<label for="account-${name}">${label}<input id="account-${name}" name="${name}" type="${type}" value="${e(value)}" ${extra}></label>`;
const errorRegion = '<p data-form-error class="field-error" role="alert" tabindex="-1" hidden></p>';
export function createAccountFeature({repository,navigate,showToast,getUser,onProfile,onSettings,sessionStorage,onAuthenticated}) {
    let route='', generation=0, busy=false;
    const root=()=>document.querySelector(`[data-account-content="${route}"]`);
    const draw=(html)=>{
        const container=root();if(container){container.innerHTML=html;
            // All views remain in the shell: form control IDs must remain unique across routes.
            container.querySelectorAll('input[id],textarea[id],select[id],output[id]').forEach(control=>{
                const oldId=control.id;control.id=`${route}-${oldId}`;
                container.querySelectorAll('label[for]').forEach(label=>{if(label.htmlFor===oldId)label.htmlFor=control.id;});
            });
        }window.lucide?.createIcons();
    };
    const note=()=>repository.mode==='demo'?'<p class="premium-demo-notice">Bản xem trước · Không xác thực mật khẩu, không gửi email. Chỉ dùng thông tin minh họa.</p>':'';
    const finish=(title,text,link='login',label='Đăng nhập')=>draw(`<div class="surface-panel flow-success" role="status">${icon('circle-check')}<h2>${title}</h2><p>${text}</p><a class="button button-primary" href="#${link}" data-view-link="${link}">${label}</a></div>`);
    const shell=(id,body,submit)=>`${note()}<form id="${id}" class="surface-panel flow-form">${errorRegion}${body}<button class="button button-primary" type="submit">${submit}</button></form>`;
    const passwordFields=()=>`${field('password','Mật khẩu mới','password','','required minlength="8" maxlength="128" autocomplete="new-password"')}${field('confirmPassword','Nhập lại mật khẩu','password','','required minlength="8" maxlength="128" autocomplete="new-password"')}<p class="section-caption">Từ 8 đến 128 ký tự.</p>`;
    const remember=(destination)=>{ try { sessionStorage?.setItem('sonora.auth.return',safeDestination(destination)); } catch { /* Memory navigation remains available. */ } };
    const destination=(fallback='home')=>{ let value;try { value=sessionStorage?.getItem('sonora.auth.return');sessionStorage?.removeItem('sonora.auth.return'); } catch { /* Default route. */ } return safeDestination(value || fallback); };
    const setReturn=(value)=>remember(value);
    const requireUser=(destination)=>{ if (getUser()) return true;remember(destination);navigate('login');return false; };
    async function enter(next) {
        if (route!==next) document.querySelectorAll('[data-account-content] input[type=password]').forEach(field=>{field.value='';});
        route=next; const token=++generation;busy=false;
        if (!accountRoutes.has(route)) return;
        const user=getUser();
        if (['profile','settings'].includes(route) && !user) { requireUser(route); return; }
        if (route==='login') draw(shell('login-form',`${field('email','Email','email','','required maxlength="254" autocomplete="username"')}${field('password','Mật khẩu','password','','required minlength="8" maxlength="128" autocomplete="current-password"')}<a class="text-link" href="#forgot-password" data-view-link="forgot-password">Quên mật khẩu?</a>`,'Đăng nhập')+'<p class="flow-footer">Chưa có tài khoản? <a class="text-link" href="#register" data-view-link="register">Đăng ký</a></p>');
        if (route==='register') draw(shell('register-form',`${field('fullName','Tên hiển thị','text','','required maxlength="120" autocomplete="name"')}${field('email','Email','email','','required maxlength="254" autocomplete="email"')}${passwordFields()}<details class="terms-summary"><summary>Điều khoản tài khoản</summary><p>Bạn quản lý nội dung mình đăng và chỉ tải tác phẩm có quyền sử dụng. Không chia sẻ tài khoản để phát tán nội dung vi phạm. Quy định chính thức của dịch vụ sẽ được công bố khi vận hành.</p></details><label class="check-label"><input name="terms" type="checkbox" required> Tôi đồng ý với điều khoản tài khoản Sonora.</label>`,'Tạo tài khoản')+'<a class="text-link" href="#login" data-view-link="login">Đã có tài khoản? Đăng nhập</a>');
        if (route==='forgot-password') draw(shell('forgot-form',`${field('email','Email tài khoản','email','','required maxlength="254" autocomplete="email"')}<p class="section-caption">Nếu email có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu.</p>`,'Gửi liên kết')+'<a class="text-link" href="#login" data-view-link="login">Về đăng nhập</a>');
        if (route==='reset-password') draw(shell('reset-form',`${passwordFields()}<input name="token" type="hidden" value="${e(new URLSearchParams(location.search).get('token') || (repository.mode==='demo'?'demo-reset':''))}">`,'Đặt lại mật khẩu')+'<a class="text-link" href="#forgot-password" data-view-link="forgot-password">Liên kết hết hạn? Yêu cầu liên kết mới</a>');
        if (route==='verify-email') {
            const token=new URLSearchParams(location.search).get('token') || (repository.mode==='demo'?'demo-verify':'');
            draw(token?shell('verify-form',`<p>Mở liên kết từ email rồi nhấn xác minh.</p><input name="token" type="hidden" value="${e(token)}">`,'Xác minh email'):shell('resend-form',`${field('email','Email tài khoản','email','','required maxlength="254" autocomplete="email"')}<p class="section-caption">Nếu tài khoản đang chờ xác minh, bạn sẽ nhận được liên kết mới.</p>`,'Gửi lại email xác minh'));
        }
        if (route==='profile') draw(`${note()}<div class="settings-grid">${shell('profile-form',`${field('fullName','Tên hiển thị','text',user.fullName,'required maxlength="120" autocomplete="name"')}${field('email','Email tài khoản','email',user.email,'disabled autocomplete="email"')}<label for="profile-bio">Giới thiệu<textarea id="profile-bio" name="bio" maxlength="500" rows="4">${e(user.bio)}</textarea></label>`,'Lưu hồ sơ')}${shell('avatar-form',`<h2>Ảnh đại diện</h2>${user.avatarUrl?`<img class="profile-avatar-preview" src="${e(user.avatarUrl)}" alt="Ảnh đại diện hiện tại">`:''}<label for="profile-avatar">Chọn ảnh mới<span class="button button-outline file-pick-button">Chọn ảnh trên thiết bị</span><input class="sr-only" id="profile-avatar" name="avatar" type="file" accept="image/jpeg,image/png,image/webp" required><small data-avatar-file-label>Chưa chọn ảnh</small></label><p class="section-caption">JPG, PNG hoặc WebP · Tối đa 2 MB.</p>`,'Lưu ảnh đại diện')}</div>`);
        if (repository.spring && route === 'verify-email' && !new URLSearchParams(location.search).get('token')) {
            if (!requireUser('verify-email')) return;
            draw('<p role="status">Đang kiểm tra email…</p>');
            try {
                const status = await repository.getEmailVerification();
                if (token !== generation) return;
                if (status?.verified) finish('Email đã được xác minh', 'Bạn có thể tiếp tục sử dụng Sonora.', 'profile', 'Về hồ sơ');
                else draw(shell('resend-form', '<p>Gửi liên kết xác minh đến email của tài khoản hiện tại.</p>', 'Gửi email xác minh'));
            } catch (error) {
                if (token === generation) draw(`<p role="alert">${e(error.message)}</p><button class="button button-outline" data-account-action="retry">Thử lại</button>`);
            }
        }
        if (route==='settings') {
            draw('<p role="status">Đang tải cài đặt…</p>');
            try {
                const settings=await repository.getSettings(); if (token!==generation) return;
                onSettings(settings);
                draw(`${note()}<div class="settings-grid">${shell('settings-form',`<h2>Trải nghiệm nghe</h2><label class="check-label"><input type="checkbox" name="autoplay" ${settings.autoplay?'checked':''}> Tự chuyển sang bài tiếp theo</label><label class="check-label"><input type="checkbox" name="reducedMotion" ${settings.reducedMotion?'checked':''}> Giảm chuyển động</label><label for="settings-volume">Âm lượng mặc định<input id="settings-volume" type="range" name="volume" min="0" max="100" value="${settings.volume}"><output id="settings-volume-value">${settings.volume}%</output></label>`,'Lưu cài đặt')}${shell('password-form',`<h2>Đổi mật khẩu</h2>${field('currentPassword','Mật khẩu hiện tại','password','','required maxlength="128" autocomplete="current-password"')}${passwordFields()}`,'Đổi mật khẩu')}</div>${repository.mode==='demo'?'<section class="surface-panel demo-identities"><h2>Thử vai trò trong bản xem trước</h2><p>Đổi tài khoản minh họa để xem các luồng có phân quyền. Không thay đổi vai trò tài khoản thật.</p><div class="detail-actions"><button class="button button-outline" data-account-action="identity" data-id="demo-user">Người nghe</button><button class="button button-outline" data-account-action="identity" data-id="demo-artist">Nghệ sĩ</button><button class="button button-outline" data-account-action="identity" data-id="demo-admin">Quản trị</button></div></section>':''}`);
            } catch (error) { if (token===generation) draw(`<div class="empty-state" role="alert"><h2>Chưa tải được cài đặt</h2><p>${e(error.message)}</p><button class="button button-primary" data-account-action="retry">Thử lại</button></div>`); }
        }
        if (repository.spring && route === 'login') {
            try {
                const url = await repository.getGoogleLoginUrl();
                if (url && token === generation) document.querySelector('#login-form')?.insertAdjacentHTML('beforeend',
                    `<div class="login-google"><span class="login-divider" aria-hidden="true">hoặc</span><a class="button login-google-button" href="${e(url)}"><img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="20" height="20" alt="">Đăng nhập bằng Google</a></div>`);
            } catch { /* Password sign-in remains available. */ }
        }
        if (repository.spring && route === 'profile') {
            const profileForm = document.querySelector('#profile-form');
            profileForm?.querySelector('[name=bio]').closest('label').remove();
            document.querySelector('#avatar-form')?.remove();
            profileForm?.insertAdjacentHTML('beforeend', '<a class="text-link" href="#verify-email" data-view-link="verify-email">Xác minh email</a>');
            try {
                const profile = await repository.getProfile().catch(() => null);
                if (token !== generation) return;
                if (profileForm && profile) profileForm.elements.fullName.value = profile.fullName;
                const status = await repository.getGoogleStatus();
                if (status?.enabled && token === generation) root()?.insertAdjacentHTML('beforeend', `<section class="surface-panel section-block"><h2>Tài khoản Google</h2>${status.linked
                    ? '<p>Đã liên kết tài khoản Google.</p><button class="button button-outline" type="button" data-account-action="unlink-google">Hủy liên kết Google</button>'
                    : '<p>Đăng nhập lại bằng phương thức đang dùng trước khi liên kết.</p><button class="button button-outline" type="button" data-account-action="link-google">Liên kết Google</button>'}</section>`);
            } catch { /* Profile remains available. */ }
        }
        if (repository.spring && route === 'settings' && token === generation) {
            document.querySelector('#password-form')?.remove();
            document.querySelector('#settings-form')?.insertAdjacentHTML('afterbegin', '<p class="section-caption">Cài đặt nghe nhạc được lưu trên thiết bị này.</p>');
        }
    }
    document.addEventListener('input',(event)=>{ if (event.target.name==='volume' && event.target.closest('#settings-form')) event.target.closest('label').querySelector('output').textContent=`${event.target.value}%`; });
    document.addEventListener('change',event=>{if(event.target.name==='avatar' && event.target.closest('#avatar-form'))event.target.closest('label').querySelector('[data-avatar-file-label]').textContent=event.target.files[0]?.name || 'Chưa chọn ảnh';});
    document.addEventListener('submit',async(event)=>{
        const form=event.target;
        if (!['login-form','register-form','forgot-form','reset-form','verify-form','resend-form','profile-form','avatar-form','settings-form','password-form'].includes(form.id)) return;
        event.preventDefault();if (busy || !form.reportValidity()) return;
        clearFormErrors(form); const token=generation;const values=Object.fromEntries(new FormData(form));
        const button=form.querySelector('button[type=submit]'); const label=button.textContent;busy=true;button.disabled=true;button.textContent='Đang xử lý…';
        try {
            if (form.id==='login-form') { await repository.login(values); onAuthenticated(destination()); return; }
            if (form.id==='register-form') { await repository.register({...values,terms:values.terms==='on'});if(token===generation) finish('Kiểm tra email của bạn','Mở liên kết xác minh email để hoàn tất đăng ký. Nếu chưa nhận được email, bạn có thể gửi lại.','verify-email',repository.mode==='demo'?'Thử xác minh minh họa':'Gửi lại email xác minh'); }
            if (form.id==='forgot-form') { await repository.forgot(values);if(token===generation) finish('Yêu cầu đã được tiếp nhận','Nếu địa chỉ có tài khoản, hướng dẫn đặt lại mật khẩu sẽ được gửi đến email đó.',repository.mode==='demo'?'reset-password':'login',repository.mode==='demo'?'Thử đặt lại minh họa':'Về đăng nhập'); }
            if (form.id==='resend-form') { await repository.resendVerification(values);if(token===generation) finish('Yêu cầu đã được tiếp nhận','Kiểm tra hộp thư của bạn để tiếp tục xác minh email.'); }
            if (form.id==='reset-form') { await repository.reset(values);if(token===generation) { history.replaceState(null,'',`${location.pathname}#reset-password`); finish('Đã đặt lại mật khẩu','Đăng nhập lại để tiếp tục nghe nhạc.'); } }
            if (form.id==='verify-form') { await repository.verify(values.token);if(token===generation) { history.replaceState(null,'',`${location.pathname}#verify-email`);finish('Đã xác minh email','Tài khoản của bạn đã sẵn sàng.'); } }
            if (form.id==='profile-form') { const user=await repository.updateProfile(values);if(getUser()?.id===user.id)onProfile(user);if(token===generation)showToast('Đã lưu hồ sơ.'); }
            if (form.id==='avatar-form') { const user=await repository.updateAvatar(values.avatar);if(getUser()?.id===user.id)onProfile(user);if(token===generation){form.reset();form.querySelector('[data-avatar-file-label]').textContent='Chưa chọn ảnh';let preview=form.querySelector('.profile-avatar-preview');if(!preview){preview=document.createElement('img');preview.className='profile-avatar-preview';preview.alt='Ảnh đại diện hiện tại';form.querySelector('h2').after(preview);}preview.src=user.avatarUrl;showToast('Đã lưu ảnh đại diện.');} }
            if (form.id==='password-form') { await repository.changePassword(values);form.reset();showToast(repository.mode==='demo'?'Đã thử đổi mật khẩu. Bản xem trước không lưu mật khẩu.':'Đã đổi mật khẩu.'); }
            if (form.id==='settings-form') { const settings=await repository.saveSettings({autoplay:values.autoplay==='on',reducedMotion:values.reducedMotion==='on',volume:Number(values.volume)});onSettings(settings);showToast('Đã lưu cài đặt nghe nhạc.'); }
        } catch(error) { if(token===generation) formError(form,error); }
        finally { if(token===generation) busy=false;button.disabled=false;button.textContent=label; }
    });
    document.addEventListener('click',async(event)=>{
        const control=event.target.closest('[data-account-action]');if(!control || control.disabled) return;
        if(control.dataset.accountAction==='retry') { enter(route);return; }
        control.disabled=true;
        try {
            if(control.dataset.accountAction==='link-google') location.assign(await repository.startGoogleLink());
            if(control.dataset.accountAction==='unlink-google') { await repository.unlinkGoogle(); await enter(route); }
            if(control.dataset.accountAction==='logout') { await repository.logout();onAuthenticated('home'); }
            if(control.dataset.accountAction==='identity') { await repository.useDemoIdentity(control.dataset.id);onAuthenticated('settings'); }
        } catch(error) { showToast(error.message); } finally {control.disabled=false;}
    });
    return {enter,requireUser,setReturn,destination};
}
