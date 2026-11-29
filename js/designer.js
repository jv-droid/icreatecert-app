/*
 * Template designer: two-way binding between the settings panel and the live preview,
 * plus editing text directly on the certificate, and undo / redo.
 */
(() => {
    'use strict';

    const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
    const state = App.data('template-data');
    const preview = document.getElementById('preview');
    const status = document.getElementById('status');
    const panel = document.getElementById('designer');
    const RENDER_OPTS = { editable: true, placeholders: true };
    let dirty = false;
    let frame = 0;
    let selectedKey = null;

    // ---- binding helpers -------------------------------------------------------

    const get = path => path.split('.').reduce((o, k) => (o == null ? o : o[k]), state);
    const set = (path, value) => {
        const keys = path.split('.');
        const last = keys.pop();
        keys.reduce((o, k) => (o[k] ??= {}), state)[last] = value;
    };

    function readInput(input) {
        if (input.type === 'checkbox') return input.checked;
        if (input.type === 'range' || input.type === 'number') return Number(input.value);
        if (input.type === 'color') return input.value.toUpperCase();
        return input.value;
    }

    function writeInput(input, value) {
        if (input.type === 'radio') input.checked = input.value === String(value ?? '');
        else if (input.type === 'checkbox') input.checked = !!value;
        else if (input.type === 'color') input.value = String(value || '#000000').toLowerCase();
        else input.value = value ?? '';
        syncDecorations(input);
    }

    function syncDecorations(input) {
        if (input.type === 'color') {
            const code = input.parentElement.querySelector('code');
            if (code) code.textContent = input.value;
        }
        if (input.type === 'range') {
            const out = input.parentElement.querySelector('output');
            if (out) out.textContent = input.value + (out.dataset.suffix || '');
        }
    }

    const inputFor = path => panel.querySelector(`[data-bind="${path}"]:not([type="radio"])`);

    function setStatus(text) { status.textContent = text; }

    function changed() {
        if (!dirty) { dirty = true; setStatus('Unsaved changes'); }
        scheduleSnapshot();
    }

    function refresh() {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(async () => {
            if (editor.isEditing()) return; // never re-render under the cursor
            await Cert.show(preview, state, {}, RENDER_OPTS);
            editor.highlight(selectedKey);
        });
    }

    // ---- tabs ----------------------------------------------------------------------

    const tabs = [...panel.querySelectorAll('.panel-tabs [role="tab"]')];
    function openTab(id) {
        tabs.forEach(t => {
            const on = t.id === id;
            t.setAttribute('aria-selected', String(on));
            document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
        });
    }
    tabs.forEach(t => t.addEventListener('click', () => openTab(t.id)));

    /** Shows the panel field for a content key and briefly flashes it. */
    function revealField(key) {
        const input = inputFor(`content.${key}`);
        if (!input) return;
        openTab('tab-text');
        const field = input.closest('.field');
        field.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        field.classList.add('is-flash');
        setTimeout(() => field.classList.remove('is-flash'), 900);
    }

    // ---- inputs ------------------------------------------------------------------

    panel.querySelectorAll('[data-bind]').forEach(input => {
        syncDecorations(input);
        const evt = input.type === 'radio' || input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'input';
        input.addEventListener(evt, () => {
            if (input.type === 'radio' && !input.checked) return;
            set(input.dataset.bind, readInput(input));
            syncDecorations(input);
            changed();
            refresh();
        });
        // Focusing a wording field outlines that text on the certificate.
        const m = /^content\.(.+)$/.exec(input.dataset.bind);
        if (m) {
            input.addEventListener('focus', () => { selectedKey = m[1]; editor.highlight(selectedKey); });
            input.addEventListener('blur', () => { if (selectedKey === m[1]) { selectedKey = null; editor.highlight(null); } });
        }
    });

    // Colour presets
    panel.querySelectorAll('[data-palette]').forEach(btn => btn.addEventListener('click', () => {
        const [p, a, t, b] = btn.dataset.palette.split(',');
        const map = { primaryColor: p, accentColor: a, textColor: t, backgroundColor: b };
        for (const [key, value] of Object.entries(map)) {
            state.style[key] = value;
            const input = inputFor(`style.${key}`);
            if (input) writeInput(input, value);
        }
        changed();
        refresh();
    }));

    // Image uploads (stored in the template as data URLs)
    const imageViews = [];
    panel.querySelectorAll('[data-image]').forEach(box => {
        const path = box.dataset.image;
        const thumb = box.querySelector('.upload-thumb');
        const meta = box.querySelector('[data-meta]');
        const defaultMeta = meta.textContent;
        const file = box.querySelector('input[type="file"]');
        const remove = box.querySelector('[data-remove]');

        const show = () => {
            const url = get(path);
            thumb.style.backgroundImage = url ? `url("${url}")` : '';
            thumb.classList.toggle('has-image', !!url);
            remove.hidden = !url;
            if (!url) meta.textContent = defaultMeta;
        };
        imageViews.push(show);

        file.addEventListener('change', () => {
            const f = file.files && file.files[0];
            file.value = '';
            if (!f) return;
            if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type)) { App.toast('Please choose a PNG, JPG, WebP or SVG image.', true); return; }
            if (f.size > MAX_IMAGE_BYTES) { App.toast('That image is larger than 2 MB. Please use a smaller file.', true); return; }
            const reader = new FileReader();
            reader.onload = () => {
                set(path, reader.result);
                meta.textContent = f.name;
                // An imported design usually wants the plain "image" layout.
                if (path === 'style.backgroundImage' && state.style.layout !== 'image') {
                    state.style.layout = 'image';
                    syncInputs();
                    App.toast('Switched to the "Your image" layout so your design shows clearly.');
                }
                show(); changed(); refresh();
            };
            reader.onerror = () => App.toast('Could not read that file.', true);
            reader.readAsDataURL(f);
        });

        remove.addEventListener('click', () => { set(path, ''); show(); changed(); refresh(); });
        show();
    });

    /** Puts every panel control back in line with `state` (after undo / redo). */
    function syncInputs() {
        panel.querySelectorAll('[data-bind]').forEach(input => writeInput(input, get(input.dataset.bind)));
        imageViews.forEach(show => show());
    }

    // ---- editing on the certificate ---------------------------------------------------

    const editor = InlineEdit.attach(preview, {
        get: key => state.content[key] ?? '',
        set: (key, value) => {
            state.content[key] = value;
            const input = inputFor(`content.${key}`);
            if (input) input.value = value;
            changed();
        },
        multiline: ['body'],
        onStart: key => { selectedKey = key; revealField(key); },
        onEnd: () => { selectedKey = null; refresh(); },
    });

    // ---- undo / redo --------------------------------------------------------------------

    const undoStack = [JSON.stringify(state)];
    let undoPos = 0;
    let snapTimer = 0;
    const btnUndo = document.getElementById('btn-undo');
    const btnRedo = document.getElementById('btn-redo');

    function updateHistoryButtons() {
        btnUndo.disabled = undoPos === 0;
        btnRedo.disabled = undoPos >= undoStack.length - 1;
    }

    function snapshot() {
        clearTimeout(snapTimer);
        const json = JSON.stringify(state);
        if (json === undoStack[undoPos]) return;
        undoStack.splice(undoPos + 1);
        undoStack.push(json);
        if (undoStack.length > 100) undoStack.shift();
        undoPos = undoStack.length - 1;
        updateHistoryButtons();
    }

    /** Typing is grouped: one undo step per pause of half a second. */
    function scheduleSnapshot() {
        clearTimeout(snapTimer);
        snapTimer = setTimeout(snapshot, 500);
    }

    function restore(pos) {
        const saved = JSON.parse(undoStack[pos]);
        const id = state.id; // keep the saved id even when undoing past the first save
        for (const k of Object.keys(state)) delete state[k];
        Object.assign(state, saved, { id: id || saved.id });
        undoPos = pos;
        syncInputs();
        updateHistoryButtons();
        if (!dirty) { dirty = true; setStatus('Unsaved changes'); }
        refresh();
    }

    function undo() { snapshot(); if (undoPos > 0) restore(undoPos - 1); }
    function redo() { snapshot(); if (undoPos < undoStack.length - 1) restore(undoPos + 1); }

    btnUndo.addEventListener('click', undo);
    btnRedo.addEventListener('click', redo);

    // ---- actions -------------------------------------------------------------------

    async function save() {
        const btn = document.getElementById('btn-save');
        btn.disabled = true;
        setStatus('Saving...');
        try {
            snapshot();
            const result = await App.postJson('/Templates/Save', state);
            const wasNew = !state.id;
            state.id = result.id;
            dirty = false;
            setStatus('All changes saved');
            if (wasNew) history.replaceState(null, '', `designer.html?id=${encodeURIComponent(result.id)}`);
            App.toast(`Saved "${result.name}".`);
            return true;
        } catch (err) {
            setStatus('Not saved');
            App.toast(err.message || 'Saving failed.', true);
            return false;
        } finally {
            btn.disabled = false;
        }
    }

    document.getElementById('btn-save').addEventListener('click', save);

    document.getElementById('btn-generate').addEventListener('click', async () => {
        if ((dirty || !state.id) && !(await save())) return;
        dirty = false;
        location.href = `generate.html?id=${encodeURIComponent(state.id)}`;
    });

    document.getElementById('btn-sample').addEventListener('click', async e => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
            await Cert.downloadPdf(state, [{}], `${state.name || 'certificate'}-sample`);
        } catch (err) {
            App.toast(err.message || 'Export failed.', true);
        } finally {
            btn.disabled = false;
        }
    });

    document.addEventListener('keydown', e => {
        if (!(e.ctrlKey || e.metaKey)) return;
        const k = e.key.toLowerCase();
        if (k === 's') { e.preventDefault(); save(); return; }
        // Inside a text field the browser's own undo applies to what you are typing.
        const typing = e.target.closest('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]');
        if (typing) return;
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    });

    window.addEventListener('beforeunload', e => {
        if (dirty) { e.preventDefault(); e.returnValue = ''; }
    });

    syncInputs();
    setStatus(state.id ? 'Saved' : 'Not saved yet');
    updateHistoryButtons();
    refresh();
})();
