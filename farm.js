/* Island City: one living world map (Clash-of-Clans style).
   The map art has no player buildings. Your house, corn plots and the market are drawn on top
   from your real game state: a Lv1 house is a tiny hut on the map and it grows when you upgrade.
   Server (Cloudflare Worker, Bank Durable Object): GET /api/farm, POST /api/farm/act {a,i,n,to}, GET /api/farm/top */
(function () {
  const tg = window.Telegram?.WebApp;
  const API = (window.VIDEOSPACE_CONFIG?.GAME_API_URL || "").replace(/\/$/, "");
  const A = "assets/farm/";
  const V = "?v=12";
  const COIN = '<img src="assets/coin.png" class="if-coin" alt="">';
  let S = null, zoom = 2, timer = 0, busy = false, modal = "", sellN = 5, fxFrame = 0, fxObserver = null;

  /* World layout, in percent of the map image (768x1376). */
  const HOUSE = { x: 30, base: 50, w: (lv) => 10 + lv * 1.4 };        // centre x, bottom y, width by level
  /* The four stalls already drawn on the market plaza: two open, two kept for future features. */
  const SHOPS = [
    { id: "crops", name: "Crops shop", x: 68.5, y: 45.9 },
    { id: "meat", name: "Chicken & Pork shop", x: 81.8, y: 45.8 },
    { id: "s3", name: "Shop", x: 61.6, y: 48.3, locked: true },
    { id: "s4", name: "Shop", x: 88.3, y: 47.6, locked: true },
  ];
  /* Plots: players place them anywhere on the farm island grass (build mode). */
  const PW = 11.5, PH = 4.53;                                             // plot size, % of map width / height
  const AREA = { x0: 20, x1: 90, y0: 60.5, y1: 76 };                   // same bounds the server checks
  const MASK = { x0: 150, y0: 800, cell: 4, nx: 150, ny: 70, bits: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4P8fAAAAAAAAAAAAAAAAAAAAwP//BwAAAAAAAAAAAAAAAAAAAP7//QEAIAAAAAAAAAAAAAAAAMD//uMHAP4AAAAAAAAAAAAAAADw////DwB/AAAAAAAAAAAAAADg/P///w/MBwAAAAAAAAAAAAAA+P/////D/wAAAAAAAAAAAAAAQPz/////+z8AEAAAAAAAAAAAABz///////8fAB4AAAAAAAAAAICP////////HwAeAAAAAAAAAADwg/////////+DDwAAAAAAAAAA/oD/////////+w8AAAAAAAAAgCH+//////////8HAAAAAAAAADDw////////////BwAAAAAAAAAe/////////////wMAAAAAAACA//////////////8DAAAAAAAA8P//////////////BwAAAAAAAP7//////////////z8AAAAAAID3////////////////AwAAAABw8v//////////////xwEAAAAA/v////////////////AHAAAAgP///////////////3/wAQAAAPD///////////////8PPgYAAAD8////////////////34cHAACA///////////////////wAQAAoP////////////////8H/AAAAIj/////////////////Dz4AAADw/////////////////38eAAAA8P////////////////8DBwAAAPj///////////////9/4AEAAAD+////////////////PzgAAGDg/////////////////x8PAAD8////////////////////AwAAP///////////////////fwAAYD/+/////////////////x8AAGiO//////////////////8DAACA/////////////////+B/AAAA+P///////////////x/4HwAAAPD////////////////H/wMAAMD78////////////////38AAIDhf/j///////////////sPAABg5B/4////////////////AQAALucf/v//////////////fwAAgI//Af/////////////v/w8AAODj//H///////////////8BAAD48f///////////////4E/AAAAfvj//////////////3z4BwAAAD/c+////////////x8P8AAAAMAP8Pn///////////8DAAwAAADg4QT8/////////v/PANABAAAA8B8Av/7/////T///MQA/AAAAAPwPwOf////////////4AQAAAAD8H/z/////////////HwAAAAAA+P///////////////wAAAAAAAAD//////////////wMAAAAAAAAAAAA+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" }; // farm-island grass, 4px cells
  const maskBits = (() => { const b = atob(MASK.bits), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; })();
  function isGrass(xp, yp) {
    const cx = Math.floor((xp * 7.68 - MASK.x0) / MASK.cell), cy = Math.floor((yp * 13.76 - MASK.y0) / MASK.cell);
    if (cx < 0 || cy < 0 || cx >= MASK.nx || cy >= MASK.ny) return false;
    const i = cy * MASK.nx + cx; return !!(maskBits[i >> 3] & (1 << (i & 7)));
  }
  function spotOk(x, y, self) {
    if (!(x >= AREA.x0 && x + PW <= AREA.x1 && y >= AREA.y0 && y + PH <= AREA.y1)) return false;
    let bad = 0, all = 0;
    for (let gx = x + PW * 0.04; gx <= x + PW * 0.96; gx += 0.5) for (let gy = y + PH * 0.05; gy <= y + PH * 0.97; gy += 0.3) { all++; if (!isGrass(gx, gy)) bad++; }
    if (bad / all > 0.15) return false;
    return !S.plots.some((p, k) => p.owned && k !== self && p.x != null && Math.abs(p.x - x) < PW + 0.8 && Math.abs(p.y - y) < PH + 0.4);
  }
  function firstFree() {
    for (let y = AREA.y0; y + PH <= AREA.y1; y += 0.5) for (let x = AREA.x0; x + PW <= AREA.x1; x += 0.5) if (spotOk(x, y, -1)) return { x, y };
    return null;
  }
  let edit = false, sel = -1, ghost = null, drag = null;
  const LOCKED = [
    { name: "Jungle", x: 25, y: 13 }, { name: "Lighthouse", x: 85, y: 12 }, { name: "Coop Isle", x: 53, y: 29 },
    { name: "Windmill", x: 12, y: 33 }, { name: "Ranch", x: 86, y: 33 }, { name: "Mine", x: 11, y: 64 },
    { name: "Sand Isle", x: 91, y: 79 }, { name: "Fishing Isle", x: 53, y: 82 },
  ];
  const HOME_FOCUS = { x: 45, y: 60 };

  const css = `
  #if-root{position:fixed;inset:0;z-index:200;overflow:hidden;background:#27b7cf;user-select:none;-webkit-user-select:none}
  #if-root img{-webkit-user-drag:none;user-select:none}
  body.if-open{overflow:hidden}body.if-open #csl-nav,body.if-open #cc-pill{display:none!important}
  .if-apps{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:16px 10px;padding:16px 4px}
  .if-app{border:0;background:none;padding:0;display:flex;flex-direction:column;align-items:center;gap:7px;color:var(--text);font-size:13px;font-weight:700}
  .if-app img{width:72px;height:72px;border-radius:18px;box-shadow:0 6px 16px rgba(0,0,0,.28);transition:transform .15s}
  .if-app:active img{transform:scale(.92)}
  .if-coin{width:16px;height:16px;vertical-align:-3px}
  .if-top{position:absolute;left:8px;right:8px;top:calc(8px + env(safe-area-inset-top,0px));z-index:6;display:flex;gap:6px;align-items:center}
  .if-chip{display:flex;align-items:center;gap:4px;padding:5px 10px;border-radius:999px;background:rgba(10,20,30,.62);backdrop-filter:blur(6px);color:#fff;font-weight:800;font-size:13px;border:1px solid rgba(255,255,255,.15)}
  .if-x{margin-left:auto;width:36px;height:36px;flex:none;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(10,20,30,.62);color:#fff;font-size:18px;font-weight:800}
  .if-bar{position:absolute;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));z-index:6;display:flex;gap:6px;padding:6px;border-radius:18px;background:rgba(10,20,30,.62);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.14)}
  .if-bar button{flex:1;border:0;border-radius:13px;background:none;color:#dfe9ef;font-size:11px;font-weight:700;padding:5px 0;display:flex;flex-direction:column;align-items:center;gap:1px}
  .if-bar button i{font-style:normal;font-size:20px;line-height:1.1}
  .if-zoom{position:absolute;right:8px;top:calc(56px + env(safe-area-inset-top,0px));z-index:6;display:flex;flex-direction:column;gap:6px}
  .if-zoom button{width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(10,20,30,.62);color:#fff;font-size:20px;font-weight:800}
  .if-scroll{position:absolute;inset:0;overflow:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;touch-action:pan-x pan-y}
  .if-scroll::-webkit-scrollbar{display:none}
  .if-map{position:relative;margin:0 auto;font-size:calc(var(--z,2) * 5.5px)}
  .if-map>img.bg{display:block;width:100%;height:auto}
  .if-water{position:absolute;inset:0;pointer-events:none;background:linear-gradient(115deg,transparent 40%,rgba(255,255,255,.07) 50%,transparent 60%);background-size:300% 300%;animation:ifShine 7s linear infinite;mix-blend-mode:screen}
  .if-fx-canvas{position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;mix-blend-mode:screen}
  .if-sprites{position:absolute;inset:0;z-index:3;pointer-events:none;overflow:hidden}
  .if-sprite{position:absolute;display:block;height:auto;will-change:transform;transform-origin:50% 50%;pointer-events:none;filter:drop-shadow(0 .08em .12em rgba(0,0,0,.12))}
  .if-sprite.windmill{left:7.8125%;top:26.163%;width:14.584%;animation:ifWindmill 22s linear infinite}
  .if-sprite.boat-upper{left:56.641%;top:16.715%;width:9.766%;animation:ifBoatA 4.8s ease-in-out infinite}
  .if-sprite.boat-middle{left:58.594%;top:35.610%;width:9.115%;animation:ifBoatB 5.6s ease-in-out infinite}
  .if-sprite.pigs{left:79.8%;top:29.2%;width:11.8%;animation:ifAnimal 2.7s ease-in-out infinite}
  .if-sprite.cows{left:22.0%;top:36.0%;width:12.5%;animation:ifAnimal 3.4s ease-in-out infinite reverse}
  .if-sprite.palm{left:17.5%;top:68.0%;width:9.2%;animation:ifPalm 4.2s ease-in-out infinite}
  @keyframes ifWindmill{to{transform:rotate(360deg)}}
  @keyframes ifBoatA{0%,100%{transform:translate(0,0) rotate(-1deg)}50%{transform:translate(1.1%, -2.5%) rotate(1.5deg)}}
  @keyframes ifBoatB{0%,100%{transform:translate(0,0) rotate(1deg)}50%{transform:translate(-1.2%, -2%) rotate(-1.2deg)}}
  @keyframes ifAnimal{0%,100%{transform:translateY(0) rotate(0)}45%{transform:translateY(-1.2%) rotate(.6deg)}70%{transform:translateY(-.3%) rotate(-.4deg)}}
  @keyframes ifPalm{0%,100%{transform:rotate(-1deg)}50%{transform:rotate(1.4deg)}}
  @media(prefers-reduced-motion:reduce){.if-sprite{animation:none!important}}
  @keyframes ifShine{from{background-position:100% 0}to{background-position:-200% 0}}
  .if-obj{position:absolute;border:0;background:none;padding:0;transform:translateX(-50%)}
  .if-obj>img{display:block;width:100%;height:auto;filter:drop-shadow(0 .6em .6em rgba(0,0,0,.3))}
  .if-obj:active>img{transform:scale(.96)}
  .if-name{position:absolute;left:50%;top:100%;transform:translate(-50%,-40%);white-space:nowrap;padding:.25em .8em;border-radius:999px;font-size:1em;font-weight:900;display:flex;align-items:center;gap:.3em;box-shadow:0 .2em .6em rgba(0,0,0,.3)}
  .if-name.gold{background:linear-gradient(180deg,#ffd75e,#e99a12);color:#3b2400}
  .if-name.green{background:linear-gradient(180deg,#43c96b,#1f8f45);color:#fff}
  .if-up{display:inline-grid;place-items:center;width:1.4em;height:1.4em;border-radius:50%;background:#1f8f45;color:#fff;border:.12em solid #fff;font-size:.9em}
  .if-badge{position:absolute;left:50%;top:-.4em;transform:translateX(-50%);width:1.8em;height:1.8em;font-size:1em;font-weight:900;animation:ifBob 1s ease-in-out infinite}
  .if-shop{position:absolute;width:9%;height:7%;transform:translate(-50%,-50%);border:0;background:none;padding:0;border-radius:1em}
  .if-shop:active{background:rgba(255,255,255,.25)}
  .if-plot{position:absolute;width:${PW}%;aspect-ratio:119/84;border:0;background:none;padding:0}
  .if-plot>img.soil{position:absolute;inset:0;width:100%;height:100%}
  .if-plot>img.crop{position:absolute;left:7%;width:86%;bottom:8%;height:auto;pointer-events:none}
  .if-plot.movable{outline:.15em dashed rgba(255,255,255,.85);outline-offset:.1em;border-radius:.3em}
  .if-plot.ghost{z-index:5;touch-action:none;cursor:grab;border-radius:.3em;outline:.25em solid;outline-offset:.1em;animation:ifLift 1s ease-in-out infinite}
  .if-plot.ghost.ok{outline-color:#43e06b;background:rgba(67,224,107,.25)}
  .if-plot.ghost.bad{outline-color:#ff4b4b;background:rgba(255,75,75,.3)}
  @keyframes ifLift{50%{transform:translateY(-.3em)}}
  .if-gbtns{position:absolute;z-index:6;transform:translateX(-50%);display:flex;gap:.5em}
  .if-gbtns .if-btn{font-size:1.1em;padding:.5em .9em}
  .if-build{position:absolute;left:50%;transform:translateX(-50%);top:calc(52px + env(safe-area-inset-top,0px));z-index:6;display:flex;gap:6px;align-items:center;white-space:nowrap;padding:6px 8px 6px 12px;border-radius:14px;background:rgba(10,20,30,.72);color:#fff;font-size:12px;font-weight:700}
  .if-bar button.on{background:rgba(67,224,107,.3);color:#fff}
  .if-plot .lab{position:absolute;left:50%;bottom:-.6em;transform:translateX(-50%);white-space:nowrap;padding:.2em .6em;border-radius:999px;background:rgba(0,0,0,.62);color:#fff;font-size:.85em;font-weight:800;display:flex;align-items:center;gap:.2em;z-index:2}
  .if-plot .lab .if-coin{width:1.2em;height:1.2em;vertical-align:-.2em}
  .if-plot.ready .lab{background:linear-gradient(180deg,#ffd75e,#e99a12);color:#3b2400;animation:ifBob 1s ease-in-out infinite}
  .if-plot.empty .lab{background:rgba(31,143,69,.92)}
  .if-plot .wat{position:absolute;right:-.3em;top:-.2em;width:2.2em;height:2.2em;border-radius:50%;border:.15em solid #fff;background:linear-gradient(180deg,#5ec8ff,#1b7fd1);color:#fff;font-size:.9em;display:grid;place-items:center;z-index:3}
  .if-plot .wet{position:absolute;right:0;top:0;font-size:.9em;z-index:3}
  @keyframes ifBob{50%{transform:translate(-50%,-.3em)}}
  .if-lock{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;padding:.15em .6em;border-radius:999px;background:rgba(0,0,0,.5);color:#fff;font-size:.8em;font-weight:700;border:0;opacity:.85}
  .if-tip{position:absolute;transform:translate(-50%,0);z-index:4;white-space:nowrap;padding:.4em .9em;border-radius:1em;background:rgba(255,255,255,.95);color:#173b2a;font-weight:800;font-size:1em;box-shadow:0 .3em .8em rgba(0,0,0,.25);animation:ifBob2 1.4s ease-in-out infinite;pointer-events:none}
  @keyframes ifBob2{50%{transform:translate(-50%,-.3em)}}
  .if-pop{position:absolute;z-index:8;font-weight:900;font-size:18px;color:#fff;text-shadow:0 2px 6px #000;pointer-events:none;animation:ifUp 1.1s ease-out forwards}
  @keyframes ifUp{to{transform:translateY(-60px);opacity:0}}
  .if-modal{position:absolute;inset:0;z-index:15;background:rgba(0,0,0,.5);display:flex;align-items:flex-end}
  .if-panel{position:relative;margin:8px;margin-bottom:calc(8px + env(safe-area-inset-bottom,0px));width:calc(100% - 16px);max-height:82%;overflow:auto;border-radius:18px;padding:12px;background:rgba(12,22,30,.92);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.14);color:#fff}
  .if-panel h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:6px}
  .if-panel .hx{position:absolute;right:10px;top:8px;border:0;background:none;color:#fff;font-size:22px}
  .if-row{display:flex;align-items:center;gap:10px;padding:9px;border-radius:13px;background:rgba(255,255,255,.07);margin-bottom:7px}
  .if-row .ic{width:42px;height:42px;flex:none;border-radius:11px;background:rgba(255,255,255,.1);display:grid;place-items:center;font-size:22px;overflow:hidden}
  .if-row .ic img{width:100%;height:100%;object-fit:contain}
  .if-row .t{flex:1;min-width:0}.if-row .t b{display:block;font-size:14px}.if-row .t small{opacity:.75;font-size:12px}
  .if-btn{border:0;border-radius:11px;padding:9px 12px;font-weight:800;font-size:13px;color:#3b2400;background:linear-gradient(180deg,#ffd75e,#f0a91b);white-space:nowrap;display:flex;align-items:center;gap:4px}
  .if-btn.g{color:#fff;background:linear-gradient(180deg,#43c96b,#1f8f45)}
  .if-btn.b{color:#fff;background:linear-gradient(180deg,#5ec8ff,#1b7fd1)}
  .if-btn:disabled{opacity:.45;filter:grayscale(.5)}
  .if-step{display:flex;align-items:center;gap:4px}
  .if-step button{width:28px;height:28px;border-radius:8px;border:0;background:rgba(255,255,255,.15);color:#fff;font-weight:900}
  .if-step span{min-width:24px;text-align:center;font-weight:800}
  .if-in{width:100%;padding:9px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.3);color:#fff;font-size:14px;margin-bottom:7px}
  .if-house{text-align:center;margin:4px 0 10px}
  .if-house img{width:40%;height:auto;filter:drop-shadow(0 12px 12px rgba(0,0,0,.45))}
  .if-lb{list-style:none;margin:0;padding:0}
  .if-lb li{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;background:rgba(255,255,255,.06);margin-bottom:6px;font-size:14px}
  .if-lb li.me{background:rgba(255,215,94,.22);border:1px solid #ffd75e}
  .if-lb .r{width:26px;text-align:center;font-weight:900}.if-lb .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .if-load{position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-weight:700;padding:20px;text-align:center}
  .if-splash{position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#fff;background:radial-gradient(ellipse at 50% 35%,#36c6e0,#0b6f8c 55%,#073b52)}
  .if-splash img{width:120px;height:120px;border-radius:28px;box-shadow:0 14px 34px rgba(0,0,0,.4);animation:ifFloat 2.4s ease-in-out infinite}
  .if-splash h1{margin:6px 0 0;font:900 30px/1.1 system-ui,sans-serif;letter-spacing:.02em;text-shadow:0 3px 0 #0a4f66,0 6px 14px rgba(0,0,0,.35)}
  .if-prog{width:62%;max-width:260px;height:14px;border-radius:999px;background:rgba(0,0,0,.3);border:2px solid rgba(255,255,255,.5);overflow:hidden}
  .if-prog i{display:block;height:100%;width:0;background:linear-gradient(180deg,#ffe27a,#f0a91b);transition:width .25s}
  .if-splash small{font-weight:700;opacity:.85}
  .if-splash .if-x{position:absolute;right:8px;top:calc(8px + env(safe-area-inset-top,0px))}
  @keyframes ifFloat{50%{transform:translateY(-8px)}}
  `;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function toast(m) {
    const el = document.getElementById("toast"); if (!el) return;
    el.style.zIndex = 400;
    el.textContent = m; el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 2400);
  }
  function haptic(t = "light") { try { tg?.HapticFeedback?.impactOccurred(t); } catch {} }
  async function call(path, body) {
    const r = await fetch(API + path, {
      method: body ? "POST" : "GET", cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": tg?.initData || "" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error(d.error || "Network error");
    return d;
  }
  function setState(d) {
    S = d; S.skew = Date.now() - d.now;
    try { window.CityCoins?.set({ coins: d.coins }); } catch {}
  }
  const now = () => Date.now() - (S?.skew || 0);
  const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); const m = Math.floor(s / 60); return m ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`; };
  const owned = () => S.plots.filter((x) => x.owned).length;

  async function act(a, extra = {}, el) {
    if (busy) return; busy = true;
    try {
      const d = await call("/api/farm/act", { a, ...extra });
      setState(d); haptic(a === "harvest" || a === "upgrade" ? "medium" : "light");
      if (el && d.msg && !modal) pop(el, d.msg); else if (d.msg) toast(d.msg);
      draw();
    } catch (e) { toast(e.message); try { tg?.HapticFeedback?.notificationOccurred("error"); } catch {} }
    busy = false;
  }
  function pop(el, text) {
    const root = $("#if-root"); if (!root) return toast(text);
    const r = el.getBoundingClientRect(), R = root.getBoundingClientRect();
    const p = document.createElement("div"); p.className = "if-pop"; p.textContent = text;
    p.style.left = (r.left - R.left + r.width / 2 - 40) + "px"; p.style.top = (r.top - R.top) + "px";
    root.appendChild(p); setTimeout(() => p.remove(), 1100);
  }

  /* ---------- the world ---------- */
  function worldObjects() {
    const t = now(), lv = S.house, r = S.rules;
    const canUp = lv < r.houseMax && S.coins >= r.nextHouseCost;
    let h = `<button class="if-obj" data-house="1" style="left:${HOUSE.x}%;bottom:${100 - HOUSE.base}%;width:${HOUSE.w(lv)}%"><img src="${A}house${lv}.webp${V}" alt="My house">${canUp ? '<span class="if-up if-badge">↑</span>' : ""}</button>`;
    SHOPS.forEach((sh) => {
      h += `<button class="if-shop" data-shop="${sh.id}" style="left:${sh.x}%;top:${sh.y}%" aria-label="${sh.name}"></button>`;
      if (sh.locked) h += `<span class="if-lock" style="left:${sh.x}%;top:${sh.y - 4.5}%;pointer-events:none">🔒</span>`;
    });
    S.plots.forEach((p, k) => {
      if (!p.owned || p.x == null) return;
      if (edit && sel === k) return; // drawn as the ghost while moving
      let cls = "", crop = "", lab = "", extra = "";
      if (!p.planted) cls = "empty";
      else if (p.ready <= t) { cls = "ready"; crop = "c3"; lab = "🌽 Harvest"; }
      else {
        const prog = (t - p.planted) / Math.max(1, p.ready - p.planted);
        crop = prog < 0.5 ? "c1" : "c2";
        lab = `⏳ <span data-left="${p.ready}">${fmt(p.ready - t)}</span>`;
        extra = p.watered ? `<span class="wet">💧</span>` : `<span class="wat" data-water="${k}">💧</span>`;
      }
      if (edit) { lab = ""; extra = ""; cls += " movable"; }
      h += `<button class="if-plot ${cls}" data-plot="${k}" data-crop="${crop}" style="left:${p.x}%;top:${p.y}%"><img class="soil" src="${A}soil.webp${V}" alt="">${crop ? `<img class="crop" src="${A}${crop}.webp${V}" alt="">` : ""}${extra}${lab ? `<span class="lab">${lab}</span>` : ""}</button>`;
    });
    if (edit && ghost) {
      const ok = spotOk(ghost.x, ghost.y, sel === "new" ? -1 : sel), p = sel === "new" ? null : S.plots[sel];
      const crop = p && p.planted ? (p.ready <= t ? "c3" : (t - p.planted) / Math.max(1, p.ready - p.planted) < 0.5 ? "c1" : "c2") : "";
      h += `<div class="if-plot ghost ${ok ? "ok" : "bad"}" id="if-ghost" style="left:${ghost.x}%;top:${ghost.y}%"><img class="soil" src="${A}soil.webp${V}" alt="">${crop ? `<img class="crop" src="${A}${crop}.webp${V}" alt="">` : ""}</div>`;
      h += `<div class="if-gbtns" style="left:${ghost.x + PW / 2}%;top:${ghost.y + PH + 0.8}%"><button class="if-btn g" data-gok="1" ${ok ? "" : "disabled"}>${sel === "new" ? `✓ ${COIN}${S.rules.nextPlotPrice}` : "✓"}</button><button class="if-btn b" data-gno="1">✕</button></div>`;
    }
    LOCKED.forEach((l) => { h += `<button class="if-lock" data-locked="${l.name}" style="left:${l.x}%;top:${l.y}%">🔒 ${l.name}</button>`; });
    let tip = "";
    if (!S.harvests) {
      if (S.plots.some((p) => p.owned && p.planted && p.ready <= t)) tip = "👆 Tap the corn to harvest";
      else if (S.plots.some((p) => p.owned && p.planted)) tip = "💧 Water it to grow 2x faster";
      else if (S.seeds > 0) tip = "👆 Tap the plot to plant corn";
      else tip = "🏪 Buy seeds at the Market";
    }
    if (tip && !edit) h += `<div class="if-tip" style="left:47%;top:75.5%">${tip}</div>`;
    return h;
  }

  function shell() {
    const root = $("#if-root");
    root.innerHTML = `<div class="if-scroll" id="if-sc"><div class="if-map" id="if-map" style="width:${zoom * 100}%;--z:${zoom}"><img class="bg" src="${A}world-animated-base.webp${V}" alt="Island City"><div class="if-water"></div><canvas class="if-fx-canvas" id="if-fx" aria-hidden="true"></canvas><div class="if-sprites" aria-hidden="true"><img class="if-sprite windmill" src="${A}sprite-windmill-blades.webp${V}" alt=""><img class="if-sprite boat-upper" src="${A}sprite-boat-upper.webp${V}" alt=""><img class="if-sprite boat-middle" src="${A}sprite-boat-middle.webp${V}" alt=""><img class="if-sprite pigs" src="${A}sprite-pigs.webp${V}" alt=""><img class="if-sprite cows" src="${A}sprite-cows.webp${V}" alt=""><img class="if-sprite palm" src="${A}sprite-palm-small.webp${V}" alt=""></div><div id="if-objs"></div></div></div>
      <div class="if-top" id="if-hud"></div>
      <div class="if-zoom"><button data-z="1">+</button><button data-z="-1">−</button></div>
      <div class="if-bar"><button data-open="market"><i>🏪</i>Market</button><button data-house="1"><i>🏡</i>House</button><button data-edit="1" id="if-editbtn"><i>✏️</i>Build</button><button data-home="1"><i>🎯</i>My Island</button><button data-open="top"><i>🏆</i>Top</button></div>
      <div id="if-buildbar"></div>
      <div id="if-modal"></div>`;
    draw();
    startMapFx();
    requestAnimationFrame(() => focusHome());
  }
  function startMapFx() {
    const map = $("#if-map"), canvas = $("#if-fx"); if (!map || !canvas) return;
    if (fxFrame) cancelAnimationFrame(fxFrame); if (fxObserver) fxObserver.disconnect();
    const ctx = canvas.getContext("2d", { alpha: true });
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const glints = Array.from({length:42}, (_,i)=>({x:((i*97+31)%768),y:((i*173+83)%1376),r:1+(i%3)*.55,phase:i*.91}));
    const fish = Array.from({length:18},(_,i)=>({
      x:35+(i*113)%700, y:1110+(i*47)%250, speed:(i%2?1:-1)*(.45+(i%5)*.12),
      size:3.2+(i%4)*1.25, phase:i*.83, hue:[28,42,185,195,315][i%5]
    }));
    const bubbles = Array.from({length:24},(_,i)=>({x:18+(i*67)%730,y:1080+(i*59)%280,r:1+(i%3),phase:i*1.7}));
    const leafClusters = [[55,100],[112,145],[170,95],[208,180],[90,455],[185,495],[310,470],[420,520],[690,410],[735,465],[205,930],[665,950]];
    const leaves = Array.from({length:36},(_,i)=>{const c=leafClusters[i%leafClusters.length];return{x:c[0]+((i*17)%34)-17,y:c[1]+((i*11)%26)-13,phase:i*1.23,r:1.1+(i%3)*.45};});
    let dpr=1;
    const resize=()=>{const r=map.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);ctx.setTransform(dpr*r.width/768,0,0,dpr*r.height/1376,0,0);};
    resize(); if (window.ResizeObserver) {fxObserver=new ResizeObserver(resize);fxObserver.observe(map);}
    const t0=performance.now();
    const drawFish=(f,t)=>{
      const travel=((f.x+f.speed*t*13)%790+790)%790;
      const x=f.speed>0?travel:768-travel, y=f.y+Math.sin(t*1.8+f.phase)*5;
      ctx.save();ctx.translate(x,y);if(f.speed<0)ctx.scale(-1,1);
      ctx.globalAlpha=.82;ctx.fillStyle=`hsl(${f.hue} 85% 58%)`;
      ctx.beginPath();ctx.ellipse(0,0,f.size*1.45,f.size*.78,0,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.moveTo(-f.size*1.1,0);ctx.lineTo(-f.size*2.05,-f.size*.72*Math.sin(t*5+f.phase));ctx.lineTo(-f.size*2.05,f.size*.72*Math.sin(t*5+f.phase));ctx.closePath();ctx.fill();
      ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(f.size*.72,-f.size*.15,Math.max(.8,f.size*.16),0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#173b4b";ctx.beginPath();ctx.arc(f.size*.76,-f.size*.15,Math.max(.45,f.size*.08),0,Math.PI*2);ctx.fill();ctx.restore();
    };
    const frame=(now)=>{
      if (!canvas.isConnected) return;ctx.clearRect(0,0,768,1376);const t=(now-t0)/1000;
      // Sparkling sea highlights.
      glints.forEach(g=>{ctx.globalAlpha=.10+.25*(.5+.5*Math.sin(t*1.35+g.phase));ctx.fillStyle="#fff";ctx.beginPath();ctx.ellipse(g.x+Math.sin(t*.22+g.phase)*2,g.y,g.r*2.4,g.r*.55,0,0,Math.PI*2);ctx.fill();});
      // Flowing waterfall highlights near the jungle island.
      for(let i=0;i<18;i++){const y=188+((t*52+i*13)%138);const x=197+Math.sin(i*2.1+t*1.4)*6;ctx.globalAlpha=.18+.24*(i%3)/2;ctx.strokeStyle="#f4ffff";ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+3,y+5,x+1,y+11);ctx.stroke();}
      // Rotating lighthouse beam.
      ctx.save();ctx.translate(645,91);ctx.rotate(t*.42);ctx.globalAlpha=.15;const beam=ctx.createLinearGradient(0,0,150,0);beam.addColorStop(0,"rgba(255,246,190,.5)");beam.addColorStop(1,"rgba(255,246,190,0)");ctx.fillStyle=beam;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(150,-24);ctx.lineTo(150,24);ctx.closePath();ctx.fill();ctx.restore();
      // Small moving ripples around the harbor and islands.
      [[565,760],[704,825],[430,560],[370,1180],[92,900],[625,1210]].forEach((p,i)=>{const q=(t*19+i*17)%54;ctx.globalAlpha=.17*(1-q/54);ctx.strokeStyle="#eaffff";ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(p[0],p[1],5+q*.34,2+q*.11,0,0,Math.PI*2);ctx.stroke();});
      // Small leaf flutter around the jungle, orchard and palm-tree groups.
      leaves.forEach(l=>{const x=l.x+Math.sin(t*.9+l.phase)*3.5,y=l.y+Math.cos(t*1.1+l.phase)*2.2;ctx.save();ctx.translate(x,y);ctx.rotate(Math.sin(t*1.4+l.phase)*.7);ctx.globalAlpha=.22+.18*(.5+.5*Math.sin(t+l.phase));ctx.fillStyle="#8bdc55";ctx.beginPath();ctx.ellipse(0,0,l.r*1.8,l.r*.75,.2,0,Math.PI*2);ctx.fill();ctx.restore();});
      // Schools of colorful fish move through the lower reef water; bubbles rise continuously.
      fish.forEach(f=>drawFish(f,t));
      bubbles.forEach(b=>{const y=1370-((b.y-1080+t*17+b.phase*5)%300);ctx.globalAlpha=.22+.22*(.5+.5*Math.sin(t*2+b.phase));ctx.strokeStyle="#eaffff";ctx.lineWidth=.8;ctx.beginPath();ctx.arc(b.x+Math.sin(t+b.phase)*3,y,b.r,0,Math.PI*2);ctx.stroke();});
      // Fine, gently swaying highlights on selected coral branches add depth to the reef.
      [[62,1325,18],[155,1288,22],[615,1310,24],[720,1265,19],[350,1350,17]].forEach((c,i)=>{
        ctx.save();ctx.translate(c[0],c[1]);ctx.rotate(Math.sin(t*1.1+i)*.045);ctx.globalAlpha=.34;ctx.strokeStyle=["#ff9acb","#9b8bff","#ffb16d","#61d6bd","#d28be8"][i];ctx.lineWidth=3;ctx.lineCap="round";
        ctx.beginPath();ctx.moveTo(0,10);ctx.lineTo(0,-c[2]);ctx.moveTo(0,-4);ctx.lineTo(-7,-13);ctx.lineTo(-8,-20);ctx.moveTo(0,-8);ctx.lineTo(8,-16);ctx.lineTo(9,-24);ctx.stroke();ctx.restore();
      });
      ctx.globalAlpha=1;if(!reduce)fxFrame=requestAnimationFrame(frame);
    };
    if(reduce){frame(performance.now());}else fxFrame=requestAnimationFrame(frame);
  }
  function draw() {
    if (!S || !$("#if-objs")) return;
    $("#if-objs").innerHTML = worldObjects();
    const eb = $("#if-editbtn"); if (eb) eb.classList.toggle("on", edit);
    const left = S.rules.nextPlotPrice;
    $("#if-buildbar").innerHTML = edit ? `<div class="if-build">${sel === -1 ? "Tap a plot to move it" : "Drag or tap where it goes"}${left && sel === -1 ? `<button class="if-btn g" data-newplot="1">＋ Plot ${COIN}${left}</button>` : ""}<button class="if-btn b" data-edit="1">Done</button></div>` : "";
    $("#if-hud").innerHTML = `<span class="if-chip">${COIN} ${S.coins}</span><span class="if-chip">🌽 ${S.corn}</span><span class="if-chip">🌱 ${S.seeds}</span><button class="if-x" data-close="1">✕</button>`;
    $("#if-modal").innerHTML = modal === "market" ? marketModal() : modal === "meat" ? meatModal() : modal === "house" ? houseModal() : modal === "top" ? topModal() : "";
    if (modal === "top") loadTop();
  }
  function focusHome() {
    const sc = $("#if-sc"), m = $("#if-map"); if (!sc || !m) return;
    sc.scrollLeft = HOME_FOCUS.x / 100 * m.offsetWidth - sc.clientWidth / 2;
    sc.scrollTop = HOME_FOCUS.y / 100 * m.offsetHeight - sc.clientHeight / 2;
  }
  function mapPct(cx, cy) {
    const r = $("#if-map").getBoundingClientRect();
    return { x: (cx - r.left) / r.width * 100, y: (cy - r.top) / r.height * 100 };
  }
  function moveGhost(cx, cy, off) {
    const p = mapPct(cx, cy), o = off || { x: PW / 2, y: PH / 2 };
    const r2 = (v) => Math.round(v * 2) / 2;
    ghost = { x: r2(Math.min(AREA.x1 - PW, Math.max(AREA.x0, p.x - o.x))), y: r2(Math.min(AREA.y1 - PH, Math.max(AREA.y0, p.y - o.y))) };
    const g = $("#if-ghost"), b = $(".if-gbtns");
    if (!(g && b)) return draw();
    const ok = spotOk(ghost.x, ghost.y, sel === "new" ? -1 : sel);
    g.style.left = ghost.x + "%"; g.style.top = ghost.y + "%"; g.classList.toggle("ok", ok); g.classList.toggle("bad", !ok);
    b.style.left = ghost.x + PW / 2 + "%"; b.style.top = ghost.y + PH + 0.8 + "%";
    const okb = b.querySelector("[data-gok]"); if (okb) okb.disabled = !ok;
  }
  function focusOn(xp, yp) {
    const sc = $("#if-sc"), m = $("#if-map"); if (!sc || !m) return;
    sc.scrollLeft = xp / 100 * m.offsetWidth - sc.clientWidth / 2; sc.scrollTop = yp / 100 * m.offsetHeight - sc.clientHeight / 2;
  }
  function onDown(e) {
    if (!edit || !ghost || !e.target.closest("#if-ghost")) return;
    const p = mapPct(e.clientX, e.clientY); drag = { x: p.x - ghost.x, y: p.y - ghost.y };
    e.preventDefault();
  }
  function onMove(e) { if (drag) { e.preventDefault(); moveGhost(e.clientX, e.clientY, drag); } }
  function onUp() { if (drag) { drag = null; haptic(); } }
  function zoomTo(z) {
    const sc = $("#if-sc"), m = $("#if-map"); if (!sc || !m) return;
    const cx = (sc.scrollLeft + sc.clientWidth / 2) / m.offsetWidth, cy = (sc.scrollTop + sc.clientHeight / 2) / m.offsetHeight;
    m.style.width = z * 100 + "%"; m.style.setProperty("--z", z);
    sc.scrollLeft = cx * m.offsetWidth - sc.clientWidth / 2; sc.scrollTop = cy * m.offsetHeight - sc.clientHeight / 2;
  }

  /* ---------- popups ---------- */
  function panel(title, body) {
    return `<div class="if-modal" data-mback="1"><div class="if-panel"><button class="hx" data-mclose="1">✕</button><h3>${title}</h3>${body}</div></div>`;
  }
  function marketModal() {
    const r = S.rules, n = sellN, po = owned();
    return panel("🌽 Crops shop", `
      <div class="if-row"><div class="ic"><img src="${A}c1.webp${V}" alt=""></div><div class="t"><b>Corn seeds</b><small>${COIN}${r.seedPrice} each · grows in ${Math.round(r.growMs / 60000)} min</small></div>
        <div class="if-step"><button data-n="-1">−</button><span>${n}</span><button data-n="1">+</button></div>
        <button class="if-btn g" data-buy="seeds">${COIN}${n * r.seedPrice}</button></div>
      <div class="if-row"><div class="ic"><img src="${A}c3.webp${V}" alt=""></div><div class="t"><b>Sell corn</b><small>${COIN}${r.cornSell} each · you have ${S.corn}</small></div>
        <button class="if-btn" data-sell="1" ${S.corn < 1 ? "disabled" : ""}>Sell 1</button><button class="if-btn" data-sell="all" ${S.corn < 1 ? "disabled" : ""}>All</button></div>
      <div class="if-row"><div class="ic"><img src="${A}soil.webp${V}" alt=""></div><div class="t"><b>Farm land</b><small>${po}/${S.plots.length} plots${r.nextPlotPrice ? " · place it where you like" : " · all yours"}</small></div>
        ${r.nextPlotPrice ? `<button class="if-btn g" data-buy="plot">${COIN}${r.nextPlotPrice}</button>` : ""}</div>
      <div class="if-row" style="flex-wrap:wrap"><div class="ic">🤝</div><div class="t"><b>Trade</b><small>Send corn to a friend</small></div>
        <input class="if-in" id="if-to" placeholder="@username or Player ID" autocomplete="off">
        <input class="if-in" id="if-am" type="number" min="1" placeholder="Corn amount" style="width:60%;margin:0">
        <button class="if-btn b" data-send="1" style="margin-left:auto">Send 🌽</button></div>`);
  }
  function meatModal() {
    return panel("🍗 Chicken & Pork shop", `
      <div class="if-row"><div class="ic">🍗</div><div class="t"><b>Chicken</b><small>Raise chickens on Coop Isle</small></div><button class="if-btn" disabled>🔒 Soon</button></div>
      <div class="if-row"><div class="ic">🥩</div><div class="t"><b>Pork</b><small>Raise pigs on the Ranch</small></div><button class="if-btn" disabled>🔒 Soon</button></div>`);
  }
  function houseModal() {
    const r = S.rules, lv = S.house;
    return panel(`🏡 My House · Lv${lv}`, `
      <div class="if-house"><img src="${A}house${lv}.webp${V}" alt="House"></div>
      <div class="if-row"><div class="ic">🌽</div><div class="t"><b>${r.perHarvest} corn per harvest</b><small>+1 corn every 3 house levels</small></div></div>
      ${lv < r.houseMax ? `<div class="if-row"><div class="ic"><img src="${A}house${lv + 1}.webp${V}" alt=""></div><div class="t"><b>Upgrade to Lv${lv + 1}</b><small>Your house on the map grows</small></div>
        <button class="if-btn g" data-buy="house">${COIN}${r.nextHouseCost}</button></div>` : `<div class="if-row"><div class="ic">🎉</div><div class="t"><b>Max level</b><small>Skins coming soon</small></div></div>`}`);
  }
  function topModal() { return panel("🏆 Island Ranking", `<div id="if-lb">Loading…</div>`); }
  async function loadTop() {
    try {
      const d = await call("/api/farm/top");
      const el = $("#if-lb"); if (!el) return;
      const medal = (n) => ["🥇", "🥈", "🥉"][n - 1] || n;
      el.innerHTML = `<ul class="if-lb">${d.top.map((x) => `<li class="${x.me ? "me" : ""}"><span class="r">${medal(x.rank)}</span><span class="n">${esc(x.name)}</span><span>🏡${x.house}</span><span>⭐${x.xp}</span></li>`).join("") || "<li>No farmers yet</li>"}</ul>
        ${d.mine && !d.top.some((x) => x.me) ? `<ul class="if-lb"><li class="me"><span class="r">${d.mine.rank}</span><span class="n">You</span><span>🏡${d.mine.house}</span><span>⭐${d.mine.xp}</span></li></ul>` : ""}`;
    } catch (e) { const el = $("#if-lb"); if (el) el.textContent = e.message; }
  }
  function openModal(m) { modal = m; haptic(); draw(); }

  /* ---------- input ---------- */
  function onClick(e) {
    if (e.target.classList?.contains("if-modal")) { modal = ""; return draw(); }
    const t = e.target.closest("button,[data-water]");
    if (!t && edit && sel !== -1 && ghost && e.target.closest("#if-map") && !e.target.closest("#if-ghost")) { moveGhost(e.clientX, e.clientY); return; }
    if (!t || !$("#if-root")?.contains(t)) return;
    const d = t.dataset;
    if (d.close) return closeGame();
    if (d.mclose) { modal = ""; return draw(); }
    if (d.house) return openModal("house");
    if (d.market) return openModal("market");
    if (d.shop) {
      const sh = SHOPS.find((x) => x.id === d.shop);
      if (sh.locked) return toast("🔒 This shop opens in a future update");
      return openModal(sh.id === "meat" ? "meat" : "market");
    }
    if (d.open) return openModal(d.open);
    if (d.home) { modal = ""; draw(); return focusHome(); }
    if (d.locked) return toast(`🔒 ${d.locked} opens in a future update`);
    if (d.z) { zoom = Math.max(1, Math.min(3.5, zoom + Number(d.z) * 0.5)); return zoomTo(zoom); }
    if (d.water !== undefined) { e.stopPropagation(); return act("water", { i: Number(d.water) }, t); }
    if (d.plot !== undefined && edit) { sel = Number(d.plot); ghost = { x: S.plots[sel].x, y: S.plots[sel].y }; haptic(); return draw(); }
    if (d.plot !== undefined) {
      const k = Number(d.plot), p = S.plots[k];
      if (!p.owned) return confirmBuy(`Buy plot #${k + 1} for ${p.price} City Coins?`, () => act("buyPlot", {}, t));
      if (!p.planted) { if (S.seeds < 1) { toast("No seeds. Buy corn seeds at the Market 🏪"); return; } return act("plant", { i: k }, t); }
      if (p.ready <= now()) return act("harvest", { i: k }, t);
      return toast(p.watered ? `Ready in ${fmt(p.ready - now())}` : "Tap 💧 to grow 2x faster");
    }
    if (d.n) { sellN = Math.max(1, Math.min(100, sellN + Number(d.n) * (sellN >= 10 && Number(d.n) > 0 ? 5 : 1))); return draw(); }
    if (d.buy === "seeds") return act("buySeeds", { n: sellN }, t);
    if (d.buy === "plot" || d.newplot) {
      const f = firstFree(); if (!f) return toast("No free space left on the farm island");
      modal = ""; edit = true; sel = "new"; ghost = f; draw(); return focusOn(f.x + PW / 2, f.y);
    }
    if (d.edit) { edit = !edit; sel = -1; ghost = null; modal = ""; haptic(); draw(); if (edit) focusHome(); return; }
    if (d.gno) { sel = -1; ghost = null; return draw(); }
    if (d.gok) {
      const g = ghost; if (!g || !spotOk(g.x, g.y, sel === "new" ? -1 : sel)) return;
      if (sel === "new") return confirmBuy(`Buy plot #${owned() + 1} for ${S.rules.nextPlotPrice} City Coins?`, async () => { await act("buyPlot", { x: g.x, y: g.y }, t); sel = -1; ghost = null; draw(); });
      const i = sel; sel = -1; ghost = null; return act("place", { i, x: g.x, y: g.y }, t);
    }
    if (d.buy === "house") return confirmBuy(`Upgrade house to Lv${S.house + 1} for ${S.rules.nextHouseCost} City Coins?`, () => act("upgrade", {}, t));
    if (d.sell) return act("sell", { n: d.sell === "all" ? S.corn : 1 }, t);
    if (d.send) {
      const to = $("#if-to").value.trim(), n = Number($("#if-am").value);
      if (!to || !(n > 0)) return toast("Enter a username and amount");
      return confirmBuy(`Send ${n} corn to ${to}?`, () => act("sendCorn", { to, n }, t));
    }
  }
  function confirmBuy(text, ok) {
    if (tg?.showConfirm) { try { return tg.showConfirm(text, (y) => y && ok()); } catch {} }
    if (confirm(text)) ok();
  }
  let pinch = null;
  function onTouch(e) {
    if (modal) return;
    if (e.type === "touchstart" && e.touches.length === 2) {
      pinch = { d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), z: zoom };
    } else if (e.type === "touchmove" && pinch && e.touches.length === 2) {
      e.preventDefault();
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      zoom = Math.max(1, Math.min(3.5, pinch.z * d / pinch.d)); zoomTo(zoom);
    } else if (e.type === "touchend") pinch = null;
  }

  function tick() {
    if (!S || !$("#if-objs")) return;
    let redraw = false;
    document.querySelectorAll("[data-left]").forEach((el) => {
      const left = Number(el.dataset.left) - now();
      if (left <= 0) redraw = true; else el.textContent = fmt(left);
    });
    S.plots.forEach((p, k) => {
      if (!p.planted || p.ready <= now()) return;
      const half = p.planted + (p.ready - p.planted) / 2, el = document.querySelector(`[data-plot="${k}"]`);
      if (el && now() >= half && el.dataset.crop === "c1") redraw = true;
    });
    if (redraw && !drag) $("#if-objs").innerHTML = worldObjects();
  }

  async function load() {
    try { setState(await call("/api/farm")); draw(); } catch (e) { toast(e.message); }
  }

  async function boot(root) {
    const imgs = ["world", "soil", "c1", "c2", "c3", "house1", "house2"];
    const total = imgs.length + 1; let done = 0;
    const step = () => { done++; const pc = Math.round(done / total * 100); const g = $("#if-pg"), t = $("#if-pt"); if (g) g.style.width = pc + "%"; if (t) t.textContent = `Loading… ${pc}%`; };
    const pics = imgs.map((n) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = () => { step(); ok(); }; i.src = A + n + ".webp" + V; }));
    let err = "";
    const data = (async () => {
      if (!(API && tg?.initData)) { err = "Please log in to play 🏝️"; step(); return; }
      try { setState(await call("/api/farm")); } catch (e) { err = e.message === "Not found" ? "Server not updated yet. Deploy the Worker." : e.message; }
      step();
    })();
    await Promise.all([...pics, data, new Promise((r) => setTimeout(r, 900))]);
    if (!$("#if-root")) return;
    if (err) { const t = $("#if-pt"); if (t) t.textContent = err; return; }
    shell();
  }
  function openGame() {
    if ($("#if-root")) return;
    const root = document.createElement("div"); root.id = "if-root";
    document.body.appendChild(root); document.body.classList.add("if-open");
    root.addEventListener("click", onClick);
    root.addEventListener("touchstart", onTouch, { passive: true });
    root.addEventListener("touchmove", onTouch, { passive: false });
    root.addEventListener("touchend", onTouch);
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove, { passive: false });
    root.addEventListener("pointerup", onUp); root.addEventListener("pointercancel", onUp);
    modal = ""; S = null; zoom = 2; edit = false; sel = -1; ghost = null; drag = null;
    root.innerHTML = `<div class="if-splash"><img src="${A}icon.webp${V}" alt=""><h1>Island City</h1><div class="if-prog"><i id="if-pg"></i></div><small id="if-pt">Loading… 0%</small><button class="if-x" data-close="1">✕</button></div>`;
    boot(root);
    clearInterval(timer); timer = setInterval(tick, 1000);
    try { tg?.BackButton?.show(); tg?.BackButton?.onClick(closeGame); tg?.disableVerticalSwipes?.(); } catch {}
    haptic("medium");
  }
  function closeGame() {
    $("#if-root")?.remove(); document.body.classList.remove("if-open"); clearInterval(timer);
    const el = document.getElementById("toast"); if (el) el.style.zIndex = "";
    if (fxFrame) cancelAnimationFrame(fxFrame); fxFrame = 0; if (fxObserver) fxObserver.disconnect(); fxObserver = null;
    try { tg?.BackButton?.offClick(closeGame); tg?.BackButton?.hide(); tg?.enableVerticalSwipes?.(); } catch {}
    try { window.CityCoins?.reload?.(); } catch {}
  }
  function mount() {
    const host = document.getElementById("game-root"); if (!host) return;
    host.innerHTML = `<div class="if-apps"><button class="if-app" id="if-open"><img src="${A}icon.webp${V}" alt="Island City">Island City</button></div>`;
    $("#if-open").onclick = openGame;
    document.addEventListener("visibilitychange", () => { if (!document.hidden && $("#if-root") && S && tg?.initData) load(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
  window.IslandCity = { open: openGame, close: closeGame, reload: load };
})();
