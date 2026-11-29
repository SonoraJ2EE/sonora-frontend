// Demo fixtures only. API adapters return the same normalized DTOs.
const image = (id) => `https://images.unsplash.com/${id}?w=700&q=80&auto=format&fit=crop`;
const seeds = [
    ['pho-dem', 'Phố đêm', 'ngot', 'Ngọt', 248, 'photo-1493225457124-a3eb161ffa5f'],
    ['mot-ngay', 'Một ngày', 'vstra', 'VSTRA', 222, 'photo-1516280440614-37939bbacd81'],
    ['va-em', 'Và em', 'thinh-suy', 'Thịnh Suy', 237, 'photo-1506157786151-b8491531f063'],
    ['sau-con-mua', 'Sau cơn mưa', 'chillies', 'Chillies', 206, 'photo-1492684223066-81342ee5ff30']
];
export const demoCatalog = {
    artists: seeds.map(([, , id, name, , photo]) => ({ id, name, cover: image(photo), bio: `Khám phá âm nhạc của ${name}, những bài hát và tuyển tập tại Sonora. Hồ sơ này đang dùng nội dung minh họa.` })),
    albums: seeds.map(([songId, , artistId, name, , photo]) => ({ id: `collection-${artistId}`, title: `Tuyển tập ${name}`, artistId, cover: image(photo), year: null, type: 'Tuyển tập minh họa', tracks: [songId] })),
    tracks: seeds.map(([id, title, artistId, , duration, photo]) => ({ id, title, artistId, albumId: `collection-${artistId}`, duration, cover: image(photo), audioUrl: null, lyrics: null })),
    collections: [
        { id: 'night', title: 'Đêm nay nghe gì?', description: 'Một khoảng yên giữa những ngày vội vã.', tracks: ['pho-dem', 'mot-ngay', 'va-em'], cover: image('photo-1514525253161-7a46d19cd819') },
        { id: 'indie', title: 'Indie Việt', description: 'Gần gũi, tự do và đầy cảm xúc.', tracks: ['va-em', 'sau-con-mua', 'pho-dem'], cover: image('photo-1524368535928-5b5e00ddc76b') },
        { id: 'focus', title: 'Một chút tập trung', description: 'Để âm nhạc giữ nhịp cho bạn.', tracks: ['mot-ngay', 'pho-dem'], cover: image('photo-1521337581100-8ca9a73a5f79') }
    ]
};
