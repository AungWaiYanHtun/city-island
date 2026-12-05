/* Profile tab + Settings (Themes, Font, Text size) — saved on this device only. */
(function () {
  const tg = window.Telegram?.WebApp;
  const me = tg?.initDataUnsafe?.user || {};
  const ls = { get: (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } },
               set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} } };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------- Themes ----------
  // bg, panel, text, muted, accent, light?
  const THEMES = {
    classic:  ["#111314", "#1b1d1f", "#f2f3f3", "#969b9e", "#d8b56c", 0, "Classic"],
    day:      ["#f2f7ff", "#ffffff", "#14202e", "#5f6b7a", "#1f6fff", 1, "Day"],
    night:    ["#0a0e1a", "#141a2b", "#eef2ff", "#8f9bb8", "#5b8cff", 0, "Night"],
    ocean:    ["#05202b", "#0b2f3d", "#e6f7fb", "#86b3c0", "#19c3d9", 0, "Ocean"],
    sunset:   ["#fff4ec", "#ffffff", "#3a1d10", "#8a6352", "#ff7a3d", 1, "Sunset"],
    forest:   ["#0d1912", "#15261c", "#e9f5ec", "#8fae98", "#3fbf6f", 0, "Forest"],
    lavender: ["#f4f0ff", "#ffffff", "#2a1f45", "#776c94", "#8b5cf6", 1, "Lavender"],
    sakura:   ["#fff1f5", "#ffffff", "#43172a", "#94667a", "#ff5c93", 1, "Sakura"],
    mint:     ["#eefaf5", "#ffffff", "#123327", "#5e8576", "#10b981", 1, "Mint"],
    galaxy:   ["#120b24", "#1d1338", "#f1ebff", "#a397c4", "#b06bff", 0, "Galaxy"],
    coffee:   ["#1c1410", "#2a1e17", "#f5ece4", "#b39f90", "#c98a4b", 0, "Coffee"],
    gold:     ["#0d0c0a", "#1a1712", "#f7efd9", "#ad9f80", "#e5bd54", 0, "Royal Gold"],
  };
  const themePref = () => (THEMES[ls.get("csl_theme")] ? ls.get("csl_theme") : "classic");
  function applyTheme() {
    const T = THEMES[themePref()], r = document.documentElement.style;
    r.setProperty("--bg", T[0]); r.setProperty("--panel", T[1]); r.setProperty("--panel2", T[1]);
    r.setProperty("--text", T[2]); r.setProperty("--muted", T[3]); r.setProperty("--gold", T[4]); r.setProperty("--gold2", T[4]);
    r.setProperty("--line", T[5] ? "rgba(0,0,0,.1)" : "rgba(255,255,255,.12)");
    r.setProperty("color-scheme", T[5] ? "light" : "dark");
    document.documentElement.classList.toggle("csl-light", !!T[5]);
    try { tg?.setHeaderColor?.(T[0]); tg?.setBackgroundColor?.(T[0]); tg?.setBottomBarColor?.(T[1]); } catch {}
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = T[0];
    applyAccent();
  }

  // ---------- Accent colour + title decoration ----------
  const ACCENTS = ["", "#1677ff", "#8b3dff", "#ff8a00", "#ff2d87", "#f0362b", "#0aa8b8", "#d19a00"];
  const accentPref = () => (/^#[0-9a-f]{6}$/i.test(ls.get("csl_accent")) ? ls.get("csl_accent") : "");
  function applyAccent() {
    const a = accentPref() || THEMES[themePref()][4], r = document.documentElement.style;
    r.setProperty("--acc", a); r.setProperty("--pillbg", `color-mix(in srgb, ${a} 16%, transparent)`);
  }
  const DECOS = { none: ["", "", "None"], royal: ["꧁༺ ", " ༻꧂", "Royal"], heart: ["♡ ", " ♡", "Heart"], bracket: ["『", "』", "Bracket"],
    hearts: ["♥︎ ", " ♥︎", "Hearts"], sparkle: ["✧･ﾟ: ✧ ", " ✧:･ﾟ✧", "Sparkle"] };
  const decoPref = () => (DECOS[ls.get("csl_deco")] ? ls.get("csl_deco") : "none");
  function applyDeco() {
    const name = document.querySelector(".brand > span:not(.brand-mark)"); if (!name) return;
    let l = name.querySelector(".csl-dl"), r = name.querySelector(".csl-dr");
    if (!l) { l = document.createElement("span"); l.className = "csl-dl"; l.setAttribute("data-raw", ""); name.prepend(l); }
    if (!r) { r = document.createElement("span"); r.className = "csl-dr"; r.setAttribute("data-raw", ""); const sm = name.querySelector("small"); sm ? name.insertBefore(r, sm) : name.append(r); }
    const d = DECOS[decoPref()]; l.textContent = d[0]; r.textContent = d[1];
  }

  // ---------- Text size ----------
  const SIZES = { small: 0.88, default: 1, large: 1.14 };
  const sizePref = () => (SIZES[ls.get("csl_tsize")] ? ls.get("csl_tsize") : "default");
  function applySize() { document.documentElement.style.zoom = SIZES[sizePref()]; }

  // ---------- Font (Unicode letter styles; Myanmar text, emoji and inputs stay as they are) ----------
  const FONTS = { script: [0x1D4D0, 0x1D4EA, 0], bolditalic: [0x1D468, 0x1D482, 0], bold: [0x1D400, 0x1D41A, 0x1D7CE], sansbi: [0x1D63C, 0x1D656, 0],
    double: [0x1D538, 0x1D552, 0x1D7D8], fraktur: [0x1D56C, 0x1D586, 0], wide: [0xFF21, 0xFF41, 0xFF10], circle: [0x24B6, 0x24D0, 0],
    bubble: [0x1F150, 0x1F150, 0], smallcaps: "smallcaps" };
  const FONT_CARDS = [["system", "Aa", "Normal"], ["script", "𝓐𝓪", "Script"], ["bolditalic", "𝑨𝒂", "Bold Italic"], ["bold", "𝐀𝐚", "Bold"],
    ["sansbi", "𝘼𝙖", "Sans Italic"], ["double", "𝔸𝕒", "Double"], ["fraktur", "𝕬𝖆", "Gothic"], ["wide", "Ａａ", "Wide"],
    ["circle", "Ⓐⓐ", "Circle"], ["bubble", "🅐🅐", "Bubble"], ["smallcaps", "ᴀᴀ", "Small Caps"]];
  const DBL = { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" }, SMALL = "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ";
  const fontPref = () => (FONTS[ls.get("csl_font")] ? ls.get("csl_font") : "system");
  function fx(s, f) {
    const F = FONTS[f]; if (!F || !s) return s;
    return s.replace(/[A-Za-z0-9]/g, (ch) => {
      const c = ch.charCodeAt(0), up = c > 64 && c < 91, lo = c > 96, dg = c < 58;
      if (F === "smallcaps") return lo ? SMALL.charAt(c - 97) : ch;
      if (f === "double" && DBL[ch]) return DBL[ch];
      if (dg) return F[2] ? String.fromCodePoint(F[2] + c - 48) : ch;
      return String.fromCodePoint((up ? F[0] : F[1]) + (up ? c - 65 : c - 97));
    });
  }
  const SKIP = { INPUT: 1, TEXTAREA: 1, SCRIPT: 1, STYLE: 1, CODE: 1 };
  function skip(n) { for (let p = n.parentNode; p && p !== document.body; p = p.parentNode) if (SKIP[p.nodeName] || p.hasAttribute?.("data-raw")) return true; return false; }
  function fxNode(t, f) {
    const cur = t.nodeValue, raw = t.__raw != null && cur === t.__out ? t.__raw : cur;
    const out = f === "system" ? raw : fx(raw, f);
    t.__raw = raw; t.__out = out; if (cur !== out) t.nodeValue = out;
  }
  function fxTree(root, f) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let t;
    while ((t = w.nextNode())) if (!skip(t)) fxNode(t, f);
  }
  let obs = null;
  function applyFont() {
    const f = fontPref(); fxTree(document.body, f);
    if (f === "system") { obs?.disconnect(); obs = null; return; }
    if (!obs) {
      obs = new MutationObserver((ms) => {
        const f2 = fontPref();
        for (const m of ms) {
          if (m.type === "characterData") { if (!skip(m.target)) fxNode(m.target, f2); }
          else m.addedNodes.forEach((n) => n.nodeType === 3 ? (!skip(n) && fxNode(n, f2)) : n.nodeType === 1 && fxTree(n, f2));
        }
      });
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  // ---------- CSS ----------
  const css = `
  html{-webkit-text-size-adjust:100%}
  body{background:var(--bg)!important;color:var(--text)!important;padding-bottom:calc(64px + env(safe-area-inset-bottom,0px));font-size:14px}
  .topbar{height:54px!important;padding:0 14px!important;background:var(--bg)!important}
  .brand{font-size:15px!important;color:var(--text)!important}.brand-mark{width:32px!important;height:32px!important;font-size:18px!important;border-radius:10px!important}
  .brand small{font-size:7px!important}
  main{padding:0 12px!important}
  html.csl-light .ambient{display:none}
  html.csl-light #cc-pill{background:rgba(0,0,0,.07)}
  html.csl-light .cc-back{background:rgba(0,0,0,.3)}
  #csl-nav{position:fixed;left:0;right:0;bottom:0;z-index:60;display:flex;background:var(--panel);border-top:1px solid var(--line);padding:4px 0 calc(4px + env(safe-area-inset-bottom,0px))}
  #csl-nav button{flex:1;border:0;background:none;color:var(--muted);display:flex;flex-direction:column;align-items:center;gap:2px;font-size:11px;font-weight:600;padding:5px 0}
  #csl-nav button i{font-style:normal;font-size:20px;line-height:1}
  #csl-nav button.on{color:var(--acc)}
  #csl-prof,#csl-set{display:none;padding:14px 14px 20px;max-width:560px;margin:0 auto}
  body.tab-profile main,body.tab-settings main{display:none}
  body.tab-profile #csl-prof{display:block}body.tab-settings #csl-set{display:block}
  body.tab-settings #csl-nav,body.tab-settings .topbar,body.tab-settings #cc-pill{display:none!important}
  .pf-hero{text-align:center;padding:10px 0 6px}
  .pf-av{width:84px;height:84px;border-radius:50%;margin:0 auto 10px;display:grid;place-items:center;font-size:34px;font-weight:800;color:#fff;background:linear-gradient(135deg,var(--acc),#7a5cff);overflow:hidden}
  .pf-av img{width:100%;height:100%;object-fit:cover}
  .pf-name{font-size:19px;font-weight:800}.pf-user{color:var(--muted);font-size:13px;margin-top:2px}
  .pf-acts{display:flex;gap:10px;justify-content:center;margin:14px 0}
  .pf-act{flex:1;max-width:130px;border:0;border-radius:14px;background:var(--panel);color:var(--text);padding:10px 6px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px;font-weight:600}
  .pf-act i{font-style:normal;font-size:20px}
  .pf-card{background:var(--panel);border-radius:14px;overflow:hidden;margin-bottom:12px}
  .pf-row{width:100%;border:0;background:none;color:var(--text);display:flex;align-items:center;gap:12px;padding:12px 14px;font-size:14px;text-align:left}
  .pf-row+.pf-row{border-top:1px solid var(--line)}
  .pf-row .l{flex:1}.pf-row .v{color:var(--muted);font-size:13px;display:flex;align-items:center;gap:4px}.pf-row .ch{color:var(--muted)}
  .pf-row small{display:block;color:var(--muted);font-size:12px}
  .set-head{display:flex;align-items:center;margin:0 -4px 14px}
  .set-head button{border:0;background:var(--panel);color:var(--text);width:44px;height:44px;border-radius:50%;font-size:22px;box-shadow:0 1px 4px rgba(0,0,0,.12);flex:none}
  .set-head b{flex:1;text-align:center;font-size:19px;font-weight:700}.set-head .sp{width:44px;flex:none}
  .set-hd{color:var(--acc);font-weight:700;font-size:15px;margin:14px 4px 8px}
  .hs{display:flex;gap:12px;overflow-x:auto;padding:2px 2px 12px;scrollbar-width:none;-webkit-overflow-scrolling:touch}.hs::-webkit-scrollbar{display:none}
  .th-card{flex:none;border:0;background:none;color:var(--muted);padding:0;display:flex;flex-direction:column;align-items:center;gap:7px;font-size:13px}
  .th-prev{position:relative;display:block;width:80px;height:104px;border-radius:16px;border:2.5px solid transparent;box-shadow:0 1px 4px rgba(0,0,0,.18);overflow:hidden}
  .th-prev i{position:absolute;left:10px;height:18px;border-radius:7px}
  .th-prev i:first-child{top:11px;right:10px}.th-prev i:nth-child(2){top:37px;width:40px}
  .th-prev b{position:absolute;left:20px;right:20px;bottom:11px;height:8px;border-radius:5px}
  .th-card.on .th-prev{border-color:var(--acc)}.th-card.on{color:var(--acc);font-weight:700}
  .f-card{flex:none;width:80px;height:80px;border-radius:16px;background:var(--panel);border:2.5px solid transparent;color:var(--muted);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:12px;box-shadow:0 1px 2px rgba(0,0,0,.08);padding:0}
  .f-card .aa{font-size:26px;font-weight:600;color:var(--text);line-height:1.1}
  .f-card.on{border-color:var(--acc)}.f-card.on>span:last-child{color:var(--acc);font-weight:700}
  .f-card.d{width:104px}.f-card.d .aa{font-size:14px;white-space:nowrap}
  .set-card{background:var(--panel);border-radius:18px;overflow:hidden;margin-bottom:14px}
  .set-sub{padding:14px 16px 2px;font-size:15px;font-weight:500}.set-sub.sep{border-top:1px solid var(--line);margin-top:6px}
  .sw{display:flex;flex-wrap:wrap;gap:11px;padding:10px 16px 14px}
  .sw button{width:32px;height:32px;border-radius:50%;border:0;background:var(--c);box-shadow:0 0 0 2px var(--panel);padding:0}
  .sw button.on{box-shadow:0 0 0 3px var(--panel),0 0 0 5.5px var(--c)}
  .seg{display:flex;gap:4px;padding:5px}
  .seg button{flex:1;border:0;border-radius:14px;background:none;color:var(--text);padding:10px 4px;font-size:14px;font-weight:500}
  .seg button.on{background:var(--pillbg);color:var(--acc);font-weight:700}
  .pv-classic{background:linear-gradient(180deg,#22262a,#0f1112)}.pv-classic i{background:rgba(255,255,255,.1)}.pv-classic b{background:linear-gradient(90deg,#c9a24f,#f0d39b)}
  .pv-day{background:linear-gradient(170deg,#ffffff,#d9e7ff 60%,#e6ddff)}.pv-day i{background:#fff;box-shadow:0 1px 3px rgba(40,80,160,.12)}.pv-day b{background:linear-gradient(90deg,#3b7cff,#7a6bff)}
  .pv-night{background:radial-gradient(circle at 80% 10%,#22305e,#0a0e1a 60%)}.pv-night i{background:rgba(255,255,255,.09)}.pv-night b{background:linear-gradient(90deg,#4f7dff,#8a6bff)}
  .pv-ocean{background:linear-gradient(180deg,#0c4a5c,#05202b 70%)}.pv-ocean i{background:rgba(255,255,255,.12)}.pv-ocean b{background:linear-gradient(90deg,#10b5cc,#3fe6c8)}
  .pv-sunset{background:linear-gradient(170deg,#ffe0c4,#ffb8a0 55%,#ffb6cf)}.pv-sunset i{background:rgba(255,255,255,.85)}.pv-sunset b{background:linear-gradient(90deg,#ff6b3d,#ff3d7f)}
  .pv-forest{background:linear-gradient(180deg,#1f3d2b,#0d1912 70%)}.pv-forest i{background:rgba(255,255,255,.1)}.pv-forest b{background:linear-gradient(90deg,#34b36d,#9bd94a)}
  .pv-lavender{background:linear-gradient(180deg,#f7f3ff,#ddd0ff)}.pv-lavender i{background:#fff}.pv-lavender b{background:#7c5ce6}
  .pv-sakura{background:linear-gradient(180deg,#fff4f8,#ffcfdf)}.pv-sakura i{background:#fff}.pv-sakura b{background:#e8508a}
  .pv-mint{background:linear-gradient(180deg,#f2fdf8,#c9efdf)}.pv-mint i{background:#fff}.pv-mint b{background:#14a072}
  .pv-galaxy{background:linear-gradient(160deg,#2a1660,#0c0718 60%,#3a1050)}.pv-galaxy i{background:rgba(255,255,255,.12)}.pv-galaxy b{background:#a78bfa}
  .pv-coffee{background:linear-gradient(180deg,#3a281d,#140e0b)}.pv-coffee i{background:rgba(255,255,255,.1)}.pv-coffee b{background:#d39a66}
  .pv-gold{background:linear-gradient(160deg,#2a2412,#0d0c0a 60%)}.pv-gold i{background:rgba(226,189,69,.18)}.pv-gold b{background:#e2bd45}
  .toast{bottom:calc(76px + env(safe-area-inset-bottom,0px))!important}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  // ---------- views ----------
  const coinImg = '<img src="assets/coin.png" alt="" style="width:18px;height:18px;object-fit:contain">';
  const walletCoins = () => { try { return (window.CityCoins?.get()?.coins ?? JSON.parse(localStorage.getItem("cc_w_" + (window.Telegram?.WebApp?.initDataUnsafe?.user?.id || "guest")) || "{}").coins ?? 0); } catch { return 0; } };
  function initials() { return esc(((me.first_name || me.username || "?")[0] || "?").toUpperCase()); }
  function renderProfile() {
    const name = [me.first_name, me.last_name].filter(Boolean).join(" ") || "Player";
    const coins = walletCoins();
    document.getElementById("csl-prof").innerHTML = `
      <div class="pf-hero">
        <div class="pf-av">${me.photo_url ? `<img src="${esc(me.photo_url)}" alt="" onerror="this.remove()">` : ""}${me.photo_url ? "" : initials()}</div>
        <div class="pf-name">${esc(name)}</div>
        <div class="pf-user">${me.username ? "@" + esc(me.username) + " · " : ""}ID ${esc(me.id || "-")}</div>
      </div>
      <div class="pf-acts">
        <button class="pf-act" id="pf-wallet"><i>${coinImg}</i>Wallet</button>
        <button class="pf-act" id="pf-mis"><i>🎯</i>Missions</button>
        <button class="pf-act" id="pf-set"><i>⚙️</i>Settings</button>
      </div>
      <div class="pf-card">
        <button class="pf-row" id="pf-bal"><span>${coinImg}</span><span class="l">City Coins balance</span><span class="v">${coins}</span><span class="ch">›</span></button>
        <button class="pf-row" id="pf-copy"><span>🆔</span><span class="l">Player ID<small>Tap to copy</small></span><span class="v">${esc(me.id || "-")}</span></button>
        <button class="pf-row" id="pf-logout"><span>🚪</span><span class="l">Log out</span><span class="v"></span></button>
      </div>
      <div class="pf-card">
        <button class="pf-row" id="pf-set2"><span>🎨</span><span class="l">Themes, font & text size</span><span class="ch">›</span></button>
      </div>`;
    const $ = (id) => document.getElementById(id);
    $("pf-wallet").onclick = $("pf-bal").onclick = () => window.CityCoins?.open();
    $("pf-mis").onclick = () => window.CityCoins?.missions();
    $("pf-set").onclick = $("pf-set2").onclick = () => show("settings");
    $("pf-logout").onclick = () => { if (confirm("Log out?")) window.CityAuth?.logout(); };
    $("pf-copy").onclick = () => { try { navigator.clipboard.writeText(String(me.id)); } catch {} tg?.HapticFeedback?.notificationOccurred("success"); };
  }
  function renderSettings() {
    const th = themePref(), f = fontPref(), z = sizePref(), ac = accentPref(), dc = decoPref(), defAcc = THEMES[th][4];
    document.getElementById("csl-set").innerHTML = `
      <div class="set-head"><button id="set-back" aria-label="Back">←</button><b>Settings</b><span class="sp"></span></div>
      <div class="set-hd">Themes</div>
      <div class="hs">${Object.entries(THEMES).map(([k, T]) => `
        <button class="th-card ${k === th ? "on" : ""}" data-th="${k}"><span class="th-prev pv-${k}"><i></i><i></i><b></b></span><span>${T[6]}</span></button>`).join("")}</div>
      <div class="set-hd">Font</div>
      <div class="hs">${FONT_CARDS.map(([k, aa, n]) => `<button class="f-card ${k === f ? "on" : ""}" data-f="${k}"><span class="aa" data-raw>${aa}</span><span data-raw>${n}</span></button>`).join("")}</div>
      <div class="set-hd">Title decoration</div>
      <div class="hs">${Object.entries(DECOS).map(([k, d]) => `<button class="f-card d ${k === dc ? "on" : ""}" data-dc="${k}"><span class="aa" data-raw>${k === "none" ? "CityStoryLove" : esc(d[0] + "CSL" + d[1])}</span><span data-raw>${d[2]}</span></button>`).join("")}</div>
      <div class="set-hd">Appearance</div>
      <div class="set-card">
        <div class="set-sub">Accent color</div>
        <div class="sw">${ACCENTS.map((c) => `<button data-ac="${c}" class="${c === ac ? "on" : ""}" style="--c:${c || defAcc}" aria-label="${c || "Theme default"}"></button>`).join("")}</div>
        <div class="set-sub sep">Text size</div>
        <div class="seg">${["small", "default", "large"].map((k) => `<button data-z="${k}" class="${k === z ? "on" : ""}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div>
      </div>
      <div class="set-card">
        <button class="pf-row" id="set-bal"><span>${coinImg}</span><span class="l">City Coins balance</span><span class="v">${walletCoins()}</span><span class="ch">›</span></button>
      </div>
      <p style="color:var(--muted);font-size:12px;text-align:center;margin-top:6px">Saved on this device only.</p>`;
    const root = document.getElementById("csl-set");
    const redo = () => { renderSettings(); tg?.HapticFeedback?.selectionChanged?.(); };
    root.querySelector("#set-back").onclick = () => show("profile");
    root.querySelector("#set-bal").onclick = () => window.CityCoins?.open();
    root.querySelectorAll("[data-th]").forEach((b) => b.onclick = () => { ls.set("csl_theme", b.dataset.th === "classic" ? "" : b.dataset.th); applyTheme(); redo(); });
    root.querySelectorAll("[data-f]").forEach((b) => b.onclick = () => { ls.set("csl_font", b.dataset.f === "system" ? "" : b.dataset.f); applyFont(); redo(); });
    root.querySelectorAll("[data-dc]").forEach((b) => b.onclick = () => { ls.set("csl_deco", b.dataset.dc === "none" ? "" : b.dataset.dc); applyDeco(); redo(); });
    root.querySelectorAll("[data-ac]").forEach((b) => b.onclick = () => { ls.set("csl_accent", b.dataset.ac); applyAccent(); redo(); });
    root.querySelectorAll("[data-z]").forEach((b) => b.onclick = () => { ls.set("csl_tsize", b.dataset.z === "default" ? "" : b.dataset.z); applySize(); redo(); });
  }
  function show(tab) {
    document.body.classList.remove("tab-profile", "tab-settings");
    if (tab === "profile") { renderProfile(); document.body.classList.add("tab-profile"); }
    if (tab === "settings") { renderSettings(); document.body.classList.add("tab-settings"); }
    document.querySelectorAll("#csl-nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === (tab === "settings" ? "profile" : tab)));
    try { tab === "home" ? tg?.BackButton?.hide() : tg?.BackButton?.show(); } catch {}
    window.scrollTo(0, 0);
  }

  function mount() {
    const prof = document.createElement("section"); prof.id = "csl-prof";
    const set = document.createElement("section"); set.id = "csl-set";
    const nav = document.createElement("nav"); nav.id = "csl-nav";
    nav.innerHTML = `<button data-tab="home" class="on"><i>🏠</i>Home</button><button data-tab="profile"><i>👤</i>Profile</button>`;
    nav.querySelectorAll("button").forEach((b) => b.onclick = () => show(b.dataset.tab));
    document.body.append(prof, set, nav);
    try { tg?.BackButton?.onClick(() => show(document.body.classList.contains("tab-settings") ? "profile" : "home")); } catch {}
    applyDeco(); applyFont();
  }
  applyTheme(); applySize();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
