/*
Enhanced PWA Songbook
Features added:
- Add/Edit/Delete songs (editor modal)
- Persist songs to localStorage (so edits persist)
- Autoscroll (simple implementation)
- Playlists: simple "queue" add/remove (stored in localStorage)
*/
const DATA_URL = '/data/songs.json';
const STORAGE_KEY = 'spiewnik:songs:v1';
const PLAYLIST_KEY = 'spiewnik:playlist:v1';

let store = {
  songs: [],
  search: '',
  showChords: true,
  transpose: 0,
  fontSize: 18,
  auto: false,
  playlist: []
};

async function loadBundled(){
  // Load initial bundled data but prefer localStorage if present
  try{
    const saved = localStorage.getItem(STORAGE_KEY);
    if(saved){
      store.songs = JSON.parse(saved);
      renderList();
      return;
    }
    const res = await fetch(DATA_URL);
    const j = await res.json();
    store.songs = j.songs || [];
    renderList();
  }catch(e){ console.error('loadBundled', e) }
}

function persist(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store.songs));
}

function renderList(){
  const panel = document.getElementById('listPanel');
  panel.innerHTML = '';
  const q = store.search.trim().toLowerCase();
  const list = store.songs.filter(s => {
    if(!q) return true;
    return (s.title||'').toLowerCase().includes(q) ||
           (s.author||'').toLowerCase().includes(q) ||
           (s.tags||[]).join(' ').toLowerCase().includes(q) ||
           (s.body||'').toLowerCase().includes(q);
  }).sort((a,b)=>a.title.localeCompare(b.title,'pl'));
  if(list.length===0){ panel.innerHTML = '<p style="color:var(--muted)">Brak wyników</p>'; return }
  list.forEach(song=>{
    const el = document.createElement('div');
    el.className='songCard';
    el.innerHTML = `<h3>${escapeHtml(song.title)}</h3><p class="listSmall">${escapeHtml(song.author||'')} ${song.tags && song.tags.length? '· '+song.tags.join(', '):''}</p>`;
    el.onclick = ()=> showSong(song);
    const actions = document.createElement('div');
    actions.className = 'songActions';
    const editBtn = document.createElement('button'); editBtn.textContent='Edytuj'; editBtn.onclick = (e)=>{ e.stopPropagation(); openEditor(song); };
    const addQueue = document.createElement('button'); addQueue.textContent='+Kolejka'; addQueue.onclick = (e)=>{ e.stopPropagation(); addToPlaylist(song); };
    actions.appendChild(editBtn); actions.appendChild(addQueue);
    el.appendChild(actions);
    panel.appendChild(el);
  })
}

function showSong(song){
  document.getElementById('detailPanel').classList.remove('empty');
  document.getElementById('songTitle').textContent = song.title;
  document.getElementById('songMeta').innerHTML = `<small>${song.author||''} ${song.tags? ' · ' + song.tags.join(', '):''}</small>`;
  document.getElementById('songBody').innerHTML = renderChordPro(song.body || '', store.transpose, store.showChords);
  document.getElementById('songBody').style.fontSize = store.fontSize + 'px';
  currentSong = song;
}

/* --- Editor --- */
let currentSong = null;
function openEditor(song){
  currentSong = song || { id: crypto.randomUUID(), title:'', author:'', tags:[], key:'', body:'', isPublicDomain:true };
  document.getElementById('editorModal').style.display='flex';
  document.getElementById('editorTitle').textContent = song ? 'Edytuj piosenkę' : 'Nowa piosenka';
  document.getElementById('ed_title').value = currentSong.title || '';
  document.getElementById('ed_author').value = currentSong.author || '';
  document.getElementById('ed_tags').value = (currentSong.tags||[]).join(', ');
  document.getElementById('ed_key').value = currentSong.key || '';
  document.getElementById('ed_body').value = currentSong.body || '';
  document.getElementById('deleteSong').style.display = song ? 'inline-block' : 'none';
}

document.getElementById('newSongBtn').addEventListener('click', ()=>openEditor(null));
document.getElementById('cancelSong').addEventListener('click', ()=>{ document.getElementById('editorModal').style.display='none'; });
document.getElementById('saveSong').addEventListener('click', ()=>{
  const t = document.getElementById('ed_title').value.trim();
  if(!t){ alert('Tytuł wymagany'); return; }
  currentSong.title = t;
  currentSong.author = document.getElementById('ed_author').value.trim();
  currentSong.tags = document.getElementById('ed_tags').value.split(',').map(s=>s.trim()).filter(Boolean);
  currentSong.key = document.getElementById('ed_key').value.trim();
  currentSong.body = document.getElementById('ed_body').value;
  const idx = store.songs.findIndex(s=>s.id === currentSong.id);
  if(idx === -1) store.songs.push(currentSong); else store.songs[idx] = currentSong;
  persist(); renderList(); document.getElementById('editorModal').style.display='none'; showSong(currentSong);
});
document.getElementById('deleteSong').addEventListener('click', ()=>{
  if(!confirm('Usuń piosenkę?')) return;
  store.songs = store.songs.filter(s=>s.id !== currentSong.id);
  persist(); renderList(); document.getElementById('editorModal').style.display='none'; document.getElementById('detailPanel').classList.add('empty'); document.getElementById('songTitle').textContent='Wybierz piosenkę';
});

/* --- Playlist --- */
function addToPlaylist(song){
  store.playlist.push(song.id);
  localStorage.setItem(PLAYLIST_KEY, JSON.stringify(store.playlist));
  alert('Dodano do kolejki');
}

/* --- Autoscroll --- */
let autoTimer = null;
function startAutoScroll(speed){
  stopAutoScroll();
  const el = document.getElementById('songBody');
  autoTimer = setInterval(()=>{
    el.scrollBy({top:1,behavior:'smooth'});
  }, Math.max(10, 210 - speed)); // speed 10..200 -> interval smaller = faster
}
function stopAutoScroll(){ if(autoTimer){ clearInterval(autoTimer); autoTimer = null; } }

/* --- ChordPro rendering + transpose --- */
const NOTES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const FLAT_MAP = {"Db":"C#","Eb":"D#","Gb":"F#","Ab":"G#","Bb":"A#"};

function normalizeNote(n){
  if(FLAT_MAP[n]) return FLAT_MAP[n];
  return n;
}

function transposeNote(root, steps){
  root = normalizeNote(root);
  const idx = NOTES.indexOf(root);
  if(idx===-1) return root;
  const newIdx = (idx + steps + 12*100) % 12;
  return NOTES[newIdx];
}

function transposeChordToken(token, steps){
  if(!token) return token;
  const parts = token.split('/');
  const main = parts[0];
  const rest = parts.slice(1).join('/');
  const m = main.match(/^([A-Ga-g])(#{1}|b{1})?(.+)?$/);
  if(!m) return token;
  const root = m[1].toUpperCase() + (m[2]||'');
  const suffix = m[3] || '';
  const transRoot = transposeNote(root, steps);
  if(rest) {
    const transBass = transposeNote(rest.toUpperCase(), steps);
    return transRoot + suffix + '/' + transBass;
  }
  return transRoot + suffix;
}

function renderChordPro(body, steps, showChords){
  const lines = body.split(/\r?\n/);
  const out = [];
  for(const line of lines){
    if(!line.trim()){ out.push(''); continue; }
    let lyrics = '';
    const chords = [];
    for(let i=0;i<line.length;i++){
      if(line[i] === '['){
        const close = line.indexOf(']', i);
        if(close>i){
          const token = line.substring(i+1, close);
          const trans = transposeChordToken(token, steps);
          chords.push({pos: lyrics.length, text: trans});
          i = close;
          continue;
        }
      }
      lyrics += line[i];
    }
    if(showChords && chords.length){
      let arr = Array(Math.max(lyrics.length, (chords[chords.length-1].pos||0)+4)).fill(' ');
      chords.forEach(span=>{
        for(let k=0;k<span.text.length;k++){
          if(span.pos + k < arr.length) arr[span.pos + k] = span.text[k];
          else arr.push(span.text[k]);
        }
      });
      out.push('<div class="chordLine">'+escapeHtml(arr.join(''))+'</div>');
      out.push('<div>'+escapeHtml(lyrics)+'</div>');
    } else {
      out.push('<div>'+escapeHtml(lyrics)+'</div>');
    }
  }
  return out.join('');
}

/* --- helpers --- */
function escapeHtml(s){ return (s||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;') }

/* --- UI wiring --- */
document.getElementById('search').addEventListener('input', e=>{ store.search = e.target.value; renderList(); });
document.getElementById('toggleChords').addEventListener('change', e=>{ store.showChords = e.target.checked; const title = document.getElementById('songTitle').textContent; const song = store.songs.find(s=>s.title===title); if(song) showSong(song); });
document.getElementById('down').addEventListener('click', ()=>{ if(store.transpose> -12){ store.transpose--; document.getElementById('transposeVal').textContent = store.transpose; const title=document.getElementById('songTitle').textContent; const song = store.songs.find(s=>s.title===title); if(song) showSong(song); } });
document.getElementById('up').addEventListener('click', ()=>{ if(store.transpose< 12){ store.transpose++; document.getElementById('transposeVal').textContent = store.transpose; const title=document.getElementById('songTitle').textContent; const song = store.songs.find(s=>s.title===title); if(song) showSong(song); } });
document.getElementById('fontSize').addEventListener('input', e=>{ store.fontSize = +e.target.value; document.getElementById('songBody').style.fontSize = store.fontSize + 'px'; });

// Import/Export
document.getElementById('importBtn').addEventListener('click', ()=>document.getElementById('fileInput').click());
document.getElementById('fileInput').addEventListener('change', async (e)=>{
  const f = e.target.files[0];
  if(!f) return;
  try{
    const txt = await f.text();
    const parsed = JSON.parse(txt);
    if(parsed.songs && Array.isArray(parsed.songs)){ store.songs = parsed.songs; persist(); renderList(); alert('Zaimportowano śpiewnik'); }
    else alert('Nieprawidłowy format JSON');
  }catch(err){ alert('Błąd podczas importu: '+err) }
});

document.getElementById('exportBtn').addEventListener('click', ()=>{
  const blob = new Blob([JSON.stringify({version:1,songs:store.songs},null,2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'spiewnik.json'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
});

// Autoscroll UI
document.getElementById('toggleAuto').addEventListener('change', e=>{
  const show = e.target.checked;
  document.getElementById('autoscrollContainer').style.display = show ? 'block' : 'none';
});
document.getElementById('autoStart').addEventListener('click', ()=> startAutoScroll(+document.getElementById('autoSpeed').value));
document.getElementById('autoStop').addEventListener('click', ()=> stopAutoScroll());

// Editor wiring
document.getElementById('fileInput').addEventListener('change', ()=>{}); // keep existing binding in import handler above

// Init
loadBundled();
// Load playlist from storage
const pl = localStorage.getItem(PLAYLIST_KEY);
if(pl) store.playlist = JSON.parse(pl);
