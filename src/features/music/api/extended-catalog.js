// Demo metadata mirrors the public catalog lifecycle; it never fabricates uploaded audio.
export function extendedCatalog(base,state) {
    const result=structuredClone(base);if(!state?.users||!Array.isArray(state.submissions))return result;
    const songs=state.submissions.filter(song=>song.status==='ACTIVE'&&state.users.some(user=>user.id===song.uploaderId&&!user.locked));
    const releases=(state.extensions?.albums||[]).filter(album=>album.status==='PUBLISHED'&&state.users.some(user=>user.id===album.ownerId&&!user.locked));
    for(const ownerId of new Set(songs.map(song=>song.uploaderId))){const user=state.users.find(user=>user.id===ownerId);result.artists.push({id:`studio-${ownerId}`,name:user.fullName,cover:user.avatarUrl||'/images/placeholder.svg',bio:user.bio||'',userId:ownerId});}
    for(const album of releases){result.albums.push({id:album.id,title:album.title,artistId:`studio-${album.ownerId}`,cover:album.coverUrl||'/images/placeholder.svg',year:new Date(album.publishedAt).getFullYear(),type:'Album',tracks:album.trackIds.filter(key=>songs.some(song=>song.id===key))});}
    // Even a release whose songs are currently blocked needs a valid artist reference.
    for(const release of releases){if(!result.artists.some(artist=>artist.id===`studio-${release.ownerId}`)){const user=state.users.find(user=>user.id===release.ownerId);result.artists.push({id:`studio-${release.ownerId}`,name:user.fullName,cover:user.avatarUrl||'/images/placeholder.svg',bio:user.bio||'',userId:user.id});}}
    for(const song of songs){let album=result.albums.find(item=>releases.some(release=>release.id===item.id)&&item.tracks.includes(song.id));if(!album){album={id:`single-${song.id}`,title:song.title,artistId:`studio-${song.uploaderId}`,cover:song.coverUrl||'/images/placeholder.svg',year:null,type:'Đĩa đơn',tracks:[song.id]};result.albums.push(album);}result.tracks.push({id:song.id,title:song.title,artistId:`studio-${song.uploaderId}`,albumId:album.id,duration:Number.isFinite(song.durationSeconds)?song.durationSeconds:0,cover:album.cover||'/images/placeholder.svg',audioUrl:song.audioUrl||null,lyrics:song.lyrics||null,genre:song.genre||''});}
    return result;
}
