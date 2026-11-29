export function createPlayQueue(initial = [], random = Math.random) {
    let serial = 0;
    let entries = initial.map((trackId) => ({ key: ++serial, trackId }));
    let index = -1;
    let repeat = 'off';
    let shuffle = false;
    const current = () => entries[index]?.trackId || null;
    return {
        snapshot: () => ({ entries: entries.map((item) => ({ ...item })), index, repeat, shuffle }),
        current,
        set(ids, selected) { entries = ids.map((trackId) => ({ key: ++serial, trackId })); index = entries.findIndex((item) => item.trackId === selected); },
        select(position) { if (!Number.isInteger(position) || position < 0 || position >= entries.length) return null; index = position; return current(); },
        next({ ended = false } = {}) {
            if (!entries.length) return null;
            if (index < 0) { index = 0; return current(); }
            if (ended && repeat === 'one') return current();
            if (shuffle && entries.length > 1) { const candidates = entries.map((_, i) => i).filter((i) => i !== index); index = candidates[Math.floor(random() * candidates.length)]; return current(); }
            if (index < entries.length - 1) { index += 1; return current(); }
            if (repeat === 'all') { index = 0; return current(); }
            return null;
        },
        previous() { if (index > 0) { index -= 1; return current(); } if (repeat === 'all' && entries.length) { index = entries.length - 1; return current(); } return null; },
        append(trackId) { entries.push({ key: ++serial, trackId }); },
        move(from, to) {
            if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= entries.length || to >= entries.length) return;
            const activeKey = entries[index]?.key;
            const [item] = entries.splice(from, 1); entries.splice(to, 0, item);
            index = entries.findIndex((entry) => entry.key === activeKey);
        },
        remove(position) {
            if (!Number.isInteger(position) || position < 0 || position >= entries.length || position === index) return;
            const activeKey = entries[index]?.key; entries.splice(position, 1);
            index = entries.findIndex((entry) => entry.key === activeKey);
        },
        toggleShuffle() { shuffle = !shuffle; return shuffle; },
        cycleRepeat() { repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off'; return repeat; }
    };
}
