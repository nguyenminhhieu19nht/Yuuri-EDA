// Controls for a single edit. Reference choices travel with the image when reordered.
(() => {
    const panel = document.querySelector('#studio-tools');
    const t = (vi, en, zh) => document.documentElement.lang === 'zh' ? zh : text(vi, en);
    const roles = {
        reference: ['Tham chiếu', 'Reference', '参考'],
        style: ['Phong cách', 'Style', '风格'],
        color: ['Bảng màu', 'Palette', '色调'],
        texture: ['Chất liệu', 'Texture', '材质'],
        identity: ['Nhận diện', 'Identity', '身份'],
        pose: ['Tư thế', 'Pose', '姿势'],
        structure: ['Bố cục', 'Structure', '构图'],
        lineart: ['Nét vẽ', 'Line art', '线稿'],
        background: ['Phông nền', 'Background', '背景'],
        outfit: ['Trang phục', 'Outfit', '服装'],
        object: ['Đồ vật', 'Object', '物体'],
    };
    function addControl(details, image, busy) {
        const select = document.createElement('select');
        select.className = 'studio-role';
        select.disabled = busy;
        select.setAttribute('aria-label', `${t('Vai trò', 'Reference role', '参考用途')} · ${image.name}`);
        for (const [key, title] of Object.entries(roles)) select.add(new Option(t(...title), key));
        select.value = Object.hasOwn(roles, image.refRole) ? image.refRole : 'reference';
        select.addEventListener('change', () => {
            image.refRole = select.value;
            save();
            scheduleForecast();
        });
        details.append(select);
    }

    const profiles = [
        [['Tinh chỉnh', 'Retouch', '微调'], 40, true, true],
        [['Đổi chất liệu', 'Restyle', '换材质'], 66, true, false],
        [['Sáng tạo', 'Reimagine', '重构'], 88, false, false],
    ];
    function refresh(tab) {
        navigate(tab);
        panel.hidden = !tab?.images.length || tab.editMode === 'text';
        if (panel.hidden) return;
        const row = document.createElement('div');
        row.className = 'studio-pills';
        function button(label, apply) {
            const control = document.createElement('button');
            control.type = 'button';
            control.disabled = tab.busy;
            control.textContent = label;
            control.onclick = () => {
                if (tab !== selected() || tab.busy) return;
                storeEditor();
                apply();
                save();
                render();
                scheduleForecast();
            };
            row.append(control);
        }
        panel.replaceChildren(row);
        const explain = document.createElement('p');
        if (tab.mode === 'sequence' && tab.images.length > 1) {
            button(t('Dùng ảnh 2+ làm tham chiếu', 'Use images 2+ as references', '用其余图片作参考'), () => { tab.mode = 'combine'; });
            explain.textContent = t('Album đang xử lý từng ảnh riêng. Chuyển sang ghép để lấy màu, phong cách hoặc tư thế từ ảnh khác.', 'Album edits each image separately. Combine to borrow a palette, style or pose.', '相册会逐张处理。合并可参考色调、风格或姿势。');
        } else if (tab.editMode === 'manual') {
            for (const [name, strength, subject, structure] of profiles) {
                button(`${t(...name)} · ${strength}%`, () => {
                    Object.assign(tab, {denoise: strength, subject, structure, vlmStrength: false});
                });
            }
            explain.textContent = t('40% giữ chủ thể và bố cục. 66% giữ chủ thể. 88% mở cả hai khóa để thay đổi nhiều hơn.', '40% locks subject and layout. 66% locks the subject. 88% releases both for larger changes.', '40% 锁定主体和构图，66% 锁定主体，88% 解除两项锁定。');
        }
        if (explain.textContent) panel.append(explain);
        if (tab.mode === 'combine' && (tab.images.length > 1 || tab.extraGroups.some(group => group.images.length))) {
            const label = document.createElement('label');
            const toggle = document.createElement('input');
            toggle.type = 'checkbox';
            toggle.checked = tab.shareReferences === true;
            toggle.disabled = tab.busy || tab.editMode === 'direct' || !vlmRolesOn(tab);
            toggle.onchange = () => { tab.shareReferences = toggle.checked; save(); };
            label.append(toggle, t('Cho VLM đã cấu hình xem thêm ảnh tham chiếu nếu đủ bộ nhớ', 'Allow the configured VLM to see extra references when memory permits', '内存允许时向已配置的视觉模型发送参考图'));
            panel.append(label);
        }
        panel.hidden = !row.childElementCount && panel.childElementCount === 1;
    }
    const home = $('#start-photo');
    const dock = $('#photo-dock');
    const stage = $('#photo-stage');
    const spaces = new WeakMap();
    function navigate(tab, target) {
        if (!tab) return;
        const active = tab.images.length && tab.editMode !== 'text';
        const masking = tab.editMode === 'manual' && settings.featureMask;
        let space = target || spaces.get(tab) || 'source';
        if (!masking && space === 'mask') space = 'source';
        if (!active) space = tab.editMode === 'text' ? 'text' : 'home';
        if (active) spaces.set(tab, space);
        else spaces.delete(tab);
        dock.hidden = !active;
        home.hidden = space !== 'home';
        document.body.dataset.space = space;
        document.body.classList.toggle('one-tab', tabs.length < 2);
        stage.hidden = !['source','request'].includes(space);
        if (!stage.hidden) {
            const src = tab.images[0].url;
            if ($('#active-photo').getAttribute('src') !== src) $('#active-photo').src = src;
            $('#photo-adjust').disabled = tab.busy;
        } else $('#active-photo').removeAttribute('src');
        for (const button of dock.querySelectorAll('button')) {
            button.hidden = button.dataset.space === 'mask' && !masking;
            button.setAttribute('aria-pressed', String(button.dataset.space === space));
        }
        if (target) {
            if (space === 'mask') {
                tab.toolsHidden = false;
                renderUpgrade(tab);
                scheduleMaskLayout();
            }
            window.scrollTo(0, 0);
        }
    }
    dock.addEventListener('click', e => {
        const button = e.target.closest('[data-space]');
        if (button && button !== document.body) navigate(selected(), button.dataset.space);
    });
    $('#pick-photo').onclick = () => $('#source-file').click();
    $('#start-text').onclick = () => $('[data-edit-choice="text"]').click();
    $('#paste-start').onclick = () => $('#source-paste').click();
    $('#photo-adjust').onclick = () => $('#develop-open').click();
    $('#welcome-split').oninput = e => e.target.parentElement.style.setProperty('--cut', `${e.target.value}%`);
    $('#try-sample').onclick = async e => {
        const tab = selected();
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
            const res = await fetch('/mobile/icons/lake.webp');
            if (!res.ok) throw new Error('Sample unavailable');
            const file = new File([await res.blob()], 'Lake.webp', {type:'image/webp'});
            if (tab === selected() && !tab.images.length) addImages([file]);
        } catch { toast(t('Không thể mở ảnh mẫu.', 'Could not open sample.', '无法打开示例。')); }
        finally { btn.disabled = false; }
    };
    home.ondragover = event => { event.preventDefault(); home.classList.add('receiving'); };
    home.ondragleave = () => home.classList.remove('receiving');
    home.ondrop = event => {
        event.preventDefault();
        home.classList.remove('receiving');
        if (event.dataTransfer.files.length) addImages(event.dataTransfer.files);
    };
    $('#active-photo').onclick = () => openImageViewer($('#active-photo').src, selected().images[0].name);
    window.yuuriReferences = { addControl, refresh, navigate };
    if (selected()) { renderImages(); renderGroups(); }
})();
