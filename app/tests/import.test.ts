import { describe, expect, it } from 'vitest';
import { classifyFile, groupFiles, parseBeatsJson, songKey } from '../src/library/import';

describe('classifyFile', () => {
  it('recognises tab formats', () => {
    for (const name of ['Song.gp', 'Song.gp5', 'Song.gpx', 'Song.musicxml', 'Song.mid', 'Song.alphatex']) {
      expect(classifyFile(name)).toEqual({ role: 'tab' });
    }
  });

  it('treats plain audio as a mix', () => {
    expect(classifyFile('Mi canción.mp3')).toEqual({ role: 'mix' });
    expect(classifyFile('Track.FLAC')).toEqual({ role: 'mix' });
  });

  it('detects stems from keywords in several positions', () => {
    expect(classifyFile('Song (Guitar).wav')).toEqual({ role: 'stem', stem: 'guitar' });
    expect(classifyFile('Song_vocals.mp3')).toEqual({ role: 'stem', stem: 'vocals' });
    expect(classifyFile('Song - Batería.mp3')).toEqual({ role: 'stem', stem: 'drums' });
    expect(classifyFile('Song [bass].ogg')).toEqual({ role: 'stem', stem: 'bass' });
    expect(classifyFile('guitar.wav')).toEqual({ role: 'stem', stem: 'guitar' });
    expect(classifyFile('Track (Piano).m4a')).toEqual({ role: 'stem', stem: 'piano' });
  });

  it('maps "other" keywords, including Spanish phrases', () => {
    expect(classifyFile('Song (Instrumental).mp3')).toEqual({ role: 'stem', stem: 'other' });
    expect(classifyFile('Song_no_guitar.mp3')).toEqual({ role: 'stem', stem: 'other' });
    expect(classifyFile('Canción sin guitarra.mp3')).toEqual({ role: 'stem', stem: 'other' });
  });

  it('recognises beats files', () => {
    expect(classifyFile('beats.json')).toBe('beats');
    expect(classifyFile('Song.beats.json')).toBe('beats');
  });

  it('returns null for unsupported files', () => {
    expect(classifyFile('notes.txt')).toBeNull();
    expect(classifyFile('image.png')).toBeNull();
  });
});

describe('songKey', () => {
  it('groups loose files by cleaned base name', () => {
    expect(songKey('Song (Guitar).wav')).toBe('song');
    expect(songKey('Song (Vocals).wav')).toBe('song');
    expect(songKey('Song.gp')).toBe('song');
  });

  it('groups files in a subfolder by their parent folder path', () => {
    expect(songKey('Rock/Song/Song (Guitar).wav')).toBe('rock/song');
    expect(songKey('Rock/Song/Song.gp')).toBe('rock/song');
    expect(songKey('Canciones/Rock/Song/guitar.wav')).toBe('canciones/rock/song');
  });

  it('groups a folder with only stems under the folder name', () => {
    expect(songKey('Song/guitar.wav')).toBe('song');
    expect(songKey('Song/beats.json')).toBe('song');
  });
});

describe('groupFiles', () => {
  it('groups loose files into one song and skips unsupported files', () => {
    const groups = groupFiles([
      { name: 'Song.gp', path: 'Song.gp' },
      { name: 'Song (Guitar).wav', path: 'Song (Guitar).wav' },
      { name: 'notes.txt', path: 'notes.txt' },
      { name: 'Song (Vocals).wav', path: 'Song (Vocals).wav' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toEqual({
      key: 'song',
      title: 'Song',
      folder: 'General',
      items: [
        { index: 0, role: 'tab', stem: undefined },
        { index: 1, role: 'stem', stem: 'guitar' },
        { index: 3, role: 'stem', stem: 'vocals' },
      ],
    });
  });

  it('uses the folder for title and the top-level folder for the folder label', () => {
    const groups = groupFiles([
      { name: 'Song.gp', path: 'Canciones/Rock/Song/Song.gp' },
      { name: 'guitar.wav', path: 'Canciones/Rock/Song/guitar.wav' },
      { name: 'beats.json', path: 'Canciones/Rock/Song/beats.json' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].key).toBe('canciones/rock/song');
    expect(groups[0].title).toBe('Song');
    expect(groups[0].folder).toBe('Canciones');
    expect(groups[0].beatsIndex).toBe(2);
    expect(groups[0].items.map((i) => i.index)).toEqual([0, 1]);
  });

  it('keeps separate songs apart', () => {
    const groups = groupFiles([
      { name: 'Alpha.gp', path: 'Alpha.gp' },
      { name: 'Beta.gp', path: 'Beta.gp' },
    ]);
    expect(groups.map((g) => g.title)).toEqual(['Alpha', 'Beta']);
  });
});

describe('parseBeatsJson', () => {
  it('reads the object format with time and downbeat', () => {
    const parsed = parseBeatsJson(
      JSON.stringify({
        bpm: 120,
        beats: [
          { time: 0.5, downbeat: true },
          { time: 1.0, downbeat: false },
        ],
      }),
    );
    expect(parsed).toEqual({
      bpm: 120,
      beats: [
        { time: 0.5, downbeat: true },
        { time: 1.0, downbeat: false },
      ],
    });
  });

  it('reads the list format and marks downbeats', () => {
    const parsed = parseBeatsJson(JSON.stringify({ beats: [1.5, 0.5, 1.0], downbeats: [0.5] }));
    expect(parsed).toEqual({
      bpm: null,
      beats: [
        { time: 0.5, downbeat: true },
        { time: 1.0, downbeat: false },
        { time: 1.5, downbeat: false },
      ],
    });
  });

  it('returns null for invalid input', () => {
    expect(parseBeatsJson('not json')).toBeNull();
    expect(parseBeatsJson('[1, 2]')).toBeNull();
    expect(parseBeatsJson(JSON.stringify({ bpm: 100 }))).toBeNull();
    expect(parseBeatsJson(JSON.stringify({ beats: ['x'] }))).toBeNull();
  });
});

describe('mix marker grouping', () => {
  it('groups "Song (mix).wav" from preparar_cancion.py with "Song.gp"', () => {
    expect(songKey('Mi Cancion (mix).wav')).toBe(songKey('Mi Cancion.gp'));
    expect(songKey('Mi Cancion (Guitar).wav')).toBe(songKey('Mi Cancion.gp'));
  });
});
