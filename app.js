/* Bisiklet — web sürümü. Saf hesaplar geo.js içinde. */
(function () {
  'use strict';
  const G = window.Geo, esc = G.esc;
  const $ = s => document.querySelector(s);
  const icon = (name, extra) => '<svg class="ui-icon ' + (extra || '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#i-' + name + '"></use></svg>'; 
  const TILE = 'https://tiles.openfreemap.org';
  const BR = 'https://brouter.de/brouter';
  const OVERPASS = 'https://overpass-api.de/api/interpreter';

  /* ---------- kayıt ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem('bs.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('bs.' + k, JSON.stringify(v)); return true; } catch (e) { toast('Telefona kaydedilemedi (yer kalmamış olabilir).'); return false; } },
    del(k) { try { localStorage.removeItem('bs.' + k); } catch (e) { /* yok */ } }
  };
  const DEFAULTS = { gecis: 'yoldan', kopru: 'sorun', yol: 'sakin', harita: 'oto', ses: true, onboarded: false };
  const S = {
    set: Object.assign({}, DEFAULTS, store.get('settings', {})),
    zone: store.get('zone', null),
    saved: store.get('saved', []),
    rides: store.get('rides', []),
    crossings: store.get('crossings', []),
    pos: null, points: [], start: null, routes: [], sel: 0, busy: false, planId: 0,
    ride: null, tab: 'harita', poi: { su: false, tamir: false, gecit: false }, follow: true, pickHome: false
  };
  const saveSettings = () => store.set('settings', S.set);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const moving = () => !!(S.pos && S.pos.speed > 0.85 && Date.now() - S.pos.t < 8000); // 3 km/sa; eski ölçüm sayılmaz

  /* ---------- küçük arayüz parçaları ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 4200);
  }
  let sheetClose = null;
  function sheet(html, actions, onClose) {
    closeSheet();
    const body = $('#sheet-body'); body.innerHTML = html; sheetClose = onClose || null;
    body.onclick = e => {
      const b = e.target.closest('[data-a]');
      if (b && actions && actions[b.dataset.a]) actions[b.dataset.a](b, e);
    };
    $('#sheet').classList.remove('hidden');
  }
  function closeSheet() {
    $('#sheet').classList.add('hidden');
    const f = sheetClose; sheetClose = null; if (f) f();
  }
  $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
  function ask(title, text, buttons) {
    return new Promise(res => {
      let done = false;
      const finish = v => { if (done) return; done = true; res(v); };
      sheet('<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="stack">' +
        buttons.map(b => '<button class="btn big ' + (b.cls || '') + '" data-a="' + b.id + '">' + esc(b.label) + '</button>').join('') + '</div>',
        Object.fromEntries(buttons.map(b => [b.id, () => { finish(b.id); closeSheet(); }])),
        () => finish(null));
    });
  }

  /* ---------- ses ve ekran ---------- */
  function say(text, urgent) {
    if (!S.set.ses || !window.speechSynthesis) return;
    if (urgent) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'tr-TR';
    const v = speechSynthesis.getVoices().find(x => x.lang.replace('_', '-').toLowerCase().startsWith('tr'));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
  const spokenDist = m => m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' kilometre' : Math.max(10, Math.round(m / 10) * 10) + ' metre';
  let lock = null;
  async function keepAwake() { try { lock = await navigator.wakeLock.request('screen'); } catch (e) { /* desteklenmiyor */ } }
  function letSleep() { try { lock && lock.release(); } catch (e) { /* yok */ } lock = null; }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.ride) keepAwake(); });

  /* ---------- harita ---------- */
  let map = null, blankMap = false, meMarker = null;
  const BLANK = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e9e7f0' } }] };
  function darkNow() {
    if (S.set.harita === 'koyu') return true;
    if (S.set.harita === 'acik') return false;
    const h = new Date().getHours(); return h >= 19 || h < 7;
  }
  async function loadStyle() {
    try {
      const r = await fetch(TILE + '/styles/' + (darkNow() ? 'dark' : 'liberty'), { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error();
      blankMap = false; return await r.json();
    } catch (e) { blankMap = true; return BLANK; }
  }
  const fc = f => ({ type: 'FeatureCollection', features: f });
  const line = (c, props) => ({ type: 'Feature', properties: props || {}, geometry: { type: 'LineString', coordinates: c } });
  function addLayers() {
    if (!map.getSource('zone')) {
      map.addSource('zone', { type: 'geojson', data: fc([]) });
      map.addLayer({ id: 'zone', type: 'fill', source: 'zone', paint: { 'fill-color': '#E8753F', 'fill-opacity': 0.12 } });
      map.addSource('routes', { type: 'geojson', data: fc([]) });
      const lay = { 'line-cap': 'round', 'line-join': 'round' };
      map.addLayer({ id: 'r-alt', type: 'line', source: 'routes', filter: ['==', ['get', 't'], 'alt'], layout: lay, paint: { 'line-color': '#8b8d99', 'line-width': 4, 'line-dasharray': [1, 2] } });
      map.addLayer({ id: 'r-case', type: 'line', source: 'routes', filter: ['==', ['get', 't'], 'sel'], layout: lay, paint: { 'line-color': '#ffffff', 'line-width': 10 } });
      map.addLayer({ id: 'r-sel', type: 'line', source: 'routes', filter: ['==', ['get', 't'], 'sel'], layout: lay, paint: { 'line-color': '#E8753F', 'line-width': 6 } });
      map.addLayer({ id: 'r-track', type: 'line', source: 'routes', filter: ['==', ['get', 't'], 'iz'], layout: lay, paint: { 'line-color': '#172B40', 'line-width': 4 } });
    }
    setLines();
  }
  function setLines() {
    const src = map && map.getSource('routes'); if (!src) return;
    const f = [];
    if (S.ride) {
      if (S.ride.route) f.push(line(S.ride.route.coords, { t: 'sel' }));
      else if (S.ride.track.length > 1) f.push(line(S.ride.track, { t: 'iz' }));
    } else if (S.viewTrack) f.push(line(S.viewTrack, { t: 'iz' }));
    else S.routes.forEach((r, i) => f.push(line(r.coords, { t: i === S.sel ? 'sel' : 'alt' })));
    src.setData(fc(f));
    const z = [];
    if (S.zone) {
      const ring = []; for (let a = 0; a <= 360; a += 10) ring.push(G.destPoint(S.zone.c, S.zone.r, a));
      z.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } });
    }
    map.getSource('zone').setData(fc(z));
  }
  function fit(coords) {
    if (!map || !coords.length) return;
    const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
    coords.forEach(c => b.extend(c));
    map.fitBounds(b, { padding: { top: 150, bottom: Math.min(380, innerHeight * 0.48), left: 40, right: 40 }, maxZoom: 16, duration: 500 });
  }
  function marker(ll, cls, text, label, onClick) {
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'mk ' + cls; el.innerHTML = text; el.setAttribute('aria-label', label);
    el.addEventListener('click', e => { e.stopPropagation(); if (onClick) onClick(); });
    return new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map);
  }
  let pointMarkers = [], poiMarkers = [], mineMarkers = [];
  function drawMarkers() {
    if (!map) return;
    pointMarkers.forEach(m => m.remove()); mineMarkers.forEach(m => m.remove());
    const list = S.ride ? S.ride.stops.filter(s => !s.done).concat(S.ride.dest ? [S.ride.dest] : []) : S.points;
    pointMarkers = list.map((p, i) => marker(p.ll, 'stop', p.kind === 'gecit' ? icon('crossing') : i === list.length - 1 ? icon('finish') : '<span class="mk-number">' + (i + 1) + '</span>', p.name));
    mineMarkers = S.crossings.map(c => marker(c.ll, 'mine', icon('crossing'), 'Senin işaretlediğin geçit',
      () => pointSheet(c.ll, 'Senin işaretlediğin geçit', 'gecit', c.id)));
  }
  function updateMe() {
    if (!map || !S.pos) return;
    if (!meMarker) {
      const el = document.createElement('div'); el.className = 'me';
      meMarker = new maplibregl.Marker({ element: el, rotationAlignment: 'map' }).setLngLat(S.pos.ll).addTo(map);
    }
    meMarker.setLngLat(S.pos.ll);
    if (S.pos.heading != null) { meMarker.getElement().classList.add('has-dir'); meMarker.setRotation(S.pos.heading); }
  }
  async function initMap() {
    if (!window.maplibregl) { toast('Harita kütüphanesi yüklenemedi.'); return; }
    maplibregl.setWorkerUrl(new URL('maplibre-gl-csp-worker.js', location.href).href);
    const style = await loadStyle();
    try {
      map = new maplibregl.Map({ container: 'map', style, center: S.pos ? S.pos.ll : [28.99, 41.02], zoom: 12, attributionControl: false });
    } catch (e) { toast('Bu tarayıcı haritayı çizemiyor (WebGL kapalı).'); return; }
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: blankMap ? '© OpenStreetMap' : undefined }), 'top-right');
    map.on('style.load', addLayers);
    map.on('click', onMapClick);
    map.on('moveend', loadPois);
    map.on('dragstart', () => { if (S.ride) { S.follow = false; $('#follow').classList.remove('hidden'); } });
    drawMarkers(); updateMe();
  }
  async function restyle() { if (map) map.setStyle(await loadStyle()); }

  /* ---------- konum ---------- */
  let watchId = null, centered = false, gpsWarned = false;
  function startGps() {
    if (watchId != null) return;
    if (!navigator.geolocation) { toast('Bu tarayıcı konum veremiyor.'); return; }
    watchId = navigator.geolocation.watchPosition(p => {
      const c = p.coords;
      const fix = { ll: [c.longitude, c.latitude], acc: c.accuracy, speed: c.speed, heading: c.heading, t: p.timestamp };
      if (S.ride && S.ride.sim) { S.realPos = fix; return; }
      onPosition(fix);
    }, err => {
      if (gpsWarned) return;
      if (err.code === 1) { gpsWarned = true; toast('Konum izni kapalı. Tarayıcının site ayarlarından açabilirsin.'); }
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  }
  function onPosition(p) {
    const prev = S.pos;
    const d = prev ? G.dist(prev.ll, p.ll) : 0, dt = prev ? (p.t - prev.t) / 1000 : 0;
    if (p.speed == null || isNaN(p.speed)) p.speed = dt > 0 ? d / dt : 0;
    if (p.heading == null || isNaN(p.heading)) p.heading = d > 4 ? G.bearing(prev.ll, p.ll) : prev ? prev.heading : null;
    S.pos = p; updateMe();
    if (!centered && map && !S.ride && !S.points.length && !S.viewTrack) { centered = true; map.jumpTo({ center: p.ll, zoom: 15 }); }
    if (S.ride) rideTick(p);
  }

  /* ---------- rota motoru ---------- */
  class RouteError extends Error { constructor(kind, detail) { super(detail || kind); this.kind = kind; } }
  async function uploadProfile(base, kopru, force) {
    const key = base + '-' + kopru, cache = store.get('profiles', {});
    if (!force && cache[key] && Date.now() - cache[key].t < 86400000) return cache[key].id;
    try {
      const src = await (await fetch(base + '.brf')).text();
      const body = G.bridgeProfile(src, kopru === 'asla' ? 10000 : 8, kopru === 'asla');
      const r = await fetch(BR + '/profile', { method: 'POST', body, signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      if (!j.profileid || j.error) throw new Error(j.error);
      cache[key] = { id: j.profileid, t: Date.now() }; store.set('profiles', cache);
      return j.profileid;
    } catch (e) { throw new RouteError(navigator.onLine ? 'profile' : 'net', String(e.message || e)); }
  }
  async function brouter(lls, opt, retry) {
    opt = opt || {};
    const kopru = opt.kopru || S.set.kopru, yol = S.set.yol;
    let profile = yol === 'kisa' ? 'shortest' : 'trekking';
    if (kopru !== 'sorun') profile = await uploadProfile(profile, kopru, retry);
    const q = new URLSearchParams({
      lonlats: lls.map(p => p[0].toFixed(6) + ',' + p[1].toFixed(6)).join('|'),
      profile, alternativeidx: opt.alt || 0, format: 'geojson', timode: '2'
    });
    if (yol === 'sakin') q.set('profile:avoid_unsafe', '1');
    if (yol === 'duz') q.set('profile:consider_elevation', '1');
    if (kopru === 'asla') q.set('profile:allow_steps', '0');
    if (opt.heading != null) q.set('heading', Math.round(opt.heading));
    let res, text;
    try {
      res = await fetch(BR + '?' + q, { signal: AbortSignal.timeout(25000) });
      text = await res.text();
    } catch (e) { throw new RouteError('net'); }
    if (!res.ok || !text.trim().startsWith('{')) {
      if (kopru !== 'sorun' && !retry && /profile|custom/i.test(text)) return brouter(lls, opt, true);
      throw new RouteError('server', text.slice(0, 160));
    }
    const f = JSON.parse(text).features[0];
    const coords = f.geometry.coordinates.map(c => [c[0], c[1]]);
    const cum = G.cumulative(coords), pr = f.properties;
    return { coords, cum, dist: cum[cum.length - 1], time: +pr['total-time'] || 0, ascend: +pr['filtered ascend'] || 0, hints: G.parseHints(pr.voicehints, cum) };
  }
  /* Ev bölgesindeki noktalar sunucuya gönderilmez; bölgenin kenarı gönderilir. */
  function hideZone(lls) {
    const Z = S.zone;
    if (!Z) return { lls, start: false, end: false };
    const out = lls.filter(p => !G.inZone(Z, p));
    if (!out.length) return null;
    return {
      lls: lls.map((p, i) => G.inZone(Z, p) ? G.zoneExit(Z, p, lls.slice(i + 1).find(q => !G.inZone(Z, q)) || out[out.length - 1]) : p),
      start: G.inZone(Z, lls[0]), end: G.inZone(Z, lls[lls.length - 1])
    };
  }
  function routeErrorText(e) {
    if (e.kind === 'net') return 'İnternet yok ya da rota sunucusu cevap vermiyor. Kayıtlı rotalar Akış sekmesinde.';
    return 'Rota bulunamadı. Noktaları yola daha yakın seçmeyi dene.';
  }

  /* ---------- rota planlama ---------- */
  async function plan(kopruOverride) {
    if (!S.points.length) return;
    const origin = S.start ? S.start.ll : S.pos && S.pos.ll;
    if (!origin) { startGps(); toast('Konum henüz yok. Haritaya dokunup "Buradan başla" da diyebilirsin.'); return; }
    const hz = hideZone([origin].concat(S.points.map(p => p.ll)));
    if (!hz) { toast('Başlangıç ve hedef ev bölgende; rota gerekmiyor.'); return; }
    const id = ++S.planId, kopru = kopruOverride || S.set.kopru;
    S.busy = true; S.routes = []; S.sel = 0; S.viewTrack = null; renderPanel(); setLines();
    for (let alt = 0; alt < 3; alt++) {
      try {
        const r = await brouter(hz.lls, { alt, kopru });
        if (id !== S.planId) return;
        r.kopru = kopru; r.homeStart = hz.start; r.homeEnd = hz.end; r.origin = hz.lls[0];
        if (!S.routes.some(o => Math.abs(o.dist - r.dist) < 25)) S.routes.push(r);
        renderPanel(); setLines();
        if (alt === 0) fit(r.coords);
      } catch (e) {
        if (id !== S.planId) return;
        if (alt > 0) break;
        S.busy = false; renderPanel();
        if (kopru !== 'sorun' && e.kind !== 'net') {
          const why = e.kind === 'profile' ? 'Köprü kuralı şu an rota sunucusuna uygulanamıyor.' : 'Köprüsüz yol bulunamadı.';
          if (await ask(why, 'Köprülü rotayı göstereyim mi?', [{ id: 'y', label: 'Evet, göster', cls: 'primary' }, { id: 'n', label: 'Hayır' }]) === 'y') plan('sorun');
        } else toast(routeErrorText(e));
        return;
      }
    }
    S.busy = false; renderPanel();
  }
  function clearPlan() {
    S.planId++; S.points = []; S.routes = []; S.start = null; S.busy = false; S.viewTrack = null;
    renderPanel(); setLines(); drawMarkers();
  }
  function renderPanel() {
    const el = $('#panel');
    if (S.pickHome) { el.innerHTML = '<b>Evinin olduğu yere dokun</b><div class="muted">Gerçek nokta saklanmaz; merkezi kaydırılmış bir bölge saklanır.</div><div class="row"><button class="btn" data-a="cancelhome">Vazgeç</button></div>'; return; }
    if (S.viewTrack) { el.innerHTML = '<b>Geçmiş sürüş</b><div class="row"><button class="btn" data-a="clear">Kapat</button></div>'; return; }
    if (!S.points.length) {
      el.innerHTML = '<b>Nereye gidiyoruz?</b><div class="muted">Haritaya dokun ya da yukarıdan ara. Birden çok durak ekleyebilirsin.' +
        (S.start ? ' Başlangıç seçildi: ' + esc(S.start.name) + '.' : '') + '</div>';
      return;
    }
    let h = '<div class="item"><span>' + icon('start') + ' ' + esc(S.start ? S.start.name : 'Konumum') + '</span>' + (S.start ? '<button data-a="clearstart" aria-label="Başlangıcı kaldır">' + icon('close') + '</button>' : '') + '</div>';
    h += S.points.map((p, i) => '<div class="item"><span>' + (i === S.points.length - 1 ? icon('finish') : icon('waypoint')) + ' ' + esc(p.name) + '</span><button data-a="del" data-i="' + i + '" aria-label="Kaldır">' + icon('close') + '</button></div>').join('');
    if (S.routes.length) {
      h += '<div class="alts">' + S.routes.map((r, i) => '<button class="alt' + (i === S.sel ? ' on' : '') + '" data-a="sel" data-i="' + i + '" aria-pressed="' + (i === S.sel) + '"><b>' + G.fmtDist(r.dist) + '</b><br><span class="muted">' + (r.time ? G.fmtDur(r.time) + ' · ' : '') + icon('elevation') + ' ' + Math.round(r.ascend) + ' m</span></button>').join('') + '</div>';
      const r = S.routes[S.sel];
      if (r.homeStart || r.homeEnd) h += '<div class="note">' + icon('lock') + ' Ev bölgesi: rota bölgenin ' + (r.homeStart ? 'kenarından başlıyor' : 'kenarında bitiyor') + '.</div>';
      h += '<div class="row"><button class="btn primary grow" data-a="ride">' + icon('play') + ' Sür</button><button class="btn" data-a="sim">Evde dene</button></div>' +
        '<div class="row"><button class="btn small" data-a="save">' + icon('save') + ' Kaydet</button><button class="btn small" data-a="share">' + icon('share') + ' Paylaş</button><button class="btn small" data-a="gpx">' + icon('route') + ' GPX</button><button class="btn small" data-a="offline">' + icon('download') + ' İndir</button><button class="btn small" data-a="clear">' + icon('trash') + ' Temizle</button></div>';
      if (S.busy) h += '<div class="muted">Başka yollar aranıyor…</div>';
    } else if (S.busy) h += '<div class="note">Rota hesaplanıyor…</div><div class="row"><button class="btn" data-a="clear">Vazgeç</button></div>';
    else h += '<div class="row"><button class="btn primary grow" data-a="plan">Rota oluştur</button><button class="btn" data-a="clear">Temizle</button></div>';
    el.innerHTML = h;
  }
  $('#panel').addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, r = S.routes[S.sel];
    if (a === 'plan') plan();
    else if (a === 'clear') clearPlan();
    else if (a === 'clearstart') { S.start = null; S.routes = []; renderPanel(); setLines(); if (S.points.length) plan(); }
    else if (a === 'del') { S.planId++; S.busy = false; S.points.splice(+b.dataset.i, 1); S.routes = []; renderPanel(); setLines(); drawMarkers(); if (S.points.length) plan(); }
    else if (a === 'sel') { S.sel = +b.dataset.i; renderPanel(); setLines(); }
    else if (a === 'ride') startRide(r);
    else if (a === 'sim') startRide(r, { sim: true });
    else if (a === 'save') saveRoute(r);
    else if (a === 'share') shareRoute();
    else if (a === 'gpx') shareGpx(r.coords, routeName());
    else if (a === 'offline') downloadOffline(r.coords);
    else if (a === 'cancelhome') { S.pickHome = false; renderPanel(); }
  });
  const routeName = () => S.points.length ? S.points[S.points.length - 1].name : 'Rota';
  function saveRoute(r) {
    const round = p => [+p[0].toFixed(6), +p[1].toFixed(6)];
    S.saved.unshift({
      id: uid(), t: Date.now(), name: routeName(), points: S.points,
      route: { coords: r.coords.map(round), hints: r.hints, dist: r.dist, time: r.time, ascend: r.ascend, kopru: r.kopru, homeStart: r.homeStart, homeEnd: r.homeEnd, origin: r.origin }
    });
    if (store.set('saved', S.saved)) toast('Kaydedildi. Akış sekmesinde; internet olmadan da açılır.'); else S.saved.shift();
  }
  const thaw = r => Object.assign({}, r, { cum: G.cumulative(r.coords) });

  /* ---------- paylaşım ---------- */
  async function shareText(title, text, url) {
    try {
      if (navigator.share) { await navigator.share(url ? { title, text, url } : { title, text }); return; }
      await navigator.clipboard.writeText(url || text); toast('Panoya kopyalandı.');
    } catch (e) { if (e.name !== 'AbortError') toast('Paylaşılamadı.'); }
  }
  async function shareRoute(points, start, name) {
    points = points || S.points; start = start === undefined ? S.start : start;
    const v = await ask('Rotayı paylaş', 'Varış noktası linkte görünsün mü? Ev bölgendeki noktalar hiçbir zaman eklenmez.',
      [{ id: 'hide', label: 'Varışı gizle', cls: 'primary' }, { id: 'show', label: 'Varış görünsün' }]);
    if (!v) return;
    let pts = (start ? [start] : []).concat(points);
    if (v === 'hide') pts = pts.slice(0, -1);
    const lls = pts.map(p => p.ll).filter(p => !G.inZone(S.zone, p));
    if (!lls.length) { toast('Gizleyince paylaşacak nokta kalmıyor.'); return; }
    const url = location.origin + location.pathname + G.encodeShare(lls, v === 'show' ? (name || routeName()) : '');
    const go = await ask('Link hazır', 'Alan kişi rotayı kendi bulunduğu yerden hesaplar.', [{ id: 'y', label: 'Paylaş', cls: 'primary' }, { id: 'n', label: 'Vazgeç' }]);
    if (go === 'y') shareText('Bisiklet rotası', 'Bisiklet rotası', url);
  }
  async function shareGpx(coords, name) {
    let segs = G.trimZone(coords, S.zone);
    const v = await ask('GPX dosyası', 'Sonundaki 300 m gizlensin mi? Ev bölgesi her durumda çıkarılır.',
      [{ id: 'hide', label: 'Varışı gizle', cls: 'primary' }, { id: 'show', label: 'Tamamı kalsın' }]);
    if (!v) return;
    if (v === 'hide') segs = G.cutEnd(segs, 300);
    if (!segs.length) { toast('Gizleyince rotadan bir şey kalmıyor.'); return; }
    const blob = new Blob([G.gpx(segs, v === 'show' ? name : 'Rota')], { type: 'application/gpx+xml' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'rota.gpx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('rota.gpx indirildi.');
  }

  /* ---------- çevrimdışı indirme (OpenFreeMap sınırları: 3000 parça, 50 MB, 4 istek) ---------- */
  async function downloadOffline(coords) {
    if (!window.caches) { toast('Bu tarayıcıda çevrimdışı kayıt yok.'); return; }
    const tiles = G.corridorTiles(coords, 10, 14);
    if (tiles.length > 2900) { toast('Rota tek indirme için çok uzun. Daha kısa parçalara böl.'); return; }
    if (await ask('Haritayı indir', 'Rota çevresi için ' + tiles.length + ' parça indirilecek (en çok 50 MB).', [{ id: 'y', label: 'İndir', cls: 'primary' }, { id: 'n', label: 'Vazgeç' }]) !== 'y') return;
    try {
      const cache = await caches.open('harita');
      let bytes = 0, done = 0, failed = 0;
      const get = async url => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(res.status);
        const buf = await res.arrayBuffer(); bytes += buf.byteLength;
        const headers = new Headers({ 'content-type': res.headers.get('content-type') || 'application/octet-stream', 'x-url': url });
        await cache.put(G.tileKey(url) || url, new Response(buf, { headers }));
        return buf;
      };
      const extra = [], fonts = new Set(); let template = null;
      for (const name of ['liberty', 'dark']) {
        const style = JSON.parse(new TextDecoder().decode(await get(TILE + '/styles/' + name)));
        if (style.sprite && typeof style.sprite === 'string') extra.push(style.sprite + '.json', style.sprite + '.png', style.sprite + '@2x.json', style.sprite + '@2x.png');
        (style.layers || []).forEach(l => { const f = l.layout && l.layout['text-font']; if (Array.isArray(f) && typeof f[0] === 'string') fonts.add(f.join(',')); });
        const src = style.sources && style.sources.openmaptiles;
        if (src && !template) template = src.tiles ? src.tiles[0] : JSON.parse(new TextDecoder().decode(await get(src.url))).tiles[0];
        if (style.glyphs) fonts.forEach(f => ['0-255', '256-511'].forEach(range => extra.push(style.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', range))));
      }
      if (!template) throw new Error('döşeme adresi yok');
      const queue = [...new Set(extra)].concat(tiles.map(t => { const [z, x, y] = t.split('/'); return template.replace('{z}', z).replace('{x}', x).replace('{y}', y); }));
      const total = queue.length;
      const worker = async () => {
        while (queue.length && bytes < 50e6) {
          try { await get(queue.shift()); } catch (e) { failed++; }
          if (++done % 40 === 0) toast('İndiriliyor… %' + Math.round(done / total * 100));
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      toast(queue.length ? '50 MB sınırına gelindi; bir kısmı indirilmedi.' : failed > total / 10 ? 'İndirme eksik kaldı, tekrar dene.' : 'Harita indirildi (' + (bytes / 1e6).toFixed(1).replace('.', ',') + ' MB). Rotayı da "Kaydet".');
    } catch (e) { toast('Harita indirilemedi. İnterneti kontrol et.'); }
  }

  /* ---------- noktalar (OpenStreetMap) ---------- */
  const POI = {
    su: { q: 'node["amenity"="drinking_water"]', icon: 'water', name: 'Su noktası' },
    tamir: { q: 'node["amenity"="bicycle_repair_station"]', icon: 'repair', name: 'Tamir noktası' },
    gecit: { q: 'node["highway"="crossing"]', icon: 'crossing', name: 'Yaya geçidi' }
  };
  async function overpass(query, ms) {
    const r = await fetch(OVERPASS, { method: 'POST', body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(ms || 15000) });
    if (!r.ok) throw new Error(r.status);
    return (await r.json()).elements || [];
  }
  const kindOf = t => t.amenity === 'drinking_water' ? 'su' : t.amenity === 'bicycle_repair_station' ? 'tamir' : 'gecit';
  let poiTimer, poiKey = '';
  function loadPois() {
    clearTimeout(poiTimer);
    poiTimer = setTimeout(async () => {
      const on = Object.keys(S.poi).filter(k => S.poi[k]);
      const clear = () => { poiMarkers.forEach(m => m.remove()); poiMarkers = []; };
      if (!map || !on.length) { clear(); poiKey = ''; return; }
      if (S.ride) return;
      if (map.getZoom() < 13) { clear(); poiKey = ''; toast('Noktaları görmek için haritayı yakınlaştır.'); return; }
      const b = map.getBounds(), f = x => (Math.floor(x * 100) / 100).toFixed(2), c = x => (Math.ceil(x * 100) / 100).toFixed(2);
      const box = [f(b.getSouth()), f(b.getWest()), c(b.getNorth()), c(b.getEast())].join(',');
      const key = on.join() + box; if (key === poiKey) return; poiKey = key;
      try {
        const els = await overpass('[out:json][timeout:15];' + on.map(k => '(' + POI[k].q + '(' + box + '););out 100;').join(''));
        if (key !== poiKey) return;
        clear();
        poiMarkers = els.map(el => {
          const k = kindOf(el.tags || {}), ll = [el.lon, el.lat], name = (el.tags && el.tags.name) || POI[k].name;
          return marker(ll, 'poi-' + k, icon(POI[k].icon), name, () => pointSheet(ll, name, k));
        });
        if (!els.length) toast('Bu alanda kayıtlı nokta yok.');
      } catch (e) { poiKey = ''; toast('Noktalar şu an yüklenemedi.'); }
    }, 700);
  }
  function closeMapTools() {
    const menu = $('#map-tools-menu'), toggle = $('#map-tools-toggle');
    if (menu) menu.classList.add('hidden');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
  }
  $('#map-tools-toggle').addEventListener('click', () => {
    const menu = $('#map-tools-menu'), toggle = $('#map-tools-toggle');
    const open = menu.classList.toggle('hidden') === false;
    toggle.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.map-tools-wrap')) closeMapTools();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMapTools(); });
  document.querySelectorAll('.chip').forEach(btn => btn.addEventListener('click', () => {
    const k = btn.dataset.poi; S.poi[k] = !S.poi[k];
    document.querySelectorAll('.chip[data-poi="' + k + '"]').forEach(node => node.setAttribute('aria-pressed', String(S.poi[k])));
    poiKey = ''; loadPois();
  }));

  /* ---------- haritaya dokunma ve arama ---------- */
  function onMapClick(e) {
    if (S.ride || S.tab !== 'harita') return;
    const ll = [e.lngLat.lng, e.lngLat.lat];
    if (S.pickHome) { S.pickHome = false; setHome(ll); renderPanel(); return; }
    if (!$('#results').classList.contains('hidden')) { $('#results').classList.add('hidden'); return; }
    pointSheet(ll, 'Haritadaki nokta', 'nokta');
  }
  function pointSheet(ll, name, kind, crossingId) {
    if (S.ride) return;
    const has = S.points.length > 0, p = { ll, name, kind };
    const near = S.pos && S.pos.acc <= 30 && G.dist(S.pos.ll, ll) <= 30 && !moving();
    const b = (a, label, cls) => '<button class="btn big ' + (cls || '') + '" data-a="' + a + '">' + label + '</button>';
    const go = () => { S.viewTrack = null; S.routes = []; closeSheet(); drawMarkers(); setLines(); renderPanel(); plan(); };
    sheet('<h2>' + esc(name) + '</h2><div class="stack">' +
      (has ? b('via', 'Durak olarak ekle', 'primary') + b('end', 'Yeni varış yap') : b('end', 'Buraya git', 'primary')) +
      b('start', 'Buradan başla') + b('album', icon('camera') + ' Buraya foto / not ekle') +
      (crossingId ? b('uncross', 'Bu geçidi kaldır', 'danger') : near && kind !== 'gecit' ? b('cross', icon('crossing') + ' Burada yaya geçidi var') : '') +
      '</div>', {
      via: () => { S.points.splice(Math.max(0, S.points.length - 1), 0, p); go(); },
      end: () => { S.points.push(p); go(); },
      start: () => { S.start = p; S.viewTrack = null; S.routes = []; closeSheet(); renderPanel(); setLines(); if (S.points.length) plan(); },
      album: () => photoForm(name, ll),
      cross: () => { S.crossings.push({ id: uid(), ll, t: Date.now() }); store.set('crossings', S.crossings); closeSheet(); drawMarkers(); toast('Geçit kaydedildi (yalnız senin telefonunda). Geçmeden önce yine de kendin bak.'); },
      uncross: () => { S.crossings = S.crossings.filter(c => c.id !== crossingId); store.set('crossings', S.crossings); closeSheet(); drawMarkers(); }
    });
  }
  let lastSearch = 0;
  $('#search').addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('#q').value.trim(); if (!q || Date.now() - lastSearch < 1100) return;
    lastSearch = Date.now(); $('#q').blur();
    const box = $('#results'); box.classList.remove('hidden'); box.innerHTML = '<button type="button">Aranıyor…</button>';
    const params = new URLSearchParams({ format: 'jsonv2', limit: '6', 'accept-language': 'tr', q });
    if (map) {
      const b = map.getBounds(), r = x => x.toFixed(1);
      params.set('viewbox', [r(b.getWest() - 0.1), r(b.getNorth() + 0.1), r(b.getEast() + 0.1), r(b.getSouth() - 0.1)].join(','));
    }
    try {
      const res = await fetch('https://nominatim.openstreetmap.org/search?' + params, { signal: AbortSignal.timeout(10000) });
      const list = await res.json();
      if (!list.length) { box.innerHTML = '<button type="button">Sonuç yok.</button>'; return; }
      box.innerHTML = list.map((x, i) => '<button type="button" data-i="' + i + '">' + esc(x.display_name) + '</button>').join('');
      box.onclick = ev => {
        const btn = ev.target.closest('[data-i]'); box.classList.add('hidden'); if (!btn) return;
        const x = list[+btn.dataset.i], ll = [+x.lon, +x.lat];
        if (map) map.jumpTo({ center: ll, zoom: 15 });
        pointSheet(ll, x.name || x.display_name.split(',')[0], 'nokta');
      };
    } catch (err) { box.innerHTML = '<button type="button">Arama yapılamadı. İnterneti kontrol et.</button>'; box.onclick = () => box.classList.add('hidden'); }
  });
  $('#locate').addEventListener('click', () => {
    startGps();
    if (S.pos && map) map.easeTo({ center: S.pos.ll, zoom: 16 }); else toast('Konum bekleniyor…');
  });

  /* ---------- ev bölgesi ---------- */
  function setHome(ll) {
    if (S.zone && G.inZone(S.zone, ll)) { toast('Ev bölgesi zaten kurulu.'); return; }
    const old = store.get('zoneLast', null);
    S.zone = old && G.inZone(old, ll) ? old : G.makeZone(ll);
    store.set('zone', S.zone); store.set('zoneLast', S.zone);
    S.routes = []; renderPanel(); setLines(); toast('Ev bölgesi kuruldu (yaklaşık 300 m).');
  }
  function setHomeHere() {
    if (!S.pos || S.pos.acc > 100) { startGps(); toast('Konum henüz net değil; birkaç saniye sonra tekrar dene.'); return false; }
    setHome(S.pos.ll); return true;
  }

  /* ---------- sürüş ---------- */
  let simTimer = null;
  function stopsAlong(route, stops) {
    stops.forEach(s => { s.along = G.nearest(route.coords, route.cum, s.ll).along; });
    return stops;
  }
  function startRide(route, opt) {
    opt = opt || {};
    if (S.ride) return;
    const sim = !!opt.sim; if (sim && !route) return;
    const pts = route ? S.points : [];
    S.viewTrack = null;
    S.ride = opt.resume || {
      route, sim, track: [], dist: 0, t0: Date.now(), kopru: route && route.kopru,
      stops: route ? stopsAlong(route, pts.slice(0, -1).map(p => Object.assign({ done: false }, p))) : [],
      dest: pts.length ? Object.assign({}, pts[pts.length - 1]) : null,
      origin: route ? route.origin || route.coords[0] : null
    };
    Object.assign(S.ride, { seg: 0, along: 0, off: 0, offState: false, lastReroute: 0, spoken: {}, busy: false, savedAt: 0, simAlong: 0, simOff: 0 });
    S.follow = true; showTab('sur'); renderRide(); setLines(); drawMarkers(); keepAwake();
    const h = route && route.hints[0];
    say('Sürüş başladı.' + (h ? ' ' + spokenDist(h.at) + ' sonra ' + h.text + '.' : ''), true);
    if (sim) {
      S.realPos = S.pos;
      simTimer = setInterval(simStep, 500); simStep();
    } else {
      startGps(); toast('Ekranı açık tut: tarayıcı, ekran kapalıyken konumu izleyemez.');
      if (S.pos) rideTick(S.pos);
    }
  }
  function simStep() {
    const r = S.ride; if (!r || !r.sim) return;
    const rt = r.route;
    r.simAlong = Math.min(rt.dist, r.simAlong + 7);
    const here = G.pointAt(rt.coords, rt.cum, r.simAlong);
    let ll = here.point;
    const head = G.bearing(rt.coords[here.seg], rt.coords[here.seg + 1] || rt.coords[here.seg]);
    if (r.simOff > 0) { ll = G.destPoint(ll, 70, head + 90); r.simOff--; }
    onPosition({ ll, acc: 5, speed: 5, heading: head, t: Date.now() });
  }
  function banner(iconName, main, next, warn) {
    const allowed = /^(bike|lock|straight|alert|turn-left|slight-left|sharp-left|turn-right|slight-right|sharp-right|keep-left|keep-right|u-turn-left|u-turn-right|roundabout-left|roundabout-right)$/.test(iconName) ? iconName : 'straight';
    $('#b-icon').innerHTML = icon(allowed); $('#b-main').textContent = main; $('#b-next').textContent = next || '';
    $('#banner').classList.toggle('warn', !!warn);
  }
  const cap = s => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);
  function renderRide() {
    const r = S.ride;
    $('.ride-buttons').classList.toggle('hidden', !r);
    $('#sim-tools').classList.toggle('hidden', !(r && r.sim));
    $('#follow').classList.toggle('hidden', !r || S.follow);
    $('#mute').innerHTML = icon(S.set.ses ? 'speaker' : 'speaker-off') + '<small>' + (S.set.ses ? 'Ses açık' : 'Sessiz') + '</small>';
    if (r) return;
    const route = S.routes[S.sel];
    banner('bike', 'Sürüşe hazır', route ? routeName() + ' · ' + G.fmtDist(route.dist) : 'Rota seçmeden de sürebilirsin.');
    $('#ride-info').innerHTML = '<div class="stack">' +
      (route ? '<button class="btn primary big" data-a="go">' + icon('play') + ' Başla</button><button class="btn" data-a="sim">Evde dene (simülasyon)</button>' : '<button class="btn primary big" data-a="plan">Rota oluştur</button>') +
      '<button class="btn" data-a="free">Rotasız sür</button></div>';
  }
  $('#ride-info').addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'go') startRide(S.routes[S.sel]);
    else if (b.dataset.a === 'sim') startRide(S.routes[S.sel], { sim: true });
    else if (b.dataset.a === 'free') startRide(null);
    else showTab('harita');
  });
  function rideTick(p) {
    const r = S.ride;
    if (p.acc <= 25) {
      const last = r.track[r.track.length - 1];
      if (!last) r.track.push(p.ll);
      else { const d = G.dist(last, p.ll); if (d >= 5) { r.track.push(p.ll); r.dist += d; } }
    }
    if (S.follow && map) map.easeTo({ center: p.ll, bearing: p.heading || 0, pitch: 45, zoom: 17, duration: 450, offset: [0, 40] });
    if (!r.sim && Date.now() - r.savedAt > 10000) {
      r.savedAt = Date.now();
      store.set('active', { at: Date.now(), ride: { route: r.route && Object.assign({}, r.route, { cum: undefined }), sim: false, track: r.track, dist: r.dist, t0: r.t0, kopru: r.kopru, stops: r.stops, dest: r.dest, origin: r.origin } });
    }
    if (!r.route) {
      setLines();
      banner('bike', Math.round((p.speed || 0) * 3.6) + ' km/sa', 'Rotasız sürüş');
      $('#ride-info').textContent = G.fmtDist(r.dist) + ' · ' + G.fmtDur((Date.now() - r.t0) / 1000);
      return;
    }
    const rt = r.route;
    const hd = p.speed > 1 && p.heading != null ? p.heading : null;
    let n = G.nearest(rt.coords, rt.cum, p.ll, r.seg - 2, r.seg + 120, hd);
    if (n.d > 35) n = G.nearest(rt.coords, rt.cum, p.ll, r.seg - 5, r.seg + 120);
    if (n.d > 35) { const all = G.nearest(rt.coords, rt.cum, p.ll); if (all.d + 15 < n.d) n = all; }
    const home = G.inZone(S.zone, p.ll), on = n.d <= 35;
    if (on) { r.seg = n.seg; r.along = n.along; }
    r.off = home || on ? 0 : G.offRouteStep(r.off, n.d, p.acc);
    if (on && r.offState) { r.offState = false; say('Rotaya döndün.'); }

    for (const s of r.stops) {
      if (s.done) continue;
      if (G.dist(p.ll, s.ll) < 30 || (on && r.along >= s.along - 10)) {
        s.done = true; drawMarkers();
        say(s.kind === 'gecit' ? 'Dur, bisikletten in ve yaya geçidinden yürüyerek geç. Geçmeden önce kendin de kontrol et.' :
          s.kind === 'su' ? 'Su noktasına geldin.' : s.kind === 'tamir' ? 'Tamir noktasına geldin.' : 'Durağa geldin.', true);
        if (s.kind === 'gecit') toast('Yaya geçidinde bisikletten inip yürü. Geçmeden önce yolu kendin de kontrol et.');
      }
    }
    const left = Math.max(0, rt.dist - r.along);
    $('#ride-info').textContent = G.fmtDist(left) + ' kaldı · ' + G.fmtDur(rt.time ? left * rt.time / (rt.dist || 1) : left / 4.2);

    if (r.off >= 3 || (r.offState && !on)) { handleOff(p, n); return; }
    if (on && left < 30) { say(rt.homeEnd ? 'Ev bölgesine geldin.' : 'Hedefe vardın.', true); finishRide(true); return; }
    if (!on) {
      if (home) banner('lock', 'Ev bölgesindesin', 'Yönlendirme rotaya çıkınca sürer.');
      else if (!r.along) banner('straight', 'Rotaya ilerle', 'Rota ' + G.fmtDist(n.d) + ' uzakta.');
      return;
    }
    const i = rt.hints.findIndex(h => h.at > r.along + 3), h = rt.hints[i];
    if (!h) { banner('straight', 'Düz devam et', G.fmtDist(left) + ' sonra varış'); return; }
    const d = h.at - r.along, v = Math.max(0, p.speed || 0), far = Math.max(150, v * 20), near = Math.max(30, v * 6);
    if (d <= near && !r.spoken['n' + i]) { r.spoken['n' + i] = r.spoken['f' + i] = true; say('Şimdi ' + h.text + '.', true); }
    else if (d <= far && d > near + 25 && !r.spoken['f' + i]) { r.spoken['f' + i] = true; say(spokenDist(d) + ' sonra ' + h.text + '.'); }
    const nx = rt.hints[i + 1];
    banner(h.icon, d <= near ? cap(h.text) : G.fmtDist(d) + ' sonra ' + h.text, nx ? 'Sonra: ' + nx.text + ' · ' + G.fmtDist(nx.at - h.at) : 'Sonra: varış');
  }
  const COMPASS = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
  async function handleOff(p, n) {
    const r = S.ride, where = COMPASS[Math.round(G.bearing(p.ll, n.point) / 45) % 8];
    banner('alert', 'Rotadan çıktın', 'Rota ' + G.fmtDist(n.d) + ' ' + where + ' yönünde', true);
    if (r.busy || Date.now() - r.lastReroute < 10000) return;
    r.lastReroute = Date.now();
    try { await reroute(p); }
    catch (e) {
      if (S.ride === r && !r.offState) say('Rotadan çıktın. Rota ' + spokenDist(n.d) + ' ' + where + ' yönünde.', true);
      if (S.ride === r) r.offState = true;
    }
  }
  /* Saptıktan sonra: önce ileri yönde yol; "geçit" tercihinde uzun dolanma yerine yaya geçidi. */
  async function reroute(p) {
    const r = S.ride; if (!r || !r.dest) throw new Error('hedef yok');
    r.busy = true;
    try {
      const rest = r.stops.filter(s => !s.done && s.kind !== 'gecit');
      const hz = hideZone([p.ll].concat(rest.map(s => s.ll), [r.dest.ll]));
      if (!hz) throw new Error('ev');
      const heading = p.speed > 1 && p.heading != null ? p.heading : null;
      const opt = { kopru: r.kopru || S.set.kopru };
      let route, extra = null;
      try { route = await brouter(hz.lls, Object.assign({ heading }, opt)); }
      catch (e) { if (heading == null || e.kind === 'net') throw e; route = await brouter(hz.lls, opt); }
      if (S.set.gecis === 'gecit' && heading != null) {
        const back = await brouter(hz.lls, opt).catch(() => null);
        if (back && G.angleDiff(G.bearing(back.coords[0], G.pointAt(back.coords, back.cum, 30).point), heading) > 135 && route.dist - back.dist > 150) {
          const cross = await crossingAhead(p.ll, heading);
          if (cross) {
            const via = await brouter([hz.lls[0], cross].concat(hz.lls.slice(1)), Object.assign({ heading }, opt)).catch(() => null);
            if (via && via.time + 60 < route.time) { route = via; extra = { ll: cross, name: 'Yaya geçidi', kind: 'gecit', done: false }; }
          }
        }
      }
      if (S.ride !== r) return;
      route.homeEnd = hz.end; route.kopru = opt.kopru;
      r.route = route; r.stops = stopsAlong(route, (extra ? [extra] : []).concat(rest));
      Object.assign(r, { seg: 0, along: 0, off: 0, offState: false, spoken: {}, simAlong: 0, simOff: 0 });
      setLines(); drawMarkers();
      const h = route.hints[0];
      banner(h ? h.icon : 'straight', 'Rota yenilendi', h ? G.fmtDist(h.at) + ' sonra ' + h.text : '');
      say(extra ? 'U dönüşü yerine yaya geçidini kullan. ' + spokenDist(G.dist(p.ll, extra.ll)) + ' ileride.' :
        'Rota yenilendi.' + (h ? ' ' + spokenDist(h.at) + ' sonra ' + h.text + '.' : ''), true);
    } finally { r.busy = false; }
  }
  async function crossingAhead(ll, heading) {
    if (G.inZone(S.zone, ll)) return null; // ev bölgesindeki konum dışarı gönderilmez
    let cands = S.crossings.map(c => c.ll);
    try {
      const els = await overpass('[out:json][timeout:6];node["highway"="crossing"](around:150,' + ll[1].toFixed(5) + ',' + ll[0].toFixed(5) + ');out 40;', 7000);
      cands = cands.concat(els.map(e => [e.lon, e.lat]));
    } catch (e) { /* yalnız kendi geçitleri */ }
    return cands.filter(c => G.dist(ll, c) > 15 && G.dist(ll, c) < 150 && G.angleDiff(G.bearing(ll, c), heading) < 60)
      .sort((a, b) => G.dist(ll, a) - G.dist(ll, b))[0] || null;
  }
  function finishRide(arrived) {
    const r = S.ride; if (!r) return;
    S.ride = null; clearInterval(simTimer); simTimer = null; letSleep(); store.del('active');
    const dur = (Date.now() - r.t0) / 1000;
    const rec = { id: uid(), t: r.t0, dist: r.dist, dur, track: r.track, name: r.dest ? r.dest.name : 'Serbest sürüş' };
    const keep = !r.sim && r.dist > 50;
    if (keep) { S.rides.unshift(rec); S.rides.length = Math.min(S.rides.length, 60); store.set('rides', S.rides); }
    if (r.sim) { // deneme konumu gerçek konumun yerine kalmasın
      S.pos = S.realPos || null;
      if (S.pos) updateMe(); else if (meMarker) { meMarker.remove(); meMarker = null; }
    }
    showTab('harita');
    if (map) map.easeTo({ pitch: 0, bearing: 0 });
    setLines(); drawMarkers(); renderPanel();
    sheet('<h2>' + (arrived ? icon('finish') + ' Hedefe vardın' : 'Sürüş bitti') + '</h2><p>'
      (r.sim ? 'Bu bir denemeydi; geçmişe kaydedilmedi.' : G.fmtDist(r.dist) + ' · ' + G.fmtDur(dur) + ' · ortalama ' + (dur ? (r.dist / dur * 3.6).toFixed(1).replace('.', ',') : '0') + ' km/sa') +
      '</p>' + (keep ? '<div class="note">' + icon('lock') + ' Görünürlük: sadece ben. Bu kayıt telefonunda duruyor.</div>' : '') +
      '<div class="stack"><button class="btn big primary" data-a="ok">Tamam</button>' + (keep ? '<button class="btn" data-a="del">Kaydı sil</button>' : '') + '</div>', {
      ok: closeSheet,
      del: () => { S.rides = S.rides.filter(x => x.id !== rec.id); store.set('rides', S.rides); closeSheet(); }
    });
  }
  $('#stop').addEventListener('click', async () => {
    if (await ask('Sürüş bitsin mi?', '', [{ id: 'y', label: 'Bitir', cls: 'danger' }, { id: 'n', label: 'Sürmeye devam', cls: 'primary' }]) === 'y') finishRide(false);
  });
  $('#mute').addEventListener('click', () => {
    S.set.ses = !S.set.ses; saveSettings(); renderRide();
    if (!S.set.ses && window.speechSynthesis) speechSynthesis.cancel(); else say('Ses açık.', true);
  });
  $('#follow').addEventListener('click', () => { S.follow = true; $('#follow').classList.add('hidden'); if (S.pos) rideTick(S.pos); });
  $('#sim-off').addEventListener('click', () => { if (S.ride && S.ride.sim) { S.ride.simOff = 12; toast('Rotadan 70 m uzaklaşılıyor…'); } });

  /* ---------- Kayboldum ---------- */
  async function guideTo(dest) {
    const r = S.ride; closeSheet(); if (!r || !S.pos) return;
    const before = { dest: r.dest, stops: r.stops };
    if (dest) { r.dest = dest; r.stops = []; }
    r.lastReroute = Date.now();
    try { await reroute(S.pos); }
    catch (e) {
      Object.assign(r, before);
      toast(e.kind ? routeErrorText(e) : 'Buradan rota gerekmiyor ya da çizilemiyor.');
    }
  }
  async function guideNearest() {
    const r = S.ride; if (!S.pos) return;
    closeSheet(); toast('En yakın nokta aranıyor…');
    const c = G.inZone(S.zone, S.pos.ll) ? S.zone.c : S.pos.ll;
    try {
      const q = '(around:3000,' + c[1].toFixed(4) + ',' + c[0].toFixed(4) + ');';
      const els = await overpass('[out:json][timeout:12];(' + POI.su.q + q + POI.tamir.q + q + ');out 80;');
      if (S.ride !== r) return;
      const best = els.map(e => ({ ll: [e.lon, e.lat], kind: kindOf(e.tags || {}) })).sort((a, b) => G.dist(c, a.ll) - G.dist(c, b.ll))[0];
      if (!best) { toast('3 km içinde kayıtlı su ya da tamir noktası yok.'); return; }
      best.name = POI[best.kind].name;
      guideTo(best);
    } catch (e) { toast('Noktalar aranamadı; internet gerekli.'); }
  }
  $('#lost').addEventListener('click', () => {
    const r = S.ride; if (!r) return;
    const p = S.pos, ll = p && p.ll;
    const text = ll ? 'Kayboldum. Konumum: https://maps.google.com/?q=' + ll[1].toFixed(5) + ',' + ll[0].toFixed(5) +
      ' (yaklaşık ±' + Math.round(p.acc) + ' m, saat ' + new Date(p.t).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' }) + ')' : '';
    const home = ll && G.inZone(S.zone, ll);
    const confirmHome = async () => !home || await ask('Ev bölgesindesin', 'Konumun evini ele verebilir. Yine de gönderilsin mi?', [{ id: 'y', label: 'Gönder', cls: 'danger' }, { id: 'n', label: 'Vazgeç' }]) === 'y';
    const b = (a, label) => '<button class="btn big" data-a="' + a + '">' + label + '</button>';
    sheet('<h2>Kayboldun mu? Sorun değil.</h2><div class="stack">' +
      (r.dest ? b('back', icon('turn-left') + ' Rotaya dön') : '') + (r.origin || r.track[0] ? b('home', icon('home') + ' Başlangıca dön') : '') + b('near', icon('water') + ' En yakın su / tamir noktası') +
      '</div><h2 style="margin-top:14px">Konumumu gönder</h2>' +
      (ll ? '<div class="row"><button class="btn grow" data-a="share">Paylaş</button><button class="btn grow" data-a="sms">SMS hazırla</button></div>' : '<p class="muted">Konum henüz alınamadı.</p>') +
      '<div class="stack"><a class="btn big danger" href="tel:112">' + icon('phone') + ' 112\'yi ara</a><button class="btn" data-a="close">Kapat</button></div>', {
      back: () => guideTo(null),
      home: () => { const o = r.origin || r.track[0]; guideTo({ ll: o, name: 'Başlangıç', kind: 'nokta' }); },
      near: guideNearest,
      share: async () => { if (await confirmHome()) shareText('Konumum', text); },
      sms: async () => { if (await confirmHome()) location.href = 'sms:?body=' + encodeURIComponent(text); },
      close: closeSheet
    });
  });

  /* ---------- Akış ---------- */
  const fmtDate = t => new Date(t).toLocaleDateString('tr', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function renderFeed() {
    const el = $('#page-akis');
    el.innerHTML = '<h1>Akış</h1><h2>Kayıtlı rotalar</h2>' + (S.saved.length ? S.saved.map(s =>
      '<div class="card"><b>' + esc(s.name) + '</b><div class="muted">' + G.fmtDist(s.route.dist) + ' · ' + fmtDate(s.t) + '</div><div class="row"><button class="btn primary grow" data-a="open" data-id="' + s.id + '">Aç</button><button class="btn" data-a="share" data-id="' + s.id + '">Paylaş</button><button class="btn" data-a="del" data-id="' + s.id + '">Sil</button></div></div>').join('') :
      '<p class="muted">Haritada bir rota oluşturup "Kaydet" dersen burada görünür.</p>') +
      '<h2>Sürüşlerim</h2>' + (S.rides.length ? S.rides.map(r =>
        '<div class="card"><b>' + esc(r.name) + '</b><div class="muted">' + fmtDate(r.t) + ' · ' + G.fmtDist(r.dist) + ' · ' + G.fmtDur(r.dur) + ' · sadece ben</div><div class="row"><button class="btn grow" data-a="view" data-id="' + r.id + '">Haritada gör</button><button class="btn" data-a="gpx" data-id="' + r.id + '">GPX</button><button class="btn" data-a="rdel" data-id="' + r.id + '">Sil</button></div></div>').join('') :
        '<p class="muted">Henüz sürüş yok.</p>');
  }
  $('#page-akis').addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, s = S.saved.find(x => x.id === b.dataset.id), r = S.rides.find(x => x.id === b.dataset.id);
    if (a === 'open' && s) {
      S.planId++; S.busy = false; S.viewTrack = null; S.start = null; S.points = s.points.slice(); S.routes = [thaw(s.route)]; S.sel = 0;
      showTab('harita'); renderPanel(); setLines(); drawMarkers(); fit(s.route.coords);
    } else if (a === 'share' && s) shareRoute(s.points, null, s.name);
    else if ((a === 'del' && s) || (a === 'rdel' && r)) {
      if (await ask('Silinsin mi?', '', [{ id: 'y', label: 'Sil', cls: 'danger' }, { id: 'n', label: 'Vazgeç' }]) !== 'y') return;
      if (s) { S.saved = S.saved.filter(x => x !== s); store.set('saved', S.saved); }
      else { S.rides = S.rides.filter(x => x !== r); store.set('rides', S.rides); }
      renderFeed();
    } else if (a === 'view' && r && r.track.length > 1) {
      clearPlan(); S.viewTrack = r.track; showTab('harita'); renderPanel(); setLines(); fit(r.track);
    } else if (a === 'gpx' && r) shareGpx(r.track, r.name);
  });

  /* ---------- Albüm ---------- */
  function idb(mode, fn) {
    return new Promise((res, rej) => {
      const o = indexedDB.open('bisiklet', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('foto', { keyPath: 'id' });
      o.onerror = () => rej(o.error);
      o.onsuccess = () => {
        const db = o.result, tx = db.transaction('foto', mode), req = fn(tx.objectStore('foto'));
        tx.oncomplete = () => { db.close(); res(req && req.result); };
        tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
      };
    });
  }
  /* Yeniden çizmek konum ve cihaz bilgisini (EXIF) siler */
  async function stripExif(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('foto')), 'image/jpeg', 0.82));
  }
  function photoForm(place, ll) {
    if (moving()) { toast('Foto ve not yalnız dururken eklenir.'); return; }
    const home = (S.pos && G.inZone(S.zone, S.pos.ll)) || (ll && G.inZone(S.zone, ll));
    sheet('<h2>Foto / not ekle</h2><div class="stack"><label>Yer adı<input type="text" id="f-place" maxlength="60" value="' + esc(place || '') + '"></label>' +
      '<label>Fotoğraf<br><input type="file" id="f-file" accept="image/*"></label>' +
      '<label>Not (en çok 280 harf)<textarea id="f-note" rows="3" maxlength="280"></textarea></label>' +
      (home ? '<div class="note">' + icon('lock') + ' Ev bölgesindesin: paylaşmadan önce karede evini belli eden bir şey olmadığına bak.</div>' : '') +
      '<button class="btn big primary" data-a="ok">Kaydet</button><button class="btn" data-a="no">Vazgeç</button></div>', {
      no: closeSheet,
      ok: async btn => {
        const file = $('#f-file').files[0], note = $('#f-note').value.trim(), name = $('#f-place').value.trim() || 'Adsız yer';
        if (!file && !note) { toast('Bir fotoğraf ya da not ekle.'); return; }
        btn.disabled = true;
        try {
          const blob = file ? await stripExif(file) : null;
          await idb('readwrite', s => s.put({ id: uid(), t: Date.now(), place: name, note, blob, home: !!home }));
          closeSheet(); toast('Albüme eklendi.'); if (S.tab === 'album') renderAlbum();
        } catch (e) { btn.disabled = false; toast('Kaydedilemedi. Başka bir fotoğraf dene.'); }
      }
    });
  }
  let urls = [];
  async function renderAlbum() {
    const el = $('#page-album');
    let all = [];
    try { all = (await idb('readonly', s => s.getAll())) || []; } catch (e) { toast('Albüm bu tarayıcıda açılamıyor.'); }
    urls.forEach(URL.revokeObjectURL); urls = [];
    const groups = {};
    all.sort((a, b) => b.t - a.t).forEach(x => { (groups[x.place] = groups[x.place] || []).push(x); });
    el.innerHTML = '<h1>Albüm</h1><button class="btn primary big" data-a="add">' + icon('camera') + ' Foto / not ekle</button>' +
      (all.length ? Object.entries(groups).map(([name, items]) => '<h2>' + esc(name) + '</h2><div class="photos">' + items.map(x => {
        if (!x.blob) return '<button data-id="' + x.id + '">' + icon('note') + ' ' + esc(x.note.slice(0, 40)) + '</button>';
        const u = URL.createObjectURL(x.blob); urls.push(u);
        return '<button data-id="' + x.id + '"><img src="' + u + '" alt="' + esc(x.note || name) + '"></button>';
      }).join('') + '</div>').join('') : '<p class="muted">Albümün boş. Fotoğraflar yalnız bu telefonda durur; konum bilgisi (EXIF) silinir.</p>');
    el.onclick = e => {
      if (e.target.closest('[data-a=add]')) { photoForm(S.points.length ? routeName() : ''); return; }
      const b = e.target.closest('[data-id]'); if (!b) return;
      const x = all.find(y => y.id === b.dataset.id); if (!x) return;
      const u = x.blob && URL.createObjectURL(x.blob);
      sheet('<h2>' + esc(x.place) + '</h2>' + (u ? '<img class="full" src="' + u + '" alt="">' : '') + '<p>' + esc(x.note) + '</p><p class="muted">' + fmtDate(x.t) + ' · sadece ben</p><div class="stack"><button class="btn big primary" data-a="share">Paylaş</button><button class="btn" data-a="del">Sil</button><button class="btn" data-a="close">Kapat</button></div>', {
        close: closeSheet,
        del: async () => { await idb('readwrite', s => s.delete(x.id)); closeSheet(); renderAlbum(); },
        share: async () => {
          if (x.home && await ask('Ev bölgesinden', 'Bu kayıt ev bölgesinde eklendi. Yine de paylaşılsın mı?', [{ id: 'y', label: 'Paylaş', cls: 'danger' }, { id: 'n', label: 'Vazgeç' }]) !== 'y') return;
          const files = x.blob ? [new File([x.blob], 'bisiklet.jpg', { type: 'image/jpeg' })] : [];
          if (files.length && navigator.canShare && navigator.canShare({ files })) navigator.share({ files, text: x.note }).catch(() => { });
          else shareText(x.place, x.note || x.place);
        }
      }, () => u && setTimeout(() => URL.revokeObjectURL(u), 500));
    };
  }

  /* ---------- Supabase hesap ve özel bulut yedeği ---------- */
  let cloudUser = null, cloudBusy = false, cloudAuthListener = null;
  const cloudClient = () => window.BisikletCloud && window.BisikletCloud.client;
  function cloudErrorText(error) {
    const m = String(error && (error.message || error.error_description) || error || 'Bilinmeyen hata');
    if (/Invalid login credentials/i.test(m)) return 'E-posta veya parola yanlış.';
    if (/Email not confirmed/i.test(m)) return 'E-posta adresini doğrulaman gerekiyor.';
    if (/User already registered/i.test(m)) return 'Bu e-posta zaten kayıtlı. Giriş yapmayı dene.';
    if (/row-level security|permission denied|not allowed/i.test(m)) return 'Supabase güvenlik kuralları izin vermedi. SQL kurulum dosyasını çalıştırdığını kontrol et.';
    if (/Failed to fetch|NetworkError|fetch/i.test(m)) return 'Sunucuya ulaşılamadı. İnternet ve Supabase proje durumunu kontrol et.';
    return m.slice(0, 220);
  }
  async function cloudInit() {
    const c = cloudClient();
    if (!c) return;
    try {
      const { data, error } = await c.auth.getSession();
      if (error) throw error;
      cloudUser = data.session ? data.session.user : null;
    } catch (e) { console.warn('Supabase oturumu okunamadı:', e); }
    if (!cloudAuthListener) {
      const result = c.auth.onAuthStateChange((_event, session) => {
        cloudUser = session ? session.user : null;
        if (S.tab === 'profil') { if (!session) ownProfile = null; renderProfile(); }
      });
      cloudAuthListener = result && result.data && result.data.subscription;
    }
  }
  function cloudPanelHtml() {
    const setup = window.BisikletCloud;
    if (!setup || !setup.client) {
      return '<h2>' + icon('cloud') + ' Bulut hesabı</h2><div class="card"><p class="muted">' + esc(setup && setup.error || 'Supabase bağlantısı yüklenemedi.') + '</p><p class="muted">İnternet bağlantını kontrol et. Uygulama yerel çalışmaya devam eder.</p></div>';
    }
    if (!cloudUser) {
      const disabled = cloudBusy ? ' disabled' : '';
      return '<h2>' + icon('cloud') + ' Bulut hesabı</h2><div class="card">' +
        '<p class="muted">Rotalarını, sürüş geçmişini ve fotoğraflarını kendi hesabında yedekle. Veriler yalnızca hesabınla erişilebilir.</p>' +
        '<button class="google-signin" type="button" data-a="cloud-google"' + disabled + '>' +
          '<svg class="google-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.64 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.9c-.58 2.96-2.25 5.48-4.73 7.18l7.24 5.62c4.22-3.9 6.57-9.64 6.57-17.27Z"/><path fill="#FBBC05" d="M10.54 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.98-6.19Z"/><path fill="#34A853" d="M24 48c6.47 0 11.91-2.13 15.88-5.8l-7.24-5.62c-2.01 1.35-4.59 2.15-8.64 2.15-6.26 0-11.57-4.14-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg>' +
          '<span>Google ile devam et</span></button>' +
        '<div class="auth-divider"><span>VEYA E-POSTA İLE</span></div>' +
        '<label>E-posta<input id="cloud-email" type="email" autocomplete="email" maxlength="160" placeholder="ornek@posta.com"' + disabled + '></label>' +
        '<label style="display:block;margin-top:8px">Parola<input id="cloud-password" type="password" autocomplete="current-password" minlength="6" maxlength="128" placeholder="En az 6 karakter"' + disabled + '></label>' +
        '<div class="row"><button class="btn primary grow" data-a="cloud-login"' + disabled + '>Giriş yap</button><button class="btn grow" data-a="cloud-signup"' + disabled + '>Hesap oluştur</button></div>' +
        '<p class="muted">E-posta doğrulaması açıksa kayıt sonrası gelen bağlantıya tıkla. İlk girişten sonra buluta gönderme veya buluttan geri yükleme işlemini kendin başlatırsın.</p></div>';
    }
    return '<h2>' + icon('cloud') + ' Bulut hesabı</h2><div class="card">' +
      '<b>Bağlı hesap</b><p class="muted">' + esc(cloudUser.email || 'E-posta hesabı') + '</p>' +
      '<div class="note">Yedekleme özel hesabına kaydedilir. Ev bölgen ve ev bölgesi içinde eklediğin fotoğraflar yüklenmez.</div>' +
      '<div class="row"><button class="btn primary grow" data-a="cloud-push" ' + (cloudBusy ? 'disabled' : '') + '>' + icon('upload') + ' Buluta gönder</button>' +
      '<button class="btn grow" data-a="cloud-pull" ' + (cloudBusy ? 'disabled' : '') + '>' + icon('download') + ' Buluttan geri yükle</button></div>' +
      '<div class="row"><button class="btn" data-a="cloud-logout" ' + (cloudBusy ? 'disabled' : '') + '>' + icon('logout') + ' Çıkış yap</button></div>' +
      '<p class="muted">Gönderme ve geri yükleme ayrı işlemlerdir. Geri yükleme mevcut yerel kayıtlarla birleştirir; yerel ev bölgeni değiştirmez.</p></div>';
  }
  function cloudSafeSnapshot() {
    let skippedRoutes = 0, skippedRides = 0;
    const saved = S.saved.map(item => {
      const route = item && item.route;
      if (!route || !Array.isArray(route.coords) || route.coords.length < 2) { skippedRoutes++; return null; }
      const segments = G.trimZone(route.coords, S.zone).filter(seg => seg.length > 1);
      // Başlangıç ve bitiş bölge dışındayken çizgi ev çemberinden geçiyorsa kaydı dışarı çıkarma.
      if (S.zone && route.coords.length > 1 && !G.inZone(S.zone, route.coords[0]) && !G.inZone(S.zone, route.coords[route.coords.length - 1])) {
        const near = G.nearest(route.coords, G.cumulative(route.coords), S.zone.c);
        if (near.d <= S.zone.r + 20) { skippedRoutes++; return null; }
      }
      // Ev bölgesi rotayı birden fazla parçaya bölüyorsa aradaki gizli alanı bir çizgiyle birleştirme.
      if (segments.length !== 1) { skippedRoutes++; return null; }
      const points = (item.points || []).filter(p => p && p.ll && !G.inZone(S.zone, p.ll)).map(p => ({ ll: p.ll, name: p.name, kind: p.kind }));
      const safeRoute = Object.assign({}, route, { coords: segments[0], origin: route.origin && !G.inZone(S.zone, route.origin) ? route.origin : null });
      return Object.assign({}, item, { points, route: safeRoute });
    }).filter(Boolean);
    const rides = S.rides.map(item => {
      if (!item || !Array.isArray(item.track) || item.track.length < 2) return Object.assign({}, item, { track: [] });
      const segments = G.trimZone(item.track, S.zone).filter(seg => seg.length > 1);
      if (S.zone && item.track.length > 1 && !G.inZone(S.zone, item.track[0]) && !G.inZone(S.zone, item.track[item.track.length - 1])) {
        const near = G.nearest(item.track, G.cumulative(item.track), S.zone.c);
        if (near.d <= S.zone.r + 20) { skippedRides++; return null; }
      }
      if (segments.length > 1) { skippedRides++; return null; }
      return Object.assign({}, item, { track: segments[0] || [] });
    }).filter(Boolean);
    const crossings = S.crossings.filter(c => c && c.ll && !G.inZone(S.zone, c.ll));
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: Object.assign({}, S.set),
      saved,
      rides,
      crossings,
      skippedRoutes,
      skippedRides
    };
  }
  function mergeCloudItems(local, remote) {
    const byId = new Map();
    (local || []).forEach(x => { if (x && x.id) byId.set(x.id, x); });
    (remote || []).forEach(x => { if (x && x.id) byId.set(x.id, x); });
    return Array.from(byId.values()).sort((a, b) => (+b.t || 0) - (+a.t || 0));
  }
  async function cloudPush() {
    const c = cloudClient(); if (!c || !cloudUser || cloudBusy) return;
    const ok = await ask('Buluta yedek gönderilsin mi?', 'Rotalarının ve sürüş izlerinin ev bölgesi dışındaki koordinatları özel hesabına gönderilecek. Yalnızca senin hesabın okuyabilir. Devam edilsin mi?', [
      { id: 'y', label: 'Yedekle', cls: 'primary' }, { id: 'n', label: 'Vazgeç' }
    ]);
    if (ok !== 'y') return;
    cloudBusy = true; renderProfile();
    try {
      const snapshot = cloudSafeSnapshot();
      const { error } = await c.from('user_backups').upsert({ user_id: cloudUser.id, data: snapshot, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if (error) throw error;
      let photoCount = 0, skippedHomePhotos = 0;
      const localPhotos = await idb('readonly', store => store.getAll()).catch(() => []);
      for (const photo of localPhotos || []) {
        if (photo.home) { skippedHomePhotos++; continue; }
        let objectPath = null;
        if (photo.blob) {
          objectPath = cloudUser.id + '/' + photo.id + '.jpg';
          const { error: uploadError } = await c.storage.from('bisiklet-photos').upload(objectPath, photo.blob, {
            contentType: 'image/jpeg', upsert: true, cacheControl: '3600'
          });
          if (uploadError) throw uploadError;
        }
        const { error: metaError } = await c.from('user_photos').upsert({
          user_id: cloudUser.id, id: photo.id, object_path: objectPath,
          place: String(photo.place || '').slice(0, 80), note: String(photo.note || '').slice(0, 500),
          created_at_ms: Number(photo.t) || Date.now()
        }, { onConflict: 'user_id,id' });
        if (metaError) throw metaError;
        photoCount++;
      }
      toast('Bulut yedeği tamamlandı. ' + snapshot.saved.length + ' rota, ' + snapshot.rides.length + ' sürüş, ' + photoCount + ' foto/not kaydedildi.' +
        (snapshot.skippedRoutes || snapshot.skippedRides || skippedHomePhotos ? ' Gizlilik nedeniyle bazı ev bölgesi kayıtları atlandı.' : ''));
    } catch (e) { toast('Buluta gönderilemedi: ' + cloudErrorText(e)); }
    finally { cloudBusy = false; renderProfile(); }
  }
  async function cloudPull() {
    const c = cloudClient(); if (!c || !cloudUser || cloudBusy) return;
    const ok = await ask('Bulut yedeği geri yüklensin mi?', 'Buluttaki rotalar, sürüşler ve fotoğraflar bu telefondaki kayıtlarla birleştirilecek. Mevcut yerel kayıtlar silinmez.', [
      { id: 'y', label: 'Geri yükle', cls: 'primary' }, { id: 'n', label: 'Vazgeç' }
    ]);
    if (ok !== 'y') return;
    cloudBusy = true; renderProfile();
    try {
      const { data: row, error } = await c.from('user_backups').select('data').eq('user_id', cloudUser.id).maybeSingle();
      if (error) throw error;
      if (!row) throw new Error('Bu hesapta henüz yedek yok. Önce diğer telefonda Buluta gönder.');
      const data = row.data || {};
      S.saved = mergeCloudItems(S.saved, data.saved);
      S.rides = mergeCloudItems(S.rides, data.rides);
      S.crossings = mergeCloudItems(S.crossings, data.crossings);
      if (data.settings && typeof data.settings === 'object') S.set = Object.assign({}, S.set, data.settings);
      store.set('saved', S.saved); store.set('rides', S.rides); store.set('crossings', S.crossings); saveSettings();
      const { data: photos, error: photoError } = await c.from('user_photos').select('id,object_path,place,note,created_at_ms').eq('user_id', cloudUser.id);
      if (photoError) throw photoError;
      let photoCount = 0;
      for (const photo of photos || []) {
        let blob = null;
        if (photo.object_path) {
          const { data: file, error: downloadError } = await c.storage.from('bisiklet-photos').download(photo.object_path);
          if (downloadError) throw downloadError;
          blob = file;
        }
        await idb('readwrite', store => store.put({ id: photo.id, t: Number(photo.created_at_ms) || Date.now(), place: photo.place || '', note: photo.note || '', blob, home: false }));
        photoCount++;
      }
      renderPanel(); setLines(); drawMarkers();
      toast('Geri yükleme tamamlandı. ' + S.saved.length + ' rota, ' + S.rides.length + ' sürüş ve ' + photoCount + ' foto/not cihazda hazır.');
      if (S.tab === 'akis') renderFeed(); if (S.tab === 'album') renderAlbum();
    } catch (e) { toast('Geri yüklenemedi: ' + cloudErrorText(e)); }
    finally { cloudBusy = false; renderProfile(); }
  }
  async function cloudGoogleSignIn() {
    const c = cloudClient(); if (!c || cloudBusy) return;
    cloudBusy = true; renderProfile();
    try {
      const { error } = await c.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: location.origin + location.pathname }
      });
      if (error) throw error;
      // Supabase JS tarayıcıyı Google'ın OAuth izin ekranına yönlendirir.
    } catch (e) {
      cloudBusy = false;
      toast('Google ile giriş başlatılamadı: ' + cloudErrorText(e));
      renderProfile();
    }
  }
  async function cloudAuth(action) {
    const c = cloudClient(); if (!c || cloudBusy) return;
    const email = ($('#cloud-email') && $('#cloud-email').value || '').trim();
    const password = ($('#cloud-password') && $('#cloud-password').value || '');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Geçerli bir e-posta adresi yaz.'); return; }
    if (password.length < 6) { toast('Parola en az 6 karakter olmalı.'); return; }
    cloudBusy = true; renderProfile();
    try {
      let result;
      if (action === 'signup') result = await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname, data: { display_name: store.get('profileName', '') || '' } } });
      else result = await c.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      cloudUser = result.data.session ? result.data.session.user : null;
      if (action === 'signup' && !result.data.session) toast('Hesap oluşturuldu. E-postana gelen doğrulama bağlantısına tıkla, sonra giriş yap.');
      else toast(action === 'signup' ? 'Hesap oluşturuldu ve giriş yapıldı.' : 'Giriş başarılı.');
    } catch (e) { toast('Hesap işlemi başarısız: ' + cloudErrorText(e)); }
    finally { cloudBusy = false; renderProfile(); }
  }

  /* ---------- profil, arkadaşlar ve ayarlar ---------- */
  let profileView = 'main';
  let ownProfile = null;
  let friendLoadId = 0;
  const profileInitials = name => String(name || 'B').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toLocaleUpperCase('tr-TR')).join('') || 'B';
  const safeDisplayName = () => ownProfile && ownProfile.display_name || store.get('profileName', '') || cloudUser && cloudUser.user_metadata && (cloudUser.user_metadata.display_name || cloudUser.user_metadata.full_name || cloudUser.user_metadata.name) || cloudUser && cloudUser.email && cloudUser.email.split('@')[0] || 'Misafir';
  const safeProfileName = n => String(n || '').replace(/[<>]/g, '').trim().slice(0, 40);

  const radios = (key, title, opts) => '<fieldset><legend>' + title + '</legend>' + opts.map(([v, label]) =>
    '<label class="opt"><input type="radio" name="' + key + '" value="' + v + '"' + (S.set[key] === v ? ' checked' : '') + '>' + label + '</label>').join('') + '</fieldset>';
  function onPref(e) {
    const i = e.target; if (i.type !== 'radio') return;
    S.set[i.name] = i.value; saveSettings();
    if (i.name === 'harita') { restyle(); return; }
    if (S.ride && S.ride.route) { S.ride.kopru = S.set.kopru; S.ride.lastReroute = Date.now(); if (S.pos) reroute(S.pos).catch(() => toast('Yeni tercih için rota yenilenemedi.')); }
    else if (S.routes.length) { S.routes = []; renderPanel(); setLines(); plan(); }
  }

  function renderSettings() {
    const name = safeDisplayName();
    $('#page-profil').innerHTML =
      '<div class="settings-head"><button class="settings-back" data-a="settings-back" aria-label="Profile dön">' + icon('back') + '</button><div><div class="eyebrow">HESAP VE TERCİHLER</div><h1>Ayarlar</h1></div></div>' +
      '<div class="settings-group"><div class="eyebrow">KİŞİSEL BİLGİLER</div><h2>Profil bilgileri</h2></div>' +
      '<div class="card"><label for="display-name-input">Görünen ad</label><div class="settings-name-row"><input id="display-name-input" type="text" maxlength="40" value="' + esc(name) + '" placeholder="Adın veya takma adın"><button class="btn primary" data-a="profile-save-name">Kaydet</button></div><p class="settings-note">Arkadaşların bu adı görebilir. E-posta adresin gösterilmez.</p></div>' +
      '<div class="settings-group"><div class="eyebrow">SÜRÜŞ</div><h2>Sürüş tercihleri</h2></div>' + QUESTIONS.map(q => radios(...q)).join('') +
      '<div class="settings-group"><div class="eyebrow">GÖRÜNÜM</div><h2>Harita görünümü</h2></div>' + radios('harita', 'Harita teması', [['oto', 'Otomatik (gece koyu)'], ['acik', 'Açık'], ['koyu', 'Koyu']]) +
      '<div class="settings-group"><div class="eyebrow">GİZLİLİK</div><h2>Ev bölgesi</h2></div>' +
      '<div class="card">' + (S.zone ? '<div class="settings-audio"><div><b>Ev bölgesi koruması açık</b><p>Bu alandaki rota parçaları ve konumlar paylaşılmaz.</p></div>' + icon('lock') + '</div>' : '<b>Ev bölgesi kurulmadı</b><p class="settings-note">Ev konumunun paylaşılan rotalarda görünmesini önlemek için gizli alan oluştur.</p>') +
      '<div class="row">' + (S.zone ? '<button class="btn" data-a="nozone">Koruma alanını kaldır</button>' : '<button class="btn primary" data-a="here">Şu an evdeyim</button><button class="btn" data-a="pick">Haritadan seç</button>') + '</div></div>' +
      '<div class="settings-group"><div class="eyebrow">SES VE ERİŞİLEBİLİRLİK</div><h2>Sesli yönlendirme</h2></div>' +
      '<div class="card settings-audio"><div><b>Sesli talimatlar</b><p>' + (S.set.ses ? 'Sürüş sırasında ses açık.' : 'Sürüş sırasında ses kapalı.') + '</p></div><button class="btn" data-a="toggle-sound">' + icon(S.set.ses ? 'speaker' : 'speaker-off') + (S.set.ses ? 'Kapat' : 'Aç') + '</button></div>' +
      '<div class="row"><button class="btn" data-a="voice">' + icon('speaker') + ' Sesi dene</button></div>' +
      '<div class="settings-group"><div class="eyebrow">HESAP VE VERİLER</div><h2>Bulut ve yedekleme</h2></div>' + cloudPanelHtml() +
      '<div class="settings-group"><div class="eyebrow">CİHAZ</div><h2>Yerel veriler</h2></div>' +
      '<div class="card"><p class="settings-note">Bu cihazdaki kayıtlı rotalar, sürüşler, fotoğraflar ve ayarlar silinir. Bulut hesabındaki yedek ayrıca kalır.</p><button class="btn danger" data-a="wipe">' + icon('trash') + ' Bu cihazdaki verileri sil</button></div>' +
      '<p class="muted settings-note">Harita: © OpenStreetMap katkıcıları, OpenMapTiles, OpenFreeMap · Rota: BRouter · Arama: Nominatim · Noktalar: Overpass · Çizim: MapLibre.</p>';
  }

  function renderProfile() {
    if (profileView === 'settings') { renderSettings(); return; }
    const name = safeDisplayName();
    const emailLabel = cloudUser ? 'Hesap bağlı' : 'Yerel profil';
    $('#page-profil').innerHTML =
      '<div class="profile-topline"><div><div class="eyebrow">BİSİKLET / TOPLULUK</div></div><button class="profile-settings" data-a="settings-open" aria-label="Ayarlar">' + icon('settings') + '</button></div>' +
      '<div class="profile-hero"><div class="profile-avatar">' + esc(profileInitials(name)) + '</div><div class="profile-hero-copy"><div class="eyebrow" style="color:#F2A27E">SÜRÜCÜ PROFİLİ</div><div class="profile-name">' + esc(name) + '</div><div class="profile-subtitle">' + emailLabel + '</div></div></div>' +
      '<div class="profile-stats"><div class="profile-stat"><strong>' + S.rides.length + '</strong><span>Sürüş</span></div><div class="profile-stat"><strong>' + S.saved.length + '</strong><span>Rota</span></div><div class="profile-stat"><strong>' + S.crossings.length + '</strong><span>İşaret</span></div></div>' +
      '<div class="profile-section-head"><div><div class="eyebrow">BİRLİKTE SÜR</div><h2>Arkadaşlar</h2></div><span class="profile-count">BİSİKLET TOPLULUĞU</span></div>' +
      (cloudUser ? '<div id="friends-panel"><div class="friend-empty">' + icon('users') + 'Arkadaşların yükleniyor…</div></div>' : '<div class="profile-auth-card"><div class="friend-empty">' + icon('user-plus') + '<b>Arkadaş eklemek için hesabını bağla.</b><br>Hesap açtığında sana özel bir kod oluşturulur. Kodunu paylaşabilir veya arkadaşının kodunu girebilirsin.</div>' + cloudPanelHtml() + '</div>');
    if (cloudUser) refreshFriendPanel();
  }

  async function refreshFriendPanel() {
    const host = $('#friends-panel');
    if (!host || !cloudUser || !cloudClient()) return;
    const requestId = ++friendLoadId, c = cloudClient(), userId = cloudUser.id;
    host.innerHTML = '<div class="friend-empty">' + icon('users') + 'Arkadaşların yükleniyor…</div>';
    try {
      let { data: profile, error: profileError } = await c.from('user_profiles').select('id,display_name,friend_code').eq('id', userId).maybeSingle();
      if (profileError) throw profileError;
      if (!profile) {
        const inserted = await c.from('user_profiles').insert({ id: userId, display_name: safeDisplayName() }).select('id,display_name,friend_code').single();
        if (inserted.error) throw inserted.error;
        profile = inserted.data;
      }
      const reqResult = await c.from('friend_requests').select('id,from_user,to_user,status,created_at').or('from_user.eq.' + userId + ',to_user.eq.' + userId).order('created_at', { ascending: false }).limit(100);
      if (reqResult.error) throw reqResult.error;
      const requests = reqResult.data || [];
      const peerIds = Array.from(new Set(requests.filter(r => r.status === 'accepted' || r.status === 'pending').map(r => r.from_user === userId ? r.to_user : r.from_user)));
      let profiles = [];
      if (peerIds.length) {
        const people = await c.from('user_profiles').select('id,display_name').in('id', peerIds);
        if (people.error) throw people.error;
        profiles = people.data || [];
      }
      if (requestId !== friendLoadId || !$('#friends-panel')) return;
      ownProfile = profile;
      const nameNode = $('#page-profil .profile-name'), avatarNode = $('#page-profil .profile-avatar');
      if (nameNode) nameNode.textContent = profile.display_name || 'Bisikletli';
      if (avatarNode) avatarNode.textContent = profileInitials(profile.display_name || 'Bisikletli');
      const names = Object.fromEntries(profiles.map(x => [x.id, x.display_name || 'Bisikletli']));
      const initials = n => esc(profileInitials(n));
      const row = (personName, subtitle, actions) => '<div class="friend-row"><div class="friend-mini-avatar">' + initials(personName) + '</div><div class="friend-main"><strong>' + esc(personName) + '</strong><small>' + subtitle + '</small></div><div class="friend-actions">' + actions + '</div></div>';
      const accepted = requests.filter(r => r.status === 'accepted');
      const incoming = requests.filter(r => r.status === 'pending' && r.to_user === userId);
      const outgoing = requests.filter(r => r.status === 'pending' && r.from_user === userId);
      let html = '<div class="friend-code-card"><div class="friend-code-top"><div><div class="friend-code-label">SENİN ARKADAŞ KODUN</div><div class="friend-code">' + esc(profile.friend_code || '— — — — — — — —') + '</div></div><button class="friend-copy" data-a="friend-copy-code" aria-label="Arkadaş kodunu kopyala">' + icon('copy') + '</button></div><form class="friend-add-form" id="friend-add-form"><input id="friend-code-input" type="text" maxlength="8" autocomplete="off" placeholder="ARKADAŞ KODU" aria-label="Arkadaş kodu"><button type="submit" aria-label="Arkadaş ekle">' + icon('user-plus') + '</button></form></div>';
      if (incoming.length) {
        html += '<div class="profile-section-head"><div><div class="eyebrow">GELEN</div><h2 style="font-size:17px">Arkadaşlık istekleri</h2></div><span class="profile-count">' + incoming.length + '</span></div><div class="friend-list">' + incoming.map(r => row(names[r.from_user] || 'Bisikletli', 'Seni arkadaş eklemek istiyor', '<button class="accept" data-a="friend-accept" data-id="' + esc(r.id) + '">Kabul</button><button data-a="friend-decline" data-id="' + esc(r.id) + '">Reddet</button>')).join('') + '</div>';
      }
      html += '<div class="profile-section-head"><div><div class="eyebrow">BAĞLANTILARIN</div><h2 style="font-size:17px">Arkadaş listesi</h2></div><span class="profile-count">' + accepted.length + ' KİŞİ</span></div>';
      html += accepted.length ? '<div class="friend-list">' + accepted.map(r => { const peer = r.from_user === userId ? r.to_user : r.from_user; return row(names[peer] || 'Bisikletli', 'Arkadaşın', '<button data-a="friend-remove" data-id="' + esc(r.id) + '">Kaldır</button>'); }).join('') + '</div>' : '<div class="friend-empty">' + icon('users') + 'Henüz arkadaş eklemedin.<br>Arkadaşının kodunu yaz veya kendi kodunu paylaş.</div>';
      if (outgoing.length) html += '<div class="profile-section-head"><div><div class="eyebrow">BEKLEYEN</div><h2 style="font-size:17px">Gönderdiğin istekler</h2></div><span class="profile-count">' + outgoing.length + '</span></div><div class="friend-list">' + outgoing.map(r => row(names[r.to_user] || 'Bisikletli', 'Yanıt bekleniyor', '<button data-a="friend-cancel" data-id="' + esc(r.id) + '">Geri al</button>')).join('') + '</div>';
      host.innerHTML = html;
    } catch (e) {
      if (requestId !== friendLoadId) return;
      host.innerHTML = '<div class="friend-empty">' + icon('users') + '<b>Arkadaş sistemi henüz kurulmamış.</b><br>Supabase SQL Editor bölümünde <code>supabase-friends-migration.sql</code> dosyasını çalıştır. Sonra burayı yenile.</div><div class="row"><button class="btn" data-a="friend-refresh">Yeniden dene</button></div>';
    }
  }

  async function addFriendByCode() {
    const c = cloudClient(); if (!c || !cloudUser) { toast('Önce hesabına giriş yap.'); return; }
    const input = $('#friend-code-input');
    const code = String(input && input.value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z0-9]{8}$/.test(code)) { toast('8 karakterli arkadaş kodunu yaz.'); return; }
    try {
      const targetResult = await c.from('user_profiles').select('id,display_name,friend_code').eq('friend_code', code).maybeSingle();
      if (targetResult.error) throw targetResult.error;
      const target = targetResult.data;
      if (!target) { toast('Bu arkadaş koduyla kullanıcı bulunamadı.'); return; }
      if (target.id === cloudUser.id) { toast('Kendi kodunu kullanamazsın.'); return; }
      const [outgoing, incoming] = await Promise.all([
        c.from('friend_requests').select('id,status').eq('from_user', cloudUser.id).eq('to_user', target.id).maybeSingle(),
        c.from('friend_requests').select('id,status').eq('from_user', target.id).eq('to_user', cloudUser.id).maybeSingle()
      ]);
      if (outgoing.error) throw outgoing.error; if (incoming.error) throw incoming.error;
      if (outgoing.data && outgoing.data.status === 'accepted' || incoming.data && incoming.data.status === 'accepted') { toast('Bu kişi zaten arkadaş listende.'); return; }
      if (incoming.data && incoming.data.status === 'pending') { toast('Bu kişinin sana gönderdiği bir istek var. Gelen isteklerden kabul edebilirsin.'); return; }
      if (outgoing.data && outgoing.data.status === 'pending') { toast('Bu kişiye zaten istek göndermişsin.'); return; }
      if (outgoing.data) { const del = await c.from('friend_requests').delete().eq('id', outgoing.data.id); if (del.error) throw del.error; }
      if (incoming.data) { const del = await c.from('friend_requests').delete().eq('id', incoming.data.id); if (del.error) throw del.error; }
      const inserted = await c.from('friend_requests').insert({ from_user: cloudUser.id, to_user: target.id, status: 'pending' });
      if (inserted.error) throw inserted.error;
      toast(target.display_name + ' kişisine arkadaşlık isteği gönderildi.'); refreshFriendPanel();
    } catch (e) { toast('İstek gönderilemedi: ' + cloudErrorText(e)); }
  }
  async function friendAction(action, id) {
    const c = cloudClient(); if (!c || !cloudUser || !id) return;
    let result;
    if (action === 'friend-accept') result = await c.from('friend_requests').update({ status: 'accepted' }).eq('id', id).eq('to_user', cloudUser.id);
    else if (action === 'friend-decline') result = await c.from('friend_requests').update({ status: 'declined' }).eq('id', id).eq('to_user', cloudUser.id);
    else result = await c.from('friend_requests').delete().eq('id', id);
    if (result.error) { toast('İşlem tamamlanamadı: ' + cloudErrorText(result.error)); return; }
    toast(action === 'friend-accept' ? 'Arkadaş eklendi.' : action === 'friend-decline' ? 'İstek reddedildi.' : 'Arkadaşlık isteği veya bağlantı kaldırıldı.');
    refreshFriendPanel();
  }

  $('#page-profil').addEventListener('change', onPref);
  $('#page-profil').addEventListener('submit', e => {
    if (e.target.id !== 'friend-add-form') return;
    e.preventDefault(); addFriendByCode();
  });
  $('#page-profil').addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'settings-open') { profileView = 'settings'; renderProfile(); $('#page-profil').scrollTop = 0; }
    else if (a === 'settings-back') { profileView = 'main'; renderProfile(); $('#page-profil').scrollTop = 0; }
    else if (a === 'friend-refresh') refreshFriendPanel();
    else if (a === 'friend-copy-code') {
      if (!ownProfile || !ownProfile.friend_code) { toast('Arkadaş kodun henüz oluşmadı.'); return; }
      try { await navigator.clipboard.writeText(ownProfile.friend_code); toast('Arkadaş kodun kopyalandı.'); }
      catch (err) { toast('Kopyalanamadı. Kodunu seçerek kopyalayabilirsin: ' + ownProfile.friend_code); }
    }
    else if (a === 'friend-accept' || a === 'friend-decline' || a === 'friend-remove' || a === 'friend-cancel') await friendAction(a === 'friend-cancel' ? 'friend-remove' : a, b.dataset.id);
    else if (a === 'profile-save-name') {
      const value = safeProfileName($('#display-name-input') && $('#display-name-input').value);
      if (value.length < 2) { toast('Görünen ad en az 2 karakter olmalı.'); return; }
      store.set('profileName', value);
      if (!cloudUser) { toast('Ad bu cihazda kaydedildi. Arkadaşlar için hesap bağlamalısın.'); profileView = 'main'; renderProfile(); return; }
      const c = cloudClient(); const result = await c.from('user_profiles').update({ display_name: value, updated_at: new Date().toISOString() }).eq('id', cloudUser.id).select('id,display_name,friend_code').single();
      if (result.error) { toast('Profil cihazda kaydedildi; buluta gönderilemedi: ' + cloudErrorText(result.error)); return; }
      ownProfile = result.data; toast('Profil adı güncellendi.'); renderProfile();
    }
    else if (a === 'cloud-google') { await cloudGoogleSignIn(); return; }
    else if (a === 'cloud-login') { await cloudAuth('login'); return; }
    else if (a === 'cloud-signup') { await cloudAuth('signup'); return; }
    else if (a === 'cloud-logout') {
      const c = cloudClient(); if (c) { const { error } = await c.auth.signOut(); if (error) toast('Çıkış yapılamadı: ' + cloudErrorText(error)); else { cloudUser = null; ownProfile = null; profileView = 'main'; toast('Bulut hesabından çıkış yapıldı.'); renderProfile(); } } return;
    }
    else if (a === 'cloud-push') { await cloudPush(); return; }
    else if (a === 'cloud-pull') { await cloudPull(); return; }
    else if (a === 'here') { if (setHomeHere()) renderProfile(); }
    else if (a === 'pick') { clearPlan(); S.pickHome = true; showTab('harita'); renderPanel(); }
    else if (a === 'nozone') { S.zone = null; store.del('zone'); S.routes = []; setLines(); renderPanel(); renderProfile(); }
    else if (a === 'voice') { const on = S.set.ses; S.set.ses = true; say('150 metre sonra sola dön.', true); S.set.ses = on; if (!window.speechSynthesis) toast('Bu tarayıcı sesli okuyamıyor.'); }
    else if (a === 'toggle-sound') { S.set.ses = !S.set.ses; saveSettings(); renderSettings(); }
    else if (a === 'wipe') {
      if (await ask('Her şey silinsin mi?', 'Bu cihazdaki rotalar, sürüşler, albüm ve ayarlar silinir. Bulut yedeğin ayrıca kalır.', [{ id: 'y', label: 'Sil', cls: 'danger' }, { id: 'n', label: 'Vazgeç' }]) !== 'y') return;
      Object.keys(localStorage).filter(k => k.startsWith('bs.')).forEach(k => localStorage.removeItem(k));
      try { await idb('readwrite', s => s.clear()); if (window.caches) await caches.delete('harita'); } catch (err) { /* boş */ }
      location.reload();
    }
  });

  /* ---------- sekmeler ---------- */
  function showTab(t) {
    S.tab = t;
    closeMapTools();
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $('#ui-harita').classList.toggle('hidden', t !== 'harita');
    $('#ui-sur').classList.toggle('hidden', t !== 'sur');
    ['akis', 'album', 'profil'].forEach(p => $('#page-' + p).classList.toggle('hidden', t !== p));
    document.body.classList.toggle('riding', t === 'sur');
    if (t === 'akis') renderFeed();
    if (t === 'album') renderAlbum();
    if (t === 'profil') renderProfile();
    if (t === 'sur') { renderRide(); if (S.ride) { S.follow = true; $('#follow').classList.add('hidden'); } }
  }
  $('#nav').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });

  /* ---------- ilk açılış ---------- */
  function onboard(step) {
    const el = $('#onboard'); el.classList.remove('hidden');
    const b = (a, label, cls) => '<button class="btn big ' + (cls || '') + '" data-a="' + a + '">' + label + '</button>';
    const pages = [
      '<img src="icon-512.png" alt=""><h1>Bisiklet</h1><p>Rotanı seç, sesli yönlendirmeyle sür, kaybolursan kurtar, anını albüme koy.</p><div class="stack">' + b('next', 'Başla', 'primary') + '</div>',
      '<h1>Konum</h1><p>Seni haritada göstermek, sesli yönlendirmek ve rotadan çıkınca yeni yol bulmak için konumun gerekiyor. Rota hesaplanırken noktalar rota sunucusuna (brouter.de) gider.</p><div class="stack">' + b('gps', 'Konuma izin ver', 'primary') + b('next', 'Sonra') + '</div>',
      '<h1>' + icon('lock') + ' Ev bölgesi</h1><p>Evinin çevresindeki yaklaşık 300 m paylaşımlardan ve rota sunucusuna gidenlerden çıkarılır. Gerçek ev noktası saklanmaz.</p><div class="stack">' + b('here', 'Şu an evdeyim', 'primary') + b('next', 'Sonra Profil\'den kurarım') + '</div>',
      '<h1>Nasıl sürersin?</h1>' + QUESTIONS.map(q => radios(...q)).join('') + '<div class="stack">' + b('done', 'Haritaya geç', 'primary') + '</div>'
    ];
    el.innerHTML = '<div class="inner">' + pages[step] + '</div>';
    el.scrollTop = 0;
    el.onchange = e => { const i = e.target; if (i.type === 'radio') { S.set[i.name] = i.value; saveSettings(); } };
    el.onclick = e => {
      const t = e.target.closest('[data-a]'); if (!t) return;
      const a = t.dataset.a;
      if (a === 'gps') { startGps(); onboard(2); }
      else if (a === 'here') { if (setHomeHere()) onboard(3); }
      else if (a === 'next') onboard(step + 1);
      else if (a === 'done') { S.set.onboarded = true; saveSettings(); el.classList.add('hidden'); if (map) map.resize(); }
    };
  }

  /* ---------- paylaşılan link ---------- */
  function openShared() {
    const d = G.decodeShare(location.hash); if (!d) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (S.ride) { toast('Sürüş bitince linki tekrar aç.'); return; }
    clearPlan();
    S.points = d.points.map((ll, i) => ({ ll, name: i === d.points.length - 1 ? (d.name || 'Paylaşılan varış') : 'Durak ' + (i + 1), kind: 'nokta' }));
    showTab('harita'); renderPanel(); drawMarkers(); fit(d.points);
    toast('Paylaşılan rota açıldı. "Rota oluştur"a bas.');
  }
  window.addEventListener('hashchange', openShared);

  /* ---------- açılış ---------- */
  (async function boot() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { });
    if (window.speechSynthesis) speechSynthesis.getVoices();
    await cloudInit();
    renderPanel();
    if (!S.set.onboarded) onboard(0); else startGps();
    await initMap();
    openShared();
    const act = store.get('active', null);
    if (act && act.ride && Date.now() - act.at < 3 * 3600e3) {
      if (await ask('Yarım kalan sürüş var', 'Kaldığın yerden devam edilsin mi?', [{ id: 'y', label: 'Devam et', cls: 'primary' }, { id: 'n', label: 'Sil' }]) === 'y') {
        const ride = act.ride; if (ride.route) ride.route = thaw(ride.route);
        startRide(ride.route, { resume: ride });
      } else store.del('active');
    }
  })();
})();
