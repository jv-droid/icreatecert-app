/*
 * InlineEdit: click text on a certificate preview to edit it in place.
 * The certificate must be rendered with { editable: true } so its text carries data-edit="<field>".
 *
 *   InlineEdit.attach(viewport, {
 *     get(key)        -> the raw value to edit (with {name} tokens, not the filled-in text)
 *     set(key, value) -> called on every keystroke
 *     multiline       -> keys that allow line breaks (Shift+Enter)
 *     isEditable(key) -> optional, false to block a field
 *     onStart(key)    -> optional, editing began
 *     onEnd(key, changed) -> optional, editing finished; re-render the preview here
 *   })
 *
 * Enter (or clicking elsewhere) keeps the change, Esc cancels it.
 */
window.InlineEdit = (() => {
    'use strict';

    const supportsPlaintext = (() => {
        const d = document.createElement('div');
        d.contentEditable = 'plaintext-only';
        return d.contentEditable === 'plaintext-only';
    })();

    /**
     * The typed text, as entered. (innerText would return CSS-transformed text,
     * e.g. capitals for headings styled with text-transform: uppercase.)
     */
    function readText(node) {
        let out = '';
        const walk = n => {
            for (const child of n.childNodes) {
                if (child.nodeType === Node.TEXT_NODE) out += child.nodeValue;
                else if (child.nodeName === 'BR') out += '\n';
                else {
                    if ((child.nodeName === 'DIV' || child.nodeName === 'P') && out && !out.endsWith('\n')) out += '\n';
                    walk(child);
                }
            }
        };
        walk(node);
        return out.replace(/ /g, ' ').replace(/\n+$/, '');
    }

    function selectAll(node) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }

    function attach(viewport, opts) {
        const multiline = new Set(opts.multiline || []);
        let active = null; // { node, key, original }

        viewport.classList.add('is-editable');

        function begin(node) {
            const key = node.dataset.edit;
            if (opts.isEditable && !opts.isEditable(key)) return;
            const original = opts.get(key) ?? '';
            active = { node, key, original };
            node.classList.remove('cert-ph');
            node.classList.add('is-editing');
            node.removeAttribute('title');
            node.textContent = original; // raw value, e.g. "Well done {name}"
            node.contentEditable = supportsPlaintext ? 'plaintext-only' : 'true';
            node.spellcheck = true;
            node.focus();
            selectAll(node);
            if (opts.onStart) opts.onStart(key);
        }

        function end(cancel) {
            if (!active) return;
            const { node, key, original } = active;
            active = null;
            if (cancel) opts.set(key, original);
            node.contentEditable = 'false';
            node.classList.remove('is-editing');
            const changed = !cancel && readText(node) !== original;
            if (opts.onEnd) opts.onEnd(key, changed);
        }

        viewport.addEventListener('click', e => {
            const node = e.target.closest('[data-edit]');
            if (!node || !viewport.contains(node) || node === (active && active.node)) return;
            e.preventDefault();
            if (active) end(false);
            begin(node);
        });

        viewport.addEventListener('input', e => {
            if (active && e.target === active.node) opts.set(active.key, readText(active.node));
        });

        viewport.addEventListener('keydown', e => {
            if (!active || e.target !== active.node) return;
            if (e.key === 'Escape') { e.preventDefault(); end(true); return; }
            if (e.key === 'Enter' && !(multiline.has(active.key) && e.shiftKey)) {
                e.preventDefault();
                end(false);
            }
        });

        // Paste as plain text when the browser has no plaintext-only editing.
        viewport.addEventListener('paste', e => {
            if (!active || supportsPlaintext) return;
            e.preventDefault();
            const t = (e.clipboardData || window.clipboardData).getData('text/plain');
            document.execCommand('insertText', false, multiline.has(active.key) ? t : t.replace(/\s*\n\s*/g, ' '));
        });

        viewport.addEventListener('focusout', e => {
            if (active && e.target === active.node) end(false);
        });

        return {
            isEditing: () => !!active,
            /** Starts editing a field by key, e.g. from a "click to edit" hint. */
            edit(key) {
                const node = viewport.querySelector(`[data-edit="${CSS.escape(key)}"]`);
                if (node) { if (active) end(false); begin(node); }
            },
            /** Outlines the element for `key` (or clears the outline when key is null). */
            highlight(key) {
                viewport.querySelectorAll('.is-selected').forEach(n => n.classList.remove('is-selected'));
                if (key) viewport.querySelectorAll(`[data-edit="${CSS.escape(key)}"]`).forEach(n => n.classList.add('is-selected'));
            },
        };
    }

    return { attach };
})();
