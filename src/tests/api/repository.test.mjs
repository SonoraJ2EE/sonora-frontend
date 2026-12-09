import test from 'node:test';
import assert from 'node:assert/strict';
import { demoCatalog } from '../../features/music/api/demo-catalog.js';
import { createSonoraRepository, normalizeCatalog, normalizeLibrary, safeMediaUrl } from '../../shared/api/sonora-repository.js';
import { createHttpClient } from '../../shared/api/http-client.js';
import { createAlbumRepository } from '../../features/artist/api/album-repository.js';
const memoryStorage = () => { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }; };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
test('Spring album cover retries reuse the release and its public catalog prefers the album artwork', async () => {
    const releases = '/api/artists/me/releases';
    const ownCover = releases + '/8/cover';
    const publicCover = '/api/artists/1/releases/8/cover';
    const release = {id: 8, userId: 1, title: 'Album', kind: 'EP', createdAt: '2026-01-01T00:00:00Z'};
    const song = {id: 3, uploaderId: 1, title: 'Track', status: 'ACTIVE', coverUrl: '/api/songs/3/cover'};
    const cover = new File(['cover bytes'], 'cover.png', {type: 'image/png'});
    const config = {mode: 'api', apiContract: 'spring', csrfToken: 'fixture-csrf', userId: '1'};
    let creates = 0;
    let uploads = 0;
    const albums = createAlbumRepository(config, {fetcher: async (url, {method, headers, body}) => {
        assert.equal(headers['X-CSRF-TOKEN'], 'fixture-csrf');
        if (url === releases && method === 'POST') {
            creates++;
            return json(release, 201);
        }
        if (url === releases + '/8' && method === 'PUT') return json(release);
        if (url === releases + '/8/songs') {
            assert.deepEqual(JSON.parse(body), {songIds: [3]});
            return json({release, songs: [song]});
        }
        assert.equal(url, ownCover);
        assert.equal(method, 'PUT');
        assert.ok(body instanceof FormData);
        assert.equal(body.get('cover').name, 'cover.png');
        assert.equal(await body.get('cover').text(), 'cover bytes');
        return ++uploads === 1 ? json({}, 503) : json({release, songs: [song], coverUrl: ownCover});
    }});
    const draft = {title: 'Album', description: '', kind: 'EP', trackIds: ['3'], version: 0};
    const options = {cover, requestId: 'cover-retry'};
    await assert.rejects(albums.save(draft, options), /Chưa lưu được ảnh bìa/);
    assert.equal((await albums.save(draft, options)).coverUrl, ownCover);
    assert.equal(creates, 1);
    const routes = {
        '/api/songs': [song],
        '/api/artists/1': {stageName: 'Artist'},
        '/api/artists/1/releases?page=0&size=50': [{release, songs: [song], coverUrl: publicCover}]
    };
    const listener = createSonoraRepository(config, {fetcher: async url => json(routes[url])});
    const catalog = await listener.getCatalog();
    assert.equal(catalog.albums[0].cover, publicCover);
    assert.equal(catalog.tracks[0].cover, song.coverUrl);
});
test('Spring song DTOs support singles and same-origin playback', async () => {
    const routes = {
        '/api/songs': [{id: 3, uploaderId: 1, title: 'Single', audioUrl: '/api/songs/3/stream', durationSeconds: 42}],
        '/api/artists/1': {stageName: 'Artist'},
        '/api/artists/1/releases?page=0&size=50': [],
        '/api/favorites': [{songId: 3}],
        '/api/me/library/engagement': {savedAlbums: [], followedArtists: []},
        '/api/playlists': [{id: 4, name: 'Playlist'}],
        '/api/playlists/4/songs': [{songId: 3}]
    };
    const repository = createSonoraRepository({mode: 'api', apiContract: 'spring'}, {
        fetcher: async url => {
            assert.ok(Object.hasOwn(routes, url), url);
            return json(routes[url]);
        }
    });
    const catalog = await repository.getCatalog();
    assert.equal(catalog.tracks[0].artist, 'Artist');
    assert.equal(catalog.tracks[0].albumId, '');
    assert.equal(await repository.getStreamUrl('3'), '/api/songs/3/stream');
    const library = await repository.getLibrary();
    assert.deepEqual(library.likes, ['3']);
    assert.deepEqual(library.playlists[0].tracks, ['3']);
});
test('Spring playlist retries reuse a playlist created before an add-song failure', async () => {
    let creates = 0;
    let additions = 0;
    const repository = createSonoraRepository({mode: 'api', apiContract: 'spring'}, {
        fetcher: async (url, {method, body}) => {
            if (url === '/api/songs') return json([{id: 3, uploaderId: 1, title: 'Single'}]);
            if (url === '/api/artists/1') return json({stageName: 'Artist'});
            if (url.startsWith('/api/artists/1/releases?')) return json([]);
            if (url === '/api/playlists' && method === 'POST') {
                creates++;
                assert.deepEqual(JSON.parse(body), {name: 'New playlist'});
                return json({id: 4, name: 'New playlist'}, 201);
            }
            if (url === '/api/playlists/4/songs') return json([]);
            assert.equal(url, '/api/playlists/4/songs/3');
            assert.equal(method, 'POST');
            additions++;
            return additions === 1 ? json({}, 503) : json({songId: 3}, 201);
        }
    });
    await repository.getCatalog();
    const draft = {title: 'New playlist', tracks: ['3'], requestId: 'valid-id'};
    const library = {playlists: []};
    await assert.rejects(repository.createPlaylist(draft, library), /Đã tạo playlist/);
    const result = await repository.createPlaylist(draft, library);
    assert.equal(creates, 1);
    assert.equal(result.playlistId, '4');
    assert.deepEqual(result.library.playlists[0].tracks, ['3']);
});
test('Spring reads and updates followed artists and saved albums through the signed-in library', async () => {
    const path = '/api/me/library/engagement';
    const state = {followedArtists: [], savedAlbums: []};
    const writes = [];
    const routes = {
        '/api/songs': [{id: 3, uploaderId: 1, title: 'Track'}],
        '/api/artists/1': {stageName: 'Artist'},
        '/api/artists/1/releases?page=0&size=50': [{release: {id: 2, userId: 1, title: 'Album'}, songs: [{id: 3}]}],
        '/api/favorites': [],
        '/api/playlists': []
    };
    const connect = () => createSonoraRepository({mode: 'api', apiContract: 'spring', csrfToken: 'fixture-csrf'}, {
        fetcher: async (url, {method, headers}) => {
            if (url === path) return json(state);
            if (Object.hasOwn(routes, url)) return json(routes[url]);
            assert.ok([path + '/albums/2', path + '/artists/1'].includes(url));
            assert.equal(headers['X-CSRF-TOKEN'], 'fixture-csrf');
            writes.push([method, url]);
            if (url.endsWith('/albums/2')) state.savedAlbums = method === 'PUT' ? [2] : [];
            else state.followedArtists = method === 'PUT' ? [1] : [];
            return new Response(null, {status: 204});
        }
    });
    const first = connect();
    await first.getCatalog();
    const empty = await first.getLibrary();
    await first.saveLibrary({...empty, followedArtists: ['1'], savedAlbums: ['2']}, empty);
    const second = connect();
    await second.getCatalog();
    const saved = await second.getLibrary();
    assert.deepEqual(saved.followedArtists, ['1']);
    assert.deepEqual(saved.savedAlbums, ['2']);
    assert.deepEqual(await second.saveLibrary(empty, saved), empty);
    assert.deepEqual(writes, [
        ['PUT', path + '/albums/2'], ['PUT', path + '/artists/1'],
        ['DELETE', path + '/albums/2'], ['DELETE', path + '/artists/1']
    ]);
});
test('catalog validates relationships, rejects duplicate IDs and isolates fixtures', () => {
    const catalog = normalizeCatalog(demoCatalog);
    assert.equal(catalog.tracks[0].artist, 'Ngọt');
    catalog.tracks[0].title = 'changed';
    assert.equal(demoCatalog.tracks[0].title, 'Phố đêm');
    const broken = structuredClone(demoCatalog); broken.tracks[0].artistId = 'missing';
    assert.throws(() => normalizeCatalog(broken), /nghệ sĩ/);
    const duplicate = structuredClone(demoCatalog); duplicate.tracks.push(duplicate.tracks[0]);
    assert.throws(() => normalizeCatalog(duplicate), /trùng mã/);
});
test('normalization supports backend numeric IDs and drops unsafe media URLs', () => {
    assert.equal(safeMediaUrl('javascript:alert(1)'), null);
    assert.equal(safeMediaUrl('//foreign.example/audio'), null);
    assert.equal(safeMediaUrl('/api/songs/1/audio'), '/api/songs/1/audio');
    const catalog = normalizeCatalog({ artists: [{ id: 1, name: 'A' }], albums: [{ id: 2, title: 'B', artistId: 1, tracks: [3] }], tracks: [{ id: 3, title: 'C', artistId: 1, albumId: 2, duration: 12, audioUrl: 'javascript:no' }], collections: [] });
    assert.equal(catalog.tracks[0].id, '3'); assert.equal(catalog.tracks[0].audioUrl, null);
});
test('library migrates v1 data, filters stale references and preserves escaped titles as data', () => {
    const library = normalizeLibrary({ likes: ['pho-dem', 'deleted', 'pho-dem'], saved: ['indie'], playlists: [{ id: 'user-test', title: '<img src=x>', tracks: ['pho-dem', 'deleted'] }, { id: 'user-test', title: 'duplicate', tracks: [] }] }, normalizeCatalog(demoCatalog));
    assert.deepEqual(library.likes, ['pho-dem']); assert.deepEqual(library.savedAlbums, []);
    assert.equal(library.playlists.length, 1); assert.equal(library.playlists[0].title, '<img src=x>');
    assert.deepEqual(library.playlists[0].tracks, ['pho-dem']);
});
test('demo library persists likes, follows, albums and playlists across repository instances', async () => {
    const storage = memoryStorage(); const repository = createSonoraRepository({}, { storage });
    await repository.getCatalog(); const library = await repository.getLibrary();
    library.followedArtists.push('ngot'); library.savedAlbums.push('collection-ngot'); library.playlists.push({ id: 'user-one', title: 'Buổi tối', tracks: ['pho-dem'] });
    await repository.saveLibrary(library);
    const next = createSonoraRepository({}, { storage }); await next.getCatalog();
    const restored = await next.getLibrary(); assert.deepEqual(restored.followedArtists, ['ngot']); assert.equal(restored.playlists[0].title, 'Buổi tối'); assert.deepEqual(restored.savedAlbums, ['collection-ngot']);
    assert.equal(await next.getStreamUrl('pho-dem'), null);
});
test('corrupt storage still allows browsing, blocked writes reject', async () => {
    const repository = createSonoraRepository({}, { storage: { getItem: () => '{bad', setItem: () => { throw new Error('blocked'); } } });
    await repository.getCatalog(); const library = await repository.getLibrary(); assert.ok(library.likes.length);
    await assert.rejects(repository.saveLibrary(library));
});
test('API mode calls declared endpoints, sends CSRF and never writes demo storage', async () => {
    const calls = [];
    const fetcher = async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith('/catalog')) return json(demoCatalog);
        if (url.endsWith('/stream-url')) return json({ url: '/audio/one.mp3' });
        if (options.method === 'PUT') { const flags = JSON.parse(options.body); assert.equal(Object.hasOwn(flags, 'playlists'), false); return json({ ...flags, playlists: [] }); }
        return json({ likes: [], saved: [], playlists: [] });
    };
    const repository = createSonoraRepository({ mode: 'api', apiBase: '/api/v1', csrfToken: 'test-token' }, { fetcher, storage: { setItem() { assert.fail('API mode must not save locally'); } } });
    await repository.getCatalog(); const library = await repository.getLibrary(); library.likes.push('pho-dem'); await repository.saveLibrary(library);
    assert.equal(calls[2].url, '/api/v1/me/library'); assert.equal(calls[2].options.headers['X-CSRF-TOKEN'], 'test-token'); assert.equal(calls[2].options.credentials, 'same-origin');
    assert.equal(await repository.getStreamUrl('pho-dem'), '/audio/one.mp3');
});
test('HTTP authentication errors and HTML redirects are not silently replaced by sample data', async () => {
    const unauthorized = createSonoraRepository({ mode: 'api' }, { fetcher: async () => json({}, 401) });
    await assert.rejects(unauthorized.getCatalog(), (error) => error.status === 401);
    const html = createHttpClient({ fetcher: async () => new Response('<html>Login</html>', { headers: { 'content-type': 'text/html' } }) });
    await assert.rejects(html('/catalog'), /không hợp lệ/);
});
test('HTTP timeout aborts the request and returns a recoverable message', async () => {
    const client = createHttpClient({ timeout: 5, fetcher: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))) });
    await assert.rejects(client('/catalog'), /quá lâu/);
});
test('empty catalog is valid and stale library entries disappear', async () => {
    const repository = createSonoraRepository({ mode: 'api' }, { fetcher: async (url) => json(url.endsWith('/catalog') ? { tracks: [], albums: [], artists: [], collections: [] } : { likes: ['old'], playlists: [], saved: [] }) });
    assert.equal((await repository.getCatalog()).tracks.length, 0);
    assert.deepEqual((await repository.getLibrary()).likes, []);
});
test('API save rejection remains a rejection, with no successful local fallback', async () => {
    const repository = createSonoraRepository({ mode: 'api' }, { fetcher: async (url) => url.endsWith('/catalog') ? json(demoCatalog) : json({}, 403), storage: memoryStorage() });
    await repository.getCatalog();
    await assert.rejects(repository.saveLibrary({ likes: [], saved: [], playlists: [] }), (error) => error.status === 403);
});
test('unsafe stream URL and invalid artist labels are rejected', async () => {
    const repository = createSonoraRepository({ mode: 'api' }, { fetcher: async (url) => json(url.endsWith('/catalog') ? demoCatalog : { url: 'javascript:bad' }) });
    await repository.getCatalog(); await assert.rejects(repository.getStreamUrl('pho-dem'), /không hợp lệ/);
    const broken = structuredClone(demoCatalog); delete broken.artists[0].name; broken.artists[0].title = 'not a name';
    assert.throws(() => normalizeCatalog(broken));
});
test('creating a playlist uses the canonical server ID, not a demo UUID', async () => {
    const calls = [];
    const repository = createSonoraRepository({ mode: 'api' }, { fetcher: async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith('/catalog')) return json(demoCatalog);
        if (url.endsWith('/me/playlists')) return json({ id: 42, title: 'Đêm', tracks: ['pho-dem'] }, 201);
        return json({ likes: [], saved: [], playlists: [] });
    } });
    await repository.getCatalog(); const before = await repository.getLibrary();
    const created = await repository.createPlaylist({ title: 'Đêm', tracks: ['pho-dem'] }, before);
    assert.equal(created.playlistId, '42'); assert.equal(created.library.playlists[0].id, '42');
    assert.equal(calls.at(-1).options.method, 'POST'); assert.equal(before.playlists.length, 0);
});
test('failed playlist creation rejects without modifying the existing library', async () => {
    const repository = createSonoraRepository({ mode: 'api' }, { fetcher: async (url) => url.endsWith('/catalog') ? json(demoCatalog) : json({}, 403) });
    await repository.getCatalog(); const before = { likes: [], saved: [], playlists: [] };
    await assert.rejects(repository.createPlaylist({ title: 'Đêm', tracks: [] }, before));
    assert.equal(before.playlists.length, 0);
});
test('malformed API library responses do not silently erase a real library', async () => {
    const repository = createSonoraRepository({ mode: 'api' }, { fetcher: async (url) => json(url.endsWith('/catalog') ? demoCatalog : { unexpected: true }) });
    await repository.getCatalog(); await assert.rejects(repository.getLibrary(), /thư viện không hợp lệ/);
});
