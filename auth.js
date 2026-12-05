/* Username + password login for City Island (replaces Telegram login).
   Loads before coins.js / profile.js / farm.js. After login it exposes the same
   window.Telegram.WebApp shape the game already reads, so the other files keep working:
     initData        -> the session token (sent as X-Telegram-Init-Data to the Worker)
     initDataUnsafe.user -> { id, username, first_name }  */
(function () {
  const API = (window.VIDEOSPACE_CONFIG?.GAME_API_URL || "").replace(/\/$/, "");
  const KEY = "ci_session";
  let S = null;
  try { S = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}

  const noop = () => {};
  window.Telegram = { WebApp: {
    initData: S?.token || "",
    initDataUnsafe: { user: S?.user || {} },
    ready: noop, expand: noop, setHeaderColor: noop, setBackgroundColor: noop, setBottomBarColor: noop,
    disableVerticalSwipes: noop, enableVerticalSwipes: noop,
    BackButton: { show: noop, hide: noop, onClick: noop, offClick: noop },
    HapticFeedback: { impactOccurred: (t) => { try { navigator.vibrate?.(t === "heavy" ? 30 : 12); } catch {} }, notificationOccurred: noop, selectionChanged: noop },
    showConfirm: (text, cb) => cb(confirm(text)),
    openTelegramLink: (u) => window.open(u, "_blank"),
    openInvoice: (link, cb) => { window.open(link, "_blank"); cb && cb("pending"); },
  } };

  window.CityAuth = {
    user: () => S?.user || null,
    logout() { try { localStorage.removeItem(KEY); } catch {} location.reload(); },
  };
  if (S?.token) return;           // already signed in: game starts normally

  // ---------- Login / Register screen ----------
  const css = `
  #ci-auth{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;
    background:radial-gradient(circle at 30% 20%,#1f6fff33,transparent 60%),#0f1113;color:#f2f3f3;font-family:"DM Sans",system-ui,sans-serif}
  #ci-auth .box{width:100%;max-width:360px;text-align:center}
  #ci-auth .logo{font-size:56px}
  #ci-auth h1{margin:6px 0 2px;font-size:26px}
  #ci-auth p.sub{margin:0 0 22px;color:#969b9e;font-size:14px}
  #ci-auth .tabs{display:flex;background:#1b1d1f;border-radius:12px;padding:4px;margin-bottom:16px}
  #ci-auth .tabs button{flex:1;border:0;background:none;color:#969b9e;padding:10px;border-radius:9px;font-weight:700;font-size:15px}
  #ci-auth .tabs button.on{background:#d8b56c;color:#1a1408}
  #ci-auth input{width:100%;box-sizing:border-box;margin-bottom:10px;padding:14px;border-radius:12px;border:1px solid #2c2f32;background:#1b1d1f;color:inherit;font-size:16px}
  #ci-auth .go{width:100%;padding:14px;border:0;border-radius:12px;background:linear-gradient(180deg,#ffd75e,#e99a12);color:#3b2400;font-weight:800;font-size:16px;margin-top:4px}
  #ci-auth .go:disabled{opacity:.6}
  #ci-auth .err{min-height:20px;color:#ff6b6b;font-size:13px;margin-top:10px}
  #ci-auth .hint{color:#6f7477;font-size:12px;margin-top:6px}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  let mode = "login";
  function render() {
    let el = document.getElementById("ci-auth");
    if (!el) { el = document.createElement("div"); el.id = "ci-auth"; document.body.appendChild(el); }
    el.innerHTML = `<form class="box" autocomplete="on">
      <div class="logo">🏝️</div><h1>City Island</h1><p class="sub">Farming Game</p>
      <div class="tabs"><button type="button" data-m="login" class="${mode === "login" ? "on" : ""}">Login</button>
        <button type="button" data-m="register" class="${mode === "register" ? "on" : ""}">Create account</button></div>
      <input id="ci-u" placeholder="Username" autocapitalize="off" autocomplete="username" maxlength="20" required>
      ${mode === "register" ? `<input id="ci-n" placeholder="Display name (optional)" maxlength="30">` : ""}
      <input id="ci-p" type="password" placeholder="Password" autocomplete="${mode === "login" ? "current-password" : "new-password"}" required>
      ${mode === "register" ? `<input id="ci-p2" type="password" placeholder="Confirm password" autocomplete="new-password" required>
        <div class="hint">Username: 3–20 letters, numbers or _ · Password: at least 6 characters</div>` : ""}
      <button class="go" type="submit">${mode === "login" ? "Login" : "Create account"}</button>
      <div class="err" id="ci-e"></div></form>`;
    el.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { mode = b.dataset.m; render(); }));
    el.querySelector("form").onsubmit = submit;
  }

  async function submit(ev) {
    ev.preventDefault();
    const $ = (id) => document.getElementById(id);
    const e = $("ci-e"), btn = document.querySelector("#ci-auth .go");
    const username = $("ci-u").value.trim().replace(/^@/, "").toLowerCase();
    const password = $("ci-p").value;
    e.textContent = "";
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return (e.textContent = "Username: 3–20 letters, numbers or _");
    if (password.length < 6) return (e.textContent = "Password must be at least 6 characters");
    if (mode === "register" && password !== $("ci-p2").value) return (e.textContent = "Passwords don't match");
    btn.disabled = true;
    try {
      const body = { username, password };
      if (mode === "register") body.name = ($("ci-n")?.value || "").trim();
      const r = await fetch(API + "/auth/" + mode, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.token) throw new Error(d.error || "Server error, try again");
      localStorage.setItem(KEY, JSON.stringify({ token: d.token, user: d.user }));
      location.reload();
    } catch (x) { e.textContent = x.message; btn.disabled = false; }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", render); else render();
})();
