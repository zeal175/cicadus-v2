import {
  qualifySelection,
  getSurroundingPassage,
  APP_BASE,
  renderInlineMarkdown,
} from "./shared.js";
import contentCss from "./content.css";

const HOST_ID = "cicadus-inline-understand-host";
const LOGO_URL = chrome.runtime.getURL("icons/cicadus-logo.png");
const CARD_H = 280;
const CHIP = 32;
const GAP = 8;
const MORPH_MS = 280;

function logoImg(className) {
  const img = document.createElement("img");
  img.className = className;
  img.src = LOGO_URL;
  img.alt = "Cicadus";
  img.draggable = false;
  return img;
}

let hostEl = null;
let shadow = null;
let rootEl = null;
let panelEl = null;
let morphTimer = null;
let state = {
  phase: "idle", // idle | chip | card
  selectedText: "",
  rect: null,
  mode: "fact-check",
  loading: false,
  error: null,
  result: null,
  understandingId: null,
  followUpUsed: false,
  signedIn: false,
  drag: null,
};

function ensureHost() {
  if (hostEl) return;
  hostEl = document.createElement("div");
  hostEl.id = HOST_ID;
  document.documentElement.appendChild(hostEl);
  shadow = hostEl.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = contentCss;
  shadow.appendChild(style);
  rootEl = document.createElement("div");
  rootEl.className = "cicadus-root";
  rootEl.style.position = "fixed";
  rootEl.style.inset = "0";
  rootEl.style.pointerEvents = "none";
  rootEl.style.zIndex = "2147483646";
  shadow.appendChild(rootEl);
}

function getSelectionRect() {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return null;
  const range = sel.getRangeAt(0);
  const rects = range.getClientRects();
  if (rects.length > 0) {
    let top = Infinity;
    let left = Infinity;
    let bottom = -Infinity;
    let right = -Infinity;
    for (const r of rects) {
      if (!r.width && !r.height) continue;
      top = Math.min(top, r.top);
      left = Math.min(left, r.left);
      bottom = Math.max(bottom, r.bottom);
      right = Math.max(right, r.right);
    }
    if (top !== Infinity) {
      const last = [...rects].reverse().find((r) => r.width || r.height) || rects[0];
      return {
        top,
        left,
        bottom,
        right: last.right,
        lineTop: last.top,
        width: right - left,
        height: bottom - top,
      };
    }
  }
  const rect = range.getBoundingClientRect();
  if (rect.width || rect.height) return rect;
  return null;
}

function chipAnchor(rect) {
  const cardH = Math.min(CARD_H, window.innerHeight * 0.46);
  let left = Math.round((rect?.right ?? 0) + GAP);
  let top = Math.round(rect?.lineTop ?? rect?.top ?? 120);
  if (left + CHIP > window.innerWidth - 8) {
    left = Math.round((rect?.right ?? CHIP + 8) - CHIP - GAP);
  }
  left = Math.max(8, Math.min(left, window.innerWidth - CHIP - 8));
  if (top + cardH > window.innerHeight - 8) top = window.innerHeight - cardH - 8;
  top = Math.max(8, top);
  return { left, top, rightEdge: left + CHIP };
}

function placePanel() {
  if (!panelEl) return;
  if (state.drag) {
    panelEl.style.left = `${state.drag.left}px`;
    panelEl.style.top = `${state.drag.top}px`;
    panelEl.style.right = "auto";
    return;
  }
  const a = chipAnchor(state.rect);
  panelEl.style.top = `${a.top}px`;
  panelEl.style.right = `${Math.max(8, window.innerWidth - a.rightEdge)}px`;
  panelEl.style.left = "auto";
}

function bindDrag(header) {
  header.addEventListener("pointerdown", (e) => {
    if (!panelEl?.classList.contains("is-card")) return;
    if (e.button !== 0) return;
    if (e.target.closest(".card-close")) return;
    e.preventDefault();
    const box = panelEl.getBoundingClientRect();
    const dx = e.clientX - box.left;
    const dy = e.clientY - box.top;
    panelEl.classList.add("is-dragging");
    try {
      header.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }

    const onMove = (ev) => {
      const w = panelEl.offsetWidth;
      const h = panelEl.offsetHeight;
      let left = ev.clientX - dx;
      let top = ev.clientY - dy;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      top = Math.max(8, Math.min(top, window.innerHeight - h - 8));
      state.drag = { left, top };
      placePanel();
    };
    const onUp = () => {
      panelEl?.classList.remove("is-dragging");
      header.removeEventListener("pointermove", onMove);
      header.removeEventListener("pointerup", onUp);
    };
    header.addEventListener("pointermove", onMove);
    header.addEventListener("pointerup", onUp);
  });
}

function teardownPanel() {
  if (morphTimer) {
    clearTimeout(morphTimer);
    morphTimer = null;
  }
  panelEl?.remove();
  panelEl = null;
}

function onPanelClick(e) {
  if (!panelEl?.classList.contains("is-chip")) return;
  e.preventDefault();
  openCard();
}

function ensurePanel() {
  ensureHost();
  if (panelEl) return panelEl;

  panelEl = document.createElement("div");
  panelEl.className = "panel is-chip";
  panelEl.setAttribute("aria-label", "Check claim with Cicadus");
  panelEl.addEventListener("mousedown", (e) => {
    if (panelEl.classList.contains("is-chip")) e.preventDefault();
  });
  panelEl.addEventListener("click", onPanelClick);

  const header = document.createElement("div");
  header.className = "card-header";
  header.title = "Drag to move";
  bindDrag(header);

  const closeBtn = document.createElement("button");
  closeBtn.className = "card-close";
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    dismissCard();
  });

  const brand = document.createElement("div");
  brand.className = "card-brand";
  brand.appendChild(logoImg("card-brand-logo"));
  header.appendChild(closeBtn);
  header.appendChild(brand);

  const main = document.createElement("div");
  main.className = "card-main";

  panelEl.appendChild(header);
  panelEl.appendChild(main);
  rootEl.appendChild(panelEl);
  return panelEl;
}

function verdictClass(v) {
  return `verdict verdict-${v || "unclear"}`;
}

function verdictLabel(v) {
  const labels = {
    supported: "Supported",
    contested: "Contested",
    unsupported: "Unsupported",
    unclear: "Unclear",
  };
  return labels[v] || "Unclear";
}

function sourceHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function backingLine(verdict, sources) {
  const n = sources.length;
  if (!n) return "No independent sources found";
  const verb = {
    supported: "Backed by",
    contested: "Challenged in",
    unsupported: "Not found in",
    unclear: "Checked against",
  }[verdict] || "Checked against";
  return `${verb} ${n} source${n === 1 ? "" : "s"}`;
}

function sourceRow(s, i) {
  const row = document.createElement("a");
  row.className = "source-row";
  row.href = s.url || "#";
  row.target = "_blank";
  row.rel = "noopener noreferrer";
  const num = document.createElement("span");
  num.className = "source-num";
  num.textContent = String(i + 1);
  const title = document.createElement("span");
  title.className = "source-title";
  title.textContent = s.title || "Source";
  row.appendChild(num);
  row.appendChild(title);
  const host = sourceHost(s.url);
  if (host) {
    const via = document.createElement("span");
    via.className = "source-host";
    via.textContent = host;
    row.appendChild(via);
  }
  return row;
}

function fillMain() {
  const main = panelEl?.querySelector(".card-main");
  if (!main) return;
  main.innerHTML = "";

  if (state.selectedText) {
    const quote = document.createElement("div");
    quote.className = "quote";
    quote.textContent = state.selectedText;
    main.appendChild(quote);
  }

  if (state.result?.matchedPaper?.title) {
    const libBadge = document.createElement("div");
    libBadge.className = "library-badge";
    libBadge.textContent = `In library · ${state.result.matchedPaper.title}`;
    main.appendChild(libBadge);
  }

  if (!state.signedIn) {
    const signIn = document.createElement("div");
    signIn.className = "sign-in-prompt";
    signIn.innerHTML = `<p>Sign in to check this claim.</p>`;
    const btn = document.createElement("button");
    btn.className = "sign-in-btn";
    btn.textContent = "Sign in";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      chrome.runtime.sendMessage({ type: "SIGN_IN" });
    });
    signIn.appendChild(btn);
    main.appendChild(signIn);
    return;
  }

  const body = document.createElement("div");
  body.className = "card-body";

  if (state.loading) {
    const load = document.createElement("div");
    load.className = "loading";
    load.innerHTML = `<span class="loading-dots"><span></span><span></span><span></span></span><span>Checking this claim</span>`;
    body.appendChild(load);
  } else if (state.error) {
    const err = document.createElement("div");
    err.className = "error";
    err.textContent = state.error;
    const retry = document.createElement("button");
    retry.className = "sign-in-btn";
    retry.textContent = "Retry";
    retry.addEventListener("click", (e) => {
      e.stopPropagation();
      runUnderstand();
    });
    body.appendChild(err);
    body.appendChild(retry);
  } else if (state.result) {
    const sources = state.result.sources || [];

    if (state.result.verdict) {
      const meta = document.createElement("div");
      meta.className = "verdict-row";
      const v = document.createElement("div");
      v.className = verdictClass(state.result.verdict);
      v.textContent = verdictLabel(state.result.verdict);
      meta.appendChild(v);
      const ctx = document.createElement("div");
      ctx.className = "card-context";
      ctx.textContent = backingLine(state.result.verdict, sources);
      meta.appendChild(ctx);
      body.appendChild(meta);
    }

    if (state.result.answer) {
      const ans = document.createElement("div");
      ans.className = "answer";
      const prose = document.createElement("div");
      prose.className = "md";
      const answerText = state.result.answer.replace(
        /^(supported|contested|unsupported|unclear)\s*/i,
        ""
      );
      prose.innerHTML = renderInlineMarkdown(answerText.trim(), sources);
      ans.appendChild(prose);
      body.appendChild(ans);
    }

    if (sources.length) {
      const sec = document.createElement("div");
      sec.className = "sources open";
      const head = document.createElement("div");
      head.className = "sources-head";
      head.textContent = "Sources";
      sec.appendChild(head);
      const list = document.createElement("div");
      list.className = "sources-list";
      const shown = sources.slice(0, 4);
      shown.forEach((s, i) => list.appendChild(sourceRow(s, i)));
      sec.appendChild(list);
      if (sources.length > 4) {
        const more = document.createElement("button");
        more.type = "button";
        more.className = "sources-toggle";
        more.textContent = `${sources.length - 4} more`;
        more.addEventListener("click", () => {
          list.innerHTML = "";
          sources.forEach((s, i) => list.appendChild(sourceRow(s, i)));
          more.remove();
        });
        sec.appendChild(more);
      }
      body.appendChild(sec);
    }
  }
  main.appendChild(body);

  if (state.result && !state.loading) {
    const bottom = document.createElement("div");
    bottom.className = "card-bottom";
    const followUp = document.createElement("div");
    followUp.className = "follow-up";
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = state.followUpUsed ? "Follow-up used" : "Ask about this claim…";
    input.disabled = state.followUpUsed;
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && input.value.trim() && !state.followUpUsed) {
        runFollowUp(input.value.trim());
        input.value = "";
      }
    });
    followUp.appendChild(input);
    bottom.appendChild(followUp);

    const footer = document.createElement("div");
    footer.className = "card-footer";
    const saved = document.createElement("span");
    saved.className = "saved-label";
    saved.textContent = "Saved";
    footer.appendChild(saved);
    const link = document.createElement("a");
    link.className = "open-link";
    link.href = APP_BASE + "/saved-papers";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Library";
    footer.appendChild(link);
    bottom.appendChild(footer);
    main.appendChild(bottom);
  }
}

function render() {
  ensureHost();

  if (state.phase === "idle" || !state.rect) {
    teardownPanel();
    return;
  }

  ensurePanel();
  placePanel();

  if (state.phase === "chip") {
    panelEl.classList.remove("is-card");
    panelEl.classList.add("is-chip");
    return;
  }

  fillMain();
  panelEl.classList.remove("is-chip");
  panelEl.classList.add("is-card");
}

function dismissCard() {
  state.loading = false;
  state.error = null;
  if (state.selectedText && qualifySelection(state.selectedText)) {
    state.phase = "chip";
    state.drag = null;
    if (panelEl) {
      placePanel();
      panelEl.classList.remove("is-card");
      panelEl.classList.add("is-chip");
      if (morphTimer) clearTimeout(morphTimer);
      morphTimer = setTimeout(() => {
        const main = panelEl?.querySelector(".card-main");
        if (main && state.phase === "chip") main.innerHTML = "";
      }, MORPH_MS);
    } else {
      render();
    }
    return;
  }
  dismissAll();
}

function dismissAll() {
  state = { ...state, phase: "idle", rect: null, loading: false, error: null, result: null, drag: null };
  teardownPanel();
}

async function checkAuth() {
  const res = await chrome.runtime.sendMessage({ type: "GET_AUTH_STATE" });
  state.signedIn = !!res?.signedIn;
}

async function openCard() {
  state.phase = "card";
  state.mode = "fact-check";
  state.error = null;
  state.result = null;
  state.understandingId = null;
  state.followUpUsed = false;
  ensurePanel();
  placePanel();
  fillMain();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!panelEl || state.phase !== "card") return;
      panelEl.classList.remove("is-chip");
      panelEl.classList.add("is-card");
    });
  });
  await checkAuth();
  if (state.signedIn) await runUnderstand();
  else fillMain();
}

async function runUnderstand(isModeSwitch = false) {
  state.loading = true;
  state.error = null;
  if (!isModeSwitch) state.result = null;
  fillMain();

  const payload = {
    surface: "web",
    selectedText: state.selectedText,
    surroundingPassage: getSurroundingPassage(state.selectedText),
    pageUrl: location.href,
    pageTitle: document.title,
    mode: "fact-check",
    understandingId: isModeSwitch ? state.understandingId : null,
    priorAnswer: isModeSwitch ? state.result?.answer : null,
  };

  const res = await chrome.runtime.sendMessage({ type: "UNDERSTAND", payload });
  state.loading = false;
  if (!res?.ok) {
    if (res?.status === 401) {
      state.signedIn = false;
      state.error = "Sign in required";
    } else {
      state.error = res?.error || "Cannot support this yet";
    }
  } else {
    state.result = res.result;
    state.understandingId = res.result.understandingId;
  }
  fillMain();
}

async function runFollowUp(question) {
  state.loading = true;
  state.error = null;
  fillMain();

  const payload = {
    surface: "web",
    selectedText: state.selectedText,
    surroundingPassage: getSurroundingPassage(state.selectedText),
    pageUrl: location.href,
    pageTitle: document.title,
    mode: "fact-check",
    followUp: question,
    priorAnswer: state.result?.answer,
    understandingId: state.understandingId,
  };

  const res = await chrome.runtime.sendMessage({ type: "UNDERSTAND", payload });
  state.loading = false;
  state.followUpUsed = true;
  if (!res?.ok) {
    state.error = res?.error || "Couldn’t verify this yet";
  } else {
    state.result = res.result;
    state.understandingId = res.result.understandingId;
  }
  fillMain();
}

function showChipForSelection() {
  if (state.phase === "card") return;
  const sel = window.getSelection();
  const text = sel?.toString()?.trim() || "";
  if (!text || !qualifySelection(text)) return;
  const rect = getSelectionRect();
  if (!rect) return;
  state.selectedText = text;
  state.rect = rect;
  state.phase = "chip";
  render();
}

function onPointerUp() {
  setTimeout(() => {
    if (state.phase === "card") return;
    const sel = window.getSelection();
    const text = sel?.toString()?.trim() || "";
    if (!text || !qualifySelection(text)) {
      if (state.phase === "chip") dismissAll();
      return;
    }
    showChipForSelection();
  }, 10);
}

let selectionTimer = null;
function onSelectionChange() {
  if (state.phase === "card") return;
  if (selectionTimer) clearTimeout(selectionTimer);
  selectionTimer = setTimeout(showChipForSelection, 120);
}

function onScroll() {
  if (state.phase === "idle" || !panelEl) return;
  if (state.phase === "card") return;
  const rect = getSelectionRect();
  if (!rect) return;
  state.rect = rect;
  placePanel();
}

function onKeyDown(e) {
  if (e.key === "Escape") {
    if (state.phase === "card") dismissCard();
    else dismissAll();
  }
}

document.addEventListener("mouseup", onPointerUp);
document.addEventListener("keyup", onPointerUp);
document.addEventListener("selectionchange", onSelectionChange);
window.addEventListener("scroll", onScroll, true);
document.addEventListener("keydown", onKeyDown);

document.addEventListener("mousedown", (e) => {
  if (!hostEl || state.phase !== "card") return;
  const path = e.composedPath();
  if (path.includes(hostEl)) return;
  dismissCard();
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "CONTEXT_UNDERSTAND" && msg.selectedText) {
    const text = msg.selectedText.trim();
    if (!qualifySelection(text)) return;
    state.selectedText = text;
    state.rect =
      getSelectionRect() ||
      { top: 120, left: 0, width: 0, height: 20, bottom: 140, right: 0 };
    openCard();
  }
});
