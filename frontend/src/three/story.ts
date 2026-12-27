import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/** The start page's 3D story: the report, its mismatch, the clash, and the mark. Loaded only on devices that can run it. */
export type Story = { stop: () => void; busy: (on: boolean) => void };
type Options = {
  host: HTMLElement;                       // the canvas goes in here and fills it
  progress: () => number;                  // where the reader is, 0 to 3
  onScroll: (p: number) => void;           // called every frame, so the words move with the picture
  onReady: () => void;
  onSlow: () => void;                      // it can't keep up
  intro: boolean;
};

const AMBER = "#f0a844", INK = "#101a2e", GREEN = "#4cc38a", RED = "#ff6f61";
const FONT = '"Anek Latin", Arial, sans-serif';
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a: number, b: number, t: number) => a + (b - a) * t, ease = (t: number) => t * t * (3 - 2 * t);
/** Rises past 1 and settles: used for things that land or pop. */
const back = (t: number) => { t = clamp(t); return 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2; };
const bounce = (t: number) => { t = clamp(t); const n = 7.5625, d = 2.75; return t < 1 / d ? n * t * t : t < 2 / d ? n * (t -= 1.5 / d) * t + .75 : t < 2.5 / d ? n * (t -= 2.25 / d) * t + .9375 : n * (t -= 2.625 / d) * t + .984375; };
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

export async function startStory({ host, progress, onScroll, onReady, onSlow, intro: welcome }: Options): Promise<Story> {
  // The labels are drawn once onto the shapes, so the font has to be there first.
  await Promise.all([700, 600, 500].map(w => document.fonts.load(`${w} 40px "Anek Latin"`))).catch(() => {});
  const canvas = document.createElement("canvas");
  canvas.className = "story-canvas"; canvas.setAttribute("aria-hidden", "true"); canvas.dataset.cursor = "drag";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.transmissionResolutionScale = 0.6;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;

  /* ---------- helpers ---------- */
  function paint(w: number, h: number, draw: Draw) {
    const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")!, w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
  }
  scene.background = paint(64, 512, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, "#0e1729"); l.addColorStop(.55, "#17233d"); l.addColorStop(1, "#0d1526"); g.fillStyle = l; g.fillRect(0, 0, w, h); });
  const text = (g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color = INK, weight = 700, align: CanvasTextAlign = "left") => { g.font = `${weight} ${size}px ${FONT}`; try { g.fontStretch = weight >= 700 ? "semi-condensed" : "normal"; } catch {} g.fillStyle = color; g.textAlign = align; g.textBaseline = "alphabetic"; g.fillText(s, x, y); return g.measureText(s).width; };
  const pill = (g: CanvasRenderingContext2D, s: string, right: number, y: number, bg: string, fg: string, size = 34) => { g.font = `700 ${size}px ${FONT}`; const w = g.measureText(s).width + size * 1.3; g.fillStyle = bg; g.beginPath(); g.roundRect(right - w, y, w, size * 1.75, 99); g.fill(); text(g, s, right - w / 2, y + size * 1.22, size, fg, 700, "center"); };
  function slab(w: number, h: number, r: number, d: number, bevel = 0.045) {
    const s = new THREE.Shape(), x = -w / 2 + bevel, y = -h / 2 + bevel, W = w - bevel * 2, H = h - bevel * 2; r = Math.min(r, W / 2, H / 2);
    s.moveTo(x + r, y); s.lineTo(x + W - r, y); s.absarc(x + W - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + W, y + H - r); s.absarc(x + W - r, y + H - r, r, 0, Math.PI / 2);
    s.lineTo(x + r, y + H); s.absarc(x + r, y + H - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 28 }); g.translate(0, 0, -(d - bevel * 2) / 2); return g;
  }
  const solid = (color: string, o: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .42, clearcoat: .5, clearcoatRoughness: .35, ...o });
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m; };
  const face = (w: number, h: number, z: number, map: THREE.Texture) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false, depthWrite: false })); m.position.z = z; m.renderOrder = 3; return m; };

  /* ---------- light ---------- */
  const key = new THREE.DirectionalLight("#fff3df", 2.3); key.position.set(-5, 8, 9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 7; key.shadow.bias = -.0004; key.shadow.normalBias = .03;
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 }); scene.add(key, new THREE.HemisphereLight("#a9bfe8", "#1a2238", .7));
  const glow = new THREE.PointLight(AMBER, 34, 16, 1.7); scene.add(glow);

  /* ---------- the sun ---------- */
  const sun = new THREE.Group(); scene.add(sun);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(2.7, 64, 48), new THREE.MeshBasicMaterial({ toneMapped: false, map: paint(8, 512, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(.1, "#ffc266"); l.addColorStop(.5, "#e8973a"); l.addColorStop(.85, "#b45f18"); g.fillStyle = l; g.fillRect(0, 0, w, h); }) }));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .5, map: paint(256, 256, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(.3, "rgba(240,150,50,.55)"); r.addColorStop(1, "rgba(240,150,50,0)"); g.fillStyle = r; g.fillRect(0, 0, w, w); }) }));
  halo.scale.setScalar(10.5); halo.position.z = -.6; sun.add(halo, ball);

  /* ---------- scene 1: the report and its findings ---------- */
  const hero = new THREE.Group(); scene.add(hero);
  const report = new THREE.Group(); hero.add(report);
  report.add(mesh(slab(3.3, 4.1, .34, .26), solid("#fff1dc")));
  report.add(face(3.3, 4.1, .134, paint(990, 1230, g => {
    text(g, "CodeSprint Demo 2027", 86, 158, 76); text(g, "by Sample Tech Club", 86, 220, 44, "#3b4861", 500);
    g.fillStyle = "#ffdf9f"; g.fillRect(0, 290, 990, 270); text(g, "3", 82, 498, 220, INK, 800); text(g, "things to sort out", 232, 412, 60); text(g, "before you register", 232, 484, 60);
    [["Deadline", "10 Mar 2027"], ["Entry fee", "Free"], ["Team size", "2–4 or 1–3?"], ["Travel and stay", "Not stated"]].forEach(([k, v], i) => { const y = 670 + i * 136; text(g, k, 86, y, 50, "#3b4861", 500); text(g, v, 904, y, 54, INK, 700, "right"); if (i < 3) { g.fillStyle = "#101a2e26"; g.fillRect(86, y + 44, 818, 3); } });
  })));
  const chips = ([["Venue", "Changed", "#fff1d6", "#9a4e0b", "Online → Pune", [-2.55, 1.62, .7], .22], ["Final round", "Clash", "#fbeae6", "#b23a2e", "Maths exam, 14 March", [2.62, 1.95, .35], -.22], ["Organiser", "Sources", "#e8f4ee", "#246a4c", "3 past events found", [-2.5, -1.15, 1.0], .28], ["Team size", "Mismatch", "#fbeae6", "#b23a2e", "2–4 or 1–3?", [2.6, -1.0, .8], -.28]] as [string, string, string, string, string, [number, number, number], number][]).map(([name, tag, bg, fg, value, at, yaw], i) => {
    const g = new THREE.Group();
    g.add(mesh(slab(2.5, .86, .43, .24, .07), new THREE.MeshPhysicalMaterial({ color: "#dfe8ff", transmission: .9, thickness: .5, roughness: .24, ior: 1.24, clearcoat: 1, clearcoatRoughness: .1, attenuationColor: "#7d96cf", attenuationDistance: 5, specularIntensity: 1, envMapIntensity: 1.7, emissive: "#2a3d6e", emissiveIntensity: .5 })));
    g.add(face(2.5, .86, .125, paint(1000, 344, c => { c.fillStyle = "rgba(18,30,58,.5)"; c.beginPath(); c.roundRect(20, 20, 960, 304, 152); c.fill(); text(c, name, 118, 134, 54, "#e6ecf8", 600); pill(c, tag, 896, 66, bg, fg, 42); text(c, value, 118, 252, 76, "#fff"); })));
    g.userData = { at: new THREE.Vector3(...at), yaw, i, hot: 0, says: tag === "Clash" ? "clash" : tag === "Sources" ? "match" : "mismatch" }; hero.add(g); return g;
  });

  const scan = new THREE.Mesh(new THREE.BoxGeometry(3.5, .035, .05), new THREE.MeshBasicMaterial({ color: AMBER, toneMapped: false })); scan.position.z = .19; scan.visible = false; report.add(scan);

  /* ---------- scene 2: the report opens into two sources ---------- */
  const book = new THREE.Group(); scene.add(book);
  const ROWS = [["Deadline", "10 Mar 2027", "10 Mar 2027"], ["Entry fee", "Free", "Free"], ["Team size", "2–4", "1–3"], ["Venue", "Pune", "Pune"]], rowY = (i: number) => .86 - i * .82;
  const sheet = (title: string, col: number, color: string) => { const g = new THREE.Group(); g.add(mesh(slab(2.35, 4.2, .28, .2), solid(color)));
    g.add(face(2.35, 4.2, .104, paint(822, 1470, c => { text(c, title, 72, 170, 92); ROWS.forEach((r, i) => { const y = 735 - rowY(i) * 350, odd = r[1] !== r[2]; if (odd) { c.fillStyle = "#ffdf9f"; c.beginPath(); c.roundRect(36, y - 118, 750, 236, 36); c.fill(); } text(c, r[0], 72, y - 24, 50, "#3b4861", 500); text(c, r[col], 72, y + 62, 84, odd ? "#9a4e0b" : INK); }); }))); book.add(g); return g; };
  const listed = sheet("Listed", 1, "#fff6e8"), official = sheet("Official", 2, "#fff6e8");
  const links = ROWS.map((r, i) => {
    const same = r[1] === r[2], g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: same ? GREEN : RED, emissive: same ? GREEN : RED, emissiveIntensity: .55, roughness: .35 });
    const rod = (len: number) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(.045, len, 6, 14), mat); m.rotation.z = Math.PI / 2; m.castShadow = true; return m; };
    if (same) g.add(rod(1.3)); else { const a = rod(.24), b = rod(.24); a.position.set(-.47, .05, 0); a.rotation.z += .32; b.position.set(.47, -.05, 0); b.rotation.z += .32; g.add(a, b);
      const knob = mesh(new THREE.SphereGeometry(.27, 40, 28), solid(RED, { emissive: RED, emissiveIntensity: .25 })); g.add(knob, face(.44, .44, .29, paint(256, 256, c => { c.strokeStyle = "#fff"; c.lineWidth = 26; c.lineCap = "round"; for (const [a, b, d, e] of [[66, 104, 190, 104], [66, 154, 190, 154], [160, 58, 98, 200]]) { c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); } }))); }
    g.position.set(0, rowY(i), .1); g.userData = { i, same }; book.add(g); return g;
  });

  /* ---------- scene 3: days as blocks ---------- */
  const days = new THREE.Group(); scene.add(days);
  const flat = (w: number, d: number, y: number, map: THREE.Texture) => { const m = face(w, d, 0, map); m.rotation.x = -Math.PI / 2; m.position.y = y; return m; };
  const tiles = [9, 10, 11, 12, 13, 14, 15].map((n, i) => { const g = new THREE.Group(), hit = n === 14, geo = slab(.93, 2.7, .16, .2); geo.rotateX(-Math.PI / 2);
    g.add(mesh(geo, solid(hit ? "#5a2f3d" : "#26365c", { roughness: .55 }))); const label = flat(.93, .6, .104, paint(372, 240, c => { text(c, String(n), 186, 130, 118, hit ? "#ffb3aa" : "#fff", 700, "center"); text(c, "Mar", 186, 196, 54, hit ? "#ffb3aa" : "#b3bdd0", 500, "center"); })); label.position.z = .98; g.add(label); g.position.x = i - 3; days.add(g); return g; });
  const block = (len: number, x: number, z: number, h: number, color: string, label: string, ink: string, slide = 0) => { const g = new THREE.Group(), geo = slab(len - .12, .78, .15, h, .05); geo.rotateX(-Math.PI / 2); g.add(mesh(geo, solid(color)));
    const w = Math.max(len - .12, .9), top = flat(w, .78, h / 2 + .006, paint(Math.round(w * 400), 312, (c, W) => { const lines = label.split("\n"), size = 100; lines.forEach((s, i) => text(c, s, W / 2 + slide * 400, 156 + size * .32 + (i - (lines.length - 1) / 2) * size * .98, size, ink, 700, "center")); })); g.add(top); g.position.set(x, 0, z); g.userData = { rest: .1 + h / 2 }; days.add(g); return g; };
  const reg = block(1, -2, -.1, .3, "#8a99ba", "Entry\ncloses", INK), final = block(2, 1.5, -.1, .52, "#fff1dc", "Final\nround", INK, -.5), exam = block(1, 2, -.1, .52, "#ff7d70", "Maths\nexam", "#3a0f0a");
  exam.userData.rest = .1 + .52 + .27;

  /* ---------- scene 4: the mark ---------- */
  const mark = new THREE.Group(); scene.add(mark);
  mark.add(mesh(slab(2.7, 2.7, .82, .75, .13), solid(AMBER, { roughness: .5, clearcoat: .35, clearcoatRoughness: .4, envMapIntensity: .45 })));
  const P = [[-.72, -.02], [-.2, -.55], [.78, .56]].map(([x, y]) => new THREE.Vector3(x, y, .44));
  for (const [a, b] of [[P[0], P[1]], [P[1], P[2]]]) { const v = b.clone().sub(a), m = mesh(new THREE.CapsuleGeometry(.155, v.length(), 10, 24), solid(INK, { roughness: .3 })); m.position.copy(a).addScaledVector(v, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); mark.add(m); }

  /* ---------- where things are, scene by scene ---------- */
  const SHOTS = [{ pos: [0, .3, 14], look: [0, .15, 0], sun: [.1, -.1, -3.6, 1] }, { pos: [0, .7, 13.4], look: [0, 0, 0], sun: [0, -.9, -5, .9] }, { pos: [-1.2, 11, 8.6], look: [0, 0, .15], sun: [-1.5, -7.5, -6, 1] }, { pos: [0, .5, 12.5], look: [0, 0, 0], sun: [1.5, 1.2, -7, 1] }];
  let slow = 0, seen = 0, stuck = 0;
  let W = 1, H = 1;
  const tall = () => W <= 820 && H > W;
  function size() {
    W = host.clientWidth || 1; H = host.clientHeight || 1; renderer.setPixelRatio(Math.min(devicePixelRatio, tall() ? 1.75 : 2)); renderer.setSize(W, H, false); camera.aspect = W / H;
    // The words sit on the left (or on top, on a phone), so the picture moves over to give them room.
    if (tall()) camera.setViewOffset(W, H, 0, -H * .2, W, H); else camera.setViewOffset(W, H, -W * .2, 0, W, H);
    camera.updateProjectionMatrix();
  }
  const fit = new ResizeObserver(size); fit.observe(host); size();

  /* ---------- input ---------- */
  const mouse = new THREE.Vector2(9, 9), lean = new THREE.Vector2(), turn = new THREE.Vector2(), ray = new THREE.Raycaster();
  let grab: { x: number; y: number; px: number; py: number } | null = null, checking = false;
  const quit = new AbortController(), on = { signal: quit.signal };
  addEventListener("pointermove", e => {
    if (e.pointerType === "mouse") { const r = host.getBoundingClientRect(); mouse.set((e.clientX - r.left) / W * 2 - 1, 1 - (e.clientY - r.top) / H * 2); }
    if (grab) { turn.x = clamp(grab.x + (e.clientX - grab.px) * .006, -1.1, 1.1); turn.y = clamp(grab.y + (e.clientY - grab.py) * .004, -.5, .5); }
  }, on);
  canvas.addEventListener("pointerdown", e => { grab = { x: turn.x, y: turn.y, px: e.clientX, py: e.clientY }; canvas.setPointerCapture(e.pointerId); canvas.dataset.drag = ""; }, on);
  for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) canvas.addEventListener(n, () => { grab = null; delete canvas.dataset.drag; }, on);

  /* ---------- every frame ---------- */
  let p = progress(), last = 0, first = true; const v = new THREE.Vector3(), w2 = new THREE.Vector3(), born = performance.now();
  const near = (i: number) => ease(clamp(1.22 - Math.abs(p - i) * 2.4));      // one scene is gone before the next arrives
  function frame(now: number) {
    if (document.hidden) { last = now; return; }
    const gap = now - last, dt = Math.min(.05, gap / 1000 || .016); last = now; const t = now / 1000, intro = welcome ? (now - born) / 1000 : 9;
    // Always full quality: a blurry picture is worse than the plain hero. The first second is spent setting up;
    // after that, about four seconds of real stutter means this device should have the plain one.
    if (++seen > 40) { slow = mix(slow, Math.min(gap, 400), .08); if (slow > 45) { if (++stuck > 80) { onSlow(); stuck = -1e9; } } else stuck = Math.max(0, stuck - 1); }
    p = mix(p, progress(), 1 - Math.exp(-dt * 5.5));
    if (!grab) turn.multiplyScalar(Math.exp(-dt * 2.2));
    if (mouse.x < 5) lean.lerp(mouse, 1 - Math.exp(-dt * 3));
    const i = Math.min(2, Math.floor(p)), f = ease(clamp(p - i)), A = SHOTS[i], B = SHOTS[i + 1], far = tall() ? 1.62 : camera.aspect < 1.45 ? 1.45 / camera.aspect : 1;
    v.fromArray(A.look).lerp(w2.fromArray(B.look), f); camera.position.fromArray(A.pos).lerp(w2.fromArray(B.pos), f).sub(v).multiplyScalar(far).add(v); camera.position.x += lean.x * .5; camera.position.y += lean.y * .32; camera.lookAt(v);
    sun.position.set(mix(A.sun[0], B.sun[0], f), mix(A.sun[1], B.sun[1], f), mix(A.sun[2], B.sun[2], f)); const rise = back(intro / 1.1); sun.position.y -= (1 - rise) * 3.5; glow.position.copy(sun.position).add(w2.set(0, .6, 2.9));

    const h = near(0), b = near(1), d = near(2), m = near(3);
    hero.visible = h > .002; book.visible = b > .002; days.visible = d > .002; mark.visible = m > .002;
    const spin = (g: THREE.Object3D, y = 0, x = 0) => { g.rotation.set(x + turn.y, y + turn.x, 0); };
    // 1. The report comes up from below, its findings spring out of it, and all of it folds away as you go on.
    spin(hero, -.3 + lean.x * .12, -lean.y * .05); const up = back((intro - .2) / 1); report.position.set(0, (up - 1) * 6 + Math.sin(t * .8) * .05, 0); report.scale.setScalar(mix(.25, 1, h)); hero.scale.setScalar(tall() ? .8 : .84);
    if (!grab && mouse.x < 5) { ray.setFromCamera(mouse, camera); } const hit = mouse.x < 5 && hero.visible && !grab ? ray.intersectObjects(chips, true)[0]?.object.parent : null;
    for (const c of chips) { const u = c.userData, out = back((intro - .85 - u.i * .12) / .8) * h; u.hot = mix(u.hot, c === hit ? 1 : 0, 1 - Math.exp(-dt * 9)); c.position.copy(u.at).multiplyScalar(out); c.position.y += Math.sin(t * .9 + u.i * 1.7) * .07 * h; c.position.z += u.hot * .55; c.rotation.set(0, u.yaw * (1 - u.hot * .7), Math.sin(t * .7 + u.i) * .02); c.scale.setScalar(Math.max(.001, clamp(out, 0, 1.2) * (1 + u.hot * .07))); }
    scan.visible = checking; scan.position.y = 1.85 - (t * .9 % 1) * 3.7;
    canvas.style.cursor = hit ? "pointer" : ""; canvas.dataset.cursor = hit ? hit.userData.says : "drag";
    // 2. One report becomes two, facing each other, and the rows find their match.
    spin(book, lean.x * .08); const open = back(b); listed.position.set(mix(0, -1.92, open), 0, mix(0, .25, open)); listed.rotation.y = mix(0, .5, open); official.position.set(mix(0, 1.92, open), 0, mix(-.25, .25, open)); official.rotation.y = mix(0, -.5, open); book.scale.setScalar(mix(.7, 1, b)); 
    for (const l of links) { const s = back((b - .62 - l.userData.i * .07) / .2); l.visible = s > .01; l.scale.setScalar(Math.max(.001, s)); if (!l.userData.same) l.position.y = rowY(l.userData.i) + Math.sin(t * 3) * .025; }
    // 3. The days lay themselves out, then the exam drops onto the final.
    spin(days, -.1 + lean.x * .06); days.scale.setScalar(.86); tiles.forEach((g, n) => { const s = back((d - .15 - n * .05) / .35); g.position.y = (s - 1) * 1.6; g.scale.setScalar(Math.max(.001, s)); });
    for (const [g, from] of [[reg, .42], [final, .5], [exam, .7]] as [THREE.Group, number][]) { const s = clamp((d - from) / .28); g.visible = s > 0; g.position.y = g.userData.rest + (1 - bounce(s)) * 3.4; } exam.rotation.y = (1 - bounce(clamp((d - .7) / .28))) * .5;
    // 4. Back together, as the mark.
    spin(mark, (1 - m) * -4 + (-.42 + Math.sin(t * .6) * .3) + lean.x * .25, -.08 - lean.y * .15); mark.scale.setScalar(Math.max(.001, back(m))); mark.position.y = Math.sin(t * .9) * .07;

    onScroll(p);
    renderer.render(scene, camera);
    if (first) { first = false; onReady(); }
  }

  // Nothing is drawn while the story is off screen.
  const watch = new IntersectionObserver(([e]) => { last = performance.now(); seen = Math.min(seen, 10); renderer.setAnimationLoop(e.isIntersecting ? frame : null); });
  host.append(canvas); watch.observe(host);
  return {
    busy: on => { checking = on; },
    stop() {
      quit.abort(); watch.disconnect(); fit.disconnect(); renderer.setAnimationLoop(null);
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const x of [m.material ?? []].flat()) { (x as THREE.MeshBasicMaterial).map?.dispose(); x.dispose(); } });
      scene.environment?.dispose(); (scene.background as THREE.Texture).dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}
