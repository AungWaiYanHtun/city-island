/* Telegram-style connection status in the header (same behaviour as Group City):
   - good connection  -> the CityStoryLove name shows
   - slow (a request takes > 400 ms on first load or while recovering) -> "Updating..."
   - offline / server not reachable -> "Connecting..." (retries with backoff until it answers)
   Every fetch() on the page is counted automatically, so no other file needs changes. */
(function () {
  const DEBOUNCE = 400, TIMEOUT = 15000, RETRY_MAX = 30000;
  const API = () => (window.VIDEOSPACE_CONFIG?.GAME_API_URL || "").replace(/\/$/, "");
  const net = { inflight: 0, initial: true, slow: false, slowT: 0, fail: false, offline: navigator.onLine === false, down: false, state: "ok", retryT: 0, retryMs: 0 };
  if (net.offline) net.down = true;

  const css = `
  .brand{position:relative}
  .brand>span:not(.brand-mark):not(.csl-st){transition:opacity .22s ease}
  .brand .csl-st{position:absolute;top:50%;transform:translateY(-50%);white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .22s ease;font-weight:700;font-size:16px;color:var(--text,#222)}
  .brand.net>span:not(.brand-mark):not(.csl-st){opacity:0}
  .brand.net .csl-st{opacity:1}
  .csl-dots i{font-style:normal;display:inline-block}
  .csl-dots i:nth-child(2){animation:cslD2 1.2s steps(1,end) infinite}
  .csl-dots i:nth-child(3){animation:cslD3 1.2s steps(1,end) infinite}
  @keyframes cslD2{0%{opacity:0}33.3%{opacity:1}}
  @keyframes cslD3{0%{opacity:0}66.6%{opacity:1}}
  @media (prefers-reduced-motion:reduce){.csl-dots i{animation:none!important}.brand .csl-nm>.csl-in,.brand .csl-st{transition:none}}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  // status sits over the brand name (the 💞 logo stays); the name fades out while it shows
  let brand = null, name = null, stEl = null, word = null;
  function mount() {
    if (word && brand.isConnected) return true;
    brand = document.querySelector(".brand"); if (!brand) return false;
    name = brand.querySelector(":scope > span:not(.brand-mark)"); if (!name) return false;
    stEl = document.createElement("span"); stEl.className = "csl-st"; stEl.setAttribute("role", "status");
    stEl.innerHTML = '<span class="csl-w">Connecting</span><span class="csl-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>';
    brand.appendChild(stEl); word = stEl.querySelector(".csl-w");
    return true;
  }
  function calc() {
    if (net.offline) return "connecting";
    if (net.slow && net.inflight > 0 && (net.initial || net.down)) return "updating";
    if (net.fail) return "connecting";
    return "ok";
  }
  function paint() {
    if (!mount()) return;
    stEl.style.left = name.offsetLeft + "px";
    brand.classList.toggle("net", net.state !== "ok");
    if (net.state !== "ok") word.textContent = net.state === "connecting" ? "Connecting" : "Updating";
  }
  function update() { const s = calc(); if (s !== net.state) { net.state = s; paint(); } }

  function retryReset() { clearTimeout(net.retryT); net.retryT = 0; net.retryMs = 0; }
  function retry() {
    if (net.retryT || net.offline) return;
    net.retryMs = Math.min(net.retryMs ? net.retryMs * 2 : 1000, RETRY_MAX);
    net.retryT = setTimeout(() => { net.retryT = 0; probe(); }, net.retryMs);
  }
  function probe() {
    if (net.offline) return;
    const u = API() ? API() + "/health" : location.href;
    window.fetch(u, { cache: "no-store", mode: API() ? "cors" : "same-origin" }).catch(() => {});
  }

  const raw = window.fetch.bind(window);
  const mine = (input) => {      // only our own server counts (ads / analytics never change the status)
    let u = ""; try { u = typeof input === "string" ? input : input instanceof URL ? input.href : input.url; } catch {}
    u = new URL(u, location.href).href;
    return (API() && u.startsWith(API())) || u.startsWith(location.origin);
  };
  window.fetch = function (input, init) {
    if (!mine(input)) return raw(input, init);
    init = init || {};
    let done = false, ctl = null;
    if (!init.signal && typeof AbortController === "function") { ctl = new AbortController(); init = { ...init, signal: ctl.signal }; }
    net.inflight++;
    if (!net.slow && !net.slowT) net.slowT = setTimeout(() => { net.slowT = 0; if (net.inflight > 0) { net.slow = true; update(); } }, DEBOUNCE);
    update();
    const to = ctl ? setTimeout(() => { if (!done) try { ctl.abort(); } catch {} }, TIMEOUT) : 0;
    const fin = (reached) => {
      if (done) return; done = true; clearTimeout(to);
      net.inflight = Math.max(0, net.inflight - 1);
      net.fail = !reached;
      if (!reached) { net.down = true; retry(); }
      else if (!net.offline) { net.down = false; retryReset(); }
      if (!net.inflight) { net.slow = false; clearTimeout(net.slowT); net.slowT = 0; net.initial = false; }
      update();
    };
    return raw(input, init).then(
      (r) => { fin(!(r && (r.status === 502 || r.status === 503 || r.status === 504))); return r; },
      (e) => { fin(false); throw e; });
  };

  addEventListener("offline", () => { net.offline = true; net.down = true; update(); });
  addEventListener("online", () => { net.offline = false; net.down = true; net.fail = true; retryReset(); update(); probe(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !net.offline && net.fail) probe(); });

  // first paint as soon as the header exists; also check once on start so "Connecting..." shows when the server is down
  const boot = () => { mount(); paint(); if (API()) probe(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  window.CSLNet = { state: () => net.state, probe };
})();
