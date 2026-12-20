/* Aspen "Leave the house" world for the 3D house (#aspenHouse3d, kit _dev/kits/party/30-out.html). Loaded only on tap.
   Data: aspen_out.json, built by _dev/kits/party/out_build/build_out.py from OpenStreetMap (ODbL, (c) OpenStreetMap
   contributors) + AWS Terrain Tiles (USGS 3DEP / SRTM). House frame: u = east, v = north (Three: x = u, y = z, z = -v).
   Heights in the data are decimetres above 2400 m; they're re-based here onto the house's own measured ground.
   Everything static is merged or instanced (~30 draw calls); nothing is drawn to a canvas per frame. */
(function () {
'use strict';
var DEG = Math.PI / 180;
function clamp(x, a, b) { return x < a ? a : x > b ? b : x }
function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
function i16(b64) { var s = atob(b64), n = s.length >> 1, a = new Int16Array(n); for (var i = 0; i < n; i++) { var v = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8); a[i] = v > 32767 ? v - 65536 : v } return a }
function u8(b64) { var s = atob(b64), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a }
function und(a, k) { var o = a.slice(); for (var i = k; i < o.length; i++) o[i] += o[i - k]; return o }   /* undo stride-k delta coding (data enc 2) */
function pairs(a) { var o = []; for (var i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o }
function pip(x, y, r) { var c = false; for (var i = 0, j = r.length - 1; i < r.length; j = i++) { var a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1] + 1e-12) + a[0]) c = !c } return c }
function segD(x, y, a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / L, 0, 1); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) }
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

window.AspenOutWorld = function (T, rec, D, o) {
  o = o || {};
  var phone = !!o.phone, tz = o.terrainZ, G = new T.Group(); G.name = 'aspenOut'; rec.root.add(G);
  var NEAR = [-32, 28, -12, 48];                      /* the engine's measured near terrain: its mesh shows there, not ours */
  function inNear(u, v) { return u >= NEAR[0] && u <= NEAR[1] && v >= NEAR[2] && v <= NEAR[3] }
  var HC = [-2, 18];                                  /* house centre */

  /* ---------- terrain grids ---------- */
  var ENC = D.enc || 1;
  function mk(g) {   /* enc 2: q-decimetre steps, 2-D delta coded (diff along u, then along v) */
    var d = i16(g.h), nu = g.nu, nv = g.nv, q = g.q || 1, a = new Int32Array(nu * nv), i, j, acc;
    if (ENC === 2) {
      for (i = 0; i < nu; i++) { acc = 0; for (j = 0; j < nv; j++) { acc += d[j * nu + i]; a[j * nu + i] = acc } }
      for (j = 0; j < nv; j++) { acc = 0; for (i = 0; i < nu; i++) { acc += a[j * nu + i]; a[j * nu + i] = acc * q } }
    } else a.set(d);
    g.a = a; g.h = null; return g;
  }
  var F = mk(D.fine), C = mk(D.coarse), Hz = mk(D.hor);
  function raw(g, i, j) { return g.a[j * g.nu + i] / 10 }
  function inG(g, u, v) { return u >= g.u0 && u <= g.u1 && v >= g.v0 && v <= g.v1 }
  function bilG(g, A, u, v) {   /* triangle interpolation, same split as the mesh: diagonal (i+1, j) → (i, j+1) */
    var x = (u - g.u0) / g.d, y = (v - g.v0) / g.d, i = Math.min(g.nu - 2, Math.max(0, Math.floor(x))), j = Math.min(g.nv - 2, Math.max(0, Math.floor(y))), fx = clamp(x - i, 0, 1), fy = clamp(y - j, 0, 1), n = g.nu;
    var a = A[j * n + i], b = A[j * n + i + 1], c = A[(j + 1) * n + i], d = A[(j + 1) * n + i + 1];
    return fx + fy <= 1 ? a + (b - a) * fx + (c - a) * fy : d + (c - d) * (1 - fx) + (b - d) * (1 - fy);
  }
  function rawZ(u, v) {
    if (inG(F, u, v)) return bilG(F, F.f || (F.f = Float32Array.from(F.a, function (x) { return x / 10 })), u, v);
    if (inG(C, u, v)) return bilG(C, C.f || (C.f = Float32Array.from(C.a, function (x) { return x / 10 })), u, v);
    return bilG(Hz, Hz.f || (Hz.f = Float32Array.from(Hz.a, function (x) { return x / 10 })), clamp(u, Hz.u0, Hz.u1), clamp(v, Hz.v0, Hz.v1));
  }
  /* re-base: the DEM vs the house's measured ground, along the edge of the near grid (median of the differences) */
  var diffs = [];
  for (var s = -30; s <= 26; s += 4) { diffs.push(tz(s, -10) - rawZ(s, -10), tz(s, 46) - rawZ(s, 46)) }
  for (s = -8; s <= 44; s += 4) { diffs.push(tz(-30, s) - rawZ(-30, s), tz(26, s) - rawZ(26, s)) }
  diffs.sort(function (a, b) { return a - b }); var OFF = diffs[diffs.length >> 1];
  function blendZ(u, v, d) { var r = Math.hypot(u - HC[0], v - HC[1]); if (r >= 105) return d; var w = smooth(42, 105, r); return tz(u, v) * (1 - w) + d * w }
  /* final vertex heights (what the meshes show and what you stand on) */
  function bake(g, lowerNear) {
    var A = new Float32Array(g.nu * g.nv);
    for (var j = 0; j < g.nv; j++) for (var i = 0; i < g.nu; i++) {
      var u = g.u0 + i * g.d, v = g.v0 + j * g.d, z = raw(g, i, j) + OFF;
      if (lowerNear && inNear(u, v)) z = tz(u, v) - 0.45; else z = blendZ(u, v, z);
      A[j * g.nu + i] = z;
    }
    return A;
  }
  F.z = bake(F, true); C.z = bake(C, false); Hz.z = bake(Hz, false);
  function ground(u, v) {
    if (inNear(u, v)) return tz(u, v);
    if (inG(F, u, v)) return bilG(F, F.z, u, v);
    if (inG(C, u, v)) return bilG(C, C.z, u, v);
    return bilG(Hz, Hz.z, clamp(u, Hz.u0, Hz.u1), clamp(v, Hz.v0, Hz.v1));
  }
  var FM = u8(D.forest);
  function forestAt(u, v) {   /* 0..1, bilinear on the coarse grid */
    if (!inG(C, u, v)) return v < -2300 ? 0.6 : 0.25;
    var x = (u - C.u0) / C.d, y = (v - C.v0) / C.d, i = Math.min(C.nu - 2, Math.floor(x)), j = Math.min(C.nv - 2, Math.floor(y)), fx = x - i, fy = y - j, n = C.nu;
    return ((FM[j * n + i] * (1 - fx) + FM[j * n + i + 1] * fx) * (1 - fy) + (FM[(j + 1) * n + i] * (1 - fx) + FM[(j + 1) * n + i + 1] * fx) * fy) / 255;
  }
  var DT = D.dt;
  function inDT(u, v, m) { m = m || 0; return u >= DT[0] - m && u <= DT[1] + m && v >= DT[2] - m && v <= DT[3] + m }

  /* terrain meshes: vertex-coloured snow; forest = darker green-grey, steep = blue-grey, town = plowed grey */
  var cSnow = new T.Color('#F4F7FA'), cSteep = new T.Color('#B9C6D2'), cFor = new T.Color('#4C5D52'), cTown = new T.Color('#D9DDE0'), tmp = new T.Color();
  var rn = mulberry(5);
  function terrMesh(g, skipFn, yOff) {
    var nu = g.nu, nv = g.nv, pos = new Float32Array(nu * nv * 3), col = new Float32Array(nu * nv * 3), idx = [];
    for (var j = 0; j < nv; j++) for (var i = 0; i < nu; i++) {
      var k = j * nu + i, u = g.u0 + i * g.d, v = g.v0 + j * g.d, z = g.z[k] + (yOff || 0);
      pos[k * 3] = u; pos[k * 3 + 1] = z; pos[k * 3 + 2] = -v;
      var zx = g.z[j * nu + Math.min(nu - 1, i + 1)] - g.z[j * nu + Math.max(0, i - 1)], zy = g.z[Math.min(nv - 1, j + 1) * nu + i] - g.z[Math.max(0, j - 1) * nu + i];
      var sl = Math.hypot(zx, zy) / (2 * g.d), el = z - OFF + 2400, f = (inG(C, u, v) ? forestAt(u, v) : 0.8 * (1 - smooth(3250, 3550, el))) * (0.75 + rn() * 0.5);
      tmp.copy(cSnow).lerp(cSteep, smooth(0.45, 1.1, sl) * 0.8);
      if (inDT(u, v, 10)) tmp.lerp(cTown, 0.6);
      tmp.lerp(cFor, clamp(f, 0, 1) * 0.78);
      col[k * 3] = tmp.r; col[k * 3 + 1] = tmp.g; col[k * 3 + 2] = tmp.b;
      if (i < nu - 1 && j < nv - 1 && !(skipFn && skipFn(u, v, g.d))) idx.push(k, k + 1, k + nu, k + 1, k + nu + 1, k + nu);
    }
    var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3));
    geo.setIndex(nu * nv > 65535 ? new T.BufferAttribute(new Uint32Array(idx), 1) : new T.BufferAttribute(new Uint16Array(idx), 1)); geo.computeVertexNormals();
    return geo;
  }
  var terrMat = new T.MeshLambertMaterial({ vertexColors: true });
  var tF = new T.Mesh(terrMesh(F, function (u, v, d) { return u >= -30 && u + d <= 20 && v >= -10 && v + d <= 40 }), terrMat);
  var tC = new T.Mesh(terrMesh(C, function (u, v, d) { return u >= F.u0 && u + d <= F.u1 && v >= F.v0 && v + d <= F.v1 }), terrMat);
  var tH = new T.Mesh(terrMesh(Hz, function (u, v, d) { return u >= C.u0 && u + d <= C.u1 && v >= C.v0 && v + d <= C.v1 }, -0.6), terrMat);
  [tF, tC, tH].forEach(function (m) { m.receiveShadow = false; m.castShadow = false; m.userData.nopick = 1; G.add(m) });

  /* ---------- roads: draped ribbons (one mesh), snowbanks (one mesh), spatial hash for the car ---------- */
  var RD = D.roads.map(function (r) { var P = ENC === 2 ? und(r[3], 2).map(function (x) { return x / 10 }) : r[3], Zr = ENC === 2 ? und(r[4], 1) : r[4]; return { hw: r[0], w: r[1], br: !!r[2], p: pairs(P), z: Zr.map(function (x) { return x / 10 + OFF }), name: r[5] } });
  var CAR = { trunk: 1, primary: 1, primary_link: 1, secondary: 1, tertiary: 1, unclassified: 1, residential: 1, service: 1, living_street: 1 };
  var routeP = pairs(D.route), routeSet = {};
  /* which roads carry the drive (for snowbanks + lamps) */
  RD.forEach(function (r, ri) { r.car = !!CAR[r.hw]; r.onRoute = r.p.some(function (q) { return routeP.some(function (s) { return Math.abs(s[0] - q[0]) < 3 && Math.abs(s[1] - q[1]) < 3 }) }) });
  var RH = {}, RC = 25;
  function rhAdd(si, a, b, pad) { var u0 = Math.floor((Math.min(a[0], b[0]) - pad) / RC), u1 = Math.floor((Math.max(a[0], b[0]) + pad) / RC), v0 = Math.floor((Math.min(a[1], b[1]) - pad) / RC), v1 = Math.floor((Math.max(a[1], b[1]) + pad) / RC); for (var x = u0; x <= u1; x++) for (var y = v0; y <= v1; y++) (RH[x + ':' + y] = RH[x + ':' + y] || []).push(si) }
  var SEG = [];
  RD.forEach(function (r, ri) { for (var i = 0; i < r.p.length - 1; i++) { SEG.push([ri, i]); rhAdd(SEG.length - 1, r.p[i], r.p[i + 1], r.w / 2 + 2) } });
  var _rq = { d: 1e9, r: null, z: 0, t: 0, i: 0 };
  function roadAt(u, v, carOnly) {   /* nearest road segment: {d (from the centre line), r, z (surface), i} — reused object */
    _rq.d = 1e9; _rq.r = null; var L = RH[Math.floor(u / RC) + ':' + Math.floor(v / RC)]; if (!L) return _rq;
    for (var k = 0; k < L.length; k++) {
      var sg = SEG[L[k]], r = RD[sg[0]]; if (carOnly && !r.car) continue; var a = r.p[sg[1]], b = r.p[sg[1] + 1];
      var dx = b[0] - a[0], dy = b[1] - a[1], LL = dx * dx + dy * dy || 1, t = clamp(((u - a[0]) * dx + (v - a[1]) * dy) / LL, 0, 1), d = Math.hypot(u - a[0] - dx * t, v - a[1] - dy * t);
      if (d < _rq.d) { _rq.d = d; _rq.r = r; _rq.t = t; _rq.i = sg[1]; _rq.z = r.z[sg[1]] + (r.z[sg[1] + 1] - r.z[sg[1]]) * t }
    }
    return _rq;
  }
  function resample(p, z, step) {
    var P = [], Z = [];
    for (var i = 0; i < p.length - 1; i++) { var a = p[i], b = p[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step)); for (var k = 0; k < n; k++) { var f = k / n; P.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); Z.push(z[i] + (z[i + 1] - z[i]) * f) } }
    P.push(p[p.length - 1]); Z.push(z[z.length - 1]); return [P, Z];
  }
  function hideNearHouse(u, v) { return Math.hypot(u - HC[0], v - HC[1]) < 62 }   /* the engine draws Nighthawk + the driveway there */
  var rp = [], rc = [], ri = [], bp = [], bi = [], railP = [], railI = [];
  var COL = { car: new T.Color('#5B6066'), route: new T.Color('#55595F'), service: new T.Color('#6E7378'), ped: new T.Color('#9C8476'), foot: new T.Color('#B8B4AE'), bridge: new T.Color('#7A7C80') };
  function surfZ(r, u, v, zz) { return r.br ? zz : Math.max(ground(u, v), r.car ? zz - 0.4 : -1e9) }
  RD.forEach(function (r) {
    var R = resample(r.p, r.z, phone ? 7 : 5), P = R[0], Z = R[1], hw = r.w / 2, c = r.br ? COL.bridge : r.hw === 'pedestrian' ? COL.ped : r.hw === 'footway' ? COL.foot : r.hw === 'service' ? COL.service : COL.car, lift = r.car ? 0.14 : 0.1 + (r.hw === 'footway' ? 0.02 : 0);
    var start = -1, bPrev = -1, bankable = r.car && (r.onRoute || inDT(P[0][0], P[0][1], 60)) && r.hw !== 'service';
    for (var i = 0; i < P.length; i++) {
      var a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) || 1, nx = dv / L, ny = -du / L, u = P[i][0], v = P[i][1];
      var skip = hideNearHouse(u, v);
      if (skip) { start = -1; bPrev = -1; continue }
      var o = rp.length / 3, zL = surfZ(r, u - nx * hw, v - ny * hw, Z[i]) + lift, zR = surfZ(r, u + nx * hw, v + ny * hw, Z[i]) + lift;
      if (r.br) { zL = zR = Z[i] + 0.25 }
      rp.push(u - nx * hw, zL, -(v - ny * hw), u + nx * hw, zR, -(v + ny * hw)); rc.push(c.r, c.g, c.b, c.r, c.g, c.b);
      if (start >= 0) ri.push(o - 2, o, o - 1, o - 1, o, o + 1);
      start = o;
      if (r.br) {   /* bridge: deck edge + rails */
        [-1, 1].forEach(function (sd) { var x = u + nx * hw * sd, y = v + ny * hw * sd, ro = railP.length / 3; railP.push(x, Z[i] + 0.25, -y, x, Z[i] + 1.2, -y); if (i > 0) railI.push(ro - 2, ro, ro - 1, ro - 1, ro, ro + 1) });
      }
      var crossing = bankable && (function () { for (var sd3 = -1; sd3 <= 1; sd3 += 2) { var q = roadAt(u + nx * (hw + 0.9) * sd3, v + ny * (hw + 0.9) * sd3, true); if (q.r && q.r !== r && q.d < q.r.w / 2 + 1.6) return true } return false })();
      if (bankable && !r.br && !crossing) {   /* snowbanks: a low white ridge both sides (the plows), open at crossings */
        var bo = bp.length / 3, h = 0.45 + 0.25 * Math.abs(Math.sin(u * 0.13 + v * 0.07));
        [-1, 1].forEach(function (sd) {
          var x0 = u + nx * (hw + 0.2) * sd, y0 = v + ny * (hw + 0.2) * sd, x1 = u + nx * (hw + 0.9) * sd, y1 = v + ny * (hw + 0.9) * sd, x2 = u + nx * (hw + 1.8) * sd, y2 = v + ny * (hw + 1.8) * sd;
          bp.push(x0, (sd < 0 ? zL : zR) - 0.05, -y0, x1, ground(x1, y1) + h, -y1, x2, ground(x2, y2) - 0.1, -y2);
        });
        if (bPrev >= 0) for (var sd2 = 0; sd2 < 2; sd2++) for (var q = 0; q < 2; q++) { var A0 = bPrev + sd2 * 3 + q, A1 = A0 + 1, B0 = bo + sd2 * 3 + q, B1 = B0 + 1; bi.push(A0, B0, A1, A1, B0, B1) }
        bPrev = bo;
      } else bPrev = -1;
    }
  });
  function geoOf(p, idx, c) { var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); if (c) g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setIndex(idx); g.computeVertexNormals(); return g }
  var roadMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  var roads = new T.Mesh(geoOf(rp, ri, rc), roadMat); roads.userData.nopick = 1; G.add(roads);
  var bankMat;
  var banks = new T.Mesh(geoOf(bp, bi), new T.MeshLambertMaterial({ color: '#F3F6F9', side: T.DoubleSide })); bankMat = banks.material; banks.userData.nopick = 1; G.add(banks);
  if (railP.length) { var rails = new T.Mesh(geoOf(railP, railI), new T.MeshLambertMaterial({ color: '#8A8D91', side: T.DoubleSide })); G.add(rails) }
  /* the Roaring Fork: a dark, half-frozen ribbon */
  var wp = [], wi = [];
  (D.rivers || []).forEach(function (rv) {
    var P = pairs(rv), st = -1;
    for (var i = 0; i < P.length; i++) { var a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) || 1, nx = dv / L * 5, ny = -du / L * 5, u = P[i][0], v = P[i][1];
      var o = wp.length / 3; wp.push(u - nx, ground(u - nx, v - ny) + 0.12, -(v - ny), u + nx, ground(u + nx, v + ny) + 0.12, -(v + ny)); if (st >= 0) wi.push(o - 2, o, o - 1, o - 1, o, o + 1); st = o }
  });
  if (wp.length) { var river = new T.Mesh(geoOf(wp, wi), new T.MeshLambertMaterial({ color: '#3E5566', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); G.add(river) }

  /* ---------- buildings: one merged mesh, window texture, flat roofs downtown, hips on houses ---------- */
  var WOODC = ['#7A5C46', '#8E6E58', '#6F6152', '#A8765A', '#5E5048', '#C9B8A1'], DTR = D.dt; function inDTr(u, v) { return u > DTR[0] && u < DTR[1] && v > DTR[2] && v < DTR[3] }
  var WALLC = ['#EFE9DF', '#E6DCCB', '#D9CBB5', '#C9B8A1', '#B98E6E', '#A8765A', '#E9E4DA', '#D4D0C8', '#8E6E58'];
  var bP = [], bC = [], bU = [], BS = [], BH = {}, BC = 30, FW = 3.2, FH = 3.2, tw = new T.Color(), roofC = new T.Color('#F2F5F8');
  function tri(a, b, c, cl, ua, ub, uc) { bP.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (var k = 0; k < 3; k++) bC.push(cl.r, cl.g, cl.b); bU.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]) }
  var Z0 = [0.02, 0.02];
  D.blds.forEach(function (b, bi2) {
    var ring = pairs(ENC === 2 ? und(b[2], 2) : b[2]), h = b[0], lo = 1e9, hi = -1e9, res = b[4] === 'g' && !inDTr(ring[0][0], ring[0][1]); if (res) h = Math.min(h, 6.5);
    ring.forEach(function (p) { var g = ground(p[0], p[1]); lo = Math.min(lo, g); hi = Math.max(hi, g) });
    /* clockwise/anticlockwise doesn't matter: DoubleSide */
    var base = lo - 0.4, top = Math.max(hi + 2.6, (lo + hi) / 2 + h), wall = tw.set(res ? WOODC[(bi2 * 5 + ring.length) % WOODC.length] : WALLC[(bi2 * 7 + ring.length) % WALLC.length]).clone(), low = wall.clone().multiplyScalar(0.82);
    for (var i = 0; i < ring.length; i++) {
      var a = ring[i], c = ring[(i + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), su = Math.max(1, Math.round(L / FW)), sv = (top - base) / FH;
      tri([a[0], base, -a[1]], [c[0], base, -c[1]], [c[0], top, -c[1]], wall, [0.02, 0], [su, 0], [su, sv]); tri([a[0], base, -a[1]], [c[0], top, -c[1]], [a[0], top, -a[1]], wall, [0.02, 0], [su, sv], [0.02, sv]);
    }
    var cu = 0, cv = 0; ring.forEach(function (p) { cu += p[0]; cv += p[1] }); cu /= ring.length; cv /= ring.length;
    if (b[1]) {   /* pitched (hip to the middle): houses on the hillside */
      var apex = [cu, top + Math.min(4, 1.2 + Math.sqrt(Math.abs(ring.reduce(function (s, p, k) { var q = ring[(k + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)) / 2) * 0.12), -cv], rcol = tw.set('#ECF0F3').clone();
      for (i = 0; i < ring.length; i++) { var p1 = ring[i], p2 = ring[(i + 1) % ring.length]; tri([p1[0], top, -p1[1]], [p2[0], top, -p2[1]], apex, rcol, Z0, Z0, Z0) }
    } else {
      var cont = ring.map(function (p) { return new T.Vector2(p[0], p[1]) }), tris = T.ShapeUtils.triangulateShape(cont, []);
      tris.forEach(function (t3) { var a = ring[t3[0]], b2 = ring[t3[1]], c = ring[t3[2]]; tri([a[0], top, -a[1]], [b2[0], top, -b2[1]], [c[0], top, -c[1]], roofC, Z0, Z0, Z0) });
    }
    var us = ring.map(function (p) { return p[0] }), vs = ring.map(function (p) { return p[1] }), bb = [Math.min.apply(0, us), Math.max.apply(0, us), Math.min.apply(0, vs), Math.max.apply(0, vs)];
    BS.push({ r: ring, b: bb, top: top, name: b[3] });
    for (var x = Math.floor(bb[0] / BC); x <= Math.floor(bb[1] / BC); x++) for (var y = Math.floor(bb[2] / BC); y <= Math.floor(bb[3] / BC); y++) (BH[x + ':' + y] = BH[x + ':' + y] || []).push(BS.length - 1);
  });
  function winTex(lit) {   /* 4 × 4 windows; at night ~40% are lit (same pattern drawn once) */
    var c = document.createElement('canvas'); c.width = c.height = 256; var x = c.getContext('2d'), rr = mulberry(77);
    x.fillStyle = lit ? '#000' : '#fff'; x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
      var on = rr() < 0.42, x0 = i * 64, y0 = j * 64;
      if (lit) { if (on) { x.fillStyle = rr() < 0.5 ? '#FFC978' : '#FFD9A0'; x.fillRect(x0 + 18, y0 + 12, 28, 24) } }
      else { x.fillStyle = '#56616B'; x.fillRect(x0 + 18, y0 + 12, 28, 24); x.fillStyle = '#F2F2F0'; x.fillRect(x0 + 18, y0 + 36, 28, 3) }
    }
    x.fillStyle = lit ? '#000' : '#fff'; x.fillRect(0, 252, 4, 4);   /* roofs sample the corner */
    var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.repeat.set(0.25, 0.25); return t;
  }
  var bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(bP, 3)); bg.setAttribute('color', new T.Float32BufferAttribute(bC, 3)); bg.setAttribute('uv', new T.Float32BufferAttribute(bU, 2)); bg.computeVertexNormals();
  var winD = winTex(false), winN = winTex(true);
  var bldMat = new T.MeshLambertMaterial({ vertexColors: true, map: winD, side: T.DoubleSide, emissive: 0x000000 });
  var blds = new T.Mesh(bg, bldMat); blds.userData.nopick = 1; G.add(blds);
  function inBuilding(u, v, r) {
    var L = BH[Math.floor(u / BC) + ':' + Math.floor(v / BC)]; if (!L) return null;
    for (var i = 0; i < L.length; i++) {
      var s = BS[L[i]]; if (u < s.b[0] - r || u > s.b[1] + r || v < s.b[2] - r || v > s.b[3] + r) continue;
      if (pip(u, v, s.r)) return s;
      for (var k = 0; k < s.r.length; k++) if (segD(u, v, s.r[k], s.r[(k + 1) % s.r.length]) < r) return s;
    }
    return null;
  }

  /* ---------- trees (instanced, one draw call): spruce with snow on it ---------- */
  var TD = i16(D.trees); if (ENC === 2) for (var td = 3; td < TD.length; td += 3) { TD[td] += TD[td - 3]; TD[td + 1] += TD[td - 2] }
  var nT = TD.length / 3, step = phone ? 2 : 1, TH = {}, TC = 20, TL = [];
  var tg = (function () {
    var parts = [[new T.CylinderGeometry(0.12, 0.2, 1, 5), '#5A4636', 0.5, 1], [new T.ConeGeometry(1, 1, 7), '#2F4A3A', 0.45, 2], [new T.ConeGeometry(0.72, 0.8, 7), '#36523F', 0.72, 3], [new T.ConeGeometry(0.42, 0.5, 7), '#E9EFF3', 0.93, 4]];
    var pos = [], col = [], nrm = [], idx = [], cc = new T.Color();
    parts.forEach(function (pt) {
      var g = pt[0]; g.translate(0, pt[2], 0); if (pt[3] === 1) g.scale(1, 0.3, 1); else if (pt[3] === 2) g.scale(1, 0.62, 1); else if (pt[3] === 3) g.scale(1, 0.55, 1); else g.scale(1, 0.5, 1);
      var o = pos.length / 3, pa = g.attributes.position, na = g.attributes.normal; cc.set(pt[1]);
      for (var i = 0; i < pa.count; i++) { pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); nrm.push(na.getX(i), na.getY(i), na.getZ(i)); var sn = pt[3] > 1 && pa.getY(i) > 0 && na.getY(i) > 0.35 ? 0.45 : 0; col.push(cc.r + (0.92 - cc.r) * sn, cc.g + (0.95 - cc.g) * sn, cc.b + (0.97 - cc.b) * sn) }
      for (var k = 0; k < g.index.count; k++) idx.push(g.index.array[k] + o);
    });
    var m = new T.BufferGeometry(); m.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); m.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3)); m.setAttribute('color', new T.Float32BufferAttribute(col, 3)); m.setIndex(idx); return m;
  })();
  var treeMat = new T.MeshLambertMaterial({ vertexColors: true });
  var trees = new T.InstancedMesh(tg, treeMat, Math.ceil(nT / step)), dm = new T.Object3D(), tr = mulberry(9), ti = 0;
  for (var k = 0; k < nT; k += step) {
    var u = TD[k * 3], v = TD[k * 3 + 1], h = TD[k * 3 + 2] / 10, z = ground(u, v);
    if (inNear(u, v) || Math.hypot(u - HC[0], v - HC[1]) < 80) continue;
    if (roadAt(u, v).d < (_rq.r ? _rq.r.w / 2 + 3 : 0)) continue;
    dm.position.set(u, z - 0.2, -v); dm.rotation.set(0, tr() * 6.28, 0); var w = h * (0.26 + tr() * 0.08); dm.scale.set(w, h, w); dm.updateMatrix(); trees.setMatrixAt(ti++, dm.matrix);
    TL.push(u, v); var cx = Math.floor(u / TC), cy = Math.floor(v / TC); (TH[cx + ':' + cy] = TH[cx + ':' + cy] || []).push(TL.length - 2);
  }
  trees.count = ti; trees.instanceMatrix.needsUpdate = true; trees.frustumCulled = false; trees.userData.nopick = 1; G.add(trees);
  function nearTree(u, v, r) {
    var cx = Math.floor(u / TC), cy = Math.floor(v / TC);
    for (var x = cx - 1; x <= cx + 1; x++) for (var y = cy - 1; y <= cy + 1; y++) { var L = TH[x + ':' + y]; if (!L) continue; for (var i = 0; i < L.length; i++) { var du = TL[L[i]] - u, dv = TL[L[i] + 1] - v; if (du * du + dv * dv < r * r) return true } }
    return false;
  }

  /* ---------- street lights: OSM's downtown lamps + a guessed row along the drive every ~45 m ---------- */
  var lamps = (D.lamps || []).map(function (p) { return [p[0], p[1], null] }), accL = 0;
  for (var li = 1; li < routeP.length; li++) {
    var a = routeP[li - 1], b = routeP[li], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (var s2 = (45 - accL) % 45; s2 < L; s2 += 45) { var du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, x = a[0] + du * s2 + dv * 5.6, y = a[1] + dv * s2 - du * 5.6; if (!hideNearHouse(x, y)) lamps.push([x, y, Math.atan2(-dv, du)]) }
    accL = (accL + L) % 45;
  }
  var poleG = new T.CylinderGeometry(0.07, 0.11, 6.5, 5); poleG.translate(0, 3.25, 0);
  var headG = new T.BoxGeometry(0.7, 0.18, 0.32); headG.translate(0.3, 6.45, 0);
  var poleMat = new T.MeshLambertMaterial({ color: '#2E3236' }), headMat = new T.MeshLambertMaterial({ color: '#D8D6D0', emissive: 0x000000 });
  var poles = new T.InstancedMesh(poleG, poleMat, lamps.length), heads = new T.InstancedMesh(headG, headMat, lamps.length), glowP = new Float32Array(lamps.length * 3);
  lamps.forEach(function (p, i) {
    var z = ground(p[0], p[1]); dm.position.set(p[0], z, -p[1]); dm.rotation.set(0, p[2] == null ? (i * 1.7) : p[2], 0); dm.scale.set(1, 1, 1); dm.updateMatrix();
    poles.setMatrixAt(i, dm.matrix); heads.setMatrixAt(i, dm.matrix);
    var ang = dm.rotation.y; glowP[i * 3] = p[0] + Math.cos(ang) * 0.3; glowP[i * 3 + 1] = z + 6.2; glowP[i * 3 + 2] = -p[1] - Math.sin(ang) * 0.3;
  });
  poles.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true; G.add(poles); G.add(heads);
  var glowTex = (function () { var c = document.createElement('canvas'); c.width = c.height = 64; var x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,214,150,1)'); g.addColorStop(0.25, 'rgba(255,190,110,.55)'); g.addColorStop(1, 'rgba(255,170,90,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t })();
  var glg = new T.BufferGeometry(); glg.setAttribute('position', new T.BufferAttribute(glowP, 3));
  var glow = new T.Points(glg, new T.PointsMaterial({ map: glowTex, size: 9, sizeAttenuation: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: true }));
  glow.visible = false; glow.frustumCulled = false; G.add(glow);

  /* ---------- signs: one canvas atlas drawn once, one merged mesh ---------- */
  var SG = D.signs || [], atlas = document.createElement('canvas'); atlas.width = 1024; atlas.height = 1024; var ax = atlas.getContext('2d');
  var cellH = 1024 / 8;
  SG.forEach(function (s, i) {
    var y0 = i * cellH; ax.fillStyle = '#FBFBF8'; ax.fillRect(0, y0, 340, cellH);
    ax.strokeStyle = '#111'; ax.lineWidth = 6; ax.strokeRect(8, y0 + 8, 324, cellH - 16);
    ax.fillStyle = '#111'; ax.textAlign = 'center'; ax.textBaseline = 'middle';
    ax.font = '700 30px system-ui, sans-serif'; ax.fillText(s[3], 170, y0 + 38);
    ax.font = '800 ' + (s[4].length > 3 ? 40 : 58) + 'px system-ui, sans-serif'; ax.fillText(s[4], 170, y0 + 88);
    ax.fillStyle = '#FBFBF8'; ax.fillRect(360, y0 + 18, 664, cellH - 36); ax.strokeStyle = '#111'; ax.lineWidth = 4; ax.strokeRect(366, y0 + 24, 652, cellH - 48);
    ax.fillStyle = '#111'; var fs = 30; ax.font = '600 ' + fs + 'px system-ui, sans-serif'; while (ax.measureText(s[5]).width > 620 && fs > 16) { fs -= 2; ax.font = '600 ' + fs + 'px system-ui, sans-serif' }
    ax.fillText(s[5], 692, y0 + cellH / 2);
  });
  var sTex = new T.CanvasTexture(atlas); sTex.colorSpace = T.SRGBColorSpace; sTex.anisotropy = 4;
  var sp = [], su = [], si = [], postP = [];
  SG.forEach(function (s, i) {
    var u = s[0], v = s[1], hd = s[2] * DEG, z = ground(u, v), fx = -Math.sin(hd), fy = -Math.cos(hd), rx = -fy, ry = fx;   /* faces oncoming traffic */
    function quad(w, h0, h1, off, uA, uB) {
      var o = sp.length / 3, c = [u + rx * off, v + ry * off]; var p = [[c[0] - rx * w / 2, h0], [c[0] + rx * w / 2, h0], [c[0] + rx * w / 2, h1], [c[0] - rx * w / 2, h1]];
      var vv = [c[1] - ry * w / 2, c[1] + ry * w / 2, c[1] + ry * w / 2, c[1] - ry * w / 2];
      for (var k = 0; k < 4; k++) sp.push(p[k][0], z + p[k][1], -vv[k]);
      var t0 = 1 - (i + 1) * cellH / 1024, t1 = 1 - i * cellH / 1024; su.push(uA, t0, uB, t0, uB, t1, uA, t1);
      si.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    quad(1.0, 2.05, 2.05 + 1.0 * cellH / 340, 0, 0, 340 / 1024);
    quad(2.6, 1.15, 1.15 + 2.6 * (cellH - 36) / 664, 0, 360 / 1024, 1);
    postP.push([u, v, z]);
  });
  if (sp.length) {
    var sgeo = new T.BufferGeometry(); sgeo.setAttribute('position', new T.Float32BufferAttribute(sp, 3)); sgeo.setAttribute('uv', new T.Float32BufferAttribute(su, 2)); sgeo.setIndex(si); sgeo.computeVertexNormals();
    var signs = new T.Mesh(sgeo, new T.MeshBasicMaterial({ map: sTex, side: T.DoubleSide })); G.add(signs);
    var spG = new T.CylinderGeometry(0.045, 0.045, 3.2, 5); spG.translate(0, 1.6, 0);
    var sposts = new T.InstancedMesh(spG, poleMat, postP.length); postP.forEach(function (p, i) { dm.position.set(p[0], p[2], -p[1]); dm.rotation.set(0, 0, 0); dm.updateMatrix(); sposts.setMatrixAt(i, dm.matrix) }); sposts.instanceMatrix.needsUpdate = true; G.add(sposts);
  }

  /* ---------- the Silver Queen gondola: towers, cable, moving cabins ---------- */
  var gon = (D.lifts || []).filter(function (l) { return l[1] === 'gondola' })[0], GP = gon ? pairs(gon[2]) : [], GZ = [];
  GP.forEach(function (p, i) { GZ.push(ground(p[0], p[1]) + (i === 0 || i === GP.length - 1 ? 7 : 15)) });
  var gcum = [0]; for (var gi = 1; gi < GP.length; gi++) gcum.push(gcum[gi - 1] + Math.hypot(GP[gi][0] - GP[gi - 1][0], GP[gi][1] - GP[gi - 1][1], GZ[gi] - GZ[gi - 1]));
  var GL = gcum[gcum.length - 1] || 1;
  var _ga = { u: 0, v: 0, z: 0, hd: 0, sl: 0 };
  function gAt(s, side) {   /* point on the cable at distance s from the bottom; side −1 = down line, +1 = up line (3 m apart) */
    s = clamp(s, 0, GL); var i = 1; while (i < gcum.length - 1 && gcum[i] < s) i++;
    var a = GP[i - 1], b = GP[i], f = (s - gcum[i - 1]) / ((gcum[i] - gcum[i - 1]) || 1), du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) || 1;
    var sag = Math.sin(f * Math.PI) * Math.min(6, L * 0.015);
    _ga.u = a[0] + du * f + dv / L * 3 * side; _ga.v = a[1] + dv * f - du / L * 3 * side; _ga.z = GZ[i - 1] + (GZ[i] - GZ[i - 1]) * f - sag; _ga.hd = Math.atan2(du, dv); _ga.sl = Math.atan2(GZ[i] - GZ[i - 1], L);
    return _ga;
  }
  var cabG = null, cabins = null, NCAB = 0;
  if (GP.length) {
    /* towers */
    var twG = new T.CylinderGeometry(0.35, 0.55, 1, 6); twG.translate(0, 0.5, 0);
    var armG = new T.BoxGeometry(8.2, 0.5, 0.6);
    var towers = new T.InstancedMesh(twG, new T.MeshLambertMaterial({ color: '#5D6268' }), GP.length), arms = new T.InstancedMesh(armG, new T.MeshLambertMaterial({ color: '#4A4F55' }), GP.length);
    GP.forEach(function (p, i) {
      var g0 = ground(p[0], p[1]), a = GP[Math.max(0, i - 1)], b = GP[Math.min(GP.length - 1, i + 1)], hd = Math.atan2(b[0] - a[0], b[1] - a[1]);
      dm.position.set(p[0], g0, -p[1]); dm.rotation.set(0, -hd, 0); dm.scale.set(1, GZ[i] - g0 + 0.6, 1); dm.updateMatrix(); towers.setMatrixAt(i, dm.matrix);
      dm.position.set(p[0], GZ[i] + 0.5, -p[1]); dm.scale.set(1, 1, 1); dm.updateMatrix(); arms.setMatrixAt(i, dm.matrix);
    });
    towers.instanceMatrix.needsUpdate = arms.instanceMatrix.needsUpdate = true; G.add(towers); G.add(arms);
    /* cables */
    var cp = []; [-1, 1].forEach(function (sd) { for (var s3 = 0; s3 < GL; s3 += 20) { var A = gAt(s3, sd), au = A.u, av = A.v, az = A.z, B = gAt(Math.min(GL, s3 + 20), sd); cp.push(au, az, -av, B.u, B.z, -B.v) } });
    var cg = new T.BufferGeometry(); cg.setAttribute('position', new T.Float32BufferAttribute(cp, 3)); G.add(new T.LineSegments(cg, new T.LineBasicMaterial({ color: '#2B2E33' })));
    /* stations */
    var stMat = new T.MeshLambertMaterial({ color: '#7A6A5C' }), stRoof = new T.MeshLambertMaterial({ color: '#EEF2F5' });
    [[0, 1], [GP.length - 1, -1]].forEach(function (q) {
      var p = GP[q[0]], nb = GP[q[0] + q[1]], hd = Math.atan2(nb[0] - p[0], nb[1] - p[1]), g0 = ground(p[0], p[1]);
      var st = new T.Mesh(new T.BoxGeometry(12, 7, 22), stMat); st.position.set(p[0], g0 + 3.5, -p[1]); st.rotation.y = -hd; G.add(st);
      var rf = new T.Mesh(new T.BoxGeometry(13, 0.6, 23), stRoof); rf.position.set(p[0], g0 + 7.3, -p[1]); rf.rotation.y = -hd; G.add(rf);
    });
    /* cabins: a box with a window band, hanger on top; ~36 m apart on both lines */
    cabG = (function () {
      var parts = [[new T.BoxGeometry(1.9, 2.0, 2.2), '#30353B', 0, 0], [new T.BoxGeometry(1.94, 0.75, 2.24), '#8FB4C8', 0, 0.25], [new T.CylinderGeometry(0.06, 0.06, 2.8, 4), '#222', 0, 2.4]];
      var pos = [], col = [], nrm = [], idx = [], cc = new T.Color();
      parts.forEach(function (pt) { var g = pt[0]; g.translate(pt[2], pt[3], 0); var o = pos.length / 3, pa = g.attributes.position, na = g.attributes.normal; cc.set(pt[1]); for (var i = 0; i < pa.count; i++) { pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); nrm.push(na.getX(i), na.getY(i), na.getZ(i)); col.push(cc.r, cc.g, cc.b) } for (var k = 0; k < g.index.count; k++) idx.push(g.index.array[k] + o) });
      var m = new T.BufferGeometry(); m.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); m.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3)); m.setAttribute('color', new T.Float32BufferAttribute(col, 3)); m.setIndex(idx); return m;
    })();
    NCAB = Math.floor(GL / 36) * 2;
    cabins = new T.InstancedMesh(cabG, new T.MeshLambertMaterial({ vertexColors: true }), NCAB); cabins.frustumCulled = false; G.add(cabins);
  }
  var cabT = 0;
  function moveCabins(t, skipS) {   /* the loop runs at ~5 m/s; skipS: don't draw a cabin within 3 m of the one you're in */
    if (!cabins) return; var n = NCAB / 2, k = 0;
    for (var side = -1; side <= 1; side += 2) for (var i = 0; i < n; i++) {
      var s = ((i * 36 + t * 5 * (side > 0 ? 1 : -1)) % GL + GL) % GL;
      if (side > 0 && skipS != null && Math.abs(s - skipS) < 3) { dm.position.set(0, -9999, 0); dm.updateMatrix(); cabins.setMatrixAt(k++, dm.matrix); continue }
      var A = gAt(s, side); dm.position.set(A.u, A.z - 3.4, -A.v); dm.rotation.set(0, -A.hd, 0); dm.scale.set(1, 1, 1); dm.updateMatrix(); cabins.setMatrixAt(k++, dm.matrix);
    }
    cabins.instanceMatrix.needsUpdate = true;
  }
  moveCabins(0);

  /* ---------- the runs back down: three real routes (OSM piste:difficulty). Groomed ribbon (corduroy, one mesh for all
     runs, shared stretches drawn once), bamboo poles on the active run only, a trailhead sign per run at the top ---------- */
  var RUNS = (D.runs || []).map(function (r) {
    var P = pairs(r.pts), cum = [0]; for (var i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    var seg = new Int16Array(P.length); (r.segs || []).forEach(function (s, k) { for (var j = s[0]; j < P.length; j++) seg[j] = k });
    return { id: r.id, t: r.t, c: r.c, b: r.b, L: r.L || cum[cum.length - 1], drop: r.drop, pts: P, cum: cum, seg: seg, segs: r.segs || [] };
  });
  if (!RUNS.length && D.run) RUNS.push({ id: 'run', t: 'Down to town', c: 'blue', b: '', pts: pairs(D.run), cum: [0], seg: new Int16Array(1), segs: [] });
  var ACT = 0, RUN = RUNS.length ? RUNS[0].pts : [], runCum = RUNS.length ? RUNS[0].cum : [0], RUNL = RUNS.length ? RUNS[0].L : 1;
  var corT = (function () { var c = document.createElement('canvas'); c.width = 8; c.height = 64; var x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 8, 64); for (var y = 0; y < 64; y += 4) { x.fillStyle = 'rgba(160,180,200,.22)'; x.fillRect(0, y, 8, 1.5) } var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; return t })();
  var gP = [], gU = [], gI = [], covered = {};
  function cov(u, v) { return covered[Math.floor(u / 9) + ':' + Math.floor(v / 9)] }
  RUNS.forEach(function (R) {
    var prev = -1, mark = [];
    for (var i = 0; i < R.pts.length; i++) {
      var q = R.pts[i], a = R.pts[Math.max(0, i - 1)], b = R.pts[Math.min(R.pts.length - 1, i + 1)], du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) || 1, nx = dv / L * 13, ny = -du / L * 13;
      mark.push(q);
      if (cov(q[0], q[1]) || i < 2 || i > R.pts.length - 3) { prev = -1; continue }
      var o = gP.length / 3; gP.push(q[0] + nx, ground(q[0] + nx, q[1] + ny) + 0.06, -(q[1] + ny), q[0] - nx, ground(q[0] - nx, q[1] - ny) + 0.06, -(q[1] - ny));
      gU.push(0, R.cum[i] / 6, 1, R.cum[i] / 6);
      if (prev >= 0) gI.push(prev, prev + 1, o, prev + 1, o + 1, o);
      prev = o;
    }
    mark.forEach(function (q) { covered[Math.floor(q[0] / 9) + ':' + Math.floor(q[1] / 9)] = 1 });
  });
  var groomMat = new T.MeshLambertMaterial({ color: '#F1F5F9', map: corT, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  if (gI.length) { var gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(gP, 3)); gg.setAttribute('uv', new T.Float32BufferAttribute(gU, 2)); gg.setIndex(gI); gg.computeVertexNormals(); var groom = new T.Mesh(gg, groomMat); groom.userData.nopick = 1; G.add(groom) }
  var bpG = new T.CylinderGeometry(0.03, 0.03, 1.6, 4); bpG.translate(0, 0.8, 0);
  var bpMatB = new T.MeshBasicMaterial({ color: '#E2662B' });
  RUNS.forEach(function (R) {
    var poleP = [];
    for (var r3 = 0; r3 < R.pts.length; r3 += 4) {
      var a3 = R.pts[Math.max(0, r3 - 1)], b3 = R.pts[Math.min(R.pts.length - 1, r3 + 1)], du3 = b3[0] - a3[0], dv3 = b3[1] - a3[1], L3 = Math.hypot(du3, dv3) || 1;
      [-1, 1].forEach(function (sd) { var x = R.pts[r3][0] + dv3 / L3 * 16 * sd, y = R.pts[r3][1] - du3 / L3 * 16 * sd; if (!nearTree(x, y, 1)) poleP.push([x, y]) });
    }
    var bp = new T.InstancedMesh(bpG, bpMatB, Math.max(1, poleP.length));
    poleP.forEach(function (p, i) { dm.position.set(p[0], ground(p[0], p[1]), -p[1]); dm.rotation.set(0, 0, 0); dm.scale.set(1, 1, 1); dm.updateMatrix(); bp.setMatrixAt(i, dm.matrix) });
    bp.count = poleP.length; bp.instanceMatrix.needsUpdate = true; bp.visible = false; bp.frustumCulled = false; G.add(bp); R.poles = bp;
  });
  function setRun(i) { ACT = clamp(i | 0, 0, RUNS.length - 1); var R = RUNS[ACT]; RUN = R.pts; runCum = R.cum; RUNL = R.L; RUNS.forEach(function (x, k) { if (x.poles) x.poles.visible = k === ACT }); API_.run = RUN; API_.runL = RUNL; return R }
  var _rp = { s: 0, d: 0, u: 0, v: 0, i: 0 };
  function runProject(u, v, i0, i1) {   /* nearest point on the active run (optionally only between point i0 and i1) */
    var best = 1e9, a0 = Math.max(1, i0 || 1), a1 = Math.min(RUN.length - 1, i1 == null ? RUN.length - 1 : i1);
    for (var i = a0; i <= a1; i++) { var a = RUN[i - 1], b = RUN[i], dx = b[0] - a[0], dy = b[1] - a[1], LL = dx * dx + dy * dy || 1, t = clamp(((u - a[0]) * dx + (v - a[1]) * dy) / LL, 0, 1), d = Math.hypot(u - a[0] - dx * t, v - a[1] - dy * t); if (d < best) { best = d; _rp.s = runCum[i - 1] + t * (runCum[i] - runCum[i - 1]); _rp.u = a[0] + dx * t; _rp.v = a[1] + dy * t; _rp.i = t < 0.5 ? i - 1 : i } }
    _rp.d = best; return _rp;
  }
  function segAt(i) { var R = RUNS[ACT]; if (!R || !R.segs.length) return null; return R.segs[R.seg[clamp(i, 0, R.seg.length - 1)]] }

  /* ---------- labels for places: one canvas atlas, sprites with constant screen size ---------- */
  var PL = D.places || [];
  PL.forEach(function (p) { p.z = ground(p.u, p.v) });

  /* ---------- name signs: on the trip's places (facade boards over the door, from the data), freestanding ones at the
     gondola plaza + the garage, trailhead boards at the top. One 1024² atlas drawn once, one unlit mesh, door glow quads ---------- */
  var SA = document.createElement('canvas'); SA.width = 1024; SA.height = 1024; var sx = SA.getContext('2d'), SC = [], SW = 512, SHc = 96;
  var serif = '"Cormorant Garamond", Georgia, serif', sans = 'Jost, "Helvetica Neue", Arial, sans-serif';
  function cellXY(n) { return [(n % 2) * SW, Math.floor(n / 2) * SHc] }
  function drawSign(kind, a, b, c) {
    var n = SC.length; if (n >= 20) return -1; var xy = cellXY(n), x0 = xy[0], y0 = xy[1]; SC.push(kind);
    if (kind === 'trail') {
      sx.fillStyle = '#FBFBF8'; sx.fillRect(x0, y0, SW, SHc); sx.strokeStyle = '#1b1b1b'; sx.lineWidth = 5; sx.strokeRect(x0 + 4, y0 + 4, SW - 8, SHc - 8);
      sx.fillStyle = c === 'black' ? '#111' : '#1F5FA8';
      if (c === 'black') { sx.beginPath(); sx.moveTo(x0 + 48, y0 + 18); sx.lineTo(x0 + 78, y0 + 48); sx.lineTo(x0 + 48, y0 + 78); sx.lineTo(x0 + 18, y0 + 48); sx.closePath(); sx.fill() } else sx.fillRect(x0 + 22, y0 + 22, 52, 52);
      sx.fillStyle = '#111'; sx.textAlign = 'left'; sx.textBaseline = 'middle'; var fs = 40; sx.font = '700 ' + fs + 'px ' + sans; while (sx.measureText(a).width > SW - 120 && fs > 20) { fs -= 2; sx.font = '700 ' + fs + 'px ' + sans } sx.fillText(a, x0 + 96, y0 + 40);
      sx.font = '500 20px ' + sans; sx.fillStyle = '#444'; sx.fillText(b, x0 + 96, y0 + 74);
    } else if (kind === 'park') {
      sx.fillStyle = '#1F5FA8'; sx.fillRect(x0, y0, SW, SHc); sx.fillStyle = '#fff'; sx.fillRect(x0 + 14, y0 + 12, 72, 72); sx.fillStyle = '#1F5FA8'; sx.font = '800 64px ' + sans; sx.textAlign = 'center'; sx.textBaseline = 'middle'; sx.fillText('P', x0 + 50, y0 + 52);
      sx.fillStyle = '#fff'; sx.textAlign = 'left'; sx.font = '700 34px ' + sans; sx.fillText(a, x0 + 104, y0 + 36); sx.font = '500 22px ' + sans; sx.fillText(b, x0 + 104, y0 + 72);
    } else if (kind === 'glow') {
      var g = sx.createLinearGradient(0, y0, 0, y0 + SHc); g.addColorStop(0, '#FFE3B0'); g.addColorStop(1, '#F2B866'); sx.fillStyle = g; sx.fillRect(x0, y0, SW, SHc);
    } else {
      sx.fillStyle = kind === 'eat' ? '#22392E' : '#2A2622'; sx.fillRect(x0, y0, SW, SHc); sx.strokeStyle = '#C9A05A'; sx.lineWidth = 3; sx.strokeRect(x0 + 6, y0 + 6, SW - 12, SHc - 12);
      sx.fillStyle = '#F3E6C4'; sx.textAlign = 'center'; sx.textBaseline = 'middle'; var f2 = 54; sx.font = '600 ' + f2 + 'px ' + serif; while (sx.measureText(a).width > SW - 40 && f2 > 24) { f2 -= 2; sx.font = '600 ' + f2 + 'px ' + serif }
      if (b) { sx.fillText(a, x0 + SW / 2, y0 + 38); sx.font = '500 19px ' + sans; sx.fillStyle = '#C9B48A'; sx.fillText(b.toUpperCase(), x0 + SW / 2, y0 + 76) } else sx.fillText(a, x0 + SW / 2, y0 + SHc / 2 + 2);
    }
    return n;
  }
  var sgP = [], sgU = [], sgI = [], spost = [];
  function signQuad(n, u, v, z, hd, w, h, two) {   /* board centred at (u, v), bottom at z, facing bearing hd (deg) */
    if (n < 0) return; var r = hd * DEG, fx = Math.sin(r), fy = Math.cos(r), rx = fy, ry = -fx, xy = cellXY(n), u0 = xy[0] / 1024, u1 = (xy[0] + SW) / 1024, t1 = 1 - xy[1] / 1024, t0 = 1 - (xy[1] + SHc) / 1024;
    [1, two ? -1 : 0].forEach(function (sd) {
      if (!sd) return; var o = sgP.length / 3, cu = u + fx * 0.06 * sd, cv = v + fy * 0.06 * sd, L = [cu + rx * w / 2 * sd, cv + ry * w / 2 * sd], Rr = [cu - rx * w / 2 * sd, cv - ry * w / 2 * sd];   /* (rx, ry) is the viewer's left when facing the board */
      sgP.push(L[0], z, -L[1], Rr[0], z, -Rr[1], Rr[0], z + h, -Rr[1], L[0], z + h, -L[1]); sgU.push(u0, t0, u1, t0, u1, t1, u0, t1); sgI.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
  }
  var glowN = -1;
  PL.forEach(function (p) {
    if (p.f) {
      var nm = p.n, sub = ''; if (/Element 47/.test(nm)) { nm = 'Element 47'; sub = 'The Little Nell' } else if (p.k === 'lm') sub = ''; 
      var n = drawSign(p.k === 'eat' ? 'eat' : 'lm', nm, sub), w = Math.min(p.f[3], 4.6), zf = ground(p.f[0], p.f[1]);
      signQuad(n, p.f[0], p.f[1], zf + 3.1, p.f[2], w, w * SHc / SW, false);
      if (glowN < 0) glowN = drawSign('glow'); signQuad(glowN, p.f[0] + Math.sin(p.f[2] * DEG) * 0.04, p.f[1] + Math.cos(p.f[2] * DEG) * 0.04, zf + 0.05, p.f[2], 1.5, 2.35, false);
    }
  });
  var PLAZA = PL.filter(function (p) { return p.id === 'plaza' })[0], GARP = PL.filter(function (p) { return p.id === 'garage' })[0];
  var PARK = routeP.length ? routeP[routeP.length - 1] : (GARP ? [GARP.u, GARP.v] : null), parkHd = 0;
  if (routeP.length > 1) { var pa = routeP[routeP.length - 2]; parkHd = Math.atan2(PARK[0] - pa[0], PARK[1] - pa[1]) / DEG }
  if (PLAZA) { var np = drawSign('lm', 'Gondola Plaza', 'Silver Queen Gondola'), zp = ground(PLAZA.u, PLAZA.v); signQuad(np, PLAZA.u, PLAZA.v, zp + 2.3, 0, 3.6, 3.6 * SHc / SW, true); spost.push([PLAZA.u - 1.6, PLAZA.v, zp, 2.4], [PLAZA.u + 1.6, PLAZA.v, zp, 2.4]) }
  var GSIDE = 90; if (PARK && GARP) { var gh = Math.atan2(GARP.u - PARK[0], GARP.v - PARK[1]) / DEG; GSIDE = (((gh - parkHd) % 360 + 540) % 360 - 180) < 0 ? -90 : 90 }
  if (PARK) { var nq = drawSign('park', 'RIO GRANDE', 'Public parking · stop here'), zq = ground(PARK[0], PARK[1]), sr = (parkHd + GSIDE) * DEG, qu = PARK[0] + Math.sin(sr) * 6.5 + Math.sin(parkHd * DEG) * 7, qv = PARK[1] + Math.cos(sr) * 6.5 + Math.cos(parkHd * DEG) * 7; signQuad(nq, qu, qv, zq + 2.2, parkHd + 180, 3.2, 3.2 * SHc / SW, true); spost.push([qu, qv, zq, 2.3]) }
  RUNS.forEach(function (R, k) {   /* trailheads: a row of boards just below the summit, along each run's first 40 m */
    var i = Math.min(R.pts.length - 1, 5), p = R.pts[i], q = R.pts[Math.min(R.pts.length - 1, i + 2)], hd = Math.atan2(q[0] - p[0], q[1] - p[1]) / DEG;
    var n = drawSign('trail', R.t, R.c === 'black' ? 'Most difficult' : 'More difficult'), r = (hd + 90) * DEG, off = 9 + k * 0.0, su = p[0] + Math.sin(r) * off, sv = p[1] + Math.cos(r) * off, z = ground(su, sv);
    R.sign = [su, sv]; signQuad(n, su, sv, z + 1.5, hd + 180, 2.6, 2.6 * SHc / SW, true); spost.push([su, sv, z, 1.6]);
  });
  var sTex2 = new T.CanvasTexture(SA); sTex2.colorSpace = T.SRGBColorSpace; sTex2.anisotropy = 4;
  if (sgP.length) { var sg2 = new T.BufferGeometry(); sg2.setAttribute('position', new T.Float32BufferAttribute(sgP, 3)); sg2.setAttribute('uv', new T.Float32BufferAttribute(sgU, 2)); sg2.setIndex(sgI); var signs2 = new T.Mesh(sg2, new T.MeshBasicMaterial({ map: sTex2, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); signs2.userData.nopick = 1; G.add(signs2) }
  if (spost.length) { var spG2 = new T.CylinderGeometry(0.05, 0.05, 1, 5); spG2.translate(0, 0.5, 0); var sp2 = new T.InstancedMesh(spG2, poleMat, spost.length); spost.forEach(function (p, i) { dm.position.set(p[0], p[2], -p[1]); dm.rotation.set(0, 0, 0); dm.scale.set(1, p[3], 1); dm.updateMatrix(); sp2.setMatrixAt(i, dm.matrix) }); sp2.instanceMatrix.needsUpdate = true; G.add(sp2) }
  /* the parking bay: a painted blue box on the road where the drive ends */
  if (PARK) { var bay = new T.Mesh(new T.PlaneGeometry(4.2, 7.5), new T.MeshBasicMaterial({ color: '#2C6E9B', transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); bay.rotation.set(-Math.PI / 2, 0, -parkHd * DEG); var rq = roadAt(PARK[0], PARK[1], true); bay.position.set(PARK[0], Math.max(ground(PARK[0], PARK[1]), rq.r ? rq.z : -1e9) + 0.2, -PARK[1]); bay.userData.nopick = 1; G.add(bay) }

  /* ---------- the house from a distance: a proxy box ---------- */
  var proxy = new T.Group(), pm = new T.MeshLambertMaterial({ color: '#EDE4C8' }), prf = new T.MeshLambertMaterial({ color: '#F1F4F6' });
  (o.footprints || []).forEach(function (f) { var m = new T.Mesh(new T.BoxGeometry(f[1] - f[0], f[5] - f[4], f[3] - f[2]), pm); m.position.set((f[0] + f[1]) / 2, (f[4] + f[5]) / 2, -(f[2] + f[3]) / 2); proxy.add(m); var r = new T.Mesh(new T.BoxGeometry(f[1] - f[0] + 1, 0.4, f[3] - f[2] + 1), prf); r.position.set((f[0] + f[1]) / 2, f[5] + 0.2, -(f[2] + f[3]) / 2); proxy.add(r) });
  proxy.visible = false; G.add(proxy);

  /* ---------- map overlay: route, gondola, run ribbons + a you-are-here pin (fog off, drawn on top) ---------- */
  function ribbon(pts, w, color, lift) {
    var p = [], idx = [];
    pts.forEach(function (q, i) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) || 1, nx = dv / L * w / 2, ny = -du / L * w / 2, z = ground(q[0], q[1]) + lift;
      p.push(q[0] + nx, z, -(q[1] + ny), q[0] - nx, z, -(q[1] - ny)); if (i) { var o2 = (i - 1) * 2; idx.push(o2, o2 + 1, o2 + 2, o2 + 1, o2 + 3, o2 + 2) } });
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(idx);
    var m = new T.Mesh(g, new T.MeshBasicMaterial({ color: color, side: T.DoubleSide, fog: false, depthTest: false, transparent: true, opacity: 0.92 })); m.renderOrder = 5; m.visible = false; G.add(m); return m;
  }
  var mapR = [ribbon(routeP, 14, '#C49A4A', 3), ribbon(GP, 12, '#2C6E9B', 20)].concat(RUNS.map(function (R) { return ribbon(R.pts, 12, R.c === 'black' ? '#15181c' : '#1F5FA8', 3) }));
  var pin = new T.Group(), pinM = new T.MeshBasicMaterial({ color: '#C2453A', fog: false, depthTest: false, transparent: true });
  var cone = new T.Mesh(new T.ConeGeometry(1, 3, 12), pinM); cone.rotation.x = Math.PI; cone.position.y = 1.5; pin.add(cone);
  var ball = new T.Mesh(new T.SphereGeometry(1.1, 14, 10), pinM); ball.position.y = 3.6; pin.add(ball); pin.renderOrder = 6; cone.renderOrder = ball.renderOrder = 6;
  pin.visible = false; G.add(pin);

  /* ---------- spray particles (skiing): a fixed pool, no allocation per frame ---------- */
  var NSP = 160, sprP = new Float32Array(NSP * 3), sprV = new Float32Array(NSP * 3), sprL = new Float32Array(NSP), sprN = 0;
  var sprTex = (function () { var c = document.createElement('canvas'); c.width = c.height = 32; var x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new T.CanvasTexture(c) })();
  var sprG = new T.BufferGeometry(); sprG.setAttribute('position', new T.BufferAttribute(sprP, 3)); for (var q2 = 0; q2 < NSP; q2++) sprP[q2 * 3 + 1] = -9999;
  var spray = new T.Points(sprG, new T.PointsMaterial({ map: sprTex, size: 0.55, sizeAttenuation: true, transparent: true, depthWrite: false, color: '#ffffff', opacity: 0.9 }));
  spray.frustumCulled = false; G.add(spray);
  function puff(u, z, v, vu, vz, vv) { var i = sprN++ % NSP; sprP[i * 3] = u; sprP[i * 3 + 1] = z; sprP[i * 3 + 2] = -v; sprV[i * 3] = vu; sprV[i * 3 + 1] = vz; sprV[i * 3 + 2] = -vv; sprL[i] = 0.5 + Math.random() * 0.4 }
  function sprayTick(dt) {
    var any = false;
    for (var i = 0; i < NSP; i++) { if (sprL[i] <= 0) continue; any = true; sprL[i] -= dt; if (sprL[i] <= 0) { sprP[i * 3 + 1] = -9999; continue } sprV[i * 3 + 1] -= 6 * dt; sprP[i * 3] += sprV[i * 3] * dt; sprP[i * 3 + 1] += sprV[i * 3 + 1] * dt; sprP[i * 3 + 2] += sprV[i * 3 + 2] * dt }
    sprG.attributes.position.needsUpdate = true; return any;
  }

  /* ---------- night ---------- */
  var night = null;
  function setNight(n) {
    if (night === n) return; night = n;
    headMat.emissive.set(n ? 0xffcf8a : 0x000000); glow.visible = n;
    bldMat.emissiveMap = n ? winN : null; bldMat.emissive.set(n ? 0xffffff : 0x000000); bldMat.emissiveIntensity = n ? 1 : 0; bldMat.color.set(n ? '#5E6672' : '#ffffff'); bldMat.needsUpdate = true;
    terrMat.color.set(n ? '#9AA7B8' : '#ffffff'); groomMat.color.set(n ? '#9FAEC0' : '#F1F5F9'); roadMat.color.set(n ? '#8C96A3' : '#ffffff'); bankMat.color.set(n ? '#B9C4D0' : '#F3F6F9'); treeMat.color.set(n ? '#8C99A8' : '#ffffff');
  }

  /* ---------- area name for the HUD ---------- */
  function area(u, v) {
    if (Math.hypot(u - HC[0], v - HC[1]) < 70) return null;
    var nb = null, nd = 60; PL.forEach(function (p) { var d = Math.hypot(p.u - u, p.v - v); if (d < nd) { nd = d; nb = p } });
    if (nb && nd < 35) return nb.n;
    if (v < -2280) { var rp = runProject(u, v); if (GP.length && Math.hypot(u - GP[GP.length - 1][0], v - GP[GP.length - 1][1]) < 160) return 'Summit of Aspen Mountain · 11,212 ft'; return rp.d < 40 ? 'Aspen Mountain · on the run' : 'Aspen Mountain · in the trees' }
    var r = roadAt(u, v); if (r.r && r.d < r.r.w / 2 + 6 && r.r.name) return r.r.name;
    if (inDT(u, v)) return 'Downtown Aspen';
    return v > -1300 ? 'Red Mountain' : 'Aspen';
  }

  var API_ = {
    group: G, ground: ground, roadAt: roadAt, inBuilding: inBuilding, nearTree: nearTree, area: area, OFF: OFF, places: PL,
    route: routeP, routeNames: D.routeNames, gside: GSIDE, roads: RD, run: RUN, runL: RUNL, runs: RUNS, setRun: setRun, segAt: segAt, runProject: runProject, park: PARK, parkHd: parkHd,
    gon: GP, gonL: GL, gAt: gAt, moveCabins: moveCabins, proxy: proxy, mapR: mapR, pin: pin, puff: puff, sprayTick: sprayTick, night: setNight,
    inDT: inDT, bounds: [C.u0 + 10, C.u1 - 10, C.v0 + 10, C.v1 - 10],
    stats: { roads: RD.length, buildings: BS.length, trees: ti, lamps: lamps.length, cabins: NCAB, off: OFF },
    dispose: function () { G.traverse(function (x) { if (x.geometry) x.geometry.dispose(); if (x.material) { [x.material].forEach(function (m) { if (m.map) m.map.dispose(); m.dispose() }) } }); winN.dispose(); sTex2.dispose(); corT.dispose(); rec.root.remove(G) }
  };
  setRun(0);
  return API_;
};
})();

/* ================================================================================================================
   AspenOutPlay: the modes (drive, on foot, gondola, ski/board, map), input, camera, HUD. Created by the kit with the
   loaded world X; the kit forwards the engine's hook / post / key / act / area calls here while it's active.
   Look input is the engine's own (drag, mouse look, crosshair, phone drag): we read W.yaw / W.pitch.
   ================================================================================================================ */
(function () {
'use strict';
var DEG = Math.PI / 180;
function clamp(x, a, b) { return x < a ? a : x > b ? b : x }
function wrapA(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a }
var MPH = 2.23694;
window.AspenOutPlay = function (c) {
  var T = c.T, X = c.X, H3 = c.H3, AI = c.AI || {}, car = c.car, ui = c.ui, REDUCE = !!c.REDUCE, COARSE = !!c.COARSE;
  function rec() { return H3._R }
  function say(m, ms) { if (AI.say) AI.say(m, ms); else H3.hint(m) }
  var S = { on: false, mode: null, map: false, t: 0, last: 0, keys: {}, touch: {}, crashT: 0, once: {}, camOff: 0, camOffP: 0, lastWY: null, lastWP: null, lookT: 0, cockpit: false, sky0: null, saved: null, hidden: [], far: false, parkT: 0, honkT: 0 };
  var C = { u: -16, v: 25.9, z: 1.4, h: 0, vu: 0, vv: 0, st: 0, pitch: 0, roll: 0, zf: 1.4 };            /* the Suburban */
  var F = { u: 0, v: 0, z: 0 };                                                                           /* you, on foot */
  var K = { s: 0, start: 0, speed: 26 };                                                                   /* gondola */
  var SK = { u: 0, v: 0, z: 0, vu: 0, vv: 0, hd: 0, st: 0, board: false, crash: 0, t0: 0, t: 0, go: false, ri: 0, run: 0, off: 0, crashes: 0, resp: null, fig: null, lean: 0, done: false };
  var cam = { p: new T.Vector3(), q: new T.Vector3(), init: false }, tv = new T.Vector3(), tq = new T.Vector3();
  var HOME = { u: -16.0, v: 25.9, h: 0 };
  var base = X.gon.length ? X.gon[0] : [363, -2170], top = X.gon.length ? X.gon[X.gon.length - 1] : [261, -6068];
  var GAR = X.places.filter(function (p) { return /Rio Grande/.test(p.n) })[0];

  /* ---------- the cabin you ride in (a frame around the camera) ---------- */
  var cab = new T.Group(), cm = new T.MeshLambertMaterial({ color: '#2C3136' }), cg = new T.MeshLambertMaterial({ color: '#9BB9CB', transparent: true, opacity: 0.12, depthWrite: false });
  [[0, -1.0, 0, 1.9, 0.08, 2.2], [0, 1.0, 0, 1.9, 0.08, 2.2], [0, -0.75, 0.96, 1.9, 0.5, 0.06], [0, -0.75, -0.96, 1.9, 0.5, 0.06], [0.92, -0.75, 0, 0.06, 0.5, 2.2], [-0.92, -0.75, 0, 0.06, 0.5, 2.2], [0, -0.62, 0.72, 1.7, 0.08, 0.38], [0, -0.62, -0.72, 1.7, 0.08, 0.38]].forEach(function (b) { var m = new T.Mesh(new T.BoxGeometry(b[3], b[4], b[5]), cm); m.position.set(b[0], b[1], b[2]); cab.add(m) });
  [[0.92, 0, 0.96], [-0.92, 0, 0.96], [0.92, 0, -0.96], [-0.92, 0, -0.96], [0, 0, 0.98], [0, 0, -0.98]].forEach(function (p) { var m = new T.Mesh(new T.BoxGeometry(0.07, 2, 0.07), cm); m.position.set(p[0], p[1], p[2]); cab.add(m) });
  var gl = new T.Mesh(new T.BoxGeometry(1.86, 1.2, 2.16), cg); gl.position.y = 0.3; cab.add(gl);
  cab.visible = false; X.group.add(cab);

  /* ---------- the skier / rider: a simple figure, jacket in your colour ---------- */
  var JK = { griffin: '#1F4D38', marco: '#2C5E8C', stella: '#9B2D2A', ben: '#C9A227', marcy: '#7A3E6E', jim: '#3D4B57', guest: '#B0863A' };
  function figure(board) {
    var g = new T.Group(), jk = new T.MeshLambertMaterial({ color: JK[(AI.who && AI.who()) || 'guest'] || '#B0863A' }), pn = new T.MeshLambertMaterial({ color: '#23272B' }), sk = new T.MeshLambertMaterial({ color: '#E8D9B0' }), hl = new T.MeshLambertMaterial({ color: '#F2F2EE' });
    var legs = new T.Mesh(new T.BoxGeometry(0.34, 0.75, 0.22), pn); legs.position.y = 0.45; g.add(legs);
    var body = new T.Mesh(new T.BoxGeometry(0.46, 0.62, 0.3), jk); body.position.y = 1.12; g.add(body);
    var head = new T.Mesh(new T.SphereGeometry(0.15, 10, 8), hl); head.position.y = 1.58; g.add(head);
    var gog = new T.Mesh(new T.BoxGeometry(0.22, 0.07, 0.06), new T.MeshLambertMaterial({ color: '#C49A4A' })); gog.position.set(0, 1.58, -0.14); g.add(gog);
    if (board) { var bd = new T.Mesh(new T.BoxGeometry(0.3, 0.04, 1.55), sk); bd.position.y = 0.04; bd.rotation.y = Math.PI / 2; g.add(bd); body.rotation.y = 0.9; legs.rotation.y = 0.9 }
    else { [-0.13, 0.13].forEach(function (x) { var s = new T.Mesh(new T.BoxGeometry(0.09, 0.03, 1.7), sk); s.position.set(x, 0.03, -0.1); g.add(s) }) }
    g.userData.body = body; return g;
  }

  /* ---------- engine record bits we borrow while out ---------- */
  function hideEngine(on) {
    var r = rec(); if (!r) return;
    if (on) {
      if (!S.saved) S.saved = { fog: r.scene.fog, near: r.cam.near, far: r.cam.far, tf: r.terrFar && r.terrFar.visible, mtn: r.mtn && r.mtn.visible };
      if (r.terrFar) r.terrFar.visible = false; if (r.mtn) r.mtn.visible = false; if (r.town) r.town.visible = false;
    } else if (S.saved) {
      var s = S.saved; r.scene.fog = s.fog; r.cam.near = s.near; r.cam.far = s.far; r.cam.updateProjectionMatrix();
      if (r.terrFar) r.terrFar.visible = s.tf !== false; if (r.mtn) r.mtn.visible = s.mtn !== false;
      if (r.sky) r.sky.position.set(0, 0, 0); if (r.stars) r.stars.position.set(0, 0, 0);
      S.saved = null; houseFar(false);
      try { H3.sun(H3._S.sun) } catch (e) { }   /* re-applies the house's own fog, town lights, sky */
    }
  }
  function houseFar(far) {
    var r = rec(); if (!r || far === S.far) return; S.far = far;
    if (far) { S.hidV = []; S.keepN = 0; r.root.children.forEach(function (o) { if (o !== X.group && o !== car && !o.isLight) { S.hidV.push(o.visible); o.visible = false; S.hidden.push(o) } else S.keepN++ }) }
    else { S.hidden.forEach(function (o, i) { o.visible = S.hidV[i] }); S.hidden = []; S.hidV = [] }
    X.proxy.visible = far;
  }
  function isNight() { var s = H3._S || {}; return s.sun === 'night' || (s.sun == null && document.body.classList.contains('dark')) }
  var fogD = null, fogN = null, fogM = null;
  function setFog() {
    var r = rec(), n = isNight(); fogD = fogD || new T.Fog('#d6e1e8', 1500, 11000); fogN = fogN || new T.Fog('#0b1626', 900, 8000);
    fogM = fogM || new T.Fog('#d6e1e8', 1e6, 2e6); var f = S.map ? fogM : n ? fogN : fogD; if (r.scene.fog !== f) r.scene.fog = f; X.night(n); if (r.town) r.town.visible = false; if (r.terrFar) r.terrFar.visible = false; if (r.mtn) r.mtn.visible = false;
    if (car.userData.lights) car.userData.lights(n);
  }

  /* ---------- HUD (inside the stage) ---------- */
  ui.innerHTML = '<div class="ao-top"><b><i class="ao-dif" hidden></i><span class="ao-where"></span></b><span class="ao-sub"></span></div><div class="ao-speed" hidden><b>0</b><small>mph</small></div>' +
    '<div class="ao-lbls" aria-hidden="true"></div>' +
    '<div class="ao-bar"></div>' +
    '<div class="ao-pads" aria-hidden="true"><div class="ao-padl"><button type="button" class="ao-pad" data-p="left">◀</button><button type="button" class="ao-pad" data-p="right">▶</button></div>' +
    '<div class="ao-padr"><button type="button" class="ao-pad ao-brk" data-p="brake"><span>Brake</span></button><button type="button" class="ao-pad ao-gas" data-p="gas"><span>Gas</span></button></div></div>';
  var elWhere = ui.querySelector('.ao-where'), elDif = ui.querySelector('.ao-dif'), elSub = ui.querySelector('.ao-sub'), elSpd = ui.querySelector('.ao-speed'), elSpdB = elSpd.querySelector('b'), elBar = ui.querySelector('.ao-bar'), elL = ui.querySelector('.ao-lbls'), elPads = ui.querySelector('.ao-pads');
  var LB = X.places.map(function (p) { var s = document.createElement('span'); s.className = 'ao-l ' + (p.k || ''); s.innerHTML = '<b>' + esc(p.n) + '</b>' + (p.x ? '<small>' + esc(p.x) + '</small>' : ''); s.dataset.n = p.n; elL.appendChild(s); return { p: p, el: s, w: 0 } });
  var youEl = document.createElement('span'); youEl.className = 'ao-l you'; youEl.innerHTML = '<b>You</b>'; elL.appendChild(youEl);
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] }) }
  var BARS = {
    drive: [['home', 'Back to the house', 'B'], ['out', 'Get out', 'E'], ['cam', 'Camera', 'C'], ['honk', 'Honk', 'H'], ['map', 'Map', 'M']],
    foot: [['home', 'Back to the house', 'B'], ['dtw', 'Downtowner', ''], ['car', 'Back to the car', ''], ['map', 'Map', 'M']],
    ride: [['home', 'Back to the house', 'B'], ['hop', 'Hop out', 'E'], ['map', 'Map', 'M']],
    gondola: [['home', 'Back to the house', 'B'], ['skip', 'Skip to the top', ''], ['map', 'Map', 'M']],
    ski: [['home', 'Back to the house', 'B'], ['again', 'Restart run', 'R'], ['runs', 'Runs', ''], ['stop', 'Stop', ''], ['map', 'Map', 'M']],
    map: [['home', 'Back to the house', 'B'], ['map', 'Close map', 'M']]
  };
  function paintBar() {
    var k = S.map ? 'map' : S.mode, L = BARS[k] || [];
    S.inDT = X.inDT(F.u, F.v, 150); elBar.innerHTML = L.filter(function (b) { return !(b[0] === 'car' && !carNear(9999)) && !(b[0] === 'dtw' && !S.inDT) }).map(function (b) { return '<button type="button" class="ao-b' + (b[0] === 'home' ? ' x' : '') + '" data-ao="' + b[0] + '">' + esc(b[1]) + (b[2] && !COARSE ? ' <kbd>' + b[2] + '</kbd>' : '') + '</button>' }).join('');
    ui.className = 'ao-ui m-' + (S.map ? 'map' : S.mode); S.hudT = 0;
    var w = H3.wrap; if (w) { w.classList.toggle('ao-drive', (S.mode === 'drive' || S.mode === 'ride') && !S.map); w.classList.toggle('ao-ski', S.mode === 'ski' && !S.map); w.classList.toggle('ao-gon', S.mode === 'gondola' && !S.map); w.classList.toggle('ao-map', !!S.map) }
    elSpd.hidden = !(S.mode === 'drive' || S.mode === 'ski' || S.mode === 'ride') || S.map;
  }
  elBar.addEventListener('click', function (e) {
    var b = e.target.closest('[data-ao]'); if (!b) return; e.stopPropagation(); var k = b.dataset.ao;
    if (k === 'out') getOut(); else if (k === 'cam') { S.cockpit = !S.cockpit; cam.init = false; if (car.userData.cockpit) car.userData.cockpit(S.cockpit) } else if (k === 'honk') honk();
    else if (k === 'map') toggleMap(); else if (k === 'home') c.exit(); else if (k === 'dtw') callDowntowner(); else if (k === 'hop') hopOut(); else if (k === 'car') { if (carNear(25)) getIn(); else walkToCar() }
    else if (k === 'skip') { K.s = X.gonL - 1 } else if (k === 'again') startSki(SK.board, SK.run); else if (k === 'runs') { arriveTop(); chooseRun() } else if (k === 'stop') toFoot(SK.u, SK.v, SK.hd / DEG);
    H3.req();
  });
  /* touch pedals: hold */
  [].forEach.call(ui.querySelectorAll('.ao-pad'), function (b) {
    function on(e) { e.preventDefault(); e.stopPropagation(); S.touch[b.dataset.p] = 1; b.classList.add('on'); try { b.setPointerCapture(e.pointerId) } catch (x) { } H3.req() }
    function off(e) { delete S.touch[b.dataset.p]; b.classList.remove('on'); H3.req() }
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', function (e) { e.preventDefault() });
  });
  /* map: tap a place label to go there (on foot) */
  elL.addEventListener('click', function (e) {
    var s = e.target.closest('.ao-l'); if (!s || !S.map || !s.dataset.n) return; e.stopPropagation();
    var p = X.places.filter(function (q) { return q.n === s.dataset.n })[0]; if (!p) return;
    toggleMap(); var sp = freeSpot(p.u, p.v); toFoot(sp[0], sp[1], 180); say(p.n + (p.x ? ' · ' + p.x : ''), 2600);
  });

  /* ---------- helpers ---------- */
  function freeSpot(u, v) { for (var r = 0; r < 60; r += 3) for (var a = 0; a < 6.28; a += 0.5) { var x = u + Math.cos(a) * r, y = v + Math.sin(a) * r; if (!X.inBuilding(x, y, 0.6) && !X.nearTree(x, y, 1.2)) return [x, y] } return [u, v] }
  function carNear(d) { var du = F.u - C.u, dv = F.v - C.v; return du * du + dv * dv < d * d }
  function nearHome() { return Math.hypot(C.u - HOME.u, C.v - HOME.v) < 4 }
  function inp() {
    var k = S.keys, t = S.touch, W = rec() && rec().walk, j = W && W.joy;
    var up = (k.w || k.arrowup || t.gas) ? 1 : 0, dn = (k.s || k.arrowdown || t.brake) ? 1 : 0, st = ((k.d || k.arrowright || t.right) ? 1 : 0) - ((k.a || k.arrowleft || t.left) ? 1 : 0);
    return { up: up, dn: dn, st: st, hb: !!k[' '], shift: !!k.shift, jx: j ? j.x : 0, jy: j ? j.y : 0 };
  }
  function honk() {
    var now = performance.now(); if (now - S.honkT < 600) return; S.honkT = now;
    if (AI.soundOn && AI.soundOn()) { try { var ac = honk.ac || (honk.ac = new (window.AudioContext || window.webkitAudioContext)()); if (ac.state === 'suspended') ac.resume(); var t0 = ac.currentTime; [349, 440].forEach(function (f) { var o = ac.createOscillator(), g = ac.createGain(), fl = ac.createBiquadFilter(); o.type = 'square'; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = 1400; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.08, t0 + 0.02); g.gain.setValueAtTime(0.08, t0 + 0.34); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42); o.connect(fl); fl.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + 0.45) }) } catch (e) { } }
    var L = X.inDT(C.u, C.v) ? ['Honk. Somebody in a very expensive parka turns around.', 'Honk. A dog in a sweater is unimpressed.', 'Honk. Aspen honks back, silently, with a look.'] : C.v > -1300 ? ['Honk. An elk, probably, hears it.', 'Honk. The neighbours pay a lot for that quiet.', 'Honk. Red Mountain absorbs it.'] : ['Honk.', 'Honk. Nothing happens.'];
    say(L[(S.hk = (S.hk || 0) + 1) % L.length], 2000); AI.quest && AI.quest.done && AI.quest.done('ao_town', 'honk');
  }
  function onceSay(k, m, ms) { if (S.once[k]) return; S.once[k] = 1; say(m, ms || 2600) }

  /* ---------- modes ---------- */
  function enterOut() {
    var r = rec(); if (!r) return false;
    if (!r.walk) { H3.walk(0); r = rec() } if (!r || !r.walk) return false;
    S.on = true; hideEngine(true); setFog(); r.noTap = 1; ui.hidden = false; H3.wrap.classList.add('ao-on');
    var W = r.walk; W.mode = 'free'; W.keys = {}; W.target = null; S.lastWY = W.yaw; S.lastWP = W.pitch;
    H3.bounds([-60, 50, -20, 60]);
    return true;
  }
  function setNear(n) { var r = rec(); if (r && r.cam.near !== n) { r.cam.near = n; r.cam.far = 16000; r.cam.updateProjectionMatrix() } }
  function startDrive() {
    if (!enterOut()) return; S.mode = 'drive'; S.map = false; cam.init = false; S.cockpit = false; car.visible = true; if (car.userData.cockpit) car.userData.cockpit(false);
    C.vu = C.vv = 0; C.st = 0; rec().actOff = true; setNear(0.4); paintBar(); S.once = {}; S.driveT0 = performance.now();
    say(COARSE ? 'Gas, brake and ◀ ▶ to steer. Drag to look around.' : 'W/S or ↑/↓ gas and brake, A/D or ←/→ steer, Space handbrake, H honk, C camera, E get out.', 4200);
    AI.quest && AI.quest.done && AI.quest.done('ao_town', 'in');
    H3.req();
  }
  function toFoot(u, v, yawDeg) {
    if (!S.on && !enterOut()) return;
    if (car.userData.cockpit) car.userData.cockpit(false); S.cockpit = false;
    S.mode = 'foot'; S.map = false; F.u = u; F.v = v; F.z = X.ground(u, v); cam.init = false; var r = rec(); r.actOff = false;
    if (SK.fig) SK.fig.visible = false; cab.visible = false; dwCar.visible = false;
    if (yawDeg != null) r.walk.yaw = yawDeg; r.walk.pitch = 0; S.lastWY = r.walk.yaw; S.lastWP = r.walk.pitch;
    setNear(0.15); paintBar(); H3.req();
  }
  function getIn() { if (S.mode === 'foot' && !carNear(6)) return; startDrive() }
  function getOut() {
    var sp = Math.hypot(C.vu, C.vv); if (sp > 1.5) { say('Stop first. It\'s a 6,000 lb truck.'); return }
    if (nearHome()) { c.exit(true); return }   /* back in the driveway: straight into the house walk */
    var fx = Math.sin(C.h), fy = Math.cos(C.h), lx = -fy, ly = fx, u = C.u + (-Math.cos(C.h)) * 1.9, v = C.v + Math.sin(C.h) * 1.9;   /* driver side = left */
    var s = freeSpot(u, v); C.vu = C.vv = 0; toFoot(s[0], s[1], C.h / DEG);
    if (X.inDT(C.u, C.v) && !(X.park && Math.hypot(C.u - X.park[0], C.v - X.park[1]) < 30) && !(GAR && Math.hypot(C.u - GAR.u, C.v - GAR.v) < 45) && AI.bag && !AI.bag.has('ao_ticket')) {
      setTimeout(function () { AI.bag.add('ao_ticket', { name: 'Parking ticket', icon: '$', note: 'City of Aspen. Downtown street parking is paid. The garage is on Rio Grande Place.' }) }, 2200);
    }
  }
  function walkToCar() { say('The Suburban is parked ' + Math.round(Math.hypot(C.u - F.u, C.v - F.v)) + ' m away. Use the map to jump back.', 2400) }
  function startGondola() {
    if (!S.on && !enterOut()) return; S.mode = 'gondola'; S.map = false; K.s = 0; K.start = performance.now(); cab.visible = true; cam.init = false;
    var r = rec(); r.actOff = true; r.walk.yaw = 175 + 180; r.walk.pitch = -10; S.lastWY = r.walk.yaw; setNear(0.15); paintBar();
    say('The real ride is about 14 minutes. This one is faster. Look back at town.', 3600);
    AI.quest && AI.quest.done && AI.quest.done('ao_ajax', 'board'); S.rode = true;
    H3.req();
  }
  function arriveTop() {
    cab.visible = false; var a = X.gon[X.gon.length - 1], b = X.gon[X.gon.length - 2], hd = Math.atan2(a[0] - b[0], a[1] - b[1]);
    var i0 = 0; while (i0 < X.run.length - 4 && (X.inBuilding(X.run[i0][0], X.run[i0][1], 6) || X.nearTree(X.run[i0][0], X.run[i0][1], 2))) i0++;
    var p0 = X.run.length ? X.run[i0] : [a[0] + Math.sin(hd) * 22, a[1] + Math.cos(hd) * 22], s = freeSpot(p0[0], p0[1]); toFoot(s[0], s[1], Math.atan2(base[0] - s[0], base[1] - s[1]) / DEG);
    if (S.rode) AI.quest && AI.quest.done && AI.quest.done('ao_ajax', 'top');
    say('11,212 ft. Town is down there, 3,267 vertical feet away.', 3400);
  }
  function startSki(board, ri) {
    if (!S.on && !enterOut()) return;
    if (ri != null) SK.run = ri | 0; var R = X.setRun(SK.run);
    S.mode = 'ski'; S.map = false; SK.board = !!board; S.board = SK.board; SK.crash = 0; SK.done = false; SK.vu = SK.vv = 0; SK.st = 0; SK.t = 0; SK.go = false; SK.ri = 0; SK.off = 0; SK.crashes = 0; SK.resp = null; S.offWarn = false; cam.init = false;
    var i0 = 0; while (i0 < X.run.length - 4 && (X.inBuilding(X.run[i0][0], X.run[i0][1], 4) || X.nearTree(X.run[i0][0], X.run[i0][1], 2))) i0++; var p0 = X.run[i0], p1 = X.run[i0 + 3] || X.run[i0 + 1]; SK.u = p0[0]; SK.v = p0[1]; SK.ri = i0; SK.hd = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]); SK.z = X.ground(SK.u, SK.v); SK.t0 = performance.now();
    if (SK.fig) X.group.remove(SK.fig); SK.fig = figure(SK.board); X.group.add(SK.fig); SK.fig.visible = true;
    var r = rec(); r.actOff = true; r.walk.pitch = -12; setNear(0.3); paintBar();
    var b = best(R.id);
    say(R.t + (R.c === 'black' ? ' · black' : ' · blue') + (b ? ' · best ' + fmtT(b) : '') + '. ' + (COARSE ? '◀ ▶ carve, Slow brakes, Tuck goes.' : 'A/D carve, S slows, W tucks. Clock starts when you move.'), 4200);
    H3.req();
  }
  function fmtT(t) { var m = Math.floor(t / 60), s = t - m * 60; return m + ':' + ('0' + s.toFixed(1)).slice(-4) }
  var BK = 'aspenRunBest_v1';
  function bestAll() { try { return JSON.parse(localStorage.getItem(BK)) || {} } catch (e) { return {} } }
  function best(id) { var w = (AI.who && AI.who()) || 'guest', a = bestAll(); return a[w] && a[w][id] || 0 }
  function setBest(id, t) { var w = (AI.who && AI.who()) || 'guest', a = bestAll(); a[w] = a[w] || {}; a[w][id] = +t.toFixed(1); try { localStorage.setItem(BK, JSON.stringify(a)) } catch (e) { } }
  function chooseRun() {
    if (!AI.panel) { startSki(S.board, SK.run); return }
    var R = X.runs, sw = function (c) { return c === 'black' ? '#15181c' : '#1F5FA8' };
    AI.panel.open('ao-ski', {
      title: 'Down Aspen Mountain', line: 'Three real runs, all ending at the gondola plaza. Ajax has no greens.',
      body: function () { return '<div class="ao-runs">' + R.map(function (r) { var b = best(r.id); return '<div class="ao-rl"><i class="ao-dif ' + r.c + '"></i><div><b>' + esc(r.t) + '</b><span>' + esc(r.b) + ' ' + (r.L / 1609).toFixed(1) + ' mi · ' + Math.round(r.drop * 3.281).toLocaleString() + ' vert ft' + (b ? ' · your best ' + fmtT(b) : '') + '</span></div></div>' }).join('') + '</div>' },
      chips: function () { return R.map(function (r, i) { return { k: 'r' + i, label: r.t, sw: sw(r.c), pri: i === 0 } }).concat([{ k: 'gear', label: S.board ? 'On a snowboard' : 'On skis', on: !!S.board }, { k: 'down', label: 'Ride the gondola down' }]) },
      pick: function (k) {
        if (k === 'gear') { S.board = !S.board; AI.panel.paint(); return }
        AI.panel.close(true);
        if (k === 'down') { var s = freeSpot(base[0] - 8, base[1] + 30); toFoot(s[0], s[1], 180); say('Rode it down. No shame in that. Some shame.', 2400); return }
        startSki(S.board, +k.slice(1));
      },
      near: function () { return S.on && S.mode === 'foot' && Math.hypot(F.u - top[0], F.v - top[1]) < 140 }
    });
  }
  function toggleMap() {
    S.map = !S.map; cam.init = false; if (S.map) houseFar(true); X.mapR.forEach(function (m) { m.visible = S.map }); X.pin.visible = S.map;
    setFog(); paintBar(); H3.req();
  }

  /* ---------- per frame ---------- */
  function step(dt, now) {
    var W = rec().walk, I = inp(), more = false;
    /* look offsets from the engine's drag/mouse look */
    var dY = W.yaw - (S.lastWY == null ? W.yaw : S.lastWY), dP = W.pitch - (S.lastWP == null ? W.pitch : S.lastWP); S.lastWY = W.yaw; S.lastWP = W.pitch;
    if (dY || dP) S.lookT = now;
    if (S.mode === 'drive') {
      S.camOff += dY * DEG; S.camOffP = clamp(S.camOffP + dP * DEG, -0.6, 0.5);
      if (now - S.lookT > 1400) { S.camOff *= Math.exp(-dt * 2.5); S.camOffP *= Math.exp(-dt * 2.5) }
      more = drive(dt, I, now) || Math.abs(S.camOff) > 0.002;
    } else if (S.mode === 'foot') more = foot(dt, I, W, now);
    else if (S.mode === 'ride') { more = ride(dt); elSpdB.textContent = S.mode === 'ride' ? Math.round(Math.min(11, 2 + DW.s * 0.6, 1.5 + (DW.L - DW.s) * 0.5) * MPH) : '0' }
    else if (S.mode === 'gondola') { K.s = Math.min(X.gonL, K.s + K.speed * dt); X.moveCabins(K.s / 5, K.s); if (K.s >= X.gonL - 0.5) arriveTop(); houseFar(true); more = true }
    else if (S.mode === 'ski') { S.camOff += dY * DEG; if (now - S.lookT > 1200) S.camOff *= Math.exp(-dt * 2.5); more = ski(dt, I, now) }
    /* the rest of the gondola loop keeps running while you're anywhere near it */
    if (S.mode !== 'gondola' && !REDUCE) { var pu = S.mode === 'drive' ? C.u : S.mode === 'ski' ? SK.u : F.u, pv = S.mode === 'drive' ? C.v : S.mode === 'ski' ? SK.v : F.v; if (pv < -1900 && Math.abs(pu - 300) < 900) { X.moveCabins(now / 1000, null); more = true } }
    if (X.sprayTick(dt)) more = true;
    /* keep the engine's walker parked where it can't wander into the house */
    W.u = 45; W.v = 55; W.target = null;
    return more;
  }

  /* the Suburban: arcade, rear slides on snow */
  var crashL = ['That was a building. Jim will hear about it.', 'Building: fine. Bumper: we\'ll see.', 'You hit Aspen. Aspen won.'], treeL = ['Tree. The tree is fine.', 'That spruce was here first.'];
  function surface(u, v) {
    var r = X.roadAt(u, v, true), on = r.r && r.d < r.r.w / 2 + 0.6, z = X.ground(u, v);
    if (on && r.r.br) z = Math.max(z, r.z + 0.25); else if (on) z = Math.max(z, r.z - 0.3) + 0.14;
    return { on: !!on, z: z, br: on && r.r.br };
  }
  function carHit(u, v, h) {
    var fx = Math.sin(h), fy = Math.cos(h), rx = Math.cos(h), ry = -Math.sin(h), P = [[2.7, 0.95], [2.7, -0.95], [-2.75, 0.95], [-2.75, -0.95], [0, 1.0], [0, -1.0]];
    for (var i = 0; i < P.length; i++) { var x = u + fx * P[i][0] + rx * P[i][1], y = v + fy * P[i][0] + ry * P[i][1]; var b = X.inBuilding(x, y, 0.15); if (b) return 'b'; if (i < 4 && X.nearTree(x, y, 0.8)) return 't'; if (c.houseHit && c.houseHit(x, y)) return 'h' }
    var B = X.bounds; if (u < B[0] || u > B[1] || v < B[2] || v > B[3]) return 'x';
    return null;
  }
  function drive(dt, I, now) {
    var n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, moving = false;   /* substeps ≤ 1/120 s: same distance per second at 15 or 60 fps */
    C.st += (I.st - C.st) * (1 - Math.exp(-dt * (I.st ? 4 : 6)));
    for (var k = 0; k < n; k++) {
      var sf = surface(C.u, C.v), fx = Math.sin(C.h), fy = Math.cos(C.h), rx = Math.cos(C.h), ry = -Math.sin(C.h);
      var vf = C.vu * fx + C.vv * fy, vs = C.vu * rx + C.vv * ry, spd = Math.abs(vf);
      var grip = (sf.on ? 5.2 : 2.0) * (I.hb ? 0.22 : 1), roll = sf.on ? 0.25 : 1.6, vmax = sf.on ? 36 : 13;
      var zf = X.ground(C.u + fx * 1.7, C.v + fy * 1.7), zb = X.ground(C.u - fx * 1.7, C.v - fy * 1.7); if (sf.on) { zf = surface(C.u + fx * 1.7, C.v + fy * 1.7).z; zb = surface(C.u - fx * 1.7, C.v - fy * 1.7).z }
      var gs = -9.81 * Math.sin(Math.atan2(zf - zb, 3.4)) * 0.85;   /* gravity along the hill */
      var a = gs;
      if (I.up) a += vf < -0.3 ? 7 : 5.2 * (1 - clamp(vf / vmax, 0, 1));
      if (I.dn) { if (vf > 0.4) a -= sf.on ? 8.5 : 5; else a -= 3.2 * (1 - clamp(-vf / 7, 0, 1)) }
      if (I.hb && Math.abs(vf) > 0.2) a -= Math.sign(vf) * 3;
      var drag = roll + 0.0011 * vf * vf;
      if (Math.abs(vf) < drag * h && !I.up && !I.dn && Math.abs(gs) < roll) vf = 0; else vf += (a - Math.sign(vf) * drag) * h;
      vs *= Math.exp(-grip * h);
      var sa = C.st * 0.58 / (1 + Math.pow(Math.abs(vf) / 17, 2));
      C.h += vf / 3.4 * Math.tan(sa) * h * (I.hb ? 1.35 : 1);
      fx = Math.sin(C.h); fy = Math.cos(C.h); rx = Math.cos(C.h); ry = -Math.sin(C.h);
      C.vu = fx * vf + rx * vs; C.vv = fy * vf + ry * vs;
      var nu = C.u + C.vu * h, nv = C.v + C.vv * h, hit = carHit(nu, nv, C.h);
      if (hit) {
        var sp0 = Math.hypot(C.vu, C.vv); C.vu *= -0.25; C.vv *= -0.25;
        if (sp0 > 2.5 && now - S.crashT > 2500) { S.crashT = now; say(hit === 't' ? treeL[(S.ci = (S.ci || 0) + 1) % treeL.length] : hit === 'x' ? 'That\'s the edge of the map. Turn around.' : hit === 'h' ? 'That\'s the house. The deposit says no.' : crashL[(S.ci = (S.ci || 0) + 1) % crashL.length], 2200); if (AI.snd) AI.snd('plop') }
        break;
      }
      C.u = nu; C.v = nv;
      if (Math.abs(vs) > 2.6 && Math.abs(vf) > 6) onceSay('slide', 'Sliding. That\'s the snow, not you. Mostly.');
    }
    var sf2 = surface(C.u, C.v), fx2 = Math.sin(C.h), fy2 = Math.cos(C.h), rx2 = Math.cos(C.h), ry2 = -Math.sin(C.h);
    var zF = surface(C.u + fx2 * 1.7, C.v + fy2 * 1.7).z, zB = surface(C.u - fx2 * 1.7, C.v - fy2 * 1.7).z, zL = surface(C.u - rx2 * 0.85, C.v - ry2 * 0.85).z, zR = surface(C.u + rx2 * 0.85, C.v + ry2 * 0.85).z;
    if (Math.hypot(C.u - HOME.u, C.v - HOME.v) < 70) { var tz = H3.terrainZ; zF = Math.max(zF, tz(C.u + fx2 * 1.7, C.v + fy2 * 1.7)); zB = Math.max(zB, tz(C.u - fx2 * 1.7, C.v - fy2 * 1.7)); zL = Math.max(zL, tz(C.u - rx2 * 0.85, C.v - ry2 * 0.85)); zR = Math.max(zR, tz(C.u + rx2 * 0.85, C.v + ry2 * 0.85)) }
    var zt = (zF + zB + zL + zR) / 4; C.z += (zt - C.z) * (1 - Math.exp(-dt * 14)); C.pitch = Math.atan2(zF - zB, 3.4); C.roll = Math.atan2(zR - zL, 1.7);
    placeCar();
    var spd = Math.hypot(C.vu, C.vv), mph = spd * MPH;
    elSpdB.textContent = Math.round(mph);
    /* jokes + quests */
    if (C.v > -1300 && C.v < 60 && mph > 27) { S.fastT = (S.fastT || 0) + dt; if (S.fastT > 2.5) onceSay('lim25', 'The sign said 25. The sign meant it.') } else S.fastT = 0;
    if (X.inDT(C.u, C.v) && mph > 19) onceSay('lim15', 'Downtown is 15. Pedestrians here have lawyers.');
    if (C.v < -1150) AI.quest && AI.quest.done && AI.quest.done('ao_town', 'down');
    if (X.park && spd < 0.8 && Math.hypot(C.u - X.park[0], C.v - X.park[1]) < 9) { S.parkT += dt; if (S.parkT > 0.9) { parkGarage(); return true } } else S.parkT = 0;
    moving = spd > 0.02 || Math.abs(zt - C.z) > 0.01 || I.up || I.dn || I.st || S.parkT > 0;
    houseFar(Math.hypot(C.u - HOME.u, C.v - HOME.v) > 260);
    return moving;
  }
  function placeCar() { car.position.set(C.u, C.z, -C.v); car.rotation.set(0, 0, 0); car.rotateY(-C.h); car.rotateX(C.pitch); car.rotateZ(-C.roll); var wsp = Math.hypot(C.vu, C.vv); if (car.userData.spin) car.userData.spin(wsp, C.st) }

  function foot(dt, I, W, now) {
    var f = I.up - I.dn + (-I.jy), s = (S.keys.d ? 1 : 0) - (S.keys.a ? 1 : 0), tn = ((S.keys.arrowright || S.keys.e2) ? 1 : 0) - (S.keys.arrowleft ? 1 : 0);
    if (tn) { W.yaw += tn * 95 * dt; S.lastWY = W.yaw }
    var moving = !!(f || s || tn), sp = (I.shift ? 4.5 : 1.8) * dt;
    if (f || s) {
      var y = W.yaw * DEG, du = (Math.sin(y) * f + Math.cos(y) * s) * sp, dv = (Math.cos(y) * f - Math.sin(y) * s) * sp, nu = F.u + du, nv = F.v + dv;
      var ok = !X.inBuilding(nu, nv, 0.3) && !X.nearTree(nu, nv, 0.5) && !(carNear(3.2) && Math.hypot(nu - C.u, nv - C.v) < Math.hypot(F.u - C.u, F.v - C.v) && Math.hypot(nu - C.u, nv - C.v) < 2.4);
      var B = X.bounds; if (nu < B[0] || nu > B[1] || nv < B[2] || nv > B[3]) ok = false;
      if (Math.hypot(nu - HOME.u, nv - HOME.v) < 20) { c.exit(true); return false }   /* walked back to the driveway: hand over to the house walk */
      if (ok) { F.u = nu; F.v = nv } else if (!X.inBuilding(nu, F.v, 0.3) && !X.nearTree(nu, F.v, 0.5)) F.u = nu; else if (!X.inBuilding(F.u, nv, 0.3) && !X.nearTree(F.u, nv, 0.5)) F.v = nv;
    }
    var gz = X.ground(F.u, F.v), rr = X.roadAt(F.u, F.v, false); if (rr.r && rr.r.br && rr.d < rr.r.w / 2 + 0.3) gz = Math.max(gz, rr.z + 0.25);
    F.z += (gz - F.z) * (1 - Math.exp(-dt * 12));
    if (S.rode && Math.hypot(F.u - top[0], F.v - top[1]) < 160) AI.quest && AI.quest.done && AI.quest.done('ao_ajax', 'top');
    houseFar(Math.hypot(F.u - HOME.u, F.v - HOME.v) > 260);
    if (X.inDT(F.u, F.v, 150) !== S.inDT) paintBar();
    return moving || Math.abs(gz - F.z) > 0.005;
  }

  var OFFL = ['You left {s}. Ski patrol has questions.', 'That is not {s}. That is the woods.', 'Off piste on a {c}. Bold. Wrong.'];
  function ski(dt, I, now) {
    var G = 9.81, n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, R = X.runs[SK.run] || {};
    if (SK.crash > 0) { SK.crash -= dt; if (SK.crash <= 0) { if (SK.resp) { SK.u = SK.resp[0]; SK.v = SK.resp[1]; SK.hd = SK.resp[2]; SK.resp = null; cam.init = false; cam.ok = false } say('Back on the run. Clock kept going.', 1400) } }
    var steer = I.st + (Math.abs(I.jx) > 0.1 ? I.jx : 0); SK.st += (steer - SK.st) * (1 - Math.exp(-dt * 6));
    for (var k = 0; k < n && SK.crash <= 0; k++) {
      var gu = (X.ground(SK.u + 1.5, SK.v) - X.ground(SK.u - 1.5, SK.v)) / 3, gv = (X.ground(SK.u, SK.v + 1.5) - X.ground(SK.u, SK.v - 1.5)) / 3, gm = Math.sqrt(1 + gu * gu + gv * gv);
      SK.vu += -G * gu / gm * h * 0.92; SK.vv += -G * gv / gm * h * 0.92;
      var spd = Math.hypot(SK.vu, SK.vv), fx = Math.sin(SK.hd), fy = Math.cos(SK.hd), rx = Math.cos(SK.hd), ry = -Math.sin(SK.hd);
      var vf = SK.vu * fx + SK.vv * fy, vs = SK.vu * rx + SK.vv * ry;
      var tuck = I.up || I.jy < -0.5, brake = I.dn || I.jy > 0.5;
      SK.hd += SK.st * (spd < 1.5 ? 1.6 : 1.9 / (1 + spd / 22)) * h;
      var fric = 0.35 + (tuck ? 0.0012 : 0.0032) * vf * vf + (brake ? 4.5 : 0) + (SK.done ? 7 : 0);
      if (vf > 0) vf = Math.max(0, vf - fric * h); else vf = Math.min(0, vf + (fric + 2) * h);
      if (I.up && vf < 5.5) vf += 2.4 * h;   /* skate / push off on the flats */
      vs *= Math.exp(-(brake ? 2.2 : 3.6) * h);
      fx = Math.sin(SK.hd); fy = Math.cos(SK.hd); rx = Math.cos(SK.hd); ry = -Math.sin(SK.hd);
      SK.vu = fx * vf + rx * vs; SK.vv = fy * vf + ry * vs;
      var sp2 = Math.hypot(SK.vu, SK.vv); if (sp2 > 27) { SK.vu *= 27 / sp2; SK.vv *= 27 / sp2 }
      var nu = SK.u + SK.vu * h, nv = SK.v + SK.vv * h;
      if (X.nearTree(nu, nv, 0.75) || X.inBuilding(nu, nv, 0.3)) {
        var hs = Math.hypot(SK.vu, SK.vv); SK.vu = SK.vv = 0;
        if (hs > 4) { wipe(['Tree. Tree wins.', 'You found a tree. With your face.', 'Yard sale. Skis everywhere.'][(S.ci = (S.ci || 0) + 1) % 3]) }
        break;
      }
      var B = X.bounds; SK.u = clamp(nu, B[0], B[1]); SK.v = clamp(nv, B[2], B[3]);
      if (SK.go) SK.t += h;
      /* spray when carving hard or stopping (~40 puffs a second, whatever the frame rate) */
      if ((Math.abs(vs) > 2.2 || (brake && vf > 3)) && !REDUCE && Math.random() < 42 * h) { var side = vs > 0 ? 1 : -1; X.puff(SK.u + rx * 0.3 * side, SK.z + 0.1, SK.v + ry * 0.3 * side, rx * side * (1.5 + Math.random() * 2) + SK.vu * 0.3, 1 + Math.random() * 2, ry * side * (1.5 + Math.random() * 2) + SK.vv * 0.3) }
    }
    SK.z = X.ground(SK.u, SK.v);
    var spd2 = Math.hypot(SK.vu, SK.vv); elSpdB.textContent = Math.round(spd2 * MPH);
    if (!SK.go && spd2 > 0.8) SK.go = true;
    /* where on the run: windowed search so a run that doubles back can't teleport your progress */
    var rp = X.runProject(SK.u, SK.v, SK.ri - 40, SK.ri + 140); if (rp.d > 80) rp = X.runProject(SK.u, SK.v);
    SK.ri = rp.i; SK.off = rp.d;
    if (!SK.done && SK.crash <= 0) {
      var sg = X.segAt(SK.ri), sn = sg ? sg[1] : R.t;
      if (rp.d > 42) { var col = sg ? (/intermediate|easy/.test(sg[2]) ? 'blue' : 'black') : R.c; SK.vu = SK.vv = 0; wipe(OFFL[(S.oi = (S.oi || 0) + 1) % OFFL.length].replace('{s}', sn).replace('{c}', col), rp) }
      else if (rp.d > 22) { if (!S.offWarn) { S.offWarn = true; say('Off the groomer. The trees start about here.', 1800) } }
      else if (rp.d < 15) S.offWarn = false;
    }
    var fig = SK.fig; fig.position.set(SK.u, SK.z, -SK.v); fig.rotation.set(0, -SK.hd + Math.PI, 0);
    SK.lean += ((-SK.st * 0.4 * Math.min(1, spd2 / 8)) - SK.lean) * (1 - Math.exp(-dt * 5)); fig.rotateZ(SK.board ? 0 : SK.lean); if (SK.board) fig.rotateX(-SK.lean * 0.8);
    fig.userData.body.scale.y = (I.up && spd2 > 2) ? 0.8 : 1;
    fig.visible = SK.crash <= 0 || Math.floor(SK.crash * 6) % 2 === 0 || REDUCE;
    /* finish: back at the plaza */
    var rE = X.run[X.run.length - 1]; if (!SK.done && (Math.hypot(SK.u - base[0], SK.v - base[1]) < 55 || Math.hypot(SK.u - rE[0], SK.v - rE[1]) < 30)) finish(R);
    houseFar(true);
    return true;
  }
  function wipe(line, rp) {
    SK.crash = 1.6; SK.crashes++; say(line, 2000); if (AI.snd) AI.snd('plop');
    if (!REDUCE) for (var q = 0; q < 24; q++) X.puff(SK.u, SK.z + 0.3, SK.v, (Math.random() - 0.5) * 6, 2 + Math.random() * 3, (Math.random() - 0.5) * 6);
    rp = rp || X.runProject(SK.u, SK.v, SK.ri - 40, SK.ri + 140);
    if (rp.d > 18) {   /* put you back on the run, facing down it */
      var i = clamp(rp.i, 0, X.run.length - 2), a = X.run[i], b = X.run[Math.min(X.run.length - 1, i + 2)], u = rp.u, v = rp.v, tries = 0;
      while ((X.nearTree(u, v, 1.5) || X.inBuilding(u, v, 1)) && tries++ < 12) { i = Math.min(X.run.length - 2, i + 1); u = X.run[i][0]; v = X.run[i][1] }
      SK.resp = [u, v, Math.atan2(b[0] - a[0], b[1] - a[1])];
    }
  }
  function finish(R) {
    SK.done = true; var t = SK.t, b = best(R.id), m = R.t + ': ' + fmtT(t) + '. ';
    if (!b) m += 'First time on the board.'; else if (t < b) m += 'New best. Old one: ' + fmtT(b) + '.'; else m += 'Your best is ' + fmtT(b) + '.';
    if (!b || t < b) setBest(R.id, t);
    if (SK.crashes) m += ' ' + SK.crashes + (SK.crashes === 1 ? ' crash.' : ' crashes.');
    if (AI.quest && AI.quest.done) { AI.quest.done('ao_ajax', 'down'); AI.quest.done('ao_runs', R.id) }
    say(m, 5200); setTimeout(function () { if (SK.done) say(m, 4000) }, 60);   /* after the quest toast */
    setTimeout(function () { if (S.mode === 'ski' && SK.done) toFoot(SK.u, SK.v + 12, 0) }, 2200);
  }

  /* ---------- camera (after the engine placed it) ---------- */
  function placeCam(dt) {
    var r = rec(), W = r.walk, cm2 = r.cam, k = cam.init ? 1 - Math.exp(-dt * 7) : 1; cam.init = true;
    if (S.map) {
      var ctr = [230, -3000]; tv.set(ctr[0] - 150, X.ground(ctr[0], ctr[1]) + 4900, -(ctr[1] + 2700)); tq.set(ctr[0], X.ground(ctr[0], ctr[1]), -ctr[1]);
      cm2.position.copy(tv); cm2.lookAt(tq);
      var pu = S.mode === 'drive' ? C.u : S.mode === 'ski' ? SK.u : S.mode === 'ride' ? DW.u : S.mode === 'gondola' ? X.gAt(K.s, 1).u : F.u, pv = S.mode === 'drive' ? C.v : S.mode === 'ski' ? SK.v : S.mode === 'ride' ? DW.v : S.mode === 'gondola' ? X.gAt(K.s, 1).v : F.v;
      X.pin.position.set(pu, X.ground(pu, pv), -pv); X.pin.scale.setScalar(55);
      return;
    }
    if (S.mode === 'drive') {
      var fx = Math.sin(C.h + S.camOff), fy = Math.cos(C.h + S.camOff);
      if (S.cockpit) {
        var hh = C.h + S.camOff, rx = Math.cos(C.h), ry = -Math.sin(C.h), eu = C.u - Math.sin(C.h) * 0.25 - rx * 0.42, ev = C.v - Math.cos(C.h) * 0.25 - ry * 0.42, ez = C.z + 1.62;
        cm2.position.set(eu, ez, -ev); var pp = -0.08 + S.camOffP + C.pitch; tq.set(eu + Math.sin(hh) * Math.cos(pp) * 10, ez + Math.sin(pp) * 10, -(ev + Math.cos(hh) * Math.cos(pp) * 10)); cm2.lookAt(tq); return;
      }
      var back = 8.6, up = 3.1 + S.camOffP * -4;
      tv.set(C.u - fx * back, 0, -(C.v - fy * back)); var gz = X.ground(C.u - fx * back, C.v - fy * back); tv.y = Math.max(C.z + up, gz + 1.4);
      tq.set(C.u + Math.sin(C.h) * 3, C.z + 1.3, -(C.v + Math.cos(C.h) * 3));
      if (k < 1) cam.p.lerp(tv, k); else cam.p.copy(tv); cm2.position.copy(cam.p); cm2.lookAt(tq); return cam.p.distanceToSquared(tv) > 0.002;
    }
    if (S.mode === 'ride') {
      var ha = DW.hd + S.camOff, bx0 = DW.u - Math.sin(ha) * 8.5, by0 = DW.v - Math.cos(ha) * 8.5;
      tv.set(bx0, Math.max(DW.z + 3.4, X.ground(bx0, by0) + 1.6), -by0); tq.set(DW.u + Math.sin(DW.hd) * 4, DW.z + 1.4, -(DW.v + Math.cos(DW.hd) * 4));
      if (k < 1) cam.p.lerp(tv, k); else cam.p.copy(tv); cm2.position.copy(cam.p); cm2.lookAt(tq); return cam.p.distanceToSquared(tv) > 0.002;
    }
    if (S.mode === 'ski') {
      var sp = Math.hypot(SK.vu, SK.vv), dh = sp > 1 ? Math.atan2(SK.vu, SK.vv) : SK.hd; cam.dh = cam.dh == null || !cam.ok ? dh : cam.dh + wrapA(dh - cam.dh) * Math.min(1, dt * 3); cam.ok = true;
      var a = cam.dh + S.camOff, bx = SK.u - Math.sin(a) * 6.2, by = SK.v - Math.cos(a) * 6.2;
      tv.set(bx, Math.max(X.ground(bx, by) + 1.5, SK.z + 2.6), -by); tq.set(SK.u + Math.sin(a) * 6, SK.z + 0.2, -(SK.v + Math.cos(a) * 6));
      if (k < 1) cam.p.lerp(tv, Math.min(1, k * 1.4)); else cam.p.copy(tv); cm2.position.copy(cam.p); cm2.lookAt(tq); return cam.p.distanceToSquared(tv) > 0.002;
    }
    var yw = W.yaw * DEG, pt = W.pitch * DEG, eu2, ev2, ez2;
    if (S.mode === 'gondola') {
      var A = X.gAt(K.s, 1), cu = A.u, cv = A.v, cz = A.z - 3.4, hd = A.hd;
      cab.position.set(cu, cz, -cv); cab.rotation.set(0, -hd, 0); eu2 = cu; ev2 = cv; ez2 = cz - 0.15;
    } else { eu2 = F.u; ev2 = F.v; ez2 = F.z + 1.62 }
    cm2.position.set(eu2, ez2, -ev2); tq.set(eu2 + Math.sin(yw) * Math.cos(pt), ez2 + Math.sin(pt), -(ev2 + Math.cos(yw) * Math.cos(pt))); cm2.lookAt(tq);
  }
  var _v = new T.Vector3(), lastCam = new T.Vector3(), lastQ = new T.Quaternion();
  function placeLabels(force) {
    var r = rec(), cm2 = r.cam; if (!force && cm2.position.equals(lastCam) && cm2.quaternion.equals(lastQ)) return; lastCam.copy(cm2.position); lastQ.copy(cm2.quaternion); cm2.updateMatrixWorld();
    var Wd = r.canvas.clientWidth, Hd = r.canvas.clientHeight, placed = [];
    var pu = S.mode === 'drive' ? C.u : S.mode === 'ski' ? SK.u : S.mode === 'ride' ? DW.u : F.u, pv = S.mode === 'drive' ? C.v : S.mode === 'ski' ? SK.v : S.mode === 'ride' ? DW.v : F.v;
    LB.forEach(function (L) {
      var p = L.p, d = Math.hypot(p.u - pu, p.v - pv), show = S.map || (d < 420 && d > 6 && S.mode !== 'gondola') || (S.mode === 'gondola' && p.k === 'lm');
      if (show) { _v.set(p.u, p.z + (S.map ? 30 : 9), -p.v).project(cm2); show = _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05 }
      if (show) {
        var x = (_v.x + 1) / 2 * Wd, y = (1 - _v.y) / 2 * Hd, w = L.w || 90, hh = L.h || 30, rr = { x: x - w / 2, y: y - hh, w: w, h: hh };
        if (placed.some(function (q) { return rr.x < q.x + q.w && rr.x + rr.w > q.x && rr.y < q.y + q.h && rr.y + rr.h > q.y })) show = false; else placed.push(rr);
        if (show) { L.el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,-100%)'; if (!L.w) { L.el.style.visibility = 'visible'; L.w = L.el.offsetWidth; L.h = L.el.offsetHeight } }
      }
      L.el.style.visibility = show ? 'visible' : 'hidden';
    });
    youEl.style.visibility = 'hidden';
  }

  /* ---------- the week's plan per place (from the itinerary; no codes, no prices). Walk up + E opens it. ---------- */
  var PLAN = {
    e47: { day: 'Day 0 · Sun Dec 27', time: '7:30 PM', who: 'All six · table for 6', st: 'Booked', dress: 'No posted dress code. "Aspen casual" at The Little Nell: lean polished, and dress for Belly Up after.', note: 'Welcome dinner. Then a 3-minute walk to Belly Up (west on Durant, right on Galena), leaving ~9:15.' },
    bellyup: { day: 'Day 0 · Sun Dec 27', time: 'Doors 8:30 · Cloonee 9:30 PM', who: 'Four GA tickets', st: 'Bought', dress: 'Casual club. 21+ with photo ID. Standing room, warm inside.', note: 'Tickets live in the Belly Up app. Sunday: no free taxi and the Downtowner stops at 11, so Uber or High Mountain Taxi home.' },
    casatua: { day: 'Day I · Mon Dec 28', time: '8:00 PM', who: 'All six · table for 6', st: 'Booked', dress: 'House rules: no ripped jeans, hoodies or sleeveless shirts; after 4 PM no sportswear, shorts or caps. Jackets for men encouraged.', note: 'Northern Italian. 2-hour seating, 15-minute grace. 24-hour cancellation.' },
    wildfig: { day: 'Day II · Tue Dec 29', time: '6:15 PM', who: 'All six · table for 6', st: 'Booked', dress: 'No posted dress code. Smart-casual.', note: 'Mediterranean at Hyman & Mill. Early table after the Ajax day. 48-hour cancellation.' },
    monarch: { day: 'Day III · Wed Dec 30', time: '8:00 PM', who: 'All six · table for 6', st: 'Booked', dress: 'Smart and polished: a clubby steakhouse. A blazer or a good knit.', note: 'After the snowmobile day. SevenRooms showed this one as a request; check it says confirmed.' },
    santamb: { day: 'Day IV · Thu Dec 31 · NYE', time: '6:00 PM', who: 'All six · table for 6', st: 'Booked', dress: 'No posted code, but it\'s an elegant Milanese room on New Year\'s Eve: dress up. Then ~30 min outside at the plaza.', note: 'Leave ~7:15 for the 10–12 min walk to the gondola plaza: torchlight ~7:30, fireworks 8. Waitlisted at Matsuhisa and Steakhouse 316.' },
    frenchalpine: { day: 'Day V · Fri Jan 1', time: '5:30 PM', who: 'All six', st: 'Booked', dress: 'No posted dress code. Cozy smart-casual; melted cheese is involved.', note: 'Fondue and raclette, downstairs at Hopkins & Mill. After the hot springs.' },
    betula: { day: 'Day VI · Sat Jan 2', time: '8:30 PM', who: 'All six', st: 'Booked', dress: 'No posted dress code. Closing night: dark, polished looks.', note: 'French with Pan-American flavours, 525 E Cooper (this map\'s spot is approximate). J-Bar nightcap after. High Mountain Taxi is free on Saturday.' },
    matsuhisa: { day: 'Day IV · Thu Dec 31', time: 'Only if a table opens', who: 'All six', st: 'Waitlist', dress: 'Polished Aspen-chic.', note: 'Waitlisted for NYE. The plan is Sant Ambroeus at 6; this is the maybe.' },
    plaza: { day: 'Day II · Tue Dec 29 · and NYE', time: 'NYE: torchlight ~7:30 · fireworks 8 PM', who: 'Everyone', st: '', dress: 'NYE: ~30 min standing outside at 5–15°F, straight from dinner. Dress for both.', note: 'The Silver Queen Gondola goes up Ajax from here. Day II is the Ajax day.' },
    garage: { day: 'Every night in town', time: '', who: 'The Suburban', st: '', dress: '', note: 'Rio Grande garage. Park here and walk: every dinner on the list is within ~10 minutes.' },
    jerome: { day: 'Day VI · Sat Jan 2', time: 'After Betula', who: 'Whoever is still up', st: '', dress: '', note: 'Hotel Jerome. The J-Bar nightcap after the closing dinner.' }
  };
  var CRAWL = ['e47', 'casatua', 'wildfig', 'monarch', 'santamb', 'frenchalpine', 'betula'];
  var PBY = {}; X.places.forEach(function (p) { if (p.id) PBY[p.id] = p });
  function crawlNext() { if (!AI.quest || !AI.quest.is) return null; for (var i = 0; i < CRAWL.length; i++) if (PBY[CRAWL[i]] && !AI.quest.is('ao_crawl', CRAWL[i])) return PBY[CRAWL[i]]; return null }
  var ARW = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  function pointer(fu, fv, yawDeg, tu, tv) { var b = Math.atan2(tu - fu, tv - fv) / DEG, rel = ((b - yawDeg) % 360 + 540) % 360 - 180; return ARW[(Math.round(rel / 45) + 8) % 8] }
  function openPlace(p) {
    var pl = PLAN[p.id]; if (!pl || !AI.panel) { say(p.n + (p.x ? ' · ' + p.x : ''), 3000); return }
    var crawl = CRAWL.indexOf(p.id) >= 0;
    if (crawl && AI.quest && AI.quest.done) {
      if (AI.quest.done('ao_crawl', p.id)) {
        var left = CRAWL.filter(function (k) { return !AI.quest.is('ao_crawl', k) }).length;
        if (!left) { say('Seven doors, one walk. You have eaten none of these yet.', 3800); if (AI.bag) AI.bag.add('ao_crawl', { name: 'Dinner crawl card', icon: '✓', note: 'Walked to all seven booked dinners. Stamped by nobody.' }) }
        else if (AI.snd) AI.snd('done');
      }
      AI.quest.done('ao_town', 'walk');
    }
    var row = function (k, v) { return v ? '<div class="ao-pr"><b>' + esc(k) + '</b><span>' + esc(v) + '</span></div>' : '' };
    AI.panel.open('ao-place', {
      title: p.n + (pl.st ? ' · ' + pl.st : ''), line: pl.day + (pl.time ? ' · ' + pl.time : ''),
      body: '<div class="ao-plan">' + row('Who', pl.who) + row('Dress', pl.dress) + row('Note', pl.note) + '</div>',
      chips: function () {
        var L = [], nx = crawlNext();
        if (p.id === 'plaza') L.push({ k: 'gon', label: 'Ride the gondola', pri: 1 });
        if (nx && nx !== p) L.push({ k: 'next', label: 'Next dinner: ' + nx.n.replace(' · The Little Nell', ''), pri: p.id !== 'plaza' });
        L.push({ k: 'close', label: 'Done' });
        return L;
      },
      pick: function (k) { AI.panel.close(true); if (k === 'gon') startGondola(); else if (k === 'next') { var nx = crawlNext(); if (nx) { S.target = nx; say('Next: ' + nx.n + ' · ' + Math.round(Math.hypot(nx.u - F.u, nx.v - F.v)) + ' m. Follow the arrow up top.', 2600) } } },
      near: function () { return S.on && S.mode === 'foot' && Math.hypot(F.u - p.u, F.v - p.v) < 14 }
    });
  }
  function parkGarage() {
    S.parkT = 0; C.vu = C.vv = 0; C.st = 0; C.u = X.park[0]; C.v = X.park[1]; C.h = X.parkHd * DEG; placeCar();
    var r2 = (X.parkHd + X.gside) * DEG, h0 = X.parkHd * DEG, s = freeSpot(C.u + Math.sin(r2) * 4.2 - Math.sin(h0) * 2, C.v + Math.cos(r2) * 4.2 - Math.cos(h0) * 2), nx = crawlNext() || PBY.e47;
    toFoot(s[0], s[1], nx ? Math.atan2(nx.u - s[0], nx.v - s[1]) / DEG : 180);
    if (AI.quest && AI.quest.done) AI.quest.done('ao_town', 'park');
    if (nx) S.target = nx;
    say('Parked. Rio Grande garage. Downtown is a five-minute walk' + (nx ? '; ' + nx.n.replace(' · The Little Nell', '') + ' is ' + Math.round(Math.hypot(nx.u - s[0], nx.v - s[1])) + ' m' : '') + '.', 3600);
  }
  /* ---------- the Downtowner: Aspen's free on-demand electric ride (real one: 10 AM–11 PM, (970) 705-4438). Pick a place;
     it drives you there on the real street grid (Dijkstra over the OSM streets, built once on first call). ---------- */
  var DW = { path: null, cum: null, s: 0, L: 0, to: null, hd: 0, car: null };
  var dwCar = (function () {
    var g = new T.Group(), w = new T.MeshLambertMaterial({ color: '#F2F3F1' }), gl = new T.MeshLambertMaterial({ color: '#1d2730' }), gr = new T.MeshLambertMaterial({ color: '#2E7D5B' }), tr = new T.MeshLambertMaterial({ color: '#151515' });
    var b = new T.Mesh(new T.BoxGeometry(1.9, 1.35, 4.6), w); b.position.y = 1.05; g.add(b);
    var c = new T.Mesh(new T.BoxGeometry(1.84, 0.62, 3.1), gl); c.position.set(0, 1.95, 0.25); g.add(c);
    var r = new T.Mesh(new T.BoxGeometry(1.88, 0.1, 3.3), w); r.position.set(0, 2.3, 0.25); g.add(r);
    var s = new T.Mesh(new T.BoxGeometry(1.92, 0.16, 4.62), gr); s.position.y = 1.0; g.add(s);
    var wg = new T.CylinderGeometry(0.36, 0.36, 0.26, 12); wg.rotateZ(Math.PI / 2);
    [[-0.85, -1.5], [0.85, -1.5], [-0.85, 1.5], [0.85, 1.5]].forEach(function (p) { var m = new T.Mesh(wg, tr); m.position.set(p[0], 0.36, p[1]); g.add(m) });
    g.visible = false; g.traverse(function (o) { o.userData.nopick = 1 }); X.group.add(g); return g;
  })();
  var DG = null;
  function dwGraph() {
    if (DG) return DG; var nodes = [], adj = [], H = {}, CS = 5;
    function node(u, v) { var cx = Math.floor(u / CS), cy = Math.floor(v / CS); for (var x = cx - 1; x <= cx + 1; x++) for (var y = cy - 1; y <= cy + 1; y++) { var L = H[x + ':' + y]; if (L) for (var i = 0; i < L.length; i++) { var n = nodes[L[i]]; if (Math.abs(n[0] - u) < 4 && Math.abs(n[1] - v) < 4) return L[i] } } nodes.push([u, v]); adj.push([]); (H[cx + ':' + cy] = H[cx + ':' + cy] || []).push(nodes.length - 1); return nodes.length - 1 }
    X.roads.forEach(function (r) {
      if (!r.car || r.hw === 'service' || r.br) return; var prev = -1;
      for (var i = 0; i < r.p.length; i++) { var q = r.p[i]; if (!X.inDT(q[0], q[1], 160)) { prev = -1; continue } var k = node(q[0], q[1]); if (prev >= 0 && prev !== k) { var d = Math.hypot(nodes[k][0] - nodes[prev][0], nodes[k][1] - nodes[prev][1]); adj[prev].push(k, d); adj[k].push(prev, d) } prev = k }
    });
    DG = { n: nodes, a: adj }; return DG;
  }
  function dwNear(u, v) { var G = dwGraph(), b = -1, bd = 1e9; for (var i = 0; i < G.n.length; i++) { if (!G.a[i].length) continue; var d = Math.hypot(G.n[i][0] - u, G.n[i][1] - v); if (d < bd) { bd = d; b = i } } return b }
  function dwRoute(fu, fv, tu, tv) {
    var G = dwGraph(), s = dwNear(fu, fv), t = dwNear(tu, tv); if (s < 0 || t < 0) return null;
    var N = G.n.length, dist = new Float64Array(N).fill(1e18), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N); dist[s] = 0;
    for (;;) { var m = -1, md = 1e18; for (var i = 0; i < N; i++) if (!done[i] && dist[i] < md) { md = dist[i]; m = i } if (m < 0 || m === t) break; done[m] = 1; var A = G.a[m]; for (var j = 0; j < A.length; j += 2) { var nd = md + A[j + 1]; if (nd < dist[A[j]]) { dist[A[j]] = nd; prev[A[j]] = m } } }
    if (prev[t] < 0 && s !== t) return null; var P = [[tu, tv]], k = t; while (k >= 0) { P.push(G.n[k]); k = prev[k] } P.push([fu, fv]); P.reverse(); return P;
  }
  function downtowner(p) {
    var P = dwRoute(F.u, F.v, p.u, p.v); if (!P) { say('No Downtowner goes there. It\'s a downtown thing.', 2400); return }
    var cum = [0]; for (var i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    DW.path = P; DW.cum = cum; DW.L = cum[cum.length - 1]; DW.s = 0; DW.to = p; DW.hd = Math.atan2(P[1][0] - P[0][0], P[1][1] - P[0][1]);
    S.mode = 'ride'; S.map = false; cam.init = false; dwCar.visible = true; var r = rec(); r.actOff = true; setNear(0.3); paintBar();
    say('Downtowner. Free, electric, on demand. Tip the driver anyway. ' + Math.round(DW.L) + ' m to ' + p.n.replace(' · The Little Nell', '') + '.', 3200);
    if (AI.quest && AI.quest.done) AI.quest.done('ao_town', 'dtw');
    H3.req();
  }
  var _dp = [0, 0, 0];
  function dwAt(s) { var C = DW.cum, i = 1; while (i < C.length - 1 && C[i] < s) i++; var a = DW.path[i - 1], b = DW.path[i], f = clamp((s - C[i - 1]) / ((C[i] - C[i - 1]) || 1), 0, 1); _dp[0] = a[0] + (b[0] - a[0]) * f; _dp[1] = a[1] + (b[1] - a[1]) * f; _dp[2] = Math.atan2(b[0] - a[0], b[1] - a[1]); return _dp }
  function ride(dt) {
    var left = DW.L - DW.s, sp = Math.min(11, 2 + DW.s * 0.6, 1.5 + left * 0.5);   /* ~25 mph cruise; the real one is slower */
    DW.s = Math.min(DW.L, DW.s + sp * dt); var q = dwAt(Math.min(DW.L, DW.s + 4)), p = dwAt(DW.s), u = p[0], v = p[1];
    var want = Math.atan2(q[0] - u, q[1] - v); if (Math.hypot(q[0] - u, q[1] - v) > 0.5) DW.hd += wrapA(want - DW.hd) * (1 - Math.exp(-dt * 5));
    var rq = X.roadAt(u, v, true), z = Math.max(X.ground(u, v), rq.r && rq.d < rq.r.w / 2 + 1 ? rq.z - 0.3 : -1e9) + 0.14;
    dwCar.position.set(u, z, -v); dwCar.rotation.set(0, -DW.hd + Math.PI, 0); DW.u = u; DW.v = v; DW.z = z;
    if (DW.s >= DW.L - 0.05) { dropOff(); return false }
    houseFar(true); return true;
  }
  function dropOff() {
    var p = DW.to; dwCar.visible = false; S.mode = 'foot';
    var h = p.f ? p.f[2] + 180 : DW.hd / DEG, s = freeSpot(p.u, p.v); toFoot(s[0], s[1], h);
    say('Here you go. ' + p.n.replace(' · The Little Nell', '') + '. Press E for the plan.', 2600);
  }
  function hopOut() { var u = DW.u || F.u, v = DW.v || F.v, r2 = DW.hd + Math.PI / 2, s = freeSpot(u + Math.sin(r2) * 2.5, v + Math.cos(r2) * 2.5); dwCar.visible = false; toFoot(s[0], s[1], DW.hd / DEG); say('Hopped out early. It\'s free, so no refund either.', 2200) }
  function callDowntowner() {
    if (!AI.panel) return; var L = ['e47', 'bellyup', 'casatua', 'wildfig', 'monarch', 'santamb', 'frenchalpine', 'betula', 'jerome', 'plaza', 'garage'].map(function (k) { return PBY[k] }).filter(Boolean);
    AI.panel.open('ao-dtw', { title: 'Call the Downtowner', line: 'Free on-demand electric rides around downtown. The real one runs 10 AM–11 PM: (970) 705-4438, or the app.',
      chips: L.map(function (p, i) { return { k: p.id, label: p.n.replace(' · The Little Nell', ''), pri: i === 0 && false } }),
      pick: function (k) { AI.panel.close(true); if (PBY[k]) downtowner(PBY[k]) },
      near: function () { return S.on && S.mode === 'foot' } });
  }
  /* ---------- the act pill (on foot) ---------- */
  function act(r, W) {
    if (!S.on || S.map) return null;
    if (S.mode === 'foot') {
      var best = null;
      function off(o) { if (!best || o.d < best.d) best = o }
      var dc = Math.hypot(F.u - C.u, F.v - C.v); if (dc < 4.5) off({ id: 'ao_in', label: 'Get in the Suburban', d: dc, run: getIn });
      if (X.gon.length) { var db = Math.hypot(F.u - base[0], F.v - base[1]); if (db < 30) off({ id: 'ao_gon', label: 'Ride the Silver Queen gondola', d: db, run: startGondola }) }
      var dt2 = Math.hypot(F.u - top[0], F.v - top[1]);
      if (dt2 < 110) {
        off({ id: 'ao_ski', label: 'Pick a run down', d: dt2 * 0.5, run: chooseRun });
        if (AI.bag && !AI.bag.has('ao_trailmap')) off({ id: 'ao_map', label: 'Take a trail map', d: dt2 * 0.4, run: function () { AI.bag.add('ao_trailmap', { name: 'Aspen Mountain trail map', icon: '⛷', note: 'No greens on Ajax. That is not a typo.' }) } });
      }
      X.places.forEach(function (p) {
        if (!PLAN[p.id]) return; var d = Math.hypot(F.u - p.u, F.v - p.v), lim = p.f ? 6 : 10;
        if (d < lim) off({ id: 'ao_p_' + p.id, label: p.n.replace(' · The Little Nell', '') + ': the plan', d: d + (p.id === 'plaza' ? 1.5 : 0.5), run: function () { openPlace(p) } });
      });
      return best;
    }
    return null;
  }

  /* ---------- keys (consumed while out, before the engine's walk keys) ---------- */
  function key(e, down) {
    if (!S.on) return false; var k = (e.key || '').toLowerCase();
    if (e.target && e.target.closest && e.target.closest('input,textarea')) return false;
    if (down && !e.repeat) {
      if (k === 'm') { toggleMap(); return true }
      if (k === 'b') { c.exit(); return true }
      if (S.map) { if (k === 'escape') { toggleMap(); return true } return ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0 }
      if (S.mode === 'drive') { if (k === 'h') { honk(); return true } if (k === 'c') { S.cockpit = !S.cockpit; cam.init = false; if (car.userData.cockpit) car.userData.cockpit(S.cockpit); return true } if (k === 'e') { getOut(); return true } }
      if (S.mode === 'ride' && k === 'e') { hopOut(); return true }
      if (S.mode === 'ski' && k === 'r') { startSki(SK.board, SK.run); return true }
    }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift', 'q', 'r', 'f'].indexOf(k) >= 0) {
      if (k === 'e') return false;
      if (down) S.keys[k] = 1; else delete S.keys[k]; H3.req(); return true;
    }
    return false;
  }

  /* ---------- engine glue ---------- */
  var lastNow = 0, idle = true;
  function hook(r, now) {
    if (!S.on) return false;
    if (!r.walk) { c.exit(false, true); return false }
    /* real elapsed time (capped at 0.3 s, ~3 fps); the first frame after an idle stretch counts as 1/60 */
    var dt = idle || !lastNow ? 1 / 60 : Math.min(0.3, Math.max(0, (now - lastNow) / 1000)); lastNow = now;
    if (S.map) { idle = true; return false }
    var more = step(dt, now); idle = !more; return more;
  }
  var nightPoll = 0;
  function post(r, now) {
    if (!S.on || !r.walk) return false;
    var gap = S.lastPost ? (now - S.lastPost) / 1000 : 1; S.lastPost = now; var dt = gap > 0.3 ? 1 / 60 : gap;
    if (now - nightPoll > 1000) { nightPoll = now; setFog() }
    if (S.far) {   /* the engine (and other kits) re-show or add things under root on their own */
      var rc = r.root.children; if (rc.length !== S.hidden.length + S.keepN) for (var ci = 0; ci < rc.length; ci++) { var o = rc[ci]; if (o !== X.group && o !== car && !o.isLight && S.hidden.indexOf(o) < 0) { S.hidden.push(o); S.hidV.push(o.visible) } }
      for (var hi = 0; hi < S.hidden.length; hi++) S.hidden[hi].visible = false;
    }
    var settling = placeCam(dt);
    if (r.sky) r.sky.position.copy(r.cam.position); if (r.stars) r.stars.position.copy(r.cam.position);
    placeLabels(false);
    if (now - (S.hudT || 0) > 120) { S.hudT = now; var wn = whereName(), sl = subLine(), df = difNow(); if (wn !== S.hw) { S.hw = wn; elWhere.textContent = wn } if (sl !== S.hs) { S.hs = sl; elSub.textContent = sl } if (df !== S.hd) { S.hd = df; elDif.hidden = !df; elDif.className = 'ao-dif ' + df } }
    return !!settling;
  }
  function whereName() {
    if (S.map) return 'Map · Aspen';
    if (S.mode === 'gondola') return 'Silver Queen Gondola · ' + Math.round((X.gAt(K.s, 1).z - 3.4 + 2459) * 3.281).toLocaleString() + ' ft';
    if (S.mode === 'ski') { var sg = X.segAt(SK.ri), R = X.runs[SK.run] || {}; return sg ? sg[1] : R.t || 'Aspen Mountain' }
    var u = S.mode === 'drive' ? C.u : S.mode === 'ride' ? DW.u : F.u, v = S.mode === 'drive' ? C.v : S.mode === 'ride' ? DW.v : F.v;
    return X.area(u, v) || (Math.hypot(u - HOME.u, v - HOME.v) < 70 ? 'Nighthawk Drive' : 'Aspen');
  }
  function difNow() { if (S.map || S.mode !== 'ski') return ''; var sg = X.segAt(SK.ri); return sg ? (/intermediate|easy/.test(sg[2]) ? 'blue' : 'black') : ((X.runs[SK.run] || {}).c || 'blue') }
  function subLine() {
    if (S.map) return COARSE ? 'Tap a place to go there' : 'Click a place to go there · M closes';
    if (S.mode === 'drive') { var w0 = S.cockpit ? 'Driver\'s seat' : 'The Suburban'; if (X.park) { var dp = Math.hypot(X.park[0] - C.u, X.park[1] - C.v); if (dp > 9) return w0 + ' · park at Rio Grande · ' + (dp > 950 ? (dp / 1609).toFixed(1) + ' mi ' : Math.round(dp) + ' m ') + pointer(C.u, C.v, C.h / DEG, X.park[0], X.park[1]) } return w0 }
    if (S.mode === 'gondola') { var left = (X.gonL - K.s) / K.speed; return Math.ceil(left) + ' s to the top'; }
    if (S.mode === 'ride') return 'Downtowner · to ' + DW.to.n.replace(' · The Little Nell', '') + ' · ' + Math.round(DW.L - DW.s) + ' m';
    if (S.mode === 'ski') { var R = X.runs[SK.run] || {}, b = best(R.id); return (SK.board ? 'Board' : 'Skis') + ' · ' + (SK.go ? fmtT(SK.t) : 'clock starts when you move') + (b ? ' · best ' + fmtT(b) : '') + (SK.off > 22 && SK.crash <= 0 ? ' · off the run' : '') }
    var tg = S.target && !(AI.quest && AI.quest.is && CRAWL.indexOf(S.target.id) >= 0 && AI.quest.is('ao_crawl', S.target.id)) ? S.target : (F.v < -1300 && F.v > -2400 ? crawlNext() : null), W = rec().walk;
    if (tg && W) { var dg = Math.hypot(tg.u - F.u, tg.v - F.v); if (dg > 5) return 'Next: ' + tg.n.replace(' · The Little Nell', '') + ' · ' + Math.round(dg) + ' m ' + pointer(F.u, F.v, W.yaw, tg.u, tg.v) }
    return 'On foot';
  }
  function areaFn() { return S.on ? ' ' : null }
  function stop() {
    if (!S.on) return; S.on = false; S.map = false; X.mapR.forEach(function (m) { m.visible = false }); X.pin.visible = false;
    cab.visible = false; dwCar.visible = false; if (SK.fig) SK.fig.visible = false; hideEngine(false); ui.hidden = true; S.keys = {}; S.touch = {}; S.mode = null;
    var w = H3.wrap; if (w) w.classList.remove('ao-on', 'ao-drive', 'ao-ski', 'ao-gon', 'ao-map');
    var r = rec(); if (r) { r.actOff = false; r.noTap = 0 }
    C.u = HOME.u; C.v = HOME.v; C.h = HOME.h; C.vu = C.vv = 0; C.st = 0; C.z = H3.terrainZ(C.u, C.v); C.pitch = C.roll = 0; placeCar();
    [].forEach.call(ui.querySelectorAll('.ao-pad.on'), function (b) { b.classList.remove('on') });
  }
  C.z = H3.terrainZ(C.u, C.v);
  return {
    get on() { return S.on }, get mode() { return S.mode }, S: S, C: C, F: F, K: K, SK: SK,
    drive: startDrive, foot: toFoot, gondola: startGondola, ski: startSki, map: toggleMap, stop: stop, top: arriveTop,
    snap: function () { cam.init = false; cam.ok = false; H3.req() }, hit: carHit, hook: hook, post: post, key: key, act: act, area: areaFn, place: placeCar, plaza: function () { var s = freeSpot(base[0] - 8, base[1] + 30); toFoot(s[0], s[1], 180) },
    town: function () { var pk = X.park || [GAR.u, GAR.v], r2 = ((X.parkHd || 0) + X.gside) * DEG, h0 = (X.parkHd || 0) * DEG, s = freeSpot(pk[0] + Math.sin(r2) * 4.2 - Math.sin(h0) * 2, pk[1] + Math.cos(r2) * 4.2 - Math.cos(h0) * 2), nx = crawlNext() || PBY.e47; toFoot(s[0], s[1], nx ? Math.atan2(nx.u - s[0], nx.v - s[1]) / DEG : 180); if (nx) S.target = nx; say('Rio Grande garage, on foot. Walk up to a restaurant and press E for the night\'s plan.', 3400) },
    choose: function () { chooseRun() }, dtw: function (id) { if (PBY[id]) downtowner(PBY[id]) }, DW: DW, plan: function (id) { if (PBY[id]) openPlace(PBY[id]) }, PBY: PBY
  };
};
})();
