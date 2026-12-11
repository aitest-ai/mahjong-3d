// three.js 牌桌：每張牌依 id 對應一個物件，狀態改變時自動飛到新位置
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { drawFace } from './textures.js';

const TW = 1, TH = 1.4, TD = 0.78;
// 沒有顯示卡（軟體算圖）時自動降畫質
function detectSoftware() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return { soft: true, name: 'no-webgl' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return { soft: /swiftshader|llvmpipe|software|basic render/i.test(name), name };
  } catch { return { soft: false, name: '?' }; }
}

const BACK_COLORS = { taiwan: 0x1f7a4d, riichi: 0xe0a526, fuzhou: 0x2a62b8, sichuan: 0x2f8f5b, hongkong: 0xc0392b, pushdown: 0x7b3fa0 };

export class TableScene {
  constructor(canvas, handlers = {}) {
    this.h = handlers;
    this.canvas = canvas;
    let pref = 'auto';
    try { pref = localStorage.getItem('mj.quality') || 'auto'; } catch { /* 忽略 */ }
    const det = detectSoftware();
    this.low = pref === 'low' || (pref === 'auto' && det.soft);
    this.qualityInfo = { pref, low: this.low, renderer: det.name };
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.low });
    this.renderer.setPixelRatio(this.low ? 1 : Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.low;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x15110e);
    this.scene.fog = new THREE.Fog(0x15110e, 45, 90);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 55;
    this.controls.enablePan = false;
    // 只在畫面有變化時才重畫（省電，也讓沒有顯示卡的電腦不卡）
    this.dirty = true;
    this.controls.addEventListener('change', () => { this.dirty = true; });
    this.tiles = new Map();
    this.hover = null;
    this.selected = null;
    this.hintId = null;
    this.multiSel = new Set();
    this.shake = 0;
    this.particles = [];
    this.clock = new THREE.Timer();
    this.backColor = BACK_COLORS.taiwan;
    this.buildStatic();
    this.buildMaterials();
    this.resetCamera();
    this.bindInput();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.renderer.setAnimationLoop(() => this.frame());
  }

  buildStatic() {
    const S = this.scene;
    S.add(new THREE.HemisphereLight(0xfff4e0, 0x3a2a1a, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(8, 30, 14);
    sun.castShadow = !this.low;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
    sun.shadow.bias = -0.0005;
    S.add(sun);
    const lamp = new THREE.PointLight(0xffd9a0, 40, 40, 1.6);
    lamp.position.set(0, 16, 0);
    S.add(lamp);

    // 桌布（可在商店換顏色）
    this.feltCanvas = document.createElement('canvas');
    this.feltCanvas.width = this.feltCanvas.height = 512;
    const felt = new THREE.CanvasTexture(this.feltCanvas);
    felt.colorSpace = THREE.SRGBColorSpace;
    this.feltTex = felt;
    this.paintFelt('#1d6b45');
    this.feltMat = new THREE.MeshStandardMaterial({ map: felt, roughness: 0.95 });
    const table = new THREE.Mesh(new THREE.BoxGeometry(30, 0.6, 30), this.feltMat);
    table.position.y = -0.3; table.receiveShadow = true;
    S.add(table);
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3416, roughness: 0.55, metalness: 0.05 });
    for (let k = 0; k < 4; k++) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(32, 1.0, 1.2), wood);
      rail.position.set(0, 0, 15.6);
      const grp = new THREE.Group(); grp.rotation.y = k * Math.PI / 2; grp.add(rail);
      rail.castShadow = rail.receiveShadow = true;
      S.add(grp);
    }
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(3, 5, 14, 24), wood);
    leg.position.y = -7.6; S.add(leg);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(80, 48), new THREE.MeshStandardMaterial({ color: 0x2a1f18, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -14.6; floor.receiveShadow = true;
    S.add(floor);

    // 中央羅盤
    this.compassCanvas = document.createElement('canvas');
    this.compassCanvas.width = this.compassCanvas.height = 512;
    this.compassTex = new THREE.CanvasTexture(this.compassCanvas);
    this.compassTex.colorSpace = THREE.SRGBColorSpace;
    const top = new THREE.MeshStandardMaterial({ map: this.compassTex, roughness: 0.4, emissive: 0xffffff, emissiveMap: this.compassTex, emissiveIntensity: 0.25 });
    const side = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.3 });
    this.compass = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.5, 4.4), [side, side, top, side, side, side]);
    this.compass.position.y = 0.25; this.compass.castShadow = true;
    S.add(this.compass);

    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 16), new THREE.MeshStandardMaterial({ color: 0xff5252, emissive: 0xff1744, emissiveIntensity: 0.6 }));
    this.marker.rotation.x = Math.PI;
    this.marker.visible = false;
    S.add(this.marker);

    this.wallGroup = new THREE.Group();
    S.add(this.wallGroup);
  }

  buildMaterials() {
    this.bodyGeo = new RoundedBoxGeometry(TW, TH, TD, 3, 0.09);
    const pos = this.bodyGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    this.bodyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.faceGeo = new THREE.PlaneGeometry(TW * 0.86, TH * 0.88);
    this.faceMats = new Map();
    this.paintBody();
    this.bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
    this.bodyMatWild = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, color: 0xffd54f, emissive: 0x6b4a00, emissiveIntensity: 0.35 });
    this.bodyMatDim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, color: 0x8a8a8a });
    this.bodyMatSel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x2979ff, emissiveIntensity: 0.45 });
    this.bodyMatHint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x00e5ff, emissiveIntensity: 0.6 });
  }

  paintBody() {
    const pos = this.bodyGeo.attributes.position, col = this.bodyGeo.attributes.color;
    const back = new THREE.Color(this.backColor), ivory = new THREE.Color(0xf4efe0);
    for (let i = 0; i < pos.count; i++) {
      const c = pos.getZ(i) < -TD * 0.12 ? back : ivory;
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  paintFelt(color) {
    if (this.feltColor === color) return;
    this.feltColor = color;
    const ctx = this.feltCanvas.getContext('2d');
    ctx.fillStyle = color; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { ctx.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * .05})`; ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
    const g = ctx.createRadialGradient(256, 256, 60, 256, 256, 360);
    g.addColorStop(0, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
    this.feltTex.needsUpdate = true;
    this.dirty = true;
  }

  // 商店外觀：牌背顏色（null＝依規則）、桌布顏色
  setCosmetics({ back = null, felt = '#1d6b45' } = {}) {
    this.backOverride = back;
    this.paintFelt(felt);
    if (this.view) this.setVariant(this.view.variant);
  }

  setVariant(v) {
    const c = this.backOverride ?? BACK_COLORS[v] ?? BACK_COLORS.taiwan;
    if (c !== this.backColor) { this.backColor = c; this.paintBody(); if (this.wallMat) this.wallMat.color.set(c); this.dirty = true; }
  }

  faceMat(code, red) {
    const k = (code || '?') + (red ? 'r' : '');
    if (!this.faceMats.has(k)) {
      const tex = new THREE.CanvasTexture(drawFace(code, red));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      this.faceMats.set(k, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, transparent: false }));
    }
    return this.faceMats.get(k);
  }

  makeTile(id) {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(this.bodyGeo, this.bodyMat);
    body.castShadow = true; body.receiveShadow = true;
    const face = new THREE.Mesh(this.faceGeo, this.faceMat(null));
    face.position.z = TD / 2 + 0.002;
    grp.add(body, face);
    body.userData.tileId = id;
    this.scene.add(grp);
    const o = { id, grp, body, face, code: undefined, red: false, anim: null, seen: true };
    this.tiles.set(id, o);
    return o;
  }

  resetCamera() {
    // 依畫面寬窄調整距離，讓自己整排手牌都看得到
    const a = this.camera.aspect || 1.6;
    const k = Math.min(3.2, Math.max(1, 1.45 / a));
    const portrait = a < 1;
    if (portrait) {
      this.camera.position.set(0, 27 * k, 9 * k);
      this.controls.target.set(0, 0, 3.2);
    } else {
      this.camera.position.set(0, 24 * k, 21 * k);
      this.controls.target.set(0, 0, 2.5);
    }
    this.controls.maxDistance = Math.max(55, 40 * k);
    this.controls.update();
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.dirty = true;
    const prev = this.camera.aspect;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (Math.abs(prev - this.camera.aspect) > 0.05) this.resetCamera();
  }

  bindInput() {
    const ray = new THREE.Raycaster();
    const v = new THREE.Vector2();
    let down = null;
    const pick = e => {
      const r = this.canvas.getBoundingClientRect();
      v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, this.camera);
      const bodies = [];
      for (const id of this.myHandIds || []) { const o = this.tiles.get(id); if (o) bodies.push(o.body); }
      const hit = ray.intersectObjects(bodies, false)[0];
      return hit ? hit.object.userData.tileId : null;
    };
    this.canvas.addEventListener('pointermove', e => {
      const id = pick(e);
      if (id !== this.hover) { this.hover = id; this.canvas.style.cursor = id != null ? 'pointer' : 'grab'; this.relayoutMine(); }
    });
    this.canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    this.canvas.addEventListener('pointerup', e => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
      down = null;
      if (moved > 8) return;
      const id = pick(e);
      if (id != null) this.h.onTileClick?.(id);
      else this.h.onEmptyClick?.();
    });
  }

  // 局部座標 → 世界座標（r = 相對座位 0 我 1 右 2 對 3 左）
  place(r, x, y, z, euler) {
    const a = r * Math.PI / 2;
    const p = new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
    const ql = new THREE.Quaternion().setFromEuler(euler);
    return { p, q: q.multiply(ql) };
  }

  setTarget(o, t, scale = 1, opts = {}) {
    const p1 = t.p, q1 = t.q;
    const g = o.grp;
    if (o.lastP && o.lastP.distanceTo(p1) < 1e-3 && o.lastQ.angleTo(q1) < 1e-3 && o.lastS === scale) return;
    const fresh = !o.lastP;
    if (fresh) {
      const src = opts.from || new THREE.Vector3(0, 1.2, 0);
      g.position.copy(src);
      g.quaternion.copy(q1);
      g.scale.setScalar(scale);
    }
    o.anim = { t0: performance.now(), dur: opts.dur || (fresh ? 420 : 300), p0: g.position.clone(), q0: g.quaternion.clone(), s0: g.scale.x, p1: p1.clone(), q1: q1.clone(), s1: scale, arc: opts.arc ?? (fresh ? 2.2 : 0.6) };
    o.lastP = p1.clone(); o.lastQ = q1.clone(); o.lastS = scale;
  }

  setCode(o, code, red) {
    if (o.code === code && o.red === !!red) return;
    o.code = code; o.red = !!red;
    o.face.material = this.faceMat(code, red);
  }

  // ======== 主要：依畫面資料重排 ========
  update(view, ui = {}) {
    this.dirty = true;
    this.view = view;
    this.ui = ui;
    this.setVariant(view.variant);
    const me = view.seat;
    const used = new Set();
    const wild = new Set(view.wildCodes || []);
    const ended = view.phase === 'end';
    const big = view.seats[0]?.hand && Math.max(...view.seats.map(s => s.hand.length + s.melds.length * 3)) > 15;
    const perRow = big ? 8 : 6;
    const dScale = big ? 0.86 : 0.95;
    const lastId = view.lastDiscard?.tile?.id;
    this.myHandIds = [];
    for (let s = 0; s < 4; s++) {
      const r = (s - me + 4) % 4;
      const P = view.seats[s];
      const mine = r === 0;
      // 副露（右邊往左排）
      let mx = 11.4;
      const mz = mine ? 12.6 : 12.4;
      for (const m of P.melds) {
        const n = m.tiles.length;
        const tiles = m.tiles;
        for (let k = n - 1; k >= 0; k--) {
          const t = tiles[k];
          const side = t.id === m.calledId;
          const hidden = m.type === 'ankan' && t.c == null;
          const w = side ? TH : TW;
          mx -= w / 2;
          const euler = side ? new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2, 'YXZ') : new THREE.Euler(hidden ? Math.PI / 2 : -Math.PI / 2, 0, 0);
          if (side) euler.set(-Math.PI / 2, Math.PI / 2, 0, 'YXZ');
          const o = this.tiles.get(t.id) || this.makeTile(t.id);
          this.setCode(o, t.c, t.red);
          this.setTarget(o, this.place(r, mx, TD / 2, mz + (side ? (TH - TW) / 2 : 0), euler), 1);
          this.styleTile(o, wild.has(t.c) ? 'wild' : 'normal');
          used.add(t.id);
          mx -= w / 2 + 0.02;
        }
        mx -= 0.35;
      }
      // 手牌
      const hand = P.hand;
      const drawnId = mine ? view.drawnId : null;
      const showFace = ended || (P.hand[0] && P.hand[0].c != null && !mine);
      const scale = mine ? 1.12 : 1;
      const step = TW * scale + 0.03;
      const handTiles = hand.filter(t => t.id !== drawnId);
      const drawnTile = hand.find(t => t.id === drawnId);
      const total = handTiles.length * step + (drawnTile ? step + 0.45 : 0);
      const leftLimit = -11.4, rightLimit = mx - 0.5;
      let x0 = Math.max(leftLimit, Math.min(-total / 2, rightLimit - total));
      const placeHand = (t, x) => {
        const o = this.tiles.get(t.id) || this.makeTile(t.id);
        this.setCode(o, t.c, t.red);
        let euler, y, z = mine ? 12.4 : 12.6;
        if (ended || P.done || showFace) { euler = new THREE.Euler(-Math.PI / 2, 0, 0); y = TD / 2 * scale; }
        else if (mine) {
          euler = new THREE.Euler(-0.38, 0, 0);
          y = TH / 2 * scale;
          const lift = (this.hover === t.id ? 0.25 : 0) + (this.selected === t.id || this.multiSel.has(t.id) ? 0.55 : 0) + (this.hintId === t.id ? 0.2 : 0);
          y += lift; z -= lift * 0.4;
        } else { euler = new THREE.Euler(0, 0, 0); y = TH / 2; }
        const fromWall = new THREE.Vector3(0, 1.4, 0);
        this.setTarget(o, this.place(r, x + TW * scale / 2, y, z, euler), scale, { from: fromWall });
        let style = wild.has(t.c) ? 'wild' : 'normal';
        if (mine && !ended) {
          if (this.hintId === t.id) style = 'hint';
          if (this.selected === t.id || this.multiSel.has(t.id)) style = 'sel';
          else if (ui.disabled && ui.disabled.has(t.id)) style = 'dim';
        }
        this.styleTile(o, style);
        used.add(t.id);
        if (mine) this.myHandIds.push(t.id);
      };
      let x = x0;
      for (const t of handTiles) { placeHand(t, x); x += step; }
      if (drawnTile) placeHand(drawnTile, x + 0.45);

      // 花牌
      P.flowers.forEach((t, k) => {
        const o = this.tiles.get(t.id) || this.makeTile(t.id);
        this.setCode(o, t.c);
        this.setTarget(o, this.place(r, -11.0 + k * 0.66, TD * 0.62 / 2, 10.3, new THREE.Euler(-Math.PI / 2, 0, 0)), 0.62);
        this.styleTile(o, 'normal');
        used.add(t.id);
      });
      // 牌河
      let col = 0, row = 0, rowX = 0;
      const rowStart = -perRow * TW * dScale / 2;
      P.discards.forEach((t, k) => {
        if (col >= perRow && row < 5) { col = 0; row++; rowX = 0; }
        const side = !!t.riichi;
        const w = (side ? TH : TW) * dScale;
        const o = this.tiles.get(t.id) || this.makeTile(t.id);
        this.setCode(o, t.c, t.red);
        const euler = side ? new THREE.Euler(-Math.PI / 2, Math.PI / 2, 0, 'YXZ') : new THREE.Euler(-Math.PI / 2, 0, 0);
        const px = rowStart + rowX + w / 2, pz = 3.85 + row * TH * dScale * 1.02;
        this.setTarget(o, this.place(r, px, TD * dScale / 2, pz, euler), dScale, { arc: 1.2 });
        this.styleTile(o, t.called ? 'dim' : wild.has(t.c) ? 'wild' : t.stealth ? 'hint' : 'normal');
        used.add(t.id);
        rowX += w + 0.03; col++;
        if (t.id === lastId && !t.called) {
          const pp = this.place(r, px, 0, pz, new THREE.Euler()).p;
          this.markerPos = pp;
        }
      });
    }
    // 金牌 / 寶牌指示（立在中央）
    const showcase = [];
    if (view.gold) showcase.push(view.gold);
    for (const d of view.dora || []) showcase.push(d);
    showcase.forEach((t, k) => {
      const o = this.tiles.get(t.id) || this.makeTile(t.id);
      this.setCode(o, t.c, t.red);
      const x = (k - (showcase.length - 1) / 2) * 1.1;
      this.setTarget(o, { p: new THREE.Vector3(x, 0.5 + TH * 0.55 / 2 + 0.6, 0.2), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.6, 0, 0)) }, 0.55);
      this.styleTile(o, view.gold && t.id === view.gold.id ? 'wild' : 'normal');
      o.spin = !!(view.gold && t.id === view.gold.id);
      used.add(t.id);
    });
    // 移除不在畫面中的牌
    for (const [id, o] of this.tiles) if (!used.has(id)) { this.scene.remove(o.grp); this.tiles.delete(id); }
    this.marker.visible = !!(lastId != null && this.markerPos && view.phase !== 'end' && view.seats.some(P => P.discards.some(d => d.id === lastId && !d.called)));
    this.drawCompass(view);
    this.drawWall(view);
  }

  relayoutMine() { if (this.view) this.update(this.view, this.ui); }

  styleTile(o, style) {
    const m = style === 'wild' ? this.bodyMatWild : style === 'dim' ? this.bodyMatDim : style === 'sel' ? this.bodyMatSel : style === 'hint' ? this.bodyMatHint : this.bodyMat;
    if (o.body.material !== m) o.body.material = m;
  }

  drawCompass(view) {
    const key = [view.seat, view.dealer, view.turn, view.phase, view.wallCount, view.roundWind].join();
    if (key === this.compassKey) return;
    this.compassKey = key;
    const c = this.compassCanvas, ctx = c.getContext('2d');
    ctx.fillStyle = '#1b1b1f'; ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, 492, 492);
    const winds = ['東', '南', '西', '北'];
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let s = 0; s < 4; s++) {
      const r = (s - view.seat + 4) % 4;
      const w = winds[(s - view.dealer + 4) % 4];
      ctx.save();
      ctx.translate(256, 256);
      ctx.rotate(-r * Math.PI / 2);
      const active = view.turn === s && view.phase !== 'end';
      if (active) { ctx.fillStyle = 'rgba(255,193,7,.9)'; ctx.fillRect(-150, 150, 300, 70); }
      ctx.fillStyle = active ? '#1b1b1f' : s === view.dealer ? '#ff7043' : '#e0e0e0';
      ctx.font = 'bold 66px serif';
      ctx.fillText(w, 0, 186);
      ctx.restore();
    }
    ctx.fillStyle = '#ffd54f';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(['東', '南', '西', '北'][['z1', 'z2', 'z3', 'z4'].indexOf(view.roundWind)] + '風圈', 256, 196);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 96px sans-serif';
    ctx.fillText(String(view.wallCount), 256, 282);
    ctx.font = '28px sans-serif'; ctx.fillStyle = '#aaa';
    ctx.fillText('剩餘牌數', 256, 346);
    this.compassTex.needsUpdate = true;
    this.compass.rotation.y = 0;
  }

  drawWall(view) {
    // 用四段小牌牆表示剩下的牌
    const n = Math.ceil((view.wallCount + (view.deadCount || 0)) / 2);
    if (this.wallN === n) return;
    this.wallN = n;
    this.wallGroup.clear();
    if (!this.wallGeo) {
      this.wallGeo = new THREE.BoxGeometry(TW * 0.42, TD * 0.42, TH * 0.42);
      this.wallMat = new THREE.MeshStandardMaterial({ color: this.backColor, roughness: 0.4 });
    }
    this.wallMat.color.set(this.backColor);
    const per = Math.ceil(n / 4);
    let k = 0;
    for (let side = 0; side < 4 && k < n; side++) {
      for (let i = 0; i < per && k < n; i++, k++) {
        for (let lvl = 0; lvl < 2; lvl++) {
          const m = new THREE.Mesh(this.wallGeo, this.wallMat);
          const x = -2.0 + (i / Math.max(per - 1, 1)) * 4.0;
          const p = new THREE.Vector3(x, 0.5 + 0.17 + lvl * 0.34, 2.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), side * Math.PI / 2);
          m.position.copy(p);
          m.rotation.y = side * Math.PI / 2;
          m.castShadow = true;
          this.wallGroup.add(m);
        }
      }
    }
  }

  // ======== 特效 ========
  confetti(n = 220) {
    if (this.low) n = Math.min(n, 50);
    const geo = new THREE.PlaneGeometry(0.25, 0.4);
    const cols = [0xff5252, 0xffd740, 0x69f0ae, 0x40c4ff, 0xe040fb, 0xffffff];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide }));
      m.position.set((Math.random() - .5) * 20, 14 + Math.random() * 8, (Math.random() - .5) * 20);
      m.userData = { v: new THREE.Vector3((Math.random() - .5) * 3, -2 - Math.random() * 3, (Math.random() - .5) * 3), spin: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), life: 5 };
      this.scene.add(m);
      this.particles.push(m);
    }
  }
  bump(power = 0.35) { this.shake = Math.max(this.shake, power); }

  // 座位在螢幕上的位置（給 HUD 丟表情用）
  seatScreen(rel) {
    const p = this.place(rel, 0, 1.5, 10.5, new THREE.Euler()).p.project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
  }

  frame() {
    this.clock.update();
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const now = performance.now();
    let active = this.dirty;
    this.dirty = false;
    for (const o of this.tiles.values()) {
      const a = o.anim;
      if (a) {
        active = true;
        let k = Math.min(1, (now - a.t0) / a.dur);
        const e = 1 - Math.pow(1 - k, 3);
        o.grp.position.lerpVectors(a.p0, a.p1, e);
        o.grp.position.y += Math.sin(Math.PI * k) * a.arc;
        o.grp.quaternion.slerpQuaternions(a.q0, a.q1, e);
        o.grp.scale.setScalar(a.s0 + (a.s1 - a.s0) * e);
        if (k >= 1) o.anim = null;
      } else if (o.spin && !this.low) {
        o.grp.rotation.y += dt * 1.2;
        active = true;
      }
      if (o.anim) active = true;
    }
    if (this.marker.visible && this.markerPos) {
      const y = this.low ? 1.7 : 1.6 + Math.sin(now / 200) * 0.2;
      if (!this.low || this.marker.position.x !== this.markerPos.x || this.marker.position.z !== this.markerPos.z || this.marker.position.y !== y) active = true;
      this.marker.position.set(this.markerPos.x, y, this.markerPos.z);
    }
    if (this.particles.length) active = true;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const m = this.particles[i], u = m.userData;
      m.position.addScaledVector(u.v, dt);
      m.rotation.x += u.spin.x * dt; m.rotation.y += u.spin.y * dt;
      u.life -= dt;
      if (u.life <= 0 || m.position.y < -1) { this.scene.remove(m); m.material.dispose(); this.particles.splice(i, 1); }
    }
    if (this.controls.update()) active = true;
    if (this.shake > 0.001) active = true;
    if (!active) return;
    if (this.shake > 0.001) {
      const off = new THREE.Vector3((Math.random() - .5) * this.shake, (Math.random() - .5) * this.shake, (Math.random() - .5) * this.shake);
      this.camera.position.add(off);
      this.renderer.render(this.scene, this.camera);
      this.camera.position.sub(off);
      this.shake *= 0.88;
    } else this.renderer.render(this.scene, this.camera);
  }
}
