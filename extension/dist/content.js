"use strict";
(() => {
  // src/shared.js
  var import_meta = {};
  var DEFAULT_API_BASE = typeof import_meta !== "undefined" && import_meta.env?.VITE_CICADUS_API_BASE ? import_meta.env.VITE_CICADUS_API_BASE : "http://localhost:3000";
  var APP_BASE = typeof import_meta !== "undefined" && import_meta.env?.VITE_CICADUS_APP_BASE ? import_meta.env.VITE_CICADUS_APP_BASE : DEFAULT_API_BASE;
  function qualifySelection(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return false;
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    return trimmed.length >= 40 || wordCount >= 8;
  }
  function getSurroundingPassage(selectedText, maxLen = 1e3) {
    const sel = window.getSelection();
    if (!sel?.rangeCount) return "";
    const range = sel.getRangeAt(0);
    let node = range.commonAncestorContainer;
    if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
    const block = node?.closest?.("p, article, section, div, li, td, blockquote, main") || node;
    const text = block?.innerText || "";
    const idx = text.indexOf(selectedText);
    if (idx === -1) return text.slice(0, maxLen);
    const start = Math.max(0, idx - 400);
    const end = Math.min(text.length, idx + selectedText.length + 400);
    return text.slice(start, end).slice(0, maxLen);
  }
  function escapeHtml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function citeChip(ref, sourceByIndex) {
    const n = String(ref).replace(/^L/i, "");
    const src = sourceByIndex.get(n);
    const label = escapeHtml(ref);
    if (src?.url) {
      return `<a class="cite" href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(src.title || "")}">[${label}]</a>`;
    }
    return `<span class="cite cite-soft">[${label}]</span>`;
  }
  function applyInline(raw, sourceByIndex) {
    let s = escapeHtml(String(raw || "").replace(/\\([*_`\[])/g, "$1"));
    const slots = [];
    const stash = (html) => {
      const i = slots.length;
      slots.push(html);
      return `\0${i}\0`;
    };
    s = s.replace(/\*\*([^*]+)\*\*/g, (_, inner) => stash(`<strong>${inner}</strong>`));
    s = s.replace(/__([^_]+)__/g, (_, inner) => stash(`<strong>${inner}</strong>`));
    s = s.replace(/\*([^*]+)\*/g, (_, inner) => stash(`<em>${inner}</em>`));
    s = s.replace(/(^|[\s(])_([^_]+)_/g, (_, pre, inner) => pre + stash(`<em>${inner}</em>`));
    s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)] || "");
    s = s.replace(
      /\[((?:L?\d+\s*,\s*)*L?\d+)\]/g,
      (_, group) => group.split(/\s*,\s*/).filter(Boolean).map((ref) => citeChip(ref, sourceByIndex)).join("")
    );
    return s;
  }
  function renderInlineMarkdown(text, sources = []) {
    const sourceByIndex = /* @__PURE__ */ new Map();
    (sources || []).forEach((s, i) => {
      if (s?.url) sourceByIndex.set(String(i + 1), s);
    });
    const inline = (raw) => applyInline(raw, sourceByIndex);
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const html = [];
    let listItems = [];
    const flushList = () => {
      if (!listItems.length) return;
      html.push(
        `<ul class="md-list">${listItems.map((li) => `<li>${inline(li)}</li>`).join("")}</ul>`
      );
      listItems = [];
    };
    for (const line of lines) {
      const bullet = line.match(/^\s*[-•]\s+(.+)$/) || line.match(/^\s*\*\s+(.+)$/);
      if (bullet) {
        listItems.push(bullet[1]);
        continue;
      }
      flushList();
      const trimmed = line.trim();
      if (!trimmed) {
        html.push('<div class="md-gap"></div>');
        continue;
      }
      html.push(`<p class="md-p">${inline(trimmed)}</p>`);
    }
    flushList();
    return html.join("") || `<p class="md-p">${inline(text)}</p>`;
  }

  // src/content.css
  var content_default = '/* Cicadus overlay \u2014 Grammarly-style interrupt, Cicadus color */\n\n:host {\n  all: initial;\n  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif;\n  -webkit-font-smoothing: antialiased;\n}\n\n.cicadus-root {\n  position: fixed;\n  z-index: 2147483646;\n  pointer-events: none;\n}\n\n.cicadus-root * {\n  box-sizing: border-box;\n}\n\n/* Chip: mark only \u2014 lives in the right rail */\n\n.panel {\n  pointer-events: auto;\n  position: fixed;\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n  width: 32px;\n  height: 32px;\n  border-radius: 980px;\n  background: #1B1B1B;\n  border: 1px solid rgba(255, 255, 255, 0.1);\n  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);\n  color: #ececec;\n  font-size: 13px;\n  font-weight: 400;\n  line-height: 1.45;\n  transform-origin: top right;\n  transition:\n    width 0.28s cubic-bezier(0.4, 0, 0.2, 1),\n    height 0.28s cubic-bezier(0.4, 0, 0.2, 1),\n    border-radius 0.28s cubic-bezier(0.4, 0, 0.2, 1);\n}\n\n.panel.is-chip {\n  cursor: pointer;\n}\n\n.panel.is-chip:hover {\n  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.36);\n}\n\n.panel.is-card {\n  width: min(520px, calc(100vw - 32px));\n  height: min(280px, 52vh);\n  border-radius: 12px;\n  cursor: default;\n}\n\n.panel.is-chip .card-close {\n  position: absolute;\n  width: 0;\n  height: 0;\n  min-width: 0;\n  padding: 0;\n  margin: 0;\n  overflow: hidden;\n  opacity: 0;\n  pointer-events: none;\n  border: none;\n}\n\n.panel.is-chip .card-main {\n  position: absolute;\n  visibility: hidden;\n  height: 0;\n  overflow: hidden;\n  flex: none;\n  opacity: 0;\n  pointer-events: none;\n}\n\n.panel.is-card .card-main {\n  opacity: 1;\n  transition: opacity 0.18s ease 0.1s;\n}\n\n.panel.is-chip .card-header {\n  width: 100%;\n  height: 100%;\n  min-height: 0;\n  padding: 0;\n  margin: 0;\n  justify-content: center;\n  align-items: center;\n  cursor: pointer;\n}\n\n.panel.is-chip .card-brand {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  width: 22px;\n  height: 22px;\n}\n\n.panel.is-chip .card-brand-logo {\n  width: 22px;\n  height: 22px;\n  border-radius: 6px;\n  object-fit: cover;\n  display: block;\n}\n\n.card-header {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  padding: 8px 6px 0 12px;\n  min-height: 32px;\n  flex-shrink: 0;\n  cursor: grab;\n}\n\n.panel.is-dragging {\n  transition: none;\n  user-select: none;\n}\n\n.panel.is-dragging .card-header {\n  cursor: grabbing;\n}\n\n.card-brand {\n  display: flex;\n  align-items: center;\n  order: 2;\n}\n\n.card-brand-logo {\n  width: 18px;\n  height: 18px;\n  border-radius: 4px;\n  object-fit: cover;\n}\n\n.card-close {\n  order: 1;\n  background: transparent;\n  border: none;\n  color: rgba(255, 255, 255, 0.35);\n  cursor: pointer;\n  width: 28px;\n  height: 28px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  font-size: 18px;\n  line-height: 1;\n  border-radius: 980px;\n  transition: color 0.15s ease, background 0.15s ease;\n}\n\n.card-close:hover {\n  color: #ececec;\n  background: rgba(255, 255, 255, 0.06);\n}\n\n.quote {\n  margin: 2px 16px 0;\n  font-size: 12px;\n  line-height: 1.4;\n  color: rgba(255, 255, 255, 0.45);\n  display: -webkit-box;\n  -webkit-line-clamp: 2;\n  -webkit-box-orient: vertical;\n  overflow: hidden;\n}\n\n.verdict-row {\n  display: flex;\n  align-items: baseline;\n  gap: 8px;\n  margin-bottom: 8px;\n  min-width: 0;\n}\n\n.card-context {\n  margin: 0;\n  font-size: 11px;\n  line-height: 1.35;\n  color: rgba(255, 255, 255, 0.38);\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.library-badge {\n  margin: 6px 16px 0;\n  font-size: 11px;\n  line-height: 1.35;\n  color: rgba(255, 255, 255, 0.4);\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.card-body {\n  padding: 8px 16px 4px;\n  overflow-y: auto;\n  flex: 1;\n  min-height: 0;\n}\n\n.answer {\n  color: #ececec;\n  font-size: 13px;\n  line-height: 1.5;\n  font-weight: 400;\n}\n\n.md {\n  color: #ececec;\n}\n\n.md-p {\n  margin: 0 0 6px;\n  font-size: 13px;\n  line-height: 1.45;\n  color: rgba(236, 236, 236, 0.92);\n}\n\n.md-p:last-child {\n  margin-bottom: 0;\n}\n\n.md-gap {\n  height: 6px;\n}\n\n.md-list {\n  margin: 0 0 8px;\n  padding-left: 16px;\n}\n\n.md-list li {\n  margin-bottom: 4px;\n  font-size: 13px;\n  line-height: 1.4;\n  color: rgba(236, 236, 236, 0.9);\n}\n\n.card-main {\n  display: flex;\n  flex-direction: column;\n  flex: 1;\n  min-height: 0;\n  overflow: hidden;\n}\n\n.panel-body strong,\n.card-main strong {\n  font-weight: 600;\n  color: #f2f2f2;\n}\n\n.panel-body em,\n.card-main em {\n  font-style: italic;\n}\n\n.cite {\n  display: inline;\n  color: #B7FF77;\n  text-decoration: none;\n  font-size: 11px;\n  font-weight: 500;\n  margin: 0 1px;\n}\n\n.cite:hover {\n  text-decoration: underline;\n}\n\n.cite-soft {\n  color: rgba(183, 255, 119, 0.7);\n}\n\n.verdict {\n  display: inline-flex;\n  align-items: center;\n  margin: 0;\n  padding: 0;\n  flex-shrink: 0;\n  font-size: 13px;\n  font-weight: 600;\n  letter-spacing: -0.01em;\n  background: none;\n}\n\n.verdict-supported { color: #B7FF77; }\n.verdict-contested { color: #EAB308; }\n.verdict-unsupported { color: #EF4444; }\n.verdict-unclear { color: rgba(255, 255, 255, 0.5); }\n\n.loading {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  min-height: 28px;\n  color: rgba(255, 255, 255, 0.5);\n  font-size: 12px;\n}\n\n.loading-dots span {\n  display: inline-block;\n  width: 4px;\n  height: 4px;\n  margin-right: 3px;\n  border-radius: 50%;\n  background: #B7FF77;\n  animation: bounce 1s infinite;\n}\n\n.loading-dots span:nth-child(2) { animation-delay: 0.15s; }\n.loading-dots span:nth-child(3) { animation-delay: 0.3s; }\n\n@keyframes bounce {\n  0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }\n  40% { transform: translateY(-3px); opacity: 1; }\n}\n\n@keyframes fadeUp {\n  from { opacity: 0; transform: translateY(6px); }\n  to { opacity: 1; transform: translateY(0); }\n}\n\n.error {\n  color: rgba(255, 255, 255, 0.65);\n  font-size: 13px;\n  line-height: 1.45;\n}\n\n.sources {\n  margin-top: 10px;\n  padding-top: 8px;\n  border-top: 1px solid rgba(255, 255, 255, 0.06);\n}\n\n.sources-head {\n  font-size: 11px;\n  font-weight: 500;\n  color: rgba(255, 255, 255, 0.4);\n  margin-bottom: 6px;\n}\n\n.sources-list {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.source-row {\n  display: flex;\n  align-items: baseline;\n  gap: 8px;\n  min-width: 0;\n  text-decoration: none;\n  color: inherit;\n}\n\n.source-row:hover .source-title {\n  color: #B7FF77;\n}\n\n.source-num {\n  flex-shrink: 0;\n  width: 14px;\n  font-size: 11px;\n  font-weight: 500;\n  color: #B7FF77;\n}\n\n.source-title {\n  flex: 1;\n  min-width: 0;\n  font-size: 12px;\n  line-height: 1.35;\n  color: rgba(236, 236, 236, 0.88);\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.source-host {\n  flex-shrink: 0;\n  max-width: 28%;\n  font-size: 11px;\n  color: rgba(255, 255, 255, 0.35);\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.sources-toggle {\n  margin-top: 4px;\n  min-height: 22px;\n  padding: 0;\n  border: none;\n  background: none;\n  cursor: pointer;\n  font-family: inherit;\n  font-size: 11px;\n  font-weight: 500;\n  color: rgba(255, 255, 255, 0.4);\n}\n\n.sources-toggle:hover {\n  color: #B7FF77;\n}\n\n.card-bottom {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  padding: 6px 16px 10px;\n}\n\n.follow-up {\n  flex: 1;\n  min-width: 0;\n  padding: 0;\n}\n\n.follow-up input {\n  width: 100%;\n  min-height: 32px;\n  padding: 6px 10px;\n  border-radius: 8px;\n  border: 1px solid rgba(255, 255, 255, 0.08);\n  background: transparent;\n  color: #ececec;\n  font-family: inherit;\n  font-size: 13px;\n  outline: none;\n}\n\n.follow-up input::placeholder {\n  color: rgba(255, 255, 255, 0.28);\n}\n\n.follow-up input:focus {\n  border-color: rgba(183, 255, 119, 0.3);\n}\n\n.follow-up input:disabled {\n  opacity: 0.4;\n}\n\n.card-footer {\n  padding: 0;\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  flex-shrink: 0;\n}\n\n.saved-label {\n  font-size: 11px;\n  line-height: 1.4;\n  color: rgba(255, 255, 255, 0.35);\n}\n\n.open-link {\n  font-size: 12px;\n  font-weight: 500;\n  color: rgba(255, 255, 255, 0.45);\n  text-decoration: none;\n}\n\n.open-link:hover {\n  color: #B7FF77;\n}\n\n.sign-in-prompt {\n  padding: 16px 16px 20px;\n}\n\n.sign-in-prompt p {\n  margin: 0;\n  font-size: 13px;\n  line-height: 1.45;\n  color: rgba(255, 255, 255, 0.6);\n}\n\n.sign-in-btn {\n  margin-top: 12px;\n  min-height: 32px;\n  padding: 6px 14px;\n  border-radius: 8px;\n  background: #B7FF77;\n  color: #050505;\n  border: none;\n  font-family: inherit;\n  font-weight: 500;\n  font-size: 13px;\n  cursor: pointer;\n}\n\n.sign-in-btn:hover {\n  background: #9BE62A;\n}\n';

  // src/content.js
  var HOST_ID = "cicadus-inline-understand-host";
  var LOGO_URL = chrome.runtime.getURL("icons/cicadus-logo.png");
  var CARD_H = 280;
  var CHIP = 32;
  var GAP = 8;
  var MORPH_MS = 280;
  function logoImg(className) {
    const img = document.createElement("img");
    img.className = className;
    img.src = LOGO_URL;
    img.alt = "Cicadus";
    img.draggable = false;
    return img;
  }
  var hostEl = null;
  var shadow = null;
  var rootEl = null;
  var panelEl = null;
  var morphTimer = null;
  var state = {
    phase: "idle",
    // idle | chip | card
    selectedText: "",
    rect: null,
    mode: "fact-check",
    loading: false,
    error: null,
    result: null,
    understandingId: null,
    followUpUsed: false,
    signedIn: false,
    drag: null
  };
  function ensureHost() {
    if (hostEl) return;
    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    document.documentElement.appendChild(hostEl);
    shadow = hostEl.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = content_default;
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
          height: bottom - top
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
    closeBtn.textContent = "\xD7";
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
      unclear: "Unclear"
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
      unclear: "Checked against"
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
      libBadge.textContent = `In library \xB7 ${state.result.matchedPaper.title}`;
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
      input.placeholder = state.followUpUsed ? "Follow-up used" : "Ask about this claim\u2026";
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
      priorAnswer: isModeSwitch ? state.result?.answer : null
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
      understandingId: state.understandingId
    };
    const res = await chrome.runtime.sendMessage({ type: "UNDERSTAND", payload });
    state.loading = false;
    state.followUpUsed = true;
    if (!res?.ok) {
      state.error = res?.error || "Couldn\u2019t verify this yet";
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
  var selectionTimer = null;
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
      state.rect = getSelectionRect() || { top: 120, left: 0, width: 0, height: 20, bottom: 140, right: 0 };
      openCard();
    }
  });
})();
