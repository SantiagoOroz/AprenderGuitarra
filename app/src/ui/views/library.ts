import { difficultyPill, el, type AppContext, type ViewHandle } from '../shared';
import { parseCifra } from '../../library/cifra';
import { easyDiffers, easyVersion, songDifficulty, type Difficulty } from '../../library/difficulty';
import type { SongFileRole, SongRecord, StemKind } from '../../core/contracts';
import {
  deleteSong,
  getSong,
  listSongs,
  requestPersistentStorage,
  saveSong,
  storageEstimate,
} from '../../db';
import { classifyFile, importFiles, parseBeatsJson } from '../../library/import';
import { capoLabel } from '../../library/cifra';
import { difficultyKey, withManualRating } from '../../library/difficultyOverride';
import {
  bookmarkletHref,
  cifraClubSearchUrl,
  cifraVersionData,
  importCifra,
  isCifraClubUrl,
  type CifraImportInput,
  type CifraVersionData,
} from '../../library/cifraImport';
import { BUILTIN_CIFRAS, type BuiltinCifra } from '../../library/builtin/cifras';

/** localStorage key for the chosen sort order of the song list. */
const SORT_KEY = 'aprender-guitarra.orden-biblioteca';

/** Easy and original difficulty of a built-in song (parsed once). */
interface BuiltinLevel {
  easy: Difficulty;
  original: Difficulty;
  capo: number;
  tuningName: string;
  /** False when the easy version is the same sheet as the original. */
  hasEasy: boolean;
}
const builtinLevels = new Map<string, BuiltinLevel>();
function builtinLevel(b: BuiltinCifra): BuiltinLevel {
  let out = builtinLevels.get(b.id);
  if (!out) {
    const original = parseCifra(b.text, { title: b.title, artist: b.artist });
    const easy = easyVersion(original);
    out = {
      easy: easy.difficulty,
      hasEasy: easyDiffers(original, easy),
      original: songDifficulty(original),
      capo: original.capo,
      tuningName: original.tuningName,
    };
    builtinLevels.set(b.id, out);
  }
  return out;
}

/** The difficulty of a built-in song as shown: the user's rating wins over the estimate. */
function shownBuiltinEasy(b: BuiltinCifra): Difficulty {
  return withManualRating(b.id, builtinLevel(b).easy);
}

/** Easiest first: easy version, then original version. */
function sortBuiltins(list: readonly BuiltinCifra[]): BuiltinCifra[] {
  return [...list].sort((a, b) => {
    const la = builtinLevel(a);
    const lb = builtinLevel(b);
    return shownBuiltinEasy(a).score - shownBuiltinEasy(b).score || la.original.score - lb.original.score;
  });
}

/** "Muy fácil · original: Difícil" as pills; capo and tuning only when the song needs them. */
function builtinDifficultyNode(b: BuiltinCifra): HTMLElement {
  const { original, capo, tuningName, hasEasy } = builtinLevel(b);
  const nodes: (HTMLElement | string)[] = [difficultyPill(shownBuiltinEasy(b))];
  if (hasEasy) nodes.push(el('span', { className: 'muted small', text: ' · original: ' }), difficultyPill(original));
  if (capo > 0) nodes.push(el('span', { className: 'capo-tag', text: ` ${capoLabel(capo)}` }));
  if (tuningName !== 'Estándar') nodes.push(el('span', { className: 'capo-tag', text: ` ${tuningName}` }));
  return el('span', { className: 'builtin-diff' }, nodes);
}

/** Cached per song object: the list re-renders often. */
const versionCache = new WeakMap<SongRecord, CifraVersionData>();
function versionOf(song: SongRecord): CifraVersionData | null {
  if (!song.cifra) return null;
  let data = versionCache.get(song);
  if (!data) {
    data = cifraVersionData(song.cifra);
    versionCache.set(song, data);
  }
  return data;
}

function loadSortChoice(): 'titulo' | 'facil' {
  try {
    return window.localStorage.getItem(SORT_KEY) === 'facil' ? 'facil' : 'titulo';
  } catch {
    return 'titulo';
  }
}

function saveSortChoice(value: 'titulo' | 'facil'): void {
  try {
    window.localStorage.setItem(SORT_KEY, value);
  } catch {
    // Storage blocked or full: the choice simply is not kept.
  }
}

/** Lowercase, without accents, for matching search text. */
function norm(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function builtinInput(b: BuiltinCifra): CifraImportInput {
  return { raw: b.text, title: b.title, artist: b.artist, url: b.url, builtinId: b.id };
}

const ACCEPT =
  '.gp,.gp3,.gp4,.gp5,.gpx,.gp7,.gp8,.musicxml,.xml,.mxl,.mid,.midi,.atex,.alphatex,.mp3,.wav,.ogg,.flac,.m4a,.aac,.opus,.json';

const ROLE_LABELS: Record<SongFileRole, string> = {
  tab: 'Tablatura',
  mix: 'Audio completo',
  stem: 'Pista separada',
};

const STEM_LABELS: Record<StemKind, string> = {
  guitar: 'Guitarra',
  vocals: 'Voz',
  drums: 'Batería',
  bass: 'Bajo',
  piano: 'Piano / teclas',
  other: 'Resto (sin guitarra)',
};

const STEM_KINDS = Object.keys(STEM_LABELS) as StemKind[];

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('es');
}

function button(text: string, onClick: () => void, className?: string): HTMLButtonElement {
  const btn = el('button', { text, className, attrs: { type: 'button' } });
  btn.addEventListener('click', onClick);
  return btn;
}

function selectOf<T extends string>(
  options: readonly T[],
  value: T,
  labels: Record<T, string>,
  onChange: (value: T) => void,
  ariaLabel: string,
): HTMLSelectElement {
  const sel = el(
    'select',
    { attrs: { 'aria-label': ariaLabel } },
    options.map((o) => el('option', { text: labels[o], attrs: { value: o } })),
  );
  sel.value = value;
  sel.addEventListener('change', () => onChange(sel.value as T));
  return sel;
}

/** Makes a File report its path inside a dropped folder, like a folder-picker file does. */
function setRelativePath(file: File, path: string): File {
  Object.defineProperty(file, 'webkitRelativePath', { value: path, configurable: true });
  return file;
}

/** Collects the files below a dropped entry, with paths relative to the drop. */
async function walkEntry(entry: FileSystemEntry, prefix: string, out: File[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject),
    );
    out.push(setRelativePath(file, prefix + entry.name));
    return;
  }
  if (!entry.isDirectory) return;
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) break;
    for (const child of batch) await walkEntry(child, `${prefix}${entry.name}/`, out);
  }
}

/** Biblioteca view: import, search, edit and delete songs. */
export function mountLibrary(root: HTMLElement, app: AppContext): ViewHandle {
  let songs: SongRecord[] = [];
  let query = '';
  let persistAsked = false;
  /** Folder names the user collapsed; kept across re-renders. */
  const closedFolders = new Set<string>();

  const status = el('p', { className: 'small muted', attrs: { role: 'status' } });
  const fileInput = el('input', {
    attrs: { type: 'file', multiple: '', accept: ACCEPT, hidden: '', 'aria-label': 'Importar archivos' },
  });
  const folderInput = el('input', {
    attrs: {
      type: 'file',
      multiple: '',
      webkitdirectory: '',
      directory: '',
      hidden: '',
      'aria-label': 'Importar carpeta',
    },
  });
  const dropZone = el('div', {
    className: 'drop-zone',
    text: 'Arrastra aquí canciones o carpetas',
  });
  const search = el('input', {
    className: 'library-search',
    attrs: { type: 'search', placeholder: 'Buscar por título o artista', 'aria-label': 'Buscar canciones' },
  });
  const list = el('div', { className: 'library-list' });
  let sortMode: 'titulo' | 'facil' = loadSortChoice();
  const sortSelect = el(
    'select',
    { attrs: { 'aria-label': 'Ordenar canciones' } },
    [
      el('option', { text: 'Título', attrs: { value: 'titulo' } }),
      el('option', { text: 'Más fáciles primero', attrs: { value: 'facil' } }),
    ],
  );
  sortSelect.value = sortMode;
  sortSelect.addEventListener('change', () => {
    sortMode = sortSelect.value === 'facil' ? 'facil' : 'titulo';
    saveSortChoice(sortMode);
    renderList();
  });
  const sortLabel = el('label', { className: 'sort-field' }, [el('span', { text: 'Ordenar: ' }), sortSelect]);
  const footer = el('p', { className: 'small muted' });
  const dialog = el('dialog', { className: 'song-dialog' });

  function setStatus(text: string, isError = false): void {
    status.textContent = text;
    status.className = isError ? 'error' : 'small muted';
  }

  async function runImport(files: File[]): Promise<void> {
    if (files.length === 0) return;
    setStatus(`Importando ${files.length} archivo(s)…`);
    try {
      if (!persistAsked) {
        persistAsked = true;
        void requestPersistentStorage();
      }
      const ids = await importFiles(files);
      setStatus(
        ids.length > 0
          ? `Listo: ${ids.length} canción(es) añadida(s) o actualizada(s).`
          : 'No se reconoció ningún archivo. Revisa los formatos aceptados.',
      );
      await refresh();
    } catch (err) {
      setStatus(`Error al importar: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  // Dropping: capture the entries synchronously, the DataTransfer is gone after the event.
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('over');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('over'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('over');
    const dt = e.dataTransfer;
    if (!dt) return;
    const fallback = Array.from(dt.files);
    const entries = Array.from(dt.items).map((item) =>
      typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null,
    );
    void (async () => {
      setStatus('Leyendo archivos…');
      const files: File[] = [];
      let usedEntries = false;
      for (const entry of entries) {
        if (!entry) continue;
        usedEntries = true;
        await walkEntry(entry, '', files);
      }
      await runImport(usedEntries ? files : fallback);
    })();
  });

  fileInput.addEventListener('change', () => {
    const picked = Array.from(fileInput.files ?? []);
    fileInput.value = '';
    void runImport(picked);
  });
  folderInput.addEventListener('change', () => {
    const picked = Array.from(folderInput.files ?? []);
    folderInput.value = '';
    void runImport(picked);
  });
  search.addEventListener('input', () => {
    query = search.value;
    renderList();
  });

  function songRow(song: SongRecord): HTMLElement {
    const badges: string[] = [];
    if (song.files.some((f) => f.role === 'tab')) badges.push('Tablatura');
    if (song.files.some((f) => f.role === 'mix')) badges.push('Audio');
    const stems = song.files.filter((f) => f.role === 'stem').length;
    if (stems > 0) badges.push(stems === 1 ? '1 pista separada' : `${stems} pistas separadas`);
    if (song.bpm !== null) badges.push(`${Math.round(song.bpm)} BPM`);
    let levelNode: HTMLElement | null = null;
    if (song.cifra) {
      const data = versionOf(song);
      badges.push(song.cifra.builtinId ? 'Incluida' : 'Cifra Club');
      if (data && data.parsed.capo > 0) badges.push(capoLabel(data.parsed.capo));
      if (song.cifra.tuningName !== 'Estándar') badges.push(song.cifra.tuningName);
      if (data) {
        const key = difficultyKey(song);
        levelNode = el('div', { className: 'song-level' }, [difficultyPill(withManualRating(key, data.difficulty))]);
        if (data.version === 'original' && data.hasEasy) {
          levelNode.append(el('span', { className: 'muted small', text: ` fácil: ${data.easyDifficulty.rating}/10` }));
        }
      }
    }

    const practice = button('Practicar', () => {
      if (song.id !== undefined) app.navigate('practica', { songId: song.id });
    }, 'primary');
    const edit = button('Editar', () => openEditor(song));
    const remove = button('Borrar', () => void removeSong(song), 'danger');

    return el('div', { className: 'song-row' }, [
      el('div', { className: 'song-info' }, [
        el('div', {}, [
          el('strong', { text: song.title }),
          ...(song.artist ? [el('span', { className: 'muted', text: ` · ${song.artist}` })] : []),
        ]),
        el(
          'div',
          { className: 'badges' },
          badges.map((b) => el('span', { className: 'badge', text: b })),
        ),
        ...(levelNode ? [levelNode] : []),
        el('div', {
          className: 'muted small',
          text: song.lastPlayedAt !== null ? `Último uso: ${formatDate(song.lastPlayedAt)}` : 'Sin practicar todavía',
        }),
      ]),
      el('div', { className: 'song-actions' }, [practice, edit, remove]),
    ]);
  }

  function emptyState(): HTMLElement {
    return el('div', { className: 'panel' }, [
      el('p', { text: 'Todavía no hay canciones.' }),
      el('p', {
        className: 'muted',
        text: 'Para empezar, importa una tablatura Guitar Pro (.gp, .gpx…) para ver la partitura, un audio (.mp3, .wav…) para escucharlo, o ambos a la vez.',
      }),
      el('p', {
        className: 'muted',
        text: 'Para que se agrupen, deben tener el mismo nombre, por ejemplo "Mi canción.gp" y "Mi canción.mp3".',
      }),
    ]);
  }

  function renderList(): void {
    list.replaceChildren();
    if (songs.length === 0) {
      list.append(emptyState());
      return;
    }
    const q = query.trim().toLowerCase();
    const shown = q
      ? songs.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(q))
      : songs;
    if (shown.length === 0) {
      list.append(el('p', { className: 'muted', text: 'No hay canciones que coincidan con la búsqueda.' }));
      return;
    }

    const byFolder = new Map<string, SongRecord[]>();
    for (const song of shown) {
      const folder = song.folder || 'General';
      const bucket = byFolder.get(folder);
      if (bucket) bucket.push(song);
      else byFolder.set(folder, [song]);
    }
    const folders = [...byFolder].sort(([a], [b]) => a.localeCompare(b, 'es'));
    for (const [folder, items] of folders) {
      items.sort((a, b) => {
        if (sortMode === 'facil') {
          const da = versionOf(a)?.difficulty;
          const db = versionOf(b)?.difficulty;
          const sa = da ? withManualRating(difficultyKey(a), da).score : Number.POSITIVE_INFINITY;
          const sb = db ? withManualRating(difficultyKey(b), db).score : Number.POSITIVE_INFINITY;
          if (sa !== sb) return sa - sb;
        }
        return a.title.localeCompare(b.title, 'es');
      });
      const details = el('details', { className: 'folder' });
      details.open = !closedFolders.has(folder);
      details.addEventListener('toggle', () => {
        if (details.open) closedFolders.delete(folder);
        else closedFolders.add(folder);
      });
      details.append(el('summary', { text: `${folder} (${items.length})` }));
      for (const song of items) details.append(songRow(song));
      list.append(details);
    }
  }

  async function removeSong(song: SongRecord): Promise<void> {
    if (song.id === undefined) return;
    const ok = window.confirm(
      `¿Borrar "${song.title}"? Se borrarán también sus intentos y grabaciones. No se puede deshacer.`,
    );
    if (!ok) return;
    try {
      await deleteSong(song.id);
      setStatus(`"${song.title}" borrada.`);
      await refresh();
    } catch (err) {
      setStatus(`No se pudo borrar: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  function openEditor(song: SongRecord): void {
    // Working copy: changes are saved only when the user presses "Guardar".
    const draft: SongRecord = {
      ...song,
      files: song.files.map((f) => ({ ...f })),
      syncPoints: song.syncPoints.slice(),
      stemVolumes: { ...song.stemVolumes },
    };
    const dialogMsg = el('p', { className: 'small muted', attrs: { role: 'status' } });
    const titleIn = el('input', { attrs: { type: 'text', required: '', 'aria-label': 'Título' } });
    titleIn.value = draft.title;
    const artistIn = el('input', { attrs: { type: 'text', 'aria-label': 'Artista' } });
    artistIn.value = draft.artist;
    const folderIn = el('input', { attrs: { type: 'text', list: 'lib-folder-options', 'aria-label': 'Carpeta' } });
    folderIn.value = draft.folder;
    const knownFolders = [...new Set(songs.map((s) => s.folder))].sort((a, b) => a.localeCompare(b, 'es'));
    const datalist = el(
      'datalist',
      { attrs: { id: 'lib-folder-options' } },
      knownFolders.map((f) => el('option', { attrs: { value: f } })),
    );

    const filesBox = el('div', { className: 'dialog-files' });
    const beatsBox = el('div', { className: 'small' });

    function renderFiles(): void {
      filesBox.replaceChildren();
      if (draft.files.length === 0) {
        filesBox.append(el('p', { className: 'muted small', text: 'Esta canción no tiene archivos.' }));
      }
      draft.files.forEach((f, i) => {
        const roleSel = selectOf<SongFileRole>(
          ['tab', 'mix', 'stem'],
          f.role,
          ROLE_LABELS,
          (role) => {
            f.role = role;
            if (role === 'stem') f.stem ??= 'guitar';
            else delete f.stem;
            renderFiles();
          },
          `Tipo de ${f.name}`,
        );
        const children: HTMLElement[] = [
          el('span', { className: 'file-name', text: f.name }),
          roleSel,
        ];
        if (f.role === 'stem') {
          children.push(
            selectOf<StemKind>(
              STEM_KINDS,
              f.stem ?? 'guitar',
              STEM_LABELS,
              (stem) => {
                f.stem = stem;
              },
              `Instrumento de ${f.name}`,
            ),
          );
        }
        children.push(
          button(
            'Quitar',
            () => {
              draft.files.splice(i, 1);
              renderFiles();
            },
            'danger',
          ),
        );
        filesBox.append(el('div', { className: 'dialog-file-row' }, children));
      });

      beatsBox.replaceChildren();
      if (draft.beats) {
        beatsBox.append(
          el('span', { text: `Tiempos de pulso cargados${draft.bpm ? ` (${Math.round(draft.bpm)} BPM)` : ''}. ` }),
          button('Quitar tiempos', () => {
            draft.beats = null;
            draft.bpm = null;
            renderFiles();
          }),
        );
      } else {
        beatsBox.append(el('span', { className: 'muted', text: 'Sin tiempos de pulso (beats.json).' }));
      }
    }

    const addInput = el('input', { attrs: { type: 'file', multiple: '', accept: ACCEPT, hidden: '', 'aria-label': 'Añadir archivos' } });
    addInput.addEventListener('change', () => {
      const picked = Array.from(addInput.files ?? []);
      addInput.value = '';
      void (async () => {
        const skipped: string[] = [];
        for (const file of picked) {
          const cls = classifyFile(file.name);
          if (cls === null) {
            skipped.push(file.name);
            continue;
          }
          if (cls === 'beats') {
            const parsed = parseBeatsJson(await file.text());
            if (parsed) {
              draft.beats = parsed.beats;
              draft.bpm = parsed.bpm;
            } else skipped.push(file.name);
            continue;
          }
          draft.files = draft.files.filter((f) => f.name !== file.name);
          draft.files.push({ role: cls.role, ...(cls.stem ? { stem: cls.stem } : {}), name: file.name, blob: file });
        }
        dialogMsg.textContent = skipped.length > 0 ? `No se añadieron: ${skipped.join(', ')}.` : '';
        renderFiles();
      })();
    });

    const form = el('form', { className: 'dialog-form' }, [
      el('h2', { text: 'Editar canción' }),
      el('label', { className: 'field' }, [el('span', { text: 'Título' }), titleIn]),
      el('label', { className: 'field' }, [el('span', { text: 'Artista' }), artistIn]),
      el('label', { className: 'field' }, [el('span', { text: 'Carpeta' }), folderIn, datalist]),
      el('h3', { text: 'Archivos' }),
      filesBox,
      beatsBox,
      el('div', { className: 'row' }, [
        button('Añadir archivos', () => addInput.click()),
        addInput,
      ]),
      dialogMsg,
      el('div', { className: 'row' }, [
        el('button', { className: 'primary', text: 'Guardar', attrs: { type: 'submit' } }),
        button('Cancelar', () => dialog.close()),
      ]),
    ]);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = titleIn.value.trim();
      if (title === '') {
        dialogMsg.textContent = 'El título no puede estar vacío.';
        return;
      }
      draft.title = title;
      draft.artist = artistIn.value.trim();
      draft.folder = folderIn.value.trim() || 'General';
      void (async () => {
        try {
          await saveSong(draft);
          dialog.close();
          await refresh();
        } catch (err) {
          dialogMsg.textContent = `No se pudo guardar: ${err instanceof Error ? err.message : String(err)}`;
        }
      })();
    });

    dialog.replaceChildren(form);
    renderFiles();
    dialog.showModal();
  }

  async function renderFooter(): Promise<void> {
    const est = await storageEstimate();
    footer.textContent = est
      ? `Espacio usado en este navegador: ${est.usedMB.toFixed(1)} MB de ${est.quotaMB.toFixed(0)} MB disponibles. Todo se guarda solo aquí; nada se sube a ningún servidor.`
      : 'Todo se guarda solo en este navegador; nada se sube a ningún servidor.';
  }

  // ------------------------------------------------ Cifra Club panel

  const cifraStatus = el('p', { className: 'small muted', attrs: { role: 'status' } });

  function setCifraStatus(text: string, isError = false): void {
    cifraStatus.replaceChildren(text);
    cifraStatus.className = isError ? 'error' : 'small muted';
  }

  /** Builtin ids already in the library. */
  function ownBuiltinIds(): Set<string> {
    return new Set(songs.flatMap((s) => (s.cifra?.builtinId ? [s.cifra.builtinId] : [])));
  }

  async function showImported(id: number): Promise<void> {
    const rec = await getSong(id);
    cifraStatus.replaceChildren(
      `Listo: «${rec?.title ?? 'Canción'}» agregada. `,
      button('Practicar', () => app.navigate('practica', { songId: id, mode: 'wait' }), 'primary'),
    );
    cifraStatus.className = 'small';
  }

  async function importAndShow(input: CifraImportInput): Promise<void> {
    setCifraStatus('Importando…');
    try {
      const id = await importCifra(input);
      await refresh();
      await showImported(id);
    } catch (err) {
      setCifraStatus(`No se pudo importar: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  // 1. Search the built-in list, and link to Cifra Club's own search.
  const searchInput = el('input', {
    attrs: { type: 'search', placeholder: 'Artista o canción', 'aria-label': 'Buscar en Cifra Club' },
  });
  const searchResults = el('div', { className: 'cifra-results' });
  const searchForm = el('form', { className: 'cifra-form' }, [
    searchInput,
    el('button', { text: 'Buscar', attrs: { type: 'submit' } }),
  ]);
  function renderSearch(): void {
    const q = searchInput.value.trim();
    searchResults.replaceChildren();
    if (q === '') {
      searchResults.append(el('p', { className: 'muted small', text: 'Escribe el nombre de la canción o del artista.' }));
      return;
    }
    const needle = norm(q);
    const have = ownBuiltinIds();
    const hits = sortBuiltins(BUILTIN_CIFRAS.filter((b) => norm(`${b.title} ${b.artist}`).includes(needle)));
    if (hits.length === 0) {
      searchResults.append(el('p', { className: 'muted small', text: 'No está entre las canciones incluidas.' }));
    }
    for (const b of hits) {
      const action = have.has(b.id)
        ? Object.assign(button('Ya está', () => undefined), { disabled: true })
        : button('Agregar', () => void importAndShow(builtinInput(b)), 'primary');
      searchResults.append(
        el('div', { className: 'cifra-hit' }, [
          el('div', {}, [
            el('strong', { text: b.title }),
            el('span', { className: 'muted', text: ` · ${b.artist}` }),
            el('div', {}, [builtinDifficultyNode(b)]),
          ]),
          action,
        ]),
      );
    }
    searchResults.append(
      el('p', { className: 'small' }, [
        el('a', {
          text: `Buscar «${q}» en Cifra Club ↗`,
          attrs: { href: cifraClubSearchUrl(q), target: '_blank', rel: 'noopener' },
        }),
      ]),
      el('p', {
        className: 'small muted',
        text: 'Abre la canción en Cifra Club y pulsa el marcador «→ Guitarra» (paso 3).',
      }),
    );
  }
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    renderSearch();
  });

  // 2. Paste a Cifra Club link and open it in a new tab.
  const linkInput = el('input', {
    attrs: { type: 'url', placeholder: 'https://www.cifraclub.com.br/…', 'aria-label': 'Link de Cifra Club' },
  });
  const linkMsg = el('p', { className: 'small muted', attrs: { role: 'status' } });
  const linkForm = el('form', { className: 'cifra-form' }, [
    linkInput,
    el('button', { text: 'Abrir', attrs: { type: 'submit' } }),
  ]);
  linkForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = linkInput.value.trim();
    if (!isCifraClubUrl(url)) {
      linkMsg.textContent = 'Eso no parece un link de Cifra Club.';
      linkMsg.className = 'error';
      return;
    }
    window.open(url, '_blank', 'noopener');
    linkMsg.textContent = 'Ahora, en esa página, pulsa el marcador «→ Guitarra».';
    linkMsg.className = 'small';
  });

  // 3. Bookmarklet: drag it to the bookmarks bar once.
  const bookmarklet = el('a', {
    className: 'bookmarklet',
    text: '→ Guitarra',
    attrs: {
      href: bookmarkletHref(location.href.split('#')[0]),
      draggable: 'true',
      title: 'Arrástralo a la barra de marcadores',
    },
  });
  const bookmarkMsg = el('p', { className: 'small muted', attrs: { role: 'status' } });
  bookmarklet.addEventListener('click', (e) => {
    e.preventDefault();
    bookmarkMsg.textContent = 'Arrástralo a la barra de marcadores; no se usa haciendo clic aquí.';
  });

  // 4. Paste the chord sheet text.
  const pasteRaw = el('textarea', {
    attrs: { rows: '8', 'aria-label': 'Texto de la cifra', placeholder: 'Pega aquí el texto de la cifra' },
  });
  const pasteTitle = el('input', { attrs: { type: 'text', placeholder: 'Título (opcional)', 'aria-label': 'Título de la cifra' } });
  const pasteArtist = el('input', { attrs: { type: 'text', placeholder: 'Artista (opcional)', 'aria-label': 'Artista de la cifra' } });
  const pasteDetails = el('details', { className: 'cifra-paste' }, [
    el('summary', { text: 'Pegar el texto de la cifra' }),
    el('p', { className: 'small muted', text: 'En la página de Cifra Club: Ctrl+A, Ctrl+C, y pégalo aquí.' }),
    pasteRaw,
    el('div', { className: 'row' }, [pasteTitle, pasteArtist]),
    button('Agregar', () => {
      const raw = pasteRaw.value;
      if (raw.trim() === '') {
        setCifraStatus('Pega primero el texto de la cifra.', true);
        return;
      }
      void importAndShow({
        raw,
        title: pasteTitle.value.trim() || undefined,
        artist: pasteArtist.value.trim() || undefined,
      });
    }, 'primary'),
  ]);

  // Built-in songs: always available offline.
  const builtinList = el('div', { className: 'cifra-builtins' });
  const builtinAll = button('Agregar todas', () => void addAllBuiltins());
  const builtinDetails = el('details', { className: 'cifra-builtin-box' }, [
    el('summary', { text: 'Canciones incluidas' }),
    el('p', { className: 'small muted', text: 'Funcionan sin internet. Puedes agregarlas una a una o todas a la vez.' }),
    el('div', { className: 'row' }, [builtinAll]),
    builtinList,
  ]);
  let builtinOpenSet = false;

  function renderBuiltins(): void {
    const have = ownBuiltinIds();
    builtinList.replaceChildren(
      ...sortBuiltins(BUILTIN_CIFRAS).map((b) => {
        const action = have.has(b.id)
          ? Object.assign(button('Ya está', () => undefined), { disabled: true })
          : button('Agregar', () => void importAndShow(builtinInput(b)));
        return el('div', { className: 'cifra-hit' }, [
          el('div', {}, [
            el('strong', { text: b.title }),
            el('span', { className: 'muted', text: ` · ${b.artist}` }),
            el('div', {}, [builtinDifficultyNode(b)]),
          ]),
          action,
        ]);
      }),
    );
    builtinAll.disabled = BUILTIN_CIFRAS.every((b) => have.has(b.id));
  }

  async function addAllBuiltins(): Promise<void> {
    const have = ownBuiltinIds();
    const todo = BUILTIN_CIFRAS.filter((b) => !have.has(b.id));
    if (todo.length === 0) return;
    setCifraStatus(`Agregando ${todo.length} canción(es)…`);
    try {
      for (const b of todo) await importCifra(builtinInput(b));
      await refresh();
      setCifraStatus(`Listo: ${todo.length} canción(es) agregada(s) en la carpeta «Incluidas».`);
    } catch (err) {
      setCifraStatus(`No se pudo importar: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  const cifraPanel = el('section', { className: 'panel cifra-panel' }, [
    el('h2', { text: 'Agregar canciones de Cifra Club' }),
    el('p', {
      className: 'small muted',
      text: 'Sin descargar archivos: busca la canción, pega su link o su texto. Se guarda la cifra, el capo y la afinación.',
    }),
    cifraStatus,
    el('h3', { text: 'Buscar' }),
    searchForm,
    searchResults,
    el('h3', { text: 'Pegar un link' }),
    linkForm,
    linkMsg,
    el('h3', { text: 'Marcador «→ Guitarra» (una sola vez)' }),
    el('p', {
      className: 'small',
      text: 'Arrástralo a tu barra de marcadores (Ctrl+Mayús+B la muestra). Luego, en cualquier canción de Cifra Club, púlsalo y la canción aparece aquí, con capo y afinación.',
    }),
    el('p', { className: 'bookmarklet-row' }, [bookmarklet]),
    bookmarkMsg,
    el('h3', { text: 'Pegar el texto' }),
    pasteDetails,
    builtinDetails,
  ]);

  async function refresh(): Promise<void> {
    try {
      songs = await listSongs();
      if (!builtinOpenSet) {
        builtinOpenSet = true;
        builtinDetails.open = songs.length === 0;
      }
      renderList();
      renderBuiltins();
      await renderFooter();
    } catch (err) {
      setStatus(`No se pudo leer la biblioteca: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  const header = el('div', { className: 'library-head' }, [
    el('h2', { text: 'Canciones' }),
    el('p', {
      className: 'small muted',
      text: 'Formatos: tablaturas (.gp, .gpx, .gp5, .musicxml, .mid, .alphatex…), audio (.mp3, .wav, .ogg, .flac, .m4a…) y tiempos de pulso (beats.json). Los archivos se guardan solo en este navegador.',
    }),
    el('p', {
      className: 'small muted',
      text: 'Las pistas separadas (guitarra, voz, batería…) se pueden soltar junto con la canción. Créalas con tools/preparar_cancion.py o con Ultimate Vocal Remover.',
    }),
    el('div', { className: 'row' }, [
      button('Importar archivos', () => fileInput.click(), 'primary'),
      button('Importar carpeta', () => folderInput.click()),
      fileInput,
      folderInput,
    ]),
    dropZone,
    status,
  ]);

  root.replaceChildren(header, cifraPanel, search, sortLabel, list, footer, dialog);
  return {
    onShow() {
      void refresh();
    },
  };
}
