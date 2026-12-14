/* Yuuri-EDA · deterministic local adjustments. Preview and export use the same
   pipeline. History only contains control values, never full-size pixels. */
(() => {
    const t = (vi, en, zh) => language === 'zh' ? zh : text(vi, en);
    const range = [
        ['exposure', 'Phơi sáng', 'Exposure', '曝光'], ['contrast', 'Tương phản', 'Contrast', '对比度'],
        ['highlights', 'Vùng sáng', 'Highlights', '高光'], ['shadows', 'Vùng tối', 'Shadows', '阴影'],
        ['warmth', 'Độ ấm', 'Warmth', '色温'], ['tint', 'Sắc độ', 'Tint', '色调'],
        ['saturation', 'Độ bão hòa', 'Saturation', '饱和度'], ['vibrance', 'Độ rực', 'Vibrance', '自然饱和度'],
        ['vignette', 'Tối viền', 'Vignette', '暗角', 0], ['zoom', 'Phóng to', 'Crop zoom', '裁剪缩放', 0],
        ['x', 'Ngang', 'Horizontal', '水平'], ['y', 'Dọc', 'Vertical', '垂直']
    ];
    const looks = [
        ['Tự nhiên', 'Natural', '自然', {}], ['Trong trẻo', 'Airy', '清透', {exposure:16,shadows:24,highlights:-21,vibrance:24}],
        ['Phim', 'Film', '胶片', {warmth:21,tint:6,contrast:14,saturation:-14,shadows:16,vignette:26}],
        ['Biển xanh', 'Marine', '海洋', {warmth:-25,tint:-9,contrast:17,vibrance:32}],
        ['Đơn sắc', 'Noir', '黑白', {contrast:32,saturation:-100,vignette:40}]
    ];
    const defaults = Object.fromEntries(range.map(([key]) => [key, 0]));
    Object.assign(defaults, {rotation:0, flip:false, ratio:0});
    const tones = range.slice(0,9);
    let state, past, future, image, frame, exporting = false, compare = false, request = 0;
    let drag, before, holdTimer, holding=false;
    const fingers=new Map();
    const dialog = document.createElement('dialog');
    dialog.id = 'develop';
    dialog.setAttribute('aria-labelledby', 'develop-title');
    document.body.append(dialog);
    const find = selector => dialog.querySelector(selector);
    const icons={
        undo:'M9 4 4 9l5 5M4 9h10a6 6 0 0 1 0 12h-2',
        redo:'M15 4l5 5-5 5m5-5H10a6 6 0 0 0 0 12h2',
        close:'M6 6l12 12M18 6 6 18',
        adjust:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
        filters:'M7 8a5 5 0 1 0 10 0 5 5 0 1 0-10 0M3 15a5 5 0 1 0 10 0 5 5 0 1 0-10 0M11 15a5 5 0 1 0 10 0 5 5 0 1 0-10 0',
        crop:'M6 2v14q0 2 2 2h14M2 6h14q2 0 2 2v14',
        compare:'M12 2v20M9 5H5q-2 0-2 2v10q0 2 2 2h4M15 5h4q2 0 2 2v10q0 2-2 2h-4',
        rotate:'M6 2 3 5l3 3M3 5h10a7 7 0 0 1 7 7v1M5 11h10v10H5z',
        flip:'M12 2v20M9 5 2 18h7zM15 5l7 13h-7z',
        reset:'M3 4v6h6M3 10a9 9 0 1 1 1 7',
        copy:'M9 8h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2M3 15V5q0-2 2-2h10M14 11v7m-3.5-3.5h7',
        save:'m5 12 5 5 10-11'
    };
    const btn = (action,label) => `<button type="button" data-do="${action}" aria-label="${label}" title="${label}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[action]}"/></svg><span>${label}</span></button>`;
    function layout() {
        const slider = ([key,vi,en,zh,min=-100]) => `<div class="dev-row">
            <label for="dev-${key}">${t(vi,en,zh)}</label>
            <input type="range" min="${min}" max="100" id="dev-${key}" data-param="${key}">
            <button type="button" data-clear="${key}" aria-label="${t('Đặt lại','Reset','还原')} ${t(vi,en,zh)}"></button></div>`;
        const original = t('Trước','Before','之前'), edited = t('Sau','After','之后');
        dialog.innerHTML = `<section class="dev-grid">
          <header>${btn('close',t('Đóng','Close','关闭'))}<strong id="develop-title">${t('Chỉnh ảnh','Adjust photo','调整照片')}</strong>
            <div class="dev-history">${btn('undo',t('Hoàn tác','Undo','撤销'))}${btn('redo',t('Làm lại','Redo','重做'))}</div></header>
          <div class="dev-stage"><div class="dev-view"><canvas id="dev-preview" aria-label="${t('Xem trước','Preview','预览')}"></canvas></div>
            <div class="dev-bar"><output id="dev-size"></output>
              <label class="dev-split" hidden>${original}<input id="dev-split" type="range" min="0" max="100" value="50">${edited}</label>
              ${btn('compare', `${original} / ${edited}`)}</div>
            <div id="dev-status" role="status"></div><span class="dev-before" hidden>${original}</span></div>
          <aside><div class="dev-nav">${btn('adjust',t('Chỉnh','Adjust','调整'))}${btn('filters',t('Bộ lọc','Filters','滤镜'))}${btn('crop',t('Cắt','Crop','裁剪'))}</div>
           <div class="dev-scroll"><div id="dev-adjust">
            <canvas id="dev-hist" width="256" height="54" aria-label="${t('Biểu đồ độ sáng','Luminance histogram','直方图')}"></canvas>
            ${tones.map(slider).join('')}
            <p>${t('Nhấn giữ ảnh để xem ảnh gốc. Chạm vào số để đặt lại.','Hold the photo to see the original. Tap a value to reset it.','长按查看原图，点击数值复位。')}</p></div>
           <div id="dev-filters" hidden><div class="dev-looks">${looks.map(([vi,en,zh],i)=>`<button type="button" data-do="look${i}"><canvas width="160" height="160" aria-hidden="true"></canvas>${t(vi,en,zh)}</button>`).join('')}</div></div>
           <div id="dev-crop" hidden><div class="dev-frame">
            ${btn('rotate',t('Xoay 90°','Rotate 90°','旋转 90°'))}${btn('flip',t('Lật ngang','Mirror','镜像'))}
            <select aria-label="${t('Tỷ lệ cắt','Crop ratio','裁剪比例')}" id="dev-ratio"><option value="0">${t('Tỷ lệ gốc','Original ratio','原比例')}</option>
            ${['1:1','4:5','5:4','3:2','2:3','4:3','3:4','16:9','9:16'].map(s=>`<option value="${s.split(':')[0]/s.split(':')[1]}">${s}</option>`).join('')}</select></div>
            ${range.slice(9).map(slider).join('')}
            <p>${t('Dùng hai ngón tay để thu phóng. Kéo ảnh để căn khung.','Pinch to zoom. Drag to reframe.','双指缩放，拖动调整构图。')}</p>
            ${btn('uncrop',t('Đặt lại khung','Reset crop','还原裁剪'))}</div>
           </div>
          </aside>
          <footer>${btn('reset',t('Đặt lại','Reset','还原'))}${btn('copy',t('Sửa ở thẻ mới','Edit in new tab','在新标签中编辑'))}
            <select id="dev-format" aria-label="${t('Định dạng lưu','Save format','保存格式')}"><option>PNG</option><option>JPEG</option></select>
            ${btn('save',t('Lưu ảnh','Save','保存'))}</footer>
        </section>`;
        panel('adjust');
    }
    function panel(name) {
        for (const key of ['adjust','filters','crop']) {
            find(`#dev-${key}`).hidden = key !== name;
            find(`[data-do="${key}"]`).setAttribute('aria-pressed',String(key===name));
        }
        find('.dev-scroll').scrollTop=0;
        find('.dev-view').classList.toggle('framing',name==='crop');
        if (name==='filters') {
            // Use the same color pipeline for filter thumbnails as for export.
            const side=Math.min(image.width,image.height);
            find('.dev-looks').querySelectorAll('canvas').forEach((canvas,i)=>{
                if (canvas.dataset.ready) return;
                const ctx=canvas.getContext('2d');
                ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,160,160);
                adjust(ctx,0,160,null,{...defaults,...looks[i][3]});
                canvas.dataset.ready='1';
            });
        }
    }
    function crop() {
        const [w,h] = state.rotation % 2 ? [image.height,image.width] : [image.width,image.height];
        const ratio = state.ratio || w/h, scale = 1 + state.zoom/50;
        const cw = Math.max(1,Math.round(Math.min(w,h*ratio)/scale));
        const ch = Math.max(1,Math.round(Math.min(h,w/ratio)/scale));
        const mx=w-cw, my=h-ch;
        // Snap the crop origin to source pixels, including odd-sized margins.
        return {cw,ch,mx,my,dx:Math.round(mx*(state.x+100)/200)-mx/2,dy:Math.round(my*(state.y+100)/200)-my/2};
    }
    function dimensions({cw,ch},full) {
        const factor = Math.min(1, (full ? 8192 : 1024)/Math.max(cw,ch), Math.sqrt((full ? 12000000 : 750000)/(cw*ch)));
        return [Math.max(1,Math.round(cw*factor)),Math.max(1,Math.round(ch*factor))];
    }
    function paint(canvas,full) {
        const box=crop(), {cw,ch,dx,dy}=box;
        const [w,h]=dimensions(box,full);
        canvas.width=w; canvas.height=h;
        const ctx = canvas.getContext('2d',{willReadFrequently:true});
        ctx.save(); ctx.scale(w/cw,h/ch); ctx.translate(cw/2-dx,ch/2-dy);
        ctx.scale(state.flip ? -1 : 1,1); ctx.rotate(state.rotation*Math.PI/2);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image,-image.width/2,-image.height/2); ctx.restore();
        return ctx;
    }
    function adjust(ctx,top,rows,hist,params=state) {
        const {width:w,height:h}=ctx.canvas;
        const pixels=ctx.getImageData(0,top,w,rows), p=pixels.data;
        const split=hist && compare && !holding ? Math.round(w*Number(find('#dev-split').value)/100) : 0;
        const changed=!(hist && holding) && tones.some(([key])=>params[key]);
        const gain = 2**(params.exposure/50), contrast = 2**(params.contrast/75);
        const {warmth,tint,saturation,vibrance,shadows,highlights,vignette} = params;
        for (let y=top,i=0;y<top+rows;y++) {
            const vertical = ((y+0.5)*2/h-1)**2;
            for (let x=0;x<w;x++,i+=4) {
                if (!p[i+3]) continue;
                const r=p[i],g=p[i+1],b=p[i+2];
                const lum=.2126*r+.7152*g+.0722*b;
                if (changed && x>=split) {
                    const tone = lum/255;
                    const shift = (1-tone)**2*shadows + tone*tone*highlights;
                    const sat = (1+saturation/100)*(1+vibrance/100*(1-(Math.max(r,g,b)-Math.min(r,g,b))/255));
                    const v = 1-vignette/250*(vertical+((x+0.5)*2/w-1)**2);
                    const base = (lum*gain-128)*contrast+128+shift;
                    const chroma = sat*gain*contrast;
                    p[i]=(base+(r-lum)*chroma+warmth*.45+tint*.15)*v;
                    p[i+1]=(base+(g-lum)*chroma-tint*.32)*v;
                    p[i+2]=(base+(b-lum)*chroma-warmth*.45+tint*.15)*v;
                }
                if (hist) hist[Math.round(.2126*p[i]+.7152*p[i+1]+.0722*p[i+2])]++;
            }
        }
        if (changed) ctx.putImageData(pixels,0,top);
        if (split>0 && split<w) {
            ctx.fillStyle='#1119'; ctx.fillRect(split-1,0,3,h);
            ctx.fillStyle='white'; ctx.fillRect(split,0,1,h);
        }
    }
    function preview() {
        const canvas=find('#dev-preview');
        if (!dialog.open || !image) return;
        const hist=new Uint32Array(256);
        const ctx=paint(canvas,false);
        canvas.style.setProperty('--photo-ratio',String(canvas.width/canvas.height));
        adjust(ctx,0,canvas.height,hist);
        const bar = find('#dev-hist').getContext('2d');
        bar.clearRect(0,0,256,54); bar.fillStyle='#dddde2';
        const max = Math.max(1,...hist);
        hist.forEach((n,x)=>bar.fillRect(x,54,1,-53*Math.sqrt(n/max)));
        find('#dev-size').value = dimensions(crop(),true).join(' × ')+' px';
    }
    function schedule() {
        cancelAnimationFrame(frame);
        frame=requestAnimationFrame(preview);
    }
    function update() {
        find('#dev-status').textContent='';
        find('[data-do="undo"]').disabled = !past.length;
        find('[data-do="redo"]').disabled = !future.length;
        find('[data-do="compare"]').setAttribute('aria-pressed',String(compare));
        find('.dev-split').hidden=!compare;
        find('#dev-size').hidden=compare;
        const {mx,my}=crop();
        find('#dev-x').disabled=!mx; find('#dev-y').disabled=!my;
        find('#dev-preview').classList.toggle('movable',Boolean(mx||my));
        looks.forEach((look,i)=>find(`[data-do="look${i}"]`).setAttribute('aria-pressed',String(tones.every(([key])=>state[key]===(look[3][key]||0)))));
        find('[data-do="flip"]').setAttribute('aria-pressed',String(state.flip));
        find('#dev-ratio').value = String(state.ratio);
        for (const [key] of range) {
            const input = find(`#dev-${key}`);
            input.value = state[key]; input.nextElementSibling.textContent = state[key]>0 ? '+'+input.value : input.value;
            const zero=Number(input.min)===0?0:50;
            const pos=zero+state[key]*(100-zero)/100;
            input.style.setProperty('--from',Math.min(zero,pos)+'%');
            input.style.setProperty('--to',Math.max(zero,pos)+'%');
        }
        schedule();
    }
    function commit(next) {
        if (JSON.stringify(next) === JSON.stringify(state)) return;
        past.push(state); if (past.length>60) past.shift();
        future=[]; state=next; compare=false; update();
    }
    async function open(result, file) {
        if (dialog.open) return;
        const tab=selected(), source=tab.images[0];
        const url = result ? tab.result?.displayUrl || tab.result?.url : source?.url || (source?.uploaded && inputURL(source.uploaded));
        if (!result && !source && !file) {
            const picker=document.createElement('input');
            picker.type='file'; picker.accept='image/*';
            picker.onchange=()=>{if (picker.files.length && selected()===tab) open(false,picker.files[0]);};
            return picker.click();
        }
        const current=++request;
        try {
            let blob=file || (!result && source.file);
            if (!blob && !result && source.stored) blob=await albumGet(tab,source.index??0);
            if (!blob) {
                if (!url) throw new Error();
                const response=await fetch(url,{cache:'no-store'});
                if (!response.ok) throw new Error();
                blob=await response.blob();
            }
            const decoded=await createImageBitmap(blob);
            if (current!==request || selected()!==tab) {decoded.close();return;}
            image=decoded; state={...defaults}; past=[]; future=[]; compare=false;
            layout(); dialog.showModal(); update();
        } catch { if (current===request) toast(t('Không mở được ảnh. Hãy chọn lại ảnh.','Unable to open this photo. Select it again.','无法打开照片，请重新选择。')); }
    }
    function finish() {
        stopHold(); fingers.clear();
        const start=drag?.start || before;
        drag=before=null;
        if (start) {const next=state; state=start; commit(next);}
    }
    function stopHold() {
        clearTimeout(holdTimer);
        if (!holding) return;
        holding=false;
        find('.dev-before').hidden=true;
        schedule();
    }
    function center() {
        const [a,b=a]=fingers.values();
        return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)};
    }
    function anchor() {
        const {x,y,distance}=center();
        const {width,height,left,top}=find('#dev-preview').getBoundingClientRect();
        const {cw,ch,dx,dy}=crop();
        // Keep the source point beneath the pinch midpoint as the zoom changes.
        drag={start:drag?.start||state,zoom:state.zoom,x,y,distance,width,height,left,top,
            px:dx+cw*((x-left)/width-.5),py:dy+ch*((y-top)/height-.5)};
    }
    dialog.oncontextmenu=e=>{if (e.target.id==='dev-preview') e.preventDefault();};
    dialog.onpointerdown=e=>{
        if (e.target.id!=='dev-preview' || exporting || e.button!==0 || fingers.size>=2) return;
        if (!drag) finish();
        stopHold();
        fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
        e.target.setPointerCapture(e.pointerId);
        anchor();
        if (fingers.size===2) panel('crop');
        else holdTimer=setTimeout(()=>{
            holding=true; find('.dev-before').hidden=false; schedule();
        },310);
    };
    dialog.onpointermove=e=>{
        if (!drag || !fingers.has(e.pointerId)) return;
        fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
        const {x,y,distance}=center();
        if (!drag.moving && fingers.size===1 && Math.hypot(x-drag.x,y-drag.y)<4) return;
        stopHold(); drag.moving=true;
        const bound=n=>Math.max(-100,Math.min(100,Math.round(n)));
        if (drag.distance) state={...state,zoom:Math.max(0,bound((50+drag.zoom)*distance/drag.distance-50))};
        const {cw,ch,mx,my}=crop();
        if (!mx && !my && !drag.distance) return;
        state={...state,
            x:mx ? bound(200*(drag.px-cw*((x-drag.left)/drag.width-.5))/mx) : 0,
            y:my ? bound(200*(drag.py-ch*((y-drag.top)/drag.height-.5))/my) : 0};
        compare=false;
        update();
    };
    dialog.onpointerup=dialog.onpointercancel=dialog.onlostpointercapture=e=>{
        if (!fingers.delete(e.pointerId)) return;
        if (fingers.size) anchor(); else finish();
    };
    dialog.oninput=e=>{
        if (exporting) return;
        if (e.target.id==='dev-split') return schedule();
        const key=e.target.dataset.param;
        if (!key) return;
        before ||= state; state={...state,[key]:Number(e.target.value)}; compare=false; update();
    };
    dialog.onchange=e=>{
        if (exporting) return;
        if (e.target.id==='dev-ratio') return commit({...state,ratio:Number(e.target.value)});
        if (before) finish();
    };
    dialog.ondblclick=e=>{if (!exporting && e.target.dataset.param) commit({...state,[e.target.dataset.param]:0});};
    dialog.onkeydown=e=>{
        if (!(e.ctrlKey||e.metaKey) || e.altKey) return;
        const key=e.key.toLowerCase();
        if (!['z','y','s'].includes(key)) return;
        e.preventDefault(); e.stopPropagation();
        if (exporting) return;
        finish();
        const action=key==='s'?'save':key==='y'||e.shiftKey?'redo':'undo';
        find(`[data-do="${action}"]`).click();
    };
    dialog.oncancel=e=>{if (exporting) e.preventDefault();};
    dialog.onclose=()=>{
        if (dialog.open) return;
        clearTimeout(holdTimer); holding=false; fingers.clear();
        cancelAnimationFrame(frame); image?.close(); image=before=drag=null; dialog.replaceChildren();
    };
    async function encode(jpeg) {
        const canvas=document.createElement('canvas');
        try {
            const ctx=paint(canvas,true);
            // Limit readback allocations to ~1 MiB and let the UI paint between batches.
            if (tones.some(([key])=>state[key])) {
                const rows=Math.max(1,Math.floor(262144/canvas.width));
                let last=performance.now();
                for (let y=0;y<canvas.height;y+=rows) {
                    adjust(ctx,y,Math.min(rows,canvas.height-y));
                    if (performance.now()-last>24) {
                        await new Promise(resolve=>setTimeout(resolve,0));
                        last=performance.now();
                    }
                }
            }
            if (jpeg) {
                ctx.globalCompositeOperation='destination-over';
                ctx.fillStyle='#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
            }
            return await new Promise(resolve=>canvas.toBlob(resolve,jpeg?'image/jpeg':'image/png',.94));
        } finally {canvas.width=canvas.height=0;}
    }
    dialog.onclick=async e=>{
        const action=e.target.closest('[data-do]')?.dataset.do;
        if (exporting) return;
        const clear=e.target.dataset.clear;
        if (!action && !clear) return;
        finish();
        if (clear) return commit({...state,[clear]:0});
        if (['adjust','filters','crop'].includes(action)) return panel(action);
        if (action==='close') return dialog.close();
        if (action==='undo' && past.length) {future.push(state);state=past.pop();compare=false;update();}
        if (action==='redo' && future.length) {past.push(state);state=future.pop();compare=false;update();}
        if (action==='compare') {compare=!compare;update();}
        if (action==='rotate') commit({...state,rotation:(state.rotation+(state.flip?3:1))%4,x:-state.y,y:state.x});
        if (action==='flip') commit({...state,flip:!state.flip,x:-state.x});
        if (action==='reset') commit({...defaults});
        if (action==='uncrop') commit({...state,rotation:0,flip:false,ratio:0,zoom:0,x:0,y:0});
        if (action.startsWith('look')) {
            const {rotation,flip,x,y,zoom,ratio}=state;
            commit({...defaults,rotation,flip,x,y,zoom,ratio,...looks[Number(action.slice(4))][3]});
        }
        if (!['copy','save'].includes(action)) return;
        const jpeg=action==='save' && find('#dev-format').value==='JPEG';
        const status=find('#dev-status');
        status.textContent=t('Đang xuất ảnh…','Exporting…','正在导出…');
        exporting=true; dialog.setAttribute('aria-busy','true');
        find('.dev-grid').inert=true;
        try {
            const blob=await encode(jpeg);
            if (!blob) throw new Error(t('Thiếu bộ nhớ.','Not enough memory.','内存不足。'));
            const name=`yuuri-${Date.now()}.${jpeg?'jpg':'png'}`;
            if (action==='save') {
                const link=document.createElement('a'); link.download=name; link.href=URL.createObjectURL(blob);
                dialog.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(link.href),30000);
                status.textContent='';
            } else {
                const previous=selected();
                $('#add-tab').click();
                if (selected()===previous) throw new Error();
                selected().editMode='manual';
                addImages([new File([blob],name,{type:'image/png'})]); render();
                dialog.close();
            }
        } catch {status.textContent=t('Không thể xuất ảnh. Hãy thử cắt ảnh nhỏ hơn.','Export failed. Try a smaller crop.','导出失败，请尝试缩小裁剪区域。');}
        finally {
            exporting=false; find('.dev-grid').inert=false; dialog.removeAttribute('aria-busy');
            if (dialog.open) find(`[data-do="${action}"]`).focus({preventScroll:true});
        }
    };
    $('#develop-open')?.addEventListener('click',()=>open(false));
    $('#develop-result')?.addEventListener('click',()=>open(true));

    // Keep the same seed across a batch unless the user explicitly resets it.
    const seed=document.createElement('details'); seed.className='dev-seed';
    seed.innerHTML='<summary></summary><div><input id="dev-seed" type="text" inputmode="numeric" maxlength="16" aria-label="Seed"><button type="button" class="action"></button></div><p></p>';
    $('#editor > section:first-child')?.append(seed);
    const field=seed.querySelector('input'), reuse=seed.querySelector('button');
    function sync(tab) {
        if (!tab) return;
        if (document.activeElement!==field || field.dataset.tab!==tab.id) field.value=tab.fixedSeed ?? '';
        field.dataset.tab=tab.id; field.disabled=Boolean(tab.busy);
        field.placeholder=t('Ngẫu nhiên','Random','随机');
        seed.querySelector('summary').textContent=`Seed · ${field.value || field.placeholder}`;
        seed.querySelector('p').textContent=t('Giữ seed để so sánh các mức chỉnh. Xóa số để tạo biến thể mới.','Reuse a seed to compare adjustments. Clear the number for new variations.','固定种子比较效果，清空即可生成新变化。');
        reuse.disabled=Boolean(tab.busy)||!Number.isSafeInteger(tab.lastSeed);
        reuse.textContent=t('Dùng lần trước','Use last','使用上次');
    }
    field.onkeydown=e=>{if (e.key==='Enter') {e.preventDefault();field.blur();}};
    field.onchange=()=>{
        const value=field.value.trim();
        if (value && (!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))) toast('Seed · 0 – 9007199254740991');
        else {selected().fixedSeed=value ? Number(value) : null;save();}
        field.value=selected().fixedSeed ?? '';
        sync(selected());
    };
    reuse.onclick=()=>{field.value=selected().lastSeed;field.onchange();};
    window.yuuriStudio={sync}; sync(selected());
})();
