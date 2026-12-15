import { expect, test } from 'bun:test';
import { albumLine } from './cards';
import { albumsOf, type Track } from './spotify';

const track = (id: string, width = 640): Track => ({
    album: { id, name: `album ${id}`, artists: [{ name: 'A' }, { name: 'B' }], images: [{ url: `${id}-64`, width: 64 }, { url: `${id}-big`, width }] },
});

test('albums ranked by tracks in the list, then by best rank', () => {
    const albums = albumsOf([track('x'), track('y'), track('z'), track('y'), track('x'), track('y')], 2);
    expect(albums.map((a) => [a.name, a.plays])).toEqual([['album y', 3], ['album x', 2]]);
    expect(albums[0]).toEqual({ name: 'album y', artist: 'A, B', plays: 3, image: 'y-big' });
});

test('no images gives a null cover', () => {
    expect(albumsOf([{ album: { id: 'n', name: 'n', artists: [], images: [] } }], 12)[0]!.image).toBeNull();
});

test('album lines are cut to width', () => {
    const a = { name: 'Noita', artist: 'Korpiklaani', plays: 1, image: null };
    expect(albumLine(a, 31)).toEqual(['Noita', ' · Korpiklaani']);
    expect(albumLine(a, 12)).toEqual(['Noita', ' · Korp…']);
    expect(albumLine({ ...a, name: 'x'.repeat(40) }, 31)[0]).toHaveLength(31);
});
