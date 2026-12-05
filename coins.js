/* City Coins: pill in the top bar -> wallet sheet (balance, Missions, History).
   Missions: Watch ads (AdsGram reward block 58330, +10, 20/day) and a free daily Lucky Spin.
   The Cloudflare Worker (Durable Object "Bank") keeps balances and daily limits. */
(function () {
  const tg = window.Telegram?.WebApp;
  const API = (window.VIDEOSPACE_CONFIG?.GAME_API_URL || "").replace(/\/$/, "");
  const AD_BLOCK = window.VIDEOSPACE_CONFIG?.ADSGRAM_BLOCK_ID || "58330";
  let W = { coins: 0, ads: 0, adsMax: 20, adReward: 10, spinsLeft: 0, history: [] };
  let adCtl = null, busy = false;
  const C = '<img src="assets/coin.png" class="cc-coin" alt="">';
  const BOT = window.VIDEOSPACE_CONFIG?.TELEGRAM_BOT_USERNAME || "";
  const me = tg?.initDataUnsafe?.user || {};
  // wallet cache is per Telegram account, so two accounts on one phone never see each other's coins
  const CK = "cc_w_" + (me.id || "guest");

  const css = `
  #cc-pill{position:fixed;top:12px;right:14px;z-index:50;display:flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.12);backdrop-filter:blur(8px);font-weight:700;border:0;color:inherit;font-size:14px}
  .cc-back{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:90;display:flex;align-items:flex-end}
  .cc-sheet{width:100%;max-height:88vh;overflow:auto;background:var(--panel,#1b1915);color:var(--text,#f4efe6);border-radius:18px 18px 0 0;padding:10px 14px 22px;font-size:14px;animation:ccUp .25s ease}
  @keyframes ccUp{from{transform:translateY(40px);opacity:0}}
  .cc-grab{width:44px;height:5px;border-radius:9px;background:#555;margin:0 auto 10px}
  .cc-head{display:flex;align-items:center;gap:10px;margin-bottom:12px}.cc-head h3{flex:1;margin:0;font-size:17px}
  .cc-x,.cc-bk{border:0;background:rgba(255,255,255,.08);color:inherit;width:30px;height:30px;border-radius:50%;font-size:14px}
  .cc-card{border-radius:20px;padding:16px 10px;text-align:center;background:linear-gradient(135deg,#1f6fff,#22c3f3);color:#fff;box-shadow:0 10px 30px rgba(30,110,255,.35)}
  .cc-card b{font-size:34px;display:block}.cc-card span{opacity:.9}
  .cc-acts{display:flex;justify-content:center;margin:12px 0}
  .cc-act{border:0;background:none;color:inherit;display:flex;flex-direction:column;align-items:center;gap:5px;font-weight:600;font-size:12px}
  .cc-act i{font-style:normal;width:46px;height:46px;border-radius:50%;background:rgba(127,127,127,.15);display:grid;place-items:center;font-size:19px}
  .cc-sub{color:#d9b66a;font-weight:700;margin:14px 0 6px}
  .cc-row{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:12px;background:rgba(127,127,127,.09);margin-bottom:7px}
  .cc-row .cc-ic{width:38px;height:38px;border-radius:10px;background:rgba(127,127,127,.15);display:grid;place-items:center;font-size:18px}
  .cc-row .cc-t{flex:1}.cc-row .cc-t b{display:block}.cc-row .cc-t b{font-size:14px}.cc-row .cc-t small{opacity:.7;font-size:12px}
  .cc-row .cc-r{font-weight:700;color:#4fc3ff;font-size:13px}.cc-plus{color:#4cd07d!important}
  .cc-row.cc-btn{cursor:pointer}.cc-row.cc-off{opacity:.5}
  .cc-coin{width:1.15em;height:1.15em;vertical-align:-.2em;object-fit:contain}
  .cc-card .cc-coin{width:42px;height:42px;vertical-align:middle;margin-right:8px}
  .cc-card b{display:inline!important;vertical-align:middle}
  .cc-acts{gap:16px}
  .cc-in{width:100%;box-sizing:border-box;padding:11px;border-radius:12px;border:1px solid rgba(127,127,127,.3);background:rgba(127,127,127,.08);color:inherit;font-size:15px;margin:6px 0 10px}
  .cc-go{width:100%;padding:11px;border:0;border-radius:12px;background:#1f6fff;color:#fff;font-weight:700;font-size:15px}
  .cc-go:disabled{opacity:.5}
  .cc-err{color:#ff7a7a;font-size:14px;min-height:18px}
  .cc-id{font-size:22px;font-weight:800;text-align:center;letter-spacing:1px;margin:14px 0}
  .cc-packs{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .cc-pack{border:0;border-radius:12px;padding:11px;background:rgba(127,127,127,.1);color:inherit;text-align:center}
  .cc-pack b{display:block;font-size:17px}.cc-pack small{opacity:.7}
  #cc-banner{display:flex;align-items:center;gap:10px;margin:10px 0;padding:10px 12px;border-radius:14px;background:rgba(31,111,255,.12);border-left:3px solid #1f6fff;font-size:13px}#cc-banner b{font-size:14px}#cc-banner small{font-size:11.5px}
  #cc-banner div{flex:1}#cc-banner b{display:block}#cc-banner small{opacity:.75}
  #cc-banner button{border:0;border-radius:999px;padding:7px 15px;font-size:13px;background:#1f6fff;color:#fff;font-weight:700}
  .cc-note{font-size:12px;opacity:.6;text-align:center;margin-top:12px}
  .cc-spin{display:inline-block;width:20px;height:20px;border:3px solid #fff4;border-top-color:#fff;border-radius:50%;animation:ccR 1s linear infinite;vertical-align:middle}
  @keyframes ccR{to{transform:rotate(360deg)}}
  .cg-back{position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.55);display:grid;place-items:center;animation:cgFade .2s ease}
  .cg-back.out{opacity:0;transition:opacity .25s}
  @keyframes cgFade{from{opacity:0}}
  .cg-conf{position:fixed;inset:0;pointer-events:none;overflow:hidden}
  .cg-conf i{position:absolute;top:-20px;opacity:0;animation:cgFall linear forwards}
  @keyframes cgFall{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:.9;transform:translate(var(--x),105vh) rotate(720deg)}}
  .cg-box{position:relative;width:min(84vw,300px);border-radius:24px;padding:26px 18px 18px;text-align:center;color:#fff;
    background:linear-gradient(160deg,#2b1d5e,#1f6fff 70%,#22c3f3);box-shadow:0 20px 60px rgba(0,0,0,.5);overflow:hidden;animation:cgPop .45s cubic-bezier(.2,1.6,.4,1)}
  @keyframes cgPop{from{transform:scale(.4);opacity:0}}
  .cg-rays{position:absolute;left:50%;top:62px;width:260px;height:260px;margin:-130px 0 0 -130px;border-radius:50%;
    background:repeating-conic-gradient(rgba(255,255,255,.16) 0 12deg,transparent 12deg 24deg);animation:ccR 8s linear infinite;pointer-events:none}
  .cg-coin{position:relative;width:84px;height:84px;object-fit:contain;animation:cgBounce 1.2s ease-in-out infinite;filter:drop-shadow(0 6px 14px rgba(255,200,60,.6))}
  @keyframes cgBounce{50%{transform:translateY(-8px) rotate(-6deg) scale(1.05)}}
  .cg-t{position:relative;font-size:22px;font-weight:800;margin-top:8px;text-shadow:0 2px 8px rgba(0,0,0,.3)}
  .cg-amt{position:relative;font-size:34px;font-weight:900;color:#ffe27a;margin:4px 0;display:flex;align-items:center;justify-content:center;gap:6px}
  .cg-amt img{width:32px;height:32px;object-fit:contain}
  .cg-sub{position:relative;font-size:13px;opacity:.85}
  .cg-ok{position:relative;margin-top:16px;width:100%;border:0;border-radius:14px;padding:12px;font-weight:800;font-size:15px;color:#3a2600;background:linear-gradient(90deg,#ffd54a,#ffb300);box-shadow:0 6px 18px rgba(255,180,0,.4)}
  .cc-wheel{font-size:52px;text-align:center;margin:10px 0}.cc-wheel.go{animation:ccR .5s linear infinite}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  function toast(m) {
    const el = document.getElementById("toast"); if (!el) return alert(m);
    el.textContent = m; el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 2600);
  }
  async function call(path, method = "GET", body) {
    const r = await fetch(API + path, { method, cache: "no-store", headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": tg.initData }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Network error");
    return d;
  }
  function setW(d) { W = { ...W, ...d }; const p = document.querySelector("#cc-pill b"); if (p) p.textContent = W.coins; try { localStorage.setItem(CK, JSON.stringify(W)); } catch {} }
  async function load() { try { setW(await call("/api/coins")); } catch {} }

  function close() { document.querySelector(".cc-back")?.remove(); }
  function sheet(html) {
    close();
    const b = document.createElement("div"); b.className = "cc-back";
    b.innerHTML = `<div class="cc-sheet"><div class="cc-grab"></div>${html}</div>`;
    b.addEventListener("click", (e) => { if (e.target === b) close(); });
    document.body.appendChild(b);
    b.querySelector(".cc-x")?.addEventListener("click", close);
    return b;
  }
  const fmt = (ts) => new Date(ts).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

  function openWallet() {
    const hist = (W.history || []).map((h) => `<div class="cc-row"><div class="cc-ic">${h.label.startsWith("Lucky") ? "🎡" : h.label.startsWith("Sent") ? "↑" : h.label.startsWith("Received") ? "↓" : h.label.startsWith("Bought") ? "⭐" : h.label.startsWith("Daily") ? "🎁" : h.label.startsWith("Shan") ? "🃏" : "📺"}</div><div class="cc-t"><b>${esc(h.label)}</b><small>${fmt(h.ts)}</small></div><div class="cc-r ${h.amount > 0 ? "cc-plus" : ""}" style="${h.amount < 0 ? "color:#e53935" : h.amount === 0 ? "color:#999" : ""}">${h.amount > 0 ? "+" : ""}${h.amount} ${C}</div></div>`).join("") || `<p class="cc-note">No history yet</p>`;
    const b = sheet(`<div class="cc-head"><h3>${C} City Coins</h3><button class="cc-x">✕</button></div>
      <div class="cc-card">${C}<b>${W.coins}</b><br><span>City Coins</span></div>
      <div class="cc-acts">
        <button class="cc-act" id="cc-snd"><i>↑</i>Send</button>
        <button class="cc-act" id="cc-rcv"><i>↓</i>Receive</button>
        <button class="cc-act" id="cc-buy"><i>＋</i>Buy</button>
        <button class="cc-act" id="cc-mis"><i>🎯</i>Missions</button></div>
      <div class="cc-sub">History</div>${hist}`);
    b.querySelector("#cc-mis").onclick = openMissions;
    b.querySelector("#cc-snd").onclick = () => openSend();
    b.querySelector("#cc-rcv").onclick = openReceive;
    b.querySelector("#cc-buy").onclick = openBuy;
  }

  const newKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function openSend(pre) {
    const b = sheet(`<div class="cc-head"><button class="cc-bk">‹</button><h3>Send City Coins</h3><button class="cc-x">✕</button></div>
      <small>To: Telegram ID or @username</small><input class="cc-in" id="cs-to" placeholder="123456789 or @username" value="${esc(pre || "")}">
      <small>Amount (balance: ${W.coins} ${C})</small><input class="cc-in" id="cs-am" type="number" inputmode="numeric" min="1" placeholder="0">
      <div class="cc-err" id="cs-err"></div><button class="cc-go" id="cs-go">Send</button>
      <p class="cc-note">They need to open CityStoryLove once to receive.</p>`);
    b.querySelector(".cc-bk").onclick = openWallet;
    const key = newKey();
    b.querySelector("#cs-go").onclick = async (e) => {
      const to = b.querySelector("#cs-to").value.trim(), am = Math.floor(Number(b.querySelector("#cs-am").value));
      const err = b.querySelector("#cs-err");
      if (!to) return (err.textContent = "Enter an ID or @username.");
      if (!(am > 0)) return (err.textContent = "Enter an amount.");
      if (am > W.coins) return (err.textContent = "Not enough City Coins.");
      e.currentTarget.disabled = true; err.textContent = "";
      try {
        const d = await call("/api/coins/send", "POST", { to, amount: am, key });
        setW(d); toast(`✅ Sent ${am} City Coins to ${d.sentTo}`); openWallet();
      } catch (x) { err.textContent = x.message; e.currentTarget.disabled = false; }
    };
  }

  function openReceive() {
    const link = BOT ? `https://t.me/${BOT}` : "";
    const b = sheet(`<div class="cc-head"><button class="cc-bk">‹</button><h3>Receive City Coins</h3><button class="cc-x">✕</button></div>
      <p class="cc-note" style="font-size:14px;opacity:.8">Share your ID${me.username ? " or @" + esc(me.username) : ""} so friends can send you City Coins.</p>
      <div class="cc-id">${esc(me.id || "-")}</div>
      <button class="cc-go" id="cr-copy">Copy ID</button>
      <button class="cc-go" id="cr-share" style="margin-top:10px;background:#2aa5e0">Share</button>`);
    b.querySelector(".cc-bk").onclick = openWallet;
    b.querySelector("#cr-copy").onclick = () => { try { navigator.clipboard.writeText(String(me.id)); toast("Copied!"); } catch { toast(String(me.id)); } };
    b.querySelector("#cr-share").onclick = () => {
      const txt = `Send me City Coins on CityStoryLove! My ID: ${me.id}${me.username ? " (@" + me.username + ")" : ""}`;
      const u = "https://t.me/share/url?url=" + encodeURIComponent(link) + "&text=" + encodeURIComponent(txt);
      tg?.openTelegramLink ? tg.openTelegramLink(u) : window.open(u);
    };
  }

  async function openBuy() {
    const b = sheet(`<div class="cc-head"><button class="cc-bk">‹</button><h3>Buy City Coins</h3><button class="cc-x">✕</button></div>
      <div class="cc-packs" id="cb-p"><span class="cc-spin"></span></div><p class="cc-note">Paid with Telegram Stars ⭐</p>`);
    b.querySelector(".cc-bk").onclick = openWallet;
    let d = { rate: 10, packs: [10, 50, 100, 250, 500, 1000] };
    try { d = await call("/api/coins/packs"); } catch {}
    const box = b.querySelector("#cb-p");
    box.innerHTML = d.packs.map((s) => `<button class="cc-pack" data-s="${s}"><b>${C} ${s * d.rate}</b><small>⭐ ${s} Stars</small></button>`).join("");
    box.querySelectorAll(".cc-pack").forEach((btn) => btn.onclick = async () => {
      if (busy) return; busy = true; btn.disabled = true;
      try {
        const r = await call("/api/coins/buy", "POST", { stars: Number(btn.dataset.s) });
        tg.openInvoice(r.invoiceLink, (st) => {
          if (st === "paid") { const amt = Number(btn.dataset.s) * (d.rate || 10); celebrate(amt, "Bought with Telegram Stars"); setTimeout(() => load().then(openWallet), 2500); }
          else if (st === "failed") toast("Payment failed.");
        });
      } catch (x) { toast(x.message); }
      finally { busy = false; btn.disabled = false; }
    });
  }

  function openMissions() {
    const adDone = W.ads >= W.adsMax;
    const b = sheet(`<div class="cc-head"><button class="cc-bk">‹</button><h3>Missions</h3><button class="cc-x">✕</button></div>
      <div class="cc-row cc-btn ${W.bonusClaimed ? "cc-off" : ""}" id="cc-bo"><div class="cc-ic">🎁</div><div class="cc-t"><b>Daily Bonus · Day ${W.bonusDay || 1}</b><small>${W.bonusClaimed ? "Claimed today · come back tomorrow" : `Claim +${W.bonusAmount || 100} ${C} free`} every day</small></div><div class="cc-r">${W.bonusClaimed ? "✓" : "Claim ›"}</div></div>
      <div class="cc-row cc-btn ${adDone ? "cc-off" : ""}" id="cc-ad"><div class="cc-ic">📺</div><div class="cc-t"><b>Watch ads</b><small>+${W.adReward} ${C} for each ad · ${W.adsMax} ads a day</small></div><div class="cc-r">${W.ads} / ${W.adsMax} ›</div></div>
      <div class="cc-row cc-btn ${W.spinsLeft ? "" : "cc-off"}" id="cc-sp"><div class="cc-ic">🎡</div><div class="cc-t"><b>Lucky Spin</b><small>Free spin daily · win up to 10 ${C}</small></div><div class="cc-r">${W.spinsLeft} spins ›</div></div>
      <p class="cc-note">Limits reset every day at 00:00 (Myanmar time).</p>`);
    b.querySelector(".cc-bk").onclick = openWallet;
    b.querySelector("#cc-ad").onclick = watchAd;
    b.querySelector("#cc-bo").onclick = claimBonus;
    b.querySelector("#cc-sp").onclick = openSpin;
  }

  // ---------- Congratulations popup + confetti ----------
  function celebrate(amount, sub) {
    document.querySelector(".cg-back")?.remove();
    const cols = ["#ffd54a", "#ff5c93", "#4fc3ff", "#4cd07d", "#b06bff", "#ff8a00"];
    let conf = "";
    for (let i = 0; i < 70; i++) {
      const l = Math.random() * 100, d = (Math.random() * 0.6).toFixed(2), t = (1.8 + Math.random() * 1.4).toFixed(2);
      const w = 6 + Math.random() * 6, r = Math.random() > 0.5 ? "50%" : "2px", x = ((Math.random() - 0.5) * 160).toFixed(0);
      conf += `<i style="left:${l}%;width:${w}px;height:${w * 1.4}px;border-radius:${r};background:${cols[i % cols.length]};animation-delay:${d}s;animation-duration:${t}s;--x:${x}px"></i>`;
    }
    const el = document.createElement("div"); el.className = "cg-back";
    el.innerHTML = `<div class="cg-conf">${conf}</div>
      <div class="cg-box">
        <div class="cg-rays"></div>
        <img src="assets/coin.png" class="cg-coin" alt="">
        <div class="cg-t">Congratulations!</div>
        <div class="cg-amt">+${amount} <img src="assets/coin.png" alt=""></div>
        <div class="cg-sub">${esc(sub || "")}</div>
        <button class="cg-ok">Collect</button>
      </div>`;
    document.body.appendChild(el);
    tg?.HapticFeedback?.notificationOccurred("success");
    const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 250); };
    el.querySelector(".cg-ok").onclick = close;
    el.onclick = (e) => { if (e.target === el) close(); };
  }

  async function claimBonus() {
    if (busy) return;
    if (W.bonusClaimed) return toast("Daily Bonus already claimed. Come back tomorrow!");
    busy = true;
    try { const d = await call("/api/coins/bonus", "POST"); setW(d); celebrate(d.added, `Daily Bonus · Day ${d.day}`); }
    catch (e) { toast(e.message); }
    finally { busy = false; openMissions(); }
  }

  async function watchAd() {
    if (busy) return;
    if (W.ads >= W.adsMax) return toast("Daily ad limit reached. Come back tomorrow!");
    adCtl = adCtl || (window.Adsgram ? window.Adsgram.init({ blockId: AD_BLOCK }) : null);
    if (!adCtl) return toast(navigator.onLine === false ? "📡 Network error." : "No ad available right now. Try again later.");
    busy = true;
    const r = document.querySelector("#cc-ad .cc-r"); if (r) r.innerHTML = '<span class="cc-spin"></span>';
    try {
      const res = await adCtl.show();
      if (res && res.done) { const d = await call("/api/coins/ad", "POST"); setW(d); celebrate(d.added, "Reward for watching an ad"); }
      else toast("Ad not finished, no reward this time.");
    } catch (e) {
      toast(e?.description || e?.message || "No ad available right now. Try again later.");
    } finally { busy = false; openMissions(); }
  }

  function openSpin() {
    if (!W.spinsLeft) return toast("No spins left today. Come back tomorrow!");
    const b = sheet(`<div class="cc-head"><button class="cc-bk">‹</button><h3>Lucky Spin</h3><button class="cc-x">✕</button></div>
      <div class="cc-wheel" id="cc-wh">🎡</div><p class="cc-note" id="cc-msg" style="font-size:16px;opacity:1">Win 1, 2, 3, 5 or 10 ${C}</p>
      <div class="cc-acts"><button class="cc-act" id="cc-go"><i>▶</i>Spin</button></div>`);
    b.querySelector(".cc-bk").onclick = openMissions;
    b.querySelector("#cc-go").onclick = async (e) => {
      if (busy) return; busy = true; e.currentTarget.disabled = true;
      const wh = b.querySelector("#cc-wh"); wh.classList.add("go");
      try {
        const [d] = await Promise.all([call("/api/coins/spin", "POST"), new Promise((r) => setTimeout(r, 1800))]);
        setW(d); wh.classList.remove("go"); wh.textContent = "🎉";
        b.querySelector("#cc-msg").innerHTML = `You won ${d.prize} ${C}!`;
        celebrate(d.prize, "Lucky Spin prize");
      } catch (err) { wh.classList.remove("go"); toast(err.message); }
      finally { busy = false; }
    };
  }

  function mount() {
    const p = document.createElement("button"); p.id = "cc-pill"; p.innerHTML = C + " <b>0</b>";
    p.onclick = () => { openWallet(); load().then(() => document.querySelector(".cc-back") && document.querySelector(".cc-card") && openWallet()); };
    document.body.appendChild(p);
    const main = document.querySelector("main");
    if (main && !document.getElementById("cc-banner")) {
      const bn = document.createElement("div"); bn.id = "cc-banner";
      bn.innerHTML = `<div><b>🎯 Missions · free City Coins</b><small>Daily Bonus · watch ads · free Lucky Spin</small></div><button>Open</button>`;
      bn.querySelector("button").onclick = () => { openMissions(); load().then(() => document.getElementById("cc-ad") && openMissions()); };
      main.prepend(bn);
    }
    try { localStorage.removeItem("cc_w"); const c = JSON.parse(localStorage.getItem(CK) || "null"); if (c) setW(c); } catch {}   // old shared cache removed
    if (API && tg?.initData) load();
  }
  window.CityCoins = { open: openWallet, missions: openMissions, reload: load, celebrate, set: setW, get: () => W };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
