// ==UserScript==
// @name         MDReader+
// @namespace    local.mdex.reader
// @version      0.1.1-alpha
// @author       PS2Comrade
// @description  (maybe) a better reader for MangaDex
// @match        *://mangadex.org/*
// @grant        GM_xmlhttpRequest
// @connect      api.mangadex.org
// @connect      *
// @run-at       document-start
// @license      Apache-2.0
// ==/UserScript==

(() => {
    'use strict';

    const API_BASE = 'https://api.mangadex.org';
    const PREFS_KEY = 'mdreader_plus_prefs_v1';
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const AT_HOME_TTL_MS = 12 * 60 * 1000;

    const defaultPrefs = {
        mode: 'paged',     // 'paged' | 'strip'
        spread: false,     // 2-page spread (paged mode only)
        fit: 'height',     // 'height' | 'width' | 'original'
        rtl: false,        // false = LTR, true = RTL
        zoom: 1            // 0.5x to 3.0x
    };

    const PREFS = Object.assign({}, defaultPrefs, (() => {
        try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); }
        catch { return {}; }
    })());

    function savePrefs() {
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(PREFS)); } catch {}
    }

    const STATE = {
        activeChapterId: null,
        mangaId: null,
        chapterNum: null,
        lang: 'en',
        prevChapterId: null,
        nextChapterId: null,
        pages: [],
        pageFiles: [],
        chapterHash: null,
        atHomeFetchedAt: 0,
        atHomeRefreshPromise: null,
        dims: new Map(),           // page index -> { w, h }
        imgPool: new Map(),        // page index -> decoded <img> element
        blobUrls: new Set(),       // fallback object URLs to revoke on cleanup
        preloadAbort: false,
        feedCache: new Map(),
        nextChapterPrefetch: null,
        markedReadSet: new Set(),
        currentPage: 0,
        lastRenderedPage: -1,
        hudTimer: null,
        helpOpen: false,
        scrubbing: false
    };

    const CSS = `
        html.clean-md-lock, html.clean-md-lock body {
            overflow: hidden !important;
            background: #232325 !important;
        }
        #clean-md-root {
            position: fixed !important;
            inset: 0 !important;
            z-index: 2147483640 !important;
            background: #232325 !important;
            color: #e4e4e7 !important;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important;
            overflow-y: auto !important;
            overflow-x: auto !important;
            overscroll-behavior: contain !important;
            outline: none !important;
        }

        /* preload bar along the top */
        #clean-md-progress {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            height: 2px !important;
            width: 0%;
            background: #ff6740 !important;
            z-index: 2147483647 !important;
            opacity: 0.9;
            transition: width 200ms ease, opacity 300ms ease !important;
            pointer-events: none !important;
        }

        /* main reader stage */
        #clean-md-stage {
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            min-height: 100vh !important;
            padding: 16px 0 64px !important;
            gap: 6px !important;
            transform-origin: top center !important;
        }
        #clean-md-stage.paged-mode {
            position: relative !important;
            flex-direction: row !important;
            justify-content: center !important;
            align-items: center !important;
            padding: 0 !important;
            min-height: 100vh !important;
            width: max-content !important;
            min-width: 100% !important;
            overflow: hidden !important;
        }
        #clean-md-stage.paged-mode.fit-height:not(.zoomed) {
            height: 100vh !important;
        }
        #clean-md-stage.paged-mode.fit-height.zoomed,
        #clean-md-stage.paged-mode.fit-width,
        #clean-md-stage.paged-mode.fit-original {
            align-items: flex-start !important;
            height: auto !important;
            overflow: visible !important;
        }

        /* dual-layer slide wrapper so outgoing & incoming pages animate together */
        .clean-md-slide {
            display: flex !important;
            flex-direction: row !important;
            justify-content: center !important;
            align-items: center !important;
            gap: 2px !important;
            will-change: transform, opacity;
        }
        .clean-md-slide.rtl {
            flex-direction: row-reverse !important;
        }
        .clean-md-slide.outgoing {
            position: fixed !important;
            inset: 0 !important;
            pointer-events: none !important;
            z-index: 1 !important;
        }
        .clean-md-slide.incoming {
            position: relative !important;
            z-index: 2 !important;
        }

        @keyframes cmdSlideInNext {
            from { opacity: 0; transform: translate3d(44px, 0, 0) scale(0.985); }
            to   { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
        }
        @keyframes cmdSlideOutNext {
            from { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
            to   { opacity: 0; transform: translate3d(-44px, 0, 0) scale(0.985); }
        }
        @keyframes cmdSlideInPrev {
            from { opacity: 0; transform: translate3d(-44px, 0, 0) scale(0.985); }
            to   { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
        }
        @keyframes cmdSlideOutPrev {
            from { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
            to   { opacity: 0; transform: translate3d(44px, 0, 0) scale(0.985); }
        }

        .anim-in-next  { animation: cmdSlideInNext 240ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .anim-out-next { animation: cmdSlideOutNext 220ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .anim-in-prev  { animation: cmdSlideInPrev 240ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .anim-out-prev { animation: cmdSlideOutPrev 220ms cubic-bezier(0.22, 1, 0.36, 1) both; }

        /* manga page images */
        .clean-md-page {
            display: block !important;
            user-select: none !important;
            -webkit-user-drag: none !important;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.45) !important;
        }
        .clean-md-page.strip-fade {
            opacity: 0;
            transform: translate3d(0, 10px, 0);
            transition: opacity 220ms ease-out, transform 220ms ease-out;
        }
        .clean-md-page.strip-fade.loaded {
            opacity: 1 !important;
            transform: translate3d(0, 0, 0) !important;
        }

        /* strip mode fit rules */
        #clean-md-stage:not(.paged-mode).fit-width .clean-md-page {
            width: calc(min(94vw, 920px) * var(--cmd-zoom, 1)) !important;
            height: auto !important;
        }
        #clean-md-stage:not(.paged-mode).fit-height .clean-md-page {
            height: calc(96vh * var(--cmd-zoom, 1)) !important;
            width: auto !important;
            max-width: none !important;
        }
        #clean-md-stage:not(.paged-mode).fit-original .clean-md-page[data-nat-w] {
            width: calc(var(--cmd-nat-w) * var(--cmd-zoom, 1)) !important;
            height: auto !important;
        }
        #clean-md-stage:not(.paged-mode).fit-original .clean-md-page:not([data-nat-w]) {
            width: auto !important;
            height: auto !important;
            transform: scale(var(--cmd-zoom, 1)) !important;
            transform-origin: top center !important;
        }

        /* single-page mode fit rules */
        #clean-md-stage.paged-mode.fit-height .clean-md-slide:not(.is-pair) .clean-md-page {
            max-height: calc(100vh * var(--cmd-zoom, 1)) !important;
            max-width: calc(100vw * var(--cmd-zoom, 1)) !important;
            width: auto !important;
            height: auto !important;
            object-fit: contain !important;
        }
        #clean-md-stage.paged-mode.fit-width .clean-md-slide:not(.is-pair) .clean-md-page {
            width: calc(min(94vw, 1040px) * var(--cmd-zoom, 1)) !important;
            height: auto !important;
            max-height: none !important;
        }
        #clean-md-stage.paged-mode.fit-original .clean-md-slide:not(.is-pair) .clean-md-page[data-nat-w] {
            width: calc(var(--cmd-nat-w) * var(--cmd-zoom, 1)) !important;
            height: auto !important;
            max-width: none !important;
            max-height: none !important;
        }
        #clean-md-stage.paged-mode.fit-original .clean-md-slide:not(.is-pair) .clean-md-page:not([data-nat-w]) {
            width: auto !important;
            height: auto !important;
            max-width: none !important;
            max-height: none !important;
            transform: scale(var(--cmd-zoom, 1)) !important;
            transform-origin: top center !important;
        }

        /* 2-page spread sizing */
        #clean-md-stage.paged-mode .clean-md-slide.is-pair .clean-md-page {
            max-width: calc(49.5vw * var(--cmd-zoom, 1)) !important;
            max-height: calc(100vh * var(--cmd-zoom, 1)) !important;
            width: auto !important;
            height: auto !important;
            object-fit: contain !important;
        }

        /* floating HUD chrome */
        .cmd-chrome {
            opacity: 0.35;
            transition: opacity 180ms ease;
        }
        #clean-md-root.hud-active .cmd-chrome,
        .cmd-chrome:hover,
        .cmd-chrome:focus-within {
            opacity: 1 !important;
        }

        /* top-right chapter pill */
        #cmd-top-pill {
            position: fixed !important;
            top: 14px !important;
            right: 16px !important;
            z-index: 2147483647 !important;
            background: rgba(30, 30, 33, 0.92) !important;
            backdrop-filter: blur(10px) !important;
            border: 1px solid rgba(255, 255, 255, 0.08) !important;
            border-radius: 6px !important;
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45) !important;
            display: flex !important;
            align-items: center !important;
            padding: 4px 6px !important;
            gap: 8px !important;
            font-size: 11.5px !important;
            color: #d4d4d8 !important;
        }
        .cmd-nav-arrow {
            background: transparent !important;
            border: none !important;
            color: #a1a1aa !important;
            cursor: pointer !important;
            padding: 3px 6px !important;
            border-radius: 4px !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
        }
        .cmd-nav-arrow:hover:not(:disabled) {
            color: #ffffff !important;
            background: rgba(255, 255, 255, 0.08) !important;
        }
        .cmd-nav-arrow:disabled {
            opacity: 0.25 !important;
            cursor: not-allowed !important;
        }
        #cmd-ch-label {
            font-variant-numeric: tabular-nums !important;
            letter-spacing: 0.02em !important;
            padding: 0 4px !important;
            white-space: nowrap !important;
        }
        .cmd-ext-link {
            color: #ff6740 !important;
            text-decoration: underline !important;
            font-weight: 600 !important;
        }
        .cmd-ext-link:hover {
            color: #ff8a6b !important;
        }

        /* right-side icon dock */
        #cmd-side-dock {
            position: fixed !important;
            top: 56px !important;
            right: 16px !important;
            z-index: 2147483647 !important;
            background: rgba(30, 30, 33, 0.92) !important;
            backdrop-filter: blur(10px) !important;
            border: 1px solid rgba(255, 255, 255, 0.08) !important;
            border-radius: 6px !important;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5) !important;
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            padding: 6px 4px !important;
            gap: 4px !important;
        }
        .cmd-dock-btn {
            width: 30px !important;
            height: 30px !important;
            background: transparent !important;
            border: none !important;
            border-radius: 5px !important;
            color: #a1a1aa !important;
            cursor: pointer !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            position: relative !important;
            transition: background 120ms ease, color 120ms ease !important;
        }
        .cmd-dock-btn:hover {
            background: rgba(255, 255, 255, 0.09) !important;
            color: #f4f4f5 !important;
        }
        .cmd-dock-btn.active {
            background: rgba(255, 255, 255, 0.14) !important;
            color: #ffffff !important;
        }
        .cmd-dock-sep {
            width: 18px !important;
            height: 1px !important;
            background: rgba(255, 255, 255, 0.08) !important;
            margin: 2px 0 !important;
        }

        /* bottom-right zoom pill */
        #cmd-zoom-pill {
            position: fixed !important;
            bottom: 22px !important;
            right: 16px !important;
            z-index: 2147483647 !important;
            background: rgba(30, 30, 33, 0.92) !important;
            backdrop-filter: blur(10px) !important;
            border: 1px solid rgba(255, 255, 255, 0.08) !important;
            border-radius: 6px !important;
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45) !important;
            display: flex !important;
            align-items: center !important;
            padding: 4px 6px !important;
            gap: 8px !important;
            font-size: 11.5px !important;
            color: #d4d4d8 !important;
        }
        #cmd-zoom-val {
            min-width: 32px !important;
            text-align: center !important;
            font-variant-numeric: tabular-nums !important;
            cursor: pointer !important;
        }

        /* bottom scrubbable progress bar */
        #cmd-read-bar-wrap {
            position: fixed !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            height: 16px !important;
            z-index: 2147483647 !important;
            display: block !important;
            cursor: pointer !important;
            opacity: 0.78;
            transition: opacity 160ms ease !important;
        }
        #clean-md-root.hud-active #cmd-read-bar-wrap,
        #cmd-read-bar-wrap:hover {
            opacity: 1 !important;
        }
        #cmd-read-bar-track {
            position: absolute !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            height: 4px !important;
            background: rgba(255, 255, 255, 0.16) !important;
            overflow: hidden !important;
            transition: height 140ms cubic-bezier(0.22, 1, 0.36, 1) !important;
        }
        #cmd-read-bar-wrap:hover #cmd-read-bar-track {
            height: 8px !important;
        }
        #cmd-read-bar-fill {
            position: absolute !important;
            top: 0 !important;
            bottom: 0 !important;
            left: 0;
            right: auto;
            width: 0%;
            background: #ff6740 !important;
            transition: width 180ms cubic-bezier(0.22, 1, 0.36, 1) !important;
        }
        #cmd-read-bar-wrap.rtl #cmd-read-bar-fill {
            left: auto !important;
            right: 0 !important;
        }
        #cmd-read-ticks {
            position: absolute !important;
            inset: 0 !important;
            display: flex !important;
            pointer-events: none !important;
        }
        .cmd-read-tick {
            flex: 1 1 0% !important;
            border-right: 1px solid rgba(35, 35, 37, 0.65) !important;
        }
        .cmd-read-tick:last-child {
            border-right: none !important;
        }
        #cmd-read-tooltip {
            position: fixed !important;
            bottom: 16px !important;
            transform: translateX(-50%) !important;
            background: rgba(24, 24, 27, 0.96) !important;
            border: 1px solid rgba(255, 255, 255, 0.14) !important;
            color: #f4f4f5 !important;
            padding: 3px 8px !important;
            border-radius: 5px !important;
            font-size: 11px !important;
            pointer-events: none !important;
            opacity: 0;
            transition: opacity 100ms ease !important;
            white-space: nowrap !important;
            z-index: 2147483647 !important;
        }
        #cmd-read-bar-wrap:hover #cmd-read-tooltip {
            opacity: 1 !important;
        }

        /* shortcuts & about popover */
        #cmd-help-card {
            position: fixed !important;
            top: 56px !important;
            right: 62px !important;
            z-index: 2147483647 !important;
            background: rgba(26, 26, 29, 0.96) !important;
            backdrop-filter: blur(14px) !important;
            border: 1px solid rgba(255, 255, 255, 0.1) !important;
            border-radius: 8px !important;
            padding: 12px 14px !important;
            font-size: 11.5px !important;
            color: #d4d4d8 !important;
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.6) !important;
            display: none !important;
            flex-direction: column !important;
            gap: 6px !important;
            min-width: 224px !important;
        }
        #cmd-help-card.open {
            display: flex !important;
        }
        .cmd-brand-header {
            display: flex !important;
            justify-content: space-between !important;
            align-items: baseline !important;
            padding-bottom: 6px !important;
            margin-bottom: 2px !important;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
        }
        .cmd-brand-title {
            color: #ffffff !important;
            font-weight: 700 !important;
            font-size: 12.5px !important;
        }
        .cmd-brand-ver {
            color: #a1a1aa !important;
            font-size: 10.5px !important;
        }
        .cmd-help-row {
            display: flex !important;
            justify-content: space-between !important;
            gap: 16px !important;
            color: #a1a1aa !important;
        }
        .cmd-help-key {
            color: #f4f4f5 !important;
            background: rgba(255, 255, 255, 0.08) !important;
            padding: 1px 6px !important;
            border-radius: 4px !important;
        }
        .cmd-credit-footer {
            margin-top: 4px !important;
            padding-top: 6px !important;
            border-top: 1px solid rgba(255, 255, 255, 0.08) !important;
            font-size: 10.5px !important;
            color: #71717a !important;
            text-align: center !important;
        }
    `;

    function injectStyles() {
        if (document.getElementById('clean-md-style')) return;
        const style = document.createElement('style');
        style.id = 'clean-md-style';
        style.textContent = CSS;
        (document.head || document.documentElement).appendChild(style);
    }

    // builds inline SVG icons via DOM methods so MangaDex CSP never complains
    function makeIcon(paths, viewBox = '0 0 24 24') {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', viewBox);
        svg.setAttribute('width', '15');
        svg.setAttribute('height', '15');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        for (const d of paths) {
            const p = document.createElementNS(SVG_NS, 'path');
            p.setAttribute('d', d);
            svg.appendChild(p);
        }
        return svg;
    }

    function updatePreloadBar() {
        const bar = document.getElementById('clean-md-progress');
        if (!bar || STATE.pages.length === 0) return;
        let ready = 0;
        for (const img of STATE.imgPool.values()) {
            if (img.complete && img.naturalWidth > 0) ready++;
        }
        const pct = Math.min(100, Math.round((ready / STATE.pages.length) * 100));
        bar.style.setProperty('width', `${pct}%`, 'important');
        bar.style.setProperty('opacity', pct >= 100 ? '0' : '0.9', 'important');
    }

    function rebuildReadTicks() {
        const ticks = document.getElementById('cmd-read-ticks');
        if (!ticks) return;
        ticks.replaceChildren();
        const count = STATE.pages.length;
        if (count <= 1 || count > 80) return;
        for (let i = 0; i < count; i++) {
            const t = document.createElement('div');
            t.className = 'cmd-read-tick';
            ticks.appendChild(t);
        }
    }

    function updateReadProgressBar() {
        const wrap = document.getElementById('cmd-read-bar-wrap');
        const fill = document.getElementById('cmd-read-bar-fill');
        if (!wrap || !fill) return;
        wrap.classList.toggle('rtl', PREFS.rtl);
        if (STATE.pages.length === 0) {
            fill.style.setProperty('width', '0%', 'important');
            return;
        }
        const coveredIdx = canPairAt(STATE.currentPage) ? STATE.currentPage + 1 : STATE.currentPage;
        const pct = Math.min(100, Math.max(0, ((coveredIdx + 1) / STATE.pages.length) * 100));
        fill.style.setProperty('width', `${pct}%`, 'important');
    }

    function jumpToPage(targetIdx) {
        if (STATE.pages.length === 0) return;
        let clamped = Math.max(0, Math.min(STATE.pages.length - 1, targetIdx));
        if (PREFS.mode === 'paged') {
            // keep spread pairs aligned on odd indexes after the cover page
            if (PREFS.spread && clamped > 1 && clamped % 2 === 0 && canPairAt(clamped - 1)) {
                clamped -= 1;
            }
            const dir = clamped > STATE.currentPage ? 1 : (clamped < STATE.currentPage ? -1 : 0);
            STATE.currentPage = clamped;
            renderPagedSlot(dir);
        } else {
            STATE.currentPage = clamped;
            const imgs = document.querySelectorAll('.clean-md-page');
            if (imgs[clamped]) {
                imgs[clamped].scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
            onPageProgress(clamped);
            updateChrome();
        }
    }

    function gmApiRequest(method, url, bodyObj = null, bearerToken = null) {
        return new Promise((resolve, reject) => {
            const headers = {
                'Accept': 'application/json',
                'User-Agent': 'MDReader+/0.1.1-alpha (Userscript)'
            };
            if (bodyObj) headers['Content-Type'] = 'application/json';
            if (bearerToken) headers['Authorization'] = `Bearer ${bearerToken}`;

            GM_xmlhttpRequest({
                method,
                url,
                anonymous: true,
                headers,
                data: bodyObj ? JSON.stringify(bodyObj) : undefined,
                timeout: 10000,
                onload: res => {
                    if (res.status >= 200 && res.status < 300) {
                        if (!res.responseText) return resolve(null);
                        try { resolve(JSON.parse(res.responseText)); }
                        catch { resolve(null); }
                    } else {
                        reject(new Error(`API HTTP ${res.status}`));
                    }
                },
                onerror: () => reject(new Error('API Network/Blocked')),
                ontimeout: () => reject(new Error('API Timeout'))
            });
        });
    }

    const gmApiGet = (url) => gmApiRequest('GET', url);

    function fetchBlobFallback(url) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url,
                anonymous: true,
                responseType: 'blob',
                timeout: 15000,
                onload: res => {
                    if (res.status >= 200 && res.status < 300 && res.response) {
                        const objUrl = URL.createObjectURL(res.response);
                        STATE.blobUrls.add(objUrl);
                        resolve(objUrl);
                    } else {
                        reject(new Error(`Image HTTP ${res.status}`));
                    }
                },
                onerror: () => reject(new Error('Image Blocked')),
                ontimeout: () => reject(new Error('Image Timeout'))
            });
        });
    }

    // refresh MangaDex@Home baseUrl when temporary tokens exceed ~12 min
    async function refreshAtHomeBaseUrl(chapterId) {
        if (!chapterId || STATE.activeChapterId !== chapterId) return false;
        if (STATE.atHomeRefreshPromise) return STATE.atHomeRefreshPromise;

        STATE.atHomeRefreshPromise = (async () => {
            try {
                const atHomeRes = await gmApiGet(`${API_BASE}/at-home/server/${chapterId}`);
                if (STATE.activeChapterId !== chapterId || !atHomeRes?.chapter?.data?.length) return false;

                const { baseUrl, chapter } = atHomeRes;
                STATE.chapterHash = chapter.hash;
                STATE.pageFiles = chapter.data;
                STATE.atHomeFetchedAt = Date.now();
                STATE.pages = chapter.data.map(file => `${baseUrl}/data/${chapter.hash}/${file}`);

                // rewrite src on any pool images that haven't finished loading yet
                for (const [idx, img] of STATE.imgPool.entries()) {
                    if ((!img.complete || img.naturalWidth === 0) && STATE.pages[idx]) {
                        img.dataset.retriedToken = '1';
                        img.src = STATE.pages[idx];
                    }
                }
                return true;
            } catch (_) {
                return false;
            } finally {
                STATE.atHomeRefreshPromise = null;
            }
        })();

        return STATE.atHomeRefreshPromise;
    }

    // grab the logged-in OIDC access token if the user has an active session
    function getMangaDexAuthToken() {
        const stores = [window.localStorage, window.sessionStorage];
        for (const store of stores) {
            if (!store) continue;
            try {
                for (let i = 0; i < store.length; i++) {
                    const key = store.key(i);
                    if (!key) continue;
                    if (key.startsWith('oidc.user:') || key.includes('auth') || key.includes('token')) {
                        const raw = store.getItem(key);
                        if (!raw || !raw.includes('access_token')) continue;
                        const parsed = JSON.parse(raw);
                        if (parsed && typeof parsed.access_token === 'string' && parsed.access_token.length > 20) {
                            return parsed.access_token;
                        }
                    }
                }
            } catch (_) {}
        }
        return null;
    }

    async function markChapterAsRead(mangaId, chapterId) {
        if (!mangaId || !chapterId || STATE.markedReadSet.has(chapterId)) return;
        const token = getMangaDexAuthToken();
        if (!token) return;

        STATE.markedReadSet.add(chapterId);
        try {
            await gmApiRequest(
                'POST',
                `${API_BASE}/manga/${mangaId}/read`,
                { chapterIdsRead: [chapterId] },
                token
            );
            updateChrome();
        } catch (_) {
            STATE.markedReadSet.delete(chapterId);
        }
    }

    function onPageProgress(pageIdx) {
        if (!STATE.activeChapterId || STATE.pages.length === 0) return;
        // mark chapter read once user gets ~75% through
        const threshold = Math.max(0, Math.floor(STATE.pages.length * 0.75) - 1);
        if (pageIdx >= threshold && STATE.mangaId) {
            markChapterAsRead(STATE.mangaId, STATE.activeChapterId);
        }
        // start fetching next chapter around halfway through
        if (STATE.nextChapterId && pageIdx >= Math.floor(STATE.pages.length * 0.45)) {
            prefetchNextChapter(STATE.nextChapterId);
        }
    }

    // keeps pre-decoded <img> nodes cached in memory so page flips don't re-decode
    function getOrCreatePageImg(idx, onReady = null) {
        const tokenExpired = STATE.atHomeFetchedAt > 0 && (Date.now() - STATE.atHomeFetchedAt > AT_HOME_TTL_MS);
        if (tokenExpired && STATE.activeChapterId) {
            refreshAtHomeBaseUrl(STATE.activeChapterId);
        }

        if (STATE.imgPool.has(idx)) {
            const existing = STATE.imgPool.get(idx);
            if (onReady && existing.complete && existing.naturalWidth > 0) {
                queueMicrotask(onReady);
            } else if (onReady) {
                existing.addEventListener('load', onReady, { once: true });
            }
            return existing;
        }

        const img = document.createElement('img');
        img.className = 'clean-md-page';
        img.dataset.idx = idx;
        img.decoding = 'async';
        img.fetchPriority = Math.abs(idx - STATE.currentPage) <= 3 ? 'high' : 'low';
        let triedTokenRefresh = false;
        let triedBlobFallback = false;

        const markReady = () => {
            img.style.minHeight = '0';
            if (img.naturalWidth && img.naturalHeight) {
                STATE.dims.set(idx, { w: img.naturalWidth, h: img.naturalHeight });
                img.dataset.natW = '1';
                img.style.setProperty('--cmd-nat-w', `${img.naturalWidth}px`);
            }
            img.classList.add('loaded');
            updatePreloadBar();
            if (onReady) onReady();
        };

        img.onload = () => {
            if (img.decode) img.decode().then(markReady).catch(markReady);
            else markReady();
        };
        img.onerror = async () => {
            if (!triedTokenRefresh && STATE.atHomeFetchedAt > 0 && (Date.now() - STATE.atHomeFetchedAt > AT_HOME_TTL_MS)) {
                triedTokenRefresh = true;
                const refreshed = await refreshAtHomeBaseUrl(STATE.activeChapterId);
                if (refreshed && STATE.pages[idx]) {
                    img.src = STATE.pages[idx];
                    return;
                }
            }
            if (!triedBlobFallback) {
                triedBlobFallback = true;
                try {
                    img.src = await fetchBlobFallback(STATE.pages[idx]);
                    return;
                } catch (_) {}
            }
            img.style.minHeight = '120px';
            img.alt = `Page ${idx + 1}`;
            img.classList.add('loaded');
            updatePreloadBar();
        };

        img.src = STATE.pages[idx];
        STATE.imgPool.set(idx, img);
        return img;
    }

    // preloads the rest of the chapter across 4 background workers
    async function startFullChapterPreload(chapterId, startIdx = 0) {
        STATE.preloadAbort = false;
        const total = STATE.pages.length;
        if (total === 0) return;

        const order = [];
        for (let i = startIdx; i < total; i++) order.push(i);
        for (let i = startIdx - 1; i >= 0; i--) order.push(i);

        let cursor = 0;
        const worker = async () => {
            while (!STATE.preloadAbort && STATE.activeChapterId === chapterId && cursor < order.length) {
                const idx = order[cursor++];
                const img = getOrCreatePageImg(idx);
                if (!img.complete) {
                    await new Promise(res => {
                        img.addEventListener('load', res, { once: true });
                        img.addEventListener('error', res, { once: true });
                    });
                }
            }
        };

        const workers = Array.from({ length: Math.min(4, total) }, () => worker());
        await Promise.all(workers);
        if (!STATE.preloadAbort && STATE.activeChapterId === chapterId && STATE.nextChapterId) {
            prefetchNextChapter(STATE.nextChapterId);
        }
    }

    async function prefetchNextChapter(nextId) {
        if (!nextId || (STATE.nextChapterPrefetch && STATE.nextChapterPrefetch.chapterId === nextId)) return;
        STATE.nextChapterPrefetch = { chapterId: nextId, pages: null, chapterNum: null, fetchedAt: 0, warmedImgs: [] };
        try {
            const [metaRes, atHomeRes] = await Promise.all([
                gmApiGet(`${API_BASE}/chapter/${nextId}`).catch(() => null),
                gmApiGet(`${API_BASE}/at-home/server/${nextId}`)
            ]);
            if (!STATE.nextChapterPrefetch || STATE.nextChapterPrefetch.chapterId !== nextId) return;
            const urls = (atHomeRes.chapter?.data || []).map(f => `${atHomeRes.baseUrl}/data/${atHomeRes.chapter.hash}/${f}`);
            STATE.nextChapterPrefetch.pages = urls;
            STATE.nextChapterPrefetch.fetchedAt = Date.now();
            STATE.nextChapterPrefetch.chapterNum = metaRes?.data?.attributes?.chapter || 'Oneshot';
            STATE.nextChapterPrefetch.warmedImgs = urls.slice(0, 6).map(u => {
                const warm = new Image();
                warm.decoding = 'async';
                warm.src = u;
                if (warm.decode) warm.decode().catch(() => {});
                return warm;
            });
        } catch (_) {
            STATE.nextChapterPrefetch = null;
        }
    }

    function isWidePage(idx) {
        const d = STATE.dims.get(idx);
        return d ? d.w > d.h * 1.15 : false;
    }

    // page 0 stays solo as cover; double-width spreads never pair up
    function canPairAt(idx) {
        if (!PREFS.spread || PREFS.mode !== 'paged') return false;
        if (idx <= 0 || idx + 1 >= STATE.pages.length) return false;
        if (isWidePage(idx) || isWidePage(idx + 1)) return false;
        return true;
    }

    function getPagedStep() {
        return canPairAt(STATE.currentPage) ? 2 : 1;
    }

    function applyStageClasses(stage) {
        stage.classList.remove('paged-mode', 'fit-width', 'fit-height', 'fit-original', 'zoomed');
        stage.classList.add(`fit-${PREFS.fit}`);
        if (PREFS.zoom > 1) stage.classList.add('zoomed');
        stage.style.setProperty('--cmd-zoom', String(PREFS.zoom));
        if (PREFS.mode === 'paged') {
            stage.classList.add('paged-mode');
        }
    }

    function renderStage() {
        const stage = document.getElementById('clean-md-stage');
        if (!stage) return;
        stage.replaceChildren();
        applyStageClasses(stage);
        STATE.lastRenderedPage = -1;
        rebuildReadTicks();

        if (PREFS.mode === 'strip') {
            const imgs = STATE.pages.map((_, idx) => {
                const img = getOrCreatePageImg(idx);
                img.classList.add('strip-fade');
                if (!img.complete) img.style.minHeight = '65vh';
                stage.appendChild(img);
                return img;
            });
            if (imgs[STATE.currentPage]) {
                imgs[STATE.currentPage].scrollIntoView({ behavior: 'instant', block: 'start' });
            }
            onPageProgress(STATE.currentPage);
        } else {
            renderPagedSlot(0);
        }
        updateChrome();
    }

    function renderPagedSlot(turnDirection = 0) {
        const stage = document.getElementById('clean-md-stage');
        const root = document.getElementById('clean-md-root');
        if (!stage) return;
        applyStageClasses(stage);

        if (root) {
            root.scrollTop = 0;
            root.scrollLeft = 0;
        }

        // clone the current slide so it can animate out while the new one slides in
        const prevIncoming = stage.querySelector('.clean-md-slide.incoming');
        let outgoingClone = null;
        if (prevIncoming && turnDirection !== 0) {
            outgoingClone = prevIncoming.cloneNode(true);
            outgoingClone.classList.remove('incoming', 'anim-in-next', 'anim-in-prev');
            outgoingClone.classList.add('outgoing', turnDirection > 0 ? 'anim-out-next' : 'anim-out-prev');
            outgoingClone.addEventListener('animationend', () => outgoingClone.remove(), { once: true });
        }

        const idx = STATE.currentPage;
        const paired = canPairAt(idx);

        const slide = document.createElement('div');
        slide.className = 'clean-md-slide incoming';
        if (PREFS.rtl) slide.classList.add('rtl');
        if (paired) slide.classList.add('is-pair');

        if (turnDirection > 0) slide.classList.add('anim-in-next');
        else if (turnDirection < 0) slide.classList.add('anim-in-prev');

        // re-check pairing once image dimensions come in (handles wide spreads)
        const onDimsLoaded = () => {
            if (PREFS.spread && PREFS.mode === 'paged' && STATE.currentPage === idx) {
                const nowPaired = canPairAt(idx);
                if (nowPaired !== paired) renderPagedSlot(0);
            }
        };

        if (paired) {
            const img1 = getOrCreatePageImg(idx, onDimsLoaded);
            const img2 = getOrCreatePageImg(idx + 1, onDimsLoaded);
            img1.classList.remove('strip-fade');
            img2.classList.remove('strip-fade');
            img1.style.minHeight = '0';
            img2.style.minHeight = '0';
            slide.append(img1, img2);
        } else {
            const img1 = getOrCreatePageImg(idx, onDimsLoaded);
            img1.classList.remove('strip-fade');
            img1.style.minHeight = '0';
            slide.append(img1);
        }

        if (outgoingClone) {
            stage.replaceChildren(outgoingClone, slide);
        } else {
            stage.replaceChildren(slide);
        }

        STATE.lastRenderedPage = idx;
        onPageProgress(idx);
        updateChrome();
    }

    function stepPaged(delta) {
        if (PREFS.mode !== 'paged') return;
        if (delta > 0) {
            const step = getPagedStep();
            if (STATE.currentPage + step < STATE.pages.length) {
                STATE.currentPage += step;
                renderPagedSlot(1);
            } else if (STATE.nextChapterId) {
                markChapterAsRead(STATE.mangaId, STATE.activeChapterId);
                navigateToChapter(STATE.nextChapterId);
            }
        } else if (delta < 0) {
            if (STATE.currentPage > 0) {
                const backStep = (PREFS.spread && STATE.currentPage > 2 && !isWidePage(STATE.currentPage - 1) && !isWidePage(STATE.currentPage - 2)) ? 2 : 1;
                STATE.currentPage = Math.max(0, STATE.currentPage - backStep);
                renderPagedSlot(-1);
            } else if (STATE.prevChapterId) {
                navigateToChapter(STATE.prevChapterId);
            }
        }
    }

    function setZoom(newZoom) {
        PREFS.zoom = Math.max(0.5, Math.min(3, Math.round(newZoom * 100) / 100));
        savePrefs();
        const stage = document.getElementById('clean-md-stage');
        if (stage) applyStageClasses(stage);
        updateChrome();
    }

    function toggleHelpCard(forceState) {
        const helpCard = document.getElementById('cmd-help-card');
        if (!helpCard) return;
        STATE.helpOpen = typeof forceState === 'boolean' ? forceState : !STATE.helpOpen;
        helpCard.classList.toggle('open', STATE.helpOpen);
        wakeHud();
    }

    function exitToTitle() {
        const target = STATE.mangaId ? `/title/${STATE.mangaId}` : '/';
        cleanupViewer(false);
        history.pushState({}, '', target);
        window.dispatchEvent(new PopStateEvent('popstate'));
    }

    function wakeHud() {
        const root = document.getElementById('clean-md-root');
        if (!root) return;
        root.classList.add('hud-active');
        clearTimeout(STATE.hudTimer);
        STATE.hudTimer = setTimeout(() => {
            if (!STATE.helpOpen && !STATE.scrubbing) root.classList.remove('hud-active');
        }, 2000);
    }

    function updateChrome() {
        const chLabel = document.getElementById('cmd-ch-label');
        const prevBtn = document.getElementById('cmd-prev-ch');
        const nextBtn = document.getElementById('cmd-next-ch');
        const zoomVal = document.getElementById('cmd-zoom-val');

        if (chLabel && !chLabel.dataset.external) {
            if (STATE.pages.length > 0) {
                const paired = canPairAt(STATE.currentPage);
                const pageStr = paired
                    ? `${STATE.currentPage + 1}-${STATE.currentPage + 2}/${STATE.pages.length}`
                    : `${STATE.currentPage + 1}/${STATE.pages.length}`;
                const check = STATE.markedReadSet.has(STATE.activeChapterId) ? ' ✓' : '';
                chLabel.textContent = `Ch.${STATE.chapterNum ?? '?'} / ${pageStr}${check}`;
            } else {
                chLabel.textContent = `Ch.${STATE.chapterNum ?? '?'} / ...`;
            }
        }

        if (prevBtn) prevBtn.disabled = !STATE.prevChapterId;
        if (nextBtn) nextBtn.disabled = !STATE.nextChapterId;
        if (zoomVal) zoomVal.textContent = `${PREFS.zoom}x`;

        const btn2Page = document.getElementById('cmd-btn-2page');
        const btn1Page = document.getElementById('cmd-btn-1page');
        const btnStrip = document.getElementById('cmd-btn-strip');
        const btnFit = document.getElementById('cmd-btn-fit');
        const btnDir = document.getElementById('cmd-btn-dir');

        if (btn2Page) btn2Page.classList.toggle('active', PREFS.mode === 'paged' && PREFS.spread);
        if (btn1Page) btn1Page.classList.toggle('active', PREFS.mode === 'paged' && !PREFS.spread);
        if (btnStrip) btnStrip.classList.toggle('active', PREFS.mode === 'strip');
        if (btnFit) btnFit.title = `Fit Mode: ${PREFS.fit.toUpperCase()} (F)`;
        if (btnDir) {
            btnDir.classList.toggle('active', PREFS.rtl);
            btnDir.title = `Direction: ${PREFS.rtl ? 'RTL' : 'LTR'} (R)`;
        }

        updateReadProgressBar();
    }

    function buildChrome(root) {
        // top-right chapter switcher
        const topPill = document.createElement('div');
        topPill.id = 'cmd-top-pill';
        topPill.className = 'cmd-chrome';
        topPill.addEventListener('click', e => e.stopPropagation());

        const prevCh = document.createElement('button');
        prevCh.id = 'cmd-prev-ch';
        prevCh.className = 'cmd-nav-arrow';
        prevCh.title = 'Previous Chapter ([)';
        prevCh.appendChild(makeIcon(['M15 18l-6-6 6-6']));
        prevCh.onclick = () => navigateToChapter(STATE.prevChapterId);

        const chLabel = document.createElement('span');
        chLabel.id = 'cmd-ch-label';
        chLabel.textContent = 'Loading...';

        const nextCh = document.createElement('button');
        nextCh.id = 'cmd-next-ch';
        nextCh.className = 'cmd-nav-arrow';
        nextCh.title = 'Next Chapter (])';
        nextCh.appendChild(makeIcon(['M9 18l6-6-6-6']));
        nextCh.onclick = () => navigateToChapter(STATE.nextChapterId);

        topPill.append(prevCh, chLabel, nextCh);

        // right-side vertical icon dock
        const dock = document.createElement('div');
        dock.id = 'cmd-side-dock';
        dock.className = 'cmd-chrome';
        dock.addEventListener('click', e => e.stopPropagation());

        const makeDockBtn = (id, title, iconPaths, onClick) => {
            const btn = document.createElement('button');
            btn.id = id;
            btn.className = 'cmd-dock-btn';
            btn.title = title;
            btn.appendChild(makeIcon(iconPaths));
            btn.onclick = onClick;
            return btn;
        };
        const makeSep = () => {
            const s = document.createElement('div');
            s.className = 'cmd-dock-sep';
            return s;
        };

        const btnHome = makeDockBtn('cmd-btn-home', 'Back to Title (Esc)', [
            'M3 10.5L12 3l9 7.5',
            'M5 9.5V19a1 1 0 001 1h12a1 1 0 001-1V9.5'
        ], exitToTitle);

        const btn2Page = makeDockBtn('cmd-btn-2page', '2-Page Spread (S)', [
            'M2 5h8v14H2z',
            'M14 5h8v14h-8z'
        ], () => {
            PREFS.mode = 'paged';
            PREFS.spread = true;
            PREFS.fit = 'height';
            savePrefs();
            renderStage();
        });

        const btn1Page = makeDockBtn('cmd-btn-1page', 'Single Page (M)', [
            'M6 4h12v16H6z'
        ], () => {
            PREFS.mode = 'paged';
            PREFS.spread = false;
            savePrefs();
            renderStage();
        });

        const btnStrip = makeDockBtn('cmd-btn-strip', 'Long Strip (M)', [
            'M6 3h12v5H6z',
            'M6 10h12v5H6z',
            'M6 17h12v4H6z'
        ], () => {
            PREFS.mode = 'strip';
            PREFS.spread = false;
            if (PREFS.fit === 'height') PREFS.fit = 'width';
            savePrefs();
            renderStage();
        });

        const btnFit = makeDockBtn('cmd-btn-fit', 'Cycle Fit Mode (F)', [
            'M8 3H5a2 2 0 00-2 2v3',
            'M21 8V5a2 2 0 00-2-2h-3',
            'M3 16v3a2 2 0 002 2h3',
            'M16 21h3a2 2 0 002-2v-3'
        ], () => {
            const order = ['height', 'width', 'original'];
            PREFS.fit = order[(order.indexOf(PREFS.fit) + 1) % order.length];
            savePrefs();
            renderStage();
        });

        const btnDir = makeDockBtn('cmd-btn-dir', 'Toggle Direction LTR/RTL (R)', [
            'M5 9l-3 3 3 3',
            'M2 12h20',
            'M19 9l3 3-3 3'
        ], () => {
            PREFS.rtl = !PREFS.rtl;
            savePrefs();
            renderStage();
        });

        const btnFs = makeDockBtn('cmd-btn-fs', 'Toggle Fullscreen', [
            'M4 9V4h5',
            'M20 9V4h-5',
            'M4 15v5h5',
            'M20 15v5h-5'
        ], () => {
            if (!document.fullscreenElement) root.requestFullscreen?.().catch(() => {});
            else document.exitFullscreen?.().catch(() => {});
        });

        const btnHelp = makeDockBtn('cmd-btn-help', 'MDReader+ Info & Shortcuts (?)', [
            'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0',
            'M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5',
            'M12 17h.01'
        ], () => toggleHelpCard());

        dock.append(
            btnHome,
            makeSep(),
            btn2Page,
            btn1Page,
            btnStrip,
            makeSep(),
            btnFit,
            btnDir,
            btnFs,
            makeSep(),
            btnHelp
        );

        // bottom-right zoom controls
        const zoomPill = document.createElement('div');
        zoomPill.id = 'cmd-zoom-pill';
        zoomPill.className = 'cmd-chrome';
        zoomPill.addEventListener('click', e => e.stopPropagation());

        const zoomOut = document.createElement('button');
        zoomOut.className = 'cmd-nav-arrow';
        zoomOut.title = 'Zoom Out (-)';
        zoomOut.appendChild(makeIcon(['M5 12h14']));
        zoomOut.onclick = () => setZoom(PREFS.zoom - 0.15);

        const zoomVal = document.createElement('span');
        zoomVal.id = 'cmd-zoom-val';
        zoomVal.title = 'Reset Zoom (0)';
        zoomVal.textContent = `${PREFS.zoom}x`;
        zoomVal.onclick = () => setZoom(1);

        const zoomIn = document.createElement('button');
        zoomIn.className = 'cmd-nav-arrow';
        zoomIn.title = 'Zoom In (+)';
        zoomIn.appendChild(makeIcon(['M12 5v14', 'M5 12h14']));
        zoomIn.onclick = () => setZoom(PREFS.zoom + 0.15);

        zoomPill.append(zoomOut, zoomVal, zoomIn);

        // bottom scrubbable progress bar
        const barWrap = document.createElement('div');
        barWrap.id = 'cmd-read-bar-wrap';

        const barTrack = document.createElement('div');
        barTrack.id = 'cmd-read-bar-track';

        const barFill = document.createElement('div');
        barFill.id = 'cmd-read-bar-fill';

        const barTicks = document.createElement('div');
        barTicks.id = 'cmd-read-ticks';

        const barTooltip = document.createElement('div');
        barTooltip.id = 'cmd-read-tooltip';
        barTooltip.textContent = 'Page 1';

        barTrack.append(barFill, barTicks);
        barWrap.append(barTooltip, barTrack);

        const getPageFromPointer = (clientX) => {
            if (STATE.pages.length === 0) return 0;
            let ratio = Math.max(0, Math.min(0.9999, clientX / window.innerWidth));
            if (PREFS.rtl) ratio = 1 - ratio;
            return Math.floor(ratio * STATE.pages.length);
        };

        barWrap.addEventListener('mousemove', (e) => {
            if (STATE.pages.length === 0) return;
            const targetIdx = getPageFromPointer(e.clientX);
            barTooltip.style.left = `${Math.max(36, Math.min(window.innerWidth - 36, e.clientX))}px`;
            barTooltip.textContent = `Page ${targetIdx + 1} / ${STATE.pages.length}`;
            if (STATE.scrubbing) jumpToPage(targetIdx);
        });

        barWrap.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            STATE.scrubbing = true;
            jumpToPage(getPageFromPointer(e.clientX));
        });

        barWrap.addEventListener('click', (e) => e.stopPropagation());

        // shortcuts & about card
        const helpCard = document.createElement('div');
        helpCard.id = 'cmd-help-card';
        helpCard.addEventListener('click', e => e.stopPropagation());

        const brandHeader = document.createElement('div');
        brandHeader.className = 'cmd-brand-header';
        const brandTitle = document.createElement('span');
        brandTitle.className = 'cmd-brand-title';
        brandTitle.textContent = 'MDReader+';
        const brandVer = document.createElement('span');
        brandVer.className = 'cmd-brand-ver';
        brandVer.textContent = 'v0.1.1-alpha';
        brandHeader.append(brandTitle, brandVer);
        helpCard.appendChild(brandHeader);

        const shortcuts = [
            ['Next / Prev Page', '← / →'],
            ['Scroll Vertical', '↑ / ↓'],
            ['Next / Prev Ch.', '[ / ]'],
            ['Paged / Strip', 'M'],
            ['2-Page Spread', 'S'],
            ['Fit Mode', 'F'],
            ['LTR / RTL', 'R'],
            ['Zoom', '- / + / 0'],
            ['Shortcuts', '?'],
            ['Back to Title', 'Esc']
        ];
        for (const [label, key] of shortcuts) {
            const row = document.createElement('div');
            row.className = 'cmd-help-row';
            const lSpan = document.createElement('span');
            lSpan.textContent = label;
            const kSpan = document.createElement('span');
            kSpan.className = 'cmd-help-key';
            kSpan.textContent = key;
            row.append(lSpan, kSpan);
            helpCard.appendChild(row);
        }

        const creditFooter = document.createElement('div');
        creditFooter.className = 'cmd-credit-footer';
        creditFooter.textContent = 'Credit: PS2Comrade';
        helpCard.appendChild(creditFooter);

        root.append(topPill, dock, zoomPill, barWrap, helpCard);
    }

    function cleanupViewer(keepUi = false) {
        STATE.preloadAbort = true;
        STATE.imgPool.clear();
        STATE.dims.clear();
        for (const url of STATE.blobUrls) {
            URL.revokeObjectURL(url);
        }
        STATE.blobUrls.clear();
        STATE.pages = [];
        STATE.pageFiles = [];
        STATE.chapterHash = null;
        STATE.atHomeFetchedAt = 0;
        STATE.atHomeRefreshPromise = null;
        STATE.activeChapterId = null;
        STATE.prevChapterId = null;
        STATE.nextChapterId = null;
        STATE.lastRenderedPage = -1;
        STATE.helpOpen = false;
        const chLabel = document.getElementById('cmd-ch-label');
        if (chLabel) delete chLabel.dataset.external;
        if (!keepUi) {
            document.documentElement.classList.remove('clean-md-lock');
            const root = document.getElementById('clean-md-root');
            if (root) root.remove();
        }
    }

    function navigateToChapter(chapterId) {
        if (!chapterId) return;
        if (STATE.mangaId && STATE.activeChapterId) {
            markChapterAsRead(STATE.mangaId, STATE.activeChapterId);
        }
        const target = `/chapter/${chapterId}`;
        history.pushState({}, '', target);
        initChapter(chapterId);
    }

    function applyAdjacentFromList(deduped, currentChapterId) {
        const idx = deduped.findIndex(c => c.id === currentChapterId);
        if (idx !== -1) {
            STATE.prevChapterId = idx > 0 ? deduped[idx - 1].id : null;
            STATE.nextChapterId = idx < deduped.length - 1 ? deduped[idx + 1].id : null;
            updateChrome();
            if (STATE.nextChapterId && STATE.pages.length <= 2) {
                prefetchNextChapter(STATE.nextChapterId);
            }
        }
    }

    // paginate >500 chapter feeds, sort null-numbered chapters to the end, and deduplicate groups
    async function loadAdjacentChapters(mangaId, currentChapterId, lang) {
        if (!mangaId) return;
        const cacheKey = `${mangaId}:${lang}`;
        if (STATE.feedCache.has(cacheKey)) {
            applyAdjacentFromList(STATE.feedCache.get(cacheKey), currentChapterId);
            return;
        }
        try {
            const limit = 500;
            let offset = 0;
            let total = Infinity;
            const allItems = [];

            while (offset < total) {
                const feedUrl = `${API_BASE}/manga/${mangaId}/feed?translatedLanguage[]=${encodeURIComponent(lang)}&order[volume]=asc&order[chapter]=asc&limit=${limit}&offset=${offset}&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic`;
                const feedRes = await gmApiGet(feedUrl);
                if (STATE.activeChapterId !== currentChapterId) return;

                const batch = feedRes?.data || [];
                allItems.push(...batch);
                total = typeof feedRes?.total === 'number' ? feedRes.total : allItems.length;
                if (batch.length < limit) break;
                offset += limit;
            }

            // push chapter: null (unnumbered oneshots/extras) after numbered chapters in numeric order
            allItems.sort((a, b) => {
                const ca = a.attributes?.chapter;
                const cb = b.attributes?.chapter;
                if (ca == null && cb == null) return 0;
                if (ca == null) return 1;
                if (cb == null) return -1;
                const na = parseFloat(ca);
                const nb = parseFloat(cb);
                if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
                return String(ca).localeCompare(String(cb), undefined, { numeric: true });
            });

            const deduped = [];
            const seenCh = new Map();
            for (const item of allItems) {
                const chKey = item.attributes?.chapter != null ? `ch:${item.attributes.chapter}` : `id:${item.id}`;
                if (item.id === currentChapterId) {
                    if (seenCh.has(chKey)) deduped[seenCh.get(chKey)] = item;
                    else { seenCh.set(chKey, deduped.length); deduped.push(item); }
                } else if (!seenCh.has(chKey)) {
                    seenCh.set(chKey, deduped.length);
                    deduped.push(item);
                }
            }
            STATE.feedCache.set(cacheKey, deduped);
            applyAdjacentFromList(deduped, currentChapterId);
        } catch (_) {}
    }

    async function initChapter(chapterId) {
        if (STATE.activeChapterId === chapterId) return;
        if (!document.body) {
            window.addEventListener('DOMContentLoaded', () => initChapter(chapterId), { once: true });
            return;
        }

        const prevMangaId = STATE.mangaId;
        const prevLang = STATE.lang;
        const existingRoot = document.getElementById('clean-md-root');

        cleanupViewer(Boolean(existingRoot));
        STATE.activeChapterId = chapterId;
        STATE.mangaId = prevMangaId;
        STATE.lang = prevLang;
        STATE.currentPage = 0;

        injectStyles();
        document.documentElement.classList.add('clean-md-lock');

        let root = existingRoot;
        if (!root) {
            root = document.createElement('div');
            root.id = 'clean-md-root';
            root.tabIndex = -1;
            const progress = document.createElement('div');
            progress.id = 'clean-md-progress';
            const stage = document.createElement('div');
            stage.id = 'clean-md-stage';
            root.append(progress, stage);
            buildChrome(root);
            document.body.appendChild(root);

            stage.addEventListener('click', (e) => {
                if (e.button !== 0 || PREFS.mode !== 'paged') return;
                const ratio = e.clientX / window.innerWidth;
                if (PREFS.rtl) {
                    if (ratio <= 0.5) stepPaged(1);
                    else stepPaged(-1);
                } else {
                    if (ratio > 0.5) stepPaged(1);
                    else stepPaged(-1);
                }
            });

            root.addEventListener('mousemove', wakeHud, { passive: true });

            root.addEventListener('scroll', () => {
                if (PREFS.mode !== 'strip' || STATE.pages.length === 0) return;
                const imgs = Array.from(document.querySelectorAll('.clean-md-page'));
                const atBottom = Math.ceil(root.scrollTop + root.clientHeight) >= root.scrollHeight - 8;
                if (atBottom) {
                    if (STATE.currentPage !== STATE.pages.length - 1) {
                        STATE.currentPage = STATE.pages.length - 1;
                        updateChrome();
                        onPageProgress(STATE.currentPage);
                    }
                    return;
                }
                const mid = window.innerHeight * 0.4;
                for (let i = 0; i < imgs.length; i++) {
                    const rect = imgs[i].getBoundingClientRect();
                    if (rect.top <= mid && rect.bottom >= mid) {
                        if (STATE.currentPage !== i) {
                            STATE.currentPage = i;
                            updateChrome();
                            onPageProgress(i);
                        }
                        break;
                    }
                }
            }, { passive: true });
        }

        root.focus({ preventScroll: true });
        wakeHud();
        updateChrome();

        // use prefetched chapter data immediately if we already warmed it up & token isn't stale
        if (
            STATE.nextChapterPrefetch &&
            STATE.nextChapterPrefetch.chapterId === chapterId &&
            STATE.nextChapterPrefetch.pages &&
            (Date.now() - STATE.nextChapterPrefetch.fetchedAt < AT_HOME_TTL_MS)
        ) {
            const pre = STATE.nextChapterPrefetch;
            STATE.nextChapterPrefetch = null;
            STATE.pages = pre.pages;
            STATE.atHomeFetchedAt = pre.fetchedAt;
            STATE.chapterNum = pre.chapterNum;
            loadAdjacentChapters(STATE.mangaId, chapterId, STATE.lang);
            renderStage();
            startFullChapterPreload(chapterId, 0);
            return;
        }
        STATE.nextChapterPrefetch = null;

        try {
            const [metaRes, atHomeRes] = await Promise.all([
                gmApiGet(`${API_BASE}/chapter/${chapterId}`).catch(() => null),
                gmApiGet(`${API_BASE}/at-home/server/${chapterId}`).catch(() => null)
            ]);

            if (STATE.activeChapterId !== chapterId) return;

            const attrs = metaRes?.data?.attributes;
            const extUrl = attrs?.externalUrl;
            if (metaRes) {
                const relManga = metaRes.data?.relationships?.find(r => r.type === 'manga');
                STATE.mangaId = relManga?.id || STATE.mangaId;
                STATE.chapterNum = attrs?.chapter || 'Oneshot';
                STATE.lang = attrs?.translatedLanguage || STATE.lang || 'en';
                loadAdjacentChapters(STATE.mangaId, chapterId, STATE.lang);
            }

            const baseUrl = atHomeRes?.baseUrl;
            const chapter = atHomeRes?.chapter;
            if (!chapter?.data?.length) {
                const chLabel = document.getElementById('cmd-ch-label');
                if (chLabel) {
                    if (extUrl) {
                        chLabel.dataset.external = '1';
                        chLabel.replaceChildren();
                        const prefix = document.createTextNode(`Ch.${STATE.chapterNum ?? '?'} / `);
                        const link = document.createElement('a');
                        link.className = 'cmd-ext-link';
                        link.href = extUrl;
                        link.target = '_blank';
                        link.rel = 'noopener noreferrer';
                        link.textContent = 'External Chapter ↗';
                        chLabel.append(prefix, link);
                    } else {
                        chLabel.textContent = 'Empty (0p)';
                    }
                }
                return;
            }

            STATE.chapterHash = chapter.hash;
            STATE.pageFiles = chapter.data;
            STATE.atHomeFetchedAt = Date.now();
            STATE.pages = chapter.data.map(file => `${baseUrl}/data/${chapter.hash}/${file}`);
            renderStage();
            startFullChapterPreload(chapterId, 0);
        } catch (err) {
            if (STATE.activeChapterId === chapterId) {
                const chLabel = document.getElementById('cmd-ch-label');
                if (chLabel) chLabel.textContent = `Err: ${err.message}`;
            }
        }
    }

    function handleKeydown(e) {
        const root = document.getElementById('clean-md-root');
        if (!STATE.activeChapterId || !root) return;
        if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

        const key = e.key.toLowerCase();

        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (STATE.helpOpen) toggleHelpCard(false);
            else exitToTitle();
            return;
        }
        if (e.key === '?') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            toggleHelpCard();
            return;
        }
        if (key === 'm') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            PREFS.mode = PREFS.mode === 'strip' ? 'paged' : 'strip';
            if (PREFS.mode === 'strip') PREFS.spread = false;
            savePrefs();
            renderStage();
            return;
        }
        if (key === 's') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            PREFS.mode = 'paged';
            PREFS.spread = !PREFS.spread;
            if (PREFS.spread) PREFS.fit = 'height';
            savePrefs();
            renderStage();
            return;
        }
        if (key === 'f') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            const order = ['height', 'width', 'original'];
            PREFS.fit = order[(order.indexOf(PREFS.fit) + 1) % order.length];
            savePrefs();
            renderStage();
            return;
        }
        if (key === 'r') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            PREFS.rtl = !PREFS.rtl;
            savePrefs();
            renderStage();
            return;
        }
        if (e.key === '[' || key === 'p') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (STATE.prevChapterId) navigateToChapter(STATE.prevChapterId);
            return;
        }
        if (e.key === ']' || key === 'n') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (STATE.nextChapterId) navigateToChapter(STATE.nextChapterId);
            return;
        }
        if (e.key === '=' || e.key === '+') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            setZoom(PREFS.zoom + 0.15);
            return;
        }
        if (e.key === '-') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            setZoom(PREFS.zoom - 0.15);
            return;
        }
        if (e.key === '0') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            setZoom(1);
            return;
        }

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            root.scrollBy({ top: window.innerHeight * 0.45, behavior: 'smooth' });
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            root.scrollBy({ top: -window.innerHeight * 0.45, behavior: 'smooth' });
            return;
        }

        if (PREFS.mode === 'paged') {
            if (e.key === 'ArrowRight' || key === 'd') {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                stepPaged(PREFS.rtl ? -1 : 1);
            } else if (e.key === 'ArrowLeft' || key === 'a') {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                stepPaged(PREFS.rtl ? 1 : -1);
            } else if (e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                stepPaged(e.shiftKey ? -1 : 1);
            }
        } else if (PREFS.mode === 'strip' && e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            root.scrollBy({ top: (e.shiftKey ? -1 : 1) * window.innerHeight * 0.85, behavior: 'smooth' });
        }
    }

    function checkRoute(pathname = location.pathname) {
        const match = pathname.match(/^\/chapter\/([0-9a-f-]{36})/i);
        if (match) {
            if (STATE.activeChapterId !== match[1]) initChapter(match[1]);
        } else if (STATE.activeChapterId) {
            cleanupViewer(false);
        }
    }

    // hook SPA navigation so chapter switches work without full page reloads
    if (window.navigation) {
        window.navigation.addEventListener('navigate', (e) => {
            const url = new URL(e.destination.url);
            checkRoute(url.pathname);
        });
    }
    const origPush = history.pushState;
    history.pushState = function (...args) {
        origPush.apply(this, args);
        checkRoute();
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
        origReplace.apply(this, args);
        checkRoute();
    };

    window.addEventListener('mouseup', () => {
        if (STATE.scrubbing) {
            STATE.scrubbing = false;
            wakeHud();
        }
    });
    window.addEventListener('popstate', () => checkRoute());
    window.addEventListener('keydown', handleKeydown, { capture: true });
    checkRoute();
})();
