// Service worker de DT Fútbol (web publicada). Lo arma cada build (scripts/pwa.ts), con la versión y la lista de
// archivos de assets/ adentro.
//
// Qué hace:
//  - Al instalarse guarda todo el juego (la lista PRECACHE), así abre sin conexión desde la primera visita completa.
//  - La página se pide siempre a la red primero (llega la versión nueva enseguida) y, si no hay red o tarda más de
//    4 segundos, sale la última guardada.
//  - assets/ lleva hash en el nombre y no cambia nunca: sale de la caché.
//  - Escudos, fondos y estadios se guardan a medida que se ven y se renuevan por detrás (caché aparte, que no se
//    borra con cada versión).
//  - Nunca guarda version.json ni sw.js: con ellos el juego se entera de que hay una versión nueva.
//
// Versión nueva: el service worker nuevo se instala al lado y ESPERA. La página avisa «hay una versión nueva» y, con
// un toque, le manda 'SALTEAR' y recarga (src/pwa.ts). Si nadie toca, entra solo cuando se cierran todas las
// pestañas. La primera instalación sí se activa de entrada. Nadie queda trabado: una pestaña vieja consulta
// version.json y avisa, y el navegador revisa sw.js al abrir y cada pocas horas.
const VERSION='0.47.0-mxuo3lee';
const PRECACHE=["./","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","fondos/tunel-2026.jpg","fondos/oficina-2026.jpg","assets/acerenza-amestoy-op_qFjyZ.png","assets/apolo-centro-capilar-C-WSun6Q.png","assets/base-jugadores-0-CQnmzF8s.js","assets/base-jugadores-1-rkh6QKft.js","assets/base-jugadores-2-pu0oV2Jr.js","assets/base-jugadores-3-CNSiKArr.js","assets/copa-selecciones-CBPQ9vYt.js","assets/datos-clubes-carga-CYSzLfcu.js","assets/datos-diferidos-carga-cUuhL7UB.js","assets/datos-diferidos-pyRRWAeq.js","assets/domus-BRKDU1oP.png","assets/fantastico-D544p_mF.png","assets/index-BI2Z78lY.js","assets/index-HvgeT3NP.js","assets/juego-C5aNMEfM.css","assets/juego-DhIeXMOR.js","assets/kaizen-international-DUPm0IBq.png","assets/kaizen-sports-BbCQBExF.png","assets/kaizen-sports-blanco-Bt1Sf0ZW.png","assets/kicket-BY0MXK1D.png","assets/la-pizza-casera-D0Q_Wn5f.png","assets/ligas-ofi-historia-ajoy9uuR.js","assets/main-Bv7dISXd.js","assets/main-j2hAIzbQ.css","assets/oliveira-filho-CeUbSL53.png","assets/palmares-BadtpY38.js","assets/palmares-fem-CYrrMMXx.js","assets/punta-ballena-cafe-C2aYXtxx.png","assets/punto-clinicas-DAwuA4Al.png","assets/rudolpharq-Ch4gdHTo.png","assets/selecciones-DhyKDCqj.js","assets/semanario-voces-23-anos-B1k5JUVo.png","assets/semanario-voces-DsVFVmTC.png","assets/softruck-BpVRP1zt.png","assets/zona-franca-libertad-BqUpp_8Q.png"];
const CACHE='pcf-'+VERSION;
const MEDIOS='pcf-medios';
const TOPE_RED=4000;

self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  // Lo de assets/ lleva hash en el nombre: nunca cambia, así que sale de la caché HTTP si el navegador ya lo bajó
  // (la primera carga no baja dos veces el mismo JavaScript). Lo demás ('./', manifiesto, íconos) se pide con
  // 'reload', que salta esa caché: se guarda lo que hay en el servidor ahora, no una copia vieja.
  await c.addAll(PRECACHE.map(u=>new Request(u,u.startsWith('assets/')?{}:{cache:'reload'})));
  if(!self.registration.active) await self.skipWaiting();   // primera instalación: no hay versión vieja a la que esperar
})()));
self.addEventListener('message',e=>{ if(e.data==='SALTEAR') self.skipWaiting(); });
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys()) if(k!==CACHE&&k!==MEDIOS) await caches.delete(k);
  await self.clients.claim();
})()));

const guardar=(cache,req,res)=>{ if(res&&res.ok&&res.type==='basic'){ const copia=res.clone(); caches.open(cache).then(c=>c.put(req,copia)).catch(()=>{}); } return res; };
const conTope=(p,ms)=>new Promise((ok,mal)=>{ const t=setTimeout(()=>mal(new Error('tarda')),ms); p.then(r=>{ clearTimeout(t); ok(r); },e=>{ clearTimeout(t); mal(e); }); });
const raiz=()=>new URL('./',self.registration.scope).href;

/** Lo que se pide siempre a la red, sin tocar: la versión publicada, el propio service worker y el panel de administración. */
const directo=u=>/\/(version\.json|sw\.js|admin\.html)$/.test(u.pathname)||u.pathname.includes('/assets/admin');

self.addEventListener('fetch',e=>{
  const req=e.request; if(req.method!=='GET') return;
  const url=new URL(req.url); if(url.origin!==self.location.origin) return;   // Supabase y fuentes: directo a la red
  if(directo(url)) return;
  if(req.mode==='navigate'){
    e.respondWith((async()=>{
      const red=fetch(req).then(r=>guardar(CACHE,req,r)); red.catch(()=>{});
      try{ return await conTope(red,TOPE_RED); }
      catch{
        // sin red, o con una red que tarda: sale la última página guardada; si no hay ninguna, se espera a la red
        const guardada=(await caches.match(req,{ignoreSearch:true}))||(await caches.match(raiz()));
        if(guardada) return guardada;
        return red;
      }
    })());
    return;
  }
  if(url.pathname.includes('/assets/')){
    e.respondWith(caches.match(req).then(x=>x||fetch(req).then(r=>guardar(CACHE,req,r))));
    return;
  }
  // escudos, fondos, estadios, íconos: de la caché si está (la de medios o la del juego, que trae el manifiesto y los
  // íconos) y se renueva por detrás; sin caché ni red, un error de red limpio y no una respuesta vacía
  e.respondWith((async()=>{
    const c=await caches.open(MEDIOS);
    const x=(await c.match(req))||(await caches.match(req));
    const red=fetch(req).then(r=>guardar(MEDIOS,req,r)).catch(()=>undefined);
    e.waitUntil(red);
    return x||(await red)||Response.error();
  })());
});
