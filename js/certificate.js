/*
 * Cert: renders a certificate template to DOM, fits it into a preview box and
 * exports it to PNG / PDF / print. Used by the gallery, designer and generator.
 * All user text goes through textContent, never innerHTML.
 */
window.Cert = (() => {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const PAGE = { A4: [1123, 794], Letter: [1056, 816] };          // px at 96 dpi, landscape
    const PDF_FORMAT = { A4: 'a4', Letter: 'letter' };
    const SCRIPT_FONTS = ['Great Vibes', 'Pinyon Script', 'Dancing Script'];
    const STACKS = {
        'Playfair Display': '"Playfair Display", Georgia, serif',
        'Cormorant Garamond': '"Cormorant Garamond", Garamond, Georgia, serif',
        'Cinzel': 'Cinzel, "Trajan Pro", Georgia, serif',
        'Montserrat': 'Montserrat, "Segoe UI", Arial, sans-serif',
        'Inter': 'Inter, "Segoe UI", Arial, sans-serif',
        'Segoe UI': '"Segoe UI Variable Text", "Segoe UI", Inter, system-ui, sans-serif',
        'Great Vibes': '"Great Vibes", "Brush Script MT", cursive',
        'Pinyon Script': '"Pinyon Script", "Brush Script MT", cursive',
        'Dancing Script': '"Dancing Script", "Brush Script MT", cursive',
    };

    // ---- helpers ----------------------------------------------------------

    const el = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    };

    const svg = (tag, attrs = {}, parent) => {
        const n = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
        if (parent) parent.appendChild(n);
        return n;
    };

    const rgba = (hex, alpha) => {
        const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
        const v = parseInt(m ? m[1] : '242424', 16);
        return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
    };

    const fontStack = name => STACKS[name] || `"${name}", sans-serif`;

    function size(style) {
        const [w, h] = PAGE[style.pageSize] || PAGE.A4;
        return style.orientation === 'portrait' ? { w: h, h: w } : { w, h };
    }

    function formatDate(d = new Date()) {
        return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    }

    function newId() {
        const year = new Date().getFullYear();
        const rnd = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
        return `ICC-${year}-${rnd.toUpperCase()}`;
    }

    // ---- decorations (inline SVG, one per layout) ---------------------------

    let uid = 0;

    /** Adds a <linearGradient> or <radialGradient> to the SVG and returns its url(#id). */
    function gradient(root, type, stops, attrs = {}) {
        let defs = root.querySelector('defs') || svg('defs', {}, null);
        if (!defs.parentNode) root.insertBefore(defs, root.firstChild);
        const id = `cg${++uid}`;
        const g = svg(type, { id, ...attrs }, defs);
        stops.forEach(([offset, color, opacity = 1]) =>
            svg('stop', { offset, 'stop-color': color, 'stop-opacity': opacity }, g));
        return `url(#${id})`;
    }

    function decorations(layout, s, w, h) {
        const root = svg('svg', { class: 'cert-deco', viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' });
        const P = s.primaryColor, A = s.accentColor;
        const frame = (inset, stroke, width, extra = {}) => svg('rect', {
            x: inset, y: inset, width: w - inset * 2, height: h - inset * 2,
            fill: 'none', stroke, 'stroke-width': width, ...extra,
        }, root);

        switch (layout) {
            case 'classic': {
                frame(26, P, 12);
                frame(44, A, 2);
                frame(50, A, 0.75);
                for (const [x, y] of [[44, 44], [w - 44, 44], [44, h - 44], [w - 44, h - 44]]) {
                    svg('rect', { x: x - 7, y: y - 7, width: 14, height: 14, fill: A, transform: `rotate(45 ${x} ${y})` }, root);
                }
                break;
            }
            case 'modern': {
                const deco = rgba('#FFFFFF', 0.09);
                if (h > w) {   // portrait: header band
                    const bh = Math.round(h * 0.2);
                    svg('rect', { x: 0, y: 0, width: w, height: bh, fill: P }, root);
                    svg('circle', { cx: w * 0.88, cy: bh * 0.15, r: bh * 0.9, fill: deco }, root);
                    svg('circle', { cx: w * 0.1, cy: bh * 1.0, r: bh * 0.55, fill: deco }, root);
                    svg('rect', { x: 0, y: bh, width: w, height: 10, fill: A }, root);
                    svg('rect', { x: 0, y: h - 14, width: w, height: 14, fill: P }, root);
                } else {        // landscape: side band
                    const bw = Math.round(w * 0.3);
                    svg('rect', { x: 0, y: 0, width: bw, height: h, fill: P }, root);
                    svg('circle', { cx: bw * 0.5, cy: h * 0.86, r: bw * 0.62, fill: deco }, root);
                    svg('circle', { cx: bw * 0.08, cy: h * 0.12, r: bw * 0.34, fill: deco }, root);
                    svg('rect', { x: bw, y: 0, width: 10, height: h, fill: A }, root);
                    svg('rect', { x: bw + 10, y: h - 12, width: w - bw - 10, height: 12, fill: rgba(P, 0.12) }, root);
                }
                break;
            }
            case 'minimal': {
                frame(38, rgba(P, 0.22), 1);
                break;
            }
            case 'seal': {
                frame(22, P, 2);
                frame(30, A, 1);
                const cw = w * 0.2, ch = h * 0.3;
                svg('polygon', { points: `0,0 ${cw},0 0,${ch}`, fill: P }, root);
                svg('polygon', { points: `0,0 ${cw * 0.62},0 0,${ch * 0.62}`, fill: A }, root);
                svg('polygon', { points: `${w},${h} ${w - cw},${h} ${w},${h - ch}`, fill: P }, root);
                svg('polygon', { points: `${w},${h} ${w - cw * 0.62},${h} ${w},${h - ch * 0.62}`, fill: A }, root);
                break;
            }
            case 'elegant': {
                frame(30, P, 1.5);
                frame(38, P, 0.75);
                const corner = (tx, ty, sx, sy) => {
                    const g = svg('g', {
                        transform: `translate(${tx} ${ty}) scale(${sx} ${sy})`,
                        fill: 'none', stroke: A, 'stroke-width': 1.6, 'stroke-linecap': 'round',
                    }, root);
                    svg('path', { d: 'M0 120 V0 H120' }, g);
                    svg('path', { d: 'M14 92 C14 44 44 14 92 14' }, g);
                    svg('path', { d: 'M26 62 C26 40 40 26 62 26' }, g);
                    svg('path', { d: 'M0 0 L34 34' }, g);
                    svg('circle', { cx: 38, cy: 38, r: 5, fill: A, stroke: 'none' }, g);
                    svg('circle', { cx: 120, cy: 0, r: 3, fill: A, stroke: 'none' }, g);
                    svg('circle', { cx: 0, cy: 120, r: 3, fill: A, stroke: 'none' }, g);
                };
                corner(50, 50, 1, 1);
                corner(w - 50, 50, -1, 1);
                corner(50, h - 50, 1, -1);
                corner(w - 50, h - 50, -1, -1);
                break;
            }
            case 'gradient': {
                const fill = gradient(root, 'linearGradient', [['0%', P], ['100%', A]], { x1: 0, y1: 0, x2: 1, y2: 1 });
                svg('rect', { x: 0, y: 0, width: w, height: h, fill }, root);
                svg('rect', { x: 30, y: 30, width: w - 60, height: h - 60, rx: 22, fill: s.backgroundColor }, root);
                break;
            }
            case 'geometric': {
                const r = Math.min(w, h);
                svg('circle', { cx: 0, cy: 0, r: r * 0.26, fill: P }, root);
                svg('circle', { cx: 0, cy: 0, r: r * 0.34, fill: 'none', stroke: A, 'stroke-width': 2.5 }, root);
                svg('circle', { cx: w, cy: h, r: r * 0.2, fill: A }, root);
                for (let i = 0; i < 5; i++) {
                    const d = r * 0.26 + i * 12;
                    svg('line', { x1: w - d, y1: h, x2: w, y2: h - d, stroke: P, 'stroke-width': 2 }, root);
                }
                const dots = (x0, y0, dx, dy) => {
                    for (let row = 0; row < 4; row++) for (let col = 0; col < 6; col++)
                        svg('circle', { cx: x0 + col * dx, cy: y0 + row * dy, r: 2.6, fill: rgba(P, 0.35) }, root);
                };
                dots(w - 60, 52, -18, 18);
                dots(52, h - 52, 18, -18);
                svg('rect', { x: w * 0.5 - 40, y: 0, width: 80, height: 8, fill: A }, root);
                break;
            }
            case 'wave': {
                const fill = gradient(root, 'linearGradient', [['0%', P], ['100%', A]], { x1: 0, y1: 0, x2: 1, y2: 0 });
                const soft = gradient(root, 'linearGradient', [['0%', A, 0.35], ['100%', P, 0.35]], { x1: 0, y1: 0, x2: 1, y2: 0 });
                const band = h > w ? 0.12 : 0.17;
                const y = h * (1 - band);
                svg('path', { d: `M0 ${h} V${y - 26} C${w * 0.3} ${y - 80} ${w * 0.55} ${y + 30} ${w} ${y - 50} V${h} Z`, fill: soft }, root);
                svg('path', { d: `M0 ${h} V${y} C${w * 0.25} ${y - 60} ${w * 0.6} ${y + 50} ${w} ${y - 10} V${h} Z`, fill }, root);
                const t = h * (band * 0.55);
                svg('path', { d: `M0 0 H${w} V${t - 20} C${w * 0.7} ${t + 30} ${w * 0.35} ${t - 40} 0 ${t + 10} Z`, fill: soft }, root);
                svg('path', { d: `M0 0 H${w} V${t - 40} C${w * 0.65} ${t} ${w * 0.3} ${t - 60} 0 ${t - 20} Z`, fill }, root);
                break;
            }
            case 'aurora': {
                const blob = (cx, cy, rr, color, alpha) => svg('circle', {
                    cx, cy, r: rr,
                    fill: gradient(root, 'radialGradient', [['0%', color, alpha], ['100%', color, 0]]),
                }, root);
                blob(w * 0.08, h * 0.1, w * 0.45, P, 0.55);
                blob(w * 0.95, h * 0.2, w * 0.38, A, 0.5);
                blob(w * 0.7, h * 1.02, w * 0.42, P, 0.4);
                blob(w * 0.15, h * 0.95, w * 0.3, A, 0.35);
                svg('rect', {
                    x: 44, y: 44, width: w - 88, height: h - 88, rx: 26,
                    fill: 'rgba(255,255,255,0.55)', stroke: 'rgba(255,255,255,0.9)', 'stroke-width': 1.5,
                }, root);
                break;
            }
            case 'credential': {
                svg('rect', { x: 0, y: 0, width: w, height: 10, fill: P }, root);
                svg('rect', { x: 0, y: 10, width: w * 0.22, height: 4, fill: A }, root);
                break;
            }
            default: break; // 'image': the uploaded background is the design
        }
        return root;
    }

    function padding(layout, w, h) {
        const portrait = h > w;
        switch (layout) {
            case 'classic': return portrait ? [100, 90, 100, 90] : [84, 110, 84, 110];
            case 'modern': return portrait ? [Math.round(h * 0.2) + 46, 80, 60, 80] : [70, 80, 70, Math.round(w * 0.3) + 80];
            case 'minimal': return [96, 120, 96, 120];
            case 'seal': return portrait ? [130, 80, 130, 80] : [80, 150, 80, 150];
            case 'elegant': return portrait ? [130, 90, 130, 90] : [96, 150, 96, 150];
            case 'gradient': return portrait ? [110, 90, 110, 90] : [86, 130, 86, 130];
            case 'geometric': return portrait ? [150, 90, 150, 90] : [86, 150, 120, 150];
            case 'wave': return portrait ? [Math.round(h * 0.1), 80, Math.round(h * 0.14), 80] : [Math.round(h * 0.13), 120, Math.round(h * 0.18), 120];
            case 'aurora': return portrait ? [110, 90, 110, 90] : [90, 130, 90, 130];
            case 'credential': return portrait ? [90, 80, Math.round(h * 0.2) + 70, 80] : [70, Math.round(w * 0.3) + 60, 70, 80];
            default: return [80, 100, 80, 100];
        }
    }

    function seal(s, onColour = false) {
        const root = svg('svg', { class: 'cert-seal', viewBox: '-60 -60 120 150', 'aria-hidden': 'true' });
        // ribbon tails
        const tail = onColour ? 'rgba(255,255,255,0.85)' : s.primaryColor;
        svg('polygon', { points: '-30,20 -8,30 -18,88 -28,74 -42,80', fill: tail }, root);
        svg('polygon', { points: '30,20 8,30 18,88 28,74 42,80', fill: tail }, root);
        // starburst
        const pts = [];
        for (let i = 0; i < 48; i++) {
            const r = i % 2 ? 50 : 56, a = (Math.PI * i) / 24;
            pts.push(`${(Math.sin(a) * r).toFixed(2)},${(-Math.cos(a) * r).toFixed(2)}`);
        }
        svg('polygon', { points: pts.join(' '), fill: s.accentColor }, root);
        svg('circle', { r: 42, fill: s.accentColor, stroke: 'rgba(0,0,0,0.18)', 'stroke-width': 1.5 }, root);
        svg('circle', { r: 35, fill: 'none', stroke: 'rgba(255,255,255,0.75)', 'stroke-width': 1.2, 'stroke-dasharray': '3 3' }, root);
        const star = [];
        for (let i = 0; i < 10; i++) {
            const r = i % 2 ? 8 : 19, a = (Math.PI * i) / 5;
            star.push(`${(Math.sin(a) * r).toFixed(2)},${(-Math.cos(a) * r).toFixed(2)}`);
        }
        svg('polygon', { points: star.join(' '), fill: 'rgba(255,255,255,0.92)' }, root);
        return root;
    }

    // ---- recoloured backgrounds ---------------------------------------------------
    // Line-art frames are stored as black masks; they are tinted on a canvas (cached)
    // so the frame follows the template's colours. Call prepare() before render().

    const tinted = new Map();

    function tintKey(s) {
        if (!s.backgroundImage || !s.backgroundTint) return null;
        const color = s.backgroundTint === 'accent' ? s.accentColor : s.primaryColor;
        return { key: `${s.backgroundImage}|${color}`, color };
    }

    function loadImage(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
        });
    }

    /** Makes sure everything render() needs is ready (currently: tinted frames). */
    async function prepare(template) {
        const t = tintKey(template.style || {});
        if (!t || tinted.has(t.key)) return;
        const pending = (async () => {
            const img = await loadImage(template.style.backgroundImage);
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            ctx.globalCompositeOperation = 'source-in';
            ctx.fillStyle = t.color;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/png');
        })();
        tinted.set(t.key, pending);
        try {
            tinted.set(t.key, await pending);
        } catch {
            tinted.delete(t.key);
        }
    }

    function backgroundUrl(s) {
        const t = tintKey(s);
        if (!t) return s.backgroundImage;
        const v = tinted.get(t.key);
        return typeof v === 'string' ? v : s.backgroundImage;
    }

    // ---- render ---------------------------------------------------------------

    /** Placeholder text shown in edit mode for empty fields. */
    const PLACEHOLDERS = {
        organization: 'Add organisation', heading: 'Add heading', subheading: 'Add subheading',
        presentedText: 'Add intro line', recipientName: 'Recipient name', body: 'Add a description',
        signer2Name: 'Add signer', signer2Title: 'Title',
    };

    /**
     * Builds an unscaled certificate element.
     * @param template  { style, content }
     * @param data      values that override template.content (recipientName, body, date, ...)
     * @param opts      { editable: mark text with data-edit for inline editing,
     *                    placeholders: show clickable placeholders for empty fields }
     */
    function render(template, data = {}, opts = {}) {
        const s = template.style || {};
        const c = { ...(template.content || {}), ...data };
        const { w, h } = size(s);
        const layout = s.layout || 'classic';
        const date = c.date || formatDate();
        const certId = c.certificateId || newId();
        const tokens = { name: c.recipientName || '', date, id: certId, org: c.organization || '' };
        const fill = v => String(v || '').replace(/\{(name|date|id|org)\}/gi, (_, k) => tokens[k.toLowerCase()]);

        const root = el('div', 'cert');
        root.dataset.layout = layout;
        root.dataset.orient = h > w ? 'portrait' : 'landscape';
        root.dataset.align = s.textAlign === 'left' ? 'left' : 'center';
        root.dataset.scriptName = String(SCRIPT_FONTS.includes(s.nameFont));
        let [pt, pr, pb, pl] = padding(layout, w, h);
        const inset = Math.max(0, Math.min(30, s.contentInset || 0)) / 100;
        if (inset) {
            pt = Math.max(pt, Math.round(h * inset)); pb = Math.max(pb, Math.round(h * inset));
            pl = Math.max(pl, Math.round(w * inset)); pr = Math.max(pr, Math.round(w * inset));
        }
        const offset = Math.round(((s.contentOffset || 0) / 100) * h);
        Object.assign(root.style, { width: `${w}px`, height: `${h}px` });
        const vars = {
            '--c-primary': s.primaryColor, '--c-accent': s.accentColor,
            '--c-text': s.textColor, '--c-bg': s.backgroundColor,
            '--c-text-soft': rgba(s.textColor, 0.78), '--c-text-faint': rgba(s.textColor, 0.5),
            '--f-heading': fontStack(s.headingFont), '--f-name': fontStack(s.nameFont), '--f-body': fontStack(s.bodyFont),
            '--scale': String((s.contentScale || 100) / 100),
            '--pad-t': `${pt + offset}px`, '--pad-r': `${pr}px`, '--pad-b': `${pb - offset}px`, '--pad-l': `${pl}px`,
        };
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);

        if (s.backgroundImage) {
            const bg = el('div', 'cert-bg');
            bg.style.backgroundImage = `url("${backgroundUrl(s)}")`;
            if (s.backgroundFit === 'stretch') bg.style.backgroundSize = '100% 100%';
            root.appendChild(bg);
        }
        root.appendChild(decorations(layout, s, w, h));

        const body = el('div', 'cert-body');
        if (s.logoImage) {
            const img = el('img', 'cert-logo');
            img.src = s.logoImage;
            img.alt = '';
            body.appendChild(img);
        }
        const editable = !!opts.editable;
        /** Marks a node as the on-page view of content field `key` (edit mode only). */
        const tag = (node, key, empty) => {
            if (editable && key) {
                node.dataset.edit = key;
                node.title = 'Click to edit';
                if (empty) node.classList.add('cert-ph');
            }
            return node;
        };
        /** Text for a field, or its placeholder when empty and placeholders are on. */
        const text = (key, value, filled = true) => {
            if (value) return { value: filled ? fill(value) : value, empty: false };
            if (editable && opts.placeholders && PLACEHOLDERS[key]) return { value: PLACEHOLDERS[key], empty: true };
            return null;
        };
        const add = (cls, key, tagName = 'div') => {
            const t = text(key, c[key]);
            if (t) body.appendChild(tag(el(tagName, cls, t.value), key, t.empty));
        };
        add('cert-org', 'organization');
        add('cert-heading', 'heading', 'h1');
        add('cert-sub', 'subheading');
        add('cert-presented', 'presentedText');
        add('cert-name', 'recipientName');
        body.appendChild(el('div', 'cert-rule'));
        add('cert-text', 'body', 'p');

        const items = [];
        const signBlock = (top, topKey, label, labelKey, isSignature, empty = false) => {
            const b = el('div', 'cert-sign');
            b.appendChild(tag(el('div', 'cert-sign-top' + (isSignature ? ' is-signature' : ''), top), topKey, empty));
            b.appendChild(el('div', 'cert-sign-line'));
            b.appendChild(tag(el('div', 'cert-sign-label', label), labelKey, empty));
            return b;
        };
        items.push(signBlock(fill(date), 'date', 'Date', null, false));
        if (c.signer1Name || c.signer1Title || (editable && opts.placeholders)) {
            items.push(signBlock(c.signer1Name || (editable && opts.placeholders ? 'Add signer' : ''), 'signer1Name',
                c.signer1Title || 'Signature', 'signer1Title', true, !c.signer1Name && !c.signer1Title));
        }
        if (c.signer2Name || c.signer2Title) {
            items.push(signBlock(c.signer2Name, 'signer2Name', c.signer2Title || 'Signature', 'signer2Title', true));
        } else if (editable && opts.placeholders) {
            items.push(signBlock(PLACEHOLDERS.signer2Name, 'signer2Name', PLACEHOLDERS.signer2Title, 'signer2Title', true, true));
        }
        const isCredential = layout === 'credential';
        if (s.showSeal && !isCredential) items.splice(Math.ceil(items.length / 2), 0, seal(s));
        const footer = el('div', 'cert-footer');
        items.forEach(i => footer.appendChild(i));
        body.appendChild(footer);
        root.appendChild(body);

        if (isCredential) {
            const side = el('div', 'cert-side');
            if (s.showSeal) side.appendChild(seal(s, true));
            const fact = (label, value, key) => {
                const f = el('div', 'cert-fact');
                f.appendChild(el('div', 'cert-fact-label', label));
                f.appendChild(tag(el('div', 'cert-fact-value', value), key));
                side.appendChild(f);
            };
            fact('Issued', fill(date), 'date');
            if (c.showCertificateId !== false) fact('Credential ID', certId);
            if (c.organization) fact('Issued by', fill(c.organization), 'organization');
            root.appendChild(side);
        } else if (c.showCertificateId !== false) {
            const idEl = el('div', 'cert-id', `Certificate ID: ${certId}`);
            // Keep the ID inside image frames: halfway between the border and the text.
            if (inset) idEl.style.bottom = `${Math.round(h * inset * 0.55)}px`;
            root.appendChild(idEl);
        }
        return root;
    }

    // ---- preview fitting ---------------------------------------------------

    const observers = new WeakMap();

    /** Puts a certificate into `viewport`, scaled to fit its width (and optional max height). */
    function mount(viewport, certEl) {
        let stage = viewport.querySelector(':scope > .cert-stage');
        if (!stage) {
            stage = el('div', 'cert-stage');
            viewport.appendChild(stage);
        }
        stage.replaceChildren(certEl);
        fit(viewport);
        if (!observers.has(viewport) && 'ResizeObserver' in window) {
            const ro = new ResizeObserver(() => fit(viewport));
            ro.observe(viewport);
            observers.set(viewport, ro);
        }
    }

    function fit(viewport) {
        const stage = viewport.querySelector(':scope > .cert-stage');
        const cert = stage && stage.firstElementChild;
        if (!cert) return;
        const w = parseFloat(cert.style.width), h = parseFloat(cert.style.height);
        const cs = getComputedStyle(viewport);
        const availW = viewport.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const maxH = parseFloat(viewport.dataset.maxHeight || '0') ||
            (viewport.clientHeight ? viewport.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) : 0);
        let scale = availW / w;
        if (viewport.dataset.fit === 'contain' && maxH > 0) scale = Math.min(scale, maxH / h);
        scale = Math.max(0.05, Math.min(scale, 1));
        cert.style.transform = `scale(${scale})`;
        cert.style.transformOrigin = 'top left';
        stage.style.width = `${w * scale}px`;
        stage.style.height = `${h * scale}px`;
    }

    // ---- export ---------------------------------------------------------------

    async function whenReady(node) {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        await Promise.all([...node.querySelectorAll('img')].map(img =>
            img.decode ? img.decode().catch(() => {}) : Promise.resolve()));
    }

    /** prepare() + render() + mount() in one step. */
    async function show(viewport, template, data, opts) {
        await prepare(template);
        mount(viewport, render(template, data, opts));
    }

    async function toCanvas(template, data, pixelRatio = 2) {
        if (!window.html2canvas) throw new Error('The export library did not load.');
        await prepare(template);
        const host = el('div');
        Object.assign(host.style, { position: 'fixed', left: '-20000px', top: '0', pointerEvents: 'none' });
        const node = render(template, data);
        host.appendChild(node);
        document.body.appendChild(host);
        try {
            await whenReady(node);
            return await window.html2canvas(node, {
                scale: pixelRatio, backgroundColor: null, logging: false, useCORS: true,
                width: parseFloat(node.style.width), height: parseFloat(node.style.height),
            });
        } finally {
            host.remove();
        }
    }

    const safeName = s => (String(s || 'certificate').trim().replace(/[^\p{L}\p{N}\-_ ]+/gu, '').replace(/\s+/g, '-') || 'certificate').slice(0, 60);

    function download(href, filename) {
        const a = el('a');
        a.href = href;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
    }

    async function downloadPng(template, data, filename) {
        const canvas = await toCanvas(template, data, 2);
        const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
        const url = URL.createObjectURL(blob);
        download(url, `${safeName(filename)}.png`);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    /** One page per entry in `list` (each entry is a data override object). */
    async function downloadPdf(template, list, filename, onProgress) {
        if (!window.jspdf) throw new Error('The PDF library did not load.');
        const s = template.style || {};
        const orientation = s.orientation === 'portrait' ? 'portrait' : 'landscape';
        const pdf = new window.jspdf.jsPDF({ orientation, unit: 'mm', format: PDF_FORMAT[s.pageSize] || 'a4', compress: true });
        const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
        for (let i = 0; i < list.length; i++) {
            const canvas = await toCanvas(template, list[i], 2);
            if (i > 0) pdf.addPage();
            pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, pw, ph, undefined, 'FAST');
            if (onProgress) onProgress(i + 1, list.length);
            await new Promise(r => setTimeout(r, 0)); // keep the page responsive
        }
        pdf.save(`${safeName(filename)}.pdf`);
    }

    /** Opens the browser print dialog with one certificate per page, at real size. */
    async function print(template, list) {
        const s = template.style || {};
        const root = document.getElementById('print-root') || document.body.appendChild(Object.assign(el('div'), { id: 'print-root' }));
        await prepare(template);
        root.replaceChildren(...list.map(d => render(template, d)));
        let pageStyle = document.getElementById('print-page-style');
        if (!pageStyle) {
            pageStyle = el('style');
            pageStyle.id = 'print-page-style';
            document.head.appendChild(pageStyle);
        }
        const sizeName = s.pageSize === 'Letter' ? 'letter' : 'A4';
        pageStyle.textContent = `@page { size: ${sizeName} ${s.orientation === 'portrait' ? 'portrait' : 'landscape'}; margin: 0; }`;
        await whenReady(root);
        window.print();
    }

    return { prepare, render, show, mount, fit, size, formatDate, newId, toCanvas, downloadPng, downloadPdf, print };
})();
