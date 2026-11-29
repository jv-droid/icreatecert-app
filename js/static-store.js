/*
 * Static-site stand-in for the server: keeps custom templates in this browser (IndexedDB)
 * and serves them to the normal page scripts through App.data / App.postJson.
 * Added by tools/export_static.py; the ASP.NET app does not use this file.
 */
(() => {
    'use strict';

    const me = document.currentScript;
    const pageScripts = (me.dataset.scripts || '').split(',').filter(Boolean);
    const builtIn = window.BUILTIN_TEMPLATES;
    const wantedId = new URLSearchParams(location.search).get('id') || '';
    const clone = value => JSON.parse(JSON.stringify(value));
    let db = null;
    let custom = [];

    // ---- storage ---------------------------------------------------------------

    function open() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open('icreatecert', 1);
            req.onupgradeneeded = () => req.result.createObjectStore('templates', { keyPath: 'id' });
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    /** Runs one request and resolves when its transaction has really been committed. */
    function run(mode, work) {
        return new Promise((resolve, reject) => {
            const tx = db.transaction('templates', mode);
            const req = work(tx.objectStore('templates'));
            tx.oncomplete = () => resolve(req.result);
            tx.onerror = tx.onabort = () => reject(tx.error);
        });
    }

    async function load() {
        db = await open();
        custom = await run('readonly', s => s.getAll());
        custom.sort((a, b) => String(b.updatedUtc).localeCompare(String(a.updatedUtc)));
    }

    const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 12);

    async function save(template) {
        if (!db) throw new Error('This browser is blocking storage, so templates cannot be saved here.');
        const t = clone(template);
        t.name = (t.name || '').trim() || 'Untitled template';
        t.category = (t.category || '').trim() || 'My templates';
        // Built-in templates are never overwritten: saving one creates a copy.
        if (!custom.some(c => c.id === t.id)) t.id = newId();
        t.isBuiltIn = false;
        t.updatedUtc = new Date().toISOString();
        try {
            await run('readwrite', s => s.put(t));
        } catch (err) {
            throw new Error(err && err.name === 'QuotaExceededError'
                ? 'Browser storage is full. Delete a template or use smaller images.'
                : 'The template could not be saved in this browser.');
        }
        custom = [t, ...custom.filter(c => c.id !== t.id)];
        return { id: t.id, name: t.name };
    }

    // ---- what the page scripts ask for ---------------------------------------------

    const all = () => [...custom, ...builtIn];

    function missing() {
        App.toast('That template is not saved in this browser.', true);
    }

    /** Same rules as TemplatesController.Designer. */
    function designerTemplate(blank) {
        if (!wantedId) return blank;
        const found = all().find(t => t.id === wantedId);
        if (!found) { missing(); return blank; }
        const t = clone(found);
        if (found.isBuiltIn) Object.assign(t, { id: '', name: `${found.name} (copy)`, isBuiltIn: false });
        return t;
    }

    const readJson = App.data;
    App.data = id => {
        if (id === 'templates-data') return clone(all());
        if (id === 'template-data') return designerTemplate(readJson(id));
        return readJson(id);
    };
    App.postJson = (url, body) => url === '/Templates/Save'
        ? save(body)
        : Promise.reject(new Error('This action is not available on the static site.'));

    // ---- pages -------------------------------------------------------------------

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function setUpHome() {
        const sample = document.querySelector('#template-grid > [data-category]');
        if (!custom.length || !sample) return;

        const total = all().length;
        const allChip = document.querySelector('[data-filter=""]');
        allChip.querySelector('span').textContent = total;
        const chip = el('button', 'chip', 'My templates ');
        chip.type = 'button';
        chip.dataset.filter = '__mine';
        chip.setAttribute('aria-pressed', 'false');
        chip.append(el('span', '', custom.length));
        allChip.after(chip);

        const count = document.getElementById('result-count');
        count.textContent = total;
        count.parentElement.replaceChildren(count, ` of ${total} templates, ${custom.length} of them yours`);

        custom.forEach(t => {
            const card = sample.cloneNode(true);
            card.dataset.category = '__mine';
            card.dataset.search = [t.name, t.description, t.category, t.content.heading, t.content.subheading, t.style.layout]
                .join(' ').toLowerCase();
            card.querySelector('[data-thumb]').dataset.thumb = t.id;
            card.querySelector('.card-title').replaceChildren(t.name + ' ', el('span', 'badge badge-brand', 'Mine'));
            card.querySelector('.card-meta').textContent = 'My templates';
            card.querySelector('.card-desc')?.remove();
            if (t.description) card.querySelector('.card-body').append(el('p', 'card-desc', t.description));

            const [use, edit] = card.querySelectorAll('.card-actions a');
            use.href = `generate.html?id=${encodeURIComponent(t.id)}`;
            edit.href = `designer.html?id=${encodeURIComponent(t.id)}`;
            edit.textContent = 'Edit';

            const form = el('form');
            const del = el('button', 'btn btn-subtle btn-danger btn-sm');
            del.type = 'submit';
            del.title = 'Delete';
            del.setAttribute('aria-label', `Delete ${t.name}`);
            del.innerHTML = '<svg class="icon icon-sm"><use href="#i-trash" /></svg>';
            form.append(del);
            form.addEventListener('submit', async e => {
                e.preventDefault();
                if (!confirm('Delete this template? This cannot be undone.')) return;
                try {
                    await run('readwrite', s => s.delete(t.id));
                    location.reload();
                } catch {
                    App.toast('The template could not be deleted.', true);
                }
            });
            card.querySelector('.card-actions').append(form);
            sample.before(card);
        });
    }

    function setUpGenerate(select) {
        if (custom.length) {
            const group = el('optgroup');
            group.label = 'My templates';
            custom.forEach(t => {
                const option = el('option', '', t.name);
                option.value = t.id;
                group.append(option);
            });
            select.prepend(group);
        }
        const list = all();
        const found = list.find(t => t.id === wantedId);
        if (wantedId && !found) missing();
        select.value = (found || list[0]).id;
    }

    function setUpDesigner(panel) {
        const isMine = custom.some(t => t.id === wantedId);
        panel.querySelector('.panel-head h1').textContent = isMine ? 'Edit template' : 'New template';
    }

    async function start() {
        try {
            await load();
        } catch {
            App.toast('This browser is blocking storage. You can still create certificates, but not save templates.', true);
        }
        const select = document.getElementById('g-template');
        const designer = document.getElementById('designer');
        if (document.getElementById('template-grid')) setUpHome();
        if (select) setUpGenerate(select);
        if (designer) setUpDesigner(designer);

        pageScripts.forEach(src => {
            const s = document.createElement('script');
            s.src = src;
            s.async = false; // keep them in order
            document.body.append(s);
        });
    }

    start();
})();
