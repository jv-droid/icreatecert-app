App.renderThumbs(App.data('templates-data'));
        (() => {
            const cards = [...document.querySelectorAll('#template-grid > [data-category]')];
            const search = document.getElementById('template-search');
            let category = '';
            const apply = () => {
                const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
                let shown = 0;
                cards.forEach(card => {
                    const ok = (!category || card.dataset.category === category) &&
                        words.every(w => card.dataset.search.includes(w));
                    card.hidden = !ok;
                    if (ok) shown++;
                });
                document.querySelector('[data-always]').hidden = !!(category || words.length);
                document.getElementById('result-count').textContent = shown;
                document.getElementById('no-results').hidden = shown > 0;
            };
            document.querySelectorAll('[data-filter]').forEach(chip => chip.addEventListener('click', () => {
                category = chip.dataset.filter;
                document.querySelectorAll('[data-filter]').forEach(c => c.setAttribute('aria-pressed', String(c === chip)));
                apply();
            }));
            search.addEventListener('input', apply);
        })();
