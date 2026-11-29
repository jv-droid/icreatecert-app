/* Small shared helpers: theme switch, toasts, antiforgery-protected JSON posts, thumbnails. */
window.App = (() => {
    'use strict';

    const root = document.documentElement;

    function savedTheme() {
        try { return localStorage.getItem('theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
    }

    /** Applies a theme and keeps the header button's label in step. */
    function applyTheme(theme) {
        root.dataset.theme = theme;
        const button = document.getElementById('theme-toggle');
        if (button) button.ariaLabel = button.title = `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`;
    }

    applyTheme(savedTheme());
    document.getElementById('theme-toggle')?.addEventListener('click', () => {
        const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem('theme', next); } catch { /* storage blocked: lasts for this page only */ }
        applyTheme(next);
    });
    // Keep other open tabs, and pages restored with the Back button, on the chosen theme.
    window.addEventListener('storage', e => { if (e.key === 'theme') applyTheme(savedTheme()); });
    window.addEventListener('pageshow', e => { if (e.persisted) applyTheme(savedTheme()); });

    function toast(message, isError = false) {
        const host = document.getElementById('toasts');
        if (!host) return;
        const t = document.createElement('div');
        t.className = 'toast' + (isError ? ' is-error' : '');
        t.textContent = message;
        host.appendChild(t);
        setTimeout(() => t.remove(), isError ? 6000 : 3200);
    }

    function token() {
        const input = document.querySelector('input[name="__RequestVerificationToken"]');
        return input ? input.value : '';
    }

    async function postJson(url, body) {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'RequestVerificationToken': token() },
            body: JSON.stringify(body),
        });
        if (!res.ok) {
            let msg = `Request failed (${res.status}).`;
            try { const j = await res.json(); if (j && j.error) msg = j.error; } catch { /* not JSON */ }
            if (res.status === 413) msg = 'That is too large to save. Try smaller images.';
            throw new Error(msg);
        }
        return res.json();
    }

    /** Reads the JSON payload a view put into <script type="application/json" id="...">. */
    function data(id) {
        const node = document.getElementById(id);
        return node ? JSON.parse(node.textContent) : null;
    }

    /**
     * Renders every [data-thumb] element from the template list (sample data).
     * Elements marked data-lazy only render when they scroll into view.
     */
    function renderThumbs(templates) {
        const byId = new Map(templates.map(t => [t.id, t]));
        const draw = v => {
            const t = byId.get(v.dataset.thumb);
            if (t) Cert.show(v, t, { certificateId: 'ICC-2026-0001A2B3' });
        };
        const lazy = 'IntersectionObserver' in window
            ? new IntersectionObserver(entries => entries.forEach(e => {
                if (e.isIntersecting) { lazy.unobserve(e.target); draw(e.target); }
            }), { rootMargin: '400px 0px' })
            : null;
        document.querySelectorAll('[data-thumb]').forEach(v => {
            if (lazy && v.dataset.lazy) lazy.observe(v); else draw(v);
        });
    }

    return { toast, postJson, data, renderThumbs };
})();
