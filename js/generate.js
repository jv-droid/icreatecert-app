/* Certificate generator: one recipient or a list, exported as PDF / PNG / print. */
(() => {
    'use strict';

    const MAX_BULK = 500;
    const templates = App.data('templates-data');
    const $ = id => document.getElementById(id);
    const preview = $('preview');
    const fields = [...document.querySelectorAll('[data-field]')];
    const progress = $('g-progress');
    let template = templates.find(t => t.id === $('g-template').value) || templates[0];
    let mode = 'single';
    let frame = 0;

    const names = () => $('g-names').value.split(/\r?\n/).map(s => s.split('\t')[0].trim()).filter(Boolean).slice(0, MAX_BULK);

    function shared() {
        const data = {};
        fields.forEach(f => { data[f.dataset.field] = f.value; });
        if (!data.date) data.date = Cert.formatDate();
        return data;
    }

    /** Every certificate to produce, each with its own ID. */
    function items() {
        const base = shared();
        const list = mode === 'bulk' ? names() : [$('g-name').value.trim() || template.content.recipientName];
        return list.map(name => ({ ...base, recipientName: name, certificateId: Cert.newId() }));
    }

    function fillFromTemplate() {
        fields.forEach(f => { f.value = template.content[f.dataset.field] || ''; });
        if (!$('g-date').value) $('g-date').value = Cert.formatDate();
        $('g-title').textContent = template.name;
        $('g-edit-link').href = `designer.html?id=${encodeURIComponent(template.id)}`;
    }

    function updateUi() {
        const n = names().length;
        $('g-count').textContent = `${n} ${n === 1 ? 'name' : 'names'}${n >= MAX_BULK ? ` (limit is ${MAX_BULK})` : ''}. You can paste a column from Excel.`;
        const count = mode === 'bulk' ? n : 1;
        $('btn-pdf').querySelector('span').textContent = mode === 'bulk' ? `Download PDF (${n})` : 'Download PDF';
        $('btn-pdf').disabled = $('btn-print').disabled = count === 0;
        $('btn-png').disabled = mode === 'bulk';
        $('btn-png').title = mode === 'bulk' ? 'PNG export is for one certificate at a time' : 'Download PNG image';
        $('g-status').textContent = mode === 'bulk' ? (n ? `Previewing 1 of ${n}` : 'Add names to preview') : 'Preview';
    }

    function refresh() {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            updateUi();
            if (editor.isEditing()) return; // never re-render under the cursor
            const first = items()[0] || { ...shared(), recipientName: template.content.recipientName };
            Cert.show(preview, template, first, { editable: true }).then(() => editor.highlight(focusedKey));
        });
    }

    // ---- editing on the certificate ----------------------------------------------
    // Clicking text on the preview edits the matching field on the left.

    const fieldFor = key => key === 'recipientName' ? $('g-name') : document.querySelector(`[data-field="${key}"]`);

    const editor = InlineEdit.attach(preview, {
        get: key => {
            const f = fieldFor(key);
            return key === 'recipientName' ? (f.value || '') : (f ? f.value : '');
        },
        set: (key, value) => {
            const f = fieldFor(key);
            if (f) f.value = value;
            updateUi();
        },
        isEditable: key => {
            if (key === 'recipientName' && mode === 'bulk') {
                App.toast('In "Many people" mode the names come from your list.');
                return false;
            }
            return !!fieldFor(key);
        },
        multiline: ['body'],
        onStart: key => {
            const f = fieldFor(key);
            const more = f && f.closest('details');
            if (more) more.open = true;
            if (f) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        },
        onEnd: () => refresh(),
    });

    // Focusing a box on the left outlines its text on the certificate.
    const keyOf = f => f.id === 'g-name' ? 'recipientName' : f.dataset.field;
    let focusedKey = null;
    [$('g-name'), ...fields].forEach(f => {
        f.addEventListener('focus', () => { focusedKey = keyOf(f); editor.highlight(focusedKey); });
        f.addEventListener('blur', () => { focusedKey = null; editor.highlight(null); });
    });

    // ---- events ----------------------------------------------------------------

    $('g-template').addEventListener('change', e => {
        template = templates.find(t => t.id === e.target.value) || templates[0];
        history.replaceState(null, '', `generate.html?id=${encodeURIComponent(template.id)}`);
        fillFromTemplate();
        refresh();
    });

    [$('g-name'), $('g-names'), ...fields].forEach(f => f.addEventListener('input', refresh));

    document.querySelectorAll('[role="tab"]').forEach(tab => tab.addEventListener('click', () => {
        mode = tab.id === 'tab-bulk' ? 'bulk' : 'single';
        document.querySelectorAll('[role="tab"]').forEach(t => {
            const on = t === tab;
            t.setAttribute('aria-selected', String(on));
            $(t.getAttribute('aria-controls')).hidden = !on;
        });
        refresh();
    }));

    async function busy(work) {
        const buttons = document.querySelectorAll('.panel-foot .btn');
        buttons.forEach(b => (b.disabled = true));
        try {
            await work();
        } catch (err) {
            App.toast(err.message || 'Something went wrong.', true);
        } finally {
            progress.hidden = true;
            buttons.forEach(b => (b.disabled = false));
            updateUi(); // re-applies the disabled state that depends on the mode
        }
    }

    $('btn-pdf').addEventListener('click', () => busy(async () => {
        const list = items();
        if (!list.length) return;
        const bar = progress.firstElementChild;
        progress.hidden = list.length < 2;
        bar.style.width = '0';
        const filename = list.length === 1 ? `${list[0].recipientName} certificate` : `${template.name} certificates`;
        await Cert.downloadPdf(template, list, filename, (done, total) => {
            bar.style.width = `${(done / total) * 100}%`;
            $('g-status').textContent = `Creating ${done} of ${total}...`;
        });
        App.toast(list.length === 1 ? 'Your PDF is ready.' : `Created a PDF with ${list.length} certificates.`);
    }));

    $('btn-png').addEventListener('click', () => busy(async () => {
        const [item] = items();
        await Cert.downloadPng(template, item, `${item.recipientName} certificate`);
    }));

    $('btn-print').addEventListener('click', () => busy(() => Cert.print(template, items())));

    fillFromTemplate();
    refresh();
})();
