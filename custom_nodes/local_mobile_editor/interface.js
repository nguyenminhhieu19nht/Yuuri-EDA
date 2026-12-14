// Presentation only. app.js owns the tabs, file validation, editing and storage.
(() => {
    const root = document.documentElement;
    const source = document.getElementById('source-section');
    const picker = document.getElementById('source-file');
    const mode = document.getElementById('edit-mode');
    const dock = document.querySelector('.submit-bar');

    // Register new strings for future preference changes and patch the initial
    // render when a saved Chinese locale loaded before this deferred script.
    const dict = window.ECL_ZH || {};
    for (const node of document.querySelectorAll('[data-zh]')) {
        dict[node.dataset.en] = node.dataset.zh;
        if (root.lang === 'zh') {
            const label = [...node.childNodes].find(child => child.nodeType === Node.TEXT_NODE);
            if (label) label.textContent = node.dataset.zh;
        }
    }
    for (const node of document.querySelectorAll('[data-placeholder-zh]')) {
        dict[node.dataset.placeholderEn] = node.dataset.placeholderZh;
        if (root.lang === 'zh') node.placeholder = node.dataset.placeholderZh;
    }
    function modeLabel() {
        const choice = document.querySelector('[data-edit-choice][aria-pressed="true"] strong');
        if (choice) mode.dataset.caption = choice.textContent;
    }
    const observer = new MutationObserver(modeLabel);
    observer.observe(mode, { attributes: true, attributeFilter: ['data-mode'] });
    observer.observe(root, { attributes: true, attributeFilter: ['lang'] });
    modeLabel();

    source.addEventListener('dragover', event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = picker.disabled ? 'none' : 'copy';
        source.classList.toggle('receiving', !picker.disabled);
    });
    source.addEventListener('dragleave', event => {
        if (!source.contains(event.relatedTarget)) source.classList.remove('receiving');
    });
    source.addEventListener('drop', event => {
        source.classList.remove('receiving');
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        if (picker.disabled || !event.dataTransfer.files.length) return;
        picker.files = event.dataTransfer.files;
        picker.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const links = [...dock.querySelectorAll('[data-jump]')];
    links.forEach(link => link.addEventListener('click', () => {
        const panel = document.getElementById(link.dataset.jump);
        panel.tabIndex = -1;
        panel.focus({ preventScroll: true });
        panel.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }));
    // Reserve the actual space taken by progress, including translated errors.
    new ResizeObserver(() => {
        root.style.setProperty('--dock-height', `${dock.offsetHeight}px`);
    }).observe(dock);
    const run = document.getElementById('run');
    run.addEventListener('click', event => {
        if (!run.classList.contains('is-muted')) return;
        event.preventDefault();
        if (!document.getElementById('source-empty').hidden) picker.click();
        else document.getElementById('prompt').focus();
    });
})();
