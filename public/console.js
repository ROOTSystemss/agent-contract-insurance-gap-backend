/* RootSystems Agent Governance console.
   One workspace login for the Floor 3 chain: certificates (Agent Certificates), the action ledger
   (Action Ledger) and coverage analyses (Contract & Insurance Gap). Talks only to /api/v1 on this origin.
   All text from the server is inserted with textContent, never as HTML. */
(function () {
  "use strict";

  var TOKEN_KEY = "authorityAtlasToken"; // shared with the coverage app on this origin
  var state = { token: sessionStorage.getItem(TOKEN_KEY), me: null, status: null, route: "overview", cache: {} };
  var app = document.getElementById("app");

  // Bought on the website before signing up: Dodo returns here with ?subscription_id=... It is kept in
  // this tab and claimed for the workspace as soon as the buyer is signed in (claimWebsitePurchase).
  var PENDING_KEY = "rsPendingSubscription";
  (function rememberWebsitePurchase() {
    var sub = new URLSearchParams(location.search).get("subscription_id");
    if (sub && /^[A-Za-z0-9_-]{4,100}$/.test(sub)) {
      sessionStorage.setItem(PENDING_KEY, sub);
      window.history.replaceState(null, "", location.pathname + location.hash);
    }
  })();
  function claimWebsitePurchase() {
    var sub = sessionStorage.getItem(PENDING_KEY);
    if (!sub) return;
    sessionStorage.removeItem(PENDING_KEY);
    api("/console/billing/claim", { method: "POST", body: { subscriptionId: sub } }).then(function (res) {
      toast("Your website purchase is now on this workspace: " + res.plan.name + " plan.");
      location.hash = "#/settings";
    }, function (err) {
      toast("Your purchase could not be added: " + err.message, true);
    });
  }

  // ---------- tiny DOM helpers ----------
  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        var value = props[key];
        if (value === null || value === undefined || value === false) return;
        if (key === "class") el.className = value;
        else if (key === "text") el.textContent = value;
        else if (key.slice(0, 2) === "on") el.addEventListener(key.slice(2).toLowerCase(), value);
        else if (value === true) el.setAttribute(key, "");
        else el.setAttribute(key, value);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) return child.forEach(function (c) { append(el, c); });
    el.appendChild(typeof child === "string" || typeof child === "number" ? document.createTextNode(String(child)) : child);
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  var ICONS = {
    overview: "M3 13h8V3H3zM13 21h8v-6h-8zM13 3v8h8V3zM3 21h8v-4H3z",
    agents: "M12 2l3 5h-6zM5 9h14v11H5zM9 13h.01M15 13h.01M9 17h6",
    ledger: "M4 6h16M4 12h16M4 18h10M18 16l2 2 3-4",
    approvals: "M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9",
    coverage: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
    settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
    plus: "M12 5v14M5 12h14",
    check: "M20 6L9 17l-5-5",
    x: "M18 6L6 18M6 6l12 12",
    alert: "M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
    shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4",
    bolt: "M13 2L3 14h9l-1 8 10-12h-9z",
    ban: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM4.9 4.9l14.2 14.2",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
    eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
    refresh: "M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15",
    link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
    logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
    menu: "M3 6h18M3 12h18M3 18h18",
    lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
    cpu: "M9 9h6v6H9zM4 4h16v16H4zM9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3",
    arrow: "M5 12h14M13 6l6 6-6 6",
    loader: "M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8",
  };
  function icon(name, cls) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    if (cls) svg.setAttribute("class", cls);
    var path = document.createElementNS(ns, "path");
    path.setAttribute("d", ICONS[name] || ICONS.check);
    svg.appendChild(path);
    return svg;
  }

  // ---------- formatting ----------
  function ago(iso) {
    var s = Math.round((Date.now() - Date.parse(iso)) / 1000);
    if (!isFinite(s)) return "";
    if (s < 45) return "just now";
    if (s < 3600) return Math.round(s / 60) + "m ago";
    if (s < 86400) return Math.round(s / 3600) + "h ago";
    return Math.round(s / 86400) + "d ago";
  }
  function date(iso) {
    var d = new Date(iso);
    return isNaN(d) ? "—" : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }
  function short(value, n) { value = String(value || ""); return value.length > n ? value.slice(0, n) + "…" : value; }
  function money(v) { return typeof v === "number" ? "$" + v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : null; }
  function limitsText(l) {
    if (!l) return "No limits recorded";
    var parts = [];
    if (l.maxAmountUsd) parts.push("up to " + money(l.maxAmountUsd) + " per action");
    if (l.maxActionsPerDay) parts.push(l.maxActionsPerDay + " actions / day");
    return parts.length ? parts.join(" · ") : "No limits";
  }

  // ---------- API ----------
  // Public plan list for the sign-in screen: the same plans the checkout sells, with where to buy.
  function loadPublicPlans(host) {
    api("/plans").then(function (res) {
      var plans = (res && res.plans) || [];
      if (!plans.length) return;
      host.appendChild(h("h2", { class: "auth__plans-title", text: "Plans" }));
      host.appendChild(h("ul", { class: "auth__plans-list" }, plans.map(function (p) {
        return h("li", { "data-plan": p.id }, h("strong", { text: p.name + " " }), h("span", { text: p.priceUsdMonthly ? "$" + p.priceUsdMonthly.toLocaleString("en-US") + "/month" : "free" }), h("small", { text: " · up to " + p.activeCertificates + " active agents" }));
      })));
      host.appendChild(h("p", { class: "auth__plans-note", text: "Start on the free trial; upgrade any time in Settings → Plan & billing (payments by Dodo Payments). Questions: hello@rootsystems.app" }));
    }).catch(function () { /* the sign-in form works without the plan list */ });
  }
  function api(path, options) {
    options = options || {};
    var headers = { Accept: "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (state.token) headers.Authorization = "Bearer " + state.token;
    return fetch("/api/v1" + path, { method: options.method || "GET", headers: headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) })
      .then(function (res) {
        return res.text().then(function (text) {
          var body = null;
          try { body = text ? JSON.parse(text) : null; } catch { body = null; }
          if (res.status === 401 && state.token && path.indexOf("/auth/") !== 0) { signOut(true); }
          if (!res.ok) {
            var err = body && body.error;
            var message = (err && (err.message || err.code)) || "Something went wrong (" + res.status + ").";
            if (err && err.details && err.details[0] && err.details[0].message) message = err.details[0].message;
            var e = new Error(message);
            e.status = res.status;
            e.code = err && err.code;
            throw e;
          }
          return body ? body.data : null;
        });
      });
  }

  function toast(message, isError) {
    var box = document.getElementById("toasts");
    var t = h("div", { class: "toast" + (isError ? " is-error" : "") }, icon(isError ? "alert" : "check"), h("span", { text: message }));
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, 4200);
  }
  function copy(text, label) {
    navigator.clipboard.writeText(text).then(function () { toast((label || "Copied") + " to clipboard"); }, function () { toast("Copy failed", true); });
  }

  // ---------- auth ----------
  function signOut(expired) {
    state.token = null; state.me = null; state.status = null; state.cache = {};
    sessionStorage.removeItem(TOKEN_KEY);
    if (expired) toast("Your session ended. Sign in again.", true);
    render();
  }

  function renderAuth(mode) {
    mode = mode || "signin";
    var errorBox = h("div");
    function submit(ev) {
      ev.preventDefault();
      var form = ev.target;
      var data = Object.fromEntries(new FormData(form).entries());
      var btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      clear(errorBox);
      var call = mode === "signin"
        ? api("/auth/login", { method: "POST", body: { email: data.email, password: data.password } })
        : api("/auth/register", { method: "POST", body: { email: data.email, password: data.password, name: data.name, organizationName: data.organization } });
      call.then(function (res) {
        return res && res.twoFactorRequired ? window.rsTwoFactorStep(res.pendingToken) : res;
      }).then(function (res) {
        state.token = res.accessToken;
        sessionStorage.setItem(TOKEN_KEY, state.token);
        location.hash = "#/overview";
        if (mode !== "signin" && res.verificationRequired && !res.emailVerified) toast("Workspace created. We emailed you a link to confirm your address.");
        boot();
      }).catch(function (err) {
        btn.disabled = false;
        append(errorBox, h("div", { class: "form-error", role: "alert", text: err.message }));
      });
    }
    var fields = mode === "signin"
      ? [
          field("Work email", h("input", { class: "input", type: "email", name: "email", autocomplete: "email", required: true, placeholder: "you@company.com" })),
          field("Password", h("input", { class: "input", type: "password", name: "password", autocomplete: "current-password", required: true })),
        ]
      : [
          h("div", { class: "auth__row" },
            field("Your name", h("input", { class: "input", name: "name", required: true, minlength: "2", placeholder: "Alex Morgan", autocomplete: "name" })),
            field("Organization", h("input", { class: "input", name: "organization", required: true, minlength: "2", placeholder: "Northwind Robotics", autocomplete: "organization" }))),
          field("Work email", h("input", { class: "input", type: "email", name: "email", autocomplete: "email", required: true, placeholder: "you@company.com" })),
          field("Password", h("input", { class: "input", type: "password", name: "password", autocomplete: "new-password", required: true, minlength: "12" }), "At least 12 characters."),
        ];
    clear(app);
    // Plans and prices, before anyone signs up (public /api/v1/plans; checkout is in Settings, Plan & billing).
    var plansHost = h("div", { class: "auth__plans", id: "auth-plans" });
    loadPublicPlans(plansHost);
    app.appendChild(h("div", { class: "auth" },
      h("section", { class: "auth__story" },
        h("div", { class: "auth__brand" }, h("img", { src: "/rs-logo.svg", alt: "" }), "RootSystems"),
        h("div", null,
          h("h1", { class: "auth__title" }, "Authority your agents ", h("em", { text: "can prove." })),
          h("p", { class: "auth__lead", text: "Issue every AI agent a signed certificate of what it may do, watch each action checked against it in real time, and revoke it with one switch. Signed evidence your auditors, customers and insurers can check." }),
          h("ul", { class: "auth__points" },
            h("li", null, icon("shield"), h("span", null, h("strong", { text: "Post-quantum signed. " }), "Certificates and ledger checkpoints carry ML-DSA-65 signatures (NIST FIPS 204).")),
            h("li", null, icon("bolt"), h("span", null, h("strong", { text: "Enforced live. " }), "Over-limit, out-of-scope or revoked actions are blocked and recorded.")),
            h("li", null, icon("ledger"), h("span", null, h("strong", { text: "Tamper-evident. " }), "Every action joins a hash chain nobody can quietly edit."))), plansHost),
        h("p", { class: "auth__foot", text: "Decision support and evidence, not legal or insurance advice." })),
      h("section", { class: "auth__form" },
        h("div", { class: "auth__card" },
          h("h2", { text: mode === "signin" ? "Welcome back" : "Create your workspace" }),
          h("p", { text: mode === "signin" ? "Sign in to your Agent Governance console." : "One workspace for certificates, the action ledger and coverage." }),
          sessionStorage.getItem(PENDING_KEY) ? h("p", { class: "auth__paid", id: "paid-pending", text: "Payment received. Sign in or create your workspace and your plan is added to it right away." }) : null,
          h("form", { onsubmit: submit },
            fields,
            errorBox,
            h("button", { class: "btn btn--primary btn--lg", type: "submit" }, mode === "signin" ? "Sign in" : "Create workspace", icon("arrow"))),
          h("div", { class: "auth__switch" },
            mode === "signin" ? "New to RootSystems? " : "Already have a workspace? ",
            h("button", { type: "button", onclick: function () { renderAuth(mode === "signin" ? "signup" : "signin"); }, text: mode === "signin" ? "Create a workspace" : "Sign in" })),
          mode === "signin" ? h("div", { class: "auth__switch" }, h("a", { href: "/account#forgot", text: "Forgot your password?" })) : null))));
  }

  // Shown until the account's email is confirmed (only where verification is required).
  function verifyBanner() {
    var me = state.me || {};
    if (me.emailVerified !== false || !me.verificationRequired) return null;
    var resend = h("button", { class: "btn btn--sm", type: "button" }, "Send a new link");
    resend.addEventListener("click", function () {
      resend.disabled = true;
      api("/auth/resend-verification", { method: "POST", body: {} }).then(function (r) {
        toast(r.emailVerified ? "Your email is already confirmed." : r.sent ? "A new link is on its way. Check your inbox." : "The email could not be sent right now. Try again later.", !(r.sent || r.emailVerified));
      }).catch(function (err) { toast(err.message, true); });
    });
    return h("div", { class: "panel", role: "status", style: "margin:16px 24px 0;padding:14px 18px;border-color:#e97825;display:flex;gap:12px;align-items:center;flex-wrap:wrap" },
      icon("alert"),
      h("span", null, h("strong", { text: "Confirm your email address. " }), "We sent a link to " + ((me.user && me.user.email) || "your address") + ". Until you open it, certificates, approvals and signed packs stay locked."),
      resend);
  }
  // Two-factor sign-in prompt for workspace owners and admins without it (never a lock).
  function twoFactorBanner() {
    var me = state.me || {};
    if (!me.twoFactorPrompt) return null;
    return h("div", { class: "panel", role: "status", id: "twofa-prompt", style: "margin:16px 24px 0;padding:14px 18px;display:flex;gap:12px;align-items:center;flex-wrap:wrap" },
      icon("alert"),
      h("span", null, h("strong", { text: "Turn on two-factor sign-in. " }), "You own or administer this workspace: protect it with a code from an authenticator app."),
      h("a", { class: "btn btn--sm", href: "/account#2fa" }, "Set it up"));
  }
  function field(label, input, hint) {
    var id = "f-" + Math.random().toString(36).slice(2, 8);
    input.id = id;
    return h("div", { class: "field" }, h("label", { for: id, text: label }), input, hint ? h("small", { text: hint }) : null);
  }

  // ---------- shell ----------
  var NAV = [
    { id: "start", label: "Get started", icon: "bolt" },
    { id: "overview", label: "Overview", icon: "overview" },
    { id: "agents", label: "Agents & certificates", icon: "agents" },
    { id: "ledger", label: "Action ledger", icon: "ledger" },
    { id: "approvals", label: "Approvals", icon: "approvals" },
    { id: "coverage", label: "Coverage", icon: "coverage" },
    { id: "records", label: "Governance records", icon: "approvals" },
    { id: "settings", label: "Settings", icon: "settings" },
  ];
  var TITLES = { start: "Get started · one connected flow", overview: "Overview", agents: "Agents & certificates", ledger: "Action ledger", approvals: "Approvals", coverage: "Contract & insurance coverage", records: "Governance records", settings: "Settings" };

  function renderShell() {
    var me = state.me || {};
    var org = (me.organization && me.organization.name) || "Workspace";
    var name = (me.user && me.user.name) || "";
    var shell = h("div", { class: "shell" });
    var content = h("section", { class: "content", id: "content" });
    shell.appendChild(h("aside", { class: "sidebar", "aria-label": "Console navigation" },
      h("div", { class: "sidebar__brand" }, h("img", { src: "/rs-logo.svg", alt: "" }), h("div", null, h("strong", { text: "RootSystems" }), h("span", { text: "Agent Governance" }))),
      h("nav", { class: "nav" },
        h("div", { class: "nav__label", text: "Control" }),
        NAV.slice(0, 5).map(navLink),
        h("div", { class: "nav__label", text: "Assurance" }),
        NAV.slice(5).map(navLink)),
      h("div", { class: "sidebar__foot" },
        h("div", { class: "pq-badge" }, icon("lock"), h("div", null, h("strong", { text: "Post-quantum signed" }), h("span", { text: "ML-DSA-65 · SHA-512" }))),
        h("div", { class: "who" },
          h("div", { class: "who__avatar", text: (name || org).slice(0, 1).toUpperCase() }),
          h("div", { class: "who__text" }, h("strong", { text: org }), h("span", { text: name + (me.role ? " · " + me.role : "") })),
          h("button", { class: "btn btn--ghost btn--sm", title: "Sign out", "aria-label": "Sign out", onclick: function () { signOut(false); } }, icon("logout"))))));
    shell.appendChild(h("main", { class: "main" },
      h("header", { class: "topbar" },
        h("button", { class: "btn btn--ghost btn--sm menu-toggle", "aria-label": "Menu", onclick: function () { shell.classList.toggle("nav-open"); } }, icon("menu")),
        h("div", { class: "topbar__title" }, h("small", { text: org }), h("strong", { text: TITLES[state.route] || "" })),
        h("button", { class: "kbar", type: "button", onclick: openPalette, "aria-label": "Open command palette" }, icon("search"), h("span", { text: "Jump to or do anything…" }), h("kbd", { text: "Ctrl K" })),
        state.status && state.status.linked ? h("button", { class: "btn btn--primary", onclick: function () { openIssueDrawer(); }, "aria-label": "Issue certificate" }, icon("plus"), h("span", { class: "btn__label", text: "Issue certificate" })) : null),
      verifyBanner(),
      twoFactorBanner(),
      content));
    clear(app).appendChild(shell);
    return content;
  }
  function navLink(item) {
    return h("a", { href: "#/" + item.id, "aria-current": state.route === item.id ? "page" : null }, icon(item.icon), item.label, item.soon ? h("span", { class: "soon", text: "NEXT" }) : null);
  }

  // ---------- boot / routing ----------
  function boot() {
    if (!state.token) return renderAuth("signin");
    clear(app).appendChild(h("div", { class: "empty", style: "min-height:100vh" }, icon("loader", "spin"), h("p", { text: "Opening your console…" })));
    Promise.all([api("/auth/me"), api("/console/status")]).then(function (res) {
      state.me = res[0];
      state.status = res[1];
      render();
      claimWebsitePurchase();
    }).catch(function (err) {
      if (err.status === 401) return;
      clear(app).appendChild(h("div", { class: "empty", style: "min-height:100vh" }, icon("alert"), h("h4", { text: "The console could not load" }), h("p", { text: err.message }), h("button", { class: "btn", onclick: boot }, icon("refresh"), "Try again")));
    });
  }
  function currentRoute() {
    var r = (location.hash || "#/overview").replace(/^#\//, "").split("/")[0];
    return TITLES[r] ? r : "overview";
  }
  function closeOverlays() {
    document.querySelectorAll(".palette, .drawer, .modal, .scrim").forEach(function (el) { el.remove(); });
  }
  function render() {
    closeOverlays();
    if (!state.token) return renderAuth("signin");
    if (!state.me) return boot();
    state.route = currentRoute();
    var content = renderShell();
    if (state.status && (!state.status.configured.atlas || !state.status.configured.trustProof)) return viewNotConfigured(content);
    if (state.status && !state.status.linked && state.route !== "coverage") return viewActivate(content);
    ({ start: viewStart, overview: viewOverview, agents: viewAgents, ledger: viewLedger, approvals: viewApprovals, coverage: viewCoverage, records: viewRecords, settings: viewSettings })[state.route](content);
  }
  window.addEventListener("hashchange", function () { if (state.me) render(); });

  // ---------- views ----------
  function viewNotConfigured(content) {
    content.appendChild(h("div", { class: "panel" }, h("div", { class: "empty" }, icon("alert"), h("h4", { text: "Agent Governance is not switched on for this server" }), h("p", { text: "The console needs its Agent Certificates and Action Ledger services. Contact RootSystems to enable it." }))));
  }

  function viewActivate(content) {
    var steps = [
      { title: "Agent Certificates", text: "A private identity that signs your agents' certificates." },
      { title: "Action Ledger", text: "A private ledger that checks and records every agent action." },
      { title: "Sealed credentials", text: "Keys encrypted with AES-256 — you never handle them." },
    ];
    var stepEls = steps.map(function (s) { return h("div", { class: "step" }, h("b", null, icon("check"), s.title), h("p", { text: s.text })); });
    var btn = h("button", { class: "btn btn--primary btn--lg" }, icon("bolt"), "Activate Agent Governance");
    // Live QA 2026-11-02 D1: a failed activation only flashed a toast. It now stays on the page with the
    // reason and a "Try again" button; while waiting it says a linked service may be waking up.
    var waitNote = h("p", { class: "muted", id: "activate-wait", text: "Linking your services… this can take up to a minute if one is waking up." });
    waitNote.hidden = true;
    var errText = h("p", { id: "activate-error-text" });
    var retry = h("button", { class: "btn btn--secondary", id: "activate-retry" }, "Try again");
    var errBox = h("div", { class: "notice notice--error", id: "activate-error", role: "alert" }, h("b", { text: "Activation did not finish." }), errText, retry);
    errBox.hidden = true;
    retry.addEventListener("click", function () { btn.click(); });
    btn.addEventListener("click", function () {
      if (btn.disabled) return;
      btn.disabled = true;
      errBox.hidden = true;
      waitNote.hidden = false;
      stepEls.forEach(function (el) { el.classList.add("is-busy"); el.querySelector("svg").replaceWith(icon("loader")); });
      api("/console/link", { method: "POST" }).then(function () {
        waitNote.hidden = true;
        stepEls.forEach(function (el) { el.classList.remove("is-busy"); el.classList.add("is-done"); el.querySelector("svg").replaceWith(icon("check")); });
        state.status.linked = true;
        toast("Agent Governance is active");
        setTimeout(render, 700);
      }).catch(function (err) {
        btn.disabled = false;
        waitNote.hidden = true;
        stepEls.forEach(function (el) { el.classList.remove("is-busy"); el.querySelector("svg").replaceWith(icon("check")); });
        var reason = err && err.message ? err.message : "A linked service did not answer.";
        errText.textContent = /try again/i.test(reason) ? reason : reason + " Press Try again in a moment.";
        errBox.hidden = false;
        toast(err.message, true);
      });
    });
    content.appendChild(h("div", { class: "panel activate" },
      h("div", { class: "pill pill--pq", text: "Branch 3 · AI Agent Trust" }),
      h("h2", { style: "margin-top:16px" }, "Give every agent a signed scope of authority."),
      h("p", { text: "Activation creates this workspace's private links to Agent Certificates and Action Ledger. It takes a few seconds (up to a minute if a service is waking up) and only happens once." }),
      h("div", { class: "steps" }, stepEls),
      btn, waitNote, errBox));
  }

  function kpi(label, value, sub, iconName, tone) {
    return h("div", { class: "panel kpi" + (tone ? " kpi--" + tone : "") },
      h("div", { class: "kpi__label" }, icon(iconName), label),
      h("div", { class: "kpi__value", text: value }),
      h("div", { class: "kpi__sub", text: sub }));
  }

  function viewOverview(content) {
    var kpis = h("div", { class: "grid grid--kpi" }, [0, 1, 2, 3].map(function () { return h("div", { class: "panel kpi" }, h("div", { class: "skeleton", style: "width:50%" }), h("div", { class: "skeleton", style: "height:34px;margin-top:14px;width:40%" })); }));
    var feed = h("ul", { class: "feed" });
    var integrityHost = h("div");
    content.appendChild(kpis);
    content.appendChild(h("div", { class: "grid grid--2", style: "margin-top:18px" },
      h("div", { class: "panel" },
        h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Live activity" }), h("p", { text: "The latest actions your agents reported, as Action Ledger judged them." })), h("div", { class: "actions" }, h("a", { class: "btn btn--sm", href: "#/ledger" }, "Open ledger", icon("arrow")))),
        feed),
      h("div", { class: "panel" },
        h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Chain integrity" }), h("p", { text: "Recompute the whole ledger and get a signed checkpoint." }))),
        integrityHost)));
    renderIntegrity(integrityHost, null);

    api("/console/overview").then(function (o) {
      clear(kpis);
      append(kpis, [
        kpi("Active certificates", String(o.certificates.active), o.certificates.revoked + " revoked · " + o.certificates.expired + " expired", "agents", "teal"),
        kpi("Actions · 24 h", String(o.ledger.last24h), o.ledger.total + " recorded in total", "bolt", null),
        kpi("Blocked · 24 h", String(o.ledger.blocked24h), o.ledger.blocked + " blocked in total", "ban", "rose"),
        kpi("Signature standard", "FIPS 204", "ML-DSA-65 + SHA-512 on every certificate", "lock", "violet"),
      ]);
      clear(feed);
      if (!o.latest.length) {
        feed.appendChild(h("li", { style: "display:block" }, h("div", { class: "empty", style: "padding:30px 10px" }, icon("ledger"), h("h4", { text: "No agent activity yet" }), h("p", { text: "Issue a certificate, connect your agent runtime (Settings), and every action appears here." }))));
      } else {
        o.latest.forEach(function (a) {
          var within = a.verdict === "within_authority";
          feed.appendChild(h("li", null,
            h("span", { class: "feed__dot feed__dot--" + (within ? "within" : "outside") }),
            h("div", { class: "feed__main" },
              h("strong", { text: a.agentId }), " ", h("span", { class: "mono", style: "display:inline;color:var(--mute)", text: a.action }),
              h("span", { text: within ? "Allowed" + (a.amountUsd ? " · " + money(a.amountUsd) : "") : "Blocked · " + (a.reasons || []).join(", ").replace(/_/g, " ") })),
            h("span", { class: "feed__time", text: ago(a.occurredAt) })));
        });
      }
    }).catch(function (err) { clear(kpis); toast(err.message, true); });
  }

  function renderIntegrity(host, result, busy) {
    clear(host);
    var C = 2 * Math.PI * 56;
    var cls = "integrity__ring" + (busy || !result ? " is-idle" : result.valid ? "" : " is-bad");
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 132 132");
    [["track", C, 0], ["arc", C, result && !busy ? 0 : C]].forEach(function (spec) {
      var c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", "66"); c.setAttribute("cy", "66"); c.setAttribute("r", "56");
      c.setAttribute("fill", "none"); c.setAttribute("stroke-width", "6"); c.setAttribute("class", spec[0]);
      c.setAttribute("stroke-dasharray", String(spec[1]));
      c.setAttribute("stroke-dashoffset", String(spec[1]));
      c.setAttribute("transform", "rotate(-90 66 66)");
      svg.appendChild(c);
      if (spec[0] === "arc") requestAnimationFrame(function () { requestAnimationFrame(function () { c.setAttribute("stroke-dashoffset", String(spec[2])); }); });
      else c.setAttribute("stroke-dashoffset", "0");
    });
    var ring = h("div", { class: cls }, svg, h("div", { class: "integrity__icon" }, icon(busy ? "loader" : !result ? "shield" : result.valid ? "check" : "alert", busy ? "spin" : null)));
    var title = busy ? "Recomputing the chain…" : !result ? "Not checked yet" : result.valid ? "Chain intact" : "Chain broken";
    var text = busy ? "Every entry is re-hashed from the first one."
      : !result ? "Recompute every entry from genesis and receive a checkpoint signed with ML-DSA-65."
      : result.valid ? (result.entries + " entries verified · signed checkpoint " + (result.signature && result.signature.algorithm ? "(" + result.signature.algorithm + ")" : "")) : "An entry does not match the chain. Contact RootSystems.";
    var verifyBtn = h("button", { class: "btn btn--sm", onclick: function () {
      renderIntegrity(host, null, true);
      api("/console/ledger/verify").then(function (r) { renderIntegrity(host, r); }).catch(function (err) { renderIntegrity(host, null); toast(err.message, true); });
    } }, icon("refresh"), result ? "Verify again" : "Verify now");
    var actions = h("div", { style: "display:flex;gap:8px;justify-content:center;flex-wrap:wrap" }, busy ? null : verifyBtn,
      result && !busy ? h("button", { class: "btn btn--sm", onclick: function () { downloadJson(result, "trust-proof-checkpoint-" + new Date().toISOString().slice(0, 19).replace(/:/g, "") + ".json"); } }, icon("download"), "Signed checkpoint") : null);
    append(host, h("div", { class: "integrity" }, ring, h("h4", { text: title }), h("p", { text: text }),
      result && result.latestChainHash ? h("div", { class: "hash", title: result.latestChainHash, text: "head " + result.latestChainHash }) : null, actions));
  }
  function downloadJson(obj, filename) {
    var url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
    var a = h("a", { href: url, download: filename });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ----- agents & certificates -----
  function viewAgents(content) {
    var filter = "all";
    var list = [];
    var body = h("tbody");
    var seg = h("div", { class: "segmented", role: "group", "aria-label": "Filter certificates" });
    ["all", "active", "revoked", "expired"].forEach(function (f) {
      seg.appendChild(h("button", { type: "button", "aria-pressed": String(f === filter), onclick: function () { filter = f; Array.from(seg.children).forEach(function (b) { b.setAttribute("aria-pressed", String(b.textContent.toLowerCase() === f)); }); paint(); }, text: f[0].toUpperCase() + f.slice(1) }));
    });
    content.appendChild(h("div", { class: "toolbar" }, seg, h("div", { class: "spacer" }), h("button", { class: "btn", onclick: load }, icon("refresh"), "Refresh")));
    var panel = h("div", { class: "panel" }, h("div", { class: "table-wrap" }, h("table", { class: "data cards cards--agents" },
      h("thead", null, h("tr", null, ["Agent", "Permissions", "Limits", "Expires", "Status", "Active"].map(function (t) { return h("th", { text: t, class: t === "Limits" || t === "Expires" ? "hide-sm" : null }); }))), body)));
    content.appendChild(panel);

    function paint() {
      clear(body);
      var rows = list.filter(function (c) { return filter === "all" || c.status === filter; });
      if (!rows.length) {
        body.appendChild(h("tr", null, h("td", { colspan: "6" }, h("div", { class: "empty" }, icon("agents"),
          h("h4", { text: list.length ? "Nothing in this view" : "No agents yet" }),
          h("p", { text: list.length ? "Try another filter." : "Issue your first certificate: name the agent, list what it may do, and set its limits." }),
          list.length ? null : h("button", { class: "btn btn--primary", onclick: function () { openIssueDrawer(); } }, icon("plus"), "Issue certificate")))));
        return;
      }
      rows.forEach(function (c) {
        var sw = h("button", { class: "switch", role: "switch", "aria-checked": String(c.status === "active"), "aria-label": "Certificate active", disabled: c.status !== "active" ? true : null, title: c.status === "active" ? "Revoke this certificate" : "Revoked or expired certificates cannot be reactivated" });
        sw.addEventListener("click", function (ev) { ev.stopPropagation(); confirmRevoke(c, load); });
        body.appendChild(h("tr", { class: "clickable", tabindex: "0", onclick: function () { openCertDrawer(c, load); }, onkeydown: function (ev) { if (ev.key === "Enter") openCertDrawer(c, load); } },
          h("td", { class: "c-agent" }, h("div", { class: "agent-cell" }, h("div", { class: "agent-cell__icon" }, icon("cpu")), h("div", null, h("strong", { text: c.agentName || c.agentId }), h("span", { text: c.agentId })))),
          h("td", { class: "c-perms" }, h("div", { class: "perm-list" }, (c.permissions || []).slice(0, 4).map(function (p) { return h("span", { class: "chip", text: p }); }), (c.permissions || []).length > 4 ? h("span", { class: "chip", text: "+" + ((c.permissions || []).length - 4) }) : null)),
          h("td", { class: "muted hide-sm", text: limitsText(c.limits) }),
          h("td", { class: "muted hide-sm", text: date(c.expiresAt) }),
          h("td", { class: "c-status" }, h("span", { class: "pill pill--" + c.status, text: c.status })),
          h("td", { class: "c-active" }, sw)));
      });
    }
    function load() {
      clear(body).appendChild(h("tr", null, h("td", { colspan: "6" }, h("div", { class: "skeleton" }))));
      api("/console/certificates").then(function (r) { list = r || []; paint(); }).catch(function (err) { clear(body); toast(err.message, true); });
    }
    state.refreshAgents = load;
    load();
  }

  function confirmRevoke(cert, after) {
    var scrim = h("div", { class: "scrim" });
    var modal = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "rv-t" });
    function close() { scrim.remove(); modal.remove(); }
    scrim.addEventListener("click", close);
    var go = h("button", { class: "btn btn--danger" }, icon("ban"), "Revoke permanently");
    go.addEventListener("click", function () {
      go.disabled = true;
      api("/console/certificates/" + cert.jti + "/revoke", { method: "POST" }).then(function () {
        close(); toast("Certificate revoked. Payments stop at once; other actions within 15 seconds.");
        if (after) after();
      }).catch(function (err) { go.disabled = false; toast(err.message, true); });
    });
    append(modal, [h("h3", { id: "rv-t", text: "Revoke " + (cert.agentName || cert.agentId) + "?" }),
      h("p", { text: "The agent loses this authority immediately and every later action is blocked and recorded. A revoked certificate cannot be switched back on; issue a new one instead." }),
      h("div", { class: "modal__actions" }, h("button", { class: "btn", onclick: close, text: "Cancel" }), go)]);
    document.body.appendChild(scrim); document.body.appendChild(modal);
    go.focus();
  }

  function drawer(title, sub, bodyNodes, footNodes) {
    var scrim = h("div", { class: "scrim" });
    var panel = h("aside", { class: "drawer", role: "dialog", "aria-modal": "true", "aria-label": title });
    function close() { scrim.remove(); panel.remove(); document.removeEventListener("keydown", esc); }
    function esc(ev) { if (ev.key === "Escape") close(); }
    document.addEventListener("keydown", esc);
    scrim.addEventListener("click", close);
    append(panel, [h("div", { class: "drawer__head" }, h("div", null, h("h3", { text: title }), sub ? h("p", { text: sub }) : null), h("button", { class: "btn btn--ghost btn--sm", "aria-label": "Close", onclick: close }, icon("x"))),
      h("div", { class: "drawer__body" }, bodyNodes), footNodes ? h("div", { class: "drawer__foot" }, footNodes) : null]);
    document.body.appendChild(scrim); document.body.appendChild(panel);
    return { close: close, panel: panel };
  }

  function sealSvg() {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("aria-hidden", "true");
    var defs = document.createElementNS(ns, "defs");
    var path = document.createElementNS(ns, "path");
    path.setAttribute("id", "seal-path"); path.setAttribute("d", "M50,50 m-38,0 a38,38 0 1,1 76,0 a38,38 0 1,1 -76,0");
    defs.appendChild(path); svg.appendChild(defs);
    var ring = document.createElementNS(ns, "circle");
    ring.setAttribute("cx", "50"); ring.setAttribute("cy", "50"); ring.setAttribute("r", "47"); ring.setAttribute("fill", "rgba(157,124,255,0.08)"); ring.setAttribute("stroke", "rgba(157,124,255,0.55)"); ring.setAttribute("stroke-width", "1");
    svg.appendChild(ring);
    var g = document.createElementNS(ns, "g"); g.setAttribute("class", "rotor");
    var text = document.createElementNS(ns, "text");
    text.setAttribute("fill", "#b9a4ff"); text.setAttribute("font-size", "8.4"); text.setAttribute("font-family", "JetBrains Mono, monospace"); text.setAttribute("letter-spacing", "1.6");
    var tp = document.createElementNS(ns, "textPath"); tp.setAttribute("href", "#seal-path");
    tp.textContent = "ML-DSA-65 · NIST FIPS 204 · POST-QUANTUM · ";
    text.appendChild(tp); g.appendChild(text); svg.appendChild(g);
    var inner = document.createElementNS(ns, "circle");
    inner.setAttribute("cx", "50"); inner.setAttribute("cy", "50"); inner.setAttribute("r", "24"); inner.setAttribute("fill", "rgba(7,10,18,0.9)"); inner.setAttribute("stroke", "rgba(255,153,51,0.6)");
    svg.appendChild(inner);
    var img = document.createElementNS(ns, "image");
    img.setAttribute("href", "/rs-logo.svg"); img.setAttribute("x", "34"); img.setAttribute("y", "33"); img.setAttribute("width", "32"); img.setAttribute("height", "34");
    svg.appendChild(img);
    return svg;
  }

  function certificateCard(c) {
    return h("div", { class: "cert" + (c.status === "revoked" ? " is-revoked" : "") },
      h("div", { class: "cert__seal" }, sealSvg()),
      h("div", { class: "cert__kicker", text: "Authority certificate" }),
      h("div", { class: "cert__title", text: c.agentName || c.agentId }),
      h("div", { class: "cert__sub" }, "Issued to agent ", h("span", { class: "mono", text: c.agentId }), (state.me && state.me.organization) ? " by " + state.me.organization.name : ""),
      h("dl", { class: "cert__grid" },
        h("div", { class: "full" }, h("dt", { text: "May do" }), h("dd", null, h("div", { class: "perm-list" }, (c.permissions || ["—"]).map(function (p) { return h("span", { class: "chip", text: p }); })))),
        h("div", null, h("dt", { text: "Limits" }), h("dd", { text: limitsText(c.limits) })),
        h("div", null, h("dt", { text: "Status" }), h("dd", null, h("span", { class: "pill pill--" + (c.status || "active"), text: c.status || "active" }))),
        h("div", null, h("dt", { text: "Issued" }), h("dd", { text: date(c.issuedAt) })),
        h("div", null, h("dt", { text: "Expires" }), h("dd", { text: date(c.expiresAt) })),
        h("div", { class: "full" }, h("dt", { text: "Certificate id" }), h("dd", { class: "mono", style: "font-size:12px", text: c.jti }))));
  }

  function openCertDrawer(c, after) {
    var checks = h("ul", { class: "verify-list" });
    var tokenBox = h("div");
    function row(ok, label, detail) {
      return h("li", { class: ok === null ? "wait" : ok ? "ok" : "bad" }, icon(ok === null ? "loader" : ok ? "check" : "x", ok === null ? "spin" : null), h("span", { text: label }), detail ? h("small", { text: detail }) : null);
    }
    append(checks, [row(null, "Checking signature with Agent Certificates…")]);
    var foot = [];
    if (c.status === "active") foot.push(h("button", { class: "btn btn--danger", onclick: function () { d.close(); confirmRevoke(c, after); } }, icon("ban"), "Revoke"));
    foot.push(h("button", { class: "btn", onclick: function () { d.close(); } , text: "Close" }));
    var d = drawer(c.agentName || c.agentId, "Authority certificate · issued " + date(c.issuedAt), [
      certificateCard(c),
      h("div", null, h("div", { class: "nav__label", style: "margin:0 0 10px", text: "Independent verification" }), checks),
      tokenBox,
    ], foot);
    api("/console/certificates/" + c.jti + "/verify").then(function (r) {
      var v = r.verification || {};
      var a = v.assurance || {};
      clear(checks);
      append(checks, [
        row(v.valid === true || v.reason === "revoked", "ES256 signature and SHA-512 registry binding", a.registryBinding || v.reason),
        row(a.pqSignature === "valid", "ML-DSA-65 post-quantum countersignature", a.pqSignature || "not supplied"),
        row(v.valid === true, v.valid ? "Currently valid in Agent Certificates" : "Not currently valid", v.reason || "valid"),
      ]);
      append(tokenBox, [h("div", { class: "nav__label", style: "margin:0 0 10px", text: "For your agent runtime" }),
        h("div", { class: "secret" }, h("input", { class: "input mono", readonly: true, value: r.certificate, "aria-label": "Certificate token" }),
          h("button", { class: "btn", onclick: function () { copy(r.certificate, "Certificate"); } }, icon("copy"), "Copy")),
        h("p", { class: "faint", style: "font-size:12px;margin:8px 0 0", text: "Your agent sends this certificate with every action it reports to Action Ledger (see Settings → Connect your agent)." })]);
    }).catch(function (err) {
      clear(checks);
      append(checks, [row(false, err.status === 404 ? "Issued outside this console: no stored copy to verify" : err.message)]);
    });
  }

  function openIssueDrawer() {
    var perms = [];
    var chipBox = h("div", { class: "chips-input" });
    var permInput = h("input", { placeholder: "invoices:read  ↵", "aria-label": "Add permission" });
    var preview = h("div");
    var f = {
      agentName: h("input", { class: "input", placeholder: "Payments assistant", maxlength: "100" }),
      agentId: h("input", { class: "input mono", placeholder: "payments-bot", maxlength: "100" }),
      maxAmountUsd: h("input", { class: "input", type: "number", min: "1", step: "any", placeholder: "500" }),
      maxActionsPerDay: h("input", { class: "input", type: "number", min: "1", step: "1", placeholder: "200" }),
    };
    var days = 30;
    var daySeg = h("div", { class: "segmented", role: "group", "aria-label": "Valid for" });
    [7, 30, 90, 365].forEach(function (n) {
      daySeg.appendChild(h("button", { type: "button", "aria-pressed": String(n === days), text: n === 365 ? "1 year" : n + " days", onclick: function () { days = n; Array.from(daySeg.children).forEach(function (b, i) { b.setAttribute("aria-pressed", String([7, 30, 90, 365][i] === n)); }); update(); } }));
    });
    f.agentName.addEventListener("input", function () {
      if (!f.agentId.dataset.touched) f.agentId.value = f.agentName.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
      update();
    });
    f.agentId.addEventListener("input", function () { f.agentId.dataset.touched = "1"; update(); });
    [f.maxAmountUsd, f.maxActionsPerDay].forEach(function (i) { i.addEventListener("input", update); });
    function addPerm(p) {
      p = String(p || "").trim();
      if (!p || perms.indexOf(p) >= 0) return;
      if (!/^[A-Za-z0-9_.:*/-]{1,100}$/.test(p)) { toast('Permissions look like "invoices:read" (no spaces)', true); return; }
      perms.push(p); paintChips(); update();
    }
    function paintChips() {
      clear(chipBox);
      perms.forEach(function (p) { chipBox.appendChild(h("span", { class: "chip" }, p, h("button", { type: "button", "aria-label": "Remove " + p, onclick: function () { perms.splice(perms.indexOf(p), 1); paintChips(); update(); }, text: "×" }))); });
      chipBox.appendChild(permInput);
    }
    permInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === "," || ev.key === " ") { ev.preventDefault(); addPerm(permInput.value); permInput.value = ""; }
      if (ev.key === "Backspace" && !permInput.value && perms.length) { perms.pop(); paintChips(); update(); }
    });
    paintChips();
    function limits() {
      var l = {};
      if (f.maxAmountUsd.value) l.maxAmountUsd = Number(f.maxAmountUsd.value);
      if (f.maxActionsPerDay.value) l.maxActionsPerDay = Math.round(Number(f.maxActionsPerDay.value));
      return l;
    }
    function update() {
      clear(preview).appendChild(certificateCard({
        agentName: f.agentName.value || "Your agent", agentId: f.agentId.value || "agent-id", permissions: perms.length ? perms : ["—"],
        limits: limits(), status: "active", issuedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + days * 864e5).toISOString(), jti: "assigned when issued",
      }));
    }
    update();
    var issueBtn = h("button", { class: "btn btn--primary" }, icon("lock"), "Sign & issue");
    var d = drawer("Issue a certificate", "Define exactly what this agent may do. Atlas signs it (ES256 + ML-DSA-65).", [
      h("div", { class: "form-grid" },
        h("div", { class: "two" }, field("Agent name", f.agentName), field("Agent id", f.agentId, "Your runtime's identifier for it.")),
        h("div", { class: "field" }, h("label", { text: "Permissions" }), chipBox,
          h("div", { class: "suggest" }, ["invoices:read", "invoices:pay", "email:send", "contracts:sign", "refunds:issue", "crm:*"].map(function (p) { return h("button", { type: "button", text: "+ " + p, onclick: function () { addPerm(p); } }); })),
          h("small", { text: "resource:action — a * matches any action, e.g. invoices:*" })),
        h("div", { class: "two" }, field("Max per action (USD)", f.maxAmountUsd, "Optional"), field("Max actions per day", f.maxActionsPerDay, "Optional")),
        h("div", { class: "field" }, h("label", { text: "Valid for" }), daySeg)),
      h("div", null, h("div", { class: "nav__label", style: "margin:0 0 10px", text: "Preview" }), preview),
    ], [h("button", { class: "btn", onclick: function () { d.close(); }, text: "Cancel" }), issueBtn]);
    issueBtn.addEventListener("click", function () {
      if (!f.agentName.value.trim() || !f.agentId.value.trim()) return toast("Give the agent a name and id", true);
      if (!perms.length) return toast("Add at least one permission", true);
      issueBtn.disabled = true;
      api("/console/certificates", { method: "POST", body: { agentName: f.agentName.value.trim(), agentId: f.agentId.value.trim(), permissions: perms, limits: limits(), expiresInDays: days } })
        .then(function (res) {
          d.close();
          toast("Certificate signed and issued");
          if (state.route === "agents" && state.refreshAgents) state.refreshAgents(); else location.hash = "#/agents";
          setTimeout(function () {
            openCertDrawer({ jti: res.jti, agentId: res.agentId, agentName: f.agentName.value.trim(), permissions: perms, limits: limits(), status: "active", issuedAt: new Date().toISOString(), expiresAt: res.expiresAt }, state.refreshAgents);
          }, 250);
        })
        .catch(function (err) {
          issueBtn.disabled = false;
          toast(err.message, true);
          if (err.code === "PLAN_LIMIT_REACHED") { d.close(); location.hash = "#/settings"; }
        });
    });
    f.agentName.focus();
  }

  // ----- ledger -----
  function viewLedger(content) {
    var verdict = "";
    var agent = "";
    var body = h("tbody");
    var countEl = h("span", { class: "faint", style: "font-size:12.5px" });
    var seg = h("div", { class: "segmented", role: "group", "aria-label": "Filter by verdict" });
    [["", "All"], ["within_authority", "Allowed"], ["outside_authority", "Blocked"]].forEach(function (o) {
      seg.appendChild(h("button", { type: "button", "aria-pressed": String(o[0] === verdict), text: o[1], onclick: function () { verdict = o[0]; Array.from(seg.children).forEach(function (b, i) { b.setAttribute("aria-pressed", String(i === ["", "within_authority", "outside_authority"].indexOf(verdict))); }); load(); } }));
    });
    var agentInput = h("input", { class: "input mono", placeholder: "Filter by agent id", style: "width:220px;height:36px", "aria-label": "Agent id filter" });
    var t;
    agentInput.addEventListener("input", function () { clearTimeout(t); t = setTimeout(function () { agent = agentInput.value.trim(); load(); }, 350); });
    var integrityHost = h("div");
    content.appendChild(h("div", { class: "toolbar" }, seg, agentInput, countEl, h("div", { class: "spacer" }), h("button", { class: "btn", onclick: load }, icon("refresh"), "Refresh")));
    content.appendChild(h("div", { class: "grid grid--2" },
      h("div", { class: "panel" }, h("div", { class: "table-wrap" }, h("table", { class: "data cards cards--ledger" },
        h("thead", null, h("tr", null, ["Action", "Agent", "Amount", "Verdict", "When"].map(function (x) { return h("th", { text: x }); }))), body))),
      h("div", { class: "panel", style: "align-self:start" }, h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Chain integrity" }), h("p", { text: "Tamper evidence for this whole ledger." }))), integrityHost)));
    renderIntegrity(integrityHost, null);
    function load() {
      clear(body).appendChild(h("tr", null, h("td", { colspan: "5" }, h("div", { class: "skeleton" }))));
      var q = "?limit=300" + (verdict ? "&verdict=" + verdict : "") + (agent ? "&agentId=" + encodeURIComponent(agent) : "");
      api("/console/ledger" + q).then(function (r) {
        clear(body);
        countEl.textContent = r.actions.length + " of " + r.count + " shown";
        if (!r.actions.length) {
          body.appendChild(h("tr", null, h("td", { colspan: "5" }, h("div", { class: "empty" }, icon("ledger"), h("h4", { text: "No actions recorded" }), h("p", { text: "Connect your agent runtime in Settings; every action it reports is checked and appended here." })))));
          return;
        }
        r.actions.forEach(function (a) {
          var within = a.verdict === "within_authority";
          body.appendChild(h("tr", { class: "verdict-row" + (within ? " is-within" : "") },
            h("td", { class: "c-action" }, h("div", { class: "mono", style: "color:var(--cream)", text: a.action }), a.resource ? h("div", { class: "faint mono", style: "font-size:11.5px", text: short(a.resource, 40) }) : null,
              !within ? h("div", { style: "margin-top:4px" }, (a.reasons || []).map(function (x) { return h("span", { class: "reason", text: x.replace(/_/g, " ") }); })) : null),
            h("td", { class: "mono muted c-agentid", text: a.agentId }),
            h("td", { class: "muted c-amount", text: money(a.amountUsd) || "—" }),
            h("td", { class: "c-verdict" }, h("span", { class: "pill pill--" + (within ? "within" : "outside"), text: within ? "allowed" : "blocked" })),
            h("td", { class: "faint mono c-when", style: "font-size:12px;white-space:nowrap", title: a.occurredAt, text: ago(a.occurredAt) })));
        });
      }).catch(function (err) { clear(body); toast(err.message, true); });
    }
    load();
  }

  // ----- governance records (knock-out Phase 5): inventory, re-certification, policies, incidents, kill switch, packs -----
  // Each section is a small function appended to the page; all data comes from /api/v1/console/* (own workspace only).
  var RECORD_SECTIONS = [];
  function viewRecords(content) {
    content.appendChild(h("p", { class: "muted", style: "margin:0 0 16px;max-width:760px", text: "Your workspace's own governance records on top of the live certificates, ledger and approvals. Entries marked attested are what someone in your workspace entered; certificate status is read live from Agent Certificates. Decision support only, not legal or insurance advice." }));
    RECORD_SECTIONS.forEach(function (section) { section(content); });
  }
  function recordsPanel(title, intro) {
    var body = h("div");
    return { panel: h("div", { class: "panel", style: "margin-bottom:18px" }, h("div", { class: "panel__head" }, h("div", null, h("h3", { text: title }), intro ? h("p", { text: intro }) : null)), body), body: body };
  }
  function field(label, input, hint) {
    return h("label", { class: "field", style: "display:block;margin:8px 0" }, h("span", { style: "display:block;font-size:12.5px;margin-bottom:4px", text: label }), input, hint ? h("small", { class: "faint", style: "display:block;font-size:11.5px;margin-top:2px", text: hint }) : null);
  }

  // AD-056 agent inventory
  RECORD_SECTIONS.push(function (content) {
    var p = recordsPanel("Agent inventory", "Every AI agent, its owner, vendor, purpose and data access, with its live certificate status.");
    content.appendChild(p.panel);
    var note = h("p", { class: "faint", style: "font-size:12.5px" });
    var table = h("tbody");
    var form = { id: h("input", { class: "input mono", placeholder: "invoice-bot", "aria-label": "Agent id" }), name: h("input", { class: "input", placeholder: "Invoice bot", "aria-label": "Agent name" }), owner: h("input", { class: "input", placeholder: "Finance operations lead", "aria-label": "Owner" }), vendor: h("input", { class: "input", placeholder: "Acme AI", "aria-label": "Vendor" }), purpose: h("input", { class: "input", placeholder: "Pays approved invoices up to the limit", "aria-label": "Purpose" }), data: h("input", { class: "input", placeholder: "ERP invoices; vendor bank details", "aria-label": "Data access" }) };
    p.body.appendChild(note);
    p.body.appendChild(h("div", { class: "table-wrap" }, h("table", { class: "data" }, h("thead", null, h("tr", null, ["Agent", "Owner", "Vendor", "Data access", "Status"].map(function (x) { return h("th", { text: x }); }))), table)));
    p.body.appendChild(h("div", { style: "display:flex;gap:10px;margin:10px 0" }, h("a", { class: "btn btn--sm", href: "#", onclick: function (e) { e.preventDefault(); downloadCsv(); } }, "Download CSV")));
    p.body.appendChild(h("details", null, h("summary", { text: "Add or update an agent's details" }),
      field("Agent id", form.id, "The id its certificate uses (letters, digits, . _ : -). Example: invoice-bot"),
      field("Name", form.name, "A plain name people recognise. Example: Invoice bot"),
      field("Owner", form.owner, "A role or team that answers for this agent, not a personal email. Example: Finance operations lead"),
      field("Vendor", form.vendor, "Who makes or hosts the agent. Example: Acme AI"),
      field("Purpose", form.purpose, "What it is allowed to do, in one sentence."),
      field("Data access", form.data, "What data it can read or change, separated by ;. Example: ERP invoices; vendor bank details"),
      h("button", { class: "btn btn--primary btn--sm", onclick: save }, "Save details")));
    function load() {
      api("/console/agents").then(function (r) {
        note.textContent = r.note;
        clear(table);
        if (!r.agents.length) { table.appendChild(h("tr", null, h("td", { colspan: "5", class: "faint", text: "No agents yet. Issue a certificate or add an agent's details below." }))); return; }
        r.agents.forEach(function (a) {
          table.appendChild(h("tr", null,
            h("td", null, h("div", { text: a.name }), h("div", { class: "faint mono", style: "font-size:11.5px", text: a.agentId })),
            h("td", { text: a.owner || "not entered" }), h("td", { text: a.vendor || "-" }), h("td", { text: (a.dataAccess || []).join(", ") || "-" }),
            h("td", null, h("span", { class: "pill pill--" + (a.status === "active" ? "within" : a.status === "not verified" ? "pq" : "outside"), text: a.status }))));
        });
      }).catch(function (err) { toast(err.message, true); });
    }
    function save() {
      var body = { name: form.name.value.trim(), owner: form.owner.value.trim(), vendor: form.vendor.value.trim(), purpose: form.purpose.value.trim(), dataAccess: form.data.value.split(";").map(function (x) { return x.trim(); }).filter(Boolean) };
      api("/console/agents/" + encodeURIComponent(form.id.value.trim()), { method: "PUT", body: body }).then(function () { toast("Agent details saved"); load(); }).catch(function (err) { toast(err.message, true); });
    }
    function downloadCsv() {
      fetch("/api/v1/console/agents.csv", { headers: { Authorization: "Bearer " + state.token } }).then(function (res) { return res.blob(); }).then(function (blob) {
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "agent-inventory.csv"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      }).catch(function () { toast("Download failed", true); });
    }
    load();
  });

  // AD-058 periodic re-certification
  RECORD_SECTIONS.push(function (content) {
    var p = recordsPanel("Re-certification", "An admin re-approves each agent's permissions on a fixed cadence. Each decision becomes a signed receipt.");
    content.appendChild(p.panel);
    var head = h("p", { class: "faint", style: "font-size:12.5px" });
    var table = h("tbody");
    var cadence = h("input", { class: "input", type: "number", min: "30", max: "365", style: "width:90px", "aria-label": "Cadence in days" });
    p.body.appendChild(head);
    p.body.appendChild(h("div", { class: "table-wrap" }, h("table", { class: "data" }, h("thead", null, h("tr", null, ["Agent", "Last decision", "Due", "State", ""].map(function (x) { return h("th", { text: x }); }))), table)));
    p.body.appendChild(h("details", null, h("summary", { text: "Change the cadence (admins)" }),
      field("Re-certify every (days)", cadence, "Between 30 and 365. Example: 90 means each agent's permissions are re-approved every quarter."),
      h("button", { class: "btn btn--sm", onclick: function () { api("/console/recertification/settings", { method: "PUT", body: { cadenceDays: Number(cadence.value) } }).then(function () { toast("Cadence saved"); load(); }).catch(function (err) { toast(err.message, true); }); } }, "Save cadence")));
    function recertify(agent) {
      var decision = window.prompt("Decision for " + agent.name + ": keep, reduce or revoke-requested", "keep");
      if (!decision) return;
      var note = window.prompt("Why? One or two sentences (kept encrypted; only its fingerprint goes in the signed receipt).", "");
      if (!note) return;
      api("/console/agents/" + encodeURIComponent(agent.agentId) + "/recertify", { method: "POST", body: { decision: decision.trim(), note: note.trim() } }).then(function (r) { toast(r.next || "Re-certified; next due " + r.nextDueAt.slice(0, 10)); load(); }).catch(function (err) { toast(err.message, true); });
    }
    function load() {
      api("/console/recertification").then(function (r) {
        cadence.value = r.cadenceDays;
        head.textContent = "Every " + r.cadenceDays + " days. The clock starts at the last re-certification, else the first certificate issued.";
        clear(table);
        if (!r.agents.length) { table.appendChild(h("tr", null, h("td", { colspan: "5", class: "faint", text: "No agents yet." }))); return; }
        r.agents.forEach(function (a) {
          table.appendChild(h("tr", null, h("td", { text: a.name }), h("td", { text: a.lastDecision ? a.lastDecision + " (" + a.lastRecertifiedAt.slice(0, 10) + ")" : "none yet" }), h("td", { text: a.dueAt ? a.dueAt.slice(0, 10) : "-" }),
            h("td", null, h("span", { class: "pill pill--" + (a.state === "current" ? "within" : a.state === "overdue" ? "outside" : "pq"), text: a.state })),
            h("td", null, h("button", { class: "btn btn--sm", onclick: function () { recertify(a); } }, "Re-certify"))));
        });
      }).catch(function (err) { toast(err.message, true); });
    }
    load();
  });

  // AD-059 insurance broker pack
  RECORD_SECTIONS.push(function (content) {
    var p = recordsPanel("Insurance broker pack", "A signed summary of how you govern your agents, with questions to ask your broker. Anyone can check it on the public /verify page. Not insurance advice.");
    content.appendChild(p.panel);
    var list = h("ul", { class: "faint", style: "font-size:12.5px" });
    p.body.appendChild(h("button", { class: "btn btn--primary btn--sm", onclick: function () {
      api("/console/broker-pack", { method: "POST" }).then(function (signed) {
        var blob = new Blob([JSON.stringify(signed, null, 2)], { type: "application/json" });
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "broker-pack-" + signed.pack.generatedAt.slice(0, 10) + ".json"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
        toast("Broker pack signed and downloaded"); load();
      }).catch(function (err) { toast(err.message, true); });
    } }, "Make and download the signed pack"));
    p.body.appendChild(h("p", { class: "faint", style: "font-size:12px;margin-top:8px", text: "Check a pack: open /verify and choose the downloaded .json file." }));
    p.body.appendChild(list);
    function load() {
      api("/console/broker-packs").then(function (rows) {
        clear(list);
        rows.slice(0, 5).forEach(function (r) { list.appendChild(h("li", { text: r.generatedAt.slice(0, 16).replace("T", " ") + " UTC - " + r.agents + " agents - fingerprint " + r.contentHash.slice(0, 16) + "..." })); });
      }).catch(function () {});
    }
    load();
  });

  // AD-060 policy templates with signed acknowledgement
  RECORD_SECTIONS.push(function (content) {
    var p = recordsPanel("Policies", "AI use and agent approval policy templates. Admins publish a version; everyone acknowledges it. Both steps become signed receipts. Templates are a starting point, not legal advice.");
    content.appendChild(p.panel);
    var host = h("div");
    p.body.appendChild(host);
    function load() {
      api("/console/policies").then(function (list) {
        clear(host);
        list.forEach(function (pol) {
          var editor = h("textarea", { class: "input", rows: "12", style: "width:100%;font-size:12.5px", "aria-label": pol.title + " text" });
          editor.value = pol.current ? pol.current.text : pol.templateText;
          var who = h("ul", { class: "faint", style: "font-size:12px" });
          host.appendChild(h("div", { style: "border-top:1px solid var(--line,#333);padding:12px 0" },
            h("h4", { style: "margin:0 0 4px", text: pol.title + (pol.current ? " - version " + pol.current.version : " - not published yet") }),
            h("p", { class: "faint", style: "font-size:12px;margin:0 0 6px", text: "Supports: " + pol.supports.join("; ") }),
            pol.current ? (pol.acknowledgedByMe ? h("span", { class: "pill pill--within", text: "you acknowledged this version" }) : h("button", { class: "btn btn--primary btn--sm", onclick: function () {
              api("/console/policies/" + pol.id + "/acknowledge", { method: "POST", body: { version: pol.current.version } }).then(function () { toast("Acknowledged; a signed receipt was recorded"); load(); }).catch(function (err) { toast(err.message, true); });
            } }, "I have read and acknowledge version " + pol.current.version)) : null,
            h("details", { style: "margin-top:8px" }, h("summary", { text: "Edit and publish (admins)" }),
              field("Policy text", editor, "Replace the [bracketed] parts with your organisation's details. Publishing a changed text creates a new version that everyone must acknowledge again."),
              h("button", { class: "btn btn--sm", onclick: function () {
                api("/console/policies/" + pol.id + "/publish", { method: "POST", body: { text: editor.value } }).then(function (r) { toast(r.unchanged ? "No change: still version " + r.version : "Published version " + r.version); load(); }).catch(function (err) { toast(err.message, true); });
              } }, "Publish this version"),
              h("button", { class: "btn btn--sm btn--ghost", style: "margin-left:8px", onclick: function () {
                api("/console/policies/" + pol.id + "/acknowledgements").then(function (r) {
                  clear(who);
                  r.members.forEach(function (m) { who.appendChild(h("li", { text: m.name + " (" + m.role + "): " + (m.acknowledgedAt ? "acknowledged " + m.acknowledgedAt.slice(0, 10) : "not yet") })); });
                }).catch(function (err) { toast(err.message, true); });
              } }, "Who has acknowledged?"), who)));
        });
      }).catch(function (err) { toast(err.message, true); });
    }
    load();
  });

  // AD-061 incident log for agent mistakes
  RECORD_SECTIONS.push(function (content) {
    var p = recordsPanel("Agent incident log", "What an agent did wrong, who had approved the action, and the fix. Recording and closing each become a signed receipt (the text stays here, encrypted; only its fingerprint is in the receipt).");
    content.appendChild(p.panel);
    var table = h("tbody");
    var f = { agent: h("input", { class: "input mono", placeholder: "invoice-bot", "aria-label": "Agent id" }), when: h("input", { class: "input", type: "datetime-local", "aria-label": "When it happened" }), impact: h("select", { class: "input", "aria-label": "Impact" }, ["money", "data", "customer", "decision-about-a-person", "internal-only", "other"].map(function (x) { return h("option", { value: x, text: x }); })), what: h("textarea", { class: "input", rows: "3", "aria-label": "What happened" }), approved: h("input", { class: "input", placeholder: "Payables lead", "aria-label": "Who approved the action" }), action: h("input", { class: "input", placeholder: "Payment recalled from the bank", "aria-label": "Immediate action" }) };
    p.body.appendChild(h("div", { class: "table-wrap" }, h("table", { class: "data" }, h("thead", null, h("tr", null, ["When", "Agent", "Impact", "What happened", "Status", ""].map(function (x) { return h("th", { text: x }); }))), table)));
    p.body.appendChild(h("details", null, h("summary", { text: "Record an incident" }),
      field("Agent id", f.agent, "The agent that made the mistake. Example: invoice-bot"),
      field("When it happened", f.when, "Your local time; it cannot be in the future."),
      field("Impact", f.impact, "The main kind of harm: money, data, a customer, a decision about a person, internal only, or other."),
      field("What happened", f.what, "Plain facts, at least 10 characters. Do not paste personal data."),
      field("Who approved the action (role)", f.approved, "The role that had approved this kind of action, if any."),
      field("Immediate action", f.action, "What was done straight away to limit the harm."),
      h("button", { class: "btn btn--primary btn--sm", onclick: function () {
        if (!f.when.value) { toast("Enter when it happened", true); return; }
        api("/console/incidents", { method: "POST", body: { agentId: f.agent.value.trim(), occurredAt: new Date(f.when.value).toISOString(), impact: f.impact.value, whatHappened: f.what.value.trim(), approvedBy: f.approved.value.trim(), immediateAction: f.action.value.trim() } })
          .then(function () { toast("Incident recorded; a signed receipt was issued"); load(); }).catch(function (err) { toast(err.message, true); });
      } }, "Record incident")));
    function load() {
      api("/console/incidents").then(function (rows) {
        clear(table);
        if (!rows.length) { table.appendChild(h("tr", null, h("td", { colspan: "6", class: "faint", text: "No incidents recorded." }))); return; }
        rows.forEach(function (i) {
          table.appendChild(h("tr", null, h("td", { class: "mono faint", style: "font-size:12px", text: i.occurredAt.slice(0, 16).replace("T", " ") }), h("td", { class: "mono", text: i.agentId }), h("td", { text: i.impact }), h("td", { text: short(i.whatHappened, 80) }),
            h("td", null, h("span", { class: "pill pill--" + (i.status === "closed" ? "within" : "outside"), text: i.status })),
            h("td", null, i.status === "closed" ? null : h("button", { class: "btn btn--sm", onclick: function () {
              var fix = window.prompt("The fix (at least 10 characters):", "");
              if (!fix) return;
              api("/console/incidents/" + i.id + "/close", { method: "POST", body: { fix: fix.trim() } }).then(function () { toast("Closed; a signed receipt was issued"); load(); }).catch(function (err) { toast(err.message, true); });
            } }, "Close with fix"))));
        });
      }).catch(function (err) { toast(err.message, true); });
    }
    load();
  });

  // BM-42 kill switch with proof
  RECORD_SECTIONS.push(function (content) {
    var p = recordsPanel("Kill switch", "Stop an agent at once: every active certificate it has is revoked, then checked again to prove it now fails. The result is a signed receipt.");
    content.appendChild(p.panel);
    var scope = h("p", { class: "faint", style: "font-size:12.5px" });
    var agentsHost = h("div", { style: "display:flex;flex-wrap:wrap;gap:8px;margin:8px 0" });
    var log = h("ul", { class: "faint", style: "font-size:12.5px" });
    p.body.appendChild(scope); p.body.appendChild(agentsHost); p.body.appendChild(log);
    function kill(agent) {
      var reason = window.prompt("Stop " + agent.name + " now? Why (at least 5 characters; kept here, only its fingerprint goes in the signed receipt):", "");
      if (!reason) return;
      api("/console/agents/" + encodeURIComponent(agent.agentId) + "/kill", { method: "POST", body: { reason: reason.trim() } })
        .then(function (r) { toast(r.outcome === "stopped" ? "Stopped: every certificate revoked and checked" : "Outcome: " + r.outcome + ". See the details below.", r.outcome !== "stopped"); load(); })
        .catch(function (err) { toast(err.message, true); load(); });
    }
    function load() {
      Promise.all([api("/console/agents"), api("/console/kill-switch")]).then(function (res) {
        scope.textContent = res[1].scope;
        clear(agentsHost);
        var active = res[0].agents.filter(function (a) { return a.status === "active"; });
        if (!active.length) agentsHost.appendChild(h("span", { class: "faint", text: "No agent has an active certificate." }));
        active.forEach(function (a) { agentsHost.appendChild(h("button", { class: "btn btn--sm", style: "border-color:var(--bad,#b42318)", onclick: function () { kill(a); } }, "Stop " + a.name)); });
        clear(log);
        res[1].events.slice(0, 10).forEach(function (e) {
          log.appendChild(h("li", { text: e.at.slice(0, 16).replace("T", " ") + " UTC - " + e.agentId + " - " + e.outcome + " (" + e.results.filter(function (x) { return x.checkAfter === "fails"; }).length + " of " + e.results.length + " certificates checked and failing)" }));
        });
      }).catch(function (err) { toast(err.message, true); });
    }
    load();
  });

  // BM-43 monthly agent statement
  RECORD_SECTIONS.push(function (content) {
    var p = recordsPanel("Monthly agent statement", "For one month: what each agent did, what was blocked and why, who approved (by role), certificates, re-certifications, incidents and kill-switch uses. Signed; check it on the public /verify page.");
    content.appendChild(p.panel);
    var month = h("input", { class: "input", type: "month", "aria-label": "Month" });
    month.value = new Date().toISOString().slice(0, 7);
    var list = h("ul", { class: "faint", style: "font-size:12.5px" });
    p.body.appendChild(field("Month", month, "Calendar month in UTC. If the ledger cannot be read the statement says 'not verified' instead of showing zero."));
    p.body.appendChild(h("button", { class: "btn btn--primary btn--sm", onclick: function () {
      api("/console/statements", { method: "POST", body: { month: month.value } }).then(function (signed) {
        var blob = new Blob([JSON.stringify(signed, null, 2)], { type: "application/json" });
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "agent-statement-" + signed.pack.month + ".json"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
        toast("Statement signed and downloaded (" + signed.pack.ledger.completeness + ")"); load();
      }).catch(function (err) { toast(err.message, true); });
    } }, "Make and download the signed statement"));
    p.body.appendChild(list);
    function load() {
      api("/console/statements").then(function (rows) {
        clear(list);
        rows.slice(0, 6).forEach(function (r) { list.appendChild(h("li", { text: r.month + " - made " + r.generatedAt.slice(0, 10) + " - ledger: " + r.ledger + " - fingerprint " + r.contentHash.slice(0, 16) + "..." })); });
      }).catch(function () {});
    }
    load();
  });

  // ----- N-AT-06 one connected flow: describe -> certificate -> gate policy -> runtime gate -> ledger -> statement -----
  // Every step's state comes from GET /console/connected-flow, which reads the real sources each time. Nothing here
  // marks a step done; the only thing saved is the chosen agent id and the step you were on (to resume).
  var FLOW_STATE = { observed: { label: "Observed", tone: "within" }, "not-observed": { label: "Not verified", tone: "pq" }, unavailable: { label: "Could not check", tone: "outside" } };
  function viewStart(content) {
    var isAdmin = state.me && (state.me.role === "owner" || state.me.role === "admin");
    var canEdit = state.me && state.me.role !== "viewer";
    var shownKey = null; // a runtime key just created here: kept only in this page, never stored
    var flow = null;
    var head = h("div", { class: "panel", style: "margin-bottom:18px" });
    var list = h("div", { id: "flow-steps" });
    content.appendChild(head);
    content.appendChild(list);
    list.appendChild(h("div", { class: "empty" }, icon("loader", "spin"), h("p", { text: "Reading each step from its source…" })));

    function load() {
      return api("/console/connected-flow").then(function (f) { flow = f; draw(); }).catch(function (err) {
        clear(list).appendChild(h("div", { class: "panel" }, h("div", { class: "empty" }, icon("alert"), h("h4", { text: "The flow could not load" }), h("p", { text: err.message }), h("button", { class: "btn", onclick: load }, icon("refresh"), "Try again"))));
      });
    }
    function save(body) {
      return api("/console/connected-flow", { method: "PUT", body: body }).then(function (f) { flow = f; draw(); }).catch(function (err) { toast(err.message, true); });
    }
    function draw() {
      var agentInput = h("input", { class: "input mono", id: "flow-agent", placeholder: "invoice-bot", value: flow.agentId || "", "aria-label": "Agent id", style: "max-width:240px" });
      clear(head).appendChild(h("div", { class: "panel__head" },
        h("div", null,
          h("h3", { text: "One connected flow · " + flow.observed + " of " + flow.total + " observed" }),
          h("p", { text: flow.note })),
        h("div", { class: "actions" }, h("button", { class: "btn btn--sm", onclick: load }, icon("refresh"), "Check again"))));
      head.appendChild(h("div", { style: "display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:0 18px 16px" },
        h("label", { for: "flow-agent", text: "Agent this flow follows" }), agentInput,
        canEdit ? h("button", { class: "btn btn--sm", onclick: function () { var v = agentInput.value.trim(); save({ agentId: v ? v : null }); } }, "Follow this agent") : null,
        h("small", { class: "faint", text: flow.agentId ? "Steps 2, 4 and 5 look for this agent only." : "Leave empty to accept any agent." })));
      if (flow.complete) head.appendChild(h("p", { class: "muted", style: "padding:0 18px 16px", text: "Every step was observed in its source. The flow is connected." }));
      clear(list);
      flow.steps.forEach(function (s, i) {
        var st = FLOW_STATE[s.state] || FLOW_STATE.unavailable;
        var body = h("div", { style: "padding:4px 18px 16px" }, h("p", { text: s.detail }), s.observedAt ? h("p", { class: "faint", style: "font-size:12px", text: "Seen " + date(s.observedAt) + " (" + ago(s.observedAt) + ")" }) : null, tools(s));
        var box = h("details", { class: "panel", style: "margin-bottom:12px", "data-flow-step": s.id, open: s.id === flow.resumeAt },
          h("summary", { style: "display:flex;gap:12px;align-items:center;padding:14px 18px;cursor:pointer" },
            h("strong", { text: (i + 1) + ". " + s.title }),
            h("span", { class: "pill pill--" + st.tone, text: st.label })),
          body);
        box.addEventListener("toggle", function () { if (box.open && canEdit && flow.resumeAt !== s.id) { flow.resumeAt = s.id; api("/console/connected-flow", { method: "PUT", body: { currentStep: s.id } }).catch(function () {}); } });
        list.appendChild(box);
      });
    }
    function linkButton(text, href) { return h("a", { class: "btn btn--sm", href: href }, text, icon("arrow")); }
    function tools(s) {
      if (s.id === "describe") return linkButton("Open a project and use the wizard", "/app");
      if (s.id === "certificate") return state.status && state.status.linked && canEdit ? h("button", { class: "btn btn--primary btn--sm", onclick: function () { openIssueDrawer(); } }, icon("plus"), "Issue certificate") : linkButton("Agents & certificates", "#/agents");
      if (s.id === "gate-policy") return gateTools();
      if (s.id === "runtime-gate") return runtimeTools();
      if (s.id === "ledger") return h("div", null, h("p", { class: "faint", style: "font-size:12.5px", text: "Your runtime reports each action to the ledger with the workspace's Action Ledger key (Settings, Connect your agent). With the runtime gate, pass it as the ledger option so every gate outcome is recorded too." }), linkButton("Open the action ledger", "#/ledger"));
      if (s.id === "statement") return statementTools();
      return null;
    }
    function gateTools() {
      var host = h("div");
      if (!isAdmin) { host.appendChild(h("p", { class: "faint", text: "Only workspace owners and admins can set the gate policy." })); return host; }
      var def = h("select", { class: "input", "aria-label": "Default impact", style: "max-width:160px" }, ["low", "medium", "high"].map(function (v) { return h("option", { value: v, text: v }); }));
      var rulesBox = h("ul", { class: "faint", style: "font-size:12.5px" });
      var rules = [];
      var action = h("input", { class: "input mono", placeholder: "invoices:*", "aria-label": "Rule action", style: "max-width:180px" });
      var impact = h("select", { class: "input", "aria-label": "Rule impact", style: "max-width:120px" }, ["low", "medium", "high"].map(function (v) { return h("option", { value: v, text: v }); }));
      var above = h("input", { class: "input", type: "number", min: "0", placeholder: "high above $", "aria-label": "High impact above (USD)", style: "max-width:140px" });
      function drawRules() {
        clear(rulesBox);
        if (!rules.length) rulesBox.appendChild(h("li", { text: "No rules: every action gets the default impact." }));
        rules.forEach(function (r, i) {
          rulesBox.appendChild(h("li", null, r.action + " → " + r.impact + (r.highAboveUsd !== undefined ? " (high above " + money(r.highAboveUsd) + ")" : "") + " ", h("button", { class: "btn btn--ghost btn--sm", onclick: function () { rules.splice(i, 1); drawRules(); } }, "remove")));
        });
      }
      api("/console/gates").then(function (r) { var p = (r && r.policy) || {}; def.value = p.defaultImpact || "medium"; rules = (p.rules || []).slice(); drawRules(); }).catch(function () { drawRules(); });
      host.appendChild(h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0" }, h("span", { text: "Default impact" }), def));
      host.appendChild(rulesBox);
      host.appendChild(h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0" }, action, impact, above,
        h("button", { class: "btn btn--sm", onclick: function () {
          var a = action.value.trim();
          if (!a) return toast("Name an action, a 'prefix:*' pattern, or *", true);
          var rule = { action: a, impact: impact.value };
          if (above.value !== "") rule.highAboveUsd = Number(above.value);
          rules.push(rule); action.value = ""; above.value = ""; drawRules();
        } }, "Add rule")));
      host.appendChild(h("p", { class: "faint", style: "font-size:12px", text: "High impact asks a person first (Approvals). Low and medium are allowed when the certificate allows them; anything outside the certificate is blocked." }));
      host.appendChild(h("button", { class: "btn btn--primary btn--sm", onclick: function () {
        api("/console/gates", { method: "PUT", body: { defaultImpact: def.value, rules: rules } }).then(function () { toast("Gate policy saved and signed"); load(); }).catch(function (err) { toast(err.message, true); });
      } }, "Save the gate policy"));
      return host;
    }
    function runtimeTools() {
      var host = h("div");
      var snip = flow.snippet;
      var env = shownKey ? "RUNTIME_GATE_KEY=" + shownKey : snip.env;
      host.appendChild(h("p", { class: "faint", style: "font-size:12.5px", text: "Your agent runtime asks the gate before it acts. It fails closed: if the console cannot be reached, the action is not allowed. The package is sdk/runtime-gate (zero dependencies, Node 18+)." }));
      host.appendChild(h("pre", { class: "codeblock", id: "flow-env", text: env }));
      if (shownKey) host.appendChild(h("p", { class: "muted", role: "alert", text: "Copy this key now: it is shown only once and is not stored in this page or the console." }));
      host.appendChild(h("div", { style: "display:flex;gap:8px;margin:8px 0" }, h("button", { class: "btn btn--sm", onclick: function () { copy(env, "Key line copied"); } }, icon("copy"), "Copy")));
      host.appendChild(h("pre", { class: "codeblock", id: "flow-snippet", text: snip.node }));
      host.appendChild(h("div", { style: "display:flex;gap:8px;margin:8px 0;flex-wrap:wrap" },
        h("button", { class: "btn btn--sm", onclick: function () { copy(snip.node, "Snippet copied"); } }, icon("copy"), "Copy snippet"),
        h("button", { class: "btn btn--sm", onclick: function () { copy(snip.curl, "curl test copied"); } }, icon("copy"), "Copy a curl test")));
      if (isAdmin) {
        var name = h("input", { class: "input", placeholder: "Payments runtime", "aria-label": "Runtime key name", style: "max-width:220px" });
        host.appendChild(h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap" }, name,
          h("button", { class: "btn btn--primary btn--sm", onclick: function () {
            api("/console/runtime-keys", { method: "POST", body: { name: name.value.trim() || "Agent runtime" } }).then(function (k) { shownKey = k.key; toast("Runtime key created"); draw(); }).catch(function (err) { toast(err.message, true); });
          } }, icon("plus"), "Create a runtime key")));
      } else host.appendChild(h("p", { class: "faint", text: "Ask a workspace owner or admin to create a runtime key." }));
      return host;
    }
    function statementTools() {
      if (!canEdit) return linkButton("Governance records", "#/records");
      return h("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
        h("button", { class: "btn btn--primary btn--sm", onclick: function () {
          var month = new Date().toISOString().slice(0, 7);
          api("/console/statements", { method: "POST", body: { month: month } }).then(function (signed) {
            var blob = new Blob([JSON.stringify(signed, null, 2)], { type: "application/json" });
            var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "agent-statement-" + month + ".json"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
            toast("Statement signed and downloaded"); load();
          }).catch(function (err) { toast(err.message, true); });
        } }, "Make this month's signed statement"),
        linkButton("Governance records", "#/records"));
    }
    load();
  }

  // ----- approvals: named people sign with their own keys -----
  var STATUS_LABEL = { pending: "waiting", partially_signed: "partly signed", fully_signed: "approved", declined: "declined" };
  function statusPill(status) {
    var tone = status === "fully_signed" ? "within" : status === "declined" ? "outside" : "pq";
    return h("span", { class: "pill pill--" + tone, text: STATUS_LABEL[status] || status });
  }

  function viewApprovals(content) {
    var data = null;
    var filter = "all";
    var body = h("tbody");
    var setupHost = h("div");
    var seg = h("div", { class: "segmented", role: "group", "aria-label": "Filter approvals" });
    [["all", "All"], ["open", "Waiting"], ["fully_signed", "Approved"], ["declined", "Declined"]].forEach(function (o) {
      seg.appendChild(h("button", { type: "button", "aria-pressed": String(o[0] === filter), text: o[1], onclick: function () {
        filter = o[0]; Array.from(seg.children).forEach(function (b, i) { b.setAttribute("aria-pressed", String(["all", "open", "fully_signed", "declined"][i] === filter)); }); paint();
      } }));
    });
    var newBtn = h("button", { class: "btn btn--primary", onclick: function () { if (data) openRequestDrawer(data, load); } }, icon("plus"), "Request approval");
    content.appendChild(setupHost);
    content.appendChild(h("div", { class: "toolbar" }, seg, h("div", { class: "spacer" }), h("button", { class: "btn", onclick: load }, icon("refresh"), "Refresh"), newBtn));
    content.appendChild(h("div", { class: "panel" }, h("div", { class: "table-wrap" }, h("table", { class: "data cards cards--approvals" },
      h("thead", null, h("tr", null, ["Request", "Signers", "Status", "Raised"].map(function (x) { return h("th", { text: x }); }))), body))));

    function nameFor(email) {
      var m = data && data.team.find(function (t) { return t.email.toLowerCase() === String(email).toLowerCase(); });
      return m ? m.name : email;
    }
    function paint() {
      clear(body);
      var rows = (data ? data.decisions : []).filter(function (d) {
        return filter === "all" || (filter === "open" ? d.status === "pending" || d.status === "partially_signed" : d.status === filter);
      });
      if (!rows.length) {
        body.appendChild(h("tr", null, h("td", { colspan: "4" }, h("div", { class: "empty" }, icon("approvals"),
          h("h4", { text: data && data.decisions.length ? "Nothing in this view" : "No approval requests yet" }),
          h("p", { text: "Ask a named colleague to approve a high-stakes change, such as raising an agent's spending limit or accepting an Assurance Pack. Their signature is bound to them and verifiable by anyone." })))));
        return;
      }
      rows.forEach(function (d) {
        body.appendChild(h("tr", { class: "clickable", tabindex: "0", onclick: function () { openDecisionDrawer(d.id, data, load); }, onkeydown: function (ev) { if (ev.key === "Enter") openDecisionDrawer(d.id, data, load); } },
          h("td", { class: "c-title" }, h("strong", { style: "color:var(--cream)", text: d.decisionType }), h("div", { class: "faint", style: "font-size:12px", text: short(typeof d.content === "string" ? d.content : "", 90) })),
          h("td", { class: "muted c-signers", text: (d.requiredSigners || []).map(nameFor).join(", ") }),
          h("td", { class: "c-status" }, statusPill(d.status)),
          h("td", { class: "faint mono c-when", style: "font-size:12px;white-space:nowrap", text: ago(d.createdAt) })));
      });
    }
    function paintSetup() {
      clear(setupHost);
      if (!data || !data.me || data.me.canSign) return;
      var p1 = h("input", { class: "input", type: "password", minlength: "10", autocomplete: "new-password", placeholder: "At least 10 characters" });
      var p2 = h("input", { class: "input", type: "password", minlength: "10", autocomplete: "new-password" });
      var go = h("button", { class: "btn btn--primary" }, icon("lock"), "Create my signing key");
      go.addEventListener("click", function () {
        if (p1.value.length < 10) return toast("Use at least 10 characters", true);
        if (p1.value !== p2.value) return toast("The two passphrases do not match", true);
        go.disabled = true;
        api("/console/signing-key", { method: "POST", body: { passphrase: p1.value } }).then(function () {
          p1.value = ""; p2.value = ""; toast("Your signing key is ready"); load();
        }).catch(function (err) { go.disabled = false; toast(err.message, true); });
      });
      setupHost.appendChild(h("div", { class: "panel", style: "margin-bottom:18px" },
        h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Set up your signing key" }), h("p", { text: "Creates your personal key pair (ECDSA + ML-DSA-65) for Named Sign-off, locked with a passphrase only you know. RootSystems never stores it: if you forget it, a new key must be issued." }))),
        h("div", { class: "panel__body" }, h("div", { class: "form-grid" }, h("div", { class: "two" }, field("Signing passphrase", p1), field("Repeat it", p2)), h("div", null, go)))));
    }
    function load() {
      clear(body).appendChild(h("tr", null, h("td", { colspan: "4" }, h("div", { class: "skeleton" }))));
      api("/console/approvals").then(function (r) {
        data = r; paintSetup(); paint();
        // Arrived from "Ask a named owner to sign" on a Contract & Insurance Gap analysis: open the
        // request with the decision filled in, once.
        var draft = sessionStorage.getItem("rsSignoffDraft");
        if (draft) {
          sessionStorage.removeItem("rsSignoffDraft");
          try { openRequestDrawer(data, load, JSON.parse(draft)); } catch { /* malformed draft: ignore */ }
        }
      }).catch(function (err) { clear(body); toast(err.message, true); });
    }
    load();
  }

  function askPassphrase(title, text, confirmLabel, withReason, onSubmit) {
    var scrim = h("div", { class: "scrim" });
    var modal = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "pp-t" });
    function close() { scrim.remove(); modal.remove(); }
    scrim.addEventListener("click", close);
    var pass = h("input", { class: "input", type: "password", autocomplete: "current-password", "aria-label": "Signing passphrase" });
    var reason = withReason ? h("input", { class: "input", placeholder: "Reason (shared with the requester)", maxlength: "500" }) : null;
    var go = h("button", { class: withReason ? "btn btn--danger" : "btn btn--primary" }, icon(withReason ? "ban" : "lock"), confirmLabel);
    function submit() {
      if (!pass.value) return;
      go.disabled = true;
      onSubmit(pass.value, reason ? reason.value : "").then(close).catch(function (err) { go.disabled = false; pass.value = ""; toast(err.message, true); });
    }
    go.addEventListener("click", submit);
    pass.addEventListener("keydown", function (ev) { if (ev.key === "Enter") submit(); });
    append(modal, [h("h3", { id: "pp-t", text: title }), h("p", { text: text }),
      h("div", { class: "form-grid", style: "margin-bottom:18px" }, field("Your signing passphrase", pass), reason ? field("Reason", reason) : null),
      h("div", { class: "modal__actions" }, h("button", { class: "btn", onclick: close, text: "Cancel" }), go)]);
    document.body.appendChild(scrim); document.body.appendChild(modal);
    pass.focus();
  }

  function openDecisionDrawer(id, data, after) {
    var host = h("div", { class: "form-grid" }, h("div", { class: "skeleton" }));
    var foot = h("div", { style: "display:flex;gap:10px" });
    var d = drawer("Approval request", "Signed with each person's own key.", [host], [foot]);
    api("/console/approvals/" + id).then(function (x) {
      clear(host);
      var mine = data.me && (x.requiredSigners || []).some(function (e) { return e.toLowerCase() === data.me.email.toLowerCase(); });
      var signedBy = (x.signatures || []).map(function (s) { return (s.signer && s.signer.email || "").toLowerCase(); });
      var open = x.status === "pending" || x.status === "partially_signed";
      append(host, [
        h("div", null, statusPill(x.status)),
        h("div", { class: "cert__title", style: "font-size:24px", text: x.decisionType }),
        h("div", { class: "codeblock", style: "white-space:pre-wrap;font-family:var(--sans);font-size:13.5px", text: typeof x.content === "string" ? x.content : JSON.stringify(x.content, null, 2) }),
        h("dl", { class: "cert__grid", style: "margin-top:0" },
          h("div", null, h("dt", { text: "Requested by" }), h("dd", { text: x.proposedBy || "—" })),
          h("div", null, h("dt", { text: "Raised" }), h("dd", { text: date(x.createdAt) })),
          x.externalRef ? h("div", { class: "full" }, h("dt", { text: "Reference" }), h("dd", { class: "mono", style: "font-size:12px", text: x.externalRef })) : null,
          h("div", { class: "full" }, h("dt", { text: "Content fingerprint (SHA-256)" }), h("dd", { class: "mono", style: "font-size:11.5px", text: x.contentHash }))),
        h("div", null, h("div", { class: "nav__label", style: "margin:0 0 10px", text: "Signers" }), h("ul", { class: "verify-list" }, (x.requiredSigners || []).map(function (email) {
          var sig = (x.signatures || []).find(function (s) { return (s.signer && s.signer.email || "").toLowerCase() === email.toLowerCase(); });
          var member = data.team.find(function (t) { return t.email.toLowerCase() === email.toLowerCase(); });
          var state = !sig ? "wait" : sig.action === "declined" ? "bad" : "ok";
          return h("li", { class: state }, icon(state === "ok" ? "check" : state === "bad" ? "x" : "loader"),
            h("span", { text: (member ? member.name : email) + (sig ? (sig.action === "declined" ? " declined" + (sig.reason ? ": " + sig.reason : "") : " signed") : " — waiting") }),
            sig ? h("small", { text: (sig.pqAlgorithm ? sig.signatureAlgorithm + " + " + sig.pqAlgorithm : sig.signatureAlgorithm) + " · " + ago(sig.signedAt) }) : null);
        }))),
      ]);
      clear(foot);
      if (mine && open && signedBy.indexOf(data.me.email.toLowerCase()) < 0) {
        if (!data.me.canSign) {
          foot.appendChild(h("span", { class: "faint", style: "font-size:12.5px", text: "Set up your signing key first (top of Approvals)." }));
        } else {
          foot.appendChild(h("button", { class: "btn btn--danger", onclick: function () {
            askPassphrase("Decline this request?", "Your decline is signed with your key and recorded permanently.", "Decline", true, function (p, reason) {
              return api("/console/approvals/" + id + "/decline", { method: "POST", body: { passphrase: p, reason: reason || undefined } }).then(function () { toast("Declined and recorded"); d.close(); after(); });
            });
          } }, icon("ban"), "Decline"));
          foot.appendChild(h("button", { class: "btn btn--primary", onclick: function () {
            askPassphrase("Sign this approval?", "Your signature binds you, by name, to exactly this content. It cannot be undone.", "Sign", false, function (p) {
              return api("/console/approvals/" + id + "/sign", { method: "POST", body: { passphrase: p } }).then(function () { toast("Signed with your key"); d.close(); after(); });
            });
          } }, icon("lock"), "Sign"));
        }
      }
      foot.appendChild(h("button", { class: "btn", onclick: function () { d.close(); }, text: "Close" }));
    }).catch(function (err) { clear(host); toast(err.message, true); });
  }

  function openRequestDrawer(data, after, prefill) {
    var title = h("input", { class: "input", maxlength: "200", placeholder: "Raise Payments Bot limit to $1,000" });
    var details = h("textarea", { class: "input", rows: "6", maxlength: "20000", style: "height:auto;padding:12px;line-height:1.5", placeholder: "What exactly is being approved, and why." });
    var reference = h("input", { class: "input mono", maxlength: "200", placeholder: "Optional: certificate id, ticket, Assurance Pack hash" });
    // From a Contract & Insurance Gap analysis ("Ask a named owner to sign"): the decision is filled in.
    if (prefill) { title.value = prefill.title || ""; details.value = prefill.details || ""; reference.value = prefill.reference || ""; }
    var picks = {};
    var others = data.team.filter(function (t) { return !data.me || t.userId !== data.me.userId; });
    var list = h("ul", { class: "verify-list" }, others.length ? others.map(function (t) {
      var box = h("button", { class: "switch", role: "switch", "aria-checked": "false", "aria-label": "Require " + t.name, disabled: t.canSign ? null : true });
      box.addEventListener("click", function () { picks[t.userId] = !picks[t.userId]; box.setAttribute("aria-checked", String(!!picks[t.userId])); });
      return h("li", { class: t.canSign ? "ok" : "wait" }, box, h("span", { text: t.name + " · " + t.role }), h("small", { text: t.canSign ? "can sign" : "no signing key yet" }));
    }) : h("li", { class: "wait" }, icon("alert"), h("span", { text: "Add a teammate in Settings first. You cannot approve your own request." })));
    var send = h("button", { class: "btn btn--primary" }, icon("approvals"), "Send request");
    var dr = drawer("Request approval", "Named signers approve with their own keys. You cannot sign your own request.", [
      h("div", { class: "form-grid" }, field("What needs approval", title), field("Details", details), field("Reference", reference),
        h("div", null, h("div", { class: "nav__label", style: "margin:0 0 10px", text: "Required signers" }), list)),
    ], [h("button", { class: "btn", onclick: function () { dr.close(); }, text: "Cancel" }), send]);
    send.addEventListener("click", function () {
      var ids = Object.keys(picks).filter(function (k) { return picks[k]; });
      if (title.value.trim().length < 3 || details.value.trim().length < 3) return toast("Add a title and the details", true);
      if (!ids.length) return toast("Choose at least one signer", true);
      send.disabled = true;
      api("/console/approvals", { method: "POST", body: { title: title.value.trim(), details: details.value.trim(), signerUserIds: ids, reference: reference.value.trim() || undefined } })
        .then(function () { dr.close(); toast("Approval requested"); after(); })
        .catch(function (err) { send.disabled = false; toast(err.message, true); });
    });
    title.focus();
  }

  var ATTENTION = { low_attention: ["low", "within"], moderate_attention: ["moderate", "pq"], high_attention: ["high", "outside"], critical_review: ["critical", "outside"] };
  function viewCoverage(content) {
    var host = h("div", { class: "grid" }, h("div", { class: "panel" }, h("div", { class: "panel__body" }, h("div", { class: "skeleton" }))));
    content.appendChild(h("div", { class: "toolbar" }, h("p", { class: "muted", style: "margin:0", text: "Where your agents' authority may outrun your contracts and insurance." }), h("div", { class: "spacer" }),
      h("a", { class: "btn btn--primary", href: "/" }, icon("plus"), "New analysis")));
    content.appendChild(host);
    api("/console/coverage").then(function (c) {
      clear(host);
      if (!c.projects.length) {
        host.appendChild(h("div", { class: "panel activate" },
          h("div", { class: "pill pill--pq", text: "Contract & Insurance Gap" }),
          h("h2", { style: "margin-top:16px" }, "Does your insurance cover what your agents can do?"),
          h("p", { text: "Compare each agent's authority with your contracts and insurance, including the AI exclusions insurers added in 2026, and produce a signed Assurance Pack for your broker. Start your first project in the coverage workspace (same sign-in)." }),
          h("a", { class: "btn btn--primary btn--lg", href: "/" }, "Start a coverage analysis", icon("arrow"))));
        return;
      }
      c.projects.forEach(function (p) {
        var rows = h("tbody");
        if (!p.analyses.length) rows.appendChild(h("tr", null, h("td", { colspan: "4", class: "muted", text: "No analyses yet in this project." })));
        p.analyses.forEach(function (a) {
          var done = a.state === "completed" || a.state === "completed_with_warnings";
          var at = a.attention ? ATTENTION[a.attention.label] : null;
          var pack = done ? h("button", { class: "btn btn--sm" }, icon("download"), "Signed Assurance Pack") : null;
          if (a.state === "completed_with_errors") pack = h("a", { class: "btn btn--sm", href: "/", title: "Some selected documents were not reviewed. Fix them and rerun to build a pack." }, icon("alert"), "Not all documents reviewed");
          if (pack && done) pack.addEventListener("click", function () {
            pack.disabled = true;
            api("/analyses/" + a.id + "/assurance-pack", { method: "POST", body: {} }).then(function (res) {
              pack.disabled = false;
              downloadJson(res, "assurance-pack-" + a.id.slice(0, 8) + ".json");
              toast(res.signature && res.signature.status === "signed" ? "Assurance Pack signed (ML-DSA-65) and downloaded" : "Assurance Pack downloaded");
            }).catch(function (err) { pack.disabled = false; toast(err.message, true); });
          });
          rows.appendChild(h("tr", null,
            h("td", null, h("strong", { style: "color:var(--cream)", text: a.agentName }), h("div", { class: "faint mono", style: "font-size:11.5px", text: a.state.replace(/_/g, " ") })),
            h("td", null, at ? h("span", { class: "pill pill--" + at[1], text: at[0] + " · " + a.attention.score }) : h("span", { class: "faint", text: "—" })),
            h("td", { class: "faint mono", style: "font-size:12px", text: ago(a.completedAt || a.createdAt) }),
            h("td", { style: "text-align:right" }, pack)));
        });
        host.appendChild(h("div", { class: "panel" },
          h("div", { class: "panel__head" }, h("div", null, h("h3", { text: p.name }), h("p", { text: p.analyses.length + " analysis" + (p.analyses.length === 1 ? "" : "es") })), h("div", { class: "actions" }, h("a", { class: "btn btn--sm", href: "/" }, "Open project", icon("arrow")))),
          h("div", { class: "table-wrap" }, h("table", { class: "data" }, h("thead", null, h("tr", null, ["Agent", "Attention", "Updated", ""].map(function (x) { return h("th", { text: x }); }))), rows))));
      });
    }).catch(function (err) { clear(host); toast(err.message, true); });
  }

  function viewSettings(content) {
    var keyInput = h("input", { class: "input mono", readonly: true, value: "••••••••••••••••••••••••••••••", "aria-label": "Action Ledger API key" });
    var tpUrl = (state.status && state.status.trustProofUrl) || "";
    var urlText = h("span", { class: "mono", text: tpUrl || "not configured" });
    var revealed = null;
    var reveal = h("button", { class: "btn" }, icon("eye"), "Reveal");
    var copyBtn = h("button", { class: "btn", disabled: true }, icon("copy"), "Copy");
    var code = h("pre", { class: "codeblock" });
    function paintCode(url) {
      clear(code);
      append(code, [h("span", { class: "c", text: "// Before your agent acts, ask Action Ledger. Blocked actions are recorded too.\n" }),
        "const res = await fetch(", h("span", { class: "s", text: '"' + url + '/api/v1/agent-actions"' }), ", {\n",
        "  method: ", h("span", { class: "s", text: '"POST"' }), ",\n",
        "  headers: { Authorization: ", h("span", { class: "s", text: '"Bearer " + process.env.TRUST_PROOF_KEY' }), ", ", h("span", { class: "s", text: '"Content-Type"' }), ": ", h("span", { class: "s", text: '"application/json"' }), " },\n",
        "  body: JSON.stringify({ ", h("span", { class: "k", text: "certificate" }), ", ", h("span", { class: "k", text: "action" }), ": ", h("span", { class: "s", text: '"invoices:pay"' }), ", ", h("span", { class: "k", text: "amountUsd" }), ": 120 }),\n",
        "});\n",
        "const { allowed, reasons } = await res.json();\n",
        h("span", { class: "c", text: "// allowed === false → do not act. Our agent-guard SDK wraps this and fails closed." })]);
    }
    paintCode(tpUrl || "https://trust-proof.example");
    var isAdmin = state.me && (state.me.role === "owner" || state.me.role === "admin");
    reveal.addEventListener("click", function () {
      if (revealed) { keyInput.value = "••••••••••••••••••••••••••••••"; revealed = null; reveal.lastChild.textContent = "Reveal"; copyBtn.disabled = true; return; }
      reveal.disabled = true;
      api("/console/connection").then(function (r) {
        revealed = r; keyInput.value = r.apiKey; urlText.textContent = r.trustProofUrl; paintCode(r.trustProofUrl);
        reveal.disabled = false; reveal.lastChild.textContent = "Hide"; copyBtn.disabled = false;
      }).catch(function (err) { reveal.disabled = false; toast(err.message, true); });
    });
    copyBtn.addEventListener("click", function () { if (revealed) copy(revealed.apiKey, "API key"); });
    var billingHost = h("div", { class: "panel__body" }, h("div", { class: "skeleton" }));
    loadBilling(billingHost, isAdmin);
    var teamHost = h("div", { class: "panel__body" }, h("div", { class: "skeleton" }));
    loadTeam(teamHost, isAdmin);
    var alertsHost = h("div", { class: "panel__body" }, h("div", { class: "skeleton" }));
    loadAlerts(alertsHost, isAdmin, Boolean(state.me && state.me.role !== "viewer"));
    var teamPanel = h("div", { class: "panel" },
      h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Team" }), h("p", { text: "Everyone here shares this workspace. Approvers sign with their own keys." }))),
      teamHost);
    content.appendChild(h("div", { class: "grid", style: "max-width:980px" },
      h("div", { class: "panel" },
        h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Plan & billing" }), h("p", { text: "Priced per workspace. Payments by Dodo Payments; cancel any time." }))),
        billingHost),
      teamPanel,
      h("div", { class: "panel" },
        h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Connect your agent" }), h("p", { text: "Your runtime reports each action with this workspace's Action Ledger key and the agent's certificate." }))),
        h("div", { class: "panel__body", style: "display:grid;gap:16px" },
          h("div", { class: "field" }, h("label", { text: "Action Ledger endpoint" }), h("div", { class: "muted" }, urlText)),
          h("div", { class: "field" }, h("label", { text: "Workspace API key" }),
            isAdmin ? h("div", { class: "secret" }, keyInput, reveal, copyBtn) : h("p", { class: "muted", text: "Only workspace owners and admins can view the key." }),
            h("small", { text: "Keep it in your runtime's secret store. Viewing it is recorded in the audit log." })),
          code)),
      h("div", { class: "panel" },
        h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Alerts" }), h("p", { text: "Action Ledger calls your HTTPS address whenever an agent tries something outside its authority." }))),
        alertsHost),
      h("div", { class: "panel" },
        h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Signing & evidence" }), h("p", { text: "How the evidence from this workspace can be checked." }))),
        h("div", { class: "panel__body" }, h("ul", { class: "verify-list" },
          h("li", { class: "ok" }, icon("check"), h("span", { text: "Certificates signed with ES256 and countersigned with ML-DSA-65" }), h("small", { text: "Agent Certificates" })),
          h("li", { class: "ok" }, icon("check"), h("span", { text: "Each certificate bound by SHA-512 in the Atlas registry" }), h("small", { text: "rejects re-signed forgeries" })),
          h("li", { class: "ok" }, icon("check"), h("span", { text: "Ledger checkpoints signed with ML-DSA-65" }), h("small", { text: "Action Ledger" })),
          h("li", { class: "ok" }, icon("check"), h("span", { text: "Linked-service credentials sealed with AES-256-GCM" }), h("small", { text: "never shown to anyone" }))))),
      h("div", { class: "panel" },
        h("div", { class: "panel__head" }, h("div", null, h("h3", { text: "Workspace" }), h("p", { text: (state.me && state.me.organization && state.me.organization.name) || "" }))),
        h("div", { class: "panel__body", style: "display:flex;gap:10px;flex-wrap:wrap" },
          h("a", { class: "btn", href: "https://rootsystems.app/dpa", target: "_blank", rel: "noopener" }, "Data Processing Agreement"),
          h("a", { class: "btn", href: "https://rootsystems.app/privacy", target: "_blank", rel: "noopener" }, "Privacy"),
          h("a", { class: "btn", href: "/account#change" }, icon("lock"), "Change password"),
          h("button", { class: "btn btn--ghost", onclick: function () { signOut(false); } }, icon("logout"), "Sign out")))));
  }

  function loadTeam(host, isAdmin) {
    api("/console/team").then(function (team) {
      clear(host);
      host.appendChild(h("ul", { class: "verify-list" }, team.map(function (m) {
        return h("li", { class: m.canSign ? "ok" : "wait" }, h("div", { class: "who__avatar", style: "width:28px;height:28px;font-size:12px", text: m.name.slice(0, 1).toUpperCase() }),
          h("span", null, h("strong", { style: "color:var(--cream);font-weight:600", text: m.name }), " ", h("span", { class: "faint", text: m.email })),
          h("small", { text: m.role + (m.canSign ? " · can sign" : "") }));
      })));
      if (!isAdmin) return;
      var name = h("input", { class: "input", placeholder: "Sam Rivera", maxlength: "100" });
      var email = h("input", { class: "input", type: "email", placeholder: "sam@company.com" });
      var role = h("select", { class: "select" }, h("option", { value: "analyst", text: "Analyst: issue certificates, request approvals" }), h("option", { value: "admin", text: "Admin: also revoke, billing, keys" }), h("option", { value: "viewer", text: "Viewer: read only" }));
      var add = h("button", { class: "btn" }, icon("plus"), "Add teammate");
      add.addEventListener("click", function () {
        if (name.value.trim().length < 2 || !email.value.includes("@")) return toast("Add a name and a work email", true);
        add.disabled = true;
        api("/console/team", { method: "POST", body: { name: name.value.trim(), email: email.value.trim(), role: role.value } }).then(function (r) {
          add.disabled = false; name.value = ""; email.value = "";
          showOneTimePassword(r.email, r.temporaryPassword);
          loadTeam(host, isAdmin);
        }).catch(function (err) { add.disabled = false; toast(err.message, true); });
      });
      host.appendChild(h("div", { class: "form-grid", style: "margin-top:16px" }, h("div", { class: "two" }, field("Name", name), field("Work email", email)), field("Role", role), h("div", null, add)));
    }).catch(function (err) { clear(host); toast(err.message, true); });
  }
  function showOneTimePassword(email, password) {
    var scrim = h("div", { class: "scrim" });
    var modal = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "otp-t" });
    function close() { scrim.remove(); modal.remove(); }
    append(modal, [h("h3", { id: "otp-t", text: "Teammate added" }),
      h("p", { text: "Send " + email + " this one-time password privately (not in the same message as the email). It is shown only now." }),
      h("div", { class: "secret", style: "margin-bottom:18px" }, h("input", { class: "input mono", readonly: true, value: password, "aria-label": "One-time password" }), h("button", { class: "btn", onclick: function () { copy(password, "Password"); } }, icon("copy"), "Copy")),
      h("div", { class: "modal__actions" }, h("button", { class: "btn btn--primary", onclick: close, text: "Done" }))]);
    document.body.appendChild(scrim); document.body.appendChild(modal);
  }

  var MAX_ALERTS = 5; // Action Ledger's per-organization webhook limit
  function loadAlerts(host, isAdmin, canTest) {
    api("/console/alerts").then(function (hooks) {
      clear(host);
      if (!hooks.length) {
        host.appendChild(h("p", { class: "muted", style: "margin:0", text: "No alerts yet." + (isAdmin ? " Add an address below." : " A workspace admin can add one.") }));
      } else {
        host.appendChild(h("ul", { class: "verify-list" }, hooks.map(function (w) {
          var status = h("small", { text: "added " + date(w.createdAt) });
          var test = canTest ? h("button", { class: "btn btn--sm" }, "Send test") : null;
          if (test) test.addEventListener("click", function () {
            test.disabled = true;
            api("/console/alerts/" + w.id + "/test", { method: "POST" }).then(function (r) {
              test.disabled = false;
              status.textContent = r.delivered ? "test delivered (" + r.status + ")" : "test failed: " + (r.error || "no answer");
              toast(r.delivered ? "Test alert delivered" : "Test alert was not delivered", !r.delivered);
            }).catch(function (err) { test.disabled = false; toast(err.message, true); });
          });
          var del = isAdmin ? h("button", { class: "btn btn--ghost btn--sm", "aria-label": "Delete alert " + w.url }, icon("x")) : null;
          if (del) del.addEventListener("click", function () {
            if (!window.confirm("Stop sending alerts to " + w.url + "?")) return;
            del.disabled = true;
            api("/console/alerts/" + w.id, { method: "DELETE" }).then(function () {
              toast("Alert deleted");
              loadAlerts(host, isAdmin, canTest);
            }).catch(function (err) { del.disabled = false; toast(err.message, true); });
          });
          return h("li", { class: "ok alert-row" }, icon("bolt"), h("span", { class: "mono alert-row__url", text: w.url, title: w.url }), status, test, del);
        })));
      }
      if (isAdmin) {
        var url = h("input", { class: "input mono", type: "url", placeholder: "https://hooks.example.com/rootsystems", maxlength: "2000", "aria-label": "Alert address (HTTPS)" });
        var add = h("button", { class: "btn" }, icon("plus"), "Add alert");
        var full = hooks.length >= MAX_ALERTS;
        if (full) { url.disabled = true; add.disabled = true; }
        add.addEventListener("click", function () {
          var value = url.value.trim();
          if (value.indexOf("https://") !== 0) return toast("The address must start with https://", true);
          add.disabled = true;
          api("/console/alerts", { method: "POST", body: { url: value } }).then(function (r) {
            url.value = "";
            showWebhookSecret(r.webhook.url, r.secret);
            loadAlerts(host, isAdmin, canTest);
          }).catch(function (err) { add.disabled = false; toast(err.message, true); });
        });
        host.appendChild(h("div", { class: "secret", style: "margin-top:16px" }, url, add));
        if (full) host.appendChild(h("small", { class: "faint", text: "Workspaces can have up to " + MAX_ALERTS + " alerts. Delete one to add another." }));
      }
      host.appendChild(h("p", { class: "faint", style: "margin:14px 0 0;font-size:12.5px", text: "Alerts are best-effort: a failed delivery is retried briefly, and retries still waiting when the server restarts are dropped. The ledger always has the full record." }));
    }).catch(function (err) {
      clear(host);
      host.appendChild(h("p", { class: "muted", style: "margin:0", text: err.message }));
    });
  }
  function showWebhookSecret(url, secret) {
    var scrim = h("div", { class: "scrim" });
    var modal = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "whs-t" });
    function close() { scrim.remove(); modal.remove(); }
    append(modal, [h("h3", { id: "whs-t", text: "Alert added" }),
      h("p", { text: "Store this signing secret now. You will not see it again. Use it to check the X-RootSystems-Signature header on each call to " + url + "." }),
      h("div", { class: "secret", style: "margin-bottom:18px" }, h("input", { class: "input mono", readonly: true, value: secret, "aria-label": "Signing secret" }), h("button", { class: "btn", onclick: function () { copy(secret, "Secret"); } }, icon("copy"), "Copy")),
      h("div", { class: "modal__actions" }, h("button", { class: "btn btn--primary", onclick: close, text: "I have stored it" }))]);
    document.body.appendChild(scrim); document.body.appendChild(modal);
  }

  function loadBilling(host, isAdmin) {
    api("/console/billing").then(function (b) {
      clear(host);
      var statusNote = b.status === "on_hold" ? "Your last payment did not go through. Dodo is retrying; update your card to keep your plan."
        : b.renewsAt ? "Renews " + date(b.renewsAt) + "." : b.plan.id === "free" ? "You are on the free trial." : "";
      host.appendChild(h("div", { class: "plans" }, b.plans.map(function (p) {
        var current = p.id === b.plan.id;
        var action = null;
        if (!current && p.id !== "free") {
          if (!b.checkoutAvailable) action = h("a", { class: "btn btn--sm", href: "https://rootsystems.app/contact", target: "_blank", rel: "noopener" }, "Talk to us");
          else if (!isAdmin) action = h("span", { class: "faint", style: "font-size:12px", text: "Ask a workspace admin to upgrade" });
          else {
            action = h("button", { class: "btn btn--primary btn--sm" }, "Upgrade to " + p.name);
            action.addEventListener("click", function () {
              action.disabled = true;
              api("/console/billing/checkout", { method: "POST", body: { plan: p.id } })
                .then(function (r) { location.href = r.url; })
                .catch(function (err) { action.disabled = false; toast(err.message, true); });
            });
          }
        }
        return h("div", { class: "plan" + (current ? " is-current" : "") },
          h("div", { class: "plan__name" }, p.name, current ? h("span", { class: "pill pill--active", text: "current" }) : null),
          h("div", { class: "plan__price" }, p.priceUsdMonthly ? "$" + p.priceUsdMonthly : "Free", p.priceUsdMonthly ? h("span", { text: " / month" }) : null),
          h("div", { class: "plan__limit", text: "Up to " + p.activeCertificates + " active agents" }),
          h("p", { class: "plan__summary", text: p.summary }),
          action);
      })));
      if (statusNote) host.appendChild(h("p", { class: "faint", style: "margin:14px 0 0;font-size:12.5px", text: statusNote }));
    }).catch(function (err) { clear(host); toast(err.message, true); });
  }

  // ---------- command palette ----------
  function openPalette() {
    if (document.querySelector(".palette")) return;
    var commands = [
      { label: "Go to Get started (one connected flow)", icon: "bolt", run: function () { location.hash = "#/start"; } },
      { label: "Go to Overview", icon: "overview", run: function () { location.hash = "#/overview"; } },
      { label: "Go to Agents & certificates", icon: "agents", run: function () { location.hash = "#/agents"; } },
      { label: "Go to Action ledger", icon: "ledger", run: function () { location.hash = "#/ledger"; } },
      { label: "Go to Coverage", icon: "coverage", run: function () { location.hash = "#/coverage"; } },
      { label: "Go to Settings", icon: "settings", run: function () { location.hash = "#/settings"; } },
      { label: "Issue a certificate", icon: "plus", hint: "new", run: function () { openIssueDrawer(); } },
      { label: "Verify the ledger chain", icon: "shield", run: function () { location.hash = "#/ledger"; toast("Use “Verify now” on the Chain integrity panel"); } },
      { label: "Sign out", icon: "logout", run: function () { signOut(false); } },
    ];
    var scrim = h("div", { class: "scrim" });
    var input = h("input", { placeholder: "Type a command…", "aria-label": "Command" });
    var list = h("ul", { role: "listbox" });
    var box = h("div", { class: "palette", role: "dialog", "aria-modal": "true", "aria-label": "Command palette" }, input, list);
    var sel = 0, shown = commands;
    function close() { scrim.remove(); box.remove(); }
    function paint() {
      var q = input.value.toLowerCase();
      shown = commands.filter(function (c) { return c.label.toLowerCase().indexOf(q) >= 0; });
      sel = Math.min(sel, Math.max(shown.length - 1, 0));
      clear(list);
      shown.forEach(function (c, i) { list.appendChild(h("li", { role: "option", "aria-selected": String(i === sel), onclick: function () { close(); c.run(); }, onmousemove: function () { if (sel !== i) { sel = i; paint(); } } }, icon(c.icon), c.label, c.hint ? h("small", { text: c.hint }) : null)); });
    }
    input.addEventListener("input", function () { sel = 0; paint(); });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown") { ev.preventDefault(); sel = Math.min(sel + 1, shown.length - 1); paint(); }
      if (ev.key === "ArrowUp") { ev.preventDefault(); sel = Math.max(sel - 1, 0); paint(); }
      if (ev.key === "Enter" && shown[sel]) { close(); shown[sel].run(); }
      if (ev.key === "Escape") close();
    });
    scrim.addEventListener("click", close);
    document.body.appendChild(scrim); document.body.appendChild(box);
    paint(); input.focus();
  }
  document.addEventListener("keydown", function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k" && state.me && state.status && state.status.linked) { ev.preventDefault(); openPalette(); }
  });

  boot();
})();
