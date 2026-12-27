'use strict';
const $ = id => document.getElementById(id);
const audio = $('audio');
let channels, sr, peaks, gaps = [], removed = [], urls = {}, outputLength;
let request = 0, stopAt = Infinity, currentButton, playingCut = false, frame;
const fmt = n => n.toFixed(2).replace(/(\.\d)0$/, '$1') + 's';
function clock(sec) {
  return Math.floor(sec / 60) + ':' + (sec % 60).toFixed(2).padStart(5, '0');
}

// Deterministic synthetic key presses. Two gaps total 3.2 seconds.
function demo() {
  const data = new Float32Array(480000);
  let seed = 1837;
  const noise = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2147483648) - 1;
  for (const [start,end] of [[0,18],[32,54],[72,100]]) {
    for (let i = start; i < end; i++) {
      const k = .45 + noise() * .18;
      for (let n = 0; n < 4800; n++) {
        const t = n / 48000;
        let val = .012 * noise() + k * (.6 * noise() + .32 * Math.sin(2*Math.PI*310*t)) * Math.exp(-t*126);
        if (t > .054) val += .14 * noise() * Math.exp(-(t-.054)*225);
        data[i*4800+n] = Math.round(val * 29000) / 32768;
      }
    }
  }
  return data;
}

// Scan every channel. Any activity protects the entire 10 ms window.
function findPeaks(tracks, rate) {
  const step = Math.round(rate / 100);
  const values = new Float32Array(Math.ceil(tracks[0].length / step));
  for (const track of tracks) {
    for (let i = 0; i < values.length; i++) {
      const end = Math.min(track.length,(i+1)*step);
      let max = values[i];
      for (let j = i*step; j < end; j++) max = Math.max(max,Math.abs(track[j]));
      values[i] = max;
    }
  }
  return {step, values};
}
function detect() {
  const {step, values} = peaks, threshold = 10 ** (+$('level').value/20);
  const length = channels[0].length;
  const minSamples = Math.round(sr * +$('min').value);
  let start = -1;
  gaps = [];
  for (let i = 0; i <= values.length; i++) {
    if (values[i] < threshold) {
      if (start < 0) start = i*step;
    } else if (start >= 0) {
      const end = Math.min(i*step,length);
      if (end-start >= minSamples && end-start < length) gaps.push({start,end,trim:true});
      start = -1;
    }
  }
  refreshRows();
  render();
}

// PCM16 RIFF. Skip selected samples while interleaving the surviving channels.
function encode(cuts) {
  const n = channels[0].length, tracks = channels.length;
  const count = n - cuts.reduce((sum,g) => sum + g.b-g.a,0);
  const bytes = count * tracks * 2;
  const buffer = new ArrayBuffer(44+bytes), view = new DataView(buffer);
  for (const [offset,word] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']]) {
    [...word].forEach((v,i) => view.setUint8(offset+i,v.charCodeAt(0)));
  }
  for (const [offset,v] of [[4,bytes+36],[16,16],[24,sr],[28,sr*tracks*2],[40,bytes]]) view.setUint32(offset,v,true);
  for (const [offset,v] of [[20,1],[22,tracks],[32,2*tracks],[34,16]]) view.setUint16(offset,v,true);
  let source = 0, pos = 44;
  for (const {a,b} of cuts.concat([{a:n,b:n}])) {
    for (;source<a; source++) {
      for (let c=0;c<tracks;c++) {
        view.setInt16(pos,Math.max(-32768,Math.min(32767,Math.round(channels[c][source]*32768))),true);
        pos+=2;
      }
    }
    source = b;
  }
  return URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));
}

function draw() {
  const cv = $('wave'), ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w*dpr; cv.height = h*dpr; ctx.scale(dpr,dpr);
  const total = channels[0].length, px = n => w*n/total;
  ctx.fillStyle = '#263ef5'; ctx.fillRect(0,0,w,h);
  const {values} = peaks, stride = w<500?3:6;
  let maximum = 0.00001;
  for (let v of values) maximum = Math.max(maximum,v);
  ctx.fillStyle = '#fff';
  for (let x = 0; x<w; x+=stride) {
    let v = 0;
    for (let i=Math.floor(x*values.length/w);i<Math.min(values.length, Math.ceil((x+stride)*values.length/w));i++) v=Math.max(v,values[i]);
    const rise = 2 + Math.sqrt(v/maximum)*(h-24);
    ctx.fillRect(x+1,(h-rise)/2,stride*.56,rise);
  }
  gaps.forEach(g => {
    const x = px(g.start), size = px(g.end-g.start);
    ctx.fillStyle = g.trim ? '#cefd57' : '#313642';
    ctx.fillRect(x,0,size,h);
    ctx.fillStyle = g.trim ? '#151819' : '#fff';
    ctx.font = 'bold '+(w<520?11:15)+'px Menlo,monospace'; ctx.textAlign='center';
    const label = g.trim ? fmt((g.end-g.start)/sr) : 'Keep';
    if (size>ctx.measureText(label).width+5) ctx.fillText(label,x+size/2,h*.48);
    for (let dx=2;dx<size-1;dx+=5) ctx.fillRect(x+dx,h*.57,2,2);
  });
}

function refreshRows() {
  const list = $('list');
  list.textContent = '';
  if (!gaps.length) list.textContent = 'No internal gaps at these settings. The full track is preserved.';
  const fragment = document.createDocumentFragment();
  gaps.forEach((g,i) => {
    const row = document.createElement('div');
    row.className = 'gap';
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = g.trim;
    input.onchange = () => {g.trim=input.checked; render();};
    const text = document.createElement('small');
    text.textContent = clock(g.start/sr)+' – '+clock(g.end/sr);
    const change = document.createElement('b');
    label.append(input,text,change);
    const preview = document.createElement('button');
    preview.className='preview';
    preview.textContent = '▶';
    preview.setAttribute('aria-label','Preview gap '+(i+1));
    preview.title = 'Preview this decision with 0.8s on either side';
    preview.onclick = () => play(preview,true,Math.max(0,g.previewStart-.8),g.previewEnd+.8);
    row.append(label,preview);
    fragment.append(row);
    Object.assign(g,{change,input});
  });
  list.append(fragment);
}

function render() {
  stop();
  let total = 0;
  const pad = Math.round(+$('keep').value*sr);
  removed = [];
  for (const g of gaps) {
    const cut = g.trim ? Math.max(0,g.end-g.start-pad) : 0;
    const a = g.start+Math.floor((g.end-g.start-cut)/2);
    g.previewStart = (g.start-total)/sr;
    if (cut) removed.push({a,b:a+cut});
    total += cut;
    g.previewEnd = (g.end-total)/sr;
    g.change.textContent = cut ? '−'+fmt(cut/sr) : 'Kept';
  }
  outputLength = channels[0].length-total;
  $('after').textContent = fmt(outputLength/sr);
  $('saved').textContent = fmt(total/sr)+' trimmed · '+gaps.length+' gap'+(gaps.length===1?'':'s');
  $('all').disabled = !gaps.length;
  $('all').textContent = gaps.some(g=>g.trim) ? 'Keep all' : 'Trim all';
  URL.revokeObjectURL(urls.edit);
  urls.edit = encode(removed);
  $('save').href = urls.edit;
  draw();
}

function stop() {
  cancelAnimationFrame(frame);
  audio.pause();
  $('pointer').hidden = true;
  if (currentButton) {
    currentButton.setAttribute('aria-pressed','false');
    currentButton.textContent=currentButton.dataset.normal;
  }
  currentButton = null;
}
function progress() {
  if (!currentButton || audio.ended || audio.currentTime>=stopAt) return stop();
  let sample = audio.currentTime*sr;
  if (playingCut) for (const {a,b} of removed) if (sample>=a) sample+=b-a;
  $('pointer').hidden=false;
  $('pointer').style.left=Math.min(100,100*sample/channels[0].length)+'%';
  frame = requestAnimationFrame(progress);
}
async function play(btn, edited, from=0, until=Infinity) {
  const same = currentButton === btn;
  stop();
  if (same) return;
  currentButton = btn;
  btn.dataset.normal = btn.textContent;
  btn.textContent = btn.textContent.replace('▶','■');
  btn.setAttribute('aria-pressed','true');
  playingCut=edited;
  stopAt = until;
  audio.src = edited ? urls.edit : urls.original;
  audio.currentTime = from;
  try {
    await audio.play();
    if (currentButton===btn) progress();
  } catch (e) {
    if (currentButton===btn && e.name!=='AbortError') {stop();notice('Playback is unavailable in this browser.');}
  }
}
function notice(message='') {
  $('notice').hidden = !message;
  $('notice').textContent=message;
}
function setup(tracks,rate,name) {
  stop();
  notice();
  channels=tracks; sr=rate;
  peaks=findPeaks(channels,sr);
  $('name').textContent = name;
  $('format').textContent = (sr/1000)+' kHz · '+(channels.length===1?'Mono':'Stereo');
  $('before').textContent = fmt(channels[0].length/sr);
  $('end').textContent = clock(channels[0].length/sr);
  $('save').download = name.replace(/\.[^.]*$/,'')+'-trimmed.wav';
  URL.revokeObjectURL(urls.original);
  urls.original = encode([]);
  detect();
}

async function load(file) {
  if (!file) return;
  const id = ++request;
  if (file.size>32*1024*1024) return notice('Choose a clip under 32 MB.');
  stop();
  notice('Decoding locally…');
  try {
    const ctx = new OfflineAudioContext(2,1,48000);
    const clip = await ctx.decodeAudioData(await file.arrayBuffer());
    if (id!==request) return;
    if (clip.duration>300 || clip.numberOfChannels>2) return notice('Use a mono or stereo clip up to five minutes long.');
    setup(Array.from({length:clip.numberOfChannels},(_,i)=>clip.getChannelData(i)),clip.sampleRate,file.name);
  } catch (e) {
    if (id===request) notice('Unable to open this file. Try a WAV or MP3 recording.');
  }
}

function labels() {
  $('keep').max = Math.min(.8,+$('min').value-.05).toFixed(2);
  $('db').textContent = $('level').value+' dBFS';
  $('seconds').textContent = (+$('min').value).toFixed(2)+'s';
  $('pad').textContent = (+$('keep').value).toFixed(2)+'s';
}
$('open').onclick = () => $('file').click();
$('file').onchange = e => {load(e.target.files[0]);e.target.value='';};
$('demo').onclick = () => {
  request++;
  for (const id of ['min','keep','level']) $(id).value=$(id).defaultValue;
  labels();
  setup([demo()],48000,'Keyboard demo');
};
window.ondragover = e => {e.preventDefault();document.body.classList.add('drag');};
window.ondragleave = () => document.body.classList.remove('drag');
window.ondrop = e => {e.preventDefault();document.body.classList.remove('drag');load(e.dataTransfer.files[0]);};
$('all').onclick = () => {
  const trim = !gaps.some(g=>g.trim);
  for (const g of gaps) g.input.checked=g.trim=trim;
  render();
};
for (const id of ['min','keep','level']) {
  $(id).oninput = labels;
  $(id).onchange = () => {labels(); id==='keep' ? render() : detect();};
}
$('original').onclick=()=>play($('original'),false);
$('edited').onclick=()=>play($('edited'),true);
audio.onended=stop;
window.onresize=draw;
$('demo').click();
