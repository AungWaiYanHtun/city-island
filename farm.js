/* Island City: one living world map (Clash-of-Clans style).
   The map art has no player buildings. Your house, corn plots and the market are drawn on top
   from your real game state: a Lv1 house is a tiny hut on the map and it grows when you upgrade.
   Server (Cloudflare Worker, Bank Durable Object): GET /api/farm, POST /api/farm/act {a,i,n,to}, GET /api/farm/top */
(function () {
  const tg = window.Telegram?.WebApp;
  const API = (window.VIDEOSPACE_CONFIG?.GAME_API_URL || "").replace(/\/$/, "");
  const A = "assets/farm/";
  const V = "?v=21";
  const COIN = '<img src="assets/coin.png" class="if-coin" alt="">';
  let S = null, zoom = 1.6, timer = 0, busy = false, modal = "", sellN = 5, fxFrame = 0, fxObserver = null;

  /* World layout, in percent of the map image (768x886). 
     Central farm island is the main house + plot zone (Lv1–10 house grows here). */
  const HOUSE = { x: 30, base: 50, w: (lv) => 10 + lv * 1.2 };        // centre of the main grassy farm island
  /* The four stalls already drawn on the market plaza: two open, two kept for future features. */
  const SHOPS = [
    { id: "crops", name: "Crops shop", x: 58, y: 58 },
    { id: "meat", name: "Chicken & Pork shop", x: 72, y: 58 },
    { id: "s3", name: "Shop", x: 52, y: 61, locked: true },
    { id: "s4", name: "Shop", x: 78, y: 61, locked: true },
  ];
  /* Plots: main farming island (central grass). */
  const PW = 10.5, PH = 4.2;                                             // plot size, % of map width / height
  const AREA = { x0: 16, x1: 48, y0: 38, y1: 56 };                     // central farm island grass for plots
  const MASK = { x0: 150, y0: 800, cell: 4, nx: 150, ny: 70, bits: "4AEAAD38////138AAAAAAAAAABwAALgf/v/////vAQEAAAAAAAAGAADL2f//////z+4/AAAAAACAAQAw8Jz/////////fwAACAAAAAAABHD+////////9z0AAAQAAAAAAAQY+v///////w8OAAA5AAABAMABAPj/////////BwAcAgAAAAAAAAXi/////////wcAAAAAAwApAAgA/P////////8PQOAAAAAAB7gBgP//////////n+BkAAAA8sD/j////////////+GZAQAAgOX+/////////////3/kwAAAAAj9//////////////+nMTAAAAAA////////////////AWgIAAAAABfv////////////P0COCAQAMBiD/////////////w+Ac8wAAAYfwP////////////8BwDwWAACcH+D/////////////BwAfAAAAIwb4/////////////wTCDxwAIJEP////////////////AAADAMDs/P///////////////2ADAAAgP////////////////w/ujAAAiM////////////////8fGAcAgGfC////////////////A4ABAPAA+v///////////////wAQACAAEOL///////////////8AAAAOAZDw//////////////9/AAPgGYBB/P///////////////2cA2AMbAP////////////////8ZAMAAAvD///////////////8fDgBAAP/////////////////LBwIAgIf/////////////////wwEBQMTx////////////////kQAAAD5j/////////////////wAQAMBIiP/9/////////////38AjAgYTKE+//////////////8DABAGP4GMif//////////////AADKwZsgY/D/////////////HwDAP/AAACDw///////////H/wMA4A94EAAA8P//////////8X8gAPgBbA4ABPz/////////78Y9ABAcAGAEAP7//////////4OZfwAAAgBMAMD5//////////9AzP8weAAAHBA0/v////////8/AP7//wcAgAcABv7//////4f/EwB2/n8BAHAMHULw/////3/I/wHAEf4HAAB8FgwAMPP///8f0vABHAAfAAAADwAAAAbU////AxDouwEAAAAAwC+CAOCA+f///wAAuA8AAAAAAOBPQAB/QHz//wsIAEUAAAAAAACABYDrCUD///+dAZAAAAAAAAAAAADw/wD4////Zs4DAAAAAAAAAADw/38Ajv///+0PAAAAAAAAAAAA8E4MfAb//z/4BAAAAAAAAAAAAAAAADz45/wPAAIAAAAAAAAAAAAAAID/HwAfYAYBAAAAAAAAAAAAAADg/wMAgHsAAAAAAAAAAAAAAAAAoLcAAOAcAAAAAAAAAAAAAAAAAAAAAAAcBgAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAEAAAAAAAAAAAAAAAAAAAAAAMcDAAAAAAAAAAAAAAAAAAAAADAABwAAAAAAAAAAAAAAAAAAAAADgAMAAAAAgAAAAAAAAAAAAABwAGAAAAAAAAAAAAAAAAAAAAAADAAQAAAAAAAAAAAAAAAAAAAAAAMMAwAAAAAAAAA=" }; // farm-island grass, 4px cells
  const maskBits = (() => { const b = atob(MASK.bits), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; })();
  function isGrass(xp, yp) {
    // New map: allow planting on the central farm island grass (AREA). Mask kept for future fine-tuning.
    if (xp >= AREA.x0 && xp <= AREA.x1 && yp >= AREA.y0 && yp <= AREA.y1) return true;
    const cx = Math.floor((xp * 7.68 - MASK.x0) / MASK.cell), cy = Math.floor((yp * 8.86 - MASK.y0) / MASK.cell);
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
  /* Progressive unlock zones – house level required to open */
  const ZONES = [
    { id: "windmill", name: "Windmill", x: 12, y: 28, unlock: 5,  icon: "🌀", desc: "Mill wheat into flour", reward: "Unlocks Wheat processing" },
    { id: "coop",     name: "Coop Isle", x: 48, y: 24, unlock: 6,  icon: "🐔", desc: "Raise chickens for eggs", reward: "Chicken coop opens" },
    { id: "ranch",    name: "Ranch", x: 82, y: 28, unlock: 8,  icon: "🐷", desc: "Raise pigs & cows", reward: "Animal ranch opens" },
    { id: "mine",     name: "Mine", x: 10, y: 72, unlock: 12, icon: "⛏️", desc: "Dig for ore & gems", reward: "Mining tools unlocked" },
    { id: "lighthouse", name: "Lighthouse", x: 88, y: 8, unlock: 15, icon: "🗼", desc: "Fish & sea trade", reward: "Fishing boat unlocked" },
    { id: "jungle",   name: "Jungle", x: 22, y: 10, unlock: 20, icon: "🌴", desc: "Rare tropical crops", reward: "Exotic seeds unlocked" },
    { id: "fishing",  name: "Fishing Isle", x: 55, y: 88, unlock: 10, icon: "🎣", desc: "Catch fish for the market", reward: "Fishing spot opens" },
  ];
  /* Daily quests – tracked client-side, rewards claimed via server when possible */
  const QUEST_DEFS = [
    { id: "harvest3",  name: "Harvest 3 times",   target: 3,  icon: "🌽", reward: 15 },
    { id: "water5",    name: "Water crops 5 times", target: 5,  icon: "💧", reward: 10 },
    { id: "plant2",    name: "Plant 2 plots",      target: 2,  icon: "🌱", reward: 12 },
    { id: "sell10",    name: "Sell 10 corn",       target: 10, icon: "💰", reward: 20 },
  ];
  let quests = null; // loaded from localStorage
  const HOME_FOCUS = { x: 32, y: 48 };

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
  /* CoC-style: side toolbar (works portrait + landscape) */
  .if-bar{
    position:absolute;right:calc(6px + env(safe-area-inset-right,0px));
    top:50%;transform:translateY(-50%);
    z-index:6;display:flex;flex-direction:column;gap:4px;
    width:58px;padding:8px 4px;border-radius:18px;
    background:rgba(10,20,30,.72);backdrop-filter:blur(10px);
    border:1px solid rgba(255,255,255,.14);max-height:80vh;overflow-y:auto
  }
  .if-bar button{flex:none;width:100%;border:0;border-radius:13px;background:none;color:#dfe9ef;font-size:9px;font-weight:700;padding:7px 0;display:flex;flex-direction:column;align-items:center;gap:1px}
  .if-bar button i{font-style:normal;font-size:18px;line-height:1.1}
  @media (orientation: portrait) {
    .if-bar{right:calc(6px + env(safe-area-inset-right,0px))}
  }
  .if-zoom{display:none!important} /* CoC-style: pinch only, no +/- buttons */
  .if-scroll{position:absolute;inset:0;overflow:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;touch-action:pan-x pan-y;overscroll-behavior:contain}
  .if-scroll::-webkit-scrollbar{display:none}
  .if-map{position:relative;margin:0 auto;font-size:calc(var(--z,1.6) * 5.5px);transform-origin:0 0}
  .if-map>img.bg{display:block;width:100%;height:auto;image-rendering:auto;-webkit-user-drag:none;pointer-events:none}
  .if-water{position:absolute;inset:0;pointer-events:none;background:linear-gradient(115deg,transparent 40%,rgba(255,255,255,.08) 50%,transparent 60%);background-size:280% 280%;animation:ifShine 6s linear infinite;mix-blend-mode:screen}
  .if-fx-canvas{position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;mix-blend-mode:screen}
  .if-sprites{position:absolute;inset:0;z-index:3;pointer-events:none;overflow:hidden}
  .if-sprite{position:absolute;display:block;height:auto;will-change:transform;transform-origin:50% 50%;pointer-events:none;filter:drop-shadow(0 .08em .12em rgba(0,0,0,.12))}
  .if-sprite.palm{left:16%;top:67%;width:8.5%;animation:ifPalm 3.2s ease-in-out infinite}
  @keyframes ifPalm{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2.5deg)}}
  @media(prefers-reduced-motion:reduce){.if-sprite{animation:none!important}}

  /* Landscape mode – full sideways play on phone */
  @media (orientation: landscape) {
    .if-top{left:8px;right:auto;top:8px;flex-direction:column;align-items:flex-start;max-width:38vw;gap:4px}
    .if-top .if-chip{font-size:11px;padding:4px 8px}
    .if-zoom{right:8px;top:8px}
    .if-bar{
      left:auto;right:8px;bottom:auto;top:50%;transform:translateY(-50%);
      flex-direction:column;width:58px;padding:8px 4px;border-radius:18px;
      max-height:80vh;overflow-y:auto
    }
    .if-bar button{flex:none;width:100%;padding:7px 0;font-size:9px;gap:2px}
    .if-bar button i{font-size:18px}
    .if-build{left:8px;right:72px;bottom:8px}
    .if-modal>div{max-width:min(480px,72vw);max-height:92vh}
    .if-map{max-height:none}
    /* map fills height better when sideways */
    .if-scroll{inset:0}
  }
  @media (orientation: landscape) and (max-height: 420px) {
    .if-bar button{padding:5px 0;font-size:8px}
    .if-bar button i{font-size:16px}
    .if-zoom button{width:30px;height:30px;font-size:15px}
    .if-top .if-chip{font-size:10px}
  }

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
  .if-lock{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;padding:.2em .7em;border-radius:999px;background:rgba(0,0,0,.55);color:#fff;font-size:.78em;font-weight:700;border:0;opacity:.9;display:flex;flex-direction:column;align-items:center;line-height:1.2}
  .if-lock small{font-size:.85em;opacity:.85;font-weight:600}
  .if-zone{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;padding:.25em .75em;border-radius:999px;background:linear-gradient(180deg,#43c96b,#1f8f45);color:#fff;font-size:.82em;font-weight:800;border:0;box-shadow:0 .2em .5em rgba(0,0,0,.3)}
  .if-zone:active{transform:translate(-50%,-50%) scale(.95)}
  .if-quest{display:flex;align-items:center;gap:10px;padding:10px;border-radius:13px;background:rgba(255,255,255,.07);margin-bottom:8px}
  .if-quest .bar{flex:1;height:8px;background:rgba(0,0,0,.35);border-radius:99px;overflow:hidden}
  .if-quest .bar i{display:block;height:100%;background:linear-gradient(90deg,#43c96b,#ffd75e);border-radius:99px}
  .if-quest.done{opacity:.7}
  .if-tip{position:absolute;transform:translate(-50%,0);z-index:4;white-space:nowrap;padding:.4em .9em;border-radius:1em;background:rgba(255,255,255,.95);color:#173b2a;font-weight:800;font-size:1em;box-shadow:0 .3em .8em rgba(0,0,0,.25);animation:ifBob2 1.4s ease-in-out infinite;pointer-events:none}
  @keyframes ifBob2{50%{transform:translate(-50%,-.3em)}}
  .if-pop{position:absolute;z-index:8;font-weight:900;font-size:18px;color:#fff;text-shadow:0 2px 6px #000;pointer-events:none;animation:ifUp 1.1s ease-out forwards;white-space:nowrap}
  .if-pop.coin{color:#ffd75e;font-size:20px}
  .if-pop.xp{color:#7cf5a0;font-size:16px}
  .if-pop.water{color:#5ec8ff;font-size:22px}
  @keyframes ifUp{to{transform:translateY(-70px);opacity:0}}
  @keyframes ifBurst{0%{transform:scale(.3);opacity:1}70%{transform:scale(1.2);opacity:.9}100%{transform:scale(1.4) translateY(-40px);opacity:0}}
  .if-burst{position:absolute;z-index:9;pointer-events:none;font-size:22px;animation:ifBurst .7s ease-out forwards}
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
      // Track daily quests
      if (a === "harvest") trackQuest("harvest3");
      if (a === "water") trackQuest("water5");
      if (a === "plant") trackQuest("plant2");
      if (a === "sell") trackQuest("sell10", extra.n || 1);
      // Rich feedback for key actions
      if (a === "harvest" && el) {
        burst(el, "🌽");
        pop(el, `+${d.gained || S.rules?.perHarvest || 1} corn`, "coin");
        setTimeout(() => pop(el, `+${(d.gained || 1) * 2} XP`, "xp"), 180);
      } else if (a === "water" && el) {
        pop(el, "💧", "water");
        burst(el, "💦");
      } else if (a === "upgrade" && el) {
        burst(el, "🏠");
        pop(el, "Level Up!", "coin");
      } else if (el && d.msg && !modal) {
        pop(el, d.msg);
      } else if (d.msg) toast(d.msg);
      draw();
    } catch (e) {
      // Allow local-only bonus to fail quietly
      if (a !== "bonus") { toast(e.message); try { tg?.HapticFeedback?.notificationOccurred("error"); } catch {} }
    }
    busy = false;
  }
  function pop(el, text, cls = "") {
    const root = $("#if-root"); if (!root) return toast(text);
    const r = el.getBoundingClientRect(), R = root.getBoundingClientRect();
    const p = document.createElement("div");
    p.className = "if-pop" + (cls ? " " + cls : "");
    p.textContent = text;
    p.style.left = (r.left - R.left + r.width / 2 - 30) + "px";
    p.style.top = (r.top - R.top - 10) + "px";
    root.appendChild(p);
    setTimeout(() => p.remove(), 1200);
  }
  function burst(el, emoji) {
    const root = $("#if-root"); if (!root || !el) return;
    const r = el.getBoundingClientRect(), R = root.getBoundingClientRect();
    for (let i = 0; i < 5; i++) {
      const p = document.createElement("div");
      p.className = "if-burst";
      p.textContent = emoji;
      const ox = (Math.random() - 0.5) * 60;
      const oy = (Math.random() - 0.5) * 30;
      p.style.left = (r.left - R.left + r.width / 2 + ox) + "px";
      p.style.top = (r.top - R.top + r.height / 2 + oy) + "px";
      p.style.animationDelay = (i * 0.05) + "s";
      root.appendChild(p);
      setTimeout(() => p.remove(), 800);
    }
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
    ZONES.forEach((z) => {
      const open = S.house >= z.unlock;
      if (open) h += `<button class="if-zone open" data-zone="${z.id}" style="left:${z.x}%;top:${z.y}%">${z.icon} ${z.name}</button>`;
      else h += `<button class="if-lock" data-zone="${z.id}" style="left:${z.x}%;top:${z.y}%">🔒 ${z.name}<small>Lv${z.unlock}</small></button>`;
    });
    let tip = "";
    if (!S.harvests) {
      if (S.plots.some((p) => p.owned && p.planted && p.ready <= t)) tip = "👆 Tap ready corn to harvest";
      else if (S.plots.some((p) => p.owned && p.planted && !p.watered)) tip = "💧 Water crops — they grow 2× faster";
      else if (S.plots.some((p) => p.owned && p.planted)) tip = "⏳ Crops are growing…";
      else if (S.seeds > 0) tip = "👆 Tap an empty plot to plant";
      else tip = "🏪 Buy seeds at the Market";
    }
    if (tip && !edit) h += `<div class="if-tip" style="left:32%;top:52%">${tip}</div>`;
    return h;
  }

  function shell() {
    const root = $("#if-root");
    root.innerHTML = `<div class="if-scroll" id="if-sc"><div class="if-map" id="if-map" style="width:${zoom * 100}%;--z:${zoom}"><img class="bg" src="${A}world-animated-base.webp${V}" alt="Island City"><div class="if-water"></div><canvas class="if-fx-canvas" id="if-fx" aria-hidden="true"></canvas><div class="if-sprites" aria-hidden="true"><img class="if-sprite palm" src="${A}sprite-palm-small.webp${V}" alt=""></div><div id="if-objs"></div></div></div>
      <div class="if-top" id="if-hud"></div>
      <div class="if-bar"><button data-open="market"><i>🏪</i>Market</button><button data-house="1"><i>🏡</i>House</button><button data-open="quests"><i>📋</i>Quests</button><button data-edit="1" id="if-editbtn"><i>✏️</i>Build</button><button data-open="top"><i>🏆</i>Top</button></div>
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
    // Clean water-focused effects only (no cartoon fish/coral that clash with the painted map)
    const glints = Array.from({length:48}, (_,i)=>({x:((i*97+31)%768),y:((i*173+83)%886),r:1+(i%3)*.55,phase:i*.91}));
    const bubbles = Array.from({length:22},(_,i)=>({x:20+(i*71)%720,y:1100+(i*53)%260,r:1+(i%3)*.6,phase:i*1.6}));
    let dpr=1;
    const resize=()=>{const r=map.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);ctx.setTransform(dpr*r.width/768,0,0,dpr*r.height/886,0,0);};
    resize(); if (window.ResizeObserver) {fxObserver=new ResizeObserver(resize);fxObserver.observe(map);}
    const t0=performance.now();
    const frame=(now)=>{
      if (!canvas.isConnected) return;ctx.clearRect(0,0,768,886);const t=(now-t0)/1000;
      // Sparkling sea highlights (clean water shimmer).
      glints.forEach(g=>{ctx.globalAlpha=.09+.22*(.5+.5*Math.sin(t*1.35+g.phase));ctx.fillStyle="#fff";ctx.beginPath();ctx.ellipse(g.x+Math.sin(t*.22+g.phase)*2,g.y,g.r*2.3,g.r*.5,0,0,Math.PI*2);ctx.fill();});
      // Flowing waterfall highlights.
      for(let i=0;i<16;i++){const y=118+((t*48+i*14)%175);const x=(y<215?240:258)+Math.sin(i*2.1+t*1.3)*5;if(y>208&&y<268)continue;ctx.globalAlpha=.16+.22*(i%3)/2;ctx.strokeStyle="#f4ffff";ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+3,y+5,x+1,y+11);ctx.stroke();}
      // Soft rotating lighthouse beam.
      ctx.save();ctx.translate(680,35);ctx.rotate(t*.48);ctx.globalAlpha=.18;const beam=ctx.createLinearGradient(0,0,160,0);beam.addColorStop(0,"rgba(255,248,200,.55)");beam.addColorStop(1,"rgba(255,246,190,0)");ctx.fillStyle=beam;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(160,-26);ctx.lineTo(160,26);ctx.closePath();ctx.fill();ctx.restore();
      // Gentle water ripples around islands and harbor.
      [[520,260],[330,720],[300,420],[470,450],[80,900],[700,1050],[400,1100]].forEach((p,i)=>{const q=(t*17+i*19)%50;ctx.globalAlpha=.15*(1-q/50);ctx.strokeStyle="#eaffff";ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(p[0],p[1],5+q*.32,2+q*.1,0,0,Math.PI*2);ctx.stroke();});
      // Soft rising bubbles only (natural water feel).
      bubbles.forEach(b=>{const y=1365-((b.y-1100+t*14+b.phase*4)%280);ctx.globalAlpha=.18+.18*(.5+.5*Math.sin(t*1.8+b.phase));ctx.strokeStyle="#eaffff";ctx.lineWidth=.7;ctx.beginPath();ctx.arc(b.x+Math.sin(t+b.phase)*2.5,y,b.r,0,Math.PI*2);ctx.stroke();});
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
    $("#if-modal").innerHTML = modal === "market" ? marketModal()
      : modal === "meat" ? meatModal()
      : modal === "house" ? houseModal()
      : modal === "top" ? topModal()
      : modal === "quests" ? questModal()
      : modal.startsWith("zone:") ? zoneModal(modal.slice(5))
      : "";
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
  function zoomTo(z, focusX, focusY) {
    /* CoC-style camera: zoom around a point (pinch midpoint or screen center) */
    const sc = $("#if-sc"), m = $("#if-map"); if (!sc || !m) return;
    z = Math.max(0.9, Math.min(4.5, z));
    const prevW = m.offsetWidth || 1, prevH = m.offsetHeight || 1;
    let cx, cy;
    if (focusX != null && focusY != null) {
      const r = sc.getBoundingClientRect();
      cx = (sc.scrollLeft + (focusX - r.left)) / prevW;
      cy = (sc.scrollTop + (focusY - r.top)) / prevH;
    } else {
      cx = (sc.scrollLeft + sc.clientWidth / 2) / prevW;
      cy = (sc.scrollTop + sc.clientHeight / 2) / prevH;
    }
    zoom = z;
    m.style.width = z * 100 + "%";
    m.style.setProperty("--z", z);
    // after layout
    requestAnimationFrame(() => {
      const nw = m.offsetWidth, nh = m.offsetHeight;
      if (focusX != null && focusY != null) {
        const r = sc.getBoundingClientRect();
        sc.scrollLeft = cx * nw - (focusX - r.left);
        sc.scrollTop = cy * nh - (focusY - r.top);
      } else {
        sc.scrollLeft = cx * nw - sc.clientWidth / 2;
        sc.scrollTop = cy * nh - sc.clientHeight / 2;
      }
    });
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
      <div class="if-row"><div class="ic">🌾</div><div class="t"><b>Wheat</b><small>Coming soon</small></div><button class="if-btn" disabled>🔒 Soon</button></div>
      <div class="if-row"><div class="ic">🍎</div><div class="t"><b>Apple trees</b><small>Coming soon</small></div><button class="if-btn" disabled>🔒 Soon</button></div>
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

  /* ---------- Quests & Zones ---------- */
  function loadQuests() {
    try {
      const key = "island_quests_" + (S?.id || "guest");
      const day = new Date().toISOString().slice(0, 10);
      const raw = localStorage.getItem(key);
      if (raw) {
        const q = JSON.parse(raw);
        if (q.day === day) { quests = q; return; }
      }
      quests = { day, progress: {}, claimed: {} };
      QUEST_DEFS.forEach((d) => { quests.progress[d.id] = 0; });
      localStorage.setItem(key, JSON.stringify(quests));
    } catch { quests = { day: "", progress: {}, claimed: {} }; }
  }
  function saveQuests() {
    try { localStorage.setItem("island_quests_" + (S?.id || "guest"), JSON.stringify(quests)); } catch {}
  }
  function trackQuest(id, amount = 1) {
    if (!quests) loadQuests();
    if (quests.claimed[id]) return;
    quests.progress[id] = (quests.progress[id] || 0) + amount;
    saveQuests();
  }
  function claimQuest(id) {
    if (!quests || quests.claimed[id]) return;
    const def = QUEST_DEFS.find((d) => d.id === id);
    if (!def || (quests.progress[id] || 0) < def.target) return;
    quests.claimed[id] = true;
    saveQuests();
    // Optimistic coin grant (server may ignore unknown action)
    act("bonus", { n: def.reward }).catch(() => {
      toast(`+${def.reward} coins (claim saved locally)`);
    });
    toast(`Quest complete! +${def.reward} coins`);
    draw();
  }
  function zoneModal(id) {
    const z = ZONES.find((x) => x.id === id);
    if (!z) return "";
    const open = S.house >= z.unlock;
    if (!open) {
      return panel(`${z.icon} ${z.name}`, `
        <div class="if-row"><div class="ic">🔒</div><div class="t"><b>Locked</b><small>Requires House Level ${z.unlock} (you are Lv${S.house})</small></div></div>
        <div class="if-row"><div class="ic">${z.icon}</div><div class="t"><b>${z.desc}</b><small>${z.reward}</small></div></div>
        <div class="if-row"><div class="ic">🏡</div><div class="t"><b>Keep upgrading your house</b><small>${z.unlock - S.house} more level(s) to go</small></div></div>`);
    }
    // Unlocked content
    if (id === "coop" || id === "ranch") {
      return panel(`${z.icon} ${z.name}`, `
        <div class="if-row"><div class="ic">🎉</div><div class="t"><b>Unlocked!</b><small>${z.reward}</small></div></div>
        <div class="if-row"><div class="ic">🐔</div><div class="t"><b>Chickens</b><small>Produce eggs every few hours</small></div>
          <button class="if-btn" disabled>Coming soon</button></div>
        <div class="if-row"><div class="ic">🐷</div><div class="t"><b>Pigs</b><small>Produce meat for the market</small></div>
          <button class="if-btn" disabled>Coming soon</button></div>
        <div class="if-row"><div class="ic">🐄</div><div class="t"><b>Cows</b><small>Produce milk</small></div>
          <button class="if-btn" disabled>Coming soon</button></div>`);
    }
    if (id === "windmill") {
      return panel(`${z.icon} ${z.name}`, `
        <div class="if-row"><div class="ic">🎉</div><div class="t"><b>Unlocked!</b><small>${z.reward}</small></div></div>
        <div class="if-row"><div class="ic">🌾</div><div class="t"><b>Process Wheat</b><small>Turn wheat into flour (soon)</small></div>
          <button class="if-btn" disabled>Coming soon</button></div>`);
    }
    if (id === "mine") {
      return panel(`${z.icon} ${z.name}`, `
        <div class="if-row"><div class="ic">🎉</div><div class="t"><b>Unlocked!</b><small>${z.reward}</small></div></div>
        <div class="if-row"><div class="ic">⛏️</div><div class="t"><b>Mine Ore</b><small>Find iron, gold & gems</small></div>
          <button class="if-btn" disabled>Coming soon</button></div>`);
    }
    if (id === "lighthouse" || id === "fishing") {
      return panel(`${z.icon} ${z.name}`, `
        <div class="if-row"><div class="ic">🎉</div><div class="t"><b>Unlocked!</b><small>${z.reward}</small></div></div>
        <div class="if-row"><div class="ic">🎣</div><div class="t"><b>Go Fishing</b><small>Catch fish to sell</small></div>
          <button class="if-btn" disabled>Coming soon</button></div>`);
    }
    return panel(`${z.icon} ${z.name}`, `
      <div class="if-row"><div class="ic">🎉</div><div class="t"><b>Unlocked!</b><small>${z.reward}</small></div></div>
      <div class="if-row"><div class="ic">${z.icon}</div><div class="t"><b>${z.desc}</b><small>More content coming in the next update</small></div></div>`);
  }
  function questModal() {
    if (!quests) loadQuests();
    const rows = QUEST_DEFS.map((d) => {
      const prog = Math.min(d.target, quests.progress[d.id] || 0);
      const done = prog >= d.target;
      const claimed = !!quests.claimed[d.id];
      const pct = Math.round(prog / d.target * 100);
      return `<div class="if-quest ${claimed ? "done" : ""}">
        <div class="ic">${d.icon}</div>
        <div class="t" style="flex:1"><b>${d.name}</b><small>${prog}/${d.target}</small>
          <div class="bar"><i style="width:${pct}%"></i></div></div>
        ${claimed ? `<button class="if-btn" disabled>✓ Done</button>` :
          done ? `<button class="if-btn g" data-claim="${d.id}">Claim ${COIN}${d.reward}</button>` :
          `<button class="if-btn" disabled>${prog}/${d.target}</button>`}
      </div>`;
    }).join("");
    return panel("📋 Daily Quests", rows + `<div style="text-align:center;opacity:.7;font-size:12px;margin-top:8px">Resets every day at midnight</div>`);
  }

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
    if (d.zone) return openModal("zone:" + d.zone);
    if (d.claim) return claimQuest(d.claim);
    if (d.home) { modal = ""; draw(); return focusHome(); }
    if (d.locked) return toast(`🔒 ${d.locked} opens in a future update`);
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
  /* CoC-style camera: pinch to zoom (0.9x – 4.5x), drag to pan */
  let pinch = null;
  function onTouch(e) {
    if (modal) return;
    if (e.type === "touchstart" && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinch = {
        d: Math.hypot(dx, dy) || 1,
        z: zoom,
        mx: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        my: (e.touches[0].clientY + e.touches[1].clientY) / 2,
      };
    } else if (e.type === "touchmove" && pinch && e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const d = Math.hypot(dx, dy) || 1;
      const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const my = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      const nz = Math.max(0.9, Math.min(4.5, pinch.z * d / pinch.d));
      zoomTo(nz, mx, my);
    } else if (e.type === "touchend" || e.type === "touchcancel") {
      if (e.touches.length < 2) pinch = null;
    }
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
    const imgs = ["world-animated-base", "soil", "c1", "c2", "c3", "house1", "house2"];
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
    loadQuests();
    shell();
    checkDailyReward();
  }
  function checkDailyReward() {
    try {
      const key = "island_daily_" + (S?.id || "guest");
      const today = new Date().toISOString().slice(0, 10);
      const last = localStorage.getItem(key);
      if (last === today) return;
      localStorage.setItem(key, today);
      // Show a friendly daily welcome after short delay
      setTimeout(() => {
        if (!$("#if-root") || !S) return;
        toast("🌅 Daily visit! Come back tomorrow for more rewards");
        // Small client-side seed gift if they have very few
        if (S.seeds < 3) {
          // Visual only – real gift needs server support
          toast("🌱 Free seeds are waiting at the Market");
        }
      }, 1200);
    } catch {}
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
    modal = ""; S = null; zoom = 1.6; edit = false; sel = -1; ghost = null; drag = null;
    root.innerHTML = `<div class="if-splash"><img src="${A}icon.webp${V}" alt=""><h1>Island City</h1><div class="if-prog"><i id="if-pg"></i></div><small id="if-pt">Loading… 0%</small><button class="if-x" data-close="1">✕</button></div>`;
    boot(root);
    clearInterval(timer); timer = setInterval(tick, 1000);
    try {
      tg?.ready?.();
      tg?.expand?.();
      tg?.requestFullscreen?.();
      tg?.BackButton?.show();
      tg?.BackButton?.onClick(closeGame);
      tg?.disableVerticalSwipes?.();
    } catch {}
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
