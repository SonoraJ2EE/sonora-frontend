(() => {
    'use strict';

    const player = document.querySelector('#player-bar');
    if (!player) return;

    const progress = player.querySelector('#player-progress');
    const toggle = player.querySelector('[data-player-action="toggle"]');
    const title = player.querySelector('#player-title');
    const artist = player.querySelector('#player-artist');
    let playing = false;

    const setPlaying = (nextState) => {
        playing = nextState;
        toggle?.classList.toggle('is-playing', playing);
        if (toggle) {
            toggle.setAttribute('aria-label', playing ? 'Tạm dừng nhạc' : 'Phát nhạc');
            toggle.innerHTML = `<i data-lucide="${playing ? 'pause' : 'play'}"></i>`;
            window.lucide?.createIcons();
        }
    };

    document.addEventListener('click', (event) => {
        const control = event.target.closest('[data-player-action="play"]');
        if (!control) return;
        const row = control.closest('.song-row');
        const songTitle = row?.querySelector('.song-info strong')?.textContent || 'Phố đêm';
        const songArtist = row?.querySelector('.song-info small')?.textContent || 'Ngọt';
        if (title) title.textContent = songTitle;
        if (artist) artist.textContent = songArtist;
        setPlaying(true);
    });

    toggle?.addEventListener('click', () => setPlaying(!playing));
    progress?.addEventListener('input', () => {
        const current = player.querySelector('#player-current');
        if (current) current.textContent = `00:${String(Math.round(progress.value * 2.48)).padStart(2, '0')}`;
    });
})();
