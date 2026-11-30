// 한나 과외쌤 서비스 워커 — 앱 화면(셸) 캐시 + 안드로이드 공유(Share Target) 이미지 받기
const VER='hanna-v8';
const SHELL=['./','./index.html','./app.js','./manifest.json','./icons/icon-192.png','./icons/icon-512.png','./icons/apple-touch-icon.png',
  'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css','https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js','https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js','https://cdn.jsdelivr.net/npm/dompurify@3.5.0/dist/purify.min.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VER).then(c=>Promise.all(SHELL.map(u=>c.add(new Request(u,{mode:/^https:/.test(u)?'cors':'same-origin',credentials:'omit'})).catch(()=>{})))).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>/^hanna-v\d+/.test(k)&&k!==VER).map(k=>caches.delete(k))))  /* 이 앱(hanna-v*) 캐시만 정리 */.then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const req=e.request,url=new URL(req.url);
  // 공유받은 이미지: 캐시에 잠깐 넣고 앱으로 이동
  if(req.method==='POST'&&url.pathname.endsWith('/share-target')){
    e.respondWith((async()=>{const fd=await req.formData();const c=await caches.open('hanna-share');let n=0;
      for(const f of fd.getAll('images')){if(f&&f.type&&f.type.startsWith('image/')){await c.put(`./shared/${Date.now()}_${n++}`,new Response(f,{headers:{'Content-Type':f.type}}));}}
      const text=[fd.get('title'),fd.get('text'),fd.get('url')].filter(Boolean).join('\n');if(text)await c.put('./shared/text',new Response(text));
      return Response.redirect('./?share=1',303);})());
    return;
  }
  if(req.method!=='GET')return;
  // AI API 호출은 절대 캐시하지 않음
  if(!(url.origin===location.origin||url.hostname==='cdn.jsdelivr.net'))return;
  // 앱 화면은 네트워크 우선(업데이트 바로 반영), 오프라인이면 캐시
  if(req.mode==='navigate'||url.pathname.endsWith('/index.html')){
    e.respondWith(fetch(req).then(r=>{if(r.ok){const cp=r.clone();caches.open(VER).then(c=>c.put('./index.html',cp));}return r;}).catch(()=>caches.match('./index.html').then(r=>r||caches.match('./'))));return;}
  // 앱 코드(app.js)도 네트워크 우선 — 업데이트가 바로 반영되게
  if(url.origin===location.origin&&url.pathname.endsWith('/app.js')){
    e.respondWith(fetch(req).then(r=>{if(r.ok){const cp=r.clone();caches.open(VER).then(c=>c.put(req,cp));}return r;}).catch(()=>caches.match(req)));return;}
  // 나머지(아이콘·KaTeX 등): 캐시 우선 + 백그라운드 갱신. CDN 파일은 index.html의 SRI 해시로 다시 검사됨(opaque 응답은 저장 안 함)
  e.respondWith(caches.match(req).then(hit=>{const net=fetch(req).then(r=>{if(r.ok&&r.type!=='opaque'){const cp=r.clone();caches.open(VER).then(c=>c.put(req,cp));}return r;}).catch(()=>hit);return hit||net;}));
});
