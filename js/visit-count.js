/*
 * Shows the total number of visits in the footer. Needs "Allow adding visitor counts on your
 * website" in the GoatCounter settings; until then, or if the counter is blocked, it shows nothing.
 * Added by tools/export_static.py.
 */
(async () => {
    'use strict';
    const node = document.getElementById('visit-count');
    try {
        const res = await fetch(`${node.dataset.counter}/TOTAL.json`);
        if (!res.ok) return;
        const count = String((await res.json()).count ?? '').trim();
        if (!/\d/.test(count) || count === '0') return;
        node.textContent = ` · ${count} ${count === '1' ? 'visit' : 'visits'}`;
    } catch { /* no counter: leave the footer as it is */ }
})();
