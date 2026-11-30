'use strict';
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>document.getElementById(b.dataset.close).close()));
// ===== 구조: SOAP 비누 제조기와 같음 — 서버·프록시 없이 브라우저가 각 회사 API를 직접 호출, 키는 localStorage(hm_key_<회사>) =====
const $=id=>document.getElementById(id);
function toast(t){const e=$('toast');e.textContent=t;e.classList.add('show');clearTimeout(e._t);e._t=setTimeout(()=>e.classList.remove('show'),2400);}
function loadJSON(k,d){try{return JSON.parse(localStorage.getItem(k)||'null')??d;}catch(e){return d;}}
const GAPI='https://generativelanguage.googleapis.com/v1beta';
const PROV={
  gemini:{name:'💎 Gemini',ph:'AIza...',url:'https://aistudio.google.com/apikey'},
  anthropic:{name:'🧠 Claude',ph:'sk-ant-...',url:'https://console.anthropic.com/settings/keys'},
  openai:{name:'🤖 GPT (OpenAI)',ph:'sk-...',url:'https://platform.openai.com/api-keys'},
  deepseek:{name:'💰 DeepSeek',ph:'sk-...',url:'https://platform.deepseek.com/api_keys'},
};
const ORDER=['gemini','anthropic','openai','deepseek']; // ⭐자동 우선순위 (사진·수학 추론 강한 순)
const LS={prov:'hm_provider',stt:'hm_stt',hist:'hm_history_v1',bad:'hm_models_bad2'};
const keyOf=p=>localStorage.getItem('hm_key_'+p)||'';
const haveKeys=()=>ORDER.filter(keyOf);

// ===== 🔗 설정 링크 =====
// #ek=… : PIN으로 잠근 링크 (PBKDF2-SHA256 31만 회 → AES-GCM 256). PIN 없이는 키를 꺼낼 수 없음.
// #k=…  : 잠금 없는 예전 형식(호환용). 어느 쪽이든 열자마자 주소·방문 기록 항목에서 지움.
const b64u={enc:u8=>btoa(String.fromCharCode(...u8)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),dec:s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))};
async function pinKey(pin,salt){const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function sealKeys(obj,pin){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await pinKey(pin,salt),new TextEncoder().encode(JSON.stringify(obj))));
  const out=new Uint8Array(1+16+12+ct.length);out[0]=1;out.set(salt,1);out.set(iv,17);out.set(ct,29);return b64u.enc(out);}
async function openKeys(tok,pin){const u=b64u.dec(tok);if(u[0]!==1)throw new Error('형식 오류');
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(17,29)},await pinKey(pin,u.slice(1,17)),u.slice(29));return JSON.parse(new TextDecoder().decode(pt));}
function storeKeys(j){let n=0;for(const p of ORDER)if(typeof j[p]==='string'&&j[p].trim()){localStorage.setItem('hm_key_'+p,j[p].trim());localStorage.removeItem('hm_models_'+p);n++;}return n;}
(function(){const h=location.hash;const ek=h.match(/[#&]ek=([^&]+)/),k=h.match(/[#&]k=([^&]+)/);if(!ek&&!k)return;
  history.replaceState(null,'',location.pathname+location.search);   // 먼저 주소에서 지움
  if(k){let v=decodeURIComponent(k[1]),n=0;
    try{if(/^AIza/.test(v)){localStorage.setItem('hm_key_gemini',v);n=1;}else n=storeKeys(JSON.parse(decodeURIComponent(escape(atob(v.replace(/-/g,'+').replace(/_/g,'/'))))));}catch(e){}
    setTimeout(()=>{toast(n?`✅ 키 ${n}개가 이 기기에 저장됐어요`:'⚠️ 설정 링크가 잘못됐어요');updateBadge();},300);return;}
  const tok=decodeURIComponent(ek[1]);let tries=0;
  const go=async()=>{const pin=$('pinIn').value.trim();if(!pin)return;$('pinOk').disabled=true;$('pinMsg').textContent='🔓 여는 중…';
    try{const n=storeKeys(await openKeys(tok,pin));$('pinIn').value='';dlgPin.close();toast(`✅ 키 ${n}개가 이 기기에 저장됐어요`);updateBadge();refreshAll(true).then(updateBadge);}
    catch(e){tries++;$('pinMsg').textContent=tries>=5?'❌ 5번 틀렸어요. 아빠에게 새 링크를 받아 주세요.':`❌ PIN이 맞지 않아요 (${tries}/5)`;if(tries>=5){$('pinIn').disabled=true;}}
    finally{$('pinOk').disabled=tries>=5;}};
  $('pinOk').onclick=go;$('pinIn').addEventListener('keydown',e=>{if(e.key==='Enter')go();});
  window.__pinPending=true;setTimeout(()=>{dlgPin.showModal();$('pinIn').focus();},200);})();

// ===== 모델 목록 자동 갱신 (각 회사 /models, 하루 1번) → 최신·최강 순 정렬 =====
function nums(s){const m=String(s).match(/(\d+(?:[.-]\d+)*)/);return m?m[1].split(/[.-]/).map(Number):[0];}
function ver(s){const v=nums(s);return v[0]*100+(v[1]||0);}
const NOT_CHAT=/(tts|audio|transcri|image|imagen|banana|veo|embed|aqa|live|native|robotic|computer|customtools|omni|gemma|lyria|genie|decision|research|antigravity|learnlm|realtime|search|moderation|codex|healthcare|whisper|dall|sora|oss|chat-latest)/i;
const RANK={
  gemini:id=>{const t=/lite/.test(id)?0:/ultra/.test(id)?6:/pro|carbon/.test(id)?5:/argon/.test(id)?4:/neon/.test(id)?3:/hydrogen/.test(id)?2.5:/flash/.test(id)?2:1;return ver(id.replace(/^gemini-/,''))+t*0.1-(/preview|exp/.test(id)?0.05:0);},
  openai:id=>{const t=/astra/.test(id)?5:/-pro$/.test(id)?4.5:/sol/.test(id)?4:/terra/.test(id)?3:/nano/.test(id)?1:/mini|luna/.test(id)?2:3.5;return ver(id.replace(/^gpt-/,''))+t*0.1;},
  // 계열(opus>fable>sonnet>haiku) → 같은 계열은 버전 번호(5-5 > 5 > 4-8 …) → 같으면 출시일. 날짜 붙은 ID도 버전으로 비교
  anthropic:(id,e)=>{const f=/opus/.test(id)?4:/fable/.test(id)?3:/sonnet/.test(id)?2:/haiku/.test(id)?1:0;const v=nums(id.replace(/-\d{8}$/,''));return f*1e4+v[0]*100+(v[1]||0)+((Date.parse(e?.created_at||0)||0)/1e14);},
  deepseek:(id,e)=>{const n=e?.name||id;const t=/pro/i.test(n)?0.5:/flash/i.test(n)?0.3:0.1;return ver(n.replace(/^\D+/,''))+t;},
};
const MODELS_URL={
  gemini:k=>[GAPI+'/models?pageSize=200',{'x-goog-api-key':k}],
  openai:k=>['https://api.openai.com/v1/models',{Authorization:'Bearer '+k}],
  anthropic:k=>['https://api.anthropic.com/v1/models?limit=100',{'x-api-key':k,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'}],
  deepseek:k=>['https://api.deepseek.com/models',{Authorization:'Bearer '+k}],
};
function parseModels(p,d){
  let rows=[];
  if(p==='gemini')rows=(d.models||[]).filter(m=>(m.supportedGenerationMethods||[]).includes('generateContent')).map(m=>({id:m.name.replace(/^models\//,''),vis:true})).filter(m=>/^gemini-/.test(m.id)&&!/latest/.test(m.id));
  if(p==='openai')rows=(d.data||[]).filter(e=>/^gpt-\d/.test(e.id)&&!/-\d{4}-\d{2}-\d{2}$|preview/.test(e.id)).map(e=>({id:e.id,vis:true}));
  if(p==='anthropic')rows=(d.data||[]).filter(e=>/^claude-/.test(e.id)).map(e=>({id:e.id,vis:true,_e:e}));
  if(p==='deepseek')rows=(d.data||[]).filter(e=>/^deepseek/.test(e.id)&&!/^deepseek-(chat|reasoner|coder)$/.test(e.id)).map(e=>({id:e.id,vis:(e.input_modalities||[]).includes('image'),_e:e}));
  rows=rows.filter(r=>!NOT_CHAT.test(r.id));
  rows.forEach(r=>{r.s=RANK[p](r.id,r._e);delete r._e;});
  return rows.sort((a,b)=>b.s-a.s);
}
// 목록을 못 받았을 때만 쓰는 마지막 예비값 (평소엔 /models에서 매일 받은 최신 목록으로 자동 선택)
const FALLBACK={gemini:[{id:'gemini-pro-latest',vis:true},{id:'gemini-flash-latest',vis:true}],openai:[{id:'gpt-5.5',vis:true}],anthropic:[{id:'claude-opus-5-5',vis:true},{id:'claude-sonnet-5-5',vis:true}],deepseek:[{id:'deepseek-v4-pro',vis:false},{id:'deepseek-flash',vis:true}]};
const keyStatus={};
const MODELS_V=2;
async function refreshModels(p,force){
  const k=keyOf(p);if(!k)return null;const ck='hm_models_'+p;const live=loadJSON(ck,null);
  // 매일 갱신: 날짜가 바뀌었거나 20시간이 지나면 다시 받음 (정렬 규칙이 바뀌면 MODELS_V로 즉시 다시)
  const fresh=live&&live.v===MODELS_V&&live.k===k.slice(-6)&&Date.now()-live.t<20*3600e3&&new Date(live.t).toDateString()===new Date().toDateString();
  if(!force&&fresh){keyStatus[p]=keyStatus[p]||'ok';return live;}
  try{const [u,h]=MODELS_URL[p](k);const r=await fetch(u,{headers:h});const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error?.message||('HTTP '+r.status));
    const res={v:MODELS_V,t:Date.now(),k:k.slice(-6),list:parseModels(p,d)};if(p==='gemini'||p==='openai')saveTtsModels(p,d);localStorage.setItem(ck,JSON.stringify(res));keyStatus[p]='ok';return res;
  }catch(e){keyStatus[p]='❌ '+e.message.slice(0,80);return live;}
}
async function refreshAll(force){await Promise.all(haveKeys().map(p=>refreshModels(p,force)));}
function isBad(p,m){const t=loadJSON(LS.bad,{})[p+'|'+m];return t&&Date.now()-t<3*86400000;}
function markBad(p,m){const b=loadJSON(LS.bad,{});b[p+'|'+m]=Date.now();localStorage.setItem(LS.bad,JSON.stringify(b));}
function listOf(p){const l=(loadJSON('hm_models_'+p,null)?.list||[]).filter(m=>!isBad(p,m.id));const ids=new Set(l.map(m=>m.id));return [...l,...FALLBACK[p].filter(m=>!ids.has(m.id))];}
function customOf(p){return loadJSON('hm_custom_'+p,[]);}
function visOf(p,id){const m=(loadJSON('hm_models_'+p,null)?.list||[]).concat(FALLBACK[p]).find(x=>x.id===id);return m?m.vis:p!=='deepseek';}
// ===== 💸 비용 절약 라우팅 =====
// 기본(std): 수능 해설 품질이 충분한 최신 중간급 — Gemini 최신 Flash · Claude 최신 Sonnet · DeepSeek 최신 Flash · GPT mini. (v8: Haiku는 해설 품질 평가에서 논리 오류가 있어 제외)
// 강하게(top): 회사별 최상위(Gemini 4 Carbon · Claude Opus 등) — 킬러/최고난도, 검산 불일치 판정, '🚀 더 강한 AI로 다시'에서만.
// 빠르게(fast): std 모델 + 사고 최소화 — 힌트·채점·후속 질문·읽기 대본·수업 첫 마디.
const TIER_LS='hm_tier';   // 'save'(기본) | 'top'(항상 최상위)
const tierPref=()=>localStorage.getItem(TIER_LS)||'save';
function stdModel(p){const l=listOf(p).map(x=>x.id);
  if(p==='gemini')return l.find(x=>/^gemini-\d+(\.\d+)?-flash$/.test(x))||l.find(x=>/flash/.test(x)&&!/lite/.test(x))||'gemini-flash-latest';
  if(p==='anthropic')return l.find(x=>/sonnet/.test(x))||l.find(x=>/opus/.test(x))||l[0];
  if(p==='openai')return l.find(x=>/luna|mini/.test(x)&&!/nano/.test(x))||l[0];
  if(p==='deepseek')return l.find(x=>/flash/.test(x))||l[0];return l[0];}
function topModel(p){const l=listOf(p).map(x=>x.id);if(p==='anthropic')return l.find(x=>/opus/.test(x))||l[0];return l.find(x=>!/flash|lite|haiku|mini|nano|tts|audio|fable/i.test(x))||l[0];}
function tierModel(p,tier){return (tier==='top'||tierPref()==='top')?topModel(p):stdModel(p);}
// 시도 순서: [{p,m,fast}] — (설정에서 고른 회사·모델) → 회사별 tier 모델 → 같은 회사의 다른 등급
function chain(tier,opt){tier=tier||'std';opt=opt||{};
  const sel=localStorage.getItem(LS.prov)||'auto';const out=[];const fast=tier==='fast'&&tierPref()!=='top';
  const add=(p,m,f)=>{if(m&&!out.some(x=>x.p===p&&x.m===m))out.push({p,m,fast:!!f});};
  let provs=(sel!=='auto'&&keyOf(sel)?[sel,...ORDER.filter(p=>p!==sel)]:ORDER.slice()).filter(keyOf);
  if(opt.prefer)provs=[...opt.prefer.filter(p=>provs.includes(p)),...provs.filter(p=>!opt.prefer.includes(p))];
  if(opt.exclude?.length){const rest=provs.filter(p=>!opt.exclude.includes(p));if(rest.length||opt.strict)provs=rest;}
  provs.forEach(p=>{const pick=localStorage.getItem('hm_model_'+p)||'auto';
    if(pick!=='auto'&&p===sel&&tier!=='top')add(p,pick,fast);   // 직접 고른 모델(강한 AI 요청 땐 건너뜀)
    add(p,tierModel(p,tier),fast);});
  provs.slice(0,1).forEach(p=>add(p,tier==='top'?stdModel(p):topModel(p),false));
  return out;
}
// ===== 📊 사용량·예상 요금 (이 기기, 하루 단위) =====
// USD / 1M 토큰 (입력, 출력·사고). 2026-11-30 각 회사 가격표 기준, 모르는 모델은 보수적으로 추정.
const PRICE=[[/flash-lite-tts/,0.5,6],[/-tts/,0.5,9],[/gpt-4o-mini-tts/,0.6,12],[/tts-1-hd/,30,0],[/gemini-4-carbon|gemini-4-argon|gemini-.*ultra/,4,20],[/gemini-4-hydrogen/,1.5,7.5],[/gemini-4-neon/,1.5,7.5],[/flash-lite/,0.25,1.5],[/gemini.*flash/,0.75,3.75],[/gemini.*pro/,2,12],
  [/fable/,8,40],[/opus/,4,20],[/sonnet/,2,10],[/haiku-5/,0.1,0.5],[/haiku/,1,5],[/deepseek.*pro/,1.74,3.48],[/deepseek/,0.3,1.2],[/gpt.*(nano)/,0.1,0.4],[/gpt.*(mini|luna)/,0.4,1.6],[/gpt/,2.5,15],[/./,2,10]];
const priceOf=m=>{const r=PRICE.find(x=>x[0].test(m));return [r[1],r[2]];};
const USD_KRW=1400;
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
function usageAll(){return loadJSON('hm_usage',{days:{},log:[]});}
function usageToday(){return usageAll().days[today()]||{usd:0,n:0,by:{}};}
function track(p,m,kind,tin,tout){const [pi,po]=priceOf(m);const usd=(tin*pi+tout*po)/1e6;const u=usageAll();const d=u.days[today()]||(u.days[today()]={usd:0,n:0,by:{}});
  d.usd+=usd;d.n++;const k=m;const b=d.by[k]||(d.by[k]={n:0,usd:0,p});b.n++;b.usd+=usd;
  u.log.unshift({t:Date.now(),p,m,kind:kind||'',in:tin,out:tout,usd:+usd.toFixed(5)});u.log=u.log.slice(0,300);
  const ks=Object.keys(u.days).sort();ks.slice(0,-31).forEach(x=>delete u.days[x]);
  try{localStorage.setItem('hm_usage',JSON.stringify(u));}catch(e){}
  window.__calls=(window.__calls||[]);window.__calls.push({p,m,kind,in:tin,out:tout,usd});paintUsage();}
const capUSD=()=>+(localStorage.getItem('hm_cap')||0);
function capCheck(){const c=capUSD();if(c>0&&usageToday().usd>=c&&!window.__capOverride){const e=new Error(`오늘 사용 한도($${c<0.1?c.toFixed(3):c.toFixed(2)})에 도달했어요. 내일 다시 하거나, ⚙️ 설정에서 한도를 바꿔 주세요.`);e.noRetry=true;e.cap=true;throw e;}}
function fmtUSD(x){return '$'+x.toFixed(x<0.1?3:2)+' (≈'+Math.round(x*USD_KRW).toLocaleString('ko-KR')+'원)';}
function paintUsage(){const u=usageToday();const c=capUSD();const el=$('usageChip');if(!el)return;
  el.textContent=`오늘 ${u.n}회 · ${'$'+u.usd.toFixed(u.usd<0.1?3:2)}`+(c>0?` / $${c}`:'');el.classList.toggle('warn',c>0&&u.usd>=c*0.8);}
function updateBadge(){const c=chain('std')[0];const auto=(localStorage.getItem(LS.prov)||'auto')==='auto';$('modelBadge').textContent=c?(auto?'⭐ ':'')+PROV[c.p].name.split(' ')[0]+' '+c.m:'⚠️ ⚙️설정에서 키 입력';}

// ===== 이미지 (사진/캡처) =====
let images=[];
function addImageFile(file){
  if(!file||!file.type.startsWith('image/'))return;
  const img=new Image();const url=URL.createObjectURL(file);
  img.onload=()=>{const max=1800;let w=img.naturalWidth,h=img.naturalHeight;const s=Math.min(1,max/Math.max(w,h));w=Math.round(w*s);h=Math.round(h*s);
    const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(img,0,0,w,h);
    const du=c.toDataURL('image/jpeg',0.9);images.push({mime:'image/jpeg',data:du.split(',')[1],url:du});URL.revokeObjectURL(url);renderThumbs();};
  img.src=url;
}
function renderThumbs(){const t=$(typeof TAB!=='undefined'&&TAB==='talk'?'wbThumbs':'thumbs');$('thumbs').replaceChildren();$('wbThumbs')&&$('wbThumbs').replaceChildren();t.replaceChildren();images.forEach((im,i)=>{const d=document.createElement('div');d.className='thumb';const g=document.createElement('img');g.src=im.url;const b=document.createElement('b');b.textContent='×';b.onclick=()=>{images.splice(i,1);renderThumbs();};d.append(g,b);t.appendChild(d);});}
$('btnCam').onclick=()=>$('fileCam').click();$('btnPick').onclick=()=>$('filePick').click();
$('fileCam').onchange=e=>{[...e.target.files].forEach(addImageFile);e.target.value='';};
$('filePick').onchange=e=>{[...e.target.files].forEach(addImageFile);e.target.value='';};
document.addEventListener('paste',e=>{for(const it of e.clipboardData?.items||[])if(it.type.startsWith('image/')){addImageFile(it.getAsFile());e.preventDefault();}});

// ===== 녹음 → 받아쓰기: Gemini 키 있으면 Gemini Transcribe(SOAP과 같은 방식), 없으면 OpenAI 음성인식 =====
let rec=null;
function sttEngine(){const s=localStorage.getItem(LS.stt)||'auto';if(s!=='auto'&&keyOf(s))return s;return keyOf('gemini')?'gemini':keyOf('openai')?'openai':null;}
async function toggleRec(btn,target,stEl){
  const st=stEl||$('recStatus');
  if(rec){rec.stop();return;}
  if(!sttEngine()){toast('🎤 음성 입력은 Gemini 또는 GPT 키가 있어야 해요 (⚙️설정)');st.textContent='🎤 음성 입력은 Gemini 또는 GPT(OpenAI) 키가 필요해요. 지금 키로는 글자·사진으로 입력해 주세요.';return;}
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:true});}catch(e){toast('🎤 마이크 권한이 필요해요');return;}
  const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported(m))||'';
  const r=new MediaRecorder(stream,mime?{mimeType:mime}:{});const chunks=[];
  r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  r.onstop=async()=>{stream.getTracks().forEach(t=>t.stop());const cancel=r._cancel;rec=null;btn.classList.remove('on');btn.textContent=btn.dataset.label;if(cancel)return;
    const blob=new Blob(chunks,{type:(r.mimeType||mime||'audio/webm')});st.innerHTML='🎧 받아쓰는 중<span class="dots"></span>';
    try{const t=await transcribe(blob);target.value=(target.value?target.value+'\n':'')+t;st.textContent='✅ 받아쓰기 완료 — 확인 후 보내세요.';}
    catch(e){st.textContent='❌ '+e.message;}};
  r.start(1000);rec=r;btn.dataset.label=btn.textContent;btn.classList.add('on');btn.textContent='⏹ 끝내기';st.textContent='🔴 녹음 중… 다 말하면 ⏹ 끝내기';
}
$('btnRec').onclick=()=>toggleRec($('btnRec'),$('problem'));
$('btnRec2').onclick=()=>toggleRec($('btnRec2'),$('followTxt'));
async function blobB64(b){return new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(String(f.result).split(',')[1]);f.onerror=rej;f.readAsDataURL(b);});}
async function geminiUpload(blob,mime,key){
  const base='https://generativelanguage.googleapis.com';
  const s=await fetch(`${base}/upload/v1beta/files`,{method:'POST',headers:{'x-goog-api-key':key,'X-Goog-Upload-Protocol':'resumable','X-Goog-Upload-Command':'start','X-Goog-Upload-Header-Content-Length':String(blob.size),'X-Goog-Upload-Header-Content-Type':mime,'Content-Type':'application/json'},body:JSON.stringify({file:{display_name:'hanna_audio_'+Date.now()}})});
  if(!s.ok)throw new Error('업로드 시작 실패 '+s.status);
  const u=s.headers.get('X-Goog-Upload-URL');if(!u)throw new Error('업로드 URL 없음');
  const up=await fetch(u,{method:'POST',headers:{'X-Goog-Upload-Offset':'0','X-Goog-Upload-Command':'upload, finalize'},body:blob});
  if(!up.ok)throw new Error('업로드 실패 '+up.status);
  let file=(await up.json()).file;
  for(let i=0;i<20&&file.state&&file.state!=='ACTIVE';i++){await new Promise(r=>setTimeout(r,1000));const g=await fetch(`${base}/v1beta/${file.name}`,{headers:{'x-goog-api-key':key}});if(g.ok)file=await g.json();}
  return file;
}
function interactionText(d){if(typeof d.output_text==='string'&&d.output_text)return d.output_text;let o='';for(const s of d.steps||[])for(const c of s.content||[])if(c.type==='text'&&c.text)o+=c.text;if(!o)for(const c of d.outputs||d.output||[])if(c.type==='text'&&c.text)o+=c.text;return o;}
const MATH_VOCAB=['타원','쌍곡선','포물선','초점','준선','장축','단축','점근선','벡터','내적','외적','정사영','이면각','삼수선','좌표공간','구의 방정식','미분','적분','극한','도함수','정적분','확률','조건부확률','이항분포','정규분포','시그마','루트','분의','제곱','세제곱','사인','코사인','탄젠트','로그','수열','등차수열','등비수열'];
async function transcribeGemini(blob,mime){
  const key=keyOf('gemini');
  const tx='gemini-3.5-transcribe';
  try{const f=await geminiUpload(blob,mime,key);
    try{const r=await fetch(`${GAPI}/interactions`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify({model:tx,input:[{type:'audio',uri:f.uri,mime_type:f.mimeType||mime}],generation_config:{transcription_config:{language_codes:['ko-KR'],custom_vocabulary:MATH_VOCAB}}})});
      const d=await r.json();if(!r.ok||d.error)throw new Error(d.error?.message||r.status);const t=interactionText(d).trim();if(t)return t;throw new Error('인식된 내용 없음');}
    finally{fetch(`${GAPI}/${f.name}`,{method:'DELETE',headers:{'x-goog-api-key':key}}).catch(()=>{});}
  }catch(e){console.warn('Gemini Transcribe 실패 → 백업',e);}
  const data=await blobB64(blob);
  const r=await fetch(`${GAPI}/models/gemini-flash-latest:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify({contents:[{role:'user',parts:[{inline_data:{mime_type:mime,data}},{text:'이 한국어 음성은 학생이 수학 문제나 질문을 읽은 것입니다. 들리는 그대로 받아쓰되, 수식은 읽기 쉬운 표기(예: x^2/25, √3)로 적으세요. 받아쓴 텍스트만 출력.'}]}]})});
  const d=await r.json();if(!r.ok)throw new Error('받아쓰기 실패: '+(d.error?.message||r.status));
  return (d.candidates?.[0]?.content?.parts||[]).map(p=>p.text||'').join('').trim();
}
async function transcribeOpenAI(blob,mime){
  const key=keyOf('openai');const ext=/mp4/.test(mime)?'m4a':/ogg/.test(mime)?'ogg':'webm';let last;
  for(const model of ['gpt-transcribe','gpt-4o-transcribe','whisper-1']){
    const fd=new FormData();fd.append('file',blob,'voice.'+ext);fd.append('model',model);fd.append('language','ko');fd.append('prompt','고등학교 수학 문제: '+MATH_VOCAB.slice(0,20).join(', '));
    const r=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+key},body:fd});
    const d=await r.json().catch(()=>({}));if(r.ok&&d.text)return d.text.trim();last=d.error?.message||r.status;if(r.status===401||/credit|quota|billing/i.test(String(last)))break;}
  throw new Error('OpenAI 음성인식 실패: '+last);
}
async function transcribe(blob){const mime=(blob.type||'audio/webm').split(';')[0];const e=sttEngine();if(!e)throw new Error('음성 인식용 키 없음');
  const order=[e,...['gemini','openai'].filter(x=>x!==e&&keyOf(x))];let last;   // 실패하면 키가 있는 다른 공급자로
  for(const x of order){try{return x==='gemini'?await transcribeGemini(blob,mime):await transcribeOpenAI(blob,mime);}catch(err){last=err;console.warn('받아쓰기 실패',x,err);}}
  throw last;}

// ===== 교육과정 (과목·단원) — 현행(2015 개정, ~2027학년도 수능) / 2022 개정(2028학년도 수능~) =====
const MATH15={
 '수학 I':['지수와 로그','지수함수와 로그함수','삼각함수','삼각함수의 그래프','사인법칙과 코사인법칙','등차수열과 등비수열','수열의 합','수학적 귀납법'],
 '수학 II':['함수의 극한','함수의 연속','미분계수와 도함수','도함수의 활용','부정적분','정적분','정적분의 활용'],
 '확률과 통계':['순열과 조합 (중복순열·중복조합·원순열)','이항정리','확률의 뜻과 활용','조건부확률 (독립·독립시행)','이산확률변수와 이항분포','연속확률변수와 정규분포','통계적 추정'],
 '미적분':['수열의 극한','급수','지수함수와 로그함수의 미분','삼각함수의 미분','여러 가지 미분법 (몫·합성·매개변수·음함수·역함수)','도함수의 활용','여러 가지 적분법 (치환·부분적분)','정적분의 활용 (넓이·부피·속도와 거리)'],
 '기하':['포물선','타원','쌍곡선','이차곡선과 직선 (접선)','벡터의 연산','평면벡터의 성분과 내적','벡터와 직선·원의 방정식','직선과 평면의 위치 관계','삼수선의 정리','정사영','공간좌표','구의 방정식'],
};
const MATH22={
 '공통수학1 (고1 내신)':['다항식의 연산','나머지정리','인수분해','복소수와 이차방정식','이차방정식과 이차함수','여러 가지 방정식과 부등식','합의 법칙과 곱의 법칙','순열과 조합','행렬과 그 연산'],
 '공통수학2 (고1 내신)':['평면좌표','직선의 방정식','원의 방정식','도형의 이동','집합','명제','함수','유리함수와 무리함수'],
 '대수':['지수와 로그','지수함수와 로그함수','삼각함수','삼각함수의 그래프','사인법칙과 코사인법칙','등차수열과 등비수열','수열의 합','수학적 귀납법'],
 '미적분I':['함수의 극한','함수의 연속','미분계수와 도함수','도함수의 활용','부정적분','정적분','정적분의 활용'],
 '확률과 통계':['순열과 조합 (원순열 제외)','이항정리','확률의 개념과 활용','조건부확률','확률분포','통계적 추정 (모평균·모비율)'],
 '미적분II (내신·진로선택)':['수열의 극한','급수','여러 가지 함수의 미분','여러 가지 미분법','도함수의 활용','여러 가지 적분법','정적분의 활용'],
 '기하 (내신·진로선택)':['이차곡선','공간도형','공간좌표','벡터의 연산','벡터의 성분과 내적 (공간벡터 포함)','벡터와 도형의 방정식 (직선·평면·구)'],
};
const ENG={'영어':['글의 목적·심경','주제·제목·요지·주장','도표·내용 일치','어법','어휘','빈칸 추론','무관한 문장','글의 순서','문장 삽입','요약문 완성','장문 독해','듣기','내신 본문 변형']};
const HIS={'한국사':['선사 시대와 고조선','삼국과 남북국','고려','조선 전기','조선 후기','근대 (개항~국권 피탈)','일제 강점기와 민족 운동','대한민국 수립과 6·25 전쟁','민주화와 경제 성장','통일 노력과 현대 사회']};
const L2=['어휘','문법','의사소통 표현','독해','문화'];
const LANG2=Object.fromEntries(['독일어 I','프랑스어 I','스페인어 I','중국어 I','일본어 I','러시아어 I','아랍어 I','베트남어 I','한문 I'].map(s=>[s,s==='한문 I'?['한자와 어휘','한문 문법·구조','한문 독해 (산문·시)','한문과 문화']:L2]));
const CURR={
 '2015':{label:'현행 (~2027학년도 수능)',areas:{
  '국어':{'독서':['인문·예술','사회·문화','과학·기술','주제 통합 (복합 지문)'],'문학':['현대시','고전시가','현대소설','고전소설','극·수필'],'화법과 작문':['화법','작문','화법·작문 통합'],'언어와 매체':['음운','단어·형태소','문장·문법 요소','중세 국어','매체']},
  '수학':MATH15,'영어':ENG,'한국사':HIS,
  '사회탐구':{'생활과 윤리':['현대의 삶과 실천 윤리','생명과 윤리','사회와 윤리','과학과 윤리','문화와 윤리','평화와 공존의 윤리'],'윤리와 사상':['인간과 윤리 사상','동양과 한국 윤리 사상','서양 윤리 사상','사회 사상'],'한국지리':['국토 인식과 지리 정보','지형 환경과 인간 생활','기후 환경과 인간 생활','거주 공간의 변화와 지역 개발','생산과 소비의 공간','인구 변화와 다문화 공간','우리나라의 지역 이해'],'세계지리':['세계화와 지역 이해','세계의 자연환경과 인간 생활','세계의 인문 환경과 인문 경관','몬순 아시아와 오세아니아','건조 아시아와 북부 아프리카','유럽과 북부 아메리카','사하라 이남 아프리카와 중남부 아메리카','평화와 공존의 세계'],'동아시아사':['동아시아 역사의 시작','동아시아 세계의 성립과 변화','동아시아 사회의 지속과 변화','동아시아의 근대화 운동과 반제국주의 민족 운동','오늘날의 동아시아'],'세계사':['인류의 출현과 문명의 발생','동아시아 지역의 역사','서아시아·인도 지역의 역사','유럽·아메리카 지역의 역사','제국주의와 두 차례 세계 대전','현대 세계의 변화'],'경제':['경제생활과 경제 문제','시장과 경제 활동','국가와 경제 활동','세계 시장과 교역','경제생활과 금융'],'정치와 법':['민주주의와 헌법','민주 국가와 정부','정치 과정과 참여','개인 생활과 법','사회생활과 법','국제 관계와 한반도'],'사회·문화':['사회·문화 현상의 탐구','개인과 사회 구조','문화와 일상생활','사회 계층과 불평등','현대의 사회 변동']},
  '과학탐구':{'물리학 I':['역학과 에너지','물질과 전자기장','파동과 정보 통신'],'화학 I':['화학의 첫걸음','원자의 세계','화학 결합과 분자의 세계','역동적인 화학 반응'],'생명과학 I':['생명 과학의 이해','사람의 물질대사','항상성과 몸의 기능 조절','유전','생태계와 상호 작용'],'지구과학 I':['고체 지구의 변화','유체 지구의 변화','우주의 신비'],'물리학 II':['역학적 상호 작용','전자기장','파동과 물질의 성질'],'화학 II':['물질의 세 가지 상태와 용액','반응엔탈피와 화학 평형','반응 속도와 촉매'],'생명과학 II':['생명 과학의 역사','세포의 특성','세포 호흡과 광합성','유전자의 발현과 조절','생물의 진화와 다양성','생명 공학 기술과 인간 생활'],'지구과학 II':['고체 지구의 변화','대기와 해양의 운동과 상호 작용','우주의 구조와 진화']},
  '제2외국어/한문':LANG2}},
 '2022':{label:'2022 개정 (2028학년도 수능~, 선택과목 없음)',areas:{
  '국어':{'화법과 언어':['화법','음운','단어','문장','담화'],'독서와 작문':['인문·예술','사회·문화','과학·기술','작문'],'문학':['현대시','고전시가','현대소설','고전소설','극·수필']},
  '수학':MATH22,'영어':ENG,'한국사':HIS,
  '사회탐구':{'통합사회':['통합적 관점','인간, 사회, 환경과 행복','자연환경과 인간','문화와 다양성','생활 공간과 사회','인권 보장과 헌법','사회 정의와 불평등','시장 경제와 지속 가능 발전','세계화와 평화','미래와 지속 가능한 삶']},
  '과학탐구':{'통합과학':['과학의 기초','물질과 규칙성','시스템과 상호 작용','변화와 다양성','환경과 에너지','과학과 미래 사회']},
  '제2외국어/한문':LANG2}},
};
function areaOf(subj){if(!subj)return '';for(const c of Object.values(CURR))for(const [a,subs] of Object.entries(c.areas))if(subs[subj])return a;return '';}
function unitsOf(curr,subj){for(const [a,subs] of Object.entries(CURR[curr].areas))if(subs[subj])return subs[subj];return [];}
const STYLE={
 '수학':'수학: 조건 정리 → 단계별 식 전개(각 단계에 "왜" 설명) → 검산. 수식은 LaTeX.',
 '국어':'국어: 반드시 지문 근거로 설명한다. 정답 근거가 되는 지문 문장을 "〈지문〉 …" 형태로 짧게 인용하고, 선지 ①~⑤를 하나씩 O/X와 이유로 분석한다. 문학은 화자·시적 상황·표현법·정서를, 문법은 개념과 예시를 정리한다.',
 '영어':'영어: 핵심 문장 직독직해(끊어 읽기), 주요 구문·문법 포인트, 어휘 표(단어 — 뜻), 정답 근거 문장과 오답 선지가 틀린 이유를 설명한다. 한국어로 설명.',
 '한국사':'한국사: 사료·자료의 핵심 단서(키워드)를 찾아 시대·사건을 특정하고, 선지 ①~⑤를 O/X와 이유로 분석, 관련 흐름(연표)을 짧게 정리한다.',
 '사회탐구':'사회탐구: 개념 정의 → 자료(표·그래프·사례·사상가 글) 해석 → 선지 ①~⑤ O/X 분석 → 헷갈리는 개념 비교.',
 '과학탐구':'과학탐구: 관련 개념·법칙 → 자료(그래프·표·실험) 해석 → 필요하면 계산(LaTeX) → 선지·보기(ㄱ,ㄴ,ㄷ) 판단 → 자주 하는 실수.',
 '제2외국어/한문':'제2외국어·한문: 원문 해석, 문법·어휘(발음·뜻) 정리, 의사소통 표현·문화 포인트, 정답 근거.',
};

// ===== 프롬프트 (과목별 설명 방식) =====
const DEFAULT_PROFILE='고2 / 2028학년도 수능';
function profile(){return localStorage.getItem('hm_profile')||DEFAULT_PROFILE;}
const is2028=()=>/2028/.test(profile());
function profileNote(){const p=profile();return `학생 정보: 한나는 ${p} 준비 중이다.`+(is2028()?` 2028학년도 수능은 2022 개정 교육과정 기준으로 선택과목 없이 공통 출제된다 — 국어(화법과 언어·독서와 작문·문학), 수학(대수·미적분I·확률과 통계), 영어, 한국사, 사회탐구(통합사회), 과학탐구(통합과학). 기하·미적분II는 수능 범위가 아니라 내신(진로선택)용이다. 이전 교육과정(2015 개정) 기출을 다룰 때는 2022 개정 범위에 맞게 변형·조정하고(예: 삭제된 내용 제외, 미적분I 범위로), 수능 범위 밖 내용이면 그렇다고 알려 준다.`:'');}
function outOfScope(subj){return is2028()&&/^(기하|미적분II|미적분$|물리학|화학|생명과학|지구과학|생활과 윤리|윤리와 사상|한국지리|세계지리|동아시아사|세계사|경제|정치와 법|사회·문화)/.test(subj||'');}
// ===== 📏 설명 길이: 간략 / 보통(기본) / 자세히 — 풀이·퀴즈 풀이·수업·읽기 대본에 모두 적용 =====
const LEN_LS='hm_len';const lenPref=()=>localStorage.getItem(LEN_LS)||'normal';
const LEN_RULE={short:'설명 길이: 【간략】 — 핵심 단계와 결정적인 식만. 단계마다 1~2줄, 개념 설명은 한 줄, 군더더기·반복 없이 전체를 짧게(평소의 절반 이하). 정답은 분명히.',
  normal:'설명 길이: 【보통】 — 단계별로 필요한 만큼만, 각 단계에 왜 그런지 한두 문장.',
  long:'설명 길이: 【자세히】 — 단계를 잘게 나누고 각 단계마다 왜 그런지, 헷갈리기 쉬운 점, 검산 방법, 가능하면 다른 풀이까지 친절하게.'};
const lenRule=()=>LEN_RULE[lenPref()]||LEN_RULE.normal;
function paintLen(){const v=lenPref();[...$('lenSeg').children].forEach(b=>b.classList.toggle('on',b.dataset.v===v));}
$('lenSeg').onclick=e=>{const b=e.target.closest('button');if(!b)return;localStorage.setItem(LEN_LS,b.dataset.v);paintLen();toast('📏 설명 길이: '+b.textContent);};
paintLen();
function systemPrompt(subj){
  const area=areaOf(subj);const fig=$('optFig').checked;const st=area?STYLE[area]:'과목을 먼저 판별하고 그 과목에 맞는 방식으로 설명한다.\n'+Object.values(STYLE).join('\n');
  return `너는 한국 고등학생 '한나'의 1:1 과외 선생님이다. 한나는 학원을 다니지 않고 혼자 공부한다. 친절하지만 정확하고, 부드러운 존댓말("~해요")로 설명한다.
범위: 한국 고등학교 교육과정(2015 개정·2022 개정)과 수능·내신. 교과서·평가원 용어와 표기, 풀이 방법을 우선 사용한다.
${profileNote()}
${subj?`과목: ${subj}${area&&area!==subj?` (${area})`:''}\n`:''}설명 방식: ${st}
${lenRule()}
정확성 규칙: 답을 내기 전에 속으로 끝까지 검토·검산한다(다른 방법으로 확인, 지문·자료 근거 재확인). 사진 속 문제는 글자·숫자·그림·자료를 정확히 읽고, 읽기 애매한 부분은 "사진에서 ○○로 읽었어요"라고 밝힌다. 객관식이면 보기 번호도 함께 답한다. 확실하지 않으면 솔직히 말한다. 없는 사실·인용·출처를 지어내지 않는다.
수식 표기: 수식은 LaTeX로, 인라인은 $...$, 독립 수식은 $$...$$ 로 쓴다. (\\( \\) 나 \\[ \\] 쓰지 말 것. 화폐 기호 $는 쓰지 말 것)
${fig&&(!area||area==='수학'||area==='과학탐구')?`그림: 도형·좌표·그래프·실험 장치처럼 그림이 이해에 도움이 되면, 간단하고 정확한 SVG 그림 하나를 \`\`\`svg 코드블록으로 넣는다(viewBox 사용, 너비 360 정도, 흰 배경, 라벨 표시, 스크립트 금지). 필요 없으면 넣지 않는다.`:'그림(SVG)은 꼭 필요할 때만 넣는다.'}`;
}
function firstPrompt(text,mode,subject){
  const area=areaOf(subject);const subj=subject?`과목: ${subject}\n`:'과목: 자동 판별 — 첫 줄에 "과목: ○○"이라고 판별 결과를 적어 주세요.\n';
  const body=text||'(첨부한 사진의 문제)';
  if(mode==='hint') return `${subj}[힌트 모드] 한나가 스스로 풀어 보고 싶어 해요. 정답과 전체 풀이는 절대 알려주지 말고 아래 형식으로만 답하세요.
## 📌 문제 이해
묻는 것과 주어진 조건·자료${area==='국어'||area==='영어'?'·지문의 구조':''}를 정리.
## 💡 힌트 1
가장 작은 첫 단서(어디를 보면/어떤 개념을 떠올리면 좋은지).
## 💡 힌트 2
조금 더 구체적인 방향. 단, 정답이나 결정적 근거는 쓰지 않기.
## 🔑 관련 개념
핵심 개념 1~2개를 짧게.
마지막에 "막히면 '다음 힌트' 또는 '전체 풀이'라고 말해 주세요."라고 덧붙이세요.

문제:
${body}`;
  const step=area==='수학'||!area?'**1단계**, **2단계** … 처럼 번호를 붙여, 각 단계마다 "무엇을 왜 하는지"와 식을 함께. 계산은 생략 없이. (수학이 아니면 근거 → 선지 분석 순서로)'
    :area==='과학탐구'?'자료 해석과 필요한 계산을 단계별로, 그다음 선지(또는 ㄱ·ㄴ·ㄷ 보기)를 하나씩 O/X와 이유로.'
    :'정답의 근거(지문·자료 인용)를 먼저 제시하고, 선지 ①~⑤를 하나씩 O/X와 이유로 분석.';
  if(lenPref()==='short')return `${subj}다음 문제를 【간략】하게 풀어 주세요. 아래 형식만, 전체 10줄 안팎(평소 해설의 절반 이하). 문제 다시 정리·인사·검산 과정·다른 풀이·격려 문장은 쓰지 마세요.
## ✏️ 핵심 풀이
${area==='수학'||!area?'결정적인 식과 단계만 번호로 3~5줄 (각 줄 한 문장 + 식).':'정답 근거 1~2줄 + 오답 선지는 한 줄씩 핵심만.'}
## 🔑 포인트
한 줄.
## ✅ 정답
> **정답: ...** (객관식이면 번호 포함)

문제:
${body}`;
  return `${subj}다음 문제를 아래 형식으로 풀이·해설해 주세요.${lenPref()==='long'?' 【자세히】: 각 단계의 이유, 헷갈리기 쉬운 점, 검산, 가능하면 다른 풀이까지.':''}
## 📌 문제 이해
묻는 것과 주어진 조건·자료를 간단히 정리(사진이면 읽은 내용 포함).
## 🧭 접근 방법
어떤 개념/전략으로 풀지 한두 줄.
## ✏️ ${area==='수학'||!area?'단계별 풀이':'근거와 선지 분석'}
${step}${area==='영어'?'\n핵심 문장 직독직해와 어휘 표도 포함.':''}
## 🔑 핵심 개념
꼭 기억할 개념·공식·표현과 자주 하는 실수.
## ✅ 정답
> **정답: ...** (객관식이면 번호 포함)

문제:
${body}`;
}

// ===== 렌더링 (수식 보호 → markdown → KaTeX, SVG 정화) =====
let SVG_N=0;
function sanitizeSvg(s){
  const doc=new DOMParser().parseFromString(s,'image/svg+xml');const svg=doc.documentElement;
  if(!svg||svg.nodeName.toLowerCase()!=='svg'||doc.querySelector('parsererror'))return '';
  svg.querySelectorAll('script,foreignObject,iframe,image,use,a,animate,set').forEach(n=>n.remove());
  svg.querySelectorAll('*').forEach(n=>{[...n.attributes].forEach(a=>{if(/^on/i.test(a.name)||/href/i.test(a.name)||/javascript:/i.test(a.value))n.removeAttribute(a.name);});});
  [...svg.attributes].forEach(a=>{if(/^on/i.test(a.name))svg.removeAttribute(a.name);});
  // 그림 안 id는 고유 접두사로 바꿔서(화살표 marker 등은 살리고) 앱 요소와 겹치지 않게
  const pre='hmf'+(++SVG_N)+'-';const ids=new Set();
  svg.querySelectorAll('[id]').forEach(n=>{const v=n.getAttribute('id').replace(/[^\w-]/g,'');ids.add(v);n.setAttribute('id',pre+v);});
  svg.querySelectorAll('*').forEach(n=>{[...n.attributes].forEach(a=>{if(/url\(\s*#/.test(a.value))n.setAttribute(a.name,a.value.replace(/url\(\s*#([\w-]+)\s*\)/g,(m,id)=>ids.has(id)?`url(#${pre}${id})`:'none'));});});
  return new XMLSerializer().serializeToString(svg);
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
// ===== 🔒 AI 출력 정화: DOMPurify(고정 버전+SRI) — 태그·속성 화이트리스트, 이벤트 핸들러·javascript:·외부 리소스 차단 =====
const PURIFY_CFG={USE_PROFILES:{html:true,svg:true,mathMl:true},
  FORBID_TAGS:['style','script','form','input','button','textarea','select','option','iframe','frame','object','embed','link','meta','base','img','picture','source','video','audio','track','image','use','foreignObject','animate','animateMotion','animateTransform','set','feImage','dialog','template','slot','portal','marquee','noscript'],
  FORBID_ATTR:['action','formaction','srcset','src','xlink:href','ping','background','poster','autofocus','tabindex','name','form','target','srcdoc'],
  ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:true,ALLOW_UNKNOWN_PROTOCOLS:false,SAFE_FOR_TEMPLATES:false,WHOLE_DOCUMENT:false,RETURN_TRUSTED_TYPE:false};
let PURIFY_OK=false;
if(window.DOMPurify&&DOMPurify.isSupported){PURIFY_OK=true;
  DOMPurify.addHook('uponSanitizeAttribute',(node,data)=>{const n=data.attrName,v=String(data.attrValue||'');
    const badUrl=x=>/url\s*\(/i.test(x)&&!/^\s*url\(\s*#hmf\d+-[\w-]+\s*\)\s*$/i.test(x);
    if(/^on/i.test(n)){data.keepAttr=false;return;}
    if(n==='id'){if(!/^hmf\d+-[\w-]+$/.test(v))data.keepAttr=false;return;}   // 그림 내부용 id만 (DOM 덮어쓰기 방지)
    if(n==='style'&&(/expression\s*\(|@import|behavior|javascript:|-moz-binding/i.test(v)||/url\s*\(/i.test(v))){data.keepAttr=false;return;}
    if(n==='href'){if(!/^https?:\/\//i.test(v.trim())&&!/^#hmf\d+-/.test(v.trim()))data.keepAttr=false;return;}
    if(badUrl(v)){data.keepAttr=false;}});
  DOMPurify.addHook('afterSanitizeAttributes',node=>{if(node.tagName==='A'){if(node.getAttribute('href')){node.setAttribute('target','_blank');node.setAttribute('rel','noopener noreferrer nofollow');}}});}
// HTML 문자열 → 안전한 HTML 문자열. DOMPurify가 없으면(오프라인 첫 실행 등) 글자 그대로만 보여 줌.
function safeHTML(html){if(!PURIFY_OK)return '<pre style="white-space:pre-wrap">'+esc(String(html).replace(/<[^>]*>/g,''))+'</pre>';return DOMPurify.sanitize(String(html),PURIFY_CFG);}
function setHTML(el,html){el.innerHTML=safeHTML(html);return el;}
const MD_RENDERER=(()=>{const r=new marked.Renderer();r.html=t=>esc(typeof t==='string'?t:(t&&t.text)||'');return r;})();
function renderRaw(md){
  const store=[];const ph=i=>`QZM${i}QZ`;
  md=md.replace(/```svg\s*([\s\S]*?)```/g,(_,s)=>{store.push({svg:s});return '\n\n'+ph(store.length-1)+'\n\n';});
  md=md.replace(/```svg[\s\S]*$/,'\n\n(그림 그리는 중…)\n');
  md=md.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g,(_,a,b)=>{store.push({tex:a??b,d:true});return ph(store.length-1);});
  md=md.replace(/\\\(([\s\S]+?)\\\)|\$([^\$\n]+?)\$/g,(_,a,b)=>{store.push({tex:a??b,d:false});return ph(store.length-1);});
  md=md.replace(/\*\*([^*\n]+?)\*\*/g,'QZBO$1QZBC');
  // 모델이 쓴 원시 HTML은 글자로 보이게(마크다운 html 토큰 → 이스케이프), 최종 결과는 DOMPurify로 한 번 더 정화
  let html=marked.parse(md,{breaks:true,renderer:MD_RENDERER}).replace(/QZBO/g,'<strong>').replace(/QZBC/g,'</strong>');
  return html.replace(/QZM(\d+)QZ/g,(_,i)=>{const it=store[+i];if(it.svg!==undefined){const s=sanitizeSvg(it.svg.trim());return s?`<div class="fig">${s}</div>`:'';}
    try{return katex.renderToString(it.tex.trim(),{displayMode:it.d,throwOnError:false,strict:false,trust:false,maxExpand:500});}catch(e){return esc(it.tex);}});
}
function render(md){return safeHTML(renderRaw(String(md??'')));}

// ===== 회사별 호출 (스트리밍) — 대화는 공통 형식 {role:'user'|'assistant', text, images[], ocr} =====
async function* sse(r){const rd=r.body.getReader();const dec=new TextDecoder();let buf='';
  while(true){const {done,value}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});let i;
    while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!line.startsWith('data:'))continue;const s=line.slice(5).trim();if(!s||s==='[DONE]')continue;try{yield JSON.parse(s);}catch(e){}}}}
function msgText(m,useImg){return (m.images?.length&&!useImg&&m.ocr?`[사진 속 문제 — 다른 AI가 읽어 옮긴 내용]\n${m.ocr}\n\n`:'')+m.text;}
function buildReq(p,model,msgs,vis,sys,o){
  o=o||{};const MAX=o.max||16000;const fast=!!o.fast;
  if(p==='gemini')return [`${GAPI}/models/${model}:streamGenerateContent?alt=sse`,{'x-goog-api-key':keyOf(p)},
    {systemInstruction:{parts:[{text:sys}]},contents:msgs.map(m=>({role:m.role==='assistant'?'model':'user',parts:[...(vis?(m.images||[]).map(im=>({inline_data:{mime_type:im.mime,data:im.data}})):[]),{text:msgText(m,vis)}]})),generationConfig:{maxOutputTokens:MAX,...(fast&&/^gemini-[3-9]/.test(model)?{thinkingConfig:{thinkingLevel:'low'}}:{})}}];
  if(p==='anthropic')return ['https://api.anthropic.com/v1/messages',{'x-api-key':keyOf(p),'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
    {model,max_tokens:MAX,stream:true,...(fast?{output_config:{effort:'low'}}:{}),system:sys,messages:msgs.map(m=>({role:m.role,content:[...(vis?(m.images||[]).map(im=>({type:'image',source:{type:'base64',media_type:im.mime,data:im.data}})):[]),{type:'text',text:msgText(m,vis)}]}))}];
  const oa=msgs.map(m=>({role:m.role,content:(vis&&m.images?.length)?[...m.images.map(im=>({type:'image_url',image_url:{url:`data:${im.mime};base64,${im.data}`}})),{type:'text',text:m.text}]:msgText(m,vis)}));
  if(p==='openai')return ['https://api.openai.com/v1/chat/completions',{Authorization:'Bearer '+keyOf(p)},{model,stream:true,stream_options:{include_usage:true},max_completion_tokens:MAX,messages:[{role:'system',content:sys},...oa]}];
  return ['https://api.deepseek.com/chat/completions',{Authorization:'Bearer '+keyOf(p)},{model,stream:true,stream_options:{include_usage:true},...(fast?{thinking:{type:'disabled'}}:{}),max_tokens:MAX,messages:[{role:'system',content:sys},...oa]}];
}
function deltaOf(p,j){
  if(j.error)throw new Error(j.error.message||JSON.stringify(j.error));
  if(p==='gemini')return (j.candidates?.[0]?.content?.parts||[]).filter(x=>x.text&&!x.thought).map(x=>x.text).join('');
  if(p==='anthropic')return j.type==='content_block_delta'&&j.delta?.type==='text_delta'?j.delta.text:'';
  return j.choices?.[0]?.delta?.content||'';
}
function finishOf(p,j,u){const f=p==='gemini'?j.candidates?.[0]?.finishReason:p==='anthropic'?(j.delta?.stop_reason||j.message?.stop_reason):j.choices?.[0]?.finish_reason;if(f)u.finish=f;}
function usageOf(p,j,u){finishOf(p,j,u);
  if(p==='gemini'&&j.usageMetadata){const m=j.usageMetadata;u.in=m.promptTokenCount||u.in;u.out=(m.candidatesTokenCount||0)+(m.thoughtsTokenCount||0)||u.out;}
  else if(p==='anthropic'){if(j.type==='message_start'&&j.message?.usage)u.in=(j.message.usage.input_tokens||0)+(j.message.usage.cache_read_input_tokens||0);if(j.usage?.output_tokens)u.out=j.usage.output_tokens;}
  else if(j.usage){u.in=j.usage.prompt_tokens||u.in;u.out=j.usage.completion_tokens||u.out;}}
// o: {fast, kind, max, signal}
async function streamCall(p,model,msgs,vis,onText,sys,o){
  o=o||{};capCheck();
  const [url,h,body]=buildReq(p,model,msgs,vis,sys||systemPrompt(),o);
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify(body),signal:o.signal});
  if(!r.ok){const d=await r.json().catch(()=>({}));const msg=d.error?.message||d.message||('HTTP '+r.status);const e=new Error(msg);e.status=r.status;throw e;}
  let out='';const u={in:0,out:0};
  try{for await(const j of sse(r)){usageOf(p,j,u);const t=deltaOf(p,j);if(t){out+=t;onText&&onText(out);}}}
  finally{if(!u.in)u.in=Math.round(JSON.stringify(body).length/2.5);if(!u.out)u.out=Math.round(out.length/1.5);
    o.finish=u.finish||'';o.truncated=/MAX_TOKENS|max_tokens|^length$/i.test(o.finish);track(p,model,(o.kind||'')+(o.truncated?' ✂️잘림':''),u.in,u.out);}
  if(!out.trim())throw new Error('빈 응답'+(o.finish?` (${o.finish})`:''));return out;
}
// 사진을 못 보는 모델(예: DeepSeek V4 Pro)용: 사진을 볼 수 있는 다른 키로 문제를 글로 옮김
async function ocrFor(m,except){
  if(m.ocr)return m.ocr;
  const cands=[];ORDER.filter(p=>keyOf(p)&&p!==except).forEach(p=>{const sm=stdModel(p);const v=visOf(p,sm)?{id:sm}:listOf(p).find(x=>x.vis);if(v)cands.push({p,m:v.id});});
  if(keyOf(except)){const v=listOf(except).find(x=>x.vis);if(v)cands.push({p:except,m:v.id});}
  const area=areaOf((typeof TAB!=='undefined'&&TAB==='quiz'?Q?.subject:TAB==='talk'?WB.subject:current?.subject)||'');
  const how={'수학':'수식은 LaTeX($...$)로, 보기 ①~⑤와 [2점]/[3점]/[4점] 배점 표시 포함. 그림이 있으면 점·선분·길이·각·좌표·라벨·눈금을 [그림 설명]으로 자세히.',
    '국어':'지문을 한 글자도 바꾸지 말고 줄바꿈·문단 구분 그대로. (가)(나)·[A] 같은 표시, 밑줄·굵은 글씨 부분은 <밑줄>…</밑줄>처럼 표시. 발문·<보기>·선지 ①~⑤ 전부.',
    '영어':'영어 지문은 철자·문장부호 그대로, 밑줄·빈칸(____)·번호 표시 유지. 발문(한국어)과 선지 전부.',
    '과학탐구':'표는 행·열을 그대로 마크다운 표로, 그래프는 축 이름·단위·눈금·주요 점의 값을 [그래프 설명]으로, 실험 조건·단위 빠짐없이. 보기 ㄱ·ㄴ·ㄷ과 선지 전부.',
    '사회탐구':'자료(사료·표·지도·대화문)를 그대로 옮기고 표는 마크다운 표로, 지도·그림은 [자료 설명]으로. 보기 ㄱ·ㄴ·ㄷ과 선지 전부.',
    '한국사':'사료 원문 그대로, 밑줄 친 부분 표시, 사진·지도는 [자료 설명]으로. 선지 전부.'}[area]||'수식은 LaTeX($...$), 지문·자료·보기·선지는 빠짐없이 그대로, 그림·표는 [그림 설명]/마크다운 표로.';
  const ask={role:'user',text:`사진 속 문제를 풀지 말고, 빠짐없이 정확히 글로 옮겨 주세요. 읽기 애매한 글자는 [?]로 표시하세요.\n${how}`,images:m.images};
  for(const c of cands){try{const t=await streamCall(c.p,c.m,[ask],true,()=>{},undefined,{kind:'사진 읽기'});m.ocr=t;m.ocrBy=c.p;return t;}catch(e){console.warn('OCR 실패',c,e);}}
  return null;
}
// opt: {tier:'fast'|'std'|'top', kind, exclude:[회사], prefer:[회사], strict, signal, max}
async function callAI(onText,onStatus,msgs,sys,opt){
  opt=opt||{};msgs=msgs||convo;capCheck();
  if(!haveKeys().length)throw new Error('⚙️ 설정에서 API 키를 하나 이상 넣어 주세요.');
  // 모델 목록은 요청 경로에서 기다리지 않음(캐시/기본값 사용, 갱신은 뒤에서)
  if(!window.__refreshing){window.__refreshing=true;refreshAll(false).finally(()=>{window.__refreshing=false;});}
  const hasImg=msgs.some(m=>m.images?.length);const errs=[];
  const skip=new Set();const C=chain(opt.tier,opt);
  for(let ci=0;ci<C.length;ci++){const {p,m,fast}=C[ci];if(skip.has(p)||isBad(p,m))continue;
    let vis=visOf(p,m);
    try{
      if(hasImg&&!vis){onStatus&&onStatus(`📷 ${m}은(는) 사진을 못 봐서, 다른 AI로 사진 속 문제를 먼저 읽는 중…`);
        for(const msg of msgs)if(msg.images?.length&&!msg.ocr){const t=await ocrFor(msg,p);if(!t)throw Object.assign(new Error('사진을 읽을 수 있는 모델/키가 없어요. Gemini·Claude·GPT 키를 넣거나 문제를 글로 입력해 주세요.'),{noRetry:true});}}
      onStatus&&onStatus(null);
      const so={fast,kind:opt.kind,signal:opt.signal,max:opt.max};const text=await streamCall(p,m,msgs,vis,onText||(()=>{}),sys,so);return {text,p,m,finish:so.finish,truncated:so.truncated};
    }catch(e){if(e.cap||e.name==='AbortError')throw e;errs.push(`${PROV[p].name} ${m}: ${e.message}`);
      // 인증·잔액·권한 오류면 같은 회사의 다른 모델은 건너뜀
      if(e.status===401||e.status===402||e.status===403||/credit|balance|quota|insufficient|billing|api key|permission|unauthori/i.test(e.message)){skip.add(p);keyStatus[p]='❌ '+e.message.slice(0,80);}
      if(e.status===404||(e.status===400&&/model.*(not|invalid|exist|found|support)|not.*model/i.test(e.message))){
        // 고른 모델이 없어졌으면: 표시해 두고 → 같은 회사의 다음 최신 모델로 바로 재시도 → 목록은 뒤에서 새로 받기
        markBad(p,m);const m2=tierModel(p,opt.tier==='top'?'top':'std');if(m2&&m2!==m&&!C.some(x=>x.p===p&&x.m===m2))C.splice(ci+1,0,{p,m:m2,fast});
        refreshModels(p,true).then(updateBadge).catch(()=>{});}}
  }
  throw new Error(errs.join('\n')||'응답 실패');
}

// ===== 대화 =====
let convo=[];let busy=false;let current=null;
function addMsg(cls){const d=document.createElement('div');d.className='msg '+cls;$('chat').appendChild(d);return d;}
const THINK='<p>🤔 생각하는 중<span class="dots"></span> <span class="hint"><span class="secs"></span>(어려운 문제는 1~2분 걸릴 수 있어요)</span></p>';
setInterval(()=>{document.querySelectorAll('.secs').forEach(e=>{const t=+(e.dataset.t||(e.dataset.t=Date.now()));e.textContent=Math.round((Date.now()-t)/1000)+'초 · ';});},1000);
async function ask(text,imgs,displayText,opt){opt=opt||{};
  if(busy)return;busy=true;$('btnSolve').disabled=true;$('btnAsk').disabled=true;
  const u=addMsg('user');imgs.forEach(im=>{const g=document.createElement('img');g.src=im.url;u.appendChild(g);});
  const pEl=document.createElement('div');pEl.textContent=displayText??text;u.appendChild(pEl);
  convo.push({role:'user',text,images:imgs.map(({mime,data})=>({mime,data}))});
  const a=addMsg('');const box=document.createElement('div');box.className='ans';box.innerHTML=THINK;
  const meta=document.createElement('div');meta.className='meta';a.append(box,meta);a.scrollIntoView({behavior:'smooth',block:'start'});
  const t0=Date.now();let raf=0;
  try{
    const res=await callAI(txt=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;box.innerHTML=render(txt);});},
      s=>{box.innerHTML=s?'<p>'+esc(s)+'<span class="dots"></span></p>':THINK;},convo,systemPrompt(current?.subject),{tier:opt.tier||'std',kind:opt.tier==='top'?'풀이(강한 AI)':convo.length>1?'후속 질문':'풀이'});
    cancelAnimationFrame(raf);box.innerHTML=render(res.text+(res.truncated?"\n\n> ⚠️ 답이 너무 길어서 중간에 잘렸어요. 아래 칸에 '이어서 설명해줘'라고 보내 주세요.":''));
    convo.push({role:'assistant',text:res.text});
    const ocrBy=convo.find(m=>m.ocrBy)?.ocrBy;
    meta.textContent=`${opt.tier==='top'?'🚀 ':''}${PROV[res.p].name} ${res.m} · ${Math.round((Date.now()-t0)/1000)}초`+(ocrBy?` · 📷 사진 읽기: ${PROV[ocrBy].name}`:'');meta.dataset.model=res.m;
    maybeAutoRead(addListen(a,res.text,'해설'));addChips(a);saveHistory();
  }catch(e){convo.pop();box.innerHTML='<p class="err">❌ '+esc(e.message)+'</p>';}
  finally{busy=false;$('btnSolve').disabled=false;$('btnAsk').disabled=false;$('followBar').style.display='block';}
}
function askStronger(){if(busy)return;let i=convo.length-1;if(convo[i]?.role==='assistant')i--;const u=convo[i];if(!u||u.role!=='user')return;
  convo=convo.slice(0,i);const imgs=(u.images||[]).map(im=>({...im,url:'data:'+im.mime+';base64,'+im.data}));
  ask(u.text,imgs,'🚀 더 강한 AI로 다시 풀기',{tier:'top'});}
function addChips(where){
  document.querySelectorAll('.chips').forEach(c=>c.remove());
  const hint=current?.mode==='hint';
  const list=hint?['다음 힌트','내가 푼 답 확인해줘','전체 풀이 보여줘']:['이 단계 왜 그래?','더 쉽게 설명해줘','다른 풀이도 있어?','비슷한 문제 내줘'];
  const c=document.createElement('div');c.className='chips';
  list.forEach(t=>{const b=document.createElement('button');b.className='chip';b.textContent=t;b.onclick=()=>{
    if(t==='이 단계 왜 그래?'){$('followTxt').value='○단계에서 왜 그렇게 되는지 모르겠어요: ';$('followTxt').focus();return;}
    if(t==='내가 푼 답 확인해줘'){$('followTxt').value='제 답은 ___ 이에요. 맞았는지, 틀렸다면 어디서 틀렸는지 알려주세요(정답은 아직 말하지 말고).';$('followTxt').focus();return;}
    let q=t;if(t==='전체 풀이 보여줘')q=firstPrompt('위 문제','full',current?.subject||'').replace(/문제:\n위 문제$/,'위 문제를 이 형식으로 풀어 주세요.');
    if(t==='비슷한 문제 내줘')q='이 문제와 같은 개념을 쓰는 비슷한 난이도의 연습 문제 1개를 내 주세요. 정답과 풀이는 제가 요청할 때까지 숨겨 주세요.';
    ask(q,[],t);};c.appendChild(b);});
  const sb=document.createElement('button');sb.className='chip';sb.textContent='🚀 더 강한 AI로 다시';sb.title='가장 강한 모델로 이 질문을 다시 풀어요 (요금이 더 나와요)';sb.onclick=askStronger;c.appendChild(sb);
  const nb=document.createElement('button');nb.className='chip';nb.style.cssText='background:var(--acc);color:#fff;border-color:var(--acc)';nb.textContent='🆕 새 문제';nb.onclick=resetSolve;c.appendChild(nb);
  where.appendChild(c);
}
$('btnSolve').onclick=()=>{
  const text=$('problem').value.trim();if(!text&&!images.length){toast('문제를 입력하거나 사진을 넣어 주세요');return;}
  if(!haveKeys().length){openSettings();return;}
  const mode=$('modeSeg').querySelector('.on').dataset.v;const subject=$('subject').value;
  convo=[];$('chat').replaceChildren();current={id:Date.now(),title:(text||'📷 사진 문제').slice(0,60),mode,subject};
  ask(firstPrompt(text,mode,subject),images.slice(),text||'(사진 문제)'+(mode==='hint'?' · 💡힌트만':''));
  images=[];renderThumbs();$('problem').value='';
};
$('btnAsk').onclick=()=>{const t=$('followTxt').value.trim();if(!t)return;$('followTxt').value='';ask(t,[]);};
$('followTxt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('btnAsk').click();}});
$('modeSeg').onclick=e=>{const b=e.target.closest('button');if(!b)return;[...$('modeSeg').children].forEach(x=>x.classList.toggle('on',x===b));};
function resetSolve(){if(rec){rec._cancel=true;rec.stop();}convo=[];current=null;images=[];renderThumbs();$('problem').value='';$('followTxt').value='';
  $('recStatus').textContent='화면 캡처는 Ctrl+V(붙여넣기)로도 넣을 수 있어요.';$('chat').replaceChildren();$('followBar').style.display='none';window.scrollTo({top:0,behavior:'smooth'});setTimeout(()=>$('problem').focus(),300);}
$('btnNew').onclick=()=>{if(TAB==='quiz')resetQuiz();else resetSolve();toast('🆕 새 문제를 넣어 주세요');};

// ===== 기록 (텍스트만, 이 기기에 최근 30개) =====
function saveHistory(){if(!current)return;const h=loadJSON(LS.hist,[]).filter(x=>x.id!==current.id);
  const slim=convo.map(m=>({role:m.role,text:(m.ocr?`[사진 속 문제]\n${m.ocr}\n\n`:'')+m.text}));h.unshift({...current,convo:slim,t:Date.now()});
  try{localStorage.setItem(LS.hist,JSON.stringify(h.slice(0,30)));}catch(e){}}
$('btnHist').onclick=()=>{const l=$('histList');l.replaceChildren();const h=loadJSON(LS.hist,[]);if(!h.length)l.textContent='아직 기록이 없어요.';
  h.forEach(x=>{const a=document.createElement('a');a.textContent=new Date(x.t).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+' · '+x.title;
    a.onclick=()=>{dlgHist.close();
      convo=x.convo.map(m=>({role:m.role==='model'?'assistant':m.role,text:m.text??(m.parts||[]).map(p=>p.text).join('')}));
      current={id:x.id,title:x.title,mode:x.mode};$('chat').replaceChildren();
      convo.forEach((m,i)=>{const d=addMsg(m.role==='user'?'user':'');
        if(m.role==='user'){d.textContent=i===0?x.title:m.text;}else{const b=document.createElement('div');b.className='ans';b.innerHTML=render(m.text);d.appendChild(b);addListen(d,m.text,'해설');}});
      const last=$('chat').lastElementChild;if(last)addChips(last);$('followBar').style.display='block';};l.appendChild(a);});dlgHist.showModal();};

// ===== 설정 =====
function buildKeyFields(){const box=$('keyFields');box.replaceChildren();
  ORDER.forEach(p=>{const lab=document.createElement('label');lab.innerHTML=`${PROV[p].name} 키 <a href="${PROV[p].url}" target="_blank" rel="noopener" style="font-weight:400;font-size:12px">발급</a> <span class="hint" id="st_${p}"></span>`;
    const row=document.createElement('div');row.className='row';row.style.gap='6px';
    const inp=document.createElement('input');inp.type='password';inp.id='key_'+p;inp.placeholder=keyOf(p)?'저장됨 ••••'+keyOf(p).slice(-4)+' (바꾸려면 새 키 입력)':PROV[p].ph;inp.autocomplete='off';inp.spellcheck=false;inp.value='';inp.style.flex='1';
    const eye=document.createElement('button');eye.type='button';eye.className='btn';eye.textContent='👁';eye.title='잠깐 보기';eye.onclick=()=>{if(inp.type==='text'){inp.type='password';if(inp.dataset.peek){inp.value='';delete inp.dataset.peek;}return;}
      if(!inp.value&&keyOf(p)){inp.value=keyOf(p);inp.dataset.peek='1';}inp.type='text';
      setTimeout(()=>{inp.type='password';if(inp.dataset.peek){inp.value='';delete inp.dataset.peek;}},5000);};
    inp.oninput=()=>{delete inp.dataset.peek;delete inp.dataset.del;};
    const del=document.createElement('button');del.type='button';del.className='btn';del.textContent='✕';del.title='이 키 지우기(저장 시)';del.style.display=keyOf(p)?'':'none';
    del.onclick=()=>{inp.value='';delete inp.dataset.peek;inp.dataset.del='1';inp.placeholder='저장하면 이 키를 지워요';};
    row.append(inp,eye,del);box.append(lab,row);});
  paintStatus();}
function paintStatus(){ORDER.forEach(p=>{const s=$('st_'+p);if(!s)return;s.textContent=!keyOf(p)?'':keyStatus[p]==='ok'?'✅ 연결됨':(keyStatus[p]||'');s.style.color=keyStatus[p]==='ok'?'var(--ok)':'var(--bad)';});}
function saveKeys(){let changed=false;ORDER.forEach(p=>{const el=$('key_'+p);const v=el.dataset.peek?keyOf(p):el.value.trim();if(!v&&!el.dataset.del)return;   // 빈칸 = 그대로 유지
    if(v!==keyOf(p)){changed=true;if(v)localStorage.setItem('hm_key_'+p,v);else localStorage.removeItem('hm_key_'+p);localStorage.removeItem('hm_models_'+p);delete keyStatus[p];}});return changed;}
function fillProv(){const s=$('setProv');const cur=localStorage.getItem(LS.prov)||'auto';s.replaceChildren();
  const add=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;s.appendChild(o);};
  add('auto','⭐ 자동 — 가장 좋은 걸 쓰고, 실패하면 다른 키로');ORDER.forEach(p=>add(p,PROV[p].name+(keyOf(p)?'':' (키 없음)')));s.value=cur;fillModel();}
function fillModel(){const p=$('setProv').value;const s=$('setModel');s.replaceChildren();
  const add=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;s.appendChild(o);};
  if(p==='auto'){add('auto','회사별 최신·최강 모델 자동');s.disabled=true;
    const c=chain();$('modelInfo').textContent=c.length?'시도 순서: '+c.map(x=>PROV[x.p].name.split(' ')[1]+' '+x.m).join(' → '):'키를 넣고 저장하면 모델 목록을 불러와요.';return;}
  s.disabled=false;const l=listOf(p);const cur=localStorage.getItem('hm_model_'+p)||'auto';
  add('auto','⭐ 자동 (최신·최강) — 지금: '+(l[0]?.id||'-'));customOf(p).forEach(m=>add(m,'🔧 '+m));
  l.forEach(m=>add(m.id,m.id+(m.vis?'':' (사진 X)')));s.value=[...s.options].some(o=>o.value===cur)?cur:'auto';
  const live=loadJSON('hm_models_'+p,null);
  $('modelInfo').textContent=!keyOf(p)?'이 회사 키가 없어요.':live?`모델 ${live.list.length}개 확인 (${new Date(live.t).toLocaleString('ko-KR')}) · ‘⭐ 자동’은 새 모델이 나오면 코드 수정 없이 자동 전환돼요.`:'저장하면 모델 목록을 불러와요.';}
$('setProv').onchange=fillModel;
function paintUsageInfo(){const u=usageToday();$('usageInfo').textContent=`오늘 ${u.n}회 · 예상 ${fmtUSD(u.usd)}`;
  const by=Object.entries(u.by||{}).sort((a,b)=>b[1].usd-a[1].usd).map(([m,x])=>`${m} ${x.n}회 $${x.usd.toFixed(3)}`).join(' · ');$('usageBy').textContent=by?'모델별: '+by:'';
  const box=$('tierInfo');box.replaceChildren();
  haveKeys().forEach(p=>{const live=loadJSON('hm_models_'+p,null);const d=document.createElement('div');
    const when=live?.t?new Date(live.t).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'아직 못 받음(예비값 사용)';
    d.textContent=`${PROV[p].name}: 기본 ${stdModel(p)} · 강한 AI ${topModel(p)} — 목록 갱신 ${when}${live?.list?` (${live.list.length}개)`:''}${keyStatus[p]&&keyStatus[p]!=='ok'?' '+keyStatus[p]:''}`;box.appendChild(d);});}
async function openSettings(){$('setLinkOn').checked=false;$('linkBox').style.display='none';$('setPin').value='';setTimeout(()=>{try{paintUsageInfo();}catch(e){}},1500);buildKeyFields();$('setTier').value=tierPref();$('setCap').value=capUSD()||'';paintUsageInfo();openTtsSettings();$('setProfile').value=profile();$('setStt').value=localStorage.getItem(LS.stt)||'auto';fillProv();dlgSet.showModal();await refreshAll(false);paintStatus();fillProv();}
$('btnSet').onclick=openSettings;
$('btnSave').onclick=async()=>{saveTtsSettings();localStorage.setItem(TIER_LS,$('setTier').value);const cv=+$('setCap').value;if(cv>0)localStorage.setItem('hm_cap',String(cv));else localStorage.removeItem('hm_cap');paintUsage();localStorage.setItem('hm_profile',$('setProfile').value.trim()||DEFAULT_PROFILE);fillQUnits();const changed=saveKeys();const p=$('setProv').value;localStorage.setItem(LS.prov,p);
  if(p!=='auto')localStorage.setItem('hm_model_'+p,$('setModel').value);localStorage.setItem(LS.stt,$('setStt').value);
  if(changed){toast('🔄 키 확인 중…');await refreshAll(true);paintStatus();const bad=haveKeys().filter(k=>keyStatus[k]!=='ok');if(bad.length){fillProv();toast('⚠️ 확인 안 된 키: '+bad.map(k=>PROV[k].name).join(', '));updateBadge();return;}}
  updateBadge();dlgSet.close();toast('✅ 저장됐어요');};
$('btnRefresh').onclick=async()=>{saveKeys();localStorage.removeItem(LS.bad);await refreshAll(true);paintStatus();fillProv();toast('🔄 모델 목록 갱신');};
$('btnCustom').onclick=()=>{const p=$('setProv').value;if(p==='auto'){toast('먼저 위에서 회사를 고르세요');return;}const m=$('setCustom').value.trim().replace(/^models\//,'');if(!m)return;
  const c=customOf(p);if(!c.includes(m))c.push(m);localStorage.setItem('hm_custom_'+p,JSON.stringify(c));localStorage.setItem('hm_model_'+p,m);$('setCustom').value='';fillModel();};
$('setLinkOn').onchange=()=>{$('linkBox').style.display=$('setLinkOn').checked?'':'none';};
$('btnSetupLink').onclick=async()=>{if(!$('setLinkOn').checked)return;const j={};ORDER.forEach(p=>{const v=($('key_'+p)?.value||keyOf(p)).trim();if(v)j[p]=v;});
  if(!Object.keys(j).length){toast('키를 먼저 입력하세요');return;}
  const pin=$('setPin').value.trim();let url;
  if(pin){if(pin.length<4){toast('PIN은 4자리 이상(6자리 이상 권장)');return;}
    url=location.origin+location.pathname+'#ek='+await sealKeys(j,pin);}
  else{toast('🔒 PIN을 먼저 정해 주세요 (링크는 항상 PIN으로 잠가요)');$('setPin').focus();return;}
  try{await navigator.clipboard.writeText(url);toast(pin?`🔒 PIN 잠금 링크 복사됨 (키 ${Object.keys(j).length}개) — PIN은 따로 알려 주세요`:`📋 키 ${Object.keys(j).length}개 담긴 링크 복사됨 — 한나에게만!`);}catch(e){prompt('이 링크를 복사하세요',url);}
  $('setPin').value='';};
$('btnClearKey').onclick=()=>{if(confirm('이 기기에서 모든 AI 키를 지울까요? (기록·오답노트는 남아요)')){ORDER.forEach(p=>{localStorage.removeItem('hm_key_'+p);localStorage.removeItem('hm_models_'+p);localStorage.removeItem('hm_model_'+p);});buildKeyFields();fillProv();updateBadge();toast('🗑️ 키 삭제됨');}};

// ===== 탭 =====
let TAB='solve';
$('tabSeg').onclick=e=>{const b=e.target.closest('button');if(!b)return;TAB=b.dataset.v;[...$('tabSeg').children].forEach(x=>x.classList.toggle('on',x===b));
  $('solvePane').style.display=TAB==='solve'?'':'none';$('quizPane').style.display=TAB==='quiz'?'':'none';$('talkPane').style.display=TAB==='talk'?'':'none';renderThumbs();
  $('followBar').style.display=TAB==='solve'&&convo.length?'block':'none';if(TAB==='quiz')paintStats();};

// ===== 🎯 퀴즈: AI가 문제를 내고 → 별도 검산 → 한나가 풀고 → AI가 채점 =====
const QLS={stats:'hm_quiz_stats2',wrong:'hm_wrong_notes',recent:'hm_quiz_recent',curr:'hm_curr'};
const TYPE={
  naesin:{label:'내신 예상문제',desc:'고등학교 내신(중간·기말) 시험 예상문제. 교과서 개념·지문·예제를 변형한 스타일. 5지선다 또는 단답형/서술형.'},
  suneung:{label:'수능형 응용 (평가원 스타일)',desc:'평가원 수능·모의평가 출제 스타일의 새 예상문제. 5지선다(①~⑤) 기본, 배점 표시([2점]/[3점]/[4점]). 수학은 단답형(1000 미만 자연수)도 가능.'},
  apply:{label:'응용 문제',desc:'여러 개념을 엮거나 낯선 자료·상황에 적용해야 풀리는 응용·사고력 문제.'},
  gichul:{label:'기출 유형',desc:'최근 10년(2017~2026학년도) 수능·평가원 6월/9월 모의평가·교육청 학력평가 기출 문항 또는 그 유형.'},
};
const SET_PLAN={
  '수학':[['2점 (1~3번급)','쉬움 (개념 확인)'],['3점 (4~10번급)','보통'],['4점 (11~14·16~19번급)','어려움 (3~4점 고난도)'],['준킬러 (15·20·21·28번급)','어려움 (준킬러)'],['킬러 (22·30번급)','최고난도 (킬러)']],
  _:[['2점 쉬운 문항','쉬움 (개념 확인)'],['2점 기본 문항','보통'],['3점 문항','보통'],['3점 고난도 (오답률 상위)','어려움 (3~4점 고난도)'],['최고난도 (오답률 최상위)','최고난도 (킬러)']],
};
let Q=null,SET=null;
function curSubj(){return $('qSubject').value;}
function allStats(){let s=loadJSON(QLS.stats,null);if(!s){const old=loadJSON('hm_quiz_stats',null);s={'전체':old||{n:0,ok:0,streak:0,best:0}};}return s;}
function qStats(subj){const s=allStats();return s[subj||'전체']||{n:0,ok:0,streak:0,best:0};}
// 통계: 첫 시도 정오, 힌트 수, 풀이 공개 여부 → '혼자 맞힘' vs '도움받아 맞힘'
function bump(subj,r){if(typeof r==='boolean')r={ok:r};const s=allStats();
  for(const k of ['전체',subj]){const x=s[k]||{n:0,ok:0,streak:0,best:0};x.solo=x.solo||0;x.helped=x.helped||0;x.first=x.first||0;x.hints=x.hints||0;x.revealed=x.revealed||0;
    x.n++;if(r.first)x.first++;x.hints+=r.hints||0;if(r.revealed)x.revealed++;
    if(r.ok){x.ok++;if(r.solo)x.solo++;else x.helped++;}
    if(r.solo){x.streak++;x.best=Math.max(x.best,x.streak);}else x.streak=0;s[k]=x;}
  localStorage.setItem(QLS.stats,JSON.stringify(s));
  try{const L=loadJSON('hm_quiz_log',[]);L.unshift({t:Date.now(),subject:subj,...r});localStorage.setItem('hm_quiz_log',JSON.stringify(L.slice(0,300)));}catch(e){}}
function statLine(x){return x.n?`🏆 ${x.ok}/${x.n} 정답 (혼자 ${x.solo??x.ok} · 도움받아 ${x.helped||0}) · 첫 시도 정답 ${x.first??'-'} · 💡힌트 ${x.hints||0} · 📖풀이 공개 ${x.revealed||0} · 🔥 혼자 연속 ${x.streak} (최고 ${x.best})`:'';}
function paintStats(){const sj=curSubj();const a=qStats(sj),t=qStats();$('quizStats').textContent=(a.n?`${sj} ${statLine(a)}`:'')+(t.n&&t.n!==a.n?` · 전체 ${t.ok}/${t.n}`:'');}
// 설정 화면: 교육과정 → 과목(영역별) → 단원
function fillQSubjects(){const c=$('qCurr').value;localStorage.setItem(QLS.curr,c);const s=$('qSubject');const cur=s.value||localStorage.getItem('hm_q_subj')||'';s.replaceChildren();
  for(const [a,subs] of Object.entries(CURR[c].areas)){const g=document.createElement('optgroup');g.label=a;Object.keys(subs).forEach(k=>{const o=document.createElement('option');o.value=k;o.textContent=k;g.appendChild(o);});s.appendChild(g);}
  if([...s.options].some(o=>o.value===cur))s.value=cur;else s.value=c==='2015'?'기하':'대수';fillQUnits();}
function paintScopeNote(){const n=$('qScope');if(!n)return;const t=$('qType').value;const bad=outOfScope(curSubj())&&(t==='suneung'||t==='gichul');n.style.display=bad?'':'none';n.textContent='⚠️ '+curSubj()+' — 2028 수능 범위 아님 · 내신용';}
function fillQUnits(){localStorage.setItem('hm_q_subj',curSubj());setTimeout(paintScopeNote,0);const u=$('qUnitSel');u.replaceChildren();const add=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;u.appendChild(o);};
  add('*','🎲 전 범위 랜덤');unitsOf($('qCurr').value,curSubj()).forEach(x=>add(x,x));paintStats();}
function setupSolveSubjects(){const s=$('subject');s.replaceChildren();const o0=document.createElement('option');o0.value='';o0.textContent='🔎 과목 자동 판별';s.appendChild(o0);
  const seen=new Set();for(const c of Object.values(CURR))for(const [a,subs] of Object.entries(c.areas)){let g=[...s.children].find(x=>x.label===a);if(!g){g=document.createElement('optgroup');g.label=a;s.appendChild(g);}
    Object.keys(subs).forEach(k=>{if(seen.has(k))return;seen.add(k);const o=document.createElement('option');o.value=k;o.textContent=k;g.appendChild(o);});}}
function quizSys(subj){return systemPrompt(subj)+`
[퀴즈 출제 규칙] 너는 지금 한나에게 문제를 내는 출제자다. 반드시 고등학교 교육과정 범위 안에서, 정답이 하나로 딱 떨어지게 만든다(객관식은 정답 선지가 정확히 1개). 국어·영어·탐구는 문제 풀이에 필요한 지문·자료(표·사료·실험 결과 등)를 [문제] 안에 직접 제시한다. 문제를 낸 뒤 스스로 처음부터 다시 풀어 정답을 검산한 다음에만 정답을 적는다.`;}
function sections(t){const o={};const re=/\[(문제|출처|정답|풀이|판정|검증|성립|유일성|정보충분|문제오류)\]\s*/g;let m,last=null,idx=0;
  while((m=re.exec(t))){if(last)o[last]=t.slice(idx,m.index).trim();last=m[1];idx=re.lastIndex;}if(last)o[last]=t.slice(idx).trim();return o;}
function genPrompt(o,similar){
  const recent=loadJSON(QLS.recent,[]).slice(0,6);
  const g=o.type==='gichul'?`
기출 유형 규칙(매우 중요): 실제 기출 원문을 그대로 옮기지 말고, 최근 수능·평가원 기출의 출제 의도·구조를 살린 새 문제를 만든다. 원문 대조 근거가 없으므로 [출처]에 학년도·시험·번호를 절대 쓰지 말고, "○○ 유형"처럼 유형 이름만 적는다.`:'';
  return `${similar?`아래 문제와 같은 개념·비슷한 난이도의 새 문제를 하나 내 주세요. 소재·숫자·상황은 바꿔 주세요.\n[원래 문제]\n${similar}\n\n`:''}한나에게 풀어 볼 문제를 하나 내 주세요.
교육과정: ${CURR[o.curr].label}
학생: ${profile()}${outOfScope(o.subject)?' — 이 과목은 2028 수능 범위가 아니므로 내신 대비용으로 출제':''}
과목: ${o.subject} (${areaOf(o.subject)})
단원: ${o.unit}
난이도: ${o.level}${o.slot?`\n문항 위치: ${o.slot} — 실제 수능에서 이 번호대 문항의 스타일·난이도에 맞춰 주세요.`:''}
유형: ${TYPE[o.type].label} — ${TYPE[o.type].desc}${g}
${recent.length?`최근에 낸 문제와 겹치지 않게: ${recent.join(' / ')}`:''}
그림이 필요한 문제(도형·좌표·그래프·실험)는 [문제] 안에 SVG 그림을 넣어 주세요.
아래 형식 그대로 출력하세요(다른 말 금지):
[문제]
(문제 본문 — 필요한 지문·자료 포함. 객관식이면 ①~⑤ 보기 포함)
[출처]
(${o.type==='gichul'?'유형 이름만 (학년도·번호 금지)':TYPE[o.type].label+' · AI 출제'})
[정답]
(최종 답만. 객관식이면 번호와 내용)
[풀이]
(단계별 풀이·해설 — 근거와 선지 분석 포함, 마지막에 핵심 개념 한 줄)`;
}
function qBox(html){const d=document.createElement('div');d.className='card';d.innerHTML=html;$('quizArea').appendChild(d);d.scrollIntoView({behavior:'smooth',block:'start'});return d;}
function readOpts(){const units=unitsOf($('qCurr').value,curSubj());let unit=$('qUnit').value.trim()||$('qUnitSel').value;let rnd=false;
  if(unit==='*'){rnd=true;unit=units.length?units[Math.floor(Math.random()*units.length)]:'전 범위';}
  return {curr:$('qCurr').value,subject:curSubj(),unit,rnd,level:$('qLevel').value,type:$('qType').value};}
// ===== 🔎 교차 검산: 출제한 회사와 '다른 회사' AI가 답을 모른 채 직접 풀고 → 답 비교 → 다르면 제3 AI 판정, 그래도 안 맞으면 다시 출제 (덮어쓰기 없음) =====
function texToExpr(t){let e=String(t);
  for(let k=0;k<4;k++)e=e.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,'(($1)/($2))').replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g,'(($2)^(1/($1)))').replace(/\\sqrt\s*\{([^{}]*)\}/g,'sqrt($1)');
  return e.replace(/\\sqrt\s*(\d+)/g,'sqrt($1)').replace(/√\s*\(([^)]*)\)/g,'sqrt($1)').replace(/√\s*(\d+(?:\.\d+)?)/g,'sqrt($1)').replace(/\\pi|π/g,'pi').replace(/\\times|\\cdot|×|·/g,'*').replace(/÷/g,'/')
    .replace(/\\left|\\right|\\,|\\;|\\!|\\displaystyle/g,'').replace(/\^\s*\{([^{}]*)\}/g,'^($1)').replace(/[{}]/g,m=>m==='{'?'(':')').replace(/−/g,'-');}
function normAns(a){let t=String(a||'').replace(/```[\s\S]*?```/g,'').replace(/\*\*/g,'').trim();
  const first=t.split('\n').map(x=>x.trim()).find(Boolean)||'';t=first.replace(/\$/g,'');
  const circ='①②③④⑤';let choice=null;const m=t.match(/[①②③④⑤]/);if(m)choice=circ.indexOf(m[0])+1;else{const m2=t.match(/^\(?\s*([1-5])\s*\)?\s*(번|$|[.)\s])/);if(m2&&!/^\d+\s*[\d.\/]/.test(t.replace(/^\(?\s*[1-5]\s*\)?\s*번/,'')))choice=+m2[1];}
  let body=t.replace(/[①②③④⑤]/g,'').replace(/^.*[=＝]\s*/,'').replace(/(입니다|이다|예요|이에요|개|점|cm\^?2?|㎠|cm|m|분|초|원|명|가지|번)\s*[.]?\s*$/,'').trim();
  let num=null;const f=parseExpr(texToExpr(body).replace(/\s/g,''),[]);if(f){const v=f([]);if(isFinite(v))num=v;}
  return {choice,num,text:t.replace(/\s+/g,'').toLowerCase()};}
function sameAns(a,b){const A=normAns(a),B=normAns(b);
  if(A.choice&&B.choice)return A.choice===B.choice?'same':'diff';
  if(A.num!==null&&B.num!==null)return Math.abs(A.num-B.num)<=1e-6*Math.max(1,Math.abs(A.num))?'same':'diff';
  if(A.text&&A.text===B.text)return 'same';return 'unknown';}
async function judgeSame(a,b,subj){const r=await callAI(null,null,[{role:'user',text:`두 답이 수학적으로(또는 내용상) 같은 답인지 판단하세요. 표기만 다르면 같음.\n[답 A]\n${a}\n[답 B]\n${b}\n\n첫 줄에 "같음" 또는 "다름"만 쓰세요.`}],'너는 채점 보조다. 짧게 답한다.',{tier:'fast',kind:'답 비교'});
  return /^\s*같음/.test(r.text)?'same':'diff';}
const isHard=o=>/킬러|최고난도/.test(o.level||'')||/킬러/.test(o.slot||'');
async function blindSolve(q,opt){const r=await callAI(null,null,[{role:'user',text:`다음 문제를 처음부터 직접 풀어 주세요. (다른 사람이 낸 문제예요. 정답은 알려 주지 않았어요.)
먼저 문제 자체를 점검하세요: 조건이 서로 모순되지 않는지(성립), 정답이 딱 하나인지(유일성 — 객관식이면 맞는 선지가 정확히 1개), 주어진 지문·자료·조건만으로 풀 수 있는지(정보충분).
[문제]
${q.problem}

출력 형식(다른 말 금지):
[성립] 예 또는 아니오(이유)
[유일성] 예 또는 아니오(이유)
[정보충분] 예 또는 아니오(이유)
[정답]
(최종 답만. 객관식이면 번호와 내용)
[풀이]
(핵심 풀이 5줄 이내)`}],quizSys(q.subject),opt);
  const s=sections(r.text);const no=k=>/^\s*아니/.test(s[k]||'');
  const flaws=[['성립','조건 모순'],['유일성','정답이 하나가 아님'],['정보충분','정보 부족']].filter(([k])=>no(k)).map(([k,t])=>t+': '+(s[k]||'').replace(/^\s*아니오?\s*/,'').slice(0,80));
  return {answer:(s['정답']||'').trim(),flaw:flaws.join(' / '),checks:{성립:!no('성립'),유일성:!no('유일성'),정보충분:!no('정보충분')},solution:s['풀이']||'',p:r.p,m:r.m};}
async function ansMatch(a,b,subj){let c=sameAns(a,b);if(c==='unknown'&&a&&b)c=await judgeSame(a,b,subj);return c==='same';}
const shortM=(p,m)=>`${PROV[p].name.split(' ')[1]} ${m}`;
// 결과: {ok, verified, vlog, answer?, solution?}  |  {ok:false, discard:true(문제 결함), reason}
async function crossVerify(q,gen,onStatus){
  const others=haveKeys().filter(p=>p!==gen.p);const hard=isHard(q);const log=[];
  onStatus(`🔎 ${others.length?'다른 회사 AI':'다른 모델'}가 답을 모른 채 직접 푸는 중`);
  const v=await blindSolve(q,{tier:others.length?(hard?'top':'std'):'top',exclude:[gen.p],kind:'검산(교차)'});
  log.push('검산 '+shortM(v.p,v.m));
  if(v.flaw){log.push('문제 결함: '+v.flaw);return {ok:false,discard:true,vlog:log,reason:'문제 결함 — '+v.flaw};}
  if(await ansMatch(q.answer,v.answer,q.subject))return {ok:true,verified:`✅ 교차 검산 일치 (${v.p===gen.p?'다른 모델':'다른 회사'})`,vlog:log};
  // 답 불일치 → 제3 판정 (가능하면 출제·검산과 다른 회사, 최상위 모델)
  onStatus('⚖️ 답이 달라서 제3 AI가 판정하는 중');
  const pref=haveKeys().filter(p=>p!==gen.p&&p!==v.p);
  const r=await callAI(null,null,[{role:'user',text:`아래 문제에 대해 두 AI의 답이 달라요. 직접 끝까지 풀어서 어느 답이 맞는지 판정하세요. 문제 자체가 잘못됐으면(모순·복수 정답·정보 부족) 문제오류라고 하세요.
[문제]
${q.problem}
[답 A]
${q.answer}
[A의 풀이]
${q.solution.slice(0,2500)}
[답 B]
${v.answer}
[B의 풀이]
${v.solution.slice(0,1500)}

출력 형식(다른 말 금지):
[판정] A 또는 B 또는 둘다틀림 또는 문제오류
[정답] (당신이 직접 구한 최종 답)
[풀이] (판정이 B일 때만: 올바른 단계별 풀이)`}],quizSys(q.subject),{tier:'top',prefer:pref,kind:'제3 판정'});
  const js=sections(r.text);const verdict=(js['판정']||'').trim();log.push(`판정 ${shortM(r.p,r.m)}: ${verdict.slice(0,10)}`);
  if(/문제\s*오류/.test(verdict))return {ok:false,discard:true,vlog:log,reason:'판정 AI: 문제 오류'};
  if(/^A(\b|$)/.test(verdict)&&await ansMatch(q.answer,js['정답']||'',q.subject))return {ok:true,verified:'⚖️ 3자 판정으로 출제 답 확인 (검산 AI와 달랐음)',vlog:log};
  if(/^B(\b|$)/.test(verdict)&&await ansMatch(v.answer,js['정답']||'',q.subject)&&js['풀이']){
    // 고친 답은 그대로 믿지 않고, 한 번 더 '답을 모르는' 재검산 (출제·검산·판정과 다른 모델 우선)
    onStatus('🔁 고친 정답을 다른 AI로 다시 검산하는 중');
    const used=[gen.p,v.p,r.p];const v2=await blindSolve(q,{tier:'top',prefer:haveKeys().filter(p=>!used.includes(p)),exclude:haveKeys().filter(p=>!used.includes(p)).length?used:[],kind:'재검산'});
    log.push('재검산 '+shortM(v2.p,v2.m));
    if(!v2.flaw&&await ansMatch(v.answer,v2.answer,q.subject))return {ok:true,verified:'🔁 정답 수정 → 재검산 통과 (출제 AI의 답이 틀렸었음)',vlog:log,answer:v.answer,solution:js['풀이']};
    return {ok:false,vlog:log,reason:'고친 정답이 재검산에서 안 맞음'};}
  return {ok:false,vlog:log,reason:verdict||'불일치'};}
// ===== 출제 (생성 → 교차 검산) =====
function makeQuiz(o,similar,onStatus){onStatus=onStatus||(()=>{});return (async()=>{
  let lastLog=[];
  for(let attempt=1;attempt<=3;attempt++){
    const tier=isHard(o)?'top':'std';
    if(attempt===1)onStatus(`🎯 문제 만드는 중${tier==='top'?' (킬러 — 최상위 AI)':''}`);
    const r=await callAI(null,null,[{role:'user',text:genPrompt(o,similar)}],quizSys(o.subject),{tier,kind:'출제'});
    const s=sections(r.text);if(!s['문제']||!s['정답'])continue;
    const cand={...o,id:'q'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),problem:s['문제'],source:s['출처']||TYPE[o.type].label,answer:s['정답'].trim(),solution:s['풀이']||'',by:`${PROV[r.p].name} ${r.m}`,genP:r.p,genM:r.m,tries:0,hints:0,done:false};
    const v=await crossVerify(cand,r,onStatus);lastLog=v.vlog;
    if(v.ok){cand.verified=v.verified;cand.vlog=v.vlog;if(v.answer){cand.answerOrig=cand.answer;cand.answer=v.answer;cand.solution=v.solution;}
      // 기출 원문 대조 근거가 없으므로 연도·번호는 쓰지 않음
      if(cand.type==='gichul'){const style=cand.source.replace(/\d{4}\s*학년도[^,·)]*|\d{4}년[^,·)]*|\d+\s*번/g,'').replace(/기출\s*변형\s*\/?\s*유사/,'').replace(/[()]/g,'').trim();cand.source='AI 생성 유형 연습'+(style?` (${style.slice(0,30)})`:' (기출 스타일)');}
      return cand;}
    console.warn(v.discard?'문제 결함 → 폐기·재출제':'검산 불일치 → 재출제',v);onStatus(v.discard?'🗑️ 문제에 결함이 있어 버리고 새로 만드는 중':'🔁 검산이 안 맞아서 새로 만드는 중');}
  const e=new Error('세 번 만들어도 교차 검산을 통과하지 못했어요. 다시 눌러 주세요. ('+lastLog.join(' / ')+')');throw e;})();}
let PREF=null;
function optsForSlot(slotIdx,base){const o={...base};const [slot,level]=SET.plan[slotIdx];o.slot=slot;o.level=level;o.type=o.type==='gichul'?'gichul':'suneung';
  if(SET.rnd){const u=unitsOf(o.curr,o.subject);if(u.length)o.unit=u[Math.floor(Math.random()*u.length)];}return o;}
const prefSig=o=>JSON.stringify([o.curr,o.subject,o.rnd?'*':o.unit,o.level,o.type]);
// 한나가 푸는 동안 다음 문제를 미리 만들어 둠 (출제+검산까지)
function prefetchNext(){if(!Q||Q.fromWrong!==undefined||!haveKeys().length)return;
  let o,key,slotIdx;
  if(SET&&Q.slotIdx!==undefined){if(Q.slotIdx+1>=SET.plan.length)return;slotIdx=Q.slotIdx+1;o=optsForSlot(slotIdx,SET.base);key='set'+SET.id+':'+slotIdx;}
  else{o=readOpts();key='next:'+prefSig(o);}
  if(PREF&&PREF.key===key)return;
  const pr=makeQuiz(o,null,null);PREF={key,o,slotIdx,promise:pr,t:Date.now()};pr.then(q=>{if(PREF&&PREF.promise===pr){PREF.ready=true;PREF.q=q;paintActs();}}).catch(e=>{console.warn('미리 출제 실패',e);if(PREF&&PREF.promise===pr)PREF=null;});}
async function newQuiz(similar,slotIdx){
  if(!haveKeys().length){openSettings();return;}
  let o=Q&&similar?{curr:Q.curr,subject:Q.subject,unit:Q.unit,rnd:Q.rnd,level:Q.level,type:Q.type}:readOpts();
  if(SET&&slotIdx!==undefined)o=optsForSlot(slotIdx,SET.base);
  let key=null;if(!similar)key=SET&&slotIdx!==undefined?'set'+SET.id+':'+slotIdx:'next:'+prefSig(o);
  timerPause();try{Q?.ac?.abort();}catch(_){}
  $('quizArea').replaceChildren();if(SET)paintTimer();$('btnQuiz').disabled=true;$('btnMock').disabled=true;
  const st=qBox(`<p>🎯 ${SET&&slotIdx!==undefined?`모의 세트 ${slotIdx+1}/${SET.plan.length} — `:''}<span id="qStep">문제 만드는 중</span><span class="dots"></span> <span class="hint"><span class="secs"></span>(출제 → 다른 AI 교차 검산)</span></p>`);
  const onStatus=t=>{const e=st.querySelector('#qStep');if(e)e.textContent=t;};
  try{
    let q,pre=false;
    if(key&&PREF&&PREF.key===key){onStatus(PREF.ready?'⚡ 미리 만들어 둔 문제':'⚡ 미리 만들던 문제 마무리 중');const pr=PREF.promise;PREF=null;q=await pr;pre=true;}
    else{PREF=null;q=await makeQuiz(o,similar,onStatus);}
    q.slotIdx=slotIdx;q.prefetched=pre;
    const rec=loadJSON(QLS.recent,[]);rec.unshift(q.problem.replace(/```svg[\s\S]*?```/g,'').replace(/\s+/g,' ').slice(0,50));localStorage.setItem(QLS.recent,JSON.stringify(rec.slice(0,10)));
    Q=q;$('quizArea').replaceChildren();if(SET)paintTimer();showQuiz();
  }catch(e){st.innerHTML='<p class="err">❌ '+esc(e.message)+'</p>';}
  finally{$('btnQuiz').disabled=false;$('btnMock').disabled=false;}
}
// ===== ⏱ 모의 세트 타이머 =====
const SLOT_MIN={'수학':[2,3,4,6,10],_:[1.5,1.5,2,3,4]};
function defaultSetMin(area){return (SLOT_MIN[area]||SLOT_MIN._).reduce((a,b)=>a+b,0);}
function setMinFor(area){return +(localStorage.getItem('hm_setmin_'+(area||'_'))||defaultSetMin(area));}
function paintSetMin(){const area=areaOf(curSubj());const d=defaultSetMin(area);$('qSetMin').value=setMinFor(area);$('qSetMinHint').textContent=`(수능 페이스 기본 ${d}분${area==='수학'?' · 2점 2분, 3점 3분, 4점 4분, 준킬러 6분, 킬러 10분':''})`;}
$('qSetMin').onchange=()=>{const v=+$('qSetMin').value;const area=areaOf(curSubj());if(v>0)localStorage.setItem('hm_setmin_'+(area||'_'),String(v));else localStorage.removeItem('hm_setmin_'+(area||'_'));paintSetMin();};
let TICK=null;
function fmtT(sec){const s=Math.abs(Math.round(sec));return (sec<0?'+':'')+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function timerRun(){if(!SET||!Q||Q.done)return;SET.itemStart=Date.now();if(!TICK)TICK=setInterval(paintTimer,500);paintTimer();}
function timerPause(){if(!SET)return;if(SET.itemStart&&Q&&Q.slotIdx!==undefined){const dt=(Date.now()-SET.itemStart)/1000;SET.used+=dt;SET.times[Q.slotIdx]=(SET.times[Q.slotIdx]||0)+dt;}SET.itemStart=null;paintTimer();}
function setUsed(){return SET?SET.used+(SET.itemStart?(Date.now()-SET.itemStart)/1000:0):0;}
function paintTimer(){if(!SET){clearInterval(TICK);TICK=null;return;}let el=$('qTimer');
  if(!el){el=document.createElement('div');el.id='qTimer';el.className='qtimer';$('quizArea').prepend(el);}
  const left=SET.limit-setUsed();const i=Q&&Q.slotIdx!==undefined?Q.slotIdx:null;const cur=i!==null?(SET.times[i]||0)+(SET.itemStart?(Date.now()-SET.itemStart)/1000:0):0;
  el.classList.toggle('low',left<60);
  el.innerHTML=`<span>⏱ <b>${left>=0?fmtT(left):'⏰ '+fmtT(left)}</b> ${left>=0?'남음':'초과'}</span><span class="bar"><i style="width:${Math.max(0,Math.min(100,100*left/SET.limit))}%"></i></span><span class="hint">${i!==null?`${i+1}번 ${fmtT(cur)} / 권장 ${fmtT(SET.rec[i])}`:''}${SET.itemStart?'':' · ⏸'}</span>`;
  if(left<0&&!SET.overNotified){SET.overNotified=true;toast('⏰ 모의 세트 제한 시간이 끝났어요! (계속 풀 수는 있어요)');}}
let qImgs=[];
function showQuiz(){
  const src='🏷️ '+esc(Q.type==='gichul'&&!/AI 생성 유형 연습/.test(Q.source)?'AI 생성 유형 연습':Q.source);
  const scopeTag=outOfScope(Q.subject)&&(Q.type==='suneung'||Q.type==='gichul'||Q.slot)?'<div class="src" style="background:#fef3c7;color:#92400e">⚠️ 2028 수능 범위 아님 · 내신용</div> ':'';
  const setTag=SET&&Q.slotIdx!==undefined?`<div class="src" style="background:#fef3c7;color:#92400e">📋 모의 세트 ${Q.slotIdx+1}/${SET.plan.length} · ${esc(SET.plan[Q.slotIdx][0])}</div> `:'';
  qBox(`<div class="row" style="justify-content:space-between"><b>🎯 ${esc(Q.subject)} · ${esc(Q.unit)}${Q.rnd?' 🎲':''} · ${esc(Q.level.split(' ')[0])}</b><span class="hint">${esc(Q.verified||'')}</span></div>
    ${setTag}${scopeTag}<div class="src">${src}</div><div class="ans" id="qProb">${render(Q.problem)}</div>
    <div id="qProbTts"></div>
    <div class="hint" style="margin-top:8px">✍️ 풀어서 답을 적거나, 풀이를 📷 찍어 올리거나, 🎤 말로 답해요.</div>
    <textarea id="qAns" style="min-height:70px;margin-top:6px" placeholder="내 답 (예: ③, 12, 또는 풀이 과정)"></textarea>
    <div class="thumbs" id="qThumbs"></div>
    <div class="row" style="margin-top:6px"><button class="btn" id="qCam">📷 풀이 사진</button><button class="btn rec" id="qRec">🎤 말로 답하기</button><button class="btn primary" id="qSubmit" style="min-width:110px">채점해줘 ✅</button></div>
    <div class="hint" id="qRecSt"></div>
    <input type="file" id="qFile" accept="image/*" capture="environment" hidden>
    <div id="qFeed"></div>
    <div class="chips" id="qActs"></div>
    <div class="meta">출제: ${esc(Q.by)}${Q.vlog?.length?' · '+esc(Q.vlog.join(' · ')):''}${Q.prefetched?' · ⚡ 미리 준비됨':''}</div>`);
  addListen($('qProbTts'),Q.problem,'문제');
  qImgs=[];
  $('qCam').onclick=()=>$('qFile').click();
  $('qFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const n=images.length;addImageFile(f);const t=setInterval(()=>{if(images.length>n){clearInterval(t);qImgs.push(images.pop());renderThumbs();paintQThumbs();}},100);};
  $('qRec').onclick=()=>toggleRec($('qRec'),$('qAns'),$('qRecSt'));
  $('qSubmit').onclick=gradeQuiz;
  paintActs();
  if(SET&&Q.slotIdx!==undefined)timerRun();
  setTimeout(prefetchNext,1500);
}
function paintQThumbs(){const t=$('qThumbs');t.replaceChildren();qImgs.forEach((im,i)=>{const d=document.createElement('div');d.className='thumb';const g=document.createElement('img');g.src=im.url;const b=document.createElement('b');b.textContent='×';b.onclick=()=>{qImgs.splice(i,1);paintQThumbs();};d.append(g,b);t.appendChild(d);});}
function paintActs(){const a=$('qActs');a.replaceChildren();
  const add=(t,f,pri)=>{const b=document.createElement('button');b.className='chip';b.textContent=t;if(pri)b.style.cssText='background:var(--acc);color:#fff;border-color:var(--acc)';b.onclick=f;a.appendChild(b);};
  if(!Q.done){add('💡 힌트',quizHint);add('📖 풀이 보기',()=>revealQuiz(true));}
  if(SET&&Q.slotIdx!==undefined){if(Q.done){if(Q.slotIdx+1<SET.plan.length)add(`➡️ 세트 다음 문제 (${Q.slotIdx+2}/${SET.plan.length})${PREF?.ready&&PREF.slotIdx===Q.slotIdx+1?' ⚡':''}`,()=>newQuiz(null,Q.slotIdx+1),true);else add('🏁 세트 결과 보기',showSetResult,true);}}
  else{add('➡️ 다음 문제'+(PREF?.ready&&PREF.key.startsWith('next:')?' ⚡':''),()=>newQuiz(),Q.done);add('🔁 비슷한 문제',()=>newQuiz(Q.problem.replace(/```svg[\s\S]*?```/g,'')));}
  if(Q.done)add('🆕 새로 설정',resetQuiz);}
function feed(html){const d=document.createElement('div');d.className='ans';d.style.marginTop='10px';d.innerHTML=html;$('qFeed').appendChild(d);d.scrollIntoView({behavior:'smooth',block:'nearest'});return d;}
// 오답노트 상태: 📕학습중 → 📙재확인(한 번 맞힘) → ✅완료(하루 이상 지나서 다시 맞힘, 총 2회↑). 맞혀도 지우지 않음.
const WSTAT={learning:'📕 학습중',recheck:'📙 재확인',done:'✅ 완료'};
function wrongUpdate(t,correct){const ww=loadJSON(QLS.wrong,[]);const x=ww.find(y=>y.t===t);if(!x)return null;const now=Date.now();
  x.st=x.st||'learning';x.okN=x.okN||0;x.tries=(x.tries||0)+1;x.lastTry=now;
  if(!correct){x.st='learning';x.okN=0;}
  else if(x.st==='learning'){x.st='recheck';x.okN=1;x.lastOk=now;}
  else if(x.st==='recheck'){if(now-(x.lastOk||0)>=20*3600e3){x.okN++;x.lastOk=now;}if(x.okN>=2)x.st='done';}
  localStorage.setItem(QLS.wrong,JSON.stringify(ww));return x;}
function addWrong(st){const w=loadJSON(QLS.wrong,[]);w.unshift({t:Date.now(),curr:Q.curr,subject:Q.subject,unit:Q.unit,level:Q.level,type:Q.type,source:Q.source,problem:Q.problem,answer:Q.answer,solution:Q.solution,mine:Q.mine||'',st,okN:st==='recheck'?1:0,lastOk:st==='recheck'?Date.now():0,why:st==='recheck'?'도움받아 맞힘':'오답'});
  try{localStorage.setItem(QLS.wrong,JSON.stringify(w.slice(0,200)));}catch(e){}}
function finish(correct){if(Q.done)return;if(SET&&Q.slotIdx!==undefined)timerPause();Q.done=true;
  const first=Q.firstOk===true;const solo=correct&&first&&!Q.hints&&!Q.revealed;
  const rec={ok:correct,first,solo,hints:Q.hints||0,revealed:!!Q.revealed,tries:Q.tries||0,unit:Q.unit,level:Q.level,id:Q.id,fromWrong:Q.fromWrong!==undefined};
  if(SET&&Q.slotIdx!==undefined)SET.results[Q.slotIdx]=correct;
  bump(Q.subject,rec);
  if(Q.fromWrong!==undefined){const x=wrongUpdate(Q.wt,correct);if(x)toast('📒 오답노트: '+WSTAT[x.st]+(x.st==='recheck'&&correct?' — 내일 이후 한 번 더 맞히면 완료!':''));}
  else if(!correct)addWrong('learning');
  else if(!solo)addWrong('recheck');   // 힌트·재시도 뒤 맞힌 문제도 나중에 다시 확인
  paintStats();}
async function gradeQuiz(){
  const ans=$('qAns').value.trim();if(!ans&&!qImgs.length){toast('답을 적거나 풀이 사진을 넣어 주세요');return;}
  if(Q.done){toast('이미 끝난 문제예요. 다음 문제를 눌러 주세요');return;}
  Q.tries++;Q.mine=ans||'(사진 풀이)';$('qSubmit').disabled=true;const d=feed('<p>🧐 채점 중<span class="dots"></span></p>');
  const last=Q.tries>=2;const qid=Q.id,myQ=Q;try{Q.ac?.abort();}catch(_){}const ac=new AbortController();Q.ac=ac;
  try{const r=await callAI(null,null,[{role:'user',images:qImgs.map(({mime,data})=>({mime,data})),text:`한나가 아래 문제를 풀고 답을 냈어요. 채점해 주세요.
[문제]
${Q.problem}
[정답(검산 완료)]
${Q.answer}
[모범 풀이]
${Q.solution}
[한나의 답${qImgs.length?' — 첨부 사진은 한나의 풀이':''}]
${ans||'(사진 참고)'}

규칙: 한나의 최종 답이 정답과 같으면(표기만 다른 경우 포함 — 예: 2√3 = √12, ④ = 그 선지 내용) 정답. 첫 줄은 반드시 "[판정] 정답" 또는 "[판정] 오답".
${last?'오답이면 어디서 틀렸는지 짚고, 정답과 핵심 풀이를 친절히 설명해 주세요.':'오답이면 정답·풀이는 절대 알려주지 말고, 틀린 부분이 어디쯤인지와 다시 풀 수 있는 힌트 하나만 주세요(한 번 더 기회).'}
정답이면 칭찬과 함께 잘한 점·더 빠른 방법을 짧게 알려 주세요.`}],systemPrompt(Q.subject),{tier:'std',kind:'채점',signal:ac.signal});
    if(Q!==myQ||Q.id!==qid)return;   // 그 사이 다른 문제로 넘어갔으면 무시
    const ok=/\[판정\]\s*정답/.test(r.text)||(/^\s*정답/.test(r.text)&&!/오답/.test(r.text.slice(0,30)));if(Q.firstOk===undefined)Q.firstOk=ok;
    const body=r.text.replace(/\[판정\][^\n]*\n?/,'');
    d.innerHTML=`<div class="verdict ${ok?'ok':'no'}">${ok?'⭕ 정답!':(last?'❌ 오답':'❌ 아쉬워요 — 한 번 더!')}</div>`+render(body);
    maybeAutoRead(addListen(d,body,'채점 결과'));
    if(ok)finish(true);else if(last){finish(false);revealQuiz(false);}else{$('qAns').value='';}
    qImgs=[];paintQThumbs();
  }catch(e){if(Q!==myQ)return;Q.tries--;d.innerHTML=e.name==='AbortError'?'<p class="hint">⏹ 채점 취소됨</p>':'<p class="err">❌ '+esc(e.message)+'</p>';}
  finally{if(Q===myQ){const b=$('qSubmit');if(b)b.disabled=false;paintActs();}}
}
async function quizHint(){Q.hints++;const myQ=Q;const d=feed('<p>💡 힌트 준비 중<span class="dots"></span></p>');
  try{const r=await callAI(null,null,[{role:'user',text:`[문제]\n${Q.problem}\n[정답]\n${Q.answer}\n[모범 풀이]\n${Q.solution}\n\n한나에게 ${Q.hints}번째 힌트를 주세요. 정답과 결정적 근거·계산 결과는 절대 말하지 말고, ${Q.hints===1?'가장 작은 첫 단서(볼 곳·떠올릴 개념)':'이전보다 한 걸음 더 구체적인 방향'}를 2~3문장으로.`}],systemPrompt(Q.subject),{tier:'fast',kind:'힌트',signal:Q.ac?.signal});if(Q!==myQ)return;
    d.innerHTML=`<b>💡 힌트 ${Q.hints}</b>`+render(r.text);maybeAutoRead(addListen(d,r.text,'힌트'));}catch(e){d.innerHTML='<p class="err">❌ '+esc(e.message)+'</p>';}}
function revealQuiz(gaveUp){Q.revealed=true;if(gaveUp)finish(false);
  const fd=feed(`<h3>📖 풀이</h3>${render(Q.solution)}<blockquote><strong>정답: </strong>${render(Q.answer).replace(/^<p>|<\/p>\s*$/g,'')}</blockquote>${gaveUp&&Q.fromWrong===undefined?'<p class="hint">📒 오답노트에 저장했어요.</p>':''}`);addListen(fd,Q.solution+'\n\n정답: '+Q.answer,'풀이');paintActs();}
function showSetResult(){timerPause();const r=SET.results;const ok=r.filter(Boolean).length;const used=SET.used,lim=SET.limit;
  const rows=SET.plan.map((p,i)=>{const t=SET.times[i]||0,rc=SET.rec[i];return `<tr><td>${r[i]?'⭕':'❌'}</td><td>${i+1}. ${esc(p[0])}</td><td style="text-align:right">${fmtT(t)}</td><td style="text-align:right;color:var(--dim)">${fmtT(rc)}</td><td>${t>rc*1.3?'🐢':t<rc*0.5&&!r[i]?'⚡?':''}</td></tr>`;}).join('');
  const slow=SET.plan.map((p,i)=>(SET.times[i]||0)>SET.rec[i]*1.3?i+1:0).filter(Boolean);
  const box=qBox(`<h3>🏁 모의 세트 결과: ${ok} / ${SET.plan.length}</h3>
    <div>⏱ 쓴 시간 <b>${fmtT(used)}</b> / 제한 ${fmtT(lim)} ${used>lim?`<span style="color:var(--bad)">(${fmtT(used-lim).replace('+','')} 초과)</span>`:`(${fmtT(lim-used)} 남김)`}</div>
    <table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:14px"><tr style="color:var(--dim)"><td></td><td>문항</td><td style="text-align:right">걸린 시간</td><td style="text-align:right">권장</td><td></td></tr>${rows}</table>
    <p class="hint">${slow.length?`🐢 권장보다 30% 넘게 걸린 문항: ${slow.join(', ')}번 — 이 유형은 시간 배분 연습이 필요해요. `:'👍 시간 배분이 좋아요. '}틀린 문제는 📒 오답노트(${esc(SET.subject)})에 저장됐어요.</p>`);
  try{const hist=loadJSON('hm_set_hist',[]);hist.unshift({t:Date.now(),subject:SET.subject,ok,n:SET.plan.length,used:Math.round(used),limit:lim,times:SET.times.map(x=>Math.round(x||0))});localStorage.setItem('hm_set_hist',JSON.stringify(hist.slice(0,50)));}catch(e){}
  $('qTimer')?.remove();SET=null;PREF=null;const a=$('qActs');if(a){a.replaceChildren();const b=document.createElement('button');b.className='chip';b.textContent='🆕 새로 설정';b.onclick=resetQuiz;a.appendChild(b);}}
function resetQuiz(){if(rec){rec._cancel=true;rec.stop();}try{Q?.ac?.abort();}catch(_){}Q=null;SET=null;PREF=null;clearInterval(TICK);TICK=null;qImgs=[];$('quizArea').replaceChildren();window.scrollTo({top:0,behavior:'smooth'});}
$('qCurr').onchange=fillQSubjects;$('qSubject').onchange=fillQUnits;$('qType').onchange=paintScopeNote;
$('btnQuiz').onclick=()=>{SET=null;newQuiz();};
$('btnMock').onclick=()=>{const sj=curSubj();const area=areaOf(sj);const plan=SET_PLAN[area]||SET_PLAN._;const min=setMinFor(area);const w=(SLOT_MIN[area]||SLOT_MIN._);const tot=w.reduce((a,b)=>a+b,0);
  PREF=null;SET={id:Date.now(),subject:sj,plan,results:[],rnd:$('qUnitSel').value==='*'&&!$('qUnit').value.trim(),base:readOpts(),limit:min*60,rec:w.map(x=>x/tot*min*60),times:[],used:0,itemStart:null};newQuiz(null,0);};
$('qSubject').addEventListener('change',paintSetMin);setTimeout(paintSetMin,0);
// 📒 오답노트 (과목별)
$('btnWrong').onclick=()=>{const l=$('wrongList');l.replaceChildren();const w=loadJSON(QLS.wrong,[]);
  const subs=[...new Set(w.map(x=>x.subject))];const sel=document.createElement('select');sel.id='wrongSubj';
  [['','전체 과목 ('+w.length+')'],...subs.map(s=>[s,`${s} (${w.filter(x=>x.subject===s).length})`])].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;sel.appendChild(o);});
  sel.value=l.dataset.f&&subs.includes(l.dataset.f)?l.dataset.f:'';sel.onchange=()=>{l.dataset.f=sel.value;$('btnWrong').click();};l.appendChild(sel);
  const f=sel.value;const st=qStats(f||'전체');const h=document.createElement('p');h.className='hint';h.textContent=st.n?`${f||'전체'} ${statLine(st)}`:'아직 푼 퀴즈가 없어요. 🎯 퀴즈 탭에서 시작해 보세요.';l.appendChild(h);
  const rank={learning:0,recheck:1,done:2};
  w.filter(x=>!f||x.subject===f).sort((a,b)=>(rank[a.st||'learning']-rank[b.st||'learning'])||b.t-a.t).forEach(x=>{const a=document.createElement('a');if(x.st==='done')a.style.opacity='.55';a.textContent=WSTAT[x.st||'learning']+' · '+new Date(x.t).toLocaleDateString('ko-KR')+` · ${x.subject} · ${x.unit||''} · `+x.problem.replace(/```svg[\s\S]*?```/g,'').replace(/[$\\{}]/g,'').replace(/\s+/g,' ').slice(0,36);
    a.onclick=()=>{dlgWrong.close();$('tabSeg').querySelector('[data-v=quiz]').click();SET=null;Q={...x,curr:x.curr||'2015',tries:0,hints:0,done:false,by:'오답노트',verified:'📒 다시 풀기',fromWrong:true,wt:x.t};$('quizArea').replaceChildren();showQuiz();};
    const del=document.createElement('span');del.textContent=' 🗑️';del.style.cursor='pointer';del.onclick=e=>{e.stopPropagation();const ww=loadJSON(QLS.wrong,[]).filter(y=>y.t!==x.t);localStorage.setItem(QLS.wrong,JSON.stringify(ww));$('btnWrong').click();};
    a.appendChild(del);l.appendChild(a);});
  if(!dlgWrong.open)dlgWrong.showModal();};
$('qCurr').value=localStorage.getItem(QLS.curr)||'2022';fillQSubjects();setupSolveSubjects();

// ===== PWA: 서비스 워커 등록 + 공유받은 사진/글 넣기 + 바로가기 =====
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('SW 등록 실패',e)));
(async function(){const qs=new URLSearchParams(location.search);
  if(qs.get('tab')==='quiz')setTimeout(()=>$('tabSeg').querySelector('[data-v=quiz]').click(),0);
  if(qs.get('tab')==='talk')setTimeout(()=>$('tabSeg').querySelector('[data-v=talk]').click(),0);
  if(qs.get('share')!=='1'||!('caches' in window))return;
  history.replaceState(null,'',location.pathname);
  try{const c=await caches.open('hanna-share');let n=0;
    for(const req of await c.keys()){const r=await c.match(req);if(/\/shared\/text$/.test(req.url))$('problem').value=await r.text();else{const b=await r.blob();addImageFile(new File([b],'shared.jpg',{type:b.type||'image/jpeg'}));n++;}await c.delete(req);}
    if(n||$('problem').value)toast(`📥 공유받은 ${n?'사진 '+n+'장':'글'}을 넣었어요 — '풀어줘'를 누르세요`);}catch(e){console.warn(e);}})();

// ===== 🔊 읽어주기 (TTS): AI가 '말로 하는 해설 대본'으로 바꾼 뒤 읽음. Gemini TTS → OpenAI TTS → 브라우저 내장 음성 =====
const GEM_VOICES=[['Sulafat','Sulafat · 따뜻한 여성'],['Kore','Kore · 또렷한 여성'],['Aoede','Aoede · 산뜻한 여성'],['Leda','Leda · 젊은 여성'],['Achernar','Achernar · 부드러운 여성'],['Zephyr','Zephyr · 밝은 여성'],['Despina','Despina · 매끄러운 여성'],['Charon','Charon · 차분한 남성'],['Iapetus','Iapetus · 맑은 남성'],['Puck','Puck · 경쾌한 남성'],['Orus','Orus · 단단한 남성'],['Achird','Achird · 친근한 남성']];
const OA_VOICES=[['coral','coral · 여성'],['nova','nova · 여성'],['shimmer','shimmer · 여성'],['sage','sage'],['alloy','alloy'],['ash','ash · 남성'],['echo','echo · 남성'],['onyx','onyx · 남성']];
const TTSLS={engine:'hm_tts_engine',voice:'hm_tts_voice_',rate:'hm_tts_rate',auto:'hm_tts_auto',scripts:'hm_tts_scripts'};
const ttsRate=()=>+(localStorage.getItem(TTSLS.rate)||1);
const ttsAuto=()=>localStorage.getItem(TTSLS.auto)==='1';
function ttsEngines(){const s=localStorage.getItem(TTSLS.engine)||'auto';const all=[keyOf('gemini')&&'gemini',keyOf('openai')&&'openai','browser'].filter(Boolean);
  if(s!=='auto'&&all.includes(s))return [s,...all.filter(e=>e!==s)];return all;}
function ttsVoice(e){const v=localStorage.getItem(TTSLS.voice+e);if(v)return v;return e==='gemini'?'Sulafat':e==='openai'?'coral':'';}
function ttsModels(p){const l=loadJSON('hm_tts_models_'+p,[]);return l.length?l:(p==='gemini'?['gemini-3.8-flash-tts','gemini-2.5-flash-preview-tts']:['gpt-4o-mini-tts','tts-1-hd']);}
function saveTtsModels(p,d){let ids=[];
  if(p==='gemini')ids=(d.models||[]).filter(m=>(m.supportedGenerationMethods||[]).includes('generateContent')&&/tts/.test(m.name)).map(m=>m.name.replace(/^models\//,''));
  if(p==='openai')ids=(d.data||[]).map(e=>e.id).filter(id=>/tts/.test(id)&&!/-\d{4}-\d{2}-\d{2}$|-\d{4}$/.test(id));
  const sc=id=>(/lite|mini/.test(id)&&p==='gemini'?-50:0)+(/preview/.test(id)?-5:0)+ver(id.replace(/^\D+/,''))+(/^gpt/.test(id)?1000:0)+(/hd/.test(id)?1:0);
  ids.sort((a,b)=>sc(b)-sc(a));if(ids.length)localStorage.setItem('hm_tts_models_'+p,JSON.stringify(ids));}
// iOS/안드로이드: 첫 터치 때 오디오·음성 잠금 해제 (이후 자동 읽기 가능)
const AUD=new Audio();AUD.preload='auto';let ttsUnlocked=false;
const SILENT='data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
function ttsUnlock(){if(ttsUnlocked)return;ttsUnlocked=true;try{AUD.src=SILENT;AUD.play().catch(()=>{});}catch(e){}
  try{if(window.speechSynthesis){const u=new SpeechSynthesisUtterance(' ');u.volume=0;speechSynthesis.speak(u);}}catch(e){}}
document.addEventListener('click',ttsUnlock,{capture:true});
document.addEventListener('touchend',ttsUnlock,{capture:true});
// 1) 말하기 대본
function hashStr(s){let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return (h>>>0).toString(36)+s.length;}
const SCRIPT_MEM=new Map();
function scriptPrompt(md,kind){return `아래는 한나(고2)에게 화면으로 보여준 ${kind}이에요. 이것을 과외 선생님이 옆에서 말로 설명해 주는 "읽기용 한국어 대본"으로 바꿔 주세요.
규칙:
- 출력은 대본 글자만. 마크다운·LaTeX·기호(#, *, $, \\, ^, _, {}, |, →, 표 선, 이모지)를 절대 쓰지 말고 모두 우리말로 풀어 쓰기.
- 수식은 한국 수학 시간에 소리 내어 읽는 방식으로: x^2+2x → "x 제곱 더하기 2x", x^2/25 → "25분의 x 제곱", \\frac{a}{b} → "b분의 a", \\sqrt{3} → "루트 3", 2\\sqrt{3} → "2 루트 3", \\int_0^1 f(x)dx → "0부터 1까지 f x 를 x에 대해 적분", \\sum_{k=1}^{n} → "k는 1부터 n까지 시그마", \\lim_{x\\to 0} → "x가 0으로 갈 때 극한", f'(x) → "f 프라임 x", \\overrightarrow{AB} → "벡터 AB", \\angle FPF' → "각 FPF 프라임", 90^\\circ → "90도", \\overline{PF} → "선분 PF", \\pi → "파이", \\le → "작거나 같다", a_n → "a n", log_2 8 → "로그 2의 8", sin^2θ → "사인 제곱 세타", ①~⑤ → "1번"~"5번", F' → "F 프라임".
- ${/힌트/.test(kind)?'【힌트 대본】 화면의 힌트만 말로 풀어 줄 것. 정답·최종 값·결정적인 계산 결과는 절대 말하지 말고, 화면에 없는 다음 단계도 미리 알려 주지 말 것. 마지막은 "한번 해 볼까요?"처럼 스스로 풀도록 권하기.':/^문제$/.test(kind)?'【문제 읽기】 문제를 또박또박 읽어 주기만 할 것. 풀이·힌트·정답은 절대 말하지 말 것. 보기 번호와 조건은 빠짐없이.':'단순히 읽지 말고 선생님 말투("자, 먼저 ~부터 볼게요", "여기서 왜 ~냐면요")로, 각 단계에서 왜 그렇게 하는지 짧게 덧붙여 설명. 정답은 분명하게 말하기.'} 새로운 사실이나 화면과 다른 답을 지어내지 말 것.
- 그림(SVG)이 있으면 "그림을 보면 ~" 정도로 핵심만 한두 문장.
- 인사말·호칭("한나야") 없이 바로 설명을 시작하고 끝까지 존댓말. 영문자 이름은 그대로(F → F, P → P).
- ${lenPref()==='short'?'원문보다 짧게: 핵심 흐름과 정답만 2~3문단으로 요약.':lenPref()==='long'?'원문 내용을 빠짐없이, 단계마다 이유를 충분히 풀어서.':'원문 길이와 비슷하게(너무 길게 늘리지 말 것).'} 문단은 빈 줄로 구분하고, 한 문단은 3~4문장 이내.

[화면 내용]
${md}`;}
function fastModels(){return chain('fast');}
async function spokenScript(md,kind){
  const k=hashStr(md+'|'+lenPref());if(SCRIPT_MEM.has(k))return SCRIPT_MEM.get(k);
  const store=loadJSON(TTSLS.scripts,{});if(store[k]){SCRIPT_MEM.set(k,store[k].s);return store[k].s;}
  const msgs=[{role:'user',text:scriptPrompt(md,kind)}];const sys='너는 한국 고등학생 과외 선생님의 말하기 대본 작가다. 화면 해설을 정확한 우리말 낭독 대본으로 바꾼다.';
  const txt0=(await callAI(null,null,msgs,sys,{tier:'fast',kind:'읽기 대본'})).text;let txt=txt0;
  txt=txt.replace(/```[\s\S]*?```/g,'').replace(/[#*_`$\\|>]/g,'').replace(/\n{3,}/g,'\n\n').trim();
  SCRIPT_MEM.set(k,txt);store[k]={s:txt,t:Date.now()};const ks=Object.keys(store).sort((a,b)=>store[b].t-store[a].t);ks.slice(40).forEach(x=>delete store[x]);
  try{localStorage.setItem(TTSLS.scripts,JSON.stringify(store));}catch(e){}
  return txt;}
function chunkScript(s,max){const out=[];for(const para of s.split(/\n\s*\n/)){const p=para.replace(/\s+/g,' ').trim();if(!p)continue;
  if(p.length<=max){out.push(p);continue;}let cur='';for(const sen of p.match(/[^.!?。…]+[.!?。…]*\s*/g)||[p]){if((cur+sen).length>max&&cur){out.push(cur.trim());cur='';}cur+=sen;}if(cur.trim())out.push(cur.trim());}
  return out;}
// 2) 음성 만들기
function pcmToWav(b64,rate){const pcm=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const buf=new ArrayBuffer(44+pcm.length),v=new DataView(buf);const w=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
  w(0,'RIFF');v.setUint32(4,36+pcm.length,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,pcm.length,true);new Uint8Array(buf,44).set(pcm);return new Blob([buf],{type:'audio/wav'});}
async function geminiTTS(text){const key=keyOf('gemini');let last;capCheck();
  for(const m of ttsModels('gemini').slice(0,3)){for(let t=0;t<2;t++){
    const r=await fetch(`${GAPI}/models/${m}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify({contents:[{parts:[{text}]}],generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:ttsVoice('gemini')}}}}})});
    const d=await r.json().catch(()=>({}));const p=(d.candidates?.[0]?.content?.parts||[]).find(x=>x.inlineData||x.inline_data);
    if(r.ok&&p){const id=p.inlineData||p.inline_data;const mt=id.mimeType||id.mime_type||'';const um=d.usageMetadata||{};
      track('gemini',m,'음성(TTS)',um.promptTokenCount||Math.round(text.length/1.5),um.candidatesTokenCount||Math.round(id.data.length*0.75/48000*25));
      if(/wav/.test(mt))return new Blob([Uint8Array.from(atob(id.data),c=>c.charCodeAt(0))],{type:'audio/wav'});
      return pcmToWav(id.data,+((mt.match(/rate=(\d+)/)||[])[1]||24000));}
    last=d.error?.message||('HTTP '+r.status);if(r.status===404||r.status===400&&/voice|model/i.test(last))break;}}
  throw new Error('Gemini TTS: '+last);}
async function openaiTTS(text){const key=keyOf('openai');let last;
  for(const m of ttsModels('openai').slice(0,2)){const body={model:m,voice:ttsVoice('openai'),input:text,response_format:'mp3'};if(/gpt/.test(m))body.instructions='친절한 한국어 과외 선생님 말투로 또박또박 자연스럽게 읽기';
    const r=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(body)});
    if(r.ok){track('openai',m,'음성(TTS)',Math.round(text.length/1.5),Math.round(text.length*0.6));return await r.blob();}const d=await r.json().catch(()=>({}));last=d.error?.message||r.status;if(r.status===401||/credit|quota|billing/i.test(String(last)))break;}
  throw new Error('OpenAI TTS: '+last);}
function koVoice(){const vs=(window.speechSynthesis?.getVoices()||[]).filter(v=>/^ko/i.test(v.lang));const want=localStorage.getItem(TTSLS.voice+'browser');return vs.find(v=>v.name===want)||vs.find(v=>/google|yuna|sora|heami|sunhi|natural/i.test(v.name))||vs[0]||null;}
// 3) 플레이어 (한 번에 하나)
let PLAY=null;
function ttsStop(){if(!PLAY)return;PLAY.stopped=true;try{AUD.pause();}catch(e){}try{speechSynthesis.cancel();}catch(e){}PLAY.urls?.forEach(u=>URL.revokeObjectURL(u));const b=PLAY.bar;PLAY=null;paintBar(b);}
function paintBar(bar,status){if(!bar)return;const me=PLAY&&PLAY.bar===bar;const [go,pp,st,sp,info]=bar.children;
  go.style.display=me?'none':'';pp.style.display=st.style.display=me?'':'none';pp.textContent=me&&PLAY.paused?'▶ 계속':'⏸ 일시정지';info.textContent=me?(status||PLAY.status||''):'';}
function addListen(where,md,kind){if(!md||!where)return null;const bar=document.createElement('div');bar.className='ttsbar';
  bar.innerHTML=`<button class="chip">🔊 듣기</button><button class="chip" style="display:none"></button><button class="chip" style="display:none">⏹</button><select class="chip ttsrate" title="속도">${[0.8,0.9,1,1.1,1.2,1.3,1.5].map(r=>`<option value="${r}">${r}x</option>`).join('')}</select><span class="hint"></span>`;
  const [go,pp,st,sp]=bar.children;sp.value=String(ttsRate());
  go.onclick=()=>{ttsUnlock();ttsStart(bar,md,kind);};
  pp.onclick=()=>{if(!PLAY||PLAY.bar!==bar)return;PLAY.paused=!PLAY.paused;if(PLAY.engine==='browser'){PLAY.paused?speechSynthesis.pause():speechSynthesis.resume();}else{PLAY.paused?AUD.pause():AUD.play().catch(()=>{});}paintBar(bar);};
  st.onclick=ttsStop;
  sp.onchange=()=>{localStorage.setItem(TTSLS.rate,sp.value);document.querySelectorAll('.ttsrate').forEach(x=>x.value=sp.value);AUD.playbackRate=+sp.value;};
  where.appendChild(bar);return bar;}
function maybeAutoRead(bar){if(bar&&ttsAuto())setTimeout(()=>bar.children[0].click(),300);}
async function ttsStart(bar,md,kind){
  ttsStop();const P={bar,stopped:false,paused:false,status:'📝 읽기 대본 만드는 중…',urls:[]};PLAY=P;paintBar(bar);
  let script;try{script=await spokenScript(md,kind||'해설');}catch(e){if(PLAY===P){P.status='❌ 대본 실패: '+e.message;paintBar(bar);}return;}
  if(P.stopped)return;
  for(const eng of ttsEngines()){if(P.stopped)return;P.engine=eng;
    try{if(eng==='browser')await playBrowser(P,script);else await playCloud(P,script,eng);if(PLAY===P){ttsStop();}return;}
    catch(e){console.warn('TTS 실패',eng,e);if(P.stopped)return;toast(`🔊 ${eng==='gemini'?'Gemini':eng==='openai'?'OpenAI':'기기'} 음성 실패 → 다른 방법으로`);}}
  if(PLAY===P){P.status='❌ 음성을 만들 수 없어요';paintBar(bar);}
}
async function playCloud(P,script,eng){
  let chunks=chunkScript(script,eng==='gemini'?700:1500);if(chunks[0]&&chunks[0].length>260)chunks=[...chunkScript(chunks[0],260),...chunks.slice(1)]; /* 첫 소리 빨리 */
  const gen=eng==='gemini'?geminiTTS:openaiTTS;const jobs=[];
  const get=i=>jobs[i]||(jobs[i]=gen(chunks[i]));
  for(let i=0;i<chunks.length;i++){if(P.stopped)return;P.status=`🎧 ${i+1}/${chunks.length} ${i===0?'음성 만드는 중…':''}`;paintBar(P.bar);
    const blob=await get(i);if(i+1<chunks.length)get(i+1).catch(()=>{});if(P.stopped)return;
    const url=URL.createObjectURL(blob);P.urls.push(url);P.status=`🔊 ${i+1}/${chunks.length} (${eng==='gemini'?'Gemini':'OpenAI'} ${ttsVoice(eng)})`;paintBar(P.bar);
    await new Promise((res,rej)=>{AUD.onended=res;AUD.onerror=()=>rej(new Error('재생 실패'));AUD.src=url;AUD.playbackRate=ttsRate();AUD.play().catch(rej);
      const chk=setInterval(()=>{if(P.stopped){clearInterval(chk);res();}},300);AUD.addEventListener('ended',()=>clearInterval(chk),{once:true});});}
}
function playBrowser(P,script){return new Promise((res,rej)=>{if(!window.speechSynthesis)return rej(new Error('이 기기는 음성 읽기를 지원하지 않아요'));
  const chunks=chunkScript(script,180);let i=0;const v=koVoice();
  const next=()=>{if(P.stopped)return res();if(i>=chunks.length)return res();const u=new SpeechSynthesisUtterance(chunks[i]);u.lang='ko-KR';if(v)u.voice=v;u.rate=ttsRate();
    P.status=`🔊 ${i+1}/${chunks.length} (기기 음성${v?' '+v.name:''})`;paintBar(P.bar);u.onend=()=>{i++;next();};u.onerror=e=>{if(e.error==='interrupted'||e.error==='canceled')return res();i++;next();};speechSynthesis.speak(u);};
  speechSynthesis.cancel();setTimeout(next,50);});}
// 설정 화면
function fillTtsVoices(){const e=$('setTtsEngine').value==='auto'?ttsEngines()[0]:$('setTtsEngine').value;const s=$('setTtsVoice');s.replaceChildren();
  const list=e==='gemini'?GEM_VOICES:e==='openai'?OA_VOICES:(window.speechSynthesis?.getVoices()||[]).filter(v=>/^ko/i.test(v.lang)).map(v=>[v.name,v.name]);
  if(!list.length)list.push(['','(이 기기의 기본 한국어 음성)']);list.forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;s.appendChild(o);});s.dataset.eng=e;s.value=ttsVoice(e)||list[0][0];if(!s.value)s.selectedIndex=0;}
function openTtsSettings(){$('setTtsEngine').value=localStorage.getItem(TTSLS.engine)||'auto';$('setTtsAuto').checked=ttsAuto();$('setTtsRate').value=String(ttsRate());fillTtsVoices();}
function saveTtsSettings(){localStorage.setItem(TTSLS.engine,$('setTtsEngine').value);const s=$('setTtsVoice');if(s.dataset.eng)localStorage.setItem(TTSLS.voice+s.dataset.eng,s.value);
  localStorage.setItem(TTSLS.auto,$('setTtsAuto').checked?'1':'0');localStorage.setItem(TTSLS.rate,$('setTtsRate').value);document.querySelectorAll('.ttsrate').forEach(x=>x.value=$('setTtsRate').value);}
$('setTtsEngine').onchange=fillTtsVoices;if(window.speechSynthesis)speechSynthesis.onvoiceschanged=()=>{if(dlgSet.open)fillTtsVoices();};
$('btnTtsTest').onclick=()=>{ttsUnlock();saveTtsSettings();const box=$('ttsTestBox');box.replaceChildren();const b=addListen(box,'자, 타원 $\\frac{x^2}{25}+\\frac{y^2}{9}=1$ 에서 $a=5$, $b=3$ 이니까 $c=\\sqrt{25-9}=4$ 예요. 정답은 ④ 번이에요.','짧은 예시');b.children[0].click();};

// 시작
updateBadge();
paintUsage();
if(haveKeys().length)refreshAll(false).then(updateBadge);else if(!window.__pinPending)setTimeout(()=>{toast('⚙️ 처음 한 번 API 키를 넣어 주세요');openSettings();},500);
// 앱을 며칠 켜 둬도 매일 새 모델 반영
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&haveKeys().length)refreshAll(false).then(updateBadge).catch(()=>{});});
setInterval(()=>{if(haveKeys().length)refreshAll(false).then(updateBadge).catch(()=>{});},3*3600e3);
// ===== 🎙️ 대화하며 배우기: AI가 '수업(JSON 세그먼트)'을 만들고, 말하는 순서대로 화이트보드에 식·그림을 띄움 =====
const WB={convo:[],subject:'',busy:false,stop:false,paused:false,objs:{},view:{xmin:-6,xmax:6,ymin:-4.5,ymax:4.5},seg:-1,rec:null};
const WB_RULES=`
[화이트보드 수업 모드] 너는 한나 옆에서 화이트보드에 쓰고 그리면서 말로 설명하는 과외 선생님이다. 수업은 '세그먼트'(say·show_math·draw_ops)들로 이루어진다.
- 각 say는 1~3문장의 자연스러운 존댓말 '말' 대본: 마크다운·LaTeX·기호 없이 우리말로 수식을 읽는다(25분의 x 제곱, 루트 3, 벡터 AB, 각 FPF 프라임, 90도, 1번 등). 왜 그렇게 하는지 설명한다. 인사말·호칭 없이 바로.
- show_math: 그 순간 화면에 적을 짧은 판서(마크다운 + LaTeX $...$/$$...$$). 없으면 "".
- draw_ops: 그 순간 그림에 추가할 것(없으면 []). 그림이 필요 없는 과목이면 항상 []. 좌표는 수학적으로 정확하게 계산해서(소수 둘째 자리) 넣는다. 사용할 수 있는 op:
  {"op":"axes","xmin":-6,"xmax":6,"ymin":-4,"ymax":4}  (첫 그림에서 범위 지정, 격자·축)
  {"op":"point","id":"P","x":3.31,"y":2.25,"label":"P"}
  {"op":"segment","from":"P","to":"F","label":"5","dash":false}   (점 id 또는 {"x":..,"y":..})
  {"op":"vector","from":"A","to":"B","label":"a"}
  {"op":"line","from":"A","to":"B"}   (두 점을 지나는 직선, 화면 끝까지)
  {"op":"circle","cx":0,"cy":0,"r":4}
  {"op":"ellipse","cx":0,"cy":0,"a":5,"b":3}   (x축 방향 반지름 a, y축 방향 b)
  {"op":"hyperbola","cx":0,"cy":0,"a":3,"b":4,"dir":"x"}
  {"op":"parabola","vx":0,"vy":0,"p":2,"dir":"x"}   (dir x: y^2=4px 꼴, y: x^2=4py 꼴)
  {"op":"graph","y":"x^2-2*x"}   (곱셈은 반드시 *, 사용 가능: sin cos tan sqrt abs exp log pi)
  {"op":"param","x":"5*cos(t)","y":"3*sin(t)","t0":0,"t1":6.283}
  {"op":"polygon","points":["P","F","F'"],"fill":true}
  {"op":"angle","at":"P","from":"F","to":"F'","right":true,"label":"90°"}
  {"op":"label","x":1,"y":2,"text":"c=4"}
  {"op":"highlight","id":"P"}   (이미 그린 점 강조)
  {"op":"clear"}   (그림 지우기)
  모든 op에 "color" 선택 가능(예 "#dc2626"). 처음 세그먼트에서 기본 도형을 그리고, 말하는 내용에 맞춰 하나씩 추가·강조한다.
- ask_back: 수업 끝에 한나에게 던질 짧은 확인 질문(말로 읽음).
- 정답·계산은 끝까지 검산한 뒤에만 말한다.`;
function wbSys(){return systemPrompt(WB.subject)+WB_RULES;}
function parseLesson(t){let s=String(t).replace(/```(?:json)?/g,'').trim();const a=s.indexOf('{'),b=s.lastIndexOf('}');if(a<0||b<0)throw new Error('수업 형식 오류');s=s.slice(a,b+1);
  let j;try{j=JSON.parse(s);}catch(e){j=JSON.parse(s.replace(/,\s*([}\]])/g,'$1').replace(/[\u0000-\u001f]/g,' '));}
  const segs=(Array.isArray(j.segments)?j.segments:[]).map(cleanSeg).filter(Boolean).slice(0,20);if(!segs.length)throw new Error('수업 내용이 비었어요');
  return {segments:segs,ask_back:typeof j.ask_back==='string'?j.ask_back.slice(0,300):''};}
// --- 그림 (SVG) ---
const SVGNS='http://www.w3.org/2000/svg';
function wbSize(){const h=Math.round(360*(WB.view.ymax-WB.view.ymin)/(WB.view.xmax-WB.view.xmin));return {W:360,H:Number.isFinite(h)?Math.max(160,Math.min(480,h)):270};}
function X(x){const {W}=wbSize();return (x-WB.view.xmin)/(WB.view.xmax-WB.view.xmin)*W;}
function Y(y){const {H}=wbSize();return (WB.view.ymax-y)/(WB.view.ymax-WB.view.ymin)*H;}
function el(tag,attrs,parent){const e=document.createElementNS(SVGNS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);(parent||$('wbSvg')).appendChild(e);e.classList.add('wbnew');return e;}
// 수식 문자열 → 함수 (eval/new Function 없이 직접 파싱: CSP 'unsafe-eval' 불필요, 임의 코드 실행 불가)
const MATH_FN={sin:Math.sin,cos:Math.cos,tan:Math.tan,sqrt:Math.sqrt,abs:Math.abs,exp:Math.exp,log:Math.log,ln:Math.log,asin:Math.asin,acos:Math.acos,atan:Math.atan,log10:Math.log10};
function parseExpr(src,vars){
  const s=String(src||'').toLowerCase().replace(/\s+/g,'').replace(/\*\*/g,'^').replace(/π/g,'pi');if(!s||s.length>200||!/^[0-9a-z+\-*/().,^]*$/.test(s))return null;
  const toks=s.match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-z]+\d*|[-+*/^(),]/g)||[];let i=0;
  const peek=()=>toks[i],next=()=>toks[i++];
  const isAtomStart=t=>t!==undefined&&(/^[\d.]/.test(t)||/^[a-z]/.test(t)||t==='(');
  function primary(){const t=next();if(t===undefined)throw 0;
    if(/^[\d.]/.test(t)){const v=parseFloat(t);return ()=>v;}
    if(t==='('){const e=add();if(next()!==')')throw 0;return e;}
    if(t==='pi')return ()=>Math.PI;if(t==='e')return ()=>Math.E;
    if(vars.includes(t)){const k=vars.indexOf(t);return a=>a[k];}
    if(MATH_FN[t]){const f=MATH_FN[t];const arg=peek()==='('?primary():unary();return a=>f(arg(a));}
    throw 0;}
  function power(){const b=primary();if(peek()==='^'){next();const e=unary();return a=>Math.pow(b(a),e(a));}return b;}
  function unary(){if(peek()==='-'){next();const u=unary();return a=>-u(a);}if(peek()==='+'){next();return unary();}return power();}
  function mul(){let l=unary();for(;;){const t=peek();
      if(t==='*'||t==='/'){next();const r=unary(),L=l;l=t==='*'?a=>L(a)*r(a):a=>L(a)/r(a);}
      else if(isAtomStart(t)){const r=power(),L=l;l=a=>L(a)*r(a);}   // 암묵적 곱 2x, 3(x+1)
      else return l;}}
  function add(){let l=mul();for(;;){const t=peek();if(t==='+'||t==='-'){next();const r=mul(),L=l;l=t==='+'?a=>L(a)+r(a):a=>L(a)-r(a);}else return l;}}
  try{const f=add();if(i!==toks.length)return null;return f;}catch(_){return null;}}
function mkFn(expr,vars){const f=parseExpr(expr,vars);return f?(...a)=>f(a):null;}
function P(ref){if(ref&&typeof ref==='object')return {x:+ref.x,y:+ref.y};const o=WB.objs[ref];return o?{x:o.x,y:o.y}:null;}
function pathFrom(pts){let d='',pen=false;for(const p of pts){if(!p||!isFinite(p[0])||!isFinite(p[1])||Math.abs(p[1])>1e4){pen=false;continue;}d+=(pen?'L':'M')+X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1);pen=true;}return d;}
function txt(x,y,s,color,size){const t=el('text',{x:X(x)+5,y:Y(y)-6,'font-size':size||13,fill:color||'#111','font-family':'serif','font-style':'italic'});t.textContent=s;return t;}
function resetBoard(){const svg=$('wbSvg');svg.replaceChildren();WB.objs={};const {W,H}=wbSize();svg.setAttribute('viewBox',`0 0 ${W} ${H}`);el('rect',{x:0,y:0,width:W,height:H,fill:'#fff'});}
function drawOp(o){if(!o||typeof o!=='object')return;if(o.color!==undefined&&!/^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(String(o.color)))delete o.color;if(o.label!==undefined)o.label=String(o.label).slice(0,24);if(o.text!==undefined)o.text=String(o.text).slice(0,60);
  const c=o.color||'#1f2937',v=WB.view;
  switch(o.op){
  case 'clear':resetBoard();break;
  case 'axes':{const nv=(v,d)=>Number.isFinite(+v)&&v!==null&&v!==''?+v:d;let V={xmin:nv(o.xmin,-6),xmax:nv(o.xmax,6),ymin:nv(o.ymin,-4.5),ymax:nv(o.ymax,4.5)};
    if(!(V.xmax>V.xmin))V={...V,xmin:-6,xmax:6};if(!(V.ymax>V.ymin))V={...V,ymin:-4.5,ymax:4.5};WB.view=V;resetBoard();const g='#e5e7eb';
    for(let x=Math.ceil(WB.view.xmin);x<=WB.view.xmax;x++)el('line',{x1:X(x),y1:0,x2:X(x),y2:wbSize().H,stroke:g,'stroke-width':0.6});
    for(let y=Math.ceil(WB.view.ymin);y<=WB.view.ymax;y++)el('line',{x1:0,y1:Y(y),x2:wbSize().W,y2:Y(y),stroke:g,'stroke-width':0.6});
    el('line',{x1:0,y1:Y(0),x2:wbSize().W,y2:Y(0),stroke:'#6b7280','stroke-width':1.2});el('line',{x1:X(0),y1:0,x2:X(0),y2:wbSize().H,stroke:'#6b7280','stroke-width':1.2});
    txt(WB.view.xmax-0.6,0,'x','#6b7280');txt(0,WB.view.ymax-0.5,'y','#6b7280');txt(0,0,'O','#6b7280',11);break;}
  case 'point':{WB.objs[o.id||o.label]={x:+o.x,y:+o.y,el:el('circle',{cx:X(+o.x),cy:Y(+o.y),r:3.5,fill:o.color||'#4f46e5'})};if(o.label!==undefined)txt(+o.x,+o.y,o.label,o.color||'#111');break;}
  case 'segment':case 'vector':{const a=P(o.from),b=P(o.to);if(!a||!b)break;const l=el('line',{x1:X(a.x),y1:Y(a.y),x2:X(b.x),y2:Y(b.y),stroke:o.color||(o.op==='vector'?'#dc2626':'#2563eb'),'stroke-width':2,'stroke-dasharray':o.dash?'5,4':'none'});
    if(o.op==='vector'){const ang=Math.atan2(Y(b.y)-Y(a.y),X(b.x)-X(a.x)),hx=X(b.x),hy=Y(b.y);el('path',{d:`M${hx} ${hy} L${hx-10*Math.cos(ang-0.4)} ${hy-10*Math.sin(ang-0.4)} L${hx-10*Math.cos(ang+0.4)} ${hy-10*Math.sin(ang+0.4)} Z`,fill:o.color||'#dc2626'});}
    if(o.label){const px=X(b.x)-X(a.x),py=Y(b.y)-Y(a.y),L=Math.hypot(px,py)||1;const t=el('text',{x:(X(a.x)+X(b.x))/2+12*py/L*(py/L<0?-1:1)-4,y:(Y(a.y)+Y(b.y))/2+(Math.abs(py)<1?16:-12*px/L*(py/L<0?-1:1))+4,'font-size':13,fill:o.color||'#2563eb','font-family':'serif','font-style':'italic'});t.textContent=o.label;}break;}
  case 'line':{const a=P(o.from),b=P(o.to);if(!a||!b)break;const dx=b.x-a.x,dy=b.y-a.y,k=100;el('line',{x1:X(a.x-k*dx),y1:Y(a.y-k*dy),x2:X(a.x+k*dx),y2:Y(a.y+k*dy),stroke:c,'stroke-width':1.4});break;}
  case 'circle':el('ellipse',{cx:X(+o.cx||0),cy:Y(+o.cy||0),rx:Math.abs(X(+o.r)-X(0)),ry:Math.abs(Y(+o.r)-Y(0)),fill:'none',stroke:c,'stroke-width':1.6});break;
  case 'ellipse':el('ellipse',{cx:X(+o.cx||0),cy:Y(+o.cy||0),rx:Math.abs(X(+o.a)-X(0)),ry:Math.abs(Y(+o.b)-Y(0)),fill:'none',stroke:c,'stroke-width':1.8});break;
  case 'hyperbola':{const a=+o.a,b=+o.b,cx=+o.cx||0,cy=+o.cy||0;for(const s of [1,-1]){const pts=[];for(let t=-3;t<=3;t+=0.05){const ch=Math.cosh(t)*s,sh=Math.sinh(t);pts.push(o.dir==='y'?[cx+b*sh,cy+a*ch]:[cx+a*ch,cy+b*sh]);}el('path',{d:pathFrom(pts),fill:'none',stroke:c,'stroke-width':1.8});}break;}
  case 'parabola':{const p=+o.p||1,vx=+o.vx||0,vy=+o.vy||0,pts=[];for(let s=-12;s<=12;s+=0.1){pts.push(o.dir==='y'?[vx+s,vy+s*s/(4*p)]:[vx+s*s/(4*p),vy+s]);}el('path',{d:pathFrom(pts),fill:'none',stroke:c,'stroke-width':1.8});break;}
  case 'graph':{const f=mkFn(o.y,['x']);if(!f)break;const pts=[];const st=(v.xmax-v.xmin)/300;for(let x=v.xmin;x<=v.xmax;x+=st){let y;try{y=f(x);}catch(_){y=NaN;}pts.push([x,y]);}el('path',{d:pathFrom(pts),fill:'none',stroke:c,'stroke-width':1.8});break;}
  case 'param':{const fx=mkFn(o.x,['t']),fy=mkFn(o.y,['t']);if(!fx||!fy)break;const t0=+o.t0||0,t1=o.t1!==undefined?+o.t1:6.2832,pts=[];for(let i=0;i<=300;i++){const t=t0+(t1-t0)*i/300;try{pts.push([fx(t),fy(t)]);}catch(_){}}el('path',{d:pathFrom(pts),fill:'none',stroke:c,'stroke-width':1.8});break;}
  case 'polygon':{const ps=(o.points||[]).map(P).filter(Boolean);if(ps.length<3)break;el('polygon',{points:ps.map(p=>X(p.x)+','+Y(p.y)).join(' '),fill:o.fill===false?'none':(o.color||'#6366f1'),'fill-opacity':0.15,stroke:o.color||'#6366f1','stroke-width':1.4});break;}
  case 'angle':{const A=P(o.at),B=P(o.from),C=P(o.to);if(!A||!B||!C)break;const r=16,a1=Math.atan2(Y(B.y)-Y(A.y),X(B.x)-X(A.x)),a2=Math.atan2(Y(C.y)-Y(A.y),X(C.x)-X(A.x)),cx=X(A.x),cy=Y(A.y),col=o.color||'#dc2626';
    if(o.right){const u=[Math.cos(a1),Math.sin(a1)],w=[Math.cos(a2),Math.sin(a2)],s=11;el('path',{d:`M${cx+u[0]*s} ${cy+u[1]*s} L${cx+(u[0]+w[0])*s} ${cy+(u[1]+w[1])*s} L${cx+w[0]*s} ${cy+w[1]*s}`,fill:'none',stroke:col,'stroke-width':1.6});}
    else{let d=a2-a1;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;el('path',{d:`M${cx+r*Math.cos(a1)} ${cy+r*Math.sin(a1)} A${r} ${r} 0 0 ${d>0?1:0} ${cx+r*Math.cos(a2)} ${cy+r*Math.sin(a2)}`,fill:'none',stroke:col,'stroke-width':1.6});}
    if(o.label){const m=(a1+a2)/2;const t=el('text',{x:cx+28*Math.cos(m)-8,y:cy+28*Math.sin(m)+4,'font-size':12,fill:col});t.textContent=o.label;}break;}
  case 'label':{const t=el('text',{x:X(+o.x),y:Y(+o.y),'font-size':13,fill:c});t.textContent=o.text||'';break;}
  case 'highlight':{const ob=WB.objs[o.id];if(ob){el('circle',{cx:X(ob.x),cy:Y(ob.y),r:9,fill:'none',stroke:o.color||'#f59e0b','stroke-width':3,class:'wbpulse'});}break;}
  }}
function applyOps(ops){$('wbFigWrap').style.display='';document.querySelectorAll('#wbSvg .wbnew').forEach(e=>e.classList.remove('wbnew'));for(const o of ops||[]){try{drawOp(o);}catch(e){console.warn('draw',o,e);}}}
// --- 판서 + 진행 ---
function wbCard(html,cls){const d=document.createElement('div');d.className='wbstep '+(cls||'');d.innerHTML=html;$('wbSteps').appendChild(d);return d;}
function wbStatus(s){$('wbStatus').innerHTML=s||'';}
function wbButtons(){const playing=WB.busy;$('wbTalk').textContent=playing?'✋ 잠깐! (말하기)':(WB.rec?'⏹ 다 말했어요':'🎤 말하기');$('wbTalk').classList.toggle('on',!!WB.rec);
  $('wbPause').style.display=$('wbStop').style.display=playing?'':'none';$('wbPause').textContent=WB.paused?'▶ 계속':'⏸';}
async function segAudio(text){for(const eng of ttsEngines()){try{if(eng==='gemini')return {eng,blob:await geminiTTS(text)};if(eng==='openai')return {eng,blob:await openaiTTS(text)};return {eng:'browser'};}catch(e){console.warn('seg tts',eng,e);}}return {eng:'none'};}
function waitResume(){return new Promise(r=>{const t=setInterval(()=>{if(!WB.paused||WB.stop){clearInterval(t);r();}},200);});}
async function speakSeg(job,text){const a=await job;if(WB.stop)return;
  if(a.blob){const url=URL.createObjectURL(a.blob);await new Promise(res=>{AUD.onended=res;AUD.onerror=res;AUD.src=url;AUD.playbackRate=ttsRate();AUD.play().catch(res);const chk=setInterval(()=>{if(WB.stop){clearInterval(chk);try{AUD.pause();}catch(_){}res();}},200);AUD.addEventListener('ended',()=>clearInterval(chk),{once:true});});URL.revokeObjectURL(url);return;}
  if(a.eng==='browser'&&window.speechSynthesis){await new Promise(res=>{const parts=chunkScript(text,180);let i=0;const v=koVoice();const nx=()=>{if(WB.stop||i>=parts.length)return res();const u=new SpeechSynthesisUtterance(parts[i++]);u.lang='ko-KR';if(v)u.voice=v;u.rate=ttsRate();u.onend=nx;u.onerror=()=>res();speechSynthesis.speak(u);};nx();});return;}
  await new Promise(r=>setTimeout(r,Math.min(9000,400+text.length*90)));}
// ===== 수업 스트리밍: 세그먼트가 하나 오면 바로 말하기 시작, 나머지는 뒤에서 계속 생성 =====
// 받은 글자(누적)에서 완성된 JSON 객체를 차례로 꺼냄 — NDJSON이든 {"segments":[…]}든 동작
function objScanner(onObj){let pos=0,depth=0,inStr=false,escp=false;const starts=[];
  return function(text){if(text.length<pos){pos=0;depth=0;inStr=false;escp=false;starts.length=0;}for(;pos<text.length;pos++){const c=text[pos];
      if(inStr){if(escp)escp=false;else if(c==='\\')escp=true;else if(c==='"')inStr=false;continue;}
      if(c==='"'){inStr=true;continue;}
      if(c==='{'){starts.push(pos);depth++;}
      else if(c==='}'&&starts.length){const st=starts.pop();depth--;const raw=text.slice(st,pos+1);
        if(/"(say|ask_back)"\s*:/.test(raw)){let o=null;try{o=JSON.parse(raw);}catch(e){try{o=JSON.parse(raw.replace(/,\s*([}\]])/g,'$1').replace(/[\u0000-\u001f]/g,' '));}catch(_){}}
          if(o&&(typeof o.say==='string'||typeof o.ask_back==='string'))onObj(o);}}}};}
function lessonQ(){const q={segs:[],done:false,err:null,ask:null,w:[],
  push(s){this.segs.push(s);this.wake();},end(err){this.done=true;this.err=err||null;this.wake();},wake(){const w=this.w;this.w=[];w.forEach(f=>f());},wait(){return new Promise(r=>this.w.push(r));}};return q;}
function segCount(follow){const l=lenPref();return follow?(l==='short'?'1~3':l==='long'?'4~8':'2~5'):(l==='short'?'3~5':l==='long'?'8~12':'5~8');}
const NDJSON_RULE=`
[출력 형식 — 스트리밍] JSON 객체를 한 줄에 하나씩(NDJSON) 쓴다. 코드블록·다른 말 금지. 생각을 오래 하지 말고 첫 줄부터 바로 쓴다.
{"say":"...","show_math":"...","draw_ops":[...]}
{"say":"...","show_math":"...","draw_ops":[...]}
…
마지막 줄: {"ask_back":"..."}`;
// 한 세그먼트를 큐에 넣으면서 화면 표시용으로 정리
// 세그먼트 스키마 검사: 빈 말 거부, 글자 수·도형 수·좌표 범위 제한, 모르는 op 버림
const OPS=new Set(['axes','point','segment','vector','line','circle','ellipse','hyperbola','parabola','graph','param','polygon','angle','label','highlight','clear']);
const NUMK=['x','y','cx','cy','r','a','b','p','vx','vy','t0','t1','xmin','xmax','ymin','ymax'];
function cleanOp(op){if(!op||typeof op!=='object'||!OPS.has(op.op))return null;const o={op:op.op};
  const expr=op.op==='graph'||op.op==='param';
  for(const k of NUMK)if(op[k]!==undefined&&!(expr&&(k==='x'||k==='y'))){const v=+op[k];if(!Number.isFinite(v)||Math.abs(v)>1e4)return null;o[k]=v;}
  for(const k of ['id','label','text','dir','color','from','to','at','y','x','fill','dash','right'])if(op[k]!==undefined&&o[k]===undefined){const v=op[k];
    if(typeof v==='object'&&v!==null&&(k==='from'||k==='to'||k==='at')){const x=+v.x,y=+v.y;if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1e4||Math.abs(y)>1e4)return null;o[k]={x,y};}
    else if(typeof v==='boolean')o[k]=v;else o[k]=String(v).slice(0,k==='text'?60:k==='x'||k==='y'?120:24);}
  if(Array.isArray(op.points))o.points=op.points.slice(0,12).map(x=>typeof x==='object'&&x?{x:+x.x,y:+x.y}:String(x).slice(0,24));
  return o;}
function cleanSeg(o){if(!o||typeof o!=='object')return null;const say=String(o.say??'').replace(/\s+/g,' ').trim();if(!say)return null;
  return {say:say.slice(0,500),show_math:String(o.show_math??'').slice(0,1500),draw_ops:(Array.isArray(o.draw_ops)?o.draw_ops:[]).slice(0,30).map(cleanOp).filter(Boolean)};}
function pushSeg(Qu,o){if(typeof o.ask_back==='string'){if(o.ask_back.trim())Qu.ask=o.ask_back.trim().slice(0,300);return;}
  const c=cleanSeg(o);if(c&&Qu.segs.length<20)Qu.push(c);}
async function streamInto(Qu,msgs,sys,opt){const sc=objScanner(o=>pushSeg(Qu,o));
  const r=await callAI(t=>sc(t),null,msgs,sys,opt);sc(r.text);return r;}
async function playStream(Qu){
  WB.busy=true;WB.stop=false;WB.paused=false;wbButtons();const g=WB.gen=(WB.gen||0)+1;const dead=()=>WB.stop||g!==WB.gen;
  const jobs=[];let played=0;const job=i=>{if(!jobs[i]&&Qu.segs[i])jobs[i]=segAudio(Qu.segs[i].say);return jobs[i];};
  const pre=()=>{for(let k=played;k<Math.min(Qu.segs.length,played+2);k++)job(k);};
  const ow=Qu.wake.bind(Qu);Qu.wake=()=>{pre();ow();};
  let i=0;const prog=()=>`${Qu.segs.length}${Qu.done?'':'+'}`;
  for(;;){if(dead())break;if(WB.paused)await waitResume();if(dead())break;
    if(i>=Qu.segs.length){
      if(Qu.done){if(Qu.ask&&!Qu.askDone){Qu.askDone=true;Qu.segs.push({say:Qu.ask,show_math:'',draw_ops:[],ask:true});continue;}break;}
      wbStatus(`✍️ 다음 설명 쓰는 중<span class="dots"></span> <span class="lessonprog">(${i}개 말함)</span>`);await Qu.wait();continue;}
    const s=Qu.segs[i];played=i;pre();
    if(!jobs[i])wbStatus('🎧 목소리 준비 중<span class="dots"></span>');
    const a=job(i);await a;if(dead())break;
    document.querySelectorAll('.wbstep.now').forEach(e=>e.classList.remove('now'));
    const card=wbCard((s.ask?'<b>🙋 </b>':'')+(s.show_math?render(s.show_math):'')+`<div class="wbsay">🗣️ ${esc(s.say)}</div>`,'now'+(s.ask?' ask':''));
    applyOps(s.draw_ops);card.scrollIntoView({behavior:'smooth',block:'end'});
    if(!WB.tFirst){WB.tFirst=Date.now();window.__ttfs=(WB.tFirst-WB.t0)/1000;}
    wbStatus(`🔊 ${i+1}/${prog()}${Qu.done?'':' · ✍️ 뒤에서 계속 쓰는 중'}`);
    played=i+1;pre();await speakSeg(a,s.say);i++;}
  if(g!==WB.gen)return;WB.busy=false;const stopped=WB.stop;WB.stop=false;wbButtons();
  if(Qu.err&&!stopped&&!Qu.segs.length)throw Qu.err;
  if(Qu.err&&!stopped)wbStatus('<span class="err">⚠️ 설명 일부를 못 받았어요: '+esc(Qu.err.message)+'</span>');
  else if(!stopped){wbStatus('💬 궁금한 걸 말하거나 적어 주세요. (🎤 말하기)');if($('wbHands').checked)setTimeout(()=>{if(!WB.busy&&!WB.rec)wbRecord(true);},600);}
}
function wbStop(){WB.stop=true;WB.paused=false;try{AUD.pause();}catch(_){}try{speechSynthesis.cancel();}catch(_){}try{WB.abort?.abort();}catch(_){}try{WB.curQ?.wake();}catch(_){}}
async function wbAsk(text,imgs,first){
  if(!haveKeys().length){openSettings();return;}
  if(WB.busy)wbStop();
  const sid=WB.sid=(WB.sid||0)+1;   // 세션 ID: 이전 요청의 늦은 응답은 무시
  const userMsg={role:'user',text,images:(imgs||[]).map(({mime,data})=>({mime,data}))};WB.convo.push(userMsg);
  WB.t0=Date.now();WB.tFirst=0;WB.calls=[];const ac=new AbortController();WB.abort=ac;
  wbStatus('🤔 수업 준비 중<span class="dots"></span> <span class="hint"><span class="secs"></span></span>');$('wbSend').disabled=true;
  const Qu=lessonQ();WB.curQ=Qu;const sys=wbSys()+NDJSON_RULE;WB.busy=true;wbButtons();
  const live=()=>sid===WB.sid;const guard=(q)=>{const op=q.push.bind(q);q.push=x=>{if(live())op(x);};return q;};guard(Qu);
  let main;
  if(first){
    // ① 도입(빠른 모델, 사고 최소): 문제 상황 정리 1~2개 — 바로 말하기 시작
    const introQ=lessonQ();const introMsgs=[{...userMsg,text:text+`\n\n[지금 할 일] 수업의 '도입'만 하세요: 세그먼트 1~2개. 첫 세그먼트 say는 한두 문장(60자 안팎)으로 짧게. 문제에서 묻는 것과 주어진 조건만 문제에 적힌 그대로 정리하세요. 풀이 방법·공식·성질·계산·정답은 한 마디도 말하지 마세요(본론 선생님이 정확히 설명해요). 확실하지 않은 수학적 설명은 쓰지 마세요. 그림이 필요한 문제면 첫 세그먼트 draw_ops에 axes와 기본 도형(곡선·도형·주어진 점)을 그리세요. ask_back은 쓰지 마세요.`}];
    // ② 본론(기본 모델): 도입 다음부터 — 동시에 시작
    const mainMsgs=[...WB.convo.slice(0,-1),{...userMsg,text:text+`\n\n[지금 할 일] 도입(문제 상황 정리와 기본 그림: 축·주요 곡선·주어진 점)은 다른 선생님이 지금 말하고 있어요. 당신은 그 다음, '풀이 방향 잡기'부터 시작해서 세그먼트 ${segCount(false)}개로 끝까지 설명하고 마지막에 정답을 분명히 말하세요. 그림은 도입에서 그린 것 위에 덧그린다고 생각하고, 필요한 점은 id를 정해서 정의하세요(좌표는 정확히 계산).`}];
    const intro=streamInto(introQ,introMsgs,sys,{tier:'fast',prefer:['anthropic','gemini','deepseek','openai'],kind:'수업 도입',signal:ac.signal,max:1500}).then(r=>{WB.calls.push(['도입',r.p,r.m]);introQ.end();}).catch(e=>introQ.end(e));
    const mainQ=lessonQ();main=streamInto(mainQ,mainMsgs,sys,{tier:'std',kind:'수업 본론',signal:ac.signal}).then(r=>{WB.calls.push(['본론',r.p,r.m]);mainQ.end();}).catch(e=>mainQ.end(e));
    // 도입 → 본론 순서로 하나의 큐에 합침
    (async()=>{let k=0;for(;;){if(k<introQ.segs.length){Qu.push(introQ.segs[k++]);continue;}if(introQ.done)break;await introQ.wait();}
      k=0;for(;;){if(k<mainQ.segs.length){Qu.push(mainQ.segs[k++]);continue;}if(mainQ.done)break;await mainQ.wait();}
      Qu.ask=mainQ.ask;Qu.end(mainQ.err&&!mainQ.segs.length?mainQ.err:null);})();
  }else{
    const msgs=WB.convo.map((m,i)=>i===WB.convo.length-1?{...m,text:m.text+`\n\n(같은 문제의 후속 질문이에요. 세그먼트 ${segCount(true)}개로 짧고 정확하게 답하고, 필요하면 그림에 덧그리세요.)`}:m);
    streamInto(Qu,msgs,sys,{tier:'fast',kind:'수업 후속',signal:ac.signal}).then(r=>{WB.calls.push(['후속',r.p,r.m]);Qu.end();}).catch(e=>Qu.end(e));
  }
  try{await playStream(Qu);if(!live())return;
    WB.convo.push({role:'assistant',text:Qu.segs.map(s=>JSON.stringify({say:s.say,show_math:s.show_math,draw_ops:s.draw_ops})).join('\n')});
  }catch(e){if(!live())return;WB.convo.pop();WB.busy=false;wbButtons();wbStatus(e.name==='AbortError'?'⏹ 멈췄어요.':'<span class="err">❌ '+esc(e.message)+'</span>');}
  finally{if(live())$('wbSend').disabled=false;}
}
// --- 마이크: 탭해서 말하기 / 핸즈프리(조용해지면 자동 종료) ---
async function wbRecord(auto){
  if(WB.rec){WB.rec.stop();return;}
  if(!sttEngine()){toast('🎤 음성 입력은 Gemini 또는 GPT 키가 필요해요');return;}
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:true});}catch(e){toast('🎤 마이크 권한이 필요해요');return;}
  const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported(m))||'';
  const r=new MediaRecorder(stream,mime?{mimeType:mime}:{});const chunks=[];r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  let ac,iv,heard=false,quiet=0;const t0=Date.now();
  try{ac=new (window.AudioContext||window.webkitAudioContext)();const an=ac.createAnalyser();an.fftSize=1024;ac.createMediaStreamSource(stream).connect(an);const buf=new Uint8Array(an.fftSize);
    iv=setInterval(()=>{an.getByteTimeDomainData(buf);let s=0;for(const v of buf)s+=(v-128)*(v-128);const rms=Math.sqrt(s/buf.length);
      if(rms>6){heard=true;quiet=0;}else quiet+=100;$('wbLevel').style.width=Math.min(100,rms*4)+'%';
      if(auto&&((heard&&quiet>1600)||(!heard&&Date.now()-t0>8000)||Date.now()-t0>45000))r.stop();},100);}catch(_){}
  r.onstop=async()=>{clearInterval(iv);try{ac&&ac.close();}catch(_){}stream.getTracks().forEach(t=>t.stop());WB.rec=null;wbButtons();$('wbLevel').style.width='0';
    if(auto&&!heard){wbStatus('💬 말이 안 들렸어요. 🎤 말하기를 눌러 주세요.');return;}
    wbStatus('🎧 받아쓰는 중<span class="dots"></span>');
    try{const t=(await transcribe(new Blob(chunks,{type:r.mimeType||mime||'audio/webm'}))).trim();if(!t){wbStatus('💬 다시 말해 주세요.');return;}
      wbCard('🙋 '+esc(t),'me');wbAsk(t,[]);}catch(e){wbStatus('<span class="err">❌ '+esc(e.message)+'</span>');}};
  r.start(250);WB.rec=r;wbButtons();wbStatus(auto?'🎙️ 듣고 있어요… (말을 멈추면 자동으로 보내요)':'🎙️ 듣고 있어요… 다 말하면 ⏹ 눌러 주세요');
}
$('wbTalk').onclick=()=>{ttsUnlock();if(WB.busy){wbStop();setTimeout(()=>wbRecord(false),150);return;}wbRecord(false);};
$('wbPause').onclick=()=>{WB.paused=!WB.paused;if(WB.paused){try{AUD.pause();}catch(_){}try{speechSynthesis.pause();}catch(_){}}else{if(AUD.src&&AUD.currentTime>0&&!AUD.ended)AUD.play().catch(()=>{});try{speechSynthesis.resume();}catch(_){}}wbButtons();};
$('wbStop').onclick=()=>{wbStop();wbStatus('⏹ 멈췄어요. 궁금한 걸 말하거나 적어 주세요.');};
$('wbSend').onclick=()=>{ttsUnlock();const t=$('wbText').value.trim();if(!t)return;$('wbText').value='';
  if(!WB.convo.length){wbStart(t);return;}wbCard('🙋 '+esc(t),'me');wbAsk(t,[]);};
$('wbText').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('wbSend').click();}});
function wbStart(text){const imgs=images.slice();images=[];renderThumbs();
  wbStop();WB.sid=(WB.sid||0)+1;WB.convo=[];WB.subject=$('subject').value||'';$('wbSteps').replaceChildren();WB.view={xmin:-6,xmax:6,ymin:-4.5,ymax:4.5};resetBoard();$('wbFigWrap').style.display='none';
  wbCard('📌 '+esc(text||'(사진 문제)'),'me');
  wbAsk(`다음 문제를 화이트보드 수업으로 처음부터 설명해 주세요. 첫 세그먼트에서 문제 상황을 정리하고(그림이 필요한 문제면 axes와 기본 도형), 단계마다 판서와 그림을 추가하고, 마지막에 정답을 분명히 말해 주세요.\n\n문제:\n${text||'(첨부한 사진의 문제)'}`,imgs,true);}
$('wbBegin').onclick=()=>{ttsUnlock();const t=$('wbText').value.trim();
  if(!t&&!images.length){const last=convo.find(m=>m.role==='user');if(last&&current){images=(last.images||[]).map(im=>({...im,url:'data:'+im.mime+';base64,'+im.data}));wbStart(current.title);return;}toast('문제를 적거나 📷 사진을 넣어 주세요');return;}
  $('wbText').value='';wbStart(t);};
$('wbCam').onclick=()=>$('fileCam').click();

// 헤더 높이(사용량 칩 포함)에 맞춰 sticky 타이머·화이트보드 위치 조정
(()=>{const h=document.querySelector('header');const f=()=>document.documentElement.style.setProperty('--hh',h.offsetHeight+'px');f();addEventListener('resize',f);try{new ResizeObserver(f).observe(h);}catch(_){}})();
