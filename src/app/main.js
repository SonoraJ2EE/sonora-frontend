import { createPremiumFeature } from '../features/subscription/premium.js';
import { getRuntimeConfig } from './config.js';
import { createSonoraRepository } from '../shared/api/sonora-repository.js';
import { createPlayQueue } from '../features/music/player/queue.js';
import { createAccountRepository, defaultSettings } from '../features/account/api/account-repository.js';
import { createAccountFeature } from '../features/account/account.js';
import { createStudioRepository } from '../features/artist/api/studio-repository.js';
import { createStudioFeature } from '../features/artist/studio.js';
import { createPlaylistFeature } from '../features/library/playlists.js';
import { createListeningRepository } from '../features/music/api/listening-repository.js';
import { createListeningFeature } from '../features/music/listening.js';
import { createEngagementRepository } from '../features/engagement/api/engagement-repository.js';
import { createAlbumRepository } from '../features/artist/api/album-repository.js';
import { createSecurityRepository } from '../features/account/api/security-repository.js';
import { createNotificationsFeature } from '../features/engagement/notifications.js';
import { createCommunityFeature } from '../features/engagement/community.js';
import { createCaseworkFeature } from '../features/engagement/cases.js';
import { createOnboardingFeature } from '../features/engagement/onboarding.js';
import { createAlbumFeature } from '../features/artist/albums.js';
import { createSecurityFeature } from '../features/account/security.js';

(async () => {
    'use strict';

    const $ = (selector) => document.querySelector(selector);
    const $$ = (selector) => [...document.querySelectorAll(selector)];
    const icons = () => window.lucide?.createIcons();
    const sidebar = $('#sidebar');
    const scrim = $('.sidebar-scrim');
    const compact = window.matchMedia('(max-width: 900px), (max-height: 500px) and (max-width: 1100px)');
    let menuOpener;

    const closeSidebar = (restore = false) => {
        sidebar?.classList.remove('is-open');
        scrim?.classList.remove('is-visible');
        document.body.classList.remove('menu-open');
        if (sidebar) sidebar.inert = compact.matches;
        $$('.mobile-menu').forEach((button) => button.setAttribute('aria-expanded', 'false'));
        $$('.main-content, .bottom-nav, .player-bar').forEach((node) => { node.inert = false; });
        if (restore) menuOpener?.focus();
    };
    const openSidebar = (opener) => {
        if (!sidebar || !compact.matches) return;
        menuOpener = opener;
        sidebar.inert = false;
        sidebar.classList.add('is-open');
        scrim?.classList.add('is-visible');
        document.body.classList.add('menu-open');
        $$('.mobile-menu').forEach((button) => button.setAttribute('aria-expanded', 'true'));
        $$('.main-content, .bottom-nav, .player-bar').forEach((node) => { node.inert = true; });
        sidebar.querySelector('.sidebar-close')?.focus();
    };
    compact.addEventListener('change', () => closeSidebar());
    closeSidebar();
    document.addEventListener('click', (event) => {
        const control = event.target.closest('[data-action]');
        if (control?.dataset.action === 'open-sidebar') openSidebar(control);
        if (control?.dataset.action === 'close-sidebar') closeSidebar(true);
        if (control?.dataset.action === 'close-modal') control.closest('dialog')?.close();
    });
    document.addEventListener('keydown', (event) => {
        if (!sidebar?.classList.contains('is-open') || document.querySelector('dialog[open]')) return;
        if (event.key === 'Escape') closeSidebar(true);
        if (event.key === 'Tab') {
            const controls = [...sidebar.querySelectorAll('a[href], button:not(:disabled)')].filter((node) => node.getClientRects().length);
            const first = controls[0];
            const last = controls.at(-1);
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
    });

    const views = $$('[data-view]');
    if (!views.length) { icons(); return; }

    const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
    const normalize = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
    views.forEach((view) => { view.hidden = true; });
    icons();
    let storage;
    try { storage = window.localStorage; } catch { /* Browsing remains available without storage. */ }
    let invalidateSession = () => {};
    const runtimeConfig = { ...getRuntimeConfig(),
        onUnauthorized: () => invalidateSession(),
        csrfToken: () => $('meta[name="_csrf"]')?.content,
        csrfHeader: () => $('meta[name="_csrf_header"]')?.content || 'X-CSRF-TOKEN'
    };
    const bootErrors = [];
    const accountRepository = createAccountRepository(runtimeConfig, { storage });
    let user = null;
    let sessionVerified = false;
    const setPlanLabel = (text) => {
        $$('[data-plan-label]').forEach((label) => {
            label.textContent = text;
            label.hidden = !text;
        });
    };
    const updateProfile = (value) => {
        user = value;
        if (sessionVerified) $('.profile-guest').hidden = Boolean(user);
        $('#home-title').textContent = user ? `Chào ${user.fullName}, nghe gì hôm nay?` : 'Nghe một chút, tìm một khoảng riêng.';
        $('.profile-mini strong').textContent = user?.fullName || 'Khách nghe nhạc';
        $('.avatar-button').setAttribute('aria-label', user ? `Tài khoản ${user.fullName}` : 'Đăng nhập hoặc đăng ký');
        const avatarUrl = user?.avatarUrl;
        const initials = (user?.fullName || '?').split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
        $$('.profile-mini > img, .avatar-button > img').forEach((image) => {
            if (avatarUrl) image.src = avatarUrl;
            else image.removeAttribute('src');
            image.hidden = !avatarUrl;
            const fallback = image.nextElementSibling;
            fallback.hidden = Boolean(avatarUrl);
            fallback.textContent = initials;
        });
        $('#account-title').textContent = user ? `Chào ${user.fullName}.` : 'Giữ một khoảng riêng cho bạn.';
        const links = user ? [['profile','Hồ sơ','user-round'],['settings','Cài đặt','settings-2'],['subscription','Gói đang dùng và giao dịch','badge-check'],['premium','So sánh quyền lợi','sparkles'],['history','Lịch sử nghe','history'],[user.role === 'USER' ? 'artist-application' : 'artist-studio',user.role === 'USER' ? 'Đăng ký nghệ sĩ' : 'Không gian nghệ sĩ','mic-2']] : [['login','Đăng nhập','log-in'],['register','Tạo tài khoản','user-plus'],['premium','So sánh quyền lợi','sparkles']];
        if (user?.role === 'USER' && runtimeConfig.apiContract === 'spring' && runtimeConfig.mode === 'api') links.push(['artist-studio','Bài hát của tôi','music-2']);
        if (user) {
            links.splice(1,0,[`user/${user.id}`,'Hồ sơ công khai','contact-round'],['notifications','Thông báo','bell'],['onboarding','Gu âm nhạc','sliders-horizontal'],['account-security','Email và thiết bị','shield'],['following','Người đang theo dõi','user-round-check'],['reports','Báo cáo của tôi','flag']);
            if (['ARTIST','ADMIN'].includes(user.role)) links.push(['artist-albums','Quản lý album','disc-3'],['appeals','Khiếu nại bài đăng','message-square']);
        }
        $('#account-modal .account-links').innerHTML = links.map(([route,label,glyph]) => `<a class="nav-link" href="#${route}" data-view-link="${route}"><i data-lucide="${glyph}" aria-hidden="true"></i>${label}</a>`).join('') + (user ? '<button class="nav-link" data-account-action="logout" type="button"><i data-lucide="log-out" aria-hidden="true"></i>Đăng xuất</button>' : '');
        if (user?.role === 'ARTIST') {
            setPlanLabel('ARTIST · Premium miễn phí');
            const entry = $('.premium-entry');
            if (entry) {
                entry.href = '#subscription'; entry.dataset.viewLink = 'subscription';
                entry.querySelector('[data-premium-entry-label]').textContent = 'Quyền lợi Artist của bạn';
            }
        }
        if (!user) {
            setPlanLabel('Chưa đăng nhập');
            const entry = $('.premium-entry');
            entry.href = '#premium';
            entry.dataset.viewLink = 'premium';
            entry.querySelector('[data-premium-entry-label]').textContent = 'Nâng cấp Premium';
        }
        icons();
    };
    try {
        updateProfile(await accountRepository.getSession());
        sessionVerified = true;
    } catch (error) {
        bootErrors.push(error.message);
        $('#account-title').textContent = 'Chưa xác minh được phiên';
    }
    runtimeConfig.userId = user?.id;
    const repository = createSonoraRepository(runtimeConfig, { storage });
    let catalog = { tracks: [], artists: [], albums: [], collections: [] };
    let catalogReady = false;
    try { catalog = await repository.getCatalog(); catalogReady = true; } catch (error) { bootErrors.push(error.message); }
    const { tracks, artists, albums, collections } = catalog;
    const findTrack = (id) => tracks.find((track) => track.id === id);
    let library = { likes: [], saved: [], savedAlbums: [], followedArtists: [], playlists: [] };
    let libraryReady = !user;
    if (catalogReady && user) try { library = await repository.getLibrary(); libraryReady = true; } catch (error) { bootErrors.push(error.message); }
    let confirmedLibrary = structuredClone(library);
    let saving = false;
    let detailId = '';
    const isOwnedPlaylist = (id) => library.playlists.some((list) => list.id === id);
    let toastTimer;
    let undoLike;
    const showToast = (message, undo = false) => {
        const toast = $('.toast');
        if (!toast) return;
        toast.hidden = false;
        $('[data-toast-message]').textContent = message;
        $('[data-action="undo-like"]').hidden = !undo;
        toast.classList.add('is-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toast.classList.remove('is-visible');
            toast.hidden = true;
            undoLike = null;
        }, undo ? 10000 : 4200);
    };
    let sessionStore;
    try { sessionStore = window.sessionStorage; } catch { /* Retain in-memory checkout identity. */ }
    let listeningSettings = defaultSettings();
    const applySettings = (settings) => {
        listeningSettings = settings;
        document.body.classList.toggle('reduced-motion', settings.reducedMotion);
        const audio = $('#sonora-audio'); audio.volume = settings.volume / 100;
        $$('#playback-volume, #expanded-volume').forEach(control => { control.value = settings.volume; });
    };
    const account = createAccountFeature({ repository: accountRepository, navigate: destination => navigate(destination), showToast, getUser: () => user,
        onProfile: updateProfile, onSettings: applySettings, sessionStorage: sessionStore,
        onAuthenticated(destination) { history.replaceState(null, '', `${location.pathname}#${destination}`); location.reload(); }
    });
    const studio = createStudioFeature({ repository: createStudioRepository(runtimeConfig, { storage, workspace: accountRepository.workspace }), getUser: () => user,
        requireUser: destination => account.requireUser(destination), navigate: destination => navigate(destination), showToast });
    const engagementRepository = createEngagementRepository(runtimeConfig, { storage, workspace: accountRepository.workspace, catalog });
    const extensionStudioRepository = createStudioRepository(runtimeConfig, { storage, workspace: accountRepository.workspace });
    const featureContext = { getUser: () => user, requireUser: destination => account.requireUser(destination), navigate: destination => navigate(destination), showToast };
    const notices = createNotificationsFeature({ ...featureContext, repository: engagementRepository });
    const community = createCommunityFeature({ ...featureContext, repository: engagementRepository });
    const casework = createCaseworkFeature({ ...featureContext, repository: engagementRepository, studioRepository: extensionStudioRepository, catalog });
    const onboarding = createOnboardingFeature({ ...featureContext, repository: engagementRepository, catalog, getRoute: () => route,
        onLibraryChanged(value) { library = { ...library, ...value }; confirmedLibrary = structuredClone(library); refreshLibrary(); } });
    const releases = createAlbumFeature({ ...featureContext, repository: createAlbumRepository(runtimeConfig, { storage, workspace: accountRepository.workspace }),
        studioRepository: extensionStudioRepository, catalog, playTrack: id => playTrack(id), onCatalogChanged: () => refreshCatalog() });
    const security = createSecurityFeature({ ...featureContext, repository: createSecurityRepository(runtimeConfig, { storage, workspace: accountRepository.workspace }),
        onSessionEnded(destination) { history.replaceState(null, '', `${location.pathname}#${destination}`); location.reload(); },
        async onEmailConfirmed() { const previousId = user?.id; try { const current = await accountRepository.getSession(); if (current && current.id === previousId) updateProfile(current); } catch (error) { showToast(error.message); } }
    });
    const additionalFeatures = [notices, community, casework, onboarding, releases, security];
    const premium = createPremiumFeature({ config: runtimeConfig, storage, sessionStorage: sessionStore, getUser: () => user,
        navigate: (destination) => navigate(destination), showToast,
        onSubscriptionChanged(value, demo) {
            if (!user) return;
            setPlanLabel(user.role === 'ARTIST' || value.tier === 'ARTIST' ? 'ARTIST · Premium miễn phí' : value.status === 'ACTIVE' ? (demo ? 'Premium · minh họa' : value.planName) : 'Gói miễn phí');
            const entry = $('.premium-entry');
            if (entry) {
                const artist = user.role === 'ARTIST' || value.tier === 'ARTIST';
                const destination = artist || value.status === 'ACTIVE' ? 'subscription' : 'premium';
                entry.href = `#${destination}`; entry.dataset.viewLink = destination;
                entry.querySelector('[data-premium-entry-label]').textContent = artist ? 'Quyền lợi Artist của bạn' : value.status === 'ACTIVE' ? 'Gói Premium của bạn' : 'Nâng cấp Premium';
            }
        }
    });
    const persist = async () => {
        if (!libraryReady) { library = structuredClone(confirmedLibrary); showToast('Thư viện chưa tải xong. Tải lại dữ liệu trước khi thay đổi.'); return false; }
        saving = true;
        const viewer = user?.id;
        try {
            const updated = await repository.saveLibrary(library, confirmedLibrary);
            if (user?.id !== viewer) return false;
            library = updated;
            confirmedLibrary = structuredClone(library);
            return true;
        } catch (error) {
            library = structuredClone(confirmedLibrary);
            showToast(error.message || 'Chưa lưu được thay đổi. Vui lòng thử lại.');
            const dialog = $('dialog[open]');
            if (dialog) {
                let feedback = dialog.querySelector('[data-dialog-error]');
                if (!feedback) { feedback = document.createElement('p'); feedback.dataset.dialogError = ''; feedback.className = 'field-error'; feedback.setAttribute('role', 'alert'); dialog.prepend(feedback); }
                feedback.textContent = error.message || 'Chưa lưu được thay đổi. Vui lòng thử lại.';
            }
            return false;
        } finally { saving = false; }
    };
    const time = (seconds) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
    const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
    const audio = $('#sonora-audio');
    document.addEventListener('play', event => { if (event.target instanceof HTMLMediaElement) $$('audio').forEach(other => { if (other !== event.target) other.pause(); }); }, true);
    document.addEventListener('close', event => { if (event.target.tagName === 'DIALOG') event.target.querySelectorAll('audio').forEach(preview => preview.pause()); }, true);
    let currentId = null;
    const queue = createPlayQueue(tracks.map((track) => track.id));
    let selectedPlaylist = 'night';
    let libraryFilter = 'all';
    let pendingTrack = null;
    let playlistRequestId = '';
    let searchQuery = '';
    let route = 'home';
    let sourceVersion = 0;
    let loadingSource = false;
    let playbackError = "";
    let focusSearchOnRoute = false;
    const playlistById = (id) => collections.find((list) => list.id === id) || library.playlists.find((list) => list.id === id);

    const trackRow = (track, index) => `<div class="song-row" data-track-id="${escapeHtml(track.id)}"><span class="song-number">${String(index + 1).padStart(2, '0')}</span><img src="${escapeHtml(track.cover)}" alt="" loading="lazy"><span class="song-info"><a class="song-title-link" href="#song/${escapeHtml(track.id)}" data-view-link="song/${escapeHtml(track.id)}">${escapeHtml(track.title)}</a><a class="song-artist-link" href="#artist/${escapeHtml(track.artistId)}" data-view-link="artist/${escapeHtml(track.artistId)}">${escapeHtml(track.artist)}</a></span><span class="song-duration">${time(track.duration)}</span><div class="song-actions"><button class="icon-button" type="button" data-action="play" data-song-id="${escapeHtml(track.id)}" aria-label="Phát ${escapeHtml(track.title)}">${icon('play')}</button><button class="icon-button" type="button" data-action="like" data-song-id="${escapeHtml(track.id)}" aria-pressed="false" aria-label="Thích ${escapeHtml(track.title)}">${icon('heart')}</button><button class="icon-button" type="button" data-action="add-to-playlist" data-song-id="${escapeHtml(track.id)}" aria-label="Thêm ${escapeHtml(track.title)} vào playlist">${icon('list-plus')}</button><button class="icon-button queue-add" type="button" data-action="enqueue" data-song-id="${escapeHtml(track.id)}" aria-label="Thêm ${escapeHtml(track.title)} vào hàng đợi">${icon('list-end')}</button></div></div>`;
    const renderTrackRows = (selector, ids) => { $(selector).innerHTML = ids.map(findTrack).filter(Boolean).map(trackRow).join(''); };
    const renderGrids = () => {
        $$('[data-track-grid]').forEach((grid) => {
            grid.innerHTML = tracks.map((track) => `<article class="album-card" data-track-id="${escapeHtml(track.id)}"><div class="cover-wrap"><img src="${escapeHtml(track.cover)}" alt="Ảnh minh họa ${escapeHtml(track.title)}" width="500" height="500"><button class="play-fab" type="button" data-action="play" data-song-id="${escapeHtml(track.id)}" aria-label="Phát ${escapeHtml(track.title)}">${icon('play')}</button></div><h3><a class="track-title" href="#song/${escapeHtml(track.id)}" data-view-link="song/${escapeHtml(track.id)}">${escapeHtml(track.title)}</a></h3><p><a href="#artist/${escapeHtml(track.artistId)}" data-view-link="artist/${escapeHtml(track.artistId)}">${escapeHtml(track.artist)}</a></p></article>`).join('');
        });
        if (!tracks.length) $$('[data-track-grid]').forEach((grid) => { grid.innerHTML = '<p class="catalog-empty">Danh mục chưa có bài hát. Hãy quay lại sau nhé.</p>'; });
        const featured = collections[0];
        const hero = $('[data-view="home"] .hero-feature');
        hero.hidden = !featured;
        if (featured) {
            $('#featured-title').textContent = featured.title;
            hero.querySelector('.hero-copy > p:not(.eyebrow)').textContent = featured.description || 'Khám phá tuyển chọn của Sonora.';
            hero.querySelector('img').src = featured.cover;
            hero.querySelector('img').alt = '';
            const link = hero.querySelector('[data-view-link]');
            link.href = `#playlist/${featured.id}`; link.dataset.viewLink = `playlist/${featured.id}`;
        }
        const mood = $('#mood-title').closest('section');
        mood.hidden = collections.length < 2;
        mood.querySelector('.playlist-grid').innerHTML = collections.slice(1, 3).map((list) => `<a class="playlist-card" href="#playlist/${escapeHtml(list.id)}" data-view-link="playlist/${escapeHtml(list.id)}"><div class="playlist-symbol">${icon('headphones')}</div><span><strong>${escapeHtml(list.title)}</strong><small>${escapeHtml(list.description || `${list.tracks.length} bài hát`)}</small></span>${icon('arrow-up-right')}</a>`).join('');
        $('#discover-artists').innerHTML = artists.map(artistCard).join('');
        $('#discover-albums').innerHTML = albums.map(albumCard).join('');
        $('#discovery-items').innerHTML = collections.map((list) => `<a class="collection-card" href="#playlist/${escapeHtml(list.id)}" data-view-link="playlist/${escapeHtml(list.id)}"><img src="${list.cover}" alt="" loading="lazy"><span><strong>${escapeHtml(list.title)}</strong><small>${escapeHtml(list.description)}</small></span>${icon('arrow-up-right')}</a>`).join('');
    };
    const syncControls = () => {
        const playing = Boolean(currentId && audio.getAttribute('src') && !audio.paused);
        $$('[data-action="play"]').forEach((button) => {
            const track = findTrack(button.dataset.songId);
            const active = track?.id === currentId && playing;
            button.classList.toggle('is-playing', active);
            button.setAttribute('aria-label', `${active ? 'Tạm dừng' : 'Phát'} ${track?.title || 'nhạc'}`);
            if (!button.classList.contains('track-title')) button.innerHTML = icon(active ? 'pause' : 'play');
        });
        $$('[data-track-id]').forEach((row) => row.classList.toggle('is-current', row.dataset.trackId === currentId));
        $$('[data-action="like"], [data-action="like-current"]').forEach((button) => {
            const id = button.dataset.songId || currentId;
            const liked = library.likes.includes(id);
            button.classList.toggle('is-liked', liked);
            button.setAttribute('aria-pressed', String(liked));
            button.setAttribute('aria-label', `${liked ? 'Bỏ thích' : 'Thích'} ${findTrack(id)?.title || 'bài hiện tại'}`);
            if (button.dataset.action === 'like-current') button.disabled = !currentId;
        });
        $$('[data-action="toggle-play"]').forEach((toggle) => { toggle.classList.toggle('is-playing', playing); toggle.setAttribute('aria-label', playing ? 'Tạm dừng nhạc' : 'Phát nhạc'); });
        if (currentId) $('#playback-status').textContent = loadingSource ? 'Đang tải âm thanh…' : playbackError || (!audio.getAttribute('src') ? 'Chưa có tệp âm thanh' : playing ? 'Đang phát' : 'Đã tạm dừng');
        renderExpandedPlayer();
        icons();
    };
    const renderSearch = () => {
        const query = normalize(searchQuery);
        const results = tracks.filter((track) => normalize(`${track.title} ${track.artist}`).includes(query));
        renderTrackRows('#search-results', results.map((track) => track.id));
        $('#search-empty').hidden = results.length > 0;
        $('.result-count').textContent = `${results.length} kết quả`;
        $('#search-results-title').textContent = query ? 'Kết quả tìm kiếm' : 'Tất cả bài hát';
        $('.search-large [data-action="clear-search"]').hidden = !searchQuery;
        syncControls();
    };
    const renderLiked = () => {
        renderTrackRows('#liked-tracks', library.likes);
        $('#liked-description').textContent = `${library.likes.length} bài hát được bạn giữ lại.`;
        $('#liked-empty').hidden = library.likes.length > 0;
        $$('[data-liked-count]').forEach((node) => { node.textContent = library.likes.length; });
    };
    const renderLibrary = () => {
        const lists = [...collections.filter((list) => library.saved.includes(list.id)), ...library.playlists];
        const savedAlbums = albums.filter((album) => library.savedAlbums.includes(album.id));
        const followed = artists.filter((artist) => library.followedArtists.includes(artist.id));
        const cards = [];
        if (libraryFilter === 'all' || libraryFilter === 'playlist') {
            cards.push(`<a class="library-card liked-card" href="#liked" data-view-link="liked">${icon('heart')}<h2>Bài hát đã thích</h2><p>${library.likes.length} bài hát</p><span class="text-link">Mở bộ sưu tập ${icon('arrow-up-right')}</span></a>`);
            cards.push(...lists.map((list) => `<a class="library-card" href="#playlist/${escapeHtml(list.id)}" data-view-link="playlist/${escapeHtml(list.id)}"><div class="library-card-icon">${icon('list-music')}</div><h3>${escapeHtml(list.title)}</h3><p>${list.tracks.length} bài hát · ${isOwnedPlaylist(list.id) ? 'Của bạn' : 'Sonora'}</p><span class="text-link">Mở playlist ${icon('arrow-up-right')}</span></a>`));
        }
        if (libraryFilter === 'all' || libraryFilter === 'album') cards.push(...savedAlbums.map(albumCard));
        if (libraryFilter === 'all' || libraryFilter === 'artist') cards.push(...followed.map(artistCard));
        $('#library-items').innerHTML = cards.join('');
        $('#library-empty').hidden = Boolean(cards.length);
        $('#library-empty-title').textContent = libraryFilter === 'artist' ? 'Chưa theo dõi nghệ sĩ nào' : 'Chưa lưu album nào';
        $('#library-empty-description').textContent = libraryFilter === 'artist' ? 'Mở hồ sơ nghệ sĩ và nhấn Theo dõi để tìm lại ở đây.' : 'Mở một album và nhấn Lưu album để thêm vào thư viện.';
        $('#library-status').textContent = `${cards.length} mục trong thư viện`;
    };
    const renderPlaylist = () => {
        const list = playlistById(selectedPlaylist);
        if (!list) return;
        $('#playlist-page-title').textContent = list.title;
        if (route === 'playlist') document.title = `${list.title} | Sonora`;
        $('#playlist-description').textContent = list.description || 'Những giai điệu do chính bạn lựa chọn.';
        $('#playlist-meta').textContent = `${isOwnedPlaylist(list.id) ? user?.fullName || 'Bạn' : 'Sonora'} · ${list.tracks.length} bài hát · ${Math.ceil(list.tracks.reduce((sum, id) => sum + (findTrack(id)?.duration || 0), 0) / 60)} phút`;
        $('#playlist-cover').src = list.cover || findTrack(list.tracks[0])?.cover || collections[0]?.cover || '/images/placeholder.svg';
        renderTrackRows('#playlist-tracks', list.tracks);
        $('#playlist-empty').hidden = Boolean(list.tracks.length);
        $('[data-action="play-playlist"]').disabled = !list.tracks.length;
        const save = $('[data-action="save-playlist"]');
        save.hidden = isOwnedPlaylist(list.id);
        const saved = library.saved.includes(list.id);
        save.setAttribute('aria-pressed', String(saved));
        save.querySelector('span').textContent = saved ? 'Đã lưu vào thư viện' : 'Lưu vào thư viện';
        playlists.render(list);
    };
    const refreshLibrary = () => {
        const focused = document.activeElement;
        const action = focused?.dataset.action;
        const songId = focused?.dataset.songId;
        renderLiked(); renderLibrary(); renderPlaylist(); renderDetails(); syncControls();
        if (action && !focused.isConnected) {
            const view = views.find((item) => item.classList.contains('is-visible'));
            const controls = [...(view?.querySelectorAll('[data-action]') || [])];
            const replacement = controls.find((item) => item.dataset.action === action && item.dataset.songId === songId) || controls.find((item) => item.dataset.action === action) || view?.querySelector('h1');
            replacement?.focus({ preventScroll: true });
        }
    };
    const playlists = createPlaylistFeature({ repository, getLibrary: () => library,
        setLibrary(value) { library = value; confirmedLibrary = structuredClone(value); },
        getTracks: () => tracks, trackRow, refresh: refreshLibrary, navigate: destination => navigate(destination), showToast,
        requireUser: destination => account.requireUser(destination), isSaving: () => saving, setSaving: value => { saving = value; }, onRendered: syncControls
    });
    const listeningTrackIds = tracks.map(track => track.id);
    const listening = createListeningFeature({ repository: createListeningRepository(runtimeConfig, { storage, trackIds: listeningTrackIds }), getUser: () => user, tracks, trackRow,
        navigate: destination => navigate(destination), search: query => setSearch(query), play: (id, position) => playTrack(id, undefined, position), showToast, onRendered: syncControls });
    const renderHistory = () => listening.render();
    const refreshCatalog = async () => {
        try {
            const next = await repository.getCatalog();
            for (const key of ['tracks','artists','albums','collections']) catalog[key].splice(0,catalog[key].length,...next[key]);
            listeningTrackIds.splice(0,listeningTrackIds.length,...tracks.map(track=>track.id));
            if (user) {
                const viewer = user.id;
                const updated = await repository.getLibrary();
                if (user?.id === viewer) {
                    library = updated; confirmedLibrary = structuredClone(library); libraryReady = true;
                }
            }
            renderGrids(); refreshLibrary(); renderSearch();
        } catch (error) { showToast('Album đã cập nhật. Chưa tải lại được danh mục; làm mới trang để đồng bộ.'); }
    };
    const setSearch = (value) => {
        searchQuery = value;
        $('#search-input').value = value;
        $('#global-search').value = value;
        renderSearch();
    };
    const artistLink = (artistId) => {
        const artist = artists.find((item) => item.id === artistId);
        return artist ? `<a href="#artist/${escapeHtml(artist.id)}" data-view-link="artist/${escapeHtml(artist.id)}">${escapeHtml(artist.name)}</a>` : '';
    };
    const albumCard = (album) => `<a class="entity-card" href="#album/${escapeHtml(album.id)}" data-view-link="album/${escapeHtml(album.id)}"><img src="${escapeHtml(album.cover)}" alt="" loading="lazy"><span><strong>${escapeHtml(album.title)}</strong><small>${escapeHtml(artists.find((item) => item.id === album.artistId)?.name || '')} · ${escapeHtml(album.type || 'Album')}</small></span>${icon('arrow-up-right')}</a>`;
    const artistCard = (artist) => `<a class="entity-card artist-profile-card" href="#artist/${escapeHtml(artist.id)}" data-view-link="artist/${escapeHtml(artist.id)}"><img src="${escapeHtml(artist.cover)}" alt="" loading="lazy"><span><strong>${escapeHtml(artist.name)}</strong><small>Nghệ sĩ</small></span>${icon('arrow-up-right')}</a>`;
    const renderDetails = () => {
        if (route === 'song') {
            const track = findTrack(detailId);
            if (!track) return;
            const album = albums.find((item) => item.id === track.albumId);
            const artist = artists.find((item) => item.id === track.artistId);
            $('#song-title').textContent = track.title;
            $('#song-cover').src = track.cover;
            const albumLink = album ? ` · <a href="#album/${escapeHtml(album.id)}" data-view-link="album/${escapeHtml(album.id)}">${escapeHtml(album.title)}</a>` : '';
            $('#song-byline').innerHTML = `${artistLink(track.artistId)}${albumLink}`;
            $('#song-meta').textContent = album?.year ? `${time(track.duration)} · ${album.year}` : time(track.duration);
            $('#song-actions').innerHTML = `<button class="button button-primary detail-play" type="button" data-action="play" data-song-id="${escapeHtml(track.id)}" aria-label="Phát ${escapeHtml(track.title)}">${icon('play')}</button><button class="button button-outline" type="button" data-action="like" data-song-id="${escapeHtml(track.id)}" aria-label="Thích ${escapeHtml(track.title)}" aria-pressed="false">${icon('heart')}<span>Yêu thích</span></button><button class="button button-outline" type="button" data-action="add-to-playlist" data-song-id="${escapeHtml(track.id)}">${icon('list-plus')}<span>Thêm vào playlist</span></button><button class="button button-outline" type="button" data-action="enqueue" data-song-id="${escapeHtml(track.id)}">${icon('list-end')}<span>Thêm vào hàng đợi</span></button>`;
            $('#song-actions').insertAdjacentHTML('beforeend', `<button class="button button-outline" type="button" data-extra-action="report" data-target-type="SONG" data-target-id="${escapeHtml(track.id)}" data-target-title="${escapeHtml(track.title)}">${icon('flag')}Báo cáo</button>`);
            $('#song-lyrics').textContent = typeof track.lyrics === 'string' && track.lyrics.trim() ? track.lyrics : 'Lời bài hát chưa được cập nhật. Bạn vẫn có thể khám phá những bài khác của nghệ sĩ.';
            $('#song-artist-card').innerHTML = `<a class="entity-card artist-profile-card" href="#artist/${escapeHtml(artist.id)}" data-view-link="artist/${escapeHtml(artist.id)}"><img src="${escapeHtml(artist.cover)}" alt=""><span><small>NGHỆ SĨ</small><strong>${escapeHtml(artist.name)}</strong><small>Xem hồ sơ và các bản phát hành</small></span>${icon('arrow-up-right')}</a>`;
            renderTrackRows('#song-related', tracks.filter((item) => item.id !== track.id).map((item) => item.id));
        }
        if (route === 'artist') {
            const artist = artists.find((item) => item.id === detailId);
            if (!artist) return;
            const artistTracks = tracks.filter((item) => item.artistId === artist.id);
            $('#artist-title').textContent = artist.name;
            $('#artist-banner').style.backgroundImage = `linear-gradient(0deg, #101313, transparent), url("${artist.cover.replace(/["\\\n\r]/g, '')}")`;
            $('#artist-meta').textContent = `${artistTracks.length} bài hát trong danh mục`;
            $('#artist-bio').textContent = artist.bio || 'Giới thiệu về nghệ sĩ đang được cập nhật.';
            renderTrackRows('#artist-tracks', artistTracks.map((item) => item.id));
            $('#artist-albums').innerHTML = albums.filter((item) => item.artistId === artist.id).map(albumCard).join('') || '<p class="section-caption">Chưa có album được cập nhật.</p>';
            const follow = $('[data-action="follow-artist"]');
            const following = library.followedArtists.includes(artist.id);
            follow.textContent = following ? 'Đang theo dõi' : 'Theo dõi';
            follow.setAttribute('aria-pressed', String(following));
            $('[data-action="play-artist"]').disabled = !artistTracks.length;
        }
        if (route === 'album') {
            const album = albums.find((item) => item.id === detailId);
            if (!album) return;
            $('#album-title').textContent = album.title;
            $('#album-cover').src = album.cover;
            $('#album-type').textContent = album.type || 'Album';
            $('#album-byline').innerHTML = artistLink(album.artistId);
            $('#album-meta').textContent = `${album.year ? `${album.year} · ` : ''}${album.tracks.length} bài hát · ${Math.ceil(album.tracks.reduce((sum, id) => sum + findTrack(id).duration, 0) / 60)} phút`;
            renderTrackRows('#album-tracks', album.tracks);
            $('#album-empty').hidden = Boolean(album.tracks.length);
            $('#album-more').innerHTML = albums.filter((item) => item.id !== album.id).slice(0, 3).map(albumCard).join('');
            const saved = library.savedAlbums.includes(album.id);
            const albumActions = $('[data-view="album"] .detail-actions');
            albumActions.querySelector('[data-extra-action="report"]')?.remove();
            albumActions.insertAdjacentHTML('beforeend', `<button class="button button-outline" type="button" data-extra-action="report" data-target-type="ALBUM" data-target-id="${escapeHtml(album.id)}" data-target-title="${escapeHtml(album.title)}">Báo cáo album</button>`);
            $('[data-action="save-album"]').textContent = saved ? 'Đã lưu album' : 'Lưu album';
            $('[data-action="save-album"]').setAttribute('aria-pressed', String(saved));
            $('[data-action="play-album"]').disabled = !album.tracks.length;
        }
    };
    const renderQueue = () => {
        const { entries, index } = queue.snapshot();
        const focused = document.activeElement;
        const focusKey = focused?.dataset.queueKey;
        const focusAction = focused?.dataset.action;
        $('#queue-items').innerHTML = entries.map((entry, position) => {
            const track = findTrack(entry.trackId);
            return `<li class="queue-row ${position === index ? 'is-current' : ''}"><button class="queue-track" type="button" data-action="queue-select" data-position="${position}" data-queue-key="${entry.key}" ${position === index ? 'aria-current="true"' : ''}><img src="${escapeHtml(track.cover)}" alt=""><span><strong>${escapeHtml(track.title)}</strong><small>${escapeHtml(track.artist)}${position === index ? ' · Đã chọn' : ''}</small></span></button><div class="queue-row-actions"><button class="icon-button" type="button" data-action="queue-up" data-position="${position}" data-queue-key="${entry.key}" aria-label="Đưa ${escapeHtml(track.title)} lên trên" ${position === 0 ? 'disabled' : ''}>${icon('arrow-up')}</button><button class="icon-button" type="button" data-action="queue-down" data-position="${position}" data-queue-key="${entry.key}" aria-label="Đưa ${escapeHtml(track.title)} xuống dưới" ${position === entries.length - 1 ? 'disabled' : ''}>${icon('arrow-down')}</button><button class="icon-button" type="button" data-action="queue-remove" data-position="${position}" data-queue-key="${entry.key}" aria-label="Xóa ${escapeHtml(track.title)} khỏi hàng đợi" ${position === index ? 'disabled' : ''}>${icon('x')}</button></div></li>`;
        }).join('');
        $('#queue-count').textContent = `${entries.length} bài hát`;
        $('#queue-empty').hidden = Boolean(entries.length);
        if (focusKey && !focused.isConnected) {
            const replacement = [...$('#queue-items').querySelectorAll('button:not(:disabled)')].find((button) => button.dataset.queueKey === focusKey && button.dataset.action === focusAction) || $('#queue-items button:not(:disabled)') || $('#expanded-player [data-action="close-modal"]');
            replacement?.focus({ preventScroll: true });
        }
    };
    const renderExpandedPlayer = () => {
        const track = findTrack(currentId);
        $('#expanded-cover').hidden = !track;
        $('#expanded-title').textContent = track?.title || 'Chọn một bài bạn thích';
        $('#expanded-artist').textContent = track?.artist || 'Âm nhạc luôn ở đây';
        $('#expanded-status').textContent = $('#playback-status').textContent;
        if (track) $('#expanded-cover').src = track.cover;
        const albumLink = track?.albumId ? `<a href="#album/${escapeHtml(track.albumId)}" data-view-link="album/${escapeHtml(track.albumId)}">Album</a>` : '';
        $('#expanded-links').innerHTML = track ? `<a href="#song/${escapeHtml(track.id)}" data-view-link="song/${escapeHtml(track.id)}">Chi tiết bài hát</a><a href="#artist/${escapeHtml(track.artistId)}" data-view-link="artist/${escapeHtml(track.artistId)}">Nghệ sĩ</a>${albumLink}` : '<a href="#search" data-view-link="search">Tìm bài hát</a>';
        const { entries, index, shuffle, repeat } = queue.snapshot();
        $$('[data-action="toggle-play"]').forEach((button) => { button.disabled = !entries.length; });
        $$('[data-action="previous"]').forEach((button) => { button.disabled = !entries.length || (index <= 0 && repeat !== 'all'); });
        $$('[data-action="next"]').forEach((button) => { button.disabled = !entries.length || (index === entries.length - 1 && repeat !== 'all' && !(shuffle && entries.length > 1)); });
        $('[data-action="shuffle"]').setAttribute('aria-pressed', String(shuffle));
        const repeatControl = $('[data-action="repeat"]');
        repeatControl.setAttribute('aria-pressed', String(repeat !== 'off'));
        repeatControl.setAttribute('aria-label', `Lặp lại: ${repeat === 'one' ? 'một bài' : repeat === 'all' ? 'tất cả' : 'tắt'}`);
        repeatControl.innerHTML = icon(repeat === 'one' ? 'repeat-1' : 'repeat');
        $('#expanded-progress').disabled = $('#playback-progress').disabled;
        $('#expanded-progress').value = $('#playback-progress').value;
        $('#expanded-elapsed').textContent = $('#now-elapsed').textContent;
        $('#expanded-duration').textContent = $('#now-duration').textContent;
        renderQueue();
    };
    document.addEventListener('close', (event) => { event.target.querySelector?.('[data-dialog-error]')?.remove(); }, true);
    const closeDialogs = () => $$('dialog[open]').forEach((dialog) => dialog.close());
    const setView = (focus = true) => {
        let parts;
        try { parts = location.hash.slice(1).split('/').map(decodeURIComponent); } catch { parts = ['not-found']; }
        if (parts.length === 1 && parts[0] === 'account') {
            if (!sessionVerified) return;
            const destination = user ? account.destination('profile') : 'login';
            history.replaceState(history.state, '', `#${destination}`);
            parts = destination.split('/');
        }
        const [name = 'home', id] = parts;
        if (name === 'admin' || name.startsWith('admin-') || name === 'moderation-cases') {
            const destination = name === 'moderation-cases' ? `admin/${id === 'appeals' ? 'appeals' : 'reports'}` : parts.map(encodeURIComponent).join('/');
            location.assign(`/admin/#${destination}`);
            return;
        }
        if (['library', 'liked', 'history', 'subscription', 'checkout', 'payment-result'].includes(name) && !account.requireUser(`${name}${id ? `/${id}` : ''}`)) return;
        let target = views.find((view) => view.dataset.view === (name || 'home')) || $('[data-view="not-found"]');
        detailId = id || '';
        const detailExists = name === 'song' ? Boolean(findTrack(id)) : name === 'artist' ? artists.some((item) => item.id === id) : name === 'album' ? albums.some((item) => item.id === id) : name === 'playlist' ? Boolean(playlistById(id || 'night')) : true;
        if (!detailExists || parts.length > 2) target = $('[data-view="not-found"]');
        route = target.dataset.view;
        if (route === 'playlist') {
            selectedPlaylist = playlistById(id) ? id : 'night';
            renderPlaylist();
        }
        renderDetails();
        views.forEach((view) => { const visible = view === target; view.classList.toggle('is-visible', visible); view.hidden = !visible; });
        $$('[data-view-link]').forEach((link) => {
            const destination = link.dataset.viewLink;
            const isLibrary = ['library', 'playlist', 'liked'].includes(route) && destination === 'library';
            const active = destination === route || isLibrary;
            link.classList.toggle('is-active', active);
            if (destination === route) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
        closeSidebar();
        closeDialogs();
        document.title = `${target.querySelector('h1')?.textContent || 'Sonora'} | Sonora`;
        window.scrollTo({ top: 0, behavior: 'instant' });
        if (focus) {
            const heading = focusSearchOnRoute && route === 'search' ? $('#search-input') : target.querySelector('h1');
            heading?.setAttribute('tabindex', '-1');
            if (heading?.tagName === 'INPUT') heading.removeAttribute('tabindex');
            heading?.focus({ preventScroll: true });
            focusSearchOnRoute = false;
        }
        syncControls();
        premium.enter(route, id || '');
        account.enter(route);
        studio.enter(route, id || '');
        playlists.enter(route, id || '');
        additionalFeatures.forEach(feature => feature.enter(route, id || ''));
        if (route === 'artist' && runtimeConfig.mode === 'api' && runtimeConfig.apiContract === 'spring') {
            const grid = $('#artist-tracks');
            grid?.parentElement?.querySelector('[data-pinned-song]')?.remove();
            extensionStudioRepository.getPinnedSong(detailId).then(song => {
                if (!song || route !== 'artist' || detailId !== id || !grid) return;
                const track = findTrack(String(song.id));
                if (!track) return;
                grid.insertAdjacentHTML('beforebegin', `<p data-pinned-song><a class="text-link" href="#song/${escapeHtml(track.id)}" data-view-link="song/${escapeHtml(track.id)}">Bài ghim · ${escapeHtml(track.title)}</a></p>`);
            }).catch(() => { /* The artist's public songs remain visible. */ });
        }
        if (route === 'history') renderHistory();
    };
    const navigate = (destination) => {
        if (!studio.beforeNavigate(destination) || !releases.beforeNavigate(destination)) return;
        if (location.hash === `#${destination}`) setView();
        else location.hash = destination;
    };
    let pendingSeek = null;
    const playTrack = async (id, nextQueue, startAt = null) => {
        const track = findTrack(id);
        if (!track) return;
        const version = ++sourceVersion;
        if (startAt !== null) pendingSeek = { id, seconds: startAt };
        if (nextQueue?.length) queue.set(nextQueue, id);
        else if (queue.current() !== id) {
            let position = queue.snapshot().entries.findIndex((item) => item.trackId === id);
            if (position < 0) { queue.append(id); position = queue.snapshot().entries.length - 1; }
            queue.select(position);
        }
        const changed = currentId !== id;
        playbackError = '';
        if (changed) {
            if (pendingSeek?.id !== id) pendingSeek = null;
            if (currentId && audio.getAttribute('src') && audio.dataset.playedTrackId === currentId) listening.progress(currentId, audio.currentTime, true);
            audio.pause(); audio.removeAttribute('src'); audio.load();
            currentId = id;
            $('#now-title').textContent = track.title;
            $('#now-artist').textContent = track.artist;
            $('#now-cover').src = track.cover;
            $('#now-elapsed').textContent = '00:00';
            $('#now-duration').textContent = time(track.duration);
            $('#playback-progress').value = 0;
        }
        if (!audio.getAttribute('src')) {
            loadingSource = true; $('#playback-progress').disabled = true; syncControls();
            try {
                const url = await repository.getStreamUrl(id);
                if (version !== sourceVersion) return;
                loadingSource = false;
                if (url) audio.src = url;
            } catch (error) {
                if (version === sourceVersion) { loadingSource = false; playbackError = 'Chưa tải được âm thanh. Nhấn phát để thử lại.'; syncControls(); showToast(error.message); }
                return;
            }
        }
        loadingSource = false;
        $('#playback-progress').disabled = !audio.getAttribute('src');
        if (!audio.getAttribute('src')) {
            syncControls(); showToast(`Đã chọn “${track.title}”. Bài hát chưa có tệp âm thanh.`); return;
        }
        try {
            if (pendingSeek?.id === id && audio.readyState >= 1 && Number.isFinite(audio.duration)) { audio.currentTime = Math.min(pendingSeek.seconds, Math.max(0, audio.duration - 1)); pendingSeek = null; }
            if (startAt === null && !changed && !audio.paused) audio.pause();
            else await audio.play();
        } catch {
            if (version === sourceVersion) { playbackError = 'Chưa phát được âm thanh'; showToast('Chưa phát được bài hát. Vui lòng thử lại.'); }
        }
        if (version === sourceVersion) syncControls();
    };
    const stepTrack = (step, ended = false) => {
        const nextId = step < 0 ? queue.previous() : queue.next({ ended });
        if (nextId) {
            if (ended && nextId === currentId) audio.currentTime = 0;
            playTrack(nextId);
        } else { audio.pause(); syncControls(); }
    };
    const toggleLike = async (id) => {
        if (!account.requireUser(location.hash.slice(1) || 'home')) return;
        if (!findTrack(id)) return;
        const liked = library.likes.includes(id);
        library.likes = liked ? library.likes.filter((entry) => entry !== id) : [...library.likes, id];
        const stored = await persist();
        refreshLibrary();
        if (stored) {
            undoLike = { id, wasLiked: liked };
            showToast(liked ? 'Đã bỏ khỏi bài hát đã thích.' : 'Đã thêm vào bài hát đã thích.', true);
        }
    };
    const openCreate = (retainTrack = false) => {
        if (!account.requireUser('library')) return;
        if (!libraryReady) { showToast('Chưa tải được thư viện. Tải lại dữ liệu trước khi tạo playlist.'); return; }
        const limit = premium.playlistLimit();
        if (limit !== null && library.playlists.length >= limit) { closeSidebar(); closeDialogs(); $('#playlist-quota-modal').showModal(); return; }
        if (!retainTrack) pendingTrack = null;
        playlistRequestId = crypto.randomUUID();
        closeDialogs();
        $('#playlist-form').reset();
        $('#playlist-error').hidden = true;
        $('#playlist-name').removeAttribute('aria-invalid');
        $('#demo-modal').showModal();
        $('#playlist-name').focus();
    };
    const addTrack = async (list) => {
        if (!pendingTrack || !findTrack(pendingTrack)) return;
        const added = !list.tracks.includes(pendingTrack);
        if (added) {
            saving = true;
            try { library = await repository.updatePlaylist(list.id, { ...list, tracks: [...list.tracks, pendingTrack] }, library); confirmedLibrary = structuredClone(library); }
            catch (error) { showToast(error.message); return; } finally { saving = false; }
        }
        refreshLibrary();
        closeDialogs();
        pendingTrack = null;
        showToast(added ? `Đã thêm vào “${list.title}”.` : 'Bài hát đã có trong playlist này.');
    };
    document.addEventListener('click', async (event) => {
        const link = event.target.closest('[data-view-link]');
        if (link) { if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return; event.preventDefault(); navigate(link.dataset.viewLink); return; }
        const filter = event.target.closest('[data-library-filter]');
        if (filter) {
            libraryFilter = filter.dataset.libraryFilter;
            $$('[data-library-filter]').forEach((button) => {
                const active = button === filter;
                button.classList.toggle('is-active', active);
                button.setAttribute('aria-pressed', String(active));
            });
            renderLibrary(); icons(); return;
        }
        const button = event.target.closest('[data-action]');
        if (!button || button.disabled) return;
        const action = button.dataset.action;
        const id = button.dataset.songId;
        if (['like','like-current','undo-like','save-playlist','save-album','follow-artist','choose-playlist','add-to-playlist'].includes(action) && !account.requireUser(location.hash.slice(1) || 'home')) return;
        if (saving && ['like', 'like-current', 'undo-like', 'save-playlist', 'save-album', 'follow-artist', 'choose-playlist', 'open-modal'].includes(action)) { showToast('Đang lưu thay đổi, chờ một chút nhé.'); return; }
        if (action === 'play') {
            const container = button.closest('.song-list, [data-track-grid]');
            const ids = container ? [...new Set([...container.querySelectorAll('[data-song-id]')].map((node) => node.dataset.songId))] : tracks.map((track) => track.id);
            playTrack(id, ids);
        }
        if (action === 'toggle-play') { const idToPlay = currentId || queue.snapshot().entries[0]?.trackId; if (idToPlay) playTrack(idToPlay); else showToast('Chọn một bài hát để bắt đầu.'); }
        if (action === 'open-player') { $('#expanded-player').showModal(); syncControls(); }
        if (action === 'enqueue' && findTrack(id)) { queue.append(id); syncControls(); $('#queue-announcement').textContent = `Đã thêm ${findTrack(id).title} vào hàng đợi.`; showToast('Đã thêm vào hàng đợi.'); }
        if (action === 'queue-select') { const nextId = queue.select(Number(button.dataset.position)); if (nextId) playTrack(nextId); }
        if (['queue-up', 'queue-down', 'queue-remove'].includes(action)) {
            const position = Number(button.dataset.position);
            if (action === 'queue-remove') queue.remove(position);
            else queue.move(position, position + (action === 'queue-up' ? -1 : 1));
            syncControls(); $('#queue-announcement').textContent = 'Đã cập nhật hàng đợi.';
        }
        if (action === 'shuffle') { queue.toggleShuffle(); syncControls(); }
        if (action === 'repeat') { queue.cycleRepeat(); syncControls(); }
        if (action === 'play-artist') { const ids = tracks.filter((track) => track.artistId === detailId).map((track) => track.id); if (ids.length) playTrack(ids[0], ids); }
        if (action === 'play-album') { const album = albums.find((item) => item.id === detailId); if (album?.tracks.length) playTrack(album.tracks[0], album.tracks); }
        if (action === 'follow-artist' && artists.some((item) => item.id === detailId)) {
            library.followedArtists = library.followedArtists.includes(detailId) ? library.followedArtists.filter((id) => id !== detailId) : [...library.followedArtists, detailId];
            await persist(); refreshLibrary();
        }
        if (action === 'save-album' && albums.some((item) => item.id === detailId)) {
            library.savedAlbums = library.savedAlbums.includes(detailId) ? library.savedAlbums.filter((id) => id !== detailId) : [...library.savedAlbums, detailId];
            await persist(); refreshLibrary();
        }
        if (action === 'previous') stepTrack(-1);
        if (action === 'next') stepTrack(1);
        if (action === 'like') await toggleLike(id);
        if (action === 'like-current') await toggleLike(currentId);
        if (action === 'undo-like' && undoLike) {
            const previous = undoLike;
            library.likes = library.likes.filter((entry) => entry !== previous.id);
            if (previous.wasLiked) library.likes.push(previous.id);
            undoLike = null;
            const stored = await persist(); refreshLibrary();
            if (stored) showToast('Đã hoàn tác thay đổi.');
            const returnTarget = $$('[data-view].is-visible [data-action="like"]').find((control) => control.dataset.songId === previous.id);
            returnTarget?.focus({ preventScroll: true });
        }
        if (action === 'clear-search') { setSearch(''); $('#search-input').focus(); }
        if (action === 'open-modal') openCreate(Boolean(button.closest('#add-to-playlist-modal')));
        if (action === 'account') { closeSidebar(); $('#account-modal').showModal(); }
        if (action === 'play-playlist') { const list = playlistById(selectedPlaylist); if (list?.tracks.length) playTrack(list.tracks[0], [...list.tracks]); }
        if (action === 'save-playlist') {
            library.saved = library.saved.includes(selectedPlaylist) ? library.saved.filter((entry) => entry !== selectedPlaylist) : [...library.saved, selectedPlaylist];
            await persist(); refreshLibrary();
        }
        if (action === 'add-to-playlist') {
            pendingTrack = id;
            $('#playlist-choices').innerHTML = library.playlists.length ? library.playlists.map((list) => `<button class="playlist-choice" type="button" data-action="choose-playlist" data-playlist-id="${escapeHtml(list.id)}">${icon('list-music')}<span>${escapeHtml(list.title)}<small>${list.tracks.length} bài hát</small></span>${icon('plus')}</button>`).join('') : '<p class="modal-description">Tạo playlist đầu tiên để lưu bài hát này.</p>';
            $('#add-to-playlist-modal').showModal(); icons();
        }
        if (action === 'choose-playlist') { const list = library.playlists.find((entry) => entry.id === button.dataset.playlistId); if (list) await addTrack(list); }
    });
    $('#playlist-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!account.requireUser('library')) return;
        if (saving) return;
        if (!libraryReady) { showToast('Chưa tải được thư viện. Tải lại dữ liệu trước khi tạo playlist.'); return; }
        const limit = premium.playlistLimit();
        if (limit !== null && library.playlists.length >= limit) { closeDialogs(); $('#playlist-quota-modal').showModal(); return; }
        const input = $('#playlist-name');
        const title = input.value.trim();
        if (!title || title.length > 80) {
            $('#playlist-error').textContent = !title ? 'Nhập tên để tạo playlist của bạn.' : 'Tên playlist tối đa 80 ký tự.';
            $('#playlist-error').hidden = false;
            input.setAttribute('aria-invalid', 'true'); input.focus(); return;
        }
        saving = true;
        let createdId;
        try {
            const created = await repository.createPlaylist({ title, tracks: pendingTrack ? [pendingTrack] : [], requestId: playlistRequestId }, library);
            library = created.library; confirmedLibrary = structuredClone(library); createdId = created.playlistId;
        } catch (error) {
            $('#playlist-error').textContent = error.message || 'Chưa tạo được playlist. Vui lòng thử lại.';
            $('#playlist-error').hidden = false;
            input.focus();
            return;
        } finally { saving = false; }
        pendingTrack = null;
        refreshLibrary(); closeDialogs();
        libraryFilter = 'all';
        $$('[data-library-filter]').forEach((button) => { const active = button.dataset.libraryFilter === 'all'; button.classList.toggle('is-active', active); button.setAttribute('aria-pressed', String(active)); });
        renderLibrary(); navigate(`playlist/${createdId}`);
        showToast(`Đã tạo playlist “${title}”.`);
    });
    $('#playlist-name').addEventListener('input', () => { $('#playlist-error').hidden = true; $('#playlist-name').removeAttribute('aria-invalid'); });
    $('#search-input').addEventListener('input', (event) => setSearch(event.target.value));
    $('[data-global-search]').addEventListener('submit', (event) => { event.preventDefault(); setSearch($('#global-search').value); listening.rememberSearch(searchQuery); navigate('search'); });
    $('#search-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); listening.rememberSearch(searchQuery); } });
    document.addEventListener('keydown', (event) => {
        if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.target.closest('input, textarea, select, [contenteditable="true"]') && !$('dialog[open]')) {
            event.preventDefault(); focusSearchOnRoute = true; navigate('search');
        }
    });
    audio.volume = 0.7;
    $$('#playback-volume, #expanded-volume').forEach((input) => input.addEventListener('input', (event) => { audio.volume = Number(event.target.value) / 100; $$('#playback-volume, #expanded-volume').forEach((control) => { control.value = event.target.value; }); }));
    $$('#playback-progress, #expanded-progress').forEach((input) => input.addEventListener('input', (event) => { if (Number.isFinite(audio.duration)) audio.currentTime = audio.duration * Number(event.target.value) / 100; }));
    audio.addEventListener('timeupdate', () => {
        $('#now-elapsed').textContent = time(audio.currentTime);
        if (Number.isFinite(audio.duration) && audio.duration > 0) $('#playback-progress').value = audio.currentTime / audio.duration * 100;
        $('#expanded-progress').value = $('#playback-progress').value;
        $('#expanded-elapsed').textContent = $('#now-elapsed').textContent;
        if (currentId && !audio.paused) listening.progress(currentId, audio.currentTime);
    });
    audio.addEventListener('loadedmetadata', () => { if (Number.isFinite(audio.duration)) { $('#now-duration').textContent = time(audio.duration); if (pendingSeek?.id === currentId) { audio.currentTime = Math.min(pendingSeek.seconds, Math.max(0, audio.duration - 1)); pendingSeek = null; } } $('#expanded-duration').textContent = $('#now-duration').textContent; });
    audio.addEventListener('play', () => { audio.dataset.playedTrackId = currentId || ''; syncControls(); if (currentId) listening.record(currentId, audio.currentTime); });
    audio.addEventListener('pause', () => { syncControls(); if (currentId && audio.getAttribute('src') && audio.dataset.playedTrackId === currentId) listening.progress(currentId, audio.currentTime, true); });
    audio.addEventListener('ended', () => { if (currentId) listening.progress(currentId, 0, true); if (listeningSettings.autoplay) stepTrack(1, true); else syncControls(); });
    audio.addEventListener('error', () => { $('#playback-progress').disabled = true; playbackError = 'Không tải được âm thanh'; audio.removeAttribute('src'); syncControls(); showToast('Không tải được âm thanh. Nhấn phát để thử lại.'); });
    window.addEventListener('hashchange', () => setView());
    window.addEventListener('storage', (event) => { if (event.key === 'sonora.library.v1') showToast('Thư viện đã thay đổi ở tab khác. Tải lại trang để cập nhật.'); });
    const returnParams = new URLSearchParams(location.search);
    const returnedOrder = returnParams.get('orderRef') || returnParams.get('orderId');
    if (/^[a-zA-Z0-9_-]{1,100}$/.test(returnedOrder || '') && (!location.hash || location.hash === '#payment-result')) {
        history.replaceState(null, '', `${location.pathname}#payment-result/${returnedOrder}`);
    }
    renderGrids(); renderSearch(); refreshLibrary(); setView(false);
    $('.profile-guest').hidden = !sessionVerified || Boolean(user);
    const recommendations = document.createElement('section');
    recommendations.className = 'section-block';
    recommendations.hidden = true;
    $('[data-view="home"] .welcome-row')?.after(recommendations);
    if (user && runtimeConfig.apiContract === 'spring' && runtimeConfig.mode === 'api') {
        const viewer = user.id;
        repository.recommendations().then(ids => {
            if (user?.id !== viewer) return;
            const suggested = ids.map(findTrack).filter(Boolean);
            if (!suggested.length) return;
            recommendations.innerHTML = `<div class="section-heading"><h2>Gợi ý cho bạn</h2></div><div class="song-list">${suggested.map(trackRow).join('')}</div>`;
            recommendations.hidden = false;
            icons();
            syncControls();
        }).catch(() => { /* The public catalog remains available. */ });
    }
    invalidateSession = () => {
        if (!user) return;
        account.setReturn(route);
        user = null; sourceVersion++; audio.pause(); audio.removeAttribute('src');
        library = { likes: [], saved: [], savedAlbums: [], followedArtists: [], playlists: [] };
        confirmedLibrary = structuredClone(library); libraryReady = false;
        recommendations.hidden = true; recommendations.replaceChildren();
        updateProfile(null); listening.reset(); closeDialogs(); studio.enter('login'); premium.enter('login');
        additionalFeatures.forEach(feature => feature.invalidate());
        $$('[data-studio-content], [data-account-content="profile"], [data-account-content="settings"], [data-premium-content]').forEach(node => { node.innerHTML = ''; });
        location.hash = 'login'; showToast('Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.');
    };
    if (user) { premium.init(); accountRepository.getSettings().then(applySettings).catch(() => {}); }
    listening.init();
    onboarding.init();
    if (bootErrors.length) {
        $('#app-status').hidden = false;
        $('#app-status').innerHTML = '<h2>Một số dữ liệu chưa tải được</h2><p></p><button class="button button-outline" type="button">Tải lại dữ liệu</button>';
        $('#app-status p').textContent = [...new Set(bootErrors)].join(' ');
        $('#app-status button').addEventListener('click', () => location.reload());
    } else $('#app-status').hidden = true;
})().catch((error) => {
    console.error('Sonora initialization failed:', error);
    document.body.classList.add('app-unavailable');
    document.querySelectorAll('.main-nav, .player-bar, .bottom-nav, .topbar-search, .avatar-button, .profile-mini, .profile-guest').forEach((node) => { node.inert = true; });
    const status = document.querySelector('#app-status');
    if (!status) return;
    status.hidden = false;
    status.innerHTML = '<h2>Chưa mở được không gian âm nhạc</h2><p></p><button class="button button-primary" type="button">Thử lại</button>';
    status.querySelector('p').textContent = error.message || 'Vui lòng thử lại sau.';
    status.querySelector('button').addEventListener('click', () => location.reload());
    window.lucide?.createIcons();
});
