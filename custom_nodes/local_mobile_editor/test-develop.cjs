/* node test-develop.cjs · Node 22+, Edge or EDGE_PATH pointing to Chromium.
   An isolated blank page, no ComfyUI, uploads, downloads or other services. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {setTimeout: wait} = require('node:timers/promises');
const read = name => fs.readFileSync(path.join(__dirname,name),'utf8');

async function pixels() {
    const assert=(ok,msg)=>{if (!ok) throw new Error(msg);};
    const frame=()=>new Promise(requestAnimationFrame);
    async function until(test) {
        for(let i=0;i<120;i++) {await frame(); if(test()) return;}
        throw Error('Timed out: '+test+' '+($('#dev-status')?.textContent||''));
    }
    const click=action=>$(`[data-do="${action}"]`).click();
    function input(key,value) {
        const el=$('#dev-'+key);
        el.value=value;
        for(const type of ['input','change']) el.dispatchEvent(new Event(type,{bubbles:true}));
    }
    const c=document.createElement('canvas'); c.width=960; c.height=640;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='rgb(48,72,96)'; ctx.fillRect(0,0,960,640);
    ctx.clearRect(0,0,80,80);
    ctx.fillStyle='#ff0000'; ctx.fillRect(880,0,80,80);
    const file=await new Promise(r=>c.toBlob(r));
    const src=selected(); src.images=[{file}];
    $('#develop-open').click();
    await until(()=>$('#dev-size')?.value==='960 × 640 px');
    const preview=$('#dev-preview'), view=preview.getContext('2d');
    const pixel=(context,x,y)=>context.getImageData(x,y,1,1).data.join(',');
    click('filters');
    const noir=$('[data-do=look4] canvas');
    const swatch=noir.getContext('2d').getImageData(80,80,1,1).data;
    assert(swatch[0]===swatch[2] && swatch[3]===255,'filter thumbnail');
    noir.click(); await frame();
    assert($('#dev-saturation').value==='-100','tap thumbnail');
    click('undo'); click('adjust');
    input('exposure',50); click('compare'); await frame();
    assert(pixel(view,200,320)==='48,72,96,255' && pixel(view,700,320)==='96,144,192,255','comparison');
    input('split',100); await frame();
    assert(pixel(view,700,320)==='48,72,96,255','full before');
    click('save'); await until(()=>window.download && !$('#develop').hasAttribute('aria-busy'));
    const png=await download;
    assert(png.type==='image/png','PNG MIME');
    const bitmap=await createImageBitmap(png); ctx.drawImage(bitmap,0,0); bitmap.close();
    assert(pixel(ctx,0,0)==='0,0,0,0' && pixel(ctx,200,600)==='96,144,192,255','alpha and last strip of adjusted export');
    $('#dev-preview').dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}));
    await frame(); assert(pixel(view,200,320)==='48,72,96,255','undo');
    click('redo'); click('crop'); click('flip'); click('rotate'); await frame();
    assert(preview.width===640 && preview.height===960 && pixel(view,600,20)==='255,0,0,255','clockwise after mirror');
    click('uncrop'); input('ratio','1'); input('zoom',50); await frame();
    assert(preview.width===320 && preview.height===320,'zoom and ratio');
    input('format','JPEG'); window.download=null; click('save');
    await until(()=>window.download && !$('#develop').hasAttribute('aria-busy'));
    assert((await download).type==='image/jpeg','JPEG MIME');
    click('copy'); await until(()=>selected()!==src);
    const copy=await createImageBitmap(selected().images[0].file);
    assert(copy.width===320 && copy.height===320 && src.images[0].file===file,'non-destructive copy');
    copy.close(); await frame();
    language='en'; selected().result={displayUrl:URL.createObjectURL(file)};
    $('#develop-result').click(); await until(()=>$('#develop-title')?.textContent==='Adjust photo');
    assert($('#dev-exposure').value==='0','fresh result state');
    click('compare'); await frame();
}

async function run() {
    const profile=fs.mkdtempSync(path.join(os.tmpdir(),'yuuri-develop-'));
    const edge=spawn(process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        ['--headless','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
    let ws;
    try {
        await once(edge,'spawn');
        const portFile=path.join(profile,'DevToolsActivePort');
        for(let i=0;i<100 && !fs.existsSync(portFile);i++) await wait(100);
        const port=fs.readFileSync(portFile,'utf8').split('\n')[0].trim();
        const pages=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
        await once(ws,'open');
        let id=0;
        async function send(method,params={}) {
            ws.send(JSON.stringify({id:++id,method,params}));
            while(true) {
                const result=JSON.parse((await once(ws,'message'))[0].data);
                if(result.id!==id) continue;
                if(result.error) throw Error(result.error.message);
                if(result.result.exceptionDetails) throw Error(result.result.exceptionDetails.exception.description);
                return result.result.result?.value;
            }
        }
        const evaluate=expression=>send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
        await evaluate(`document.body.innerHTML='<form id="editor"><section></section></form><button id="add-tab"></button><button id="develop-open"></button><button id="develop-result"></button>';
            const style=document.createElement('style');style.textContent=${JSON.stringify(['style.css','develop.css','studio.css'].filter(name=>fs.existsSync(path.join(__dirname,name))).map(read).join('\n'))};document.head.append(style);
            let tab={images:[]}, language='vi';
            const $=s=>document.querySelector(s), selected=()=>tab, text=(vi,en)=>language==='vi'?vi:en;
            const render=()=>{}, addImages=files=>tab.images.push({file:files[0]}), toast=console.error;
            $('#add-tab').onclick=()=>{tab={images:[]};};
            HTMLAnchorElement.prototype.click=function(){window.download=fetch(this.href).then(r=>r.blob());};
            ${read('develop.js')}`);
        await evaluate(`(${pixels})()`);
        for(const [width,height] of [[320,568],[390,844],[844,390],[1280,900]]) {
            await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
            const ok=await evaluate(`['#dev-preview','.dev-bar','.dev-scroll','footer'].every(s=>{
                const r=$(s).getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && r.height>=38;
            }) && $('#develop').scrollWidth<=$('#develop').clientWidth`);
            if(!ok) throw Error(`layout ${width}x${height}`);
        }
        await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
        await send('Emulation.setTouchEmulationEnabled',{enabled:true});
        const {x,y,width}=await evaluate(`(async()=>{
            $('[data-do=crop]').click(); $('#dev-ratio').value='1';
            $('#dev-ratio').dispatchEvent(new Event('change',{bubbles:true}));
            await new Promise(requestAnimationFrame);
            const r=$('#dev-preview').getBoundingClientRect();
            return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width};
        })()`);
        await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
        await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-width/8,y}]});
        await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        const offset=await evaluate(`Number($('#dev-x').value)`);
        if(Math.abs(offset-50)>2) throw Error(`touch crop moved ${offset}, expected 50`);
        await evaluate(`$('[data-do=undo]').click()`);
        if(!await evaluate(`$('#dev-x').value==='0' && $('#dev-ratio').value==='1'`)) throw Error('drag history');
        const touch=(type,points)=>send('Input.dispatchTouchEvent',{type,touchPoints:points});
        await evaluate(`$('[data-do=adjust]').click()`);
        await touch('touchStart',[{id:1,x:x-32,y},{id:2,x:x+32,y}]);
        await touch('touchMove',[{id:1,x:x-64,y},{id:2,x:x+64,y}]);
        await touch('touchEnd',[]);
        if(!await evaluate(`Math.abs(Number($('#dev-zoom').value)-50)<=1 && !$('#dev-crop').hidden`)) throw Error('pinch zoom');
        await evaluate('new Promise(requestAnimationFrame)');
        if(Math.abs(await evaluate(`$('#dev-preview').getBoundingClientRect().width`)-width)>1) throw Error('crop must fill stage while pinching');
        await evaluate(`$('[data-do=undo]').click()`);
        if(!await evaluate(`$('#dev-zoom').value==='0'`)) throw Error('pinch history');
        await evaluate(`$('[data-do=filters]').click(); $('[data-do=look4]').click();`);
        await touch('touchStart',[{x,y}]); await wait(450);
        const point=`$('#dev-preview').getContext('2d').getImageData(320,320,1,1).data.join(',')`;
        if(await evaluate(point)!=='48,72,96,255') throw Error('hold to compare');
        await touch('touchEnd',[]);
        await evaluate('new Promise(requestAnimationFrame)');
        if(await evaluate(point)==='48,72,96,255') throw Error('release to restore');
        console.log('PASS · comparison, exposure, filters, history, mirror/rotate, drag, pinch, hold, PNG/JPEG, copy, result and four layouts');
    } finally {
        ws?.close(); edge.kill();
        if(edge.exitCode===null && edge.pid) await Promise.race([once(edge,'exit'),wait(1000)]);
        fs.rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:150});
    }
}
run().catch(e=>{console.error(e); process.exitCode=1;});
