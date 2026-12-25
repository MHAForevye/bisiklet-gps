/* Saf hesaplar: harita, rota ve gizlilik. Arayüz içermez. Koordinat: [boylam, enlem] */
(function (root) {
  'use strict';
  const R = 6371000, rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;

  function dist(a, b) {
    const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function bearing(a, b) {
    const dLon = rad(b[0] - a[0]), p1 = rad(a[1]), p2 = rad(b[1]);
    const y = Math.sin(dLon) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLon);
    return (deg(Math.atan2(y, x)) + 360) % 360;
  }
  const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  function destPoint(o, d, brg) {
    const p1 = rad(o[1]), l1 = rad(o[0]), t = rad(brg), s = d / R;
    const p2 = Math.asin(Math.sin(p1) * Math.cos(s) + Math.cos(p1) * Math.sin(s) * Math.cos(t));
    const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(s) * Math.cos(p1), Math.cos(s) - Math.sin(p1) * Math.sin(p2));
    return [deg(l2), deg(p2)];
  }
  function cumulative(c) {
    const out = [0];
    for (let i = 1; i < c.length; i++) out.push(out[i - 1] + dist(c[i - 1], c[i]));
    return out;
  }
  /* p noktasının çizgiye en yakın yeri */
  function nearest(c, cum, p, from, to, heading) {
    from = Math.max(0, from || 0);
    to = Math.min(c.length - 1, to == null ? c.length - 1 : to);
    const k = Math.cos(rad(p[1])) * 111320, m = 110540;
    let best = { d: Infinity, seg: from, along: cum[from] || 0, point: c[from] };
    for (let i = from; i < to; i++) {
      // gidiş yönüne ters parçalar atlanır (aynı sokaktan dönüşte karışmasın)
      if (heading != null && angleDiff(bearing(c[i], c[i + 1]), heading) > 100) continue;
      const ax = (c[i][0] - p[0]) * k, ay = (c[i][1] - p[1]) * m;
      const bx = (c[i + 1][0] - p[0]) * k, by = (c[i + 1][1] - p[1]) * m;
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best.d) {
        best = {
          d, seg: i, along: cum[i] + t * (cum[i + 1] - cum[i]),
          point: [c[i][0] + t * (c[i + 1][0] - c[i][0]), c[i][1] + t * (c[i + 1][1] - c[i][1])]
        };
      }
    }
    return best;
  }
  function pointAt(c, cum, along) {
    if (along <= 0) return { point: c[0], seg: 0 };
    for (let i = 1; i < c.length; i++) {
      if (cum[i] >= along) {
        const t = (along - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
        return { point: [c[i - 1][0] + t * (c[i][0] - c[i - 1][0]), c[i - 1][1] + t * (c[i][1] - c[i - 1][1])], seg: i - 1 };
      }
    }
    return { point: c[c.length - 1], seg: c.length - 2 };
  }

  /* ---- Ev bölgesi ---- */
  const ZONE_R = 300;
  /* Merkez evden bir kez rastgele kaydırılır; gerçek ev konumu saklanmaz. */
  function makeZone(home, rnd) {
    rnd = rnd || Math.random;
    return { c: destPoint(home, 50 + rnd() * 120, rnd() * 360), r: ZONE_R };
  }
  const inZone = (z, p) => !!z && !!p && dist(z.c, p) <= z.r;
  /* Bölgedeki bir ucu, diğer uca bakan sınır noktasıyla değiştirir */
  function zoneExit(z, p, toward) {
    if (!inZone(z, p)) return p;
    return destPoint(z.c, z.r + 20, bearing(z.c, toward));
  }
  function trimZone(c, z) {
    if (!z) return c.length ? [c.slice()] : [];
    const segs = []; let cur = [];
    for (const p of c) {
      if (inZone(z, p)) { if (cur.length > 1) segs.push(cur); cur = []; }
      else cur.push(p);
    }
    if (cur.length > 1) segs.push(cur);
    return segs;
  }
  /* Parçaların sonundan m metre keser (varışı gizlemek için) */
  function cutEnd(segs, m) {
    const out = segs.map(s => s.slice());
    let left = m;
    while (out.length && left > 0) {
      const s = out[out.length - 1];
      if (s.length < 2) { out.pop(); continue; }
      left -= dist(s[s.length - 1], s[s.length - 2]);
      s.pop();
      if (s.length < 2) out.pop();
    }
    return out;
  }

  /* ---- Dönüş ipuçları (BRouter timode=2) ---- */
  const CMD = {
    2: ['turn-left', 'sola dön'], 3: ['slight-left', 'hafif sola dön'], 4: ['sharp-left', 'keskin sola dön'],
    5: ['turn-right', 'sağa dön'], 6: ['slight-right', 'hafif sağa dön'], 7: ['sharp-right', 'keskin sağa dön'],
    8: ['keep-left', 'soldan devam et'], 9: ['keep-right', 'sağdan devam et'],
    10: ['u-turn-left', 'geri dön'], 11: ['u-turn-right', 'geri dön'], 15: ['u-turn-left', 'geri dön'],
    13: ['roundabout-right', 'dönel kavşaktan çık'], 14: ['roundabout-left', 'dönel kavşaktan çık'],
    17: ['keep-left', 'soldan ayrıl'], 18: ['keep-right', 'sağdan ayrıl']
  };
  function parseHints(voicehints, cum) {
    const out = [];
    for (const h of voicehints || []) {
      const [i, cmd, exit] = h, d = CMD[cmd];
      if (!d || i >= cum.length) continue;
      let text = d[1];
      if ((cmd === 13 || cmd === 14) && exit) text = 'dönel kavşakta ' + Math.abs(exit) + '. çıkıştan çık';
      out.push({ at: cum[i], icon: d[0], text, cmd });
    }
    return out;
  }

  /* 25 m'den iyi ölçümlerde 35 m'den uzak 3 ardışık ölçüm = saptı */
  function offRouteStep(count, d, acc) {
    if (acc > 25) return count;
    return d > 35 ? count + 1 : 0;
  }

  /* ---- Biçim ---- */
  const fmtDist = m => m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.max(0, Math.round(m / 10) * 10) + ' m';
  const fmtDur = s => s >= 3600 ? Math.floor(s / 3600) + ' sa ' + Math.round(s % 3600 / 60) + ' dk' : Math.max(1, Math.round(s / 60)) + ' dk';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  function gpx(segs, name) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Bisiklet" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>' + esc(name) + '</name>\n' +
      segs.map(s => '<trkseg>\n' + s.map(p => '<trkpt lat="' + p[1].toFixed(6) + '" lon="' + p[0].toFixed(6) + '"/>').join('\n') + '\n</trkseg>').join('\n') +
      '\n</trk>\n</gpx>\n';
  }
  function encodeShare(points, name) {
    return '#r=' + points.map(p => p[1].toFixed(5) + ',' + p[0].toFixed(5)).join(';') + (name ? '&n=' + encodeURIComponent(name) : '');
  }
  function decodeShare(hash) {
    const m = /^#r=([-0-9.,;]+)(?:&n=(.*))?$/.exec(hash || '');
    if (!m) return null;
    const points = m[1].split(';').slice(0, 20).map(s => s.split(',').map(Number))
      .filter(a => a.length === 2 && isFinite(a[0]) && isFinite(a[1]) && Math.abs(a[0]) <= 90 && Math.abs(a[1]) <= 180)
      .map(a => [a[1], a[0]]);
    if (!points.length) return null;
    let name = '';
    try { name = decodeURIComponent(m[2] || '').slice(0, 60); } catch (e) { /* bozuk ad yok sayılır */ }
    return { points, name };
  }

  /* ---- Döşemeler ---- */
  const tileXY = (p, z) => {
    const n = 2 ** z, lat = rad(p[1]);
    return [Math.floor((p[0] + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * n)];
  };
  function corridorTiles(c, zmin, zmax) {
    const set = new Set(), cum = cumulative(c), total = cum[cum.length - 1];
    for (let z = zmin; z <= zmax; z++) {
      for (let a = 0; a <= total + 99; a += 100) {
        const [x, y] = tileXY(pointAt(c, cum, Math.min(a, total)).point, z);
        const b = z >= 13 ? 1 : 0;
        for (let i = -b; i <= b; i++) for (let j = -b; j <= b; j++) set.add(z + '/' + (x + i) + '/' + (y + j));
      }
    }
    return [...set];
  }
  /* Harita sürümü değişse de indirilen döşeme çevrimdışı bulunsun */
  function tileKey(url) {
    const m = /^https:\/\/tiles\.openfreemap\.org\/[^?]*?\/(\d+)\/(\d+)\/(\d+)\.(pbf|mvt)$/.exec(url);
    return m ? 'https://tiles.openfreemap.org/__karo__/' + m[1] + '/' + m[2] + '/' + m[3] + '.' + m[4] : null;
  }

  /* BRouter profiline yaya üst geçidi cezası ekler (10000 = yasak). banSteps: merdiven de yasak */
  function bridgeProfile(text, penalty, banSteps) {
    const marker = '---context:node';
    if (!text.includes(marker)) throw new Error('profil biçimi tanınmadı');
    let add = '\nassign isfootbridge = and bridge=yes highway=footway|path|steps|pedestrian\n' +
      'assign costfactor = if isfootbridge then add costfactor ' + Number(penalty) + ' else costfactor\n';
    if (banSteps) add += 'assign costfactor = if highway=steps then add costfactor 10000 else costfactor\n';
    return text.replace(marker, () => add + '\n' + marker);
  }

  const api = {
    dist, bearing, angleDiff, destPoint, cumulative, nearest, pointAt, ZONE_R, makeZone, inZone, zoneExit,
    trimZone, cutEnd, parseHints, offRouteStep, fmtDist, fmtDur, esc, gpx, encodeShare, decodeShare,
    tileXY, corridorTiles, tileKey, bridgeProfile
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Geo = api;
})(typeof self !== 'undefined' ? self : this);
