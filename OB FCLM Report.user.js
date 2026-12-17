
// ==UserScript==
// @name         OB FCLM Report
// @namespace    http://tampermonkey.net/
// @version      5.8
// @description  v5.8: Plan semanal detecta las secciones de TLC1 aunque el PDF no traiga la fila TLC1; Pick y Dock QYY7 toman Assigned Override (Cases)
// @author       Jorge Gomez (Jrgmz)
// @match        https://fclm-portal.amazon.com/reports/processPathRollup*warehouseId=QYY7*
// @match        https://fclm-portal.amazon.com/reports/processPathRollup*warehouseId=TLC1*
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// @connect      github.com
// @connect      trans-logistics.amazon.com
// @connect      cdnjs.cloudflare.com
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/JGArzate/tampermonkey-scripts/main/OB%20FCLM%20Report.user.js
// @downloadURL  https://raw.githubusercontent.com/JGArzate/tampermonkey-scripts/main/OB%20FCLM%20Report.user.js
// ==/UserScript==

(function() {
    'use strict';

    const SCRIPT_VERSION = '5.8';

    const CURRENT_WH = new URLSearchParams(window.location.search).get('warehouseId') || '';

    // Procesos de apoyo que no tienen plan en FCLM: se muestran en gris, solo con Vol, Rate y Hrs
    const NO_PLAN_PROCESSES = ['RC Sort Support'];

    const TLC1_CONFIG = {
        id: 'TLC1', color: '#0073bb',
        sections: [
            { name: 'OUTBOUND', processes: ['Manual Sort -Total','RC Sort Support','TO Palletize','TO RWC','Transfer Out - Total'] },
            { name: 'OUTBOUND2', processes: ['TO Lead/PA','TO Problem Solve','Transfer Out Support','Transfer Out Dock'] }
        ],
        hiddenProcesses: ['DA Bldg to Bldg Transfer TOTAL','Pallet Receive'],
        productivity: {
            name: 'PRODUCTIVIDAD TLC1',
            processes: [
                { name: 'DA', displayName: 'Outbound' },
                { name: 'THROUGHPUT', displayName: 'Throughput' }
            ]
        },
        casesBlocks: ['TO RWC'],
        toteBlocks: ['TO RWC'],
        noDenBlocks: ['TO RWC'],
        jphConfig: {
            'Manual Sort -Total': { processId: '01785143512767', defaultPlan: 220, key: 'fclm_jph_tlc1_rc_sort', fetchType: 'uph', label: 'UPH' },
            'TO Palletize': { processId: '01785143645486', defaultPlan: 55, key: 'fclm_jph_tlc1_transfer_out' },
            'TO RWC': { processId: '01785143680335', defaultPlan: 60, key: 'fclm_jph_tlc1_to_rwc' }
        },
        deltaHrsMap: { 'DA': 'DA Bldg to Bldg Transfer TOTAL' },
        processLinks: {
            'Manual Sort -Total': '01785143512767',
            'RC Sort Support': '01785143618796',
            'TO Palletize': '01785143645486',
            'TO RWC': '01785143680335',
            'Transfer Out Dock': '01003022',
            'Transfer Out Support': '01785144518570',
            'TO Lead/PA': '01003023',
            'TO Problem Solve': '01003018'
        },
        processDropdowns: {},
        customPlanConfig: {},
        processSubMenu: {},
        processLinkMenu: {
            'Transfer Out Dock': [
                { name: '\uD83D\uDE9A Cargas', url: 'https://prod-na.us-east-1.idx-website.aft.amazon.dev/en_US/TLC1/day-schedule?view=grid' },
                { name: '\uD83C\uDFED Yard', url: 'https://trans-logistics.amazon.com/yms/shipclerk/#/yard?availability=false' },
                { name: '\uD83D\uDEE5\uFE0F IB Dock Tracker', url: 'https://ib-dock-tracker.beta.harmony.a2z.com/' }
            ]
        },
        externalFetch: [
            { targetProcess: 'Manual Sort -Total', processId: '01785143512767', warehouseId: 'TLC1', denOnly: true, valueIndex: 'caseUnit' },
            { targetProcess: 'Pallet Receive', processId: '01003032', warehouseId: 'TLC1', denOnly: false, valueIndex: 'units' },
            { targetProcess: 'TO RWC', processId: '01785143680335', warehouseId: 'TLC1', denOnly: false, valueIndex: 'units' }
        ]
    };

    const QYY7_CONFIG = {
        id: 'QYY7', color: '#7b2d8b',
        sections: [
            { name: 'OUTBOUND', processes: ['Transfer Out Pick - Total','TO Palletize','Transfer Out Support','Transfer Out Dock'] },
            { name: 'OUTBOUND2', processes: ['TO Lead/PA','TO Problem Solve','DA Bldg to Bldg Transfer TOTAL'] }
        ],
        hiddenProcesses: [],
        productivity: {
            name: 'PRODUCTIVIDAD QYY7',
            processes: [
                { name: 'DA', displayName: 'Outbound' },
                { name: 'THROUGHPUT', displayName: 'Throughput' }
            ]
        },
        casesBlocks: ['Transfer Out Pick - Total','TO Palletize'],
        jphConfig: {
            'Transfer Out Pick - Total': { processId: '01003065', defaultPlan: 60, key: 'fclm_jph_qyy7_to_pick' },
            'TO Palletize': { processId: '01785143645486', defaultPlan: 60, key: 'fclm_jph_qyy7_transfer_out' }
        },
        deltaHrsMap: { 'DA': 'DA Bldg to Bldg Transfer TOTAL' },
        processLinks: {
            'Transfer Out Pick - Total': '01003065',
            'TO Palletize': '01785143645486',
            'Transfer Out Support': '01785144518570',
            'TO Lead/PA': '01003023',
            'TO Problem Solve': '01003018',
            'Transfer Out Dock': '01003022'
        },
        processDropdowns: {},
        customPlanConfig: {},
        processSubMenu: {},
        processLinkMenu: {
            'Transfer Out Dock': [
                { name: '\uD83D\uDCE6 Descargas', url: 'https://trans-logistics.amazon.com/ssp/dock/hrz/ob?' },
                { name: '\uD83D\uDCFA OB Monitor', url: 'https://rxd-mx.beta.harmony.a2z.com/' }
            ],
            'Transfer Out Pick - Total': [
                { name: '\uD83D\uDCCA Rodeo', url: 'https://rodeo-iad.amazon.com/QYY7/ExSD?yAxis=PROCESS_PATH&zAxis=WORK_POOL&shipmentTypes=TRANSSHIPMENTS&exSDRange.quickRange=ALL&exSDRange.dailyStart=00%3A00&exSDRange.dailyEnd=00%3A00&giftOption=ALL&fulfillmentServiceClass=ALL&fracs=ALL&isEulerExSDMiss=ALL&isEulerPromiseMiss=ALL&isEulerUpgraded=ALL&isReactiveTransfer=ALL&_workPool=on&workPool=ReadyToPick&workPool=ReadyToPickHardCapped&workPool=ReadyToPickUnconstrained&workPool=PickingNotYetPicked&workPool=PickingNotYetPickedPrioritized&workPool=PickingNotYetPickedNotPrioritized&workPool=PickingNotYetPickedHardCapped&workPool=CrossdockNotYetPicked&_workPool=on&workPool=PickingPicked&workPool=PickingPickedInProgress&workPool=PickingPickedInTransit&workPool=PickingPickedRouting&workPool=PickingPickedAtDestination&workPool=Inducted&workPool=RebinBuffered&workPool=Sorted&workPool=GiftWrap&workPool=Packing&workPool=Scanned&workPool=ProblemSolving&workPool=ProcessPartial&workPool=SoftwareException&workPool=Crossdock&workPool=PreSort&workPool=TransshipSorted&workPool=Palletized&_workPool=on&workPool=ManifestPending&workPool=ManifestPendingVerification&workPool=Manifested&workPool=Loaded&workPool=TransshipManifested&_workPool=on&processPath=&minPickPriority=MIN_PRIORITY&shipMethod=&shipOption=&sortCode=&fnSku=' },
                { name: '\uD83D\uDC64 Elegir Pickers', url: 'https://eligibility.us-east-1-prod.picking.aft.amazon.dev/QYY7/picker-eligibilities' },
                { name: '\uD83C\uDFAF Pick Console', url: 'https://picking-console.na.picking.aft.a2z.com/fc/QYY7/pick-workforce' },
                { name: '\uD83D\uDCE6 Consolidation', url: 'https://consolidation-portal-iad.iad.proxy.amazon.com/#/QYY7/consolidationRequest' }
            ]
        },
        externalFetch: [
            { targetProcess: 'Transfer Out Pick - Total', processId: '01003065', warehouseId: 'QYY7', denOnly: false, valueIndex: 'jobs' },
            { targetProcess: 'TO Palletize', processId: '01785143645486', warehouseId: 'QYY7', denOnly: false, valueIndex: 'jobs' }
        ]
    };

    const DISPLAY_NAMES = { 'DA Bldg to Bldg Transfer TOTAL': 'DA Bldg to Bldg', 'Manual Sort -Total': 'RC Sort - Total' };
    let metricsStore = { TLC1: { main: [], productivity: [] }, QYY7: { main: [], productivity: [] } };
    let isMinimized = false;

    function injectStyles() {
        if (document.getElementById('fclm-hover-styles')) return;
        const style = document.createElement('style');
        style.id = 'fclm-hover-styles';
        style.textContent = `
            @keyframes obSpin{to{transform:rotate(360deg)}}
            #fclm-banner, #fclm-banner * { box-sizing:border-box; -webkit-font-smoothing:antialiased; }
            .fclm-card { transition: transform .18s ease, background .18s ease; position:relative; z-index:1; }
            .fclm-card:hover { transform: translateY(-1px); background: rgba(255,255,255,0.09) !important; z-index:10; }
            #fclm-banner { transition: transform .4s cubic-bezier(.4,0,.2,1), opacity .35s ease; }
            #fclm-pill { transition: all .35s cubic-bezier(.4,0,.2,1); }
            #fclm-pill.appearing { animation: pillAppear .35s cubic-bezier(.4,0,.2,1) forwards; }
            @keyframes pillAppear { 0%{transform:scale(0);opacity:0} 50%{transform:scale(1.15)} 100%{transform:scale(1);opacity:1} }
            #fclm-pill.disappearing { animation: pillDisappear .3s cubic-bezier(.4,0,.2,1) forwards; }
            @keyframes pillDisappear { 0%{transform:scale(1);opacity:1} 100%{transform:scale(0);opacity:0} }
            @keyframes fclmGlow { 0%{box-shadow:0 2px 12px rgba(48,209,88,.35)} 100%{box-shadow:0 4px 20px rgba(48,209,88,.6)} }
            .fclm-submenu {
                position:absolute; top:100%; left:0; right:0; margin-top:4px;
                background:rgba(10,10,12,0.96); backdrop-filter:blur(24px) saturate(180%); -webkit-backdrop-filter:blur(24px) saturate(180%);
                border:1px solid rgba(255,255,255,0.10); border-radius:12px; padding:4px;
                box-shadow:0 12px 32px rgba(0,0,0,0.5);
                z-index:50; gap:4px; flex-direction:column; display:flex;
                max-height:0; overflow:hidden; opacity:0; pointer-events:none;
                transition:max-height .3s cubic-bezier(.4,0,.2,1), opacity .2s ease, padding .3s ease;
                padding-top:0; padding-bottom:0;
            }
            .fclm-submenu-wrap { position:relative; z-index:1; }
            .fclm-submenu-wrap:hover { z-index:200; }
            .fclm-submenu-wrap:hover .fclm-submenu { max-height:340px; opacity:1; pointer-events:auto; padding-top:4px; padding-bottom:4px; }
            .fclm-btn { transition: background .15s ease, color .15s ease; }
        `;
        document.head.appendChild(style);
    }

    function getDateParams() {
        const p = new URLSearchParams(window.location.search);
        const now = new Date();
        const todayStr = now.getFullYear() + '/' + String(now.getMonth()+1).padStart(2,'0') + '/' + String(now.getDate()).padStart(2,'0');
        return {
            spanType: p.get('spanType') || 'Intraday',
            startDateIntraday: p.get('startDateIntraday') || todayStr,
            startHourIntraday: p.get('startHourIntraday') || '7',
            startMinuteIntraday: p.get('startMinuteIntraday') || '0',
            endDateIntraday: p.get('endDateIntraday') || todayStr,
            endHourIntraday: p.get('endHourIntraday') || '19',
            endMinuteIntraday: p.get('endMinuteIntraday') || '0',
            startDateDay: p.get('startDateDay') || '',
            startDateWeek: p.get('startDateWeek') || '',
            startDateMonth: p.get('startDateMonth') || ''
        };
    }

    function buildFunctionRollupURL(processId, warehouseId) {
        const dp = getDateParams(); let s='', e='';
        if (dp.spanType==='Intraday' && dp.startDateIntraday && dp.endDateIntraday) {
            const sd=dp.startDateIntraday.replace(/\//g,'-'), ed=dp.endDateIntraday.replace(/\//g,'-');
            s=`${sd}T${dp.startHourIntraday.padStart(2,'0')}:${dp.startMinuteIntraday.padStart(2,'0')}:00.000`;
            e=`${ed}T${dp.endHourIntraday.padStart(2,'0')}:${dp.endMinuteIntraday.padStart(2,'0')}:00.000`;
        } else if (dp.spanType==='Day' && dp.startDateDay) {
            const d=dp.startDateDay.replace(/\//g,'-'); s=`${d}T00:00:00.000`; e=`${d}T23:59:59.000`;
        } else if (dp.spanType==='Week' && dp.startDateWeek) {
            const d=dp.startDateWeek.replace(/\//g,'-'); s=`${d}T00:00:00.000`;
            const pw=d.split('-').map(Number); const end=new Date(pw[0],pw[1]-1,pw[2]+6); const fm=n=>String(n).padStart(2,'0'); e=`${end.getFullYear()}-${fm(end.getMonth()+1)}-${fm(end.getDate())}T23:59:59.000`;
        } else if (dp.spanType==='Month' && dp.startDateMonth) {
            const d=dp.startDateMonth.replace(/\//g,'-'); s=`${d}T00:00:00.000`;
            const pts=d.split('-'); const last=new Date(parseInt(pts[0]),parseInt(pts[1]),0);
            const fm2=n=>String(n).padStart(2,'0'); e=`${last.getFullYear()}-${fm2(last.getMonth()+1)}-${fm2(last.getDate())}T23:59:59.000`;
        }
        if (!s||!e) return null;
        return `https://fclm-portal.amazon.com/reports/functionRollup?warehouseId=${warehouseId}&spanType=Intraday&startDate=${s}&endDate=${e}&reportFormat=HTML&processId=${processId}`;
    }

    // Liga de Function Rollup en el formato que usa FCLM al abrir un proceso desde el menú (startDateIntraday/Hour/Minute)
    function buildFunctionRollupIntradayURL(processId, warehouseId) {
        const dp = getDateParams();
        const pid = String(processId).replace(/^0+/, '');
        const q = [
            'reportFormat=HTML', 'warehouseId=' + warehouseId, 'processId=' + pid, 'maxIntradayDays=1', 'spanType=Intraday',
            'startDateIntraday=' + encodeURIComponent(dp.startDateIntraday), 'startHourIntraday=' + dp.startHourIntraday, 'startMinuteIntraday=' + dp.startMinuteIntraday,
            'endDateIntraday=' + encodeURIComponent(dp.endDateIntraday), 'endHourIntraday=' + dp.endHourIntraday, 'endMinuteIntraday=' + dp.endMinuteIntraday,
            'startHourIntraday1=0', 'startMinuteIntraday1=0', 'startHourIntraday2=0', 'startMinuteIntraday2=0',
            'startHourIntraday3=0', 'startMinuteIntraday3=0', 'startHourIntraday4=0', 'startMinuteIntraday4=0'
        ];
        return 'https://fclm-portal.amazon.com/reports/functionRollup?' + q.join('&');
    }

    function buildRemotePPRUrl(wh) {
        const p=new URLSearchParams(window.location.search);
        p.set('warehouseId',wh); p.set('reportFormat','HTML');
        return `https://fclm-portal.amazon.com/reports/processPathRollup?${p.toString()}`;
    }

    function hasExactProcessMatch(cells, name) {
        for (let c of cells) if ((c.textContent||'').trim().toLowerCase()===name.toLowerCase()) return true;
        return false;
    }

    function extractRowData(cells, processName) {
        const ct=cells.map(c=>(typeof c==='string'?c:(c.textContent||'').trim()));
        let volume=null, actualRate=null, planRate=null, percentToPlan=null, deltaToPlanHrs=null;
        const ignore=['EACH','Case','Pallet','each','case','pallet','Package','RC Summary'];
        ct.forEach(t=>{ if(t.includes('%')&&!t.includes('---')){const v=parseFloat(t.replace('%','').replace(/,/g,'')); if(!isNaN(v)&&percentToPlan===null)percentToPlan=v;} });
        const nums=[];
        ct.forEach(t=>{ if(t.includes('%')||['---','-',''].includes(t))return; if(t.toLowerCase()===processName.toLowerCase())return; if(ignore.includes(t))return; const n=parseFloat(t.replace(/,/g,'')); if(!isNaN(n))nums.push(n); });
        if(nums.length>=6){volume=nums[0];actualRate=nums[2];planRate=nums[3];deltaToPlanHrs=nums[5];}
        else if(nums.length>=5){volume=nums[0];actualRate=nums[2];planRate=nums[3];deltaToPlanHrs=nums[4];}
        else if(nums.length>=4){volume=nums[0];actualRate=nums[2];planRate=nums[3];}
        let hoursUsed=null;
        if(NO_PLAN_PROCESSES.includes(processName) && nums.length>=3){ volume=nums[0]; hoursUsed=nums[1]; actualRate=nums[2]; planRate=null; percentToPlan=null; deltaToPlanHrs=null; }
        if(actualRate!==null||percentToPlan!==null) return {name:processName,volume,actualRate,planRate,percentToPlan,deltaToPlanHrs,hoursUsed};
        return null;
    }

    // Fila del RC Summary (DA / THROUGHPUT), misma regla para TLC1 y QYY7.
    // Columnas numéricas tras la unidad (EACH):  1ª = volumen · 2ª = horas trabajadas · 3ª = RATE actual · 4ª = PLAN · 5ª = horas al plan · 6ª = ΔHRS
    function extractRCSummaryRow(cells, processName) {
        const ct = cells.map(c => (c.textContent || '').trim());
        const unitIdx = ct.findIndex(t => ['EACH','Case','Pallet','Package'].includes(t));
        const nums = [];
        ct.forEach((t, i) => {
            if (unitIdx >= 0 && i <= unitIdx) return;
            if (t.toLowerCase() === processName.toLowerCase()) return;
            if (t.includes('%') || ['---','-',''].includes(t)) return;
            const n = parseFloat(t.replace(/,/g, '')); if (!isNaN(n)) nums.push(n);
        });
        if (nums.length < 6) { console.warn('[OB FCLM] RC Summary: fila con menos de 6 columnas numericas', processName, ct); return null; }
        const volume = nums[0];
        const actualRate = nums[2];            // 3ª numérica
        const planRate = nums[3];              // 4ª numérica
        const deltaToPlanHrs = nums[5];        // 6ª numérica
        const percentToPlan = planRate > 0 ? (actualRate / planRate) * 100 : null;
        console.log('[OB FCLM] RC Summary', processName, { volume, actualRate, planRate, deltaToPlanHrs, percentToPlan });
        return { name: processName, volume, actualRate, planRate, percentToPlan, deltaToPlanHrs };
    }

    function extractMetricsFromDocument(doc, config) {
        const allProc=[...config.sections.flatMap(s=>s.processes), ...(config.hiddenProcesses||[])];
        const main=[], prod=[];
        doc.querySelectorAll('table tr').forEach(row=>{
            const cells=row.querySelectorAll('td, th'); if(!cells.length)return;
            allProc.forEach(p=>{ if(hasExactProcessMatch(cells,p)){const d=extractRowData(Array.from(cells),p); if(d&&!main.find(m=>m.name===p))main.push(d);} });
        });
        if(!main.length){
            doc.querySelectorAll('td,span,div').forEach(el=>{
                if(el.children.length)return;
                allProc.forEach(p=>{ if((el.textContent||'').trim().toLowerCase()===p.toLowerCase()){const row=el.closest('tr'); if(row){const d=extractRowData(Array.from(row.querySelectorAll('td,th')),p); if(d&&!main.find(m=>m.name===p))main.push(d);}} });
            });
        }
        const rows=Array.from(doc.querySelectorAll('table tr')); let inRC=false;
        for(let row of rows){
            const cells=row.querySelectorAll('td,th');
            for(let cell of cells){
                const t=(cell.textContent||'').trim(), cs=cell.getAttribute('colspan');
                if(t.match(/^RC\s*Summary\s*$/i))inRC=true;
                if(inRC&&cs&&parseInt(cs)>2){if(t.match(/^FC\s*Summary\s*$/i)||t.match(/^Outbound\s*$/i)||t.match(/^ICQA\s*$/i)||t.match(/^Other\s*$/i))inRC=false;}
            }
            // En QYY7 las filas DA / THROUGHPUT se buscan en toda la página (no solo dentro del bloque RC Summary)
            if(inRC&&cells.length>3){
                const ca=Array.from(cells), ct2=ca.map(c=>(c.textContent||'').trim());
                config.productivity.processes.forEach(proc=>{
                    if(ct2.some(t=>t.toLowerCase()===proc.name.toLowerCase())){
                        const d=extractRCSummaryRow(ca,proc.name)||extractRowData(ca,proc.name);
                        if(d){const key='RC_'+proc.name; if(!prod.find(m=>m.key===key)){d.key=key;d.displayName=proc.displayName;prod.push(d);}}
                    }
                });
            }
        }
        return {main, productivity:prod};
    }

    function fetchValueFromFunctionRollup(processId, warehouseId, valueType) {
        return new Promise(resolve=>{
            const url=buildFunctionRollupURL(processId, warehouseId); if(!url){resolve(null);return;}
            fetch(url,{credentials:'include'}).then(r=>r.text()).then(html=>{
                const doc=new DOMParser().parseFromString(html,'text/html');
                for(let row of doc.querySelectorAll('table tr')){
                    const cells=Array.from(row.querySelectorAll('td,th')), ct=cells.map(c=>(c.textContent||'').trim());
                    if(!ct.some(t=>t==='Total'))continue;
                    if(ct.join(' ').toLowerCase().includes('grand total'))continue;
                    const nums=[];
                    for(let t of ct){
                        if(t==='Total'||t===''||t==='---')continue;
                        if(/[a-zA-Z]{3,}/.test(t)&&!/^\d/.test(t))continue;
                        const n=parseFloat(t.replace(/,/g,''));
                        if(!isNaN(n))nums.push(n);
                    }
                    if(valueType === 'caseUnit'){
                        if(nums.length>=6){resolve(nums[5]);return;}
                    } else if(valueType === 'jobsAndUnits'){
                        if(nums.length>=4){resolve({jobs:nums[1], units:nums[3]});return;}
                    } else if(valueType === 'units' || valueType === 'unitsAsVol'){
                        if(nums.length>=4){resolve(nums[3]);return;}
                    } else if(valueType === 'jph'){
                        if(nums.length>=3){resolve(nums[2]);return;}
                    } else if(valueType === 'uph'){
                        if(nums.length>=5){resolve(nums[4]);return;}
                    } else {
                        if(nums.length>=2){resolve(nums[1]);return;}
                    }
                    break;
                }
                resolve(null);
            }).catch(()=>resolve(null));
        });
    }

    function fetchRemotePPR(whId,config){
        return new Promise(resolve=>{
            fetch(buildRemotePPRUrl(whId),{credentials:'include'}).then(r=>r.text()).then(html=>{
                resolve(extractMetricsFromDocument(new DOMParser().parseFromString(html,'text/html'),config));
            }).catch(()=>resolve({main:[],productivity:[]}));
        });
    }

    function applyExternalVols(whId, metrics, extVals){
        const config = whId === 'QYY7' ? QYY7_CONFIG : TLC1_CONFIG;

        for(let c of config.externalFetch){
            const cases = extVals[whId + '_' + c.targetProcess];
            if(cases != null){
                const m = metrics.find(m => m.name === c.targetProcess);
                if(m){
                    if(c.denOnly){
                        m.densityOnly = true;
                        m.densityCases = cases;
                        m.casesVolume = cases;
                        m.originalVolume = m.volume;
                        m.density = (m.volume != null && cases > 0) ? parseFloat((m.volume / cases).toFixed(1)) : null;
                    } else if(typeof cases === 'object' && cases.jobs != null && cases.units != null){
                        m.casesVolume = cases.jobs;
                        m.originalVolume = cases.units;
                        m.density = (cases.units != null && cases.jobs > 0) ? parseFloat((cases.units / cases.jobs).toFixed(1)) : null;
                        m.volume = cases.jobs;
                    } else if(c.valueIndex === 'unitsAsVol'){
                        m.volume = cases;
                    } else if(c.valueIndex === 'units'){
                        m.casesVolume = m.volume;
                        m.originalVolume = cases;
                        m.density = (cases != null && m.volume > 0) ? parseFloat((cases / m.volume).toFixed(1)) : null;
                    } else {
                        m.originalVolume = m.volume;
                        m.casesVolume = cases;
                        m.density = (m.volume != null && cases > 0) ? parseFloat((m.volume / cases).toFixed(1)) : null;
                        m.volume = cases;
                    }
                }
            }
        }

        // Apply JPH values
        const jphCfg = config.jphConfig || {};
        for(let [procName, cfg] of Object.entries(jphCfg)){
            const jphVal = extVals[whId + '_jph_' + procName];
            const m = metrics.find(m => m.name === procName);
            if(m && jphVal != null){
                const savedPlan = localStorage.getItem(cfg.key);
                const plan = savedPlan ? parseFloat(savedPlan) : cfg.defaultPlan;
                m.jph = Math.round(jphVal);
                m.jphPlan = plan;
                m.jphKey = cfg.key;
                m.jphDefault = cfg.defaultPlan;
                m.jphLabel = cfg.label || 'JPH';
            }
        }

    }

    // ---- Verificación de carga: ambos nodos + Function Rollups. Reintenta lo que falle y reporta el resultado ----
    let lastLoadReport = { ok: true, faltan: [], hora: '' };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    async function withRetry(fn, valido, intentos) {
        let r = null;
        for (let i = 0; i < intentos; i++) {
            try { r = await fn(); } catch (e) { r = null; }
            if (valido(r)) return r;
            if (i < intentos - 1) await sleep(1200 * (i + 1));
        }
        return r;
    }
    const metricasValidas = m => !!m && Array.isArray(m.main) && m.main.length > 0;

    async function loadAllMetrics(){
        const localCfg=CURRENT_WH==='QYY7'?QYY7_CONFIG:TLC1_CONFIG;
        const remoteCfg=CURRENT_WH==='QYY7'?TLC1_CONFIG:QYY7_CONFIG;
        const remoteWH=CURRENT_WH==='QYY7'?'TLC1':'QYY7';
        const faltan = [];

        // Nodo en pantalla (se lee de la propia página)
        const local = extractMetricsFromDocument(document,localCfg);
        if (metricasValidas(local)) metricsStore[CURRENT_WH] = local; else faltan.push(CURRENT_WH + ' (pantalla)');

        const extVals={};
        const tareas=[];

        // Nodo remoto: hasta 3 intentos
        tareas.push(withRetry(() => fetchRemotePPR(remoteWH,remoteCfg), metricasValidas, 3).then(m=>{
            if (metricasValidas(m)) metricsStore[remoteWH]=m; else faltan.push(remoteWH + ' (nodo remoto)');
        }));

        // Function Rollups (densidades, JPH, etc.): hasta 3 intentos cada uno
        const allExternalFetches = [...TLC1_CONFIG.externalFetch, ...QYY7_CONFIG.externalFetch];
        for(let c of allExternalFetches){
            const wh = c.warehouseId;
            tareas.push(withRetry(() => fetchValueFromFunctionRollup(c.processId, wh, c.valueIndex), v => v !== null && v !== undefined, 3).then(v=>{
                extVals[wh + '_' + c.targetProcess] = v;
                if (v === null || v === undefined) faltan.push(wh + ' ' + c.targetProcess + ' (densidad)');
            }));
        }
        const allJphConfigs = [
            ...(TLC1_CONFIG.jphConfig ? Object.entries(TLC1_CONFIG.jphConfig).map(([k,v])=>({...v, name:k, wh:'TLC1'})) : []),
            ...(QYY7_CONFIG.jphConfig ? Object.entries(QYY7_CONFIG.jphConfig).map(([k,v])=>({...v, name:k, wh:'QYY7'})) : [])
        ];
        for(let j of allJphConfigs){
            tareas.push(withRetry(() => fetchValueFromFunctionRollup(j.processId, j.wh, j.fetchType || 'jph'), v => v !== null && v !== undefined, 3).then(v=>{
                extVals[j.wh + '_jph_' + j.name] = v;
                if (v === null || v === undefined) faltan.push(j.wh + ' ' + j.name + ' (JPH/UPH)');
            }));
        }

        await Promise.all(tareas);
        applyExternalVols('QYY7', metricsStore.QYY7.main, extVals);
        applyExternalVols('TLC1', metricsStore.TLC1.main, extVals);

        // Los dos nodos deben tener datos principales y de productividad
        ['TLC1','QYY7'].forEach(n => {
            if (!metricsStore[n].main.length && !faltan.some(f => f.indexOf(n) === 0)) faltan.push(n + ' (sin procesos)');
            if (!metricsStore[n].productivity.length) faltan.push(n + ' (productividad)');
        });
        lastLoadReport = { ok: faltan.length === 0, faltan: faltan, hora: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) };
        console.log('[OB FCLM] Carga ' + (lastLoadReport.ok ? 'completa' : 'incompleta: ' + faltan.join(', ')));
        return lastLoadReport;
    }

    function getStatus(pct,rate,plan){
        if(plan!=null&&plan===0) return 'on';
        if(rate!=null&&plan!=null&&plan>0)return rate>=plan?'on':'off';
        if(pct!=null)return pct>=100?'on':'off';
        return 'na';
    }
    function getProdStatus(pct){ if(pct==null)return 'na'; if(pct>=100)return 'g'; if(pct>=90)return 'o'; return 'r'; }

    // Dark theme tokens (dark cards, colored status borders)
    const T = {
        on:  {bg:'rgba(255,255,255,0.06)', border:'#30d158', accent:'#30d158', text:'#f5f5f7', arrow:'\u25B2'},
        off: {bg:'rgba(255,255,255,0.06)', border:'#ff453a', accent:'#ff453a', text:'#f5f5f7', arrow:'\u25BC'},
        na:  {bg:'rgba(255,255,255,0.03)', border:'#636366', accent:'#8e8e93', text:'#aeaeb2', arrow:'\u25CF'},
        pg:  {bg:'rgba(255,255,255,0.06)', border:'#30d158', accent:'#30d158', text:'#f5f5f7'},
        po:  {bg:'rgba(255,255,255,0.06)', border:'#ff9f0a', accent:'#ff9f0a', text:'#f5f5f7'},
        pr:  {bg:'rgba(255,255,255,0.06)', border:'#ff453a', accent:'#ff453a', text:'#f5f5f7'},
        pna: {bg:'rgba(255,255,255,0.03)', border:'#636366', accent:'#8e8e93', text:'#aeaeb2'}
    };

    function fmt(v){ return v!=null ? v.toLocaleString() : '—'; }
    function fmtRound(v){ return v!=null ? Math.round(v).toLocaleString() : '—'; }
    function fmtDelta(v){ if(v==null)return '—'; const r=Math.round(v); return (r>0?'+':'')+r.toLocaleString(); }
    function fmtPct(v){ return v!=null ? Math.round(v)+'%' : '—'; }
    function fmtDen(v){ return v!=null ? Math.round(v).toLocaleString() : '\u2014'; }


    function buildLinkButtons(pn, whConfig) {
        const items = (whConfig && whConfig.processLinkMenu && whConfig.processLinkMenu[pn]) ? whConfig.processLinkMenu[pn] : [];
        if (!items.length) return null;
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px;margin-top:3px;width:100%;';
        items.forEach(function(lnk) {
            const href = (lnk.processId ? buildFunctionRollupURL(lnk.processId, whConfig.id) : lnk.url) || '';
            if (!href) return;
            const a = document.createElement('a');
            a.href = href; a.target = '_blank'; a.textContent = lnk.name;
            a.style.cssText = 'flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:7px 10px;border-radius:980px;background:rgba(255,255,255,0.08);color:#f5f5f7;font-size:11.5px;font-weight:600;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background .15s ease;';
            a.addEventListener('mouseenter', function() { a.style.background = '#0a84ff'; a.style.color = '#ffffff'; });
            a.addEventListener('mouseleave', function() { a.style.background = 'rgba(255,255,255,0.08)'; a.style.color = '#f5f5f7'; });
            row.appendChild(a);
        });
        return row.childNodes.length ? row : null;
    }

    const INTRADAY_LINK_PROCESSES = ['TO Problem Solve'];

    function makeProcessCard(m, pn, isCase, whConfig) {
        const dn = DISPLAY_NAMES[pn] || pn;
        const processId = whConfig && whConfig.processLinks ? whConfig.processLinks[pn] : null;
        const linkURL = processId ? (INTRADAY_LINK_PROCESSES.includes(pn) ? buildFunctionRollupIntradayURL(processId, whConfig.id) : buildFunctionRollupURL(processId, whConfig.id)) : null;
        const dropdown = whConfig && whConfig.processDropdowns ? whConfig.processDropdowns[pn] : null;
        const subMenu = whConfig && whConfig.processSubMenu ? whConfig.processSubMenu[pn] : null;
        let linkBtn = '';
        if (false && subMenu && linkURL) {
            linkBtn = `<a href="${linkURL}" target="_blank" title="Ver detalle" style="text-decoration:none;font-size:11px;margin-left:4px;opacity:0.5;transition:opacity 0.2s;">\u2197\uFE0F</a><span style="font-size:9px;margin-left:2px;opacity:0.7;cursor:default;">\u25BC</span>`;
        } else if (false && subMenu) {
            linkBtn = `<span style="font-size:8px;margin-left:4px;opacity:0.5;cursor:default;">\u25BC</span>`;
        } else if (dropdown && dropdown.length > 0) {
            const ddId = 'fclm-dd-' + pn.replace(/[^a-zA-Z0-9]/g, '') + '-' + whConfig.id;
            let ddItems = '';
            dropdown.forEach(item => {
                const itemURL = buildFunctionRollupURL(item.processId, whConfig.id);
                if (itemURL) {
                    ddItems += `<a href="${itemURL}" target="_blank" style="display:block;padding:4px 10px;color:#f5f5f7;text-decoration:none;font-size:10px;font-weight:500;white-space:nowrap;transition:background 0.15s;" onmouseenter="this.style.background='#374151'" onmouseleave="this.style.background='transparent'">${item.label}</a>`;
                }
            });
            linkBtn = `<span style="position:relative;display:inline-block;margin-left:3px;cursor:pointer;" onmouseenter="this.querySelector('.fclm-dropdown').style.display='block'" onmouseleave="this.querySelector('.fclm-dropdown').style.display='none'"><span style="font-size:11px;opacity:0.7;transition:opacity 0.2s;" onmouseenter="this.style.opacity='1'" onmouseleave="this.style.opacity='0.7'">↗️</span><div class="fclm-dropdown" style="display:none;position:absolute;top:100%;left:50%;transform:translateX(-50%);background:#1a2332;border:1px solid #374151;border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,0.5);z-index:100;min-width:70px;padding:4px 0;margin-top:2px;">${ddItems}</div></span>`;
        } else if (linkURL) {
            linkBtn = `<a href="${linkURL}" target="_blank" title="Ver detalle" style="text-decoration:none;font-size:11px;margin-left:4px;opacity:0.5;transition:opacity 0.2s;cursor:pointer;" onmouseenter="this.style.opacity='1'" onmouseleave="this.style.opacity='0.7'">↗️</a>`;
        }
        const card = document.createElement('div');
        card.className = 'fclm-card';

        const hasCasesVol = m && m.originalVolume != null && m.casesVolume != null;
        const isPallet = whConfig && whConfig.palletBlocks && whConfig.palletBlocks.includes(pn);
        const noDen = whConfig && whConfig.noDenBlocks && whConfig.noDenBlocks.includes(pn);
        const hasDenOnly = m && m.densityOnly === true;

        if (m) {
            const noPlan = NO_PLAN_PROCESSES.includes(pn);
            const st = noPlan ? 'na' : getStatus(m.percentToPlan, m.actualRate, m.planRate);
            const th = T[st];
            const pctVal = m.percentToPlan != null ? Math.min(m.percentToPlan, 150) : 0;
            const barW = Math.min((pctVal / 150) * 100, 100).toFixed(1);

            card.style.cssText = `
                background:${th.bg};
                border:1px solid rgba(255,255,255,0.08);
                border-radius:12px;
                padding:6px 9px;
                flex:1 1 0; min-width:0;
                display:flex; flex-direction:column; gap:4px;
            `;

            let volHTML = '';
            const lbl = 'color:#8e8e93;font-size:9.5px;font-weight:500;letter-spacing:0.2px;text-align:center;line-height:1.2;';
            const val = 'color:#f5f5f7;font-weight:600;font-size:12px;white-space:nowrap;text-align:center;line-height:1.25;';
            if (hasCasesVol) {
                const isTote = whConfig && whConfig.toteBlocks && whConfig.toteBlocks.includes(pn);
                const cLabel = isTote ? 'Totes / Vol' : (isPallet ? 'Pallets / Vol' : 'Cases / Vol');
                const denBlock = noDen ? '' : '<div style="text-align:center;min-width:0;"><div style="' + lbl + '">Den</div><div style="color:' + th.accent + ';font-weight:600;font-size:12px;white-space:nowrap;text-align:center;">' + fmtDen(m.density) + '</div></div>';
                volHTML = `
                    <div style="text-align:center;min-width:0;">
                        <div style="${lbl}">${cLabel}</div>
                        <div style="${val}">${fmt(m.casesVolume)} / ${fmt(m.originalVolume)}</div>
                    </div>
                    ${denBlock}
                `;
            } else if (hasDenOnly) {
                volHTML = `
                    <div style="text-align:center;min-width:0;">
                        <div style="${lbl}">Cases / Vol</div>
                        <div style="${val}">${fmt(m.casesVolume)} / ${fmt(m.originalVolume)}</div>
                    </div>
                    <div style="text-align:center;min-width:0;">
                        <div style="${lbl}">Den</div>
                        <div style="color:${th.accent};font-weight:600;font-size:12px;white-space:nowrap;text-align:center;">${fmtDen(m.density)}</div>
                    </div>
                `;
            } else {
                volHTML = `
                    <div style="text-align:center;min-width:0;">
                        <div style="${lbl}">Vol</div>
                        <div style="${val}">${fmt(m.volume)}</div>
                    </div>
                `;
            }

            const jphBlock = m.jph != null
                ? '<div style="text-align:center;min-width:0;"><div style="' + lbl + '">' + (m.jphLabel || 'JPH') + '</div><div style="font-size:12px;white-space:nowrap;text-align:center;"><span style="color:' + (m.jph >= m.jphPlan ? '#30d158' : '#ff453a') + ';font-weight:600;">' + fmtRound(m.jph) + '</span><span style="color:#636366;"> / </span><span style="color:#aeaeb2;font-weight:500;">' + fmtRound(m.jphPlan) + '</span></div></div>'
                : '';
            card.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <span style="display:flex;align-items:center;gap:5px;min-width:0;flex:1;">
                        <span style="width:6px;height:6px;border-radius:50%;background:${th.border};flex-shrink:0;"></span>
                        <span style="color:#f5f5f7;font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;">${dn}${linkBtn}</span>
                    </span>
                    <span style="color:${th.accent};font-weight:700;font-size:13px;white-space:nowrap;">${noPlan ? 'Sin plan' : fmtPct(m.percentToPlan)}</span>
                </div>
                <div style="height:2px;background:rgba(255,255,255,0.10);border-radius:2px;overflow:hidden;">
                    <div style="height:100%;width:${barW}%;background:${th.border};border-radius:2px;transition:width .4s ease;"></div>
                </div>
                <div style="display:flex;justify-content:space-around;align-items:flex-start;gap:8px;text-align:center;">
                    ${volHTML}
                    <div style="text-align:center;min-width:0;">
                        <div style="${lbl}">${noPlan ? 'Rate' : 'Rate / Plan'}</div>
                        <div style="font-size:12px;white-space:nowrap;text-align:center;">
                            <span style="color:${noPlan ? '#f5f5f7' : th.accent};font-weight:600;">${fmtRound(m.actualRate)}</span>${noPlan ? '' : '<span style="color:#636366;"> / </span><span style="color:#aeaeb2;font-weight:500;">' + fmtRound(m.planRate) + '</span>'}
                        </div>
                    </div>
                    <div style="text-align:center;min-width:0;">
                        <div style="${lbl}">${noPlan ? 'Hrs' : '\u0394 Hrs'}</div>
                        <div style="color:${noPlan ? '#f5f5f7' : th.accent};font-weight:600;font-size:12px;white-space:nowrap;text-align:center;">${noPlan ? fmtRound(m.hoursUsed) : fmtDelta(m.deltaToPlanHrs)}</div>
                    </div>
                    ${jphBlock}
                </div>
            `;
        } else {
            card.style.cssText = `
                background:${T.na.bg};border:1px solid rgba(255,255,255,0.06);border-radius:12px;
                padding:6px 9px;flex:1 1 0;min-width:0;
                display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;
            `;
            card.innerHTML = `
                <div style="color:#aeaeb2;font-weight:600;font-size:13px;">${dn}${linkBtn}</div>
                <div style="color:#636366;font-size:9px;">sin datos</div>
            `;
        }

        const linkRow = buildLinkButtons(pn, whConfig);
        if (linkRow) card.appendChild(linkRow);

        return card;
    }

    function makeProdCard(m, proc, deltaHrs, customTarget) {
        const card = document.createElement('div');
        card.className = 'fclm-card';

        if (m) {
            let displayRate = m.actualRate;
            let displayPlan = m.planRate;
            let displayPct = m.percentToPlan;
            if (customTarget != null && displayRate != null) {
                displayPlan = customTarget;
                displayPct = (displayRate / customTarget) * 100;
            }
            const ps = getProdStatus(displayPct);
            const th = T['p'+ps] || T.pna;
            const pctVal = displayPct != null ? Math.min(displayPct, 150) : 0;
            const barW = Math.min((pctVal / 150) * 100, 100).toFixed(1);

            card.style.cssText = `
                background:${th.bg};
                border:1px solid rgba(255,255,255,0.08);
                border-radius:12px;
                padding:7px 9px;
                flex:1; min-width:0;
                display:flex; flex-direction:column; align-items:center; gap:3px;
            `;
            const pl = 'color:#8e8e93;font-size:9.5px;font-weight:500;letter-spacing:0.2px;';
            const dh = (deltaHrs != null)
                ? '<div style="font-size:11px;font-weight:600;color:' + (deltaHrs >= 0 ? '#30d158' : '#ff453a') + ';">\u0394 ' + fmtDelta(deltaHrs) + ' hrs</div>'
                : '';
            card.innerHTML = `
                <div style="color:#aeaeb2;font-weight:500;font-size:12px;">${proc.displayName}</div>
                <div style="color:${th.accent};font-weight:700;font-size:20px;line-height:1.05;letter-spacing:-0.5px;">${displayPct != null ? Math.round(displayPct)+'%' : '\u2014'}</div>
                <div style="width:100%;height:2px;background:rgba(255,255,255,0.10);border-radius:2px;overflow:hidden;">
                    <div style="height:100%;width:${barW}%;background:${th.border};border-radius:2px;transition:width .4s ease;"></div>
                </div>
                <div style="font-size:12px;white-space:nowrap;">
                    <span style="${pl}">Rate / ${customTarget != null ? 'Target' : 'Plan'}&nbsp;</span><span style="color:${th.accent};font-weight:600;">${fmtRound(displayRate)}</span><span style="color:#636366;"> / </span><span style="color:#aeaeb2;font-weight:500;">${fmtRound(displayPlan)}</span>
                </div>
                ${dh}
            `;

        } else {
            card.style.cssText = `
                background:${T.pna.bg};border:1px solid rgba(255,255,255,0.06);border-radius:12px;
                padding:7px 9px;flex:1;min-width:0;
                display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;
            `;
            card.innerHTML = `
                <div style="color:#aeaeb2;font-weight:500;font-size:12px;">${proc.displayName}</div>
                <div style="color:#636366;font-size:9px;">sin datos</div>
            `;
        }
        return card;
    }

    function exportToCSV(){
        const now=new Date(), ts=now.toISOString().slice(0,19).replace(/[T:]/g,'-');
        const rows=['OB FCLM Report - '+now.toLocaleString(),'','Warehouse,Seccion,Proceso,Volume,Rate,Plan Rate,% to Plan,Delta Hrs'];
        [TLC1_CONFIG,QYY7_CONFIG].forEach(wc=>{
            const mm=metricsStore[wc.id].main, pm=metricsStore[wc.id].productivity;
            rows.push('',`===== ${wc.id} =====`);
            wc.sections.forEach(sec=>{
                rows.push('--- '+sec.name.replace('OUTBOUND2','OUTBOUND')+' '+wc.id+' ---');
                sec.processes.forEach(pn=>{
                    const m=mm.find(x=>x.name===pn), dn=DISPLAY_NAMES[pn]||pn;
                    if(m){
                        let vol = m.volume;
                        let extraCols = '';
                        if(m.casesVolume != null && m.originalVolume != null){
                            extraCols = ',' + m.casesVolume + ',' + m.originalVolume;
                        }
                        rows.push([wc.id,sec.name.replace('OUTBOUND2','OUTBOUND'),dn,vol||'',m.actualRate||'',m.planRate||'',m.percentToPlan!=null?m.percentToPlan+'%':'',m.deltaToPlanHrs||''].join(','));
                    }
                    else rows.push([wc.id,sec.name.replace('OUTBOUND2','OUTBOUND'),dn,'','','','',''].join(','));
                });
            });
            rows.push(`--- ${wc.productivity.name} ---`);
            wc.productivity.processes.forEach(proc=>{
                const m=pm.find(x=>x.key==='RC_'+proc.name);
                if(m) rows.push([wc.id,wc.productivity.name,proc.displayName,'',m.actualRate||'',m.planRate||'',m.percentToPlan!=null?m.percentToPlan+'%':'',''].join(','));
                else rows.push([wc.id,wc.productivity.name,proc.displayName,'','','','',''].join(','));
            });
        });
        const blob=new Blob([rows.join('\n')],{type:'text/csv;charset=utf-8;'});
        const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`OB_FCLM_${ts}.csv`; a.click();
    }


    function getPillOrigin() {
        const savedPos = JSON.parse(localStorage.getItem('fclm-pill-pos') || 'null');
        const x = savedPos ? savedPos.x + 22 : 42;
        const y = savedPos ? savedPos.y + 22 : 42;
        return `${x}px ${y}px`;
    }

    function createMinPill() {
        document.getElementById('fclm-pill')?.remove();
        const pill = document.createElement('div');
        pill.id = 'fclm-pill';
        const savedPos = JSON.parse(localStorage.getItem('fclm-pill-pos') || 'null');
        const posX = savedPos ? savedPos.x : 20;
        const posY = savedPos ? savedPos.y : 20;
        pill.style.cssText = `
            position:fixed;left:${posX}px;top:${posY}px;z-index:99999;
            width:40px;height:40px;
            background:rgba(0,0,0,0.88);
            backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);
            border:1px solid rgba(255,255,255,0.12);
            border-radius:50%;
            display:flex;align-items:center;justify-content:center;
            cursor:grab;
            box-shadow:0 6px 20px rgba(0,0,0,0.4);
            font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',sans-serif;
            user-select:none;
            transition:transform .2s ease, box-shadow .2s ease;
        `;
        pill.innerHTML = `<span style="font-size:11px;font-weight:700;color:#f5f5f7;letter-spacing:0.3px;">OB</span>`;
        pill.classList.add('appearing');
        setTimeout(()=> pill.classList.remove('appearing'), 350);

        pill.addEventListener('mouseenter',()=>{
            pill.style.transform='scale(1.15)';
            pill.style.boxShadow='0 8px 26px rgba(0,0,0,0.55)';
        });
        pill.addEventListener('mouseleave',()=>{
            pill.style.transform='scale(1)';
            pill.style.boxShadow='0 6px 20px rgba(0,0,0,0.4)';
        });

        let isDragging=false, startX, startY, origX, origY, moved=false;
        pill.addEventListener('mousedown',(e)=>{isDragging=true;moved=false;pill.style.cursor='grabbing';startX=e.clientX;startY=e.clientY;origX=pill.offsetLeft;origY=pill.offsetTop;e.preventDefault();});
        document.addEventListener('mousemove',(e)=>{if(!isDragging)return;moved=true;const dx=e.clientX-startX,dy=e.clientY-startY;let nX=origX+dx,nY=origY+dy;nX=Math.max(0,Math.min(nX,window.innerWidth-pill.offsetWidth));nY=Math.max(0,Math.min(nY,window.innerHeight-pill.offsetHeight));pill.style.left=nX+'px';pill.style.top=nY+'px';});
        document.addEventListener('mouseup',()=>{if(!isDragging)return;isDragging=false;pill.style.cursor='grab';if(moved)localStorage.setItem('fclm-pill-pos',JSON.stringify({x:pill.offsetLeft,y:pill.offsetTop}));});
        pill.addEventListener('click',(e)=>{
            if(moved){moved=false;return;}
            e.stopPropagation();
            pill.classList.add('disappearing');
            setTimeout(()=>{
                isMinimized=false;
                pill.remove();
                createBanner();
            },300);
        });
        document.body.appendChild(pill);
        document.body.style.paddingTop='0px';
    }

    function createBanner() {
        const _prevBanner=document.getElementById('fclm-banner');
        window._fclmRedraw=!!_prevBanner;
        _prevBanner?.remove();
        document.getElementById('fclm-pill')?.remove();
        injectStyles();
        if (isMinimized) { createMinPill(); return; }

        const banner = document.createElement('div');
        banner.id = 'fclm-banner';
        banner.style.cssText = `
            position:fixed;top:0;left:0;right:0;z-index:99999;
            background:rgba(0,0,0,0.92);
            backdrop-filter:blur(28px) saturate(180%);-webkit-backdrop-filter:blur(28px) saturate(180%);
            display:flex;flex-direction:column;
            box-shadow:0 8px 30px rgba(0,0,0,0.35);
            border-bottom:1px solid rgba(255,255,255,0.08);
            font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Inter,Roboto,sans-serif;
            color:#f5f5f7;
        `;
        const origin = getPillOrigin();
        banner.style.transformOrigin = origin;
        banner.style.transform = 'scale(0.05)';
        banner.style.opacity = '0';
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                banner.style.transform = 'scale(1)';
                banner.style.opacity = '1';
            });
        });

        const titleBar = document.createElement('div');
        titleBar.id = 'fclm-title-bar';
        const now = new Date();
        const timeStr = now.toLocaleTimeString('es-MX', {hour:'2-digit',minute:'2-digit',second:'2-digit'});
        const dateStr = now.toLocaleDateString('es-MX', {weekday:'short',year:'numeric',month:'short',day:'numeric'});
        titleBar.style.cssText = `
            display:flex;justify-content:space-between;align-items:center;
            padding:6px 14px;
            background:transparent;
            border-bottom:1px solid rgba(255,255,255,0.06);
            cursor:default;
        `;
        const iconBtn = 'width:22px;height:22px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.08);border:none;border-radius:50%;color:#f5f5f7;font-size:12px;cursor:pointer;transition:background .15s ease;';
        titleBar.innerHTML = `
            <div style="display:flex;align-items:center;gap:8px;">
                <span style="color:#f5f5f7;font-weight:600;font-size:12px;letter-spacing:-0.1px;">OB FCLM Report</span>
                <span style="color:#636366;font-size:10px;font-weight:500;">v${SCRIPT_VERSION}</span>
                <span id="fclm-version-status-btn" style="
                    font-size:10px;font-weight:500;
                    padding:2px 10px;border-radius:980px;
                    background:rgba(255,255,255,0.08);border:none;
                    color:#8e8e93;cursor:default;
                    transition:all .2s ease;
                ">Verificando…</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
                <span id="fclm-load-chip" style="font-size:10px;font-weight:600;padding:2px 10px;border-radius:980px;background:rgba(255,255,255,0.08);color:#8e8e93;cursor:pointer;white-space:nowrap;transition:background .15s ease;user-select:none;">…</span>
                <span id="fclm-ar-chip" style="font-size:10px;font-weight:600;padding:2px 10px;border-radius:980px;background:rgba(255,255,255,0.08);color:#8e8e93;cursor:pointer;white-space:nowrap;transition:background .15s ease;user-select:none;">\u21BB \u2026</span>
                <span style="color:#8e8e93;font-size:10px;font-weight:500;">${dateStr} · ${timeStr}</span>
                <div id="fclm-refresh-btn" title="Actualizar ahora" style="${iconBtn}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg></div>
                <div id="fclm-settings-btn" title="Configuración de JPH/UPH" style="${iconBtn}">\u2699\uFE0F</div>
                <div id="fclm-min-btn" title="Minimizar" style="${iconBtn}font-size:14px;font-weight:600;line-height:1;">\u2212</div>
            </div>
        `;
        banner.appendChild(titleBar);

        const contentWrap = document.createElement('div');
        contentWrap.id = 'fclm-content-wrap';
        contentWrap.style.cssText = 'padding:8px 12px 8px 12px;display:flex;flex-direction:column;gap:8px;overflow:visible;';

        [TLC1_CONFIG, QYY7_CONFIG].forEach((wc, wi) => {
            const mm = metricsStore[wc.id].main;
            const pm = metricsStore[wc.id].productivity;

            const whBlock = document.createElement('div');
            whBlock.style.cssText = 'display:flex;align-items:stretch;gap:10px;';

            const badge = document.createElement('div');
            badge.style.cssText = `
                display:flex;align-items:center;justify-content:center;
                width:22px;min-width:22px;flex-shrink:0;
                background:transparent;border-radius:8px;
                color:#f5f5f7;font-weight:700;font-size:10px;
                letter-spacing:1.5px;writing-mode:vertical-rl;transform:rotate(180deg);
                border-right:2px solid ${wc.color};padding-right:4px;
            `;
            badge.textContent = wc.id;
            whBlock.appendChild(badge);

            const secPanel = document.createElement('div');
            secPanel.style.cssText = 'display:flex;flex-direction:column;gap:6px;flex:1;min-width:0;';

            wc.sections.forEach((sec, si) => {
                const secRow = document.createElement('div');
                secRow.style.cssText = 'display:flex;flex-wrap:nowrap;align-items:stretch;gap:6px;flex:1;min-width:0;';

                sec.processes.forEach(pn => {
                    const m = mm.find(x => x.name === pn);
                    const isCase = wc.casesBlocks.includes(pn);
                    secRow.appendChild(makeProcessCard(m, pn, isCase, wc));
                });
                secPanel.appendChild(secRow);
                if (si === 0) {
                    const div = document.createElement('div');
                    div.style.cssText = 'display:none;';
                    secPanel.appendChild(div);
                }
            });

            whBlock.appendChild(secPanel);

            const vSep = document.createElement('div');
            vSep.style.cssText = 'width:1px;flex-shrink:0;align-self:stretch;background:rgba(255,255,255,0.07);margin:2px 0;';
            whBlock.appendChild(vSep);

            const prodPanel = document.createElement('div');
            prodPanel.style.cssText = 'display:flex;flex-direction:column;gap:5px;flex-shrink:0;width:280px;justify-content:center;';
            const prodTitle = document.createElement('div');
            prodTitle.style.cssText = `color:#8e8e93;font-size:9px;font-weight:600;letter-spacing:0.6px;text-align:left;text-transform:uppercase;`;
            prodTitle.textContent = wc.productivity.name;
            prodPanel.appendChild(prodTitle);
            const prodRow = document.createElement('div');
            prodRow.style.cssText = 'display:flex;gap:6px;flex:1;';
            wc.productivity.processes.forEach(proc => {
                const m = pm.find(x => x.key === 'RC_' + proc.name);
                let dHrs = (m && m.deltaToPlanHrs != null) ? m.deltaToPlanHrs : null;
                if (dHrs == null && wc.deltaHrsMap && wc.deltaHrsMap[proc.name]) {
                    const srcProc = mm.find(x => x.name === wc.deltaHrsMap[proc.name]);
                    if (srcProc) dHrs = srcProc.deltaToPlanHrs;
                }
                // Custom target override (e.g. TLC1 Inbound vs 190)
                let customTarget = null;
                if (proc.customTarget) {
                    const saved = localStorage.getItem(proc.customTargetKey);
                    customTarget = saved ? parseFloat(saved) : proc.customTarget;
                }
                prodRow.appendChild(makeProdCard(m, proc, dHrs, customTarget));
            });
            prodPanel.appendChild(prodRow);
            if (wc.id === 'TLC1') {
                const pr = mm.find(x => x.name === 'Pallet Receive');
                const pallets = pr ? pr.volume : null;
                const units = (pr && pr.originalVolume != null) ? pr.originalVolume : null;
                const lb = 'color:#8e8e93;font-size:9.5px;font-weight:500;letter-spacing:0.2px;';
                const vl = 'color:#f5f5f7;font-weight:600;font-size:15px;line-height:1.1;';
                const pc = document.createElement('div');
                pc.className = 'fclm-card';
                pc.id = 'fclm-pallet-info';
                pc.style.cssText = 'align-self:center;width:100%;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:6px 10px;display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center;';
                pc.innerHTML = '<div style="color:#aeaeb2;font-weight:500;font-size:12px;">Pallet Receive</div>'
                    + '<div style="display:flex;gap:14px;align-items:flex-end;">'
                    + '<div style="text-align:center;"><div style="' + vl + '">' + fmt(pallets) + '</div><div style="' + lb + '">Pallets</div></div>'
                    + '<div style="text-align:center;"><div style="' + vl + '">' + fmt(units) + '</div><div style="' + lb + '">Units</div></div>'
                    + '</div>';
                prodPanel.appendChild(pc);
            }

            if (wc.id === 'QYY7') {
                const av = document.createElement('div');
                av.id = 'fclm-avery-info';
                av.className = 'fclm-card';
                av.style.cssText = 'align-self:center;width:100%;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:6px 10px;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;';
                const ttl = document.createElement('div');
                ttl.style.cssText = 'color:#aeaeb2;font-weight:500;font-size:12px;';
                ttl.textContent = 'AVERY';
                av.appendChild(ttl);
                const btnRow = document.createElement('div');
                btnRow.style.cssText = 'display:flex;gap:6px;width:100%;';
                [
                    { ico: '\uD83D\uDCCA', txt: 'Dashboard', url: 'https://routing-dashboard-tlc1.beta.harmony.a2z.com/' },
                    { ico: '\uD83D\uDD00', txt: 'Routing', url: 'https://routing-tool-iad.aka.amazon.com/tote-route?jobName=CheckDestination' }
                ].forEach(function(b) {
                    const a = document.createElement('a');
                    a.href = b.url; a.target = '_blank'; a.rel = 'noopener';
                    a.innerHTML = '<span style="font-size:12px;">' + b.ico + '</span><span>' + b.txt + '</span>';
                    a.style.cssText = 'flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;gap:6px;padding:7px 10px;border-radius:980px;background:rgba(255,255,255,0.08);color:#f5f5f7;font-size:11px;font-weight:600;text-decoration:none;white-space:nowrap;transition:background .15s ease,color .15s ease;';
                    a.addEventListener('mouseenter', function() { a.style.background = '#0a84ff'; a.style.color = '#ffffff'; });
                    a.addEventListener('mouseleave', function() { a.style.background = 'rgba(255,255,255,0.08)'; a.style.color = '#f5f5f7'; });
                    btnRow.appendChild(a);
                });
                av.appendChild(btnRow);
                prodPanel.appendChild(av);
            }

            whBlock.appendChild(prodPanel);
            contentWrap.appendChild(whBlock);

            if (wi === 0) {
                const hSep = document.createElement('div');
                hSep.style.cssText = 'border-bottom:1px solid rgba(255,255,255,0.07);margin:0 4px;';
                contentWrap.appendChild(hSep);
            }
        });

        const footerBtnStyle = 'background:rgba(255,255,255,0.07);border:none;color:#f5f5f7;border-radius:980px;padding:6px 14px;cursor:pointer;font-size:11px;font-weight:500;font-family:inherit;white-space:nowrap;';
        function addHover(b){ b.className='fclm-btn'; b.addEventListener('mouseenter',()=>{b.style.background='#0a84ff';b.style.color='#ffffff';}); b.addEventListener('mouseleave',()=>{b.style.background='rgba(255,255,255,0.07)';b.style.color='#f5f5f7';}); }
        function mkBtn(txt,action){
            const b=document.createElement('button');
            b.textContent=txt;
            b.style.cssText=footerBtnStyle;
            addHover(b);
            if(typeof action==='function') b.addEventListener('click',action);
            else b.addEventListener('click',()=>{window.open(action,'_blank');});
            return b;
        }

        // ----- Footer por secciones: Avance/Performance | Managers | Staffing | Herramientas | (derecha) TLC1 Flow -----
        function mkSection(title, nodes) {
            const box = document.createElement('div');
            box.style.cssText = 'display:flex;flex-direction:column;gap:3px;align-items:center;padding:4px 10px 6px;border-radius:12px;background:rgba(255,255,255,0.035);border:1px solid rgba(255,255,255,0.06);';
            const t = document.createElement('div');
            t.style.cssText = 'color:#8e8e93;font-size:9px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;';
            t.textContent = title;
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;gap:5px;align-items:center;flex-wrap:wrap;justify-content:center;';
            nodes.forEach(n => row.appendChild(n));
            box.appendChild(t); box.appendChild(row);
            return box;
        }

        const footerWrap = document.createElement('div');
        footerWrap.style.cssText = 'display:flex;justify-content:flex-start;align-items:stretch;gap:8px;padding-top:2px;width:100%;flex-wrap:wrap;';

        // 1) Avance al Plan / Performance
        footerWrap.appendChild(mkSection('Seguimiento', [ptButton('avance', '\uD83D\uDCC8', 'Avance al Plan'), ptButton('perf', '\u26A1', 'Performance')]));
        // 2) Managers
        footerWrap.appendChild(mkSection('Managers', [
            mkBtn('\uD83D\uDD52 Time Card','https://atoz.amazon.work/timecard/managerView/'),
            mkBtn('\uD83D\uDCAC Engage','https://atoz.amazon.work/engage/conversation-hub?f=NrBEHkDkH0AUCUCiBZAkgZUaANAb1AG4CGANgK4CmoAXKAC4BOloAvgLptA'),
            mkBtn('\uD83D\uDC65 Asistencia AA','https://fclm-portal.amazon.com/reports/ppaAttendance?&warehouseId=TLC1')
        ]));
        // 3) Staffing
        footerWrap.appendChild(mkSection('Staffing', [
            mkBtn('\u23F1\uFE0F Tiempo Muerto','https://fclm-portal.amazon.com/reports/timeOnTask?&warehouseId=TLC1'),
            mkBtn('\uD83D\uDCF1 Escanear','https://fcmenu-iad-regionalized.corp.amazon.com/TLC1/laborTrackingKiosk'),
            mkBtn('\uD83D\uDD00 Transfers','https://fclm-portal.amazon.com/laborTransfer/schedule?&warehouseId=TLC1'),
            mkBtn('\uD83E\uDDED ZoneRa','https://zone-ra.amazon.dev/roster/tlc1/ob/dock/')
        ]));
        // 4) Herramientas
        footerWrap.appendChild(mkSection('Herramientas', [
            mkBtn('\uD83D\uDD27 Troubleshoot','https://trans-logistics.amazon.com/sortcenter/tantei?nodeId=TLC1'),
            mkBtn('\uD83D\uDD0D FC Research','https://qi-fcresearch-na.corp.amazon.com/TLC1/results?s='),
            mkBtn('\uD83E\uDDFE ASIN Profile','https://rno-tools.corp.amazon.com/kiosk/asin_profile/?fc=TLC1'),
            mkBtn('\uD83D\uDDA8\uFE0F Impresi\u00F3n STKS','https://stem-na.corp.amazon.com/node/TLC1/equipment')
        ]));

        // Botón grande TLC1 Flow (siempre hasta la derecha)
        const flowBtn = document.createElement('button');
        flowBtn.id = 'fclm-flow-btn';
        flowBtn.innerHTML = '<span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:7px;background:rgba(255,255,255,0.14);font-size:13px;">\uD83D\uDD04</span><span>TLC1 Flow</span>';
        flowBtn.style.cssText = 'display:inline-flex;align-items:center;align-self:center;gap:8px;margin-left:auto;flex-shrink:0;background:rgba(255,255,255,0.07);border:1px solid rgba(10,132,255,0.55);color:#f5f5f7;border-radius:980px;padding:8px 20px 8px 8px;cursor:pointer;font-size:13px;font-weight:700;font-family:inherit;white-space:nowrap;transition:background .18s ease,color .18s ease,transform .18s ease,box-shadow .18s ease;';
        flowBtn.addEventListener('mouseenter', () => { flowBtn.style.background = '#0a84ff'; flowBtn.style.color = '#ffffff'; flowBtn.style.transform = 'translateY(-1px)'; flowBtn.style.boxShadow = '0 8px 20px rgba(10,132,255,0.40)'; });
        flowBtn.addEventListener('mouseleave', () => { flowBtn.style.background = 'rgba(255,255,255,0.07)'; flowBtn.style.color = '#f5f5f7'; flowBtn.style.transform = 'none'; flowBtn.style.boxShadow = 'none'; });
        flowBtn.addEventListener('click', () => { window.open('https://tlc1-flow.beta.harmony.a2z.com/?sitio=TLC1', '_blank'); });
        // Botón OB Stages (a un lado de TLC1 Flow)
        const stgBtn = document.createElement('button');
        stgBtn.id = 'obstg-btn';
        stgBtn.innerHTML = '<span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:7px;background:rgba(255,255,255,0.14);font-size:13px;">\u2708\uFE0F</span><span>OB Stages</span>';
        stgBtn.style.cssText = 'display:inline-flex;align-items:center;align-self:center;gap:8px;margin-left:auto;flex-shrink:0;background:rgba(255,255,255,0.07);border:1px solid rgba(255,159,10,0.6);color:#f5f5f7;border-radius:980px;padding:8px 20px 8px 8px;cursor:pointer;font-size:13px;font-weight:700;font-family:inherit;white-space:nowrap;transition:background .18s ease,color .18s ease,transform .18s ease,box-shadow .18s ease;';
        stgBtn.addEventListener('mouseenter', () => { stgBtn.style.background = '#ff9f0a'; stgBtn.style.color = '#000'; stgBtn.style.transform = 'translateY(-1px)'; stgBtn.style.boxShadow = '0 8px 20px rgba(255,159,10,0.40)'; });
        stgBtn.addEventListener('mouseleave', () => { stgBtn.style.transform = 'none'; stgBtn.style.boxShadow = 'none'; stgBtn.style.color = '#f5f5f7'; stgSyncBtn(); if (!stgIsOpen()) stgBtn.style.background = 'rgba(255,255,255,0.07)'; });
        stgBtn.addEventListener('click', stgToggle);
        footerWrap.appendChild(stgBtn);
        flowBtn.style.marginLeft = '0';
        footerWrap.appendChild(flowBtn);

        contentWrap.appendChild(footerWrap);
        banner.appendChild(contentWrap);

        // Minimize button in title bar
        // Settings button
        const settingsBtn = banner.querySelector('#fclm-settings-btn');
        if (settingsBtn) {
            settingsBtn.addEventListener('mouseenter', () => { settingsBtn.style.background='#0a84ff'; });
            settingsBtn.addEventListener('mouseleave', () => { settingsBtn.style.background='rgba(255,255,255,0.08)'; });
            settingsBtn.addEventListener('click', () => { openSettingsPanel(); });
        }

        const minBtn = banner.querySelector('#fclm-min-btn');
        if (minBtn) {
            minBtn.addEventListener('mouseenter', () => { minBtn.style.background='#0a84ff'; });
            minBtn.addEventListener('mouseleave', () => { minBtn.style.background='rgba(255,255,255,0.08)'; });
            minBtn.addEventListener('click', () => {
                const origin = getPillOrigin();
                banner.style.transformOrigin = origin;
                banner.style.transition = 'transform 0.45s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.4s ease';
                banner.style.transform = 'scale(0.02)';
                banner.style.opacity = '0';
                setTimeout(()=>{
                    isMinimized = true;
                    banner.remove();
                    createMinPill();
                },450);
            });
        }

        document.body.insertBefore(banner, document.body.firstChild);
        document.body.style.paddingTop = (banner.offsetHeight + 4) + 'px';


        const rfBtn = document.getElementById('fclm-refresh-btn');
        if (rfBtn) {
            rfBtn.addEventListener('mouseenter', () => { rfBtn.style.background = '#0a84ff'; });
            rfBtn.addEventListener('mouseleave', () => { rfBtn.style.background = 'rgba(255,255,255,0.08)'; });
            rfBtn.addEventListener('click', manualRefresh);
        }
        const ldChip = document.getElementById('fclm-load-chip');
        if (ldChip) { ldChip.addEventListener('click', manualRefresh); showLoadStatus(lastLoadReport); }
        const arChip = document.getElementById('fclm-ar-chip');
        if (arChip) {
            arChip.addEventListener('mouseenter', () => { arChip.style.background = 'rgba(10,132,255,0.35)'; });
            arChip.addEventListener('mouseleave', () => { arChip.style.background = 'rgba(255,255,255,0.08)'; });
            arChip.addEventListener('click', arToggle);
            arUpdateLabel();
        }
        ptSyncButtons();
        const ptp = document.getElementById('ob-pt-panel');
        if (ptp && ptView) ptPlace(ptp);
        const versionBtn = document.getElementById('fclm-version-status-btn');
        if (versionBtn) checkVersionStatus(versionBtn);
    }

    // Firma del contenido de FCLM (sin los elementos del tamper) para detectar cambios reales
    function pageSignature(){
        let txt='';
        document.querySelectorAll('table').forEach(t=>{ if(!t.closest('#fclm-banner,#ob-pt-panel,#fclm-settings-overlay,#fclm-plan-editor')) txt+=t.textContent.length+'|'+t.textContent.slice(0,400); });
        return txt;
    }
    // ============= AUTO-REFRESH GLOBAL (banner + panel) =============
    const AR_KEY = 'obfclm_autorefresh';           // { on: true|false, minutes: n }
    const AR_DEFAULT = { on: true, minutes: 10 };
    function arLoad() {
        try {
            const v = JSON.parse(localStorage.getItem(AR_KEY) || 'null');
            // Migración: el default anterior era 5 min; si quedó guardado sin que el usuario lo eligiera, pasa a 10
            if (v && v.minutes === 5 && !v.custom) { v.minutes = AR_DEFAULT.minutes; try { localStorage.setItem(AR_KEY, JSON.stringify(v)); } catch (e2) {} }
            const m = v && Number(v.minutes);
            return { on: v ? v.on !== false : AR_DEFAULT.on, minutes: (m >= 1 && m <= 240) ? Math.round(m) : AR_DEFAULT.minutes };
        } catch (e) { return { on: AR_DEFAULT.on, minutes: AR_DEFAULT.minutes }; }
    }
    function arSave(cfg) { try { localStorage.setItem(AR_KEY, JSON.stringify({ on: !!cfg.on, minutes: cfg.minutes, custom: true })); } catch (e) {} }
    let arTimer = null, arNext = 0, arTick = null;
    function arFmt(sec) { const m = Math.floor(sec / 60), s2 = sec % 60; return m + ':' + String(s2).padStart(2, '0'); }
    function arUpdateLabel() {
        const el = document.getElementById('fclm-ar-chip'); if (!el) return;
        const cfg = arLoad();
        if (!cfg.on) { el.textContent = '\u23F8 Auto-refresh apagado'; el.style.color = '#8e8e93'; el.title = 'Clic para encender'; return; }
        const left = Math.max(0, Math.round((arNext - Date.now()) / 1000));
        el.textContent = '\u21BB ' + arFmt(left) + ' \u00B7 cada ' + cfg.minutes + ' min';
        el.style.color = '#30d158'; el.title = 'Clic para apagar';
    }
    function arRunNow() {
        initBanner();                                  // banner + productividad (solo se redibuja si cambian los datos)
        if (typeof ptView !== 'undefined' && ptView && !ptEditing) ptRefresh();   // panel Avance/Performance si está abierto
        if (typeof stgIsOpen === 'function' && stgIsOpen()) stgRefresh();          // panel OB Stages si está abierto
    }
    function arStart() {
        if (arTimer) { clearInterval(arTimer); arTimer = null; }
        if (arTick) { clearInterval(arTick); arTick = null; }
        const cfg = arLoad();
        if (cfg.on) {
            arNext = Date.now() + cfg.minutes * 60000;
            arTimer = setInterval(function() { arNext = Date.now() + cfg.minutes * 60000; arRunNow(); }, cfg.minutes * 60000);
        }
        arTick = setInterval(arUpdateLabel, 1000);
        arUpdateLabel();
    }
    function arToggle() { const c = arLoad(); c.on = !c.on; arSave(c); arStart(); }

    let _bannerBusy=false, _lastDataSig='', _manualRun=false;
    function initBanner(force){
        if(_bannerBusy)return Promise.resolve();
        _bannerBusy=true;
        setRefreshSpin(true);
        return (async function(){
            let rep = await loadAllMetrics();
            // Si algo no cargó, un segundo intento completo tras una pausa breve
            if(!rep.ok){ await sleep(2500); rep = await loadAllMetrics(); }
            const sig=JSON.stringify(metricsStore)+'|'+isMinimized+'|'+(rep.ok?'ok':'inc');
            const existe=document.getElementById('fclm-banner')||document.getElementById('fclm-pill');
            if(force===true||!existe||sig!==_lastDataSig){ _lastDataSig=sig; createBanner(); }
            showLoadStatus(rep);
            return rep;
        })().catch(function(e){ console.warn('[OB FCLM] initBanner:', e); }).finally(function(){ _bannerBusy=false; setRefreshSpin(false); });
    }

    // ---- Indicador de estado de la carga (en la barra de título) + botón de refresh manual ----
    function setRefreshSpin(on){
        const b=document.getElementById('fclm-refresh-btn'); if(!b)return;
        b.dataset.busy=on?'1':'0';
        b.style.opacity=on?'0.55':'1';
        b.style.pointerEvents=on?'none':'auto';
        const ic=b.querySelector('svg'); if(ic) ic.style.animation=on?'obSpin .8s linear infinite':'none';
    }
    function showLoadStatus(rep){
        const c=document.getElementById('fclm-load-chip'); if(!c||!rep)return;
        if(rep.ok){ c.textContent='\u2713 Datos completos'; c.style.color='#30d158'; c.style.background='rgba(48,209,88,0.12)'; c.title='TLC1 y QYY7 cargaron completos \u00B7 '+rep.hora; }
        else { c.textContent='\u26A0 Faltan '+rep.faltan.length+' dato'+(rep.faltan.length===1?'':'s'); c.style.color='#ff9f0a'; c.style.background='rgba(255,159,10,0.14)'; c.title='No cargaron: '+rep.faltan.join(', ')+'\nClic para reintentar'; }
    }
    function manualRefresh(){
        if(_bannerBusy)return;
        initBanner(true);
        if (typeof ptView !== 'undefined' && ptView && !ptEditing) ptRefresh();
        if (typeof stgIsOpen === 'function' && stgIsOpen()) stgRefresh();
        arStart();   // reinicia la cuenta regresiva del auto-refresh
    }

    function waitForData(){
        let att=0;
        const iv=setInterval(()=>{
            att++;
            const t=document.body.textContent||'';
            if(t.includes('Transfer Out')||t.includes('Manual Sort')||t.includes('RC Summary')||att>=30){
                clearInterval(iv); setTimeout(initBanner,1000);
            }
        },1000);
    }
    waitForData();

    // Ignora cambios hechos por el propio tamper (banner, píldora, panel, modales, estilos) para evitar el ciclo de redibujo
    const OWN_IDS=['fclm-banner','fclm-pill','ob-pt-panel','obpt-styles','fclm-settings-overlay','fclm-plan-editor','fclm-update-banner'];
    const isOwnNode=(n)=>{
        let el=n&&n.nodeType===1?n:(n&&n.parentElement);
        while(el){ if(el.id&&(OWN_IDS.includes(el.id)||el.id.indexOf('fclm-')===0||el.id.indexOf('obpt')===0||el.id.indexOf('ob-pt')===0))return true; el=el.parentElement; }
        return false;
    };
    const obs=new MutationObserver((muts)=>{
        const externo=muts.some(m=>{
            if(isOwnNode(m.target)&&m.target!==document.body&&m.target!==document.head)return false;
            const nodos=[...m.addedNodes,...m.removedNodes];
            if(!nodos.length)return !isOwnNode(m.target);
            return nodos.some(n=>!isOwnNode(n)&&!(n.nodeType===1&&(n.tagName==='STYLE'||n.tagName==='SCRIPT')));
        });
        if(!externo)return;
        const firma=pageSignature();
        if(firma===window._fclmPageSig)return;
        window._fclmPageSig=firma;
        clearTimeout(window._fclmT);
        window._fclmT=setTimeout(()=>{
            const t=document.body.textContent||'';
            if(t.includes('Transfer Out')||t.includes('Manual Sort')||t.includes('RC Summary'))initBanner();
        },3000);
    });
    obs.observe(document.body,{childList:true,subtree:true});

    let lastURL=window.location.href;
    setInterval(()=>{ if(window.location.href!==lastURL){lastURL=window.location.href; initBanner();} },2000);





    // ═══════════════════════════════════════════════════════════════
    //  AVANCE AL PLAN + PERFORMANCE  (integrado desde "FCLM Plan Tracker" v4.2 de varxjos)
    // ═══════════════════════════════════════════════════════════════
    const PT = {
        timezone: 'America/Mexico_City',
        refreshIntervals: [5, 10, 15, 30],
        defaultRefreshMin: 15,
        semaforo: { verde: 95, amarillo: 85 },
        turnos: {
            night: { nombre: 'Night Shift', inicio: { h: 19, m: 0 }, fin: { h: 5, m: 30, nextDay: true }, horasBrutas: 10.5,
                breaks: [ { inicio: { h: 23, m: 30 }, fin: { h: 0, m: 0, nextDay: true }, nombre: 'Break 1' },
                          { inicio: { h: 3, m: 0 },   fin: { h: 3, m: 30 }, nombre: 'Break 2' } ] },
            day:   { nombre: 'Day Shift', inicio: { h: 7, m: 0 }, fin: { h: 19, m: 0 }, horasBrutas: 12.0,
                breaks: [ { inicio: { h: 10, m: 30 }, fin: { h: 11, m: 0 }, nombre: 'Break 1' },
                          { inicio: { h: 15, m: 0 },  fin: { h: 15, m: 30 }, nombre: 'Break 2' } ] }
        },
        nodos: {
            TLC1: { nombre: 'TLC1', flujos: [
                { id: 'recibo', label: 'Recibo', buscar: [{ texto: 'Receive - Total', operacion: 'single' }] },
                { id: 'sort', label: 'Sort', buscar: [{ texto: 'Manual Sort -Total', operacion: 'single' }] },
                { id: 'dock_tlc1', label: 'Dock TLC1', buscar: [{ texto: 'Transfer Out - Total', operacion: 'single' }] }
            ]},
            QYY7: { nombre: 'QYY7', flujos: [
                { id: 'stow', label: 'Stow', unidad: 'cases', buscar: [{ texto: 'Case Stow to Reserve', operacion: 'sum' }, { texto: 'Case Transfer In', operacion: 'sum' }] },
                { id: 'pick', label: 'Pick', unidad: 'cases', usarFunctionRollup: true, processId: '01003065' },
                { id: 'dock_qyy7', label: 'Dock QYY7', unidad: 'cases', usarFunctionRollup: true, processId: '01785143645486' }
            ]}
        }
    };
    const PT_KEY_PLAN = 'obpt_plan', PT_KEY_CFG = 'obpt_config';
    const ptPad = function(n) { return String(n).padStart(2, '0'); };

    // ---------- almacenamiento (localStorage, sin permisos GM) ----------
    function ptLoad(key, def) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
    function ptSave(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
    function ptCargarPlan() { return ptLoad(PT_KEY_PLAN, {}); }
    function ptCargarConfig() {
        const cfg = Object.assign({ refreshMinutes: PT.defaultRefreshMin, breaks: null, turnoManual: false, manualTurnoTipo: 'day',
                                    manualInicio: '', manualFin: '', semaforoVerde: 95, semaforoAmarillo: 85 }, ptLoad(PT_KEY_CFG, {}));
        if (cfg.breaks) { ['night', 'day'].forEach(function(k) { if (cfg.breaks[k]) PT.turnos[k].breaks = cfg.breaks[k]; }); }
        PT.semaforo.verde = Number(cfg.semaforoVerde) || 95;
        PT.semaforo.amarillo = Number(cfg.semaforoAmarillo) || 85;
        return cfg;
    }

    // ---------- tiempo ----------
    function ptAhora() { return new Date(new Date().toLocaleString('en-US', { timeZone: PT.timezone })); }
    function ptFecha(d) { const dt = d || ptAhora(); return dt.getFullYear() + '-' + ptPad(dt.getMonth() + 1) + '-' + ptPad(dt.getDate()); }
    function ptSumarDias(fecha, dias) { const d = new Date(fecha + 'T00:00:00'); d.setDate(d.getDate() + dias); return ptFecha(d); }
    function ptHM(f, h, m) { return new Date(f + 'T' + ptPad(h) + ':' + ptPad(m) + ':00'); }

    function ptTurnoManual() {
        const cfg = ptCargarConfig();
        if (!cfg.turnoManual || !cfg.manualInicio || !cfg.manualFin) return { activo: false };
        const inicio = new Date(cfg.manualInicio), fin = new Date(cfg.manualFin);
        if (isNaN(inicio) || isNaN(fin) || fin <= inicio) return { activo: false };
        return { activo: true, tipo: cfg.manualTurnoTipo === 'night' ? 'night' : 'day', inicio: inicio, fin: fin };
    }
    function ptDetectarTurno() {
        const man = ptTurnoManual(); if (man.activo) return man.tipo;
        const a = ptAhora(), min = a.getHours() * 60 + a.getMinutes();
        if (min >= 19 * 60 || min <= 5 * 60 + 29) return 'night';
        if (min >= 7 * 60 && min <= 18 * 60 + 59) return 'day';
        return null;
    }
    function ptBreakActual(tk) {
        if (!tk) return null;
        const a = ptAhora(), min = a.getHours() * 60 + a.getMinutes();
        for (const b of PT.turnos[tk].breaks) {
            const ini = b.inicio.h * 60 + b.inicio.m; let fin = b.fin.h * 60 + b.fin.m;
            if (fin === 0 || b.fin.nextDay) fin = 24 * 60;
            if (min >= ini && min < fin) return b;
        }
        return null;
    }
    function ptBreakEnRango(tk, rIni, rFin) {
        const t = PT.turnos[tk]; if (!t) return 0;
        const base = ptFecha(rIni), man = ptSumarDias(base, 1); let total = 0;
        for (const b of t.breaks) {
            const bIni = ptHM(base, b.inicio.h, b.inicio.m);
            const bFin = (b.fin.nextDay || b.fin.h === 0) ? ptHM(man, b.fin.h, b.fin.m) : ptHM(base, b.fin.h, b.fin.m);
            const i = Math.max(bIni.getTime(), rIni.getTime()), f = Math.min(bFin.getTime(), rFin.getTime());
            if (f > i) total += (f - i) / 60000;
        }
        return total;
    }
    function ptHorasTotales(tk) {
        const man = ptTurnoManual();
        if (man.activo) return Math.max(0, ((man.fin - man.inicio) / 60000 - ptBreakEnRango(man.tipo, man.inicio, man.fin)) / 60);
        const t = PT.turnos[tk]; if (!t) return 0; let brk = 0;
        t.breaks.forEach(function(b) { const i = b.inicio.h * 60 + b.inicio.m; let f = b.fin.h * 60 + b.fin.m; if (f === 0 || b.fin.nextDay) f = 24 * 60; brk += f - i; });
        return (t.horasBrutas * 60 - brk) / 60;
    }
    function ptTranscurrido(tk) {
        const man = ptTurnoManual();
        if (man.activo) {
            const tope = Math.min(ptAhora().getTime(), man.fin.getTime());
            if (tope <= man.inicio.getTime()) return 0;
            const rFin = new Date(tope);
            return Math.max(0, ((rFin - man.inicio) / 60000 - ptBreakEnRango(man.tipo, man.inicio, rFin)) / 60);
        }
        const t = PT.turnos[tk]; if (!t) return 0;
        const ahora = ptAhora(), hoy = ptFecha(ahora), manana = ptSumarDias(hoy, 1);
        const tIni = ptHM(hoy, t.inicio.h, t.inicio.m);
        const ahoraNorm = new Date(ahora.getTime());
        if (ahoraNorm < tIni) ahoraNorm.setDate(ahoraNorm.getDate() + 1);
        const minTrans = Math.floor((ahoraNorm - tIni) / 60000);
        if (minTrans < 0) return 0;
        let pasados = 0;
        for (const b of t.breaks) {
            const bIni = ptHM(hoy, b.inicio.h, b.inicio.m);
            const bFin = (b.fin.nextDay || b.fin.h === 0) ? ptHM(manana, b.fin.h, b.fin.m) : ptHM(hoy, b.fin.h, b.fin.m);
            if (ahoraNorm >= bFin) pasados += (bFin - bIni) / 60000;
            else if (ahoraNorm >= bIni) pasados += (ahoraNorm - bIni) / 60000;
        }
        return Math.max(0, (minTrans - pasados) / 60);
    }
    function ptHoras(h) { const hh = Math.floor(h); return hh + 'h ' + Math.round((h - hh) * 60) + 'min'; }
    function ptFechaInicioTurno(tk) {
        const a = ptAhora(), min = a.getHours() * 60 + a.getMinutes();
        if (tk === 'night' && min < 7 * 60) { const ay = new Date(a); ay.setDate(ay.getDate() - 1); return ptFecha(ay); }
        return ptFecha(a);
    }
    function ptRango(tk) {
        const man = ptTurnoManual();
        if (man.activo) return { sD: ptFecha(man.inicio), sH: man.inicio.getHours(), sM: man.inicio.getMinutes(), eD: ptFecha(man.fin), eH: man.fin.getHours(), eM: man.fin.getMinutes() };
        const t = PT.turnos[tk], sD = ptFechaInicioTurno(tk);
        return { sD: sD, sH: t.inicio.h, sM: t.inicio.m, eD: t.fin.nextDay ? ptSumarDias(sD, 1) : sD, eH: t.fin.h, eM: t.fin.m };
    }
    function ptRangoQS(r) {
        return '&maxIntradayDays=1&spanType=Intraday&startDateIntraday=' + r.sD + '&startHourIntraday=' + r.sH + '&startMinuteIntraday=' + r.sM +
               '&endDateIntraday=' + r.eD + '&endHourIntraday=' + r.eH + '&endMinuteIntraday=' + r.eM;
    }
    function ptURL(wh, tk) {
        return 'https://fclm-portal.amazon.com/reports/processPathRollup?reportFormat=HTML&warehouseId=' + wh + ptRangoQS(ptRango(tk)) +
               '&_adjustPlanHours=on&_hideEmptyLineItems=on&_rememberViewForWarehouse=on&employmentType=AllEmployees';
    }
    function ptURLFR(wh, pid, tk) {
        return 'https://fclm-portal.amazon.com/reports/functionRollup?reportFormat=HTML&warehouseId=' + wh + '&processId=' + pid + ptRangoQS(ptRango(tk));
    }
    function ptURL4h(wh) {
        const a = ptAhora(), h = a.getHours(), m = a.getMinutes(), min = h * 60 + m; let r;
        if (min >= 330 && min < 420) r = { sD: ptFecha(a), eD: ptFecha(a), sH: 1, sM: 30, eH: 5, eM: 30 };
        else if (min >= 420 && min < 660) { const ay = new Date(a); ay.setDate(ay.getDate() - 1); r = { sD: ptFecha(ay), eD: ptFecha(a), sH: 1, sM: 30, eH: 5, eM: 30 }; }
        else if (min >= 1140 && min < 1380) r = { sD: ptFecha(a), eD: ptFecha(a), sH: 15, sM: 0, eH: 19, eM: 0 };
        else { const h4 = new Date(a.getTime() - 4 * 3600000); r = { sD: ptFecha(h4), eD: ptFecha(a), sH: h4.getHours(), sM: h4.getMinutes(), eH: h, eM: m }; }
        return 'https://fclm-portal.amazon.com/reports/processPathRollup?reportFormat=HTML&warehouseId=' + wh + ptRangoQS(r) +
               '&_adjustPlanHours=on&_hideEmptyLineItems=on&_rememberViewForWarehouse=on&employmentType=AllEmployees';
    }

    // ---------- extracción ----------
    function ptFetch(url) {
        return fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + '_t=' + Date.now(), { credentials: 'include', cache: 'no-store' }).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
    }
    function ptParsePPR(html) {
        const doc = new DOMParser().parseFromString(html, 'text/html'), res = {};
        const limpiar = function(s) { return s.replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim(); };
        doc.querySelectorAll('tr').forEach(function(fila) {
            const nc = fila.querySelector('td.lineItemName'), vc = fila.querySelector('td.actualVolume');
            if (!nc || !vc) return;
            const link = nc.querySelector('a');
            const nombre = link ? limpiar(link.textContent) : limpiar(nc.textContent.split('\n')[0]);
            const vol = parseFloat(vc.textContent.trim().replace(/,/g, ''));
            const uc = fila.querySelector('td.actualProductivity');
            const uph = uc ? parseFloat(uc.textContent.trim().replace(/,/g, '')) : 0;
            if (nombre && !isNaN(vol) && !(nombre in res)) res[nombre] = { vol: vol, uph: isNaN(uph) ? 0 : uph };
        });
        return res;
    }
    function ptParseFR(html) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const num = function(s) { const v = parseFloat((s || '').trim().replace(/,/g, '')); return isNaN(v) ? NaN : v; };
        const tr = doc.querySelector('tr.total.empl-all');
        if (tr) {
            const cc = tr.querySelector('td[data-column="21"]'), cu = tr.querySelector('td[data-column="22"]');
            if (cc) { const v = num(cc.textContent), u = cu ? num(cu.textContent) : NaN; if (!isNaN(v) && v > 0) return { vol: v, uph: isNaN(u) ? 0 : u }; }
            const c = tr.querySelectorAll('td');
            if (c.length >= 7) {
                const cv = num(c[5].textContent), cuph = num(c[6].textContent);
                if (!isNaN(cv) && cv > 0) return { vol: cv, uph: isNaN(cuph) ? 0 : cuph };
                const ev = num(c[3].textContent), euph = num(c[4].textContent);
                if (!isNaN(ev) && ev > 0) return { vol: ev, uph: isNaN(euph) ? 0 : euph };
            }
        }
        return { vol: 0, uph: 0 };
    }
    function ptExtraer(tabla, buscar) {
        let vol = 0, uph = 0;
        for (const b of buscar) {
            let e = tabla[b.texto];
            if (e === undefined) {
                const q = b.texto.toLowerCase();
                for (const k of Object.keys(tabla)) { const kl = k.toLowerCase(); if (kl.includes(q) || q.includes(kl)) { e = tabla[k]; break; } }
            }
            const v = e ? e.vol : 0, u = e ? e.uph : 0;
            vol = b.operacion === 'sum' ? vol + (v || 0) : (v || 0);
            if (u > uph) uph = u;
        }
        return { vol: vol, uph: uph };
    }
    async function ptDatosNodo(nk, tk) {
        const nodo = PT.nodos[nk], d = {};
        try {
            const ppr = nodo.flujos.filter(function(f) { return !f.usarFunctionRollup; });
            const fr = nodo.flujos.filter(function(f) { return f.usarFunctionRollup; });
            let tabla = {};
            if (ppr.length) tabla = ptParsePPR(await ptFetch(ptURL(nk, tk)));
            ppr.forEach(function(f) { const r = ptExtraer(tabla, f.buscar); d[f.id] = r.vol; d[f.id + '_uph'] = r.uph; });
            await Promise.all(fr.map(async function(f) {
                try { const r = ptParseFR(await ptFetch(ptURLFR(nk, f.processId, tk))); d[f.id] = r.vol; d[f.id + '_uph'] = r.uph; }
                catch (e) { d[f.id] = null; d[f.id + '_uph'] = 0; }
            }));
            try {
                const t4 = ptParsePPR(await ptFetch(ptURL4h(nk)));
                ppr.forEach(function(f) { const r = ptExtraer(t4, f.buscar); if (r.uph > 0) d[f.id + '_uph'] = r.uph; });
            } catch (e) {}
        } catch (e) { nodo.flujos.forEach(function(f) { d[f.id] = null; }); }
        return d;
    }

    // ---------- cálculos ----------
    function ptAvance(plan, actual, tk, uph) {
        if (!plan || plan <= 0) return {};
        const tot = ptHorasTotales(tk), tr = ptTranscurrido(tk), rest = Math.max(0, tot - tr);
        const ratePlan = plan / tot, esperado = ratePlan * tr, faltante = plan - actual;
        return { esperado: esperado, delta: actual - esperado, pct: actual / plan * 100,
                 pctVsEsperado: esperado > 0 ? actual / esperado * 100 : null,
                 rateRequerido: rest > 0 ? faltante / rest : null, ratePlan: ratePlan,
                 hc: (uph > 0 && rest > 0) ? Math.max(0, Math.ceil(faltante / (uph * rest))) : null };
    }
    function ptSem(p) { if (p === null || p === undefined) return 'n'; if (p >= PT.semaforo.verde) return 'g'; if (p >= PT.semaforo.amarillo) return 'y'; return 'r'; }

    // ---------- performance ----------
    const PT_PERF = {
        thresholds: { red: 90, yellow: 95 },
        nombres: { 'Manual Sort -Total': 'RC Sort - Total', 'DA Bldg to Bldg Transfer TOTAL': 'DA Bldg to Bldg' },
        // Estructura: dos bloques grandes (Inbound / Outbound); cada uno con un nodo por columna
        bloques: [
            { id: 'ib', titulo: 'INBOUND', icono: '\uD83D\uDCE5', color: '#0a84ff', subt: 'Recibo y transferencias de entrada', nodos: [
                { wh: 'TLC1', procesos: ['Each Receive - Total', 'Receive - Total', 'Receive Support', 'IB Problem Solve', 'IB Total'] },
                { wh: 'QYY7', procesos: ['Case Transfer In', 'Transfer In - Total', 'RSR - Total', 'IB Total'] }
            ]},
            { id: 'ob', titulo: 'OUTBOUND', icono: '\uD83D\uDCE4', color: '#ff9f0a', subt: 'Sort, transferencias de salida y dock', nodos: [
                { wh: 'TLC1', procesos: ['Manual Sort -Total', 'Transfer Out - Total', 'Transfer Out Dock', 'DA Bldg to Bldg Transfer TOTAL'] },
                { wh: 'QYY7', procesos: ['Transfer Out Pick - Total', 'TO Palletize', 'Transfer Out Dock', 'DA Bldg to Bldg Transfer TOTAL'] }
            ]}
        ]
    };
    const PT_PERF_SECCIONES = PT_PERF.bloques.reduce(function(acc, b) { b.nodos.forEach(function(n) { acc.push({ wh: n.wh, procesos: n.procesos }); }); return acc; }, []);
    function ptPerfNum(t) { if (!t) return null; const n = parseFloat(t.replace(/[,%$\s]/g, '')); return isNaN(n) ? null : n; }
    function ptPerfEntry(name, v) {
        if (v.length >= 7) return { name: name, actual: v[2], plan: v[3], variance: v[5], pct: v[6] };
        if (v.length >= 4) return { name: name, actual: v[0], plan: v[1], variance: v[2], pct: v[3] };
        if (v.length >= 2) return { name: name, actual: v[0], plan: v[1], variance: 0, pct: v[1] > 0 ? v[0] / v[1] * 100 : 0 };
        return null;
    }
    function ptPerfExtract(html, nombres) {
        const doc = new DOMParser().parseFromString(html, 'text/html'), out = {};
        const norm = function(s) { return (s || '').replace(/\s+/g, ' ').trim().toLowerCase(); };
        const lista = nombres.map(function(n) { return [norm(n), n]; });
        doc.querySelectorAll('tr').forEach(function(fila) {
            const nc = fila.querySelector('td.lineItemName'); if (!nc) return;
            const a = nc.querySelector('a'), txt = norm(a ? a.textContent : nc.textContent);
            const hit = lista.find(function(x) { return x[0] === txt; }); if (!hit || out[hit[1]]) return;
            const vals = [];
            fila.querySelectorAll('td.numeric, td.actualVolume').forEach(function(td) { const v = ptPerfNum(td.textContent); if (v !== null) vals.push(v); });
            if (vals.length >= 2) { const e = ptPerfEntry(hit[1], vals); if (e) out[hit[1]] = e; }
        });
        return out;
    }

    // ---------- estilos ----------
    function ptInjectStyles() {
        if (document.getElementById('obpt-styles')) return;
        const st = document.createElement('style'); st.id = 'obpt-styles';
        st.textContent =
            '#ob-pt-panel *{box-sizing:border-box;-webkit-font-smoothing:antialiased;}' +
            '#ob-pt-panel table{width:100%;border-collapse:separate;border-spacing:0;font-size:11.5px;}' +
            '#ob-pt-panel th{color:#8e8e93;font-weight:500;font-size:10px;text-align:center;padding:4px 6px;border-bottom:1px solid rgba(255,255,255,0.08);}' +
            '#ob-pt-panel th:first-child,#ob-pt-panel td:first-child{text-align:left;}' +
            '#ob-pt-panel td{color:#f5f5f7;text-align:center;padding:5px 6px;border-bottom:1px solid rgba(255,255,255,0.05);white-space:nowrap;font-variant-numeric:tabular-nums;}' +
            '#ob-pt-panel tr:last-child td{border-bottom:none;}' +
            '#ob-pt-panel tbody tr{transition:background .15s ease;} #ob-pt-panel tbody tr:hover{background:rgba(255,255,255,0.04);}' +
            '.obpt-pill{display:inline-block;min-width:58px;padding:2px 8px;border-radius:980px;font-weight:600;font-size:11px;}' +
            '.obpt-g{background:rgba(48,209,88,0.16);color:#30d158;} .obpt-y{background:rgba(255,159,10,0.16);color:#ff9f0a;}' +
            '.obpt-r{background:rgba(255,69,58,0.16);color:#ff453a;} .obpt-n{background:rgba(255,255,255,0.06);color:#8e8e93;}' +
            '.obpt-tg{color:#30d158;} .obpt-tr{color:#ff453a;} .obpt-tn{color:#8e8e93;}' +
            '#ob-pt-panel td.obpt-dg{color:#30d158;font-weight:700;background:rgba(48,209,88,0.12);}' +
            '#ob-pt-panel td.obpt-dr{color:#ff453a;font-weight:700;background:rgba(255,69,58,0.12);}' +
            '#ob-pt-panel td.obpt-dn{color:#8e8e93;}' +
            '.obpt-card{background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:6px 10px;}' +
            '.obpt-node{display:flex;align-items:center;gap:6px;color:#f5f5f7;font-weight:700;font-size:12.5px;margin:2px 0 5px;}' +
            '.obpt-node i{display:inline-block;width:3px;height:12px;border-radius:2px;}' +
            '.obpt-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;}' +
            '@media (max-width:820px){.obpt-grid{grid-template-columns:1fr;}}' +
            '.obpt-block{position:relative;border-radius:16px;padding:10px 10px 10px;background:linear-gradient(180deg,color-mix(in srgb,var(--bc) 10%,transparent),rgba(255,255,255,0.02) 60%);border:1px solid color-mix(in srgb,var(--bc) 35%,rgba(255,255,255,0.08));box-shadow:inset 3px 0 0 var(--bc);}' +
            '.obpt-bhead{display:flex;align-items:center;gap:12px;padding:2px 4px 10px;}' +
            '.obpt-bicon{width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:21px;background:color-mix(in srgb,var(--bc) 22%,transparent);box-shadow:0 6px 18px color-mix(in srgb,var(--bc) 30%,transparent);}' +
            '.obpt-btitle{flex:1;min-width:0;}' +
            '.obpt-bname{font-size:20px;font-weight:800;letter-spacing:1.4px;color:#f5f5f7;line-height:1.1;}' +
            '.obpt-bsub{font-size:11px;color:#8e8e93;margin-top:2px;}' +
            '.obpt-bsum{display:flex;gap:5px;}' +
            '.obpt-bsum .obpt-pill{min-width:26px;padding:3px 8px;text-align:center;}' +
            '.obpt-sep{display:flex;align-items:center;gap:12px;margin:14px 6px;}' +
            '.obpt-sep span{flex:1;height:1px;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.22),transparent);}' +
            '.obpt-sep i{font-style:normal;color:#636366;font-size:10px;}' +
            '.obpt-bar{height:3px;border-radius:3px;background:rgba(255,255,255,0.07);margin:4px auto 0;width:58px;overflow:hidden;}' +
            '.obpt-bar b{display:block;height:100%;border-radius:3px;transition:width .5s ease;}' +
            '.obpt-fg{background:#30d158;} .obpt-fy{background:#ff9f0a;} .obpt-fr{background:#ff453a;} .obpt-fn{background:#636366;}' +
            '.obcfg-card{background:rgba(255,255,255,0.045);border:1px solid rgba(255,255,255,0.08);border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;min-width:0;}' +
            '.obcfg-ct{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#f5f5f7;padding-bottom:7px;margin-bottom:3px;border-bottom:2px solid var(--cc);}' +
            '.obcfg-ci{width:22px;height:22px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;background:rgba(255,255,255,0.08);}' +
            '.obcfg-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.05);}' +
            '.obcfg-row:last-child{border-bottom:none;}' +
            '.obcfg-lb{font-size:11px;font-weight:600;color:#f5f5f7;}' +
            '.obcfg-un{color:#8e8e93;font-weight:500;font-size:10px;}' +
            '.obcfg-flat{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px;}' +
            '.obcfg-group{margin-bottom:16px;}' +
            '.obcfg-gt{display:flex;align-items:center;gap:9px;font-size:13px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:#f5f5f7;margin:2px 2px 9px;}' +
            '.obcfg-gt i{flex:1;height:2px;border-radius:2px;background:linear-gradient(90deg,var(--gc),transparent);}' +
            '.obcfg-gi{width:26px;height:26px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-size:14px;background:color-mix(in srgb,var(--gc) 22%,transparent);}' +
            '#obstg-panel table{width:100%;border-collapse:separate;border-spacing:0;font-size:12px;}' +
            '#obstg-panel th{color:#8e8e93;font-weight:600;font-size:10px;text-align:center;padding:5px 6px;border-bottom:1px solid rgba(255,255,255,0.08);position:sticky;top:0;background:rgba(10,10,12,0.96);}' +
            '#obstg-panel th:first-child,#obstg-panel td:first-child{text-align:left;}' +
            '#obstg-panel td{color:#f5f5f7;text-align:center;padding:5px 6px;border-bottom:1px solid rgba(255,255,255,0.05);font-variant-numeric:tabular-nums;}' +
            '#obstg-panel tbody tr{transition:background .15s ease;} #obstg-panel tbody tr:hover{background:rgba(255,255,255,0.05);}' +
            '#obstg-panel a.obstg-n{display:inline-block;min-width:38px;padding:2px 8px;border-radius:980px;font-weight:700;text-decoration:none;}' +
            '#obstg-panel a.obstg-n.on{background:rgba(10,132,255,0.18);color:#64b5ff;} #obstg-panel a.obstg-n.off{background:rgba(255,255,255,0.05);color:#636366;}' +
            '#obstg-panel a.obstg-n:hover{background:#0a84ff;color:#fff;}' +
            '#obstg-panel tr.obstg-total td{font-weight:800;border-top:2px solid rgba(255,255,255,0.18);border-bottom:none;color:#f5f5f7;}' +
            '.obpt-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:1px;}' +
            '.obpt-dot.on{animation:obptPulse 1.8s ease-in-out infinite;}' +
            '@keyframes obptPulse{0%{box-shadow:0 0 0 0 rgba(48,209,88,0.65);}70%{box-shadow:0 0 0 6px rgba(48,209,88,0);}100%{box-shadow:0 0 0 0 rgba(48,209,88,0);}}' +
            '.obpt-loading{color:#8e8e93;font-size:12px;text-align:center;padding:18px 0;}' +
            '.obpt-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:980px;background:rgba(255,255,255,0.06);color:#aeaeb2;font-size:10.5px;}' +
            '.obpt-shimmer{background:linear-gradient(90deg,rgba(255,255,255,0.04),rgba(255,255,255,0.10),rgba(255,255,255,0.04));background-size:200% 100%;animation:obptSh 1.2s ease-in-out infinite;border-radius:8px;height:14px;margin:6px 0;}' +
            '@keyframes obptSh{0%{background-position:200% 0}100%{background-position:-200% 0}}';
        document.head.appendChild(st);
    }

    // ---------- panel flotante con animación ----------
    let ptView = null, ptTimer = null, ptBusy = false, ptEditing = false;
    function ptOpenEditor() {
        const p = document.getElementById('ob-pt-panel'); if (!p) return;
        const body = p.querySelector('#obpt-body');
        ptEditing = true;
        const eb = p.querySelector('#obpt-edit'); if (eb) eb.style.color = '#0a84ff';
        body.style.opacity = '0';
        setTimeout(function() {
            body.innerHTML = '<div id="obpt-editor">' + ptSettingsHTML() +
                '<div style="display:flex;gap:8px;margin-top:6px;">' +
                '<button id="obpt-ed-save" style="flex:1;padding:8px;background:#0a84ff;border:none;border-radius:980px;color:#fff;font-weight:600;font-size:12px;cursor:pointer;font-family:inherit;">Guardar</button>' +
                '<button id="obpt-ed-cancel" style="flex:1;padding:8px;background:rgba(255,255,255,0.08);border:none;border-radius:980px;color:#f5f5f7;font-weight:600;font-size:12px;cursor:pointer;font-family:inherit;">Cancelar</button></div></div>';
            body.dataset.view = 'editor';
            const ed = body.querySelector('#obpt-editor');
            ptBindSettings(ed);
            ed.querySelectorAll('[data-wp-del]').forEach(function(b) { b.addEventListener('click', function() { if (confirm('\u00BFBorrar este plan semanal?')) { wpDelete(b.dataset.wpDel); ptCloseEditor(); ptOpenEditor(); } }); });
            ['#obpt-ed-save', '#obpt-ed-cancel'].forEach(function(id) {
                const b = ed.querySelector(id);
                b.addEventListener('mouseenter', function() { b.style.background = '#409cff'; b.style.color = '#fff'; });
                b.addEventListener('mouseleave', function() { b.style.background = id === '#obpt-ed-save' ? '#0a84ff' : 'rgba(255,255,255,0.08)'; b.style.color = id === '#obpt-ed-save' ? '#fff' : '#f5f5f7'; });
            });
            ed.querySelector('#obpt-ed-save').addEventListener('click', function() { ptSaveSettings(ed); ptCloseEditor(); });
            ed.querySelector('#obpt-ed-cancel').addEventListener('click', ptCloseEditor);
            body.style.opacity = '1';
        }, 180);
    }
    function ptCloseEditor() {
        ptEditing = false;
        const p = document.getElementById('ob-pt-panel'); if (!p) return;
        const eb = p.querySelector('#obpt-edit'); if (eb) eb.style.color = '#f5f5f7';
        const body = p.querySelector('#obpt-body');
        body.innerHTML = ''; body.dataset.view = '';
        ptRefresh();
    }
    function ptPanel() {
        let p = document.getElementById('ob-pt-panel');
        if (p) return p;
        ptInjectStyles();
        p = document.createElement('div');
        p.id = 'ob-pt-panel';
        p.style.cssText = 'position:fixed;left:12px;width:min(760px,calc(100vw - 24px));z-index:99999;display:none;' +
            'background:rgba(10,10,12,0.94);backdrop-filter:blur(28px) saturate(180%);-webkit-backdrop-filter:blur(28px) saturate(180%);' +
            'border:1px solid rgba(255,255,255,0.10);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,0.55);color:#f5f5f7;' +
            'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Inter,Roboto,sans-serif;overflow:hidden;' +
            'transform-origin:top left;will-change:transform,opacity,filter;';
        p.innerHTML =
            '<div id="obpt-head" title="Arrastra para mover \u00B7 doble clic para regresar a su lugar" style="cursor:grab;user-select:none;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.07);">' +
              '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                '<span id="obpt-icon" style="width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:15px;background:linear-gradient(135deg,#0a84ff,#5e5ce6);box-shadow:0 4px 14px rgba(10,132,255,0.35);"></span>' +
                '<div style="min-width:0;"><div id="obpt-title" style="font-weight:600;font-size:13.5px;letter-spacing:-0.1px;"></div>' +
                '<div id="obpt-sub" style="color:#8e8e93;font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div></div>' +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:6px;">' +
                '<div id="obpt-planctl" style="display:none;align-items:center;gap:6px;margin-right:4px;">' +
                  '<div id="obpt-modesel" role="group" aria-label="Origen del plan" style="display:flex;padding:2px;border-radius:980px;background:rgba(255,255,255,0.08);position:relative;">' +
                    '<button type="button" data-mode="manual" style="position:relative;z-index:1;border:none;background:transparent;color:#f5f5f7;font:600 11px/1 inherit;font-family:inherit;padding:5px 11px;border-radius:980px;cursor:pointer;transition:background .2s ease,color .2s ease;">\u270D\uFE0F Manual</button>' +
                    '<button type="button" data-mode="auto" style="position:relative;z-index:1;border:none;background:transparent;color:#f5f5f7;font:600 11px/1 inherit;font-family:inherit;padding:5px 11px;border-radius:980px;cursor:pointer;transition:background .2s ease,color .2s ease;">\uD83D\uDCC4 Auto</button>' +
                  '</div>' +
                  '<button type="button" id="obpt-wp-btn" title="Cargar plan semanal (PDF, Excel o CSV)" style="display:none;align-items:center;gap:6px;border:1px solid rgba(10,132,255,0.55);background:rgba(10,132,255,0.14);color:#64b5ff;border-radius:980px;padding:5px 12px;font:600 11px/1 inherit;font-family:inherit;cursor:pointer;white-space:nowrap;transition:background .15s ease,color .15s ease;">\uD83D\uDCC4 Cargar plan</button>' +
                '</div>' +
                '<button id="obpt-edit" title="Editar plan y opciones" style="width:26px;height:26px;border:none;border-radius:50%;background:rgba(255,255,255,0.08);color:#f5f5f7;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;transition:background .15s ease;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>' +
                '<button id="obpt-refresh" title="Actualizar" style="width:26px;height:26px;border:none;border-radius:50%;background:rgba(255,255,255,0.08);color:#f5f5f7;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;transition:background .15s ease,transform .45s cubic-bezier(.4,0,.2,1);"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg></button>' +
                '<button id="obpt-close" title="Cerrar" style="width:26px;height:26px;border:none;border-radius:50%;background:rgba(255,255,255,0.08);color:#f5f5f7;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;transition:background .15s ease;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" style="display:block;"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>' +
              '</div>' +
            '</div>' +
            '<div id="obpt-body" style="padding:10px 12px 12px;overflow:auto;transition:opacity .2s ease;"></div>';
        document.body.appendChild(p);
        const hov = function(b) { b.addEventListener('mouseenter', function() { b.style.background = '#0a84ff'; }); b.addEventListener('mouseleave', function() { b.style.background = 'rgba(255,255,255,0.08)'; }); };
        p.querySelectorAll('#obpt-modesel button').forEach(function(b) {
            b.addEventListener('mouseenter', function() { if (b.dataset.on !== '1') b.style.background = 'rgba(10,132,255,0.35)'; });
            b.addEventListener('mouseleave', function() { if (b.dataset.on !== '1') b.style.background = 'transparent'; });
            b.addEventListener('click', function() {
                if (ptPlanMode() === b.dataset.mode) return;
                ptSetPlanMode(b.dataset.mode); ptSyncPlanCtl();
                if (ptEditing) { ptCloseEditor(); } else if (ptView === 'avance') ptRefresh();
            });
        });
        const wpb = p.querySelector('#obpt-wp-btn');
        wpb.addEventListener('mouseenter', function() { wpb.style.background = '#0a84ff'; wpb.style.color = '#fff'; });
        wpb.addEventListener('mouseleave', function() { wpb.style.background = 'rgba(10,132,255,0.14)'; wpb.style.color = '#64b5ff'; });
        const rb = p.querySelector('#obpt-refresh'), cb = p.querySelector('#obpt-close'), eb = p.querySelector('#obpt-edit');
        hov(rb); hov(cb); hov(eb);
        eb.addEventListener('click', function() { if (ptEditing) ptCloseEditor(); else ptOpenEditor(); });
        let giro = 0;
        rb.addEventListener('click', function() { giro += 360; rb.style.transform = 'rotate(' + giro + 'deg)'; ptRefresh(); });
        cb.addEventListener('click', ptClose);
        ptEnableDrag(p);
        return p;
    }
    const PT_KEY_POS = 'obpt_pos';
    function ptDefaultPos() {
        const ban = document.getElementById('fclm-banner');
        const r = ban ? ban.getBoundingClientRect() : null;
        return { left: r ? Math.max(8, Math.round(r.left)) : 12, top: r ? Math.round(r.bottom + 8) : 56 };
    }
    function ptClamp(p, pos) {
        const w = p.offsetWidth || 760, maxL = Math.max(0, window.innerWidth - Math.min(w, window.innerWidth) );
        return { left: Math.min(Math.max(0, pos.left), maxL), top: Math.min(Math.max(0, pos.top), Math.max(0, window.innerHeight - 60)) };
    }
    function ptApplyPos(p, pos) {
        p.style.left = pos.left + 'px'; p.style.top = pos.top + 'px'; p.style.right = 'auto';
        p.querySelector('#obpt-body').style.maxHeight = 'calc(100vh - ' + (pos.top + 70) + 'px)';
    }
    function ptPlace(p) {
        const saved = ptLoad(PT_KEY_POS, null);
        ptApplyPos(p, ptClamp(p, saved && typeof saved.left === 'number' ? saved : ptDefaultPos()));
    }
    function ptEnableDrag(p) {
        const head = p.querySelector('#obpt-head');
        let drag = null;
        head.addEventListener('mousedown', function(e) {
            if (e.button !== 0 || e.target.closest('button')) return;
            const r = p.getBoundingClientRect();
            drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
            head.style.cursor = 'grabbing';
            p.style.transition = 'box-shadow .2s ease';
            p.style.boxShadow = '0 30px 80px rgba(0,0,0,0.65), 0 0 0 1px rgba(10,132,255,0.45)';
            document.body.style.userSelect = 'none';
            e.preventDefault();
        });
        document.addEventListener('mousemove', function(e) {
            if (!drag) return;
            ptApplyPos(p, ptClamp(p, { left: e.clientX - drag.dx, top: e.clientY - drag.dy }));
        });
        document.addEventListener('mouseup', function() {
            if (!drag) return;
            drag = null;
            head.style.cursor = 'grab';
            p.style.boxShadow = '0 24px 60px rgba(0,0,0,0.55)';
            document.body.style.userSelect = '';
            ptSave(PT_KEY_POS, { left: parseInt(p.style.left, 10) || 0, top: parseInt(p.style.top, 10) || 0 });
        });
        head.addEventListener('dblclick', function(e) {
            if (e.target.closest('button')) return;
            try { localStorage.removeItem(PT_KEY_POS); } catch (er) {}
            p.style.transition = 'left .35s cubic-bezier(.34,1.56,.64,1), top .35s cubic-bezier(.34,1.56,.64,1)';
            ptApplyPos(p, ptClamp(p, ptDefaultPos()));
        });
        window.addEventListener('resize', function() { if (p.style.display !== 'none') ptPlace(p); });
    }
    // Muestra los controles del plan solo en Avance al Plan y marca el modo activo; "Cargar plan" solo en Auto
    function ptSyncPlanCtl() {
        const p = document.getElementById('ob-pt-panel'); if (!p) return;
        const ctl = p.querySelector('#obpt-planctl'), modo = ptPlanMode();
        ctl.style.display = ptView === 'avance' ? 'flex' : 'none';
        p.querySelectorAll('#obpt-modesel button').forEach(function(b) {
            const on = b.dataset.mode === modo; b.dataset.on = on ? '1' : '0';
            b.style.background = on ? '#0a84ff' : 'transparent'; b.style.color = on ? '#fff' : '#f5f5f7';
        });
        const wpb = p.querySelector('#obpt-wp-btn'); wpb.style.display = (ptView === 'avance' && modo === 'auto') ? 'inline-flex' : 'none';
    }
    function ptOpen(view) {
        const p = ptPanel();
        const body = p.querySelector('#obpt-body');
        ptEditing = false; const _eb = p.querySelector('#obpt-edit'); if (_eb) _eb.style.color = '#f5f5f7';
        const yaAbierto = p.style.display !== 'none' && ptView;
        ptView = view;
        p.querySelector('#obpt-icon').textContent = view === 'perf' ? '\u26A1' : '\uD83D\uDCC8';
        p.querySelector('#obpt-title').textContent = view === 'perf' ? 'Performance' : 'Avance al Plan';
        ptPlace(p);
        ptSyncPlanCtl();
        if (yaAbierto) {
            body.style.opacity = '0';
            setTimeout(function() { body.innerHTML = ''; body.dataset.view = ''; body.style.opacity = '1'; ptRefresh(); }, 180);
        } else {
            p.style.transition = 'none';
            p.style.display = 'block';
            p.style.opacity = '0';
            p.style.transform = 'translateY(-14px) scale(0.92)';
            p.style.filter = 'blur(8px)';
            void p.offsetWidth;
            p.style.transition = 'opacity .32s ease, transform .5s cubic-bezier(.34,1.56,.64,1), filter .32s ease';
            p.style.opacity = '1';
            p.style.transform = 'translateY(0) scale(1)';
            p.style.filter = 'blur(0)';
            ptRefresh();
            ptStartTimer();
        }
        ptSyncButtons();
    }
    function ptClose() {
        const p = document.getElementById('ob-pt-panel');
        ptView = null;
        ptSyncButtons();
        if (ptTimer) { clearInterval(ptTimer); ptTimer = null; }
        if (!p || p.style.display === 'none') return;
        p.style.transition = 'opacity .22s ease, transform .26s cubic-bezier(.4,0,1,1), filter .22s ease';
        p.style.opacity = '0';
        p.style.transform = 'translateY(-10px) scale(0.95)';
        p.style.filter = 'blur(6px)';
        setTimeout(function() { if (!ptView) p.style.display = 'none'; }, 270);
    }
    function ptToggle(view) { if (ptView === view) ptClose(); else ptOpen(view); }
    function ptStartTimer() { /* el refresco lo maneja el auto-refresh global (arStart) */ }
    function ptSyncButtons() {
        ['avance', 'perf'].forEach(function(v) {
            const b = document.getElementById('obpt-btn-' + v);
            if (!b) return;
            const on = ptView === v;
            b.dataset.on = on ? '1' : '0';
            b.style.background = on ? '#0a84ff' : 'rgba(255,255,255,0.07)';
            b.style.color = on ? '#ffffff' : '#f5f5f7';
            b.style.boxShadow = on ? '0 6px 16px rgba(10,132,255,0.35)' : 'none';
        });
    }
    function ptButton(view, icono, texto) {
        const b = document.createElement('button');
        b.id = 'obpt-btn-' + view;
        b.innerHTML = '<span style="display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:6px;background:rgba(255,255,255,0.10);font-size:11px;">' + icono + '</span><span>' + texto + '</span>';
        b.style.cssText = 'display:inline-flex;align-items:center;gap:7px;background:rgba(255,255,255,0.07);border:1px solid rgba(10,132,255,0.45);color:#f5f5f7;border-radius:980px;padding:5px 14px 5px 6px;cursor:pointer;font-size:11px;font-weight:600;font-family:inherit;white-space:nowrap;flex-shrink:0;transition:background .18s ease,color .18s ease,transform .18s ease,box-shadow .18s ease;';
        b.addEventListener('mouseenter', function() { b.style.background = '#0a84ff'; b.style.color = '#ffffff'; b.style.transform = 'translateY(-1px)'; b.style.boxShadow = '0 6px 16px rgba(10,132,255,0.35)'; });
        b.addEventListener('mouseleave', function() { b.style.transform = 'none'; ptSyncButtons(); });
        b.addEventListener('click', function() { ptToggle(view); });
        return b;
    }

    // ---------- render ----------
    function ptFmt(n) { return (n === null || n === undefined || isNaN(n)) ? '\u2014' : Math.round(n).toLocaleString('en-US'); }
    function ptFmtD(d) { return (d === null || d === undefined || isNaN(d)) ? '\u2014' : (d >= 0 ? '+' : '') + Math.round(d).toLocaleString('en-US'); }
    function ptLoadingHTML() { return '<div class="obpt-shimmer"></div><div class="obpt-shimmer" style="width:80%"></div><div class="obpt-shimmer" style="width:60%"></div>'; }

    // Cada actualización lleva un número; solo la más reciente pinta resultados (evita mezclar pestañas)
    let ptReqId = 0;
    async function ptRefresh() {
        const p = document.getElementById('ob-pt-panel'); if (!p || !ptView || ptEditing) return;
        const body = p.querySelector('#obpt-body'), sub = p.querySelector('#obpt-sub');
        const rb = p.querySelector('#obpt-refresh');
        const myId = ++ptReqId;
        const view = ptView;
        ptBusy = true;
        if (body.dataset.view !== view || !body.innerHTML) body.innerHTML = ptLoadingHTML();
        else body.style.opacity = '0.45';
        sub.textContent = 'Actualizando\u2026';
        if (rb) { rb.disabled = true; rb.style.opacity = '0.6'; }
        try {
            ptCargarConfig();
            const tkReal = ptDetectarTurno(), tk = tkReal || 'night';
            const html = view === 'perf' ? await ptRenderPerf(tk) : await ptRenderAvance(tk, tkReal);
            if (myId !== ptReqId || ptView !== view || ptEditing) return;
            const hora = ptAhora().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            body.innerHTML = html; body.dataset.view = view;
            const man = ptTurnoManual().activo ? ' \u00B7 Manual' : '';
            sub.textContent = (tkReal ? PT.turnos[tk].nombre : 'Fuera de turno \u00B7 corte Night Shift') + man + ' \u00B7 Actualizado ' + hora;
        } catch (e) {
            if (myId !== ptReqId) return;
            body.innerHTML = '<div class="obpt-loading">No se pudieron obtener los datos (' + (e && e.message ? e.message : 'error') + ').</div>';
            body.dataset.view = '';
            sub.textContent = 'Error al actualizar';
        } finally {
            if (myId === ptReqId) {
                ptBusy = false;
                body.style.opacity = '1';
                if (rb) { rb.disabled = false; rb.style.opacity = '1'; }
            }
        }
    }

    // Indicador pequeño: detección automática de turno activa (verde, parpadea suave) o inactiva (ámbar = turno manual)
    function ptAutoChip() {
        const manual = ptTurnoManual().activo;
        const on = !manual;
        const col = on ? '#30d158' : '#ff9f0a';
        return '<span class="obpt-chip obpt-auto" title="' + (on ? 'La detecci\u00F3n autom\u00E1tica del turno est\u00E1 activa' : 'Turno manual: la detecci\u00F3n autom\u00E1tica est\u00E1 apagada (se cambia en \u270E)') + '" style="color:' + col + ';font-weight:600;border:1px solid ' + col + '55;">' +
               '<i class="obpt-dot' + (on ? ' on' : '') + '" style="background:' + col + ';"></i>' + (on ? 'Turno auto: activo' : 'Turno auto: inactivo') + '</span>';
    }

    // Indicador del origen del plan: PDF semanal (verde) / manual / sin plan, con botón para cargar el PDF
    function ptPlanChip(ef) {
        const a = ef.auto, n = Object.keys(ef.origen).filter(function(k) { return ef.origen[k]; }).length;
        let txt, col, tip;
        if (ef.modo === 'auto') {
            if (a.found && n) { txt = '\uD83D\uDCC5 ' + a.week + ' \u00B7 PDF'; col = '#30d158'; tip = 'Plan tomado del archivo semanal (' + a.file + ') para ' + a.key.replace('_', ' '); }
            else if (a.found) { txt = '\uD83D\uDCC5 ' + a.week + ' \u00B7 sin datos del turno'; col = '#ff9f0a'; tip = 'El archivo trae la semana, pero no encontr\u00E9 volumen para ' + a.key.replace('_', ' '); }
            else { txt = 'Auto \u00B7 sin plan \u00B7 carga el PDF'; col = '#ff9f0a'; tip = 'No hay plan semanal para ' + a.key.replace('_', ' ') + '. Usa \uD83D\uDCC4 Cargar plan, arriba en la barra'; }
        } else {
            if (n) { txt = '\u270D\uFE0F Plan manual'; col = '#aeaeb2'; tip = 'Plan capturado a mano con el l\u00E1piz \u270E'; }
            else { txt = 'Manual \u00B7 sin plan \u00B7 capt\u00FAralo con \u270E'; col = '#ff9f0a'; tip = 'No has capturado el plan del turno. Usa el l\u00E1piz \u270E'; }
        }
        return '<span class="obpt-chip" title="' + tip.replace(/"/g, '&quot;') + '" style="color:' + col + ';font-weight:600;border:1px solid ' + col + '55;">' + txt + '</span>';
    }
    async function ptRenderAvance(tk, tkReal) {
        const ef = ptPlanEfectivo(), plan = ef.plan;
        const datos = { TLC1: await ptDatosNodo('TLC1', tk), QYY7: await ptDatosNodo('QYY7', tk) };
        const tr = ptTranscurrido(tk), rest = Math.max(0, ptHorasTotales(tk) - tr), brk = tkReal ? ptBreakActual(tk) : null;
        let h = '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">' +
                '<span class="obpt-chip">\u23F1 Efectivo ' + ptHoras(tr) + '</span>' +
                '<span class="obpt-chip">\u23F3 Restante ' + ptHoras(rest) + '</span>' +
                '<span class="obpt-chip"><span style="color:#30d158;">\u25CF</span> \u2265 ' + PT.semaforo.verde + '% <span style="color:#ff9f0a;margin-left:4px;">\u25CF</span> \u2265 ' + PT.semaforo.amarillo + '% <span style="color:#ff453a;margin-left:4px;">\u25CF</span> menor</span>' +
                (brk ? '<span class="obpt-chip" style="color:#ff9f0a;">\u23F8 ' + brk.nombre + '</span>' : '') +
                ptAutoChip() + ptPlanChip(ef) +
                '</div><div class="obpt-grid">';
        let sinPlan = true;
        Object.keys(PT.nodos).forEach(function(nk) {
            const color = nk === 'TLC1' ? '#0073bb' : '#7b2d8b';
            h += '<div class="obpt-card"><div class="obpt-node"><i style="background:' + color + ';"></i>' + nk + '</div>' +
                 '<table><thead><tr><th>Flujo</th><th>Plan</th><th>Esperado</th><th>Actual</th><th>\u0394</th><th>Status</th></tr></thead><tbody>';
            PT.nodos[nk].flujos.forEach(function(f) {
                const pf = plan[nk] && plan[nk][f.id] ? plan[nk][f.id] : null;
                const act = datos[nk][f.id];
                const uph = datos[nk][f.id + '_uph'] || 0;
                const c = (pf && act !== null && act !== undefined) ? ptAvance(pf, act, tk, uph) : {};
                if (pf) sinPlan = false;
                const sem = ptSem(c.pctVsEsperado);
                const dcls = (c.delta === undefined || c.delta === null || isNaN(c.delta)) ? 'obpt-dn' : (Math.round(c.delta) > 0 ? 'obpt-dg' : (Math.round(c.delta) < 0 ? 'obpt-dr' : 'obpt-dn'));
                h += '<tr><td>' + f.label + '</td><td>' + (pf ? ptFmt(pf) : '\u2014') + '</td><td>' + ptFmt(c.esperado) + '</td><td>' + ptFmt(act) + '</td>' +
                     '<td class="' + dcls + '">' + ptFmtD(c.delta) + '</td>' +
                     '<td><span class="obpt-pill obpt-' + sem + '">' + (c.pct !== undefined && c.pct !== null ? Math.round(c.pct) + '%' : 'N/A') + '</span></td></tr>';
            });
            h += '</tbody></table></div>';
        });
        h += '</div>';
        if (sinPlan) h += '<div class="obpt-loading" style="padding:10px 0 0;">En Manual capt\u00FAralo con el l\u00E1piz \u270E; en Auto usa \uD83D\uDCC4 Cargar plan.</div>';
        return h;
    }

    async function ptRenderPerf(tk) {
        const nombres = {}; PT_PERF_SECCIONES.forEach(function(x) { (nombres[x.wh] = nombres[x.wh] || []).push.apply(nombres[x.wh], x.procesos); });
        const data = {};
        for (const wh of ['TLC1', 'QYY7']) { try { data[wh] = ptPerfExtract(await ptFetch(ptURL(wh, tk)), nombres[wh]); } catch (e) { data[wh] = {}; } }
        const cls = function(p) { if (p === null || p === undefined || isNaN(p) || p === 0) return 'n'; if (p < PT_PERF.thresholds.red) return 'r'; if (p < PT_PERF.thresholds.yellow) return 'y'; return 'g'; };
        const T = PT_PERF.thresholds;
        let h = '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;"><span class="obpt-chip"><span style="color:#30d158;">\u25CF</span> \u2265 ' + T.yellow +
                '% <span style="color:#ff9f0a;margin-left:4px;">\u25CF</span> ' + T.red + '\u2013' + T.yellow + '% <span style="color:#ff453a;margin-left:4px;">\u25CF</span> &lt; ' + T.red + '%</span></div>';
        PT_PERF.bloques.forEach(function(bq, bi) {
            // Resumen del bloque: cuántos procesos en cada color
            const cont = { g: 0, y: 0, r: 0 };
            bq.nodos.forEach(function(n) { n.procesos.forEach(function(pn) { const e = data[n.wh][pn]; if (e) { const c = cls(e.pct); if (cont[c] !== undefined) cont[c]++; } }); });
            if (bi > 0) h += '<div class="obpt-sep"><span></span><i>\u25C6</i><span></span></div>';
            h += '<section class="obpt-block" style="--bc:' + bq.color + ';">' +
                 '<header class="obpt-bhead">' +
                   '<div class="obpt-bicon">' + bq.icono + '</div>' +
                   '<div class="obpt-btitle"><div class="obpt-bname">' + bq.titulo + '</div><div class="obpt-bsub">' + bq.subt + '</div></div>' +
                   '<div class="obpt-bsum">' +
                     '<span class="obpt-pill obpt-g" title="Sobre plan">' + cont.g + '</span>' +
                     '<span class="obpt-pill obpt-y" title="Cerca del plan">' + cont.y + '</span>' +
                     '<span class="obpt-pill obpt-r" title="Bajo plan">' + cont.r + '</span>' +
                   '</div>' +
                 '</header><div class="obpt-grid">';
            bq.nodos.forEach(function(n) {
                const color = n.wh === 'TLC1' ? '#0073bb' : '#7b2d8b';
                h += '<div class="obpt-card"><div class="obpt-node"><i style="background:' + color + ';"></i>' + n.wh + '</div>' +
                     '<table><thead><tr><th>Proceso</th><th>Rate</th><th>Plan</th><th>Var (h)</th><th>% Plan</th></tr></thead><tbody>';
                n.procesos.forEach(function(pn) {
                    const e = data[n.wh][pn], dn = PT_PERF.nombres[pn] || pn;
                    if (!e) { h += '<tr style="opacity:.45;"><td>' + dn + '</td><td>\u2014</td><td>\u2014</td><td>\u2014</td><td>\u2014</td></tr>'; return; }
                    const v = e.variance || 0, c = cls(e.pct), w = Math.max(0, Math.min(100, ((e.pct || 0) / 120) * 100));
                    h += '<tr><td>' + dn + '</td><td>' + ptFmt(e.actual) + '</td><td>' + ptFmt(e.plan) + '</td><td class="' + (Math.round(v) >= 0 ? 'obpt-tg' : 'obpt-tr') + '">' + (Math.round(v) > 0 ? '+' : '') + Math.round(v) + '</td>' +
                         '<td><span class="obpt-pill obpt-' + c + '">' + Math.round(e.pct || 0) + '%</span><div class="obpt-bar"><b class="obpt-f' + c + '" style="width:' + w.toFixed(0) + '%;"></b></div></td></tr>';
                });
                h += '</tbody></table></div>';
            });
            h += '</div></section>';
        });
        return h;
    }


    // ═══════════════════════════════════════════════════════════════
    //  OB STAGES  (integrado desde "OB Stages Finder" + token CSRF de "OB Dock Loads")
    //  El token se obtiene del HTML de tantei con un fetch normal: ya no hace falta abrir una búsqueda.
    // ═══════════════════════════════════════════════════════════════
    // Orden: por región (BJX, GDL, HMO, MEX, MID, MTY, TIJ, VXC, VXK) y luego por número
    const STG_DESTS = ['BJX1','GDL1','GDL2','HMO3','MEX2','MEX3','MEX6','MID1','MTY1','MTY2','MTY3','TIJ1','VXC3','VXK4','VXK6','VXK7','VXK8'];
    const STG_DESTS_BY_NODE = {
        TLC1: ['BJX1','GDL1','GDL2','HMO3','MEX2','MEX3','MEX6','MID1','MTY1','MTY2','MTY3','TIJ1'],
        QYY7: ['BJX1','GDL1','HMO3','MEX2','MEX3','MEX6','MID1','MTY1','MTY3','TIJ1','VXC3','VXK4','VXK6','VXK7','VXK8']
    };
    const STG_TANTEI = 'https://trans-logistics.amazon.com/sortcenter/tantei';
    const STG_GRAPHQL = 'https://trans-logistics.amazon.com/sortcenter/tantei/graphql';
    const STG_QUERY = 'query ($queryInput: [SearchTermInput!]!) { searchEntities(searchTerms: $queryInput) { searchTerm { nodeId searchId } summary { ... on ContainerSummary { containerLabel childrenCountDetails { childrenCount hasMoreChildren } } } } }';
    const STG_KEY_POS = 'obstg_pos';
    let stgToken = null, stgData = null, stgBusy = false, stgLastTime = '', stgError = '';

    // GM_xmlhttpRequest evita CSP/CORS de FCLM; si no está disponible, fetch normal
    function stgReq(opts) {
        return new Promise(function(resolve, reject) {
            if (typeof GM_xmlhttpRequest === 'function') {
                GM_xmlhttpRequest({ method: opts.method || 'GET', url: opts.url, headers: opts.headers || {}, data: opts.body, timeout: 25000,
                    anonymous: false,
                    onload: function(r) { resolve({ status: r.status, text: r.responseText }); },
                    onerror: function() { reject(new Error('Error de red')); }, ontimeout: function() { reject(new Error('Timeout')); } });
            } else {
                fetch(opts.url, { method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body, credentials: 'include' })
                    .then(function(r) { return r.text().then(function(t) { resolve({ status: r.status, text: t }); }); }, reject);
            }
        });
    }
    async function stgFetchToken() {
        const r = await stgReq({ url: STG_TANTEI + '?nodeId=TLC1' });
        const m = r.text.match(/name=['"]__token_['"]\s+value=['"]([^'"]+)['"]/) || r.text.match(/value=['"]([^'"]+)['"]\s+name=['"]__token_['"]/);
        if (!m) throw new Error('No se pudo leer el token de tantei (\u00BFsesi\u00F3n vencida?)');
        stgToken = m[1];
        return stgToken;
    }
    async function stgQueryNode(node) {
        const input = STG_DESTS_BY_NODE[node].map(function(d) { return { nodeId: node, searchId: 'STG-' + d, searchIdType: 'UNKNOWN' }; });
        for (let intento = 0; intento < 2; intento++) {
            if (!stgToken) await stgFetchToken();
            const r = await stgReq({ method: 'POST', url: STG_GRAPHQL, headers: { 'Content-Type': 'application/json', 'anti-csrftoken-a2z': stgToken },
                                     body: JSON.stringify({ query: STG_QUERY, variables: { queryInput: input } }) });
            if (r.status === 403 || r.status === 401) { stgToken = null; continue; }      // token vencido: pedir otro y reintentar una vez
            if (r.status < 200 || r.status >= 300) throw new Error('HTTP ' + r.status + ' en ' + node);
            const j = JSON.parse(r.text), out = {};
            if (!j.data || !j.data.searchEntities) throw new Error('Respuesta vac\u00EDa de ' + node);
            j.data.searchEntities.forEach(function(e) {
                if (e.searchTerm && e.summary && e.summary.childrenCountDetails) { const nv = Number(e.summary.childrenCountDetails.childrenCount); out[e.searchTerm.searchId.replace('STG-', '')] = isNaN(nv) ? 0 : nv; }
            });
            return out;
        }
        throw new Error('Token rechazado en ' + node);
    }
    async function stgRefresh() {
        if (stgBusy) return;
        stgBusy = true; stgError = '';
        stgRender();
        try {
            const res = {};
            STG_DESTS.forEach(function(d) { res[d] = { TLC1: null, QYY7: null }; });
            const parts = await Promise.all(['TLC1', 'QYY7'].map(function(n) { return stgQueryNode(n).then(function(o) { return { n: n, o: o }; }); }));
            parts.forEach(function(x) { Object.keys(x.o).forEach(function(d) { if (res[d]) res[d][x.n] = x.o[d]; }); });
            STG_DESTS.forEach(function(d) { ['TLC1', 'QYY7'].forEach(function(n) { if (res[d][n] === null && STG_DESTS_BY_NODE[n].indexOf(d) >= 0) res[d][n] = 0; }); });
            stgData = res;
            stgLastTime = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        } catch (e) { stgError = (e && e.message) ? e.message : 'Error'; console.warn('[OB FCLM] STG:', e); }
        stgBusy = false;
        stgRender();
    }
    function stgUrl(node, d) { return STG_TANTEI + '?nodeId=' + node + '&searchType=Container&searchId=STG-' + d; }
    function stgToast(msg) {
        let t = document.getElementById('obstg-toast');
        if (!t) { t = document.createElement('div'); t.id = 'obstg-toast'; t.style.cssText = 'position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:rgba(28,28,30,0.96);color:#f5f5f7;padding:9px 18px;border-radius:980px;font:600 12px -apple-system,Segoe UI,sans-serif;z-index:2147483000;border:1px solid rgba(255,255,255,0.12);transition:opacity .25s ease;opacity:0;pointer-events:none;'; document.body.appendChild(t); }
        t.textContent = msg; t.style.opacity = '1'; clearTimeout(t._h); t._h = setTimeout(function() { t.style.opacity = '0'; }, 2200);
    }
    // Copia para Slack: destino en la 1ª columna y cifras ENTERAS en etiquetas (código en línea) del mismo largo.
    //  - NINGUNA etiqueta lleva espacios ni símbolos por dentro: Slack recorta los espacios y rompe la etiqueta.
    //  - Para que todas midan lo mismo, las cifras cortas llevan ceros a la izquierda (9 -> 09). Lo que no aplica o está vacío es 0.
    //  - Solo se incluyen los destinos con pallets (en 0 / vacíos / no aplica no aparecen). Sin título ni hora.
    function stgCopy() {
        if (!stgData) { stgToast('No hay datos'); return; }
        const nn = function(v) { const x = Number(v); return (v === null || v === undefined || isNaN(x)) ? 0 : Math.round(x); };   // null / texto / NaN cuentan como 0
        const visibles = STG_DESTS.filter(function(d) { return nn(stgData[d].TLC1) + nn(stgData[d].QYY7) > 0; });
        let a = 0, b = 0;
        visibles.forEach(function(d) { a += nn(stgData[d].TLC1); b += nn(stgData[d].QYY7); });
        let w = 2;
        visibles.forEach(function(d) { w = Math.max(w, String(nn(stgData[d].TLC1)).length, String(nn(stgData[d].QYY7)).length); });
        const wt = Math.max(2, String(a).length, String(b).length, String(a + b).length);
        const etq = function(v, ancho) { let t = String(nn(v)); const ww = ancho || w; while (t.length < ww) t = '0' + t; return '`' + t + '`'; };
        const L = ['\uD83C\uDFED TLC1 ' + etq(a, wt) + '   \u00B7   \uD83C\uDFED QYY7 ' + etq(b, wt) + '   \u00B7   \uD83D\uDCE6 TOTAL ' + etq(a + b, wt), '',
                   '*Destino*     TLC1      QYY7'];
        if (!visibles.length) L.push('\u2705 Sin pallets en ning\u00FAn destino');
        visibles.forEach(function(d) {
            L.push('*' + d + '*     ' + etq(stgData[d].TLC1) + '    ' + etq(stgData[d].QYY7));
        });
        const tx = L.join('\n');
        if (navigator.clipboard) navigator.clipboard.writeText(tx).then(function() { stgToast('Copiado para Slack \u00B7 ' + visibles.length + ' de ' + STG_DESTS.length + ' destinos'); }, function() { stgToast('No se pudo copiar'); });
        else stgToast('No se pudo copiar');
    }
    function stgRender() {
        const p = document.getElementById('obstg-panel'); if (!p) return;
        const body = p.querySelector('#obstg-body'), sub = p.querySelector('#obstg-sub'), rb = p.querySelector('#obstg-refresh');
        if (rb) { rb.disabled = stgBusy; rb.style.opacity = stgBusy ? '0.6' : '1'; }
        if (stgBusy && !stgData) { body.innerHTML = ptLoadingHTML(); sub.textContent = 'Consultando\u2026'; return; }
        if (stgBusy) { body.style.opacity = '0.5'; sub.textContent = 'Actualizando\u2026'; return; }
        body.style.opacity = '1';
        if (stgError && !stgData) { body.innerHTML = '<div class="obpt-loading">No se pudieron obtener los datos (' + stgError + ').</div>'; sub.textContent = 'Error al actualizar'; return; }
        if (!stgData) { body.innerHTML = ptLoadingHTML(); return; }
        let a = 0, b = 0, rows = '';
        STG_DESTS.forEach(function(d) {
            const x = stgData[d].TLC1, y = stgData[d].QYY7; a += x || 0; b += y || 0;
            const cell = function(v, n) { if (v === null) return '<td style="color:#48484a;">\u2014</td>'; return '<td><a href="' + stgUrl(n, d) + '" target="_blank" rel="noopener" class="obstg-n ' + (v > 0 ? 'on' : 'off') + '">' + v + '</a></td>'; };
            rows += '<tr><td style="font-weight:700;">' + d + '</td>' + cell(x, 'TLC1') + cell(y, 'QYY7') + '</tr>';
        });
        body.innerHTML = '<table><thead><tr><th>Destino</th><th>STG TLC1</th><th>STG QYY7</th></tr></thead><tbody>' + rows +
            '<tr class="obstg-total"><td>TOTAL</td><td>' + a + '</td><td>' + b + '</td></tr></tbody></table>';
        sub.textContent = (stgError ? 'Error al actualizar \u00B7 datos de ' : 'Actualizado ') + stgLastTime;
    }
    function stgPanel() {
        let p = document.getElementById('obstg-panel'); if (p) return p;
        ptInjectStyles();
        p = document.createElement('div'); p.id = 'obstg-panel';
        p.style.cssText = 'position:fixed;left:12px;top:80px;width:min(380px,calc(100vw - 24px));z-index:99999;display:none;background:rgba(10,10,12,0.94);backdrop-filter:blur(28px) saturate(180%);-webkit-backdrop-filter:blur(28px) saturate(180%);border:1px solid rgba(255,255,255,0.10);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,0.55);color:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Inter,Roboto,sans-serif;overflow:hidden;transform-origin:top left;';
        const ib = 'width:26px;height:26px;border:none;border-radius:50%;background:rgba(255,255,255,0.08);color:#f5f5f7;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;font-size:12px;transition:background .15s ease;';
        p.innerHTML =
            '<div id="obstg-head" title="Arrastra para mover" style="cursor:grab;user-select:none;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.07);">' +
              '<div style="display:flex;align-items:center;gap:10px;min-width:0;"><span style="width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:15px;background:linear-gradient(135deg,#ff9f0a,#ff453a);box-shadow:0 4px 14px rgba(255,159,10,0.35);">\u2708\uFE0F</span>' +
              '<div style="min-width:0;"><div style="font-weight:600;font-size:13.5px;">OB Stages</div><div id="obstg-sub" style="color:#8e8e93;font-size:10.5px;white-space:nowrap;"></div></div></div>' +
              '<div style="display:flex;gap:6px;"><button id="obstg-copy" title="Copiar" style="' + ib + '">\uD83D\uDCCB</button><button id="obstg-refresh" title="Actualizar" style="' + ib + '">\u21BB</button><button id="obstg-close" title="Cerrar" style="' + ib + '">\u2715</button></div></div>' +
            '<div id="obstg-body" style="padding:8px 12px 12px;max-height:calc(100vh - 160px);overflow:auto;transition:opacity .2s ease;"></div>';
        document.body.appendChild(p);
        p.querySelectorAll('button').forEach(function(b) { b.addEventListener('mouseenter', function() { b.style.background = '#0a84ff'; }); b.addEventListener('mouseleave', function() { b.style.background = 'rgba(255,255,255,0.08)'; }); });
        p.querySelector('#obstg-refresh').addEventListener('click', stgRefresh);
        p.querySelector('#obstg-copy').addEventListener('click', stgCopy);
        p.querySelector('#obstg-close').addEventListener('click', stgClose);
        // arrastrar + guardar posición
        const head = p.querySelector('#obstg-head'); let drag = null;
        head.addEventListener('mousedown', function(e) { if (e.button !== 0 || e.target.closest('button')) return; const r = p.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; head.style.cursor = 'grabbing'; document.body.style.userSelect = 'none'; e.preventDefault(); });
        document.addEventListener('mousemove', function(e) { if (!drag) return; p.style.left = Math.max(0, Math.min(window.innerWidth - 120, e.clientX - drag.dx)) + 'px'; p.style.top = Math.max(0, Math.min(window.innerHeight - 60, e.clientY - drag.dy)) + 'px'; });
        document.addEventListener('mouseup', function() { if (!drag) return; drag = null; head.style.cursor = 'grab'; document.body.style.userSelect = ''; ptSave(STG_KEY_POS, { left: parseInt(p.style.left, 10) || 0, top: parseInt(p.style.top, 10) || 0 }); });
        return p;
    }
    function stgOpen() {
        const p = stgPanel(); const pos = ptLoad(STG_KEY_POS, null);
        if (pos && typeof pos.left === 'number') { p.style.left = Math.min(pos.left, Math.max(0, window.innerWidth - 120)) + 'px'; p.style.top = Math.min(pos.top, Math.max(0, window.innerHeight - 60)) + 'px'; }
        else { const ban = document.getElementById('fclm-banner'); p.style.top = (ban ? Math.round(ban.getBoundingClientRect().bottom + 8) : 80) + 'px'; }
        p.style.transition = 'none'; p.style.display = 'block'; p.style.opacity = '0'; p.style.transform = 'translateY(-14px) scale(0.92)'; p.style.filter = 'blur(8px)';
        void p.offsetWidth;
        p.style.transition = 'opacity .32s ease, transform .5s cubic-bezier(.34,1.56,.64,1), filter .32s ease';
        p.style.opacity = '1'; p.style.transform = 'translateY(0) scale(1)'; p.style.filter = 'blur(0)';
        stgRender(); stgRefresh(); stgSyncBtn();
    }
    function stgClose() {
        const p = document.getElementById('obstg-panel'); if (!p) return;
        p.style.transition = 'opacity .22s ease, transform .26s cubic-bezier(.4,0,1,1), filter .22s ease';
        p.style.opacity = '0'; p.style.transform = 'translateY(-10px) scale(0.95)'; p.style.filter = 'blur(6px)';
        setTimeout(function() { p.style.display = 'none'; stgSyncBtn(); }, 270);
    }
    function stgIsOpen() { const p = document.getElementById('obstg-panel'); return !!p && p.style.display !== 'none' && p.style.opacity !== '0'; }
    function stgToggle() { if (stgIsOpen()) stgClose(); else stgOpen(); }
    function stgSyncBtn() {
        const b = document.getElementById('obstg-btn'); if (!b) return;
        const on = stgIsOpen();
        b.style.background = on ? '#0a84ff' : 'rgba(255,255,255,0.07)'; b.style.color = on ? '#fff' : '#f5f5f7';
    }


    // ═══════════════════════════════════════════════════════════════
    //  PLAN SEMANAL (PDF / Excel / CSV)  — adaptado de "TLC1 / QYY7 Command Center" (Justice Menyah)
    //  Se carga el plan de la semana y el Avance al Plan toma solo el plan del turno y día actuales.
    // ═══════════════════════════════════════════════════════════════
    const WP_KEY_INDEX = 'obwp_index', WP_KEY_PREFIX = 'obwp_';
    // Cada flujo del Avance al Plan -> sección del PDF + filas donde viene el volumen planeado
    const WP_MAP = {
        recibo:    { sec: 'TLC1|NVF',     vol: ['Vendor Receipts Override (Units)', 'Assumed Vendor Receipts Capacity (Units)', 'Assumed Capacity (Units)'] },
        sort:      { sec: 'TLC1|RC Sort', vol: ['Assigned Capacity', 'Assumed Assigned', 'Assumed Capacity (Units)'] },
        dock_tlc1: { sec: 'TLC1|TSO',     vol: ['Assumed Capacity (Units)', 'Required Capacity', 'Assumed Assigned'] },
        stow:      { sec: 'QYY7|TSI',     vol: ['Assumed Capacity (Cases)', 'Capacity Override (Cases)'] },
        pick:      { sec: 'QYY7|Pick',    vol: ['Assigned Override (Cases)', 'Assumed Assigned (Cases)'] },
        dock_qyy7: { sec: 'QYY7|TSO',     vol: ['Assigned Override (Cases)', 'Assumed Assigned (Cases)'] }
    };
    const WP_MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11, ene: 0, abr: 3, ago: 7, dic: 11 };
    const wpClean = function(x) { return String(x || '').replace(/[\u00A0\u200B\u200C\u200D\uFEFF\u202F]/g, ' ').replace(/\s+/g, ' ').trim(); };
    const wpIso = function(d) { return d.getFullYear() + '-' + ptPad(d.getMonth() + 1) + '-' + ptPad(d.getDate()); };
    const wpParseISO = function(x) { const q = String(x).split('-').map(Number); return new Date(q[0], q[1] - 1, q[2]); };
    const wpAddDays = function(d, n) { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
    const wpSod = function(d) { const r = new Date(d); r.setHours(0, 0, 0, 0); return r; };
    function wpDate(v) {
        const x = String(v == null ? '' : v).trim(), now = new Date();
        const mk = function(d, mo, y) { if (y == null) { y = now.getFullYear(); const df = mo - now.getMonth(); if (df > 6) y--; if (df < -6) y++; } return wpIso(new Date(y, mo, d)); };
        let m = /^(\d{1,2})[-\/ .]([A-Za-z\u00E9]{3})/i.exec(x);
        if (m) { const mo = WP_MONTHS[m[2].toLowerCase().replace('\u00E9', 'e')]; if (mo != null) return mk(+m[1], mo); }
        m = /^([A-Za-z]{3})[-\/ .](\d{1,2})/i.exec(x);
        if (m) { const mo = WP_MONTHS[m[1].toLowerCase()]; if (mo != null) return mk(+m[2], mo); }
        m = /^(\d{4})-(\d{2})-(\d{2})/.exec(x); if (m) return x.slice(0, 10);
        m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(x); if (m) { let y = +m[3]; if (y < 100) y += 2000; return mk(+m[2], +m[1] - 1, y); }
        if (/^\d{5}(\.\d+)?$/.test(x)) { const d = new Date(Math.round((+x - 25569) * 864e5)); return wpIso(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
        return null;
    }
    const wpIsShiftWord = function(x) { return /^(day|night|d[i\u00ED]a|noche)$/i.test(String(x || '').trim()); };
    const wpShiftType = function(x) { return /^(day|d[i\u00ED]a)$/i.test(String(x || '').trim()) ? 'day' : 'night'; };
    function wpVal(v) {
        if (v == null) return null; if (typeof v === 'number') return v;
        const x = String(v).trim(); if (!x || /^(na|n\/a|-|\u2014|#.*)$/i.test(x)) return null;
        const m = /^(-?[\d,]*\.?\d+)\s*(%|\/.*)?$/.exec(x.replace(/\s/g, '')); if (!m) return null;
        const n = parseFloat(m[1].replace(/,/g, '')); return isNaN(n) ? null : n;
    }
    const wpSecKey = function(x) { x = wpClean(x); const q = /\(([^)]*)\)/.exec(x); if (q && /^[A-Z0-9 ]{2,6}$/.test(q[1].trim())) return q[1].trim(); return x.replace(/\s*\(.*$/, '').trim(); };
    const WP_NODE_RX = /^(HEADCOUNT|[A-Z]{3}\d(\s*\[.*\])?|Summary|Total\s+[A-Z]{3}\d|ALPS DATA)$/i;
    const WP_DIR = { NVF: 'ib', 'Pre-Sort': 'ib', TSI: 'ib', 'RC Sort': 'ob', TSO: 'ob', Pick: 'ob' };

    function wpAmzWeek(d) {
        const st = function(y) { const j = new Date(y, 0, 1); return wpAddDays(j, -j.getDay()); };
        d = wpSod(d); let y = d.getFullYear(); if (d >= st(y + 1)) return 1; if (d < st(y)) y--;
        return Math.floor(Math.round((d - st(y)) / 864e5) / 7) + 1;
    }
    const wpNormWeek = function(x) { const m = /WK\s*-?\s*(\d{1,2})/i.exec(String(x || '')); return m ? 'WK-' + ptPad(+m[1]) : ''; };

    function wpBuildPlan(rows, secLabels, cols, week, file) {
        const firstDate = (cols.find(function(c) { return c.date; }) || {}).date;
        week = wpNormWeek(week) || wpNormWeek(file) || (firstDate ? 'WK-' + ptPad(wpAmzWeek(wpParseISO(firstDate))) : 'WK');
        const plan = { week: week, file: file || '', ts: Date.now(),
            cols: cols.map(function(c) { return { date: c.date, type: c.type, key: (c.type === 'day' ? 'D' : 'N') + '_' + c.date }; }), sections: {} };
        // Primer título vertical de sección (NVF, RC Sort…): marca dónde terminan las filas de HEADCOUNT
        const ys = secLabels.map(function(sl) { return sl.y0 != null ? sl.y0 : sl.y; }).sort(function(a, b) { return a - b; });
        const firstSecY = ys.length ? ys[0] : Infinity;
        let node = null, cur = []; const blocks = [];
        const flush = function() { if (cur.length && node) blocks.push({ node: node, rows: cur }); cur = []; };
        rows.forEach(function(r) {
            const lab = wpClean(r.label);
            if (!r.count && WP_NODE_RX.test(lab)) {
                flush();
                if (/^(summary|alps data)$/i.test(lab)) { node = null; return; }
                const tm = /^Total\s+([A-Z]{3}\d)/i.exec(lab);
                node = /^HEADCOUNT$/i.test(lab) ? 'HEADCOUNT' : tm ? 'TOTAL_' + tm[1].toUpperCase() : lab.match(/^[A-Z]{3}\d/i)[0].toUpperCase();
                return;
            }
            // Sin fila "TLC1" en el PDF: al llegar a la primera sección, lo que sigue de HEADCOUNT es TLC1
            if (node === 'HEADCOUNT' && r.y >= firstSecY - 3) { flush(); node = 'TLC1'; }
            if (!node || !lab) return;
            cur.push(r);
            if (/^Used HC$/i.test(lab) && node !== 'HEADCOUNT' && node.indexOf('TOTAL_') !== 0) flush();
        });
        flush();
        blocks.forEach(function(b, bi) {
            let name = 'Total';
            if (b.node !== 'HEADCOUNT' && b.node.indexOf('TOTAL_') !== 0) {
                const y0 = b.rows[0].y, y1 = b.rows[b.rows.length - 1].y;
                // Título vertical que se cruza con el bloque (usa su inicio y fin si vienen, si no su centro)
                const inside = secLabels.filter(function(sl) {
                    const a0 = sl.y0 != null ? sl.y0 : sl.y, a1 = sl.y1 != null ? sl.y1 : sl.y;
                    return a1 >= y0 - 3 && a0 <= y1 + 3;
                });
                name = inside.length ? wpSecKey(inside[0].text) : 'Section ' + (bi + 1);
            }
            const nd = b.node.replace(/^TOTAL_/, '');
            let key = b.node === 'HEADCOUNT' ? 'HEADCOUNT' : nd + '|' + name;
            while (plan.sections[key]) key += '+';
            const sec = plan.sections[key] = { node: nd, name: name, dir: WP_DIR[name] || null, rows: {}, raw: {}, daily: {} };
            b.rows.forEach(function(r) { const l = wpClean(r.label); if (r.daily) { if (!sec.daily[l]) sec.daily[l] = r.daily; } else if (!sec.rows[l]) { sec.rows[l] = r.vals; sec.raw[l] = r.raw; } });
        });
        console.log('[OB FCLM] Plan semanal \u00B7 secciones:', Object.keys(plan.sections));
        return plan;
    }

    // ---- Une los trozos de un mismo título vertical (pdf.js puede partir "Transfer out (TSO)" en varios pedazos) ----
    function wpJoinRot(rot) {
        const r = rot.slice().sort(function(a, b) { return a.y0 - b.y0; }), out = [];
        r.forEach(function(it) {
            const last = out[out.length - 1];
            if (last && it.y0 - last.y1 < 6) { last.y1 = Math.max(last.y1, it.y1); last.parts.push(it.t); }
            else out.push({ y0: it.y0, y1: it.y1, parts: [it.t] });
        });
        // Texto girado 90° hacia arriba: el primer trozo (más abajo) es el inicio del título
        out.forEach(function(o) { o.text = o.parts.slice().reverse().join(' ').replace(/\s+/g, ' ').trim(); o.y = (o.y0 + o.y1) / 2; delete o.parts; });
        return out;
    }

    // ---- PDF (pdf.js getTextContent items) ----
    function wpPdfToRows(pages) {
        const up = [], rot = [];
        pages.forEach(function(p, pi) { (p.items || []).forEach(function(it) {
            const str = String(it.str || ''); if (!str.trim() || !it.transform) return;
            const a = it.transform[0], b = it.transform[1], e = it.transform[4], f = it.transform[5], off = pi * 100000, w = it.width || 0;
            if (Math.abs(b) > Math.abs(a)) { const top = p.height - f; const ya = (b > 0 ? top - w : top) + off, yb = (b > 0 ? top : top + w) + off; rot.push({ y: (ya + yb) / 2, y0: ya, y1: yb, t: wpClean(str) }); return; }
            const parts = str.trim().split(/\s+/), tot = str.trim().length || 1; let cx = e;
            parts.forEach(function(pt) { const pw = w * pt.length / tot; up.push({ x0: cx, x1: cx + pw, y: p.height - f + off, t: pt }); cx += pw + w / tot; });
        }); });
        up.sort(function(a, b) { return a.y - b.y || a.x0 - b.x0; });
        const lines = [];
        up.forEach(function(it) { const ln = lines[lines.length - 1]; if (ln && Math.abs(ln.y - it.y) < 2) ln.its.push(it); else lines.push({ y: it.y, its: [it] }); });
        const hdr = lines.find(function(ln) { return ln.its.filter(function(i) { return wpIsShiftWord(i.t); }).length >= 10; });
        if (!hdr) throw new Error('No se encontr\u00F3 el encabezado de turnos (Day / Night) en el PDF');
        const cx = hdr.its.filter(function(i) { return wpIsShiftWord(i.t); }).map(function(i) { return { x: (i.x0 + i.x1) / 2, type: wpShiftType(i.t) }; }).sort(function(a, b) { return a.x - b.x; });
        const gaps = cx.slice(1).map(function(c, i) { return c.x - cx[i].x; }).sort(function(a, b) { return a - b; }), gap = gaps[Math.floor(gaps.length / 2)] || 20;
        const colx0 = cx[0].x - gap * 0.62;
        const near = function(x) { let j = 0, d = 1e9; cx.forEach(function(c, k) { const dd = Math.abs(c.x - x); if (dd < d) { d = dd; j = k; } }); return { j: j, d: d }; };
        const dates = cx.map(function() { return null; });
        lines.forEach(function(ln) { if (ln.y > hdr.y) return; ln.its.forEach(function(i) { if (i.x0 < colx0) return; const d = wpDate(i.t); if (d) { const n = near((i.x0 + i.x1) / 2); if (n.d < gap / 2 && !dates[n.j]) dates[n.j] = d; } }); });
        let week = ''; lines.forEach(function(ln) { ln.its.forEach(function(i) { if (!week && /^WK-?\d+/i.test(i.t)) week = i.t.toUpperCase(); }); });
        const rows = [];
        lines.forEach(function(ln) {
            if (ln.y <= hdr.y + 1) return;
            const lab = ln.its.filter(function(i) { return (i.x0 + i.x1) / 2 < colx0; }).map(function(i) { return i.t; }).join(' ');
            const vs = ln.its.filter(function(i) { return (i.x0 + i.x1) / 2 >= colx0; });
            const vals = cx.map(function() { return null; }), raw = cx.map(function() { return ''; }); let daily = null;
            const placed = vs.map(function(i) { return Object.assign({ v: wpVal(i.t), t: i.t }, near((i.x0 + i.x1) / 2), { x: (i.x0 + i.x1) / 2 }); });
            if (placed.length && placed.length <= cx.length / 2 && placed.every(function(pp) { return pp.d > gap * 0.3; })) {
                daily = new Array(Math.ceil(cx.length / 2)).fill(null);
                placed.forEach(function(pp) { const k = Math.max(0, Math.min(daily.length - 1, Math.round((pp.x - cx[0].x - gap / 2) / (2 * gap)))); daily[k] = pp.v; });
            } else placed.forEach(function(pp) { if (pp.d <= gap * 0.6 && !raw[pp.j]) { vals[pp.j] = pp.v; raw[pp.j] = pp.t; } });
            rows.push({ y: ln.y, label: lab, vals: vals, raw: raw, daily: daily, count: placed.length });
        });
        return { rows: rows, secLabels: wpJoinRot(rot), cols: cx.map(function(c, j) { return { type: c.type, date: dates[j] }; }), week: week };
    }

    // ---- Excel / CSV (matriz de celdas) ----
    function wpParseCSV(text) {
        const rows = []; let row = [], f = '', q = false;
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
            else if (ch === '"') q = true;
            else if (ch === ',') { row.push(f); f = ''; }
            else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); if (row.length > 1 || row[0] !== '') rows.push(row); row = []; f = ''; }
            else f += ch;
        }
        if (f !== '' || row.length) { row.push(f); rows.push(row); }
        return rows;
    }
    function wpAoaToRows(aoa, merges) {
        const cell = function(r, c) { const v = (aoa[r] || [])[c]; return v == null ? '' : String(v).trim(); };
        let hr = -1, ci = [];
        for (let r = 0; r < Math.min(aoa.length, 60); r++) { const idx = []; (aoa[r] || []).forEach(function(v, c) { if (wpIsShiftWord(v)) idx.push(c); }); if (idx.length >= 10) { hr = r; ci = idx; break; } }
        if (hr < 0) throw new Error('No se encontr\u00F3 el encabezado de turnos (Day / Night)');
        const cols = ci.map(function(c) { return { type: wpShiftType(cell(hr, c)), date: null }; });
        for (let r = 0; r < hr; r++) { const ds = ci.map(function(c) { return wpDate(cell(r, c)); }); if (ds.filter(Boolean).length >= 10) { ds.forEach(function(d, j) { cols[j].date = d; }); break; } }
        let week = ''; for (let r = 0; r <= hr && !week; r++) (aoa[r] || []).forEach(function(v) { if (!week && /^WK-?\d+/i.test(String(v).trim())) week = String(v).trim().toUpperCase(); });
        const c0 = ci[0], mg = {};
        (merges || []).forEach(function(m) { mg[m.s.r + ':' + m.s.c] = m; });
        const lastText = function(r) { for (let c = c0 - 1; c >= 0; c--) if (cell(r, c)) return c; return -1; };
        const lc = {}; for (let r = hr + 1; r < aoa.length; r++) { if (ci.some(function(c) { return cell(r, c); })) { const c = lastText(r); if (c >= 0) lc[c] = (lc[c] || 0) + 1; } }
        const labelCol = +Object.keys(lc).sort(function(a, b) { return lc[b] - lc[a]; })[0];
        const rows = [], secLabels = [];
        for (let r = hr + 1; r < aoa.length; r++) {
            const vals = ci.map(function() { return null; }), raw = ci.map(function() { return ''; }); let count = 0, daily = null;
            ci.forEach(function(c, j) { const sv = cell(r, c); if (sv) { vals[j] = wpVal(sv); raw[j] = sv; count++; } });
            const isDaily = ci.some(function(c, j) { return j % 2 === 0 && mg[r + ':' + c] && mg[r + ':' + c].e.c >= ci[j + 1]; });
            if (isDaily) { daily = []; for (let j = 0; j < ci.length; j += 2) daily.push(vals[j]); count = daily.filter(function(v) { return v != null; }).length; }
            let label = cell(r, labelCol);
            if (!label && !count) { for (let c = 0; c < c0; c++) if (cell(r, c)) { label = cell(r, c); break; } }
            for (let c = 0; c < labelCol; c++) { const sv = cell(r, c); if (!sv || WP_NODE_RX.test(sv) || sv === label) continue; const m = mg[r + ':' + c]; secLabels.push({ y: m ? (m.s.r + m.e.r) / 2 : r, text: sv }); }
            rows.push({ y: r, label: label, vals: vals, raw: raw, daily: daily, count: count });
        }
        return { rows: rows, secLabels: secLabels, cols: cols, week: week };
    }

    function wpLibPDF() { return (typeof pdfjsLib !== 'undefined' && pdfjsLib) || window.pdfjsLib || globalThis.pdfjsLib || null; }
    function wpLibXLSX() { return (typeof XLSX !== 'undefined' && XLSX) || window.XLSX || globalThis.XLSX || null; }
    async function wpReadFile(file) {
        const name = file.name || 'plan', ext = (name.split('.').pop() || '').toLowerCase(), buf = await file.arrayBuffer();
        let parsed;
        if (ext === 'pdf') {
            const PL = wpLibPDF(); if (!PL) throw new Error('No se pudo cargar pdf.js (revisa que Tampermonkey permita cdnjs.cloudflare.com)');
            if (PL.GlobalWorkerOptions && !PL.GlobalWorkerOptions.workerSrc) PL.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            const doc = await PL.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise, pages = [];
            for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i); const tc = await pg.getTextContent(); pages.push({ height: pg.view[3], items: tc.items }); }
            parsed = wpPdfToRows(pages);
        } else if (ext === 'csv' || ext === 'txt') {
            parsed = wpAoaToRows(wpParseCSV(new TextDecoder().decode(buf)), []);
        } else if (ext === 'xlsx' || ext === 'xls' || ext === 'xlsm') {
            const X = wpLibXLSX(); if (!X) throw new Error('No se pudo cargar la librer\u00EDa de Excel');
            const wb = X.read(new Uint8Array(buf), { type: 'array' }); let err = null;
            for (const sn of wb.SheetNames) { const ws = wb.Sheets[sn]; try { parsed = wpAoaToRows(X.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }), ws['!merges'] || []); break; } catch (e) { err = e; } }
            if (!parsed) throw err || new Error('No se encontr\u00F3 el encabezado de turnos');
        } else throw new Error('Formato no soportado (usa PDF, Excel o CSV)');
        return wpBuildPlan(parsed.rows, parsed.secLabels, parsed.cols, parsed.week, name);
    }

    // ---- almacenamiento ----
    function wpIndex() { return ptLoad(WP_KEY_INDEX, []); }
    function wpLoad(id) { return ptLoad(WP_KEY_PREFIX + id, null); }
    function wpSave(plan) {
        const c = plan.cols.filter(function(x) { return x.date; });
        plan.id = (plan.week || 'WK') + '_' + (c.length ? c[0].date.slice(0, 4) : new Date().getFullYear());
        ptSave(WP_KEY_PREFIX + plan.id, plan);
        const idx = wpIndex().filter(function(x) { return x.id !== plan.id; });
        idx.unshift({ id: plan.id, week: plan.week, from: c.length ? c[0].key : '', to: c.length ? c[c.length - 1].key : '', file: plan.file, ts: plan.ts });
        idx.sort(function(a, b) { return String(b.from).slice(2).localeCompare(String(a.from).slice(2)); });
        ptSave(WP_KEY_INDEX, idx.slice(0, 12));
        return plan;
    }
    function wpDelete(id) { try { localStorage.removeItem(WP_KEY_PREFIX + id); } catch (e) {} ptSave(WP_KEY_INDEX, wpIndex().filter(function(x) { return x.id !== id; })); }

    // ---- turno y d\u00EDa actuales (el turno Night se identifica por la fecha en que EMPIEZA) ----
    function wpCurrentKey(tk) {
        const man = ptTurnoManual();
        if (man.activo) return (man.tipo === 'day' ? 'D' : 'N') + '_' + wpIso(wpSod(man.inicio));
        const a = ptAhora(), min = a.getHours() * 60 + a.getMinutes();
        if (min >= 19 * 60) return 'N_' + wpIso(wpSod(a));
        if (min <= 5 * 60 + 29) return 'N_' + wpIso(wpAddDays(wpSod(a), -1));
        if (min >= 7 * 60) return 'D_' + wpIso(wpSod(a));
        return 'N_' + wpIso(wpAddDays(wpSod(a), -1));        // 05:30\u201307:00 (fuera de turno): corte del Night que acaba de terminar
    }
    function wpFor(key) {
        for (const e of wpIndex()) { const p = wpLoad(e.id); if (!p) continue; const j = p.cols.findIndex(function(c) { return c.key === key; }); if (j >= 0) return { plan: p, j: j }; }
        return null;
    }
    function wpRow(sec, names) {
        if (!sec) return null; const keys = Object.keys(sec.rows), sq = function(x) { return String(x).toLowerCase().replace(/[^a-z0-9%]/g, ''); };
        for (const n of names) { const k = keys.find(function(x) { return sq(x) === sq(n); }); if (k && sec.rows[k].some(function(v) { return v != null; })) return sec.rows[k]; }
        return null;
    }
    // Plan autom\u00E1tico por flujo para el turno/d\u00EDa actual: { recibo: 178038, ... } (+ info de origen)
    function wpPlanActual() {
        const key = wpCurrentKey(), wp = wpFor(key);
        if (!wp) return { key: key, found: false, vals: {} };
        const vals = {};
        Object.keys(WP_MAP).forEach(function(fid) {
            const m = WP_MAP[fid], r = wpRow(wp.plan.sections[m.sec], m.vol);
            const v = r ? r[wp.j] : null;
            if (v != null && v > 0) vals[fid] = Math.round(v);
        });
        return { key: key, found: true, week: wp.plan.week, file: wp.plan.file, vals: vals, total: Object.keys(WP_MAP).length };
    }
    // Plan efectivo: lo capturado a mano manda; si no hay, usa el del PDF
    const PT_KEY_MODE = 'obpt_planmode';
    function ptPlanMode() { try { const v = JSON.parse(localStorage.getItem(PT_KEY_MODE) || 'null'); return v === 'auto' ? 'auto' : 'manual'; } catch (e) { return 'manual'; } }
    function ptSetPlanMode(m) { try { localStorage.setItem(PT_KEY_MODE, JSON.stringify(m === 'auto' ? 'auto' : 'manual')); } catch (e) {} }

    // El plan viene de UNA sola fuente según el selector: Manual (lo capturado en ✎) o Auto (PDF semanal). No se mezclan.
    function ptPlanEfectivo() {
        const modo = ptPlanMode(), manual = ptCargarPlan(), auto = wpPlanActual(), out = {}, origen = {};
        Object.keys(PT.nodos).forEach(function(nk) {
            out[nk] = {};
            PT.nodos[nk].flujos.forEach(function(f) {
                let v = null;
                if (modo === 'auto') { v = auto.vals[f.id] || null; origen[f.id] = v ? 'pdf' : null; }
                else { v = (manual[nk] && manual[nk][f.id]) ? manual[nk][f.id] : null; origen[f.id] = v ? 'manual' : null; }
                out[nk][f.id] = v;
                if (manual[nk] && manual[nk][f.id + '_uph']) out[nk][f.id + '_uph'] = manual[nk][f.id + '_uph'];   // UPH de respaldo (no es plan)
            });
        });
        return { plan: out, origen: origen, auto: auto, modo: modo };
    }
    function wpMsg(texto, color) {
        const panel = document.getElementById('ob-pt-panel'); if (!panel) return;
        let m = panel.querySelector('#obpt-wp-msg');
        if (!m) { m = document.createElement('div'); m.id = 'obpt-wp-msg'; m.style.cssText = 'margin:0 12px 8px;padding:7px 12px;border-radius:10px;font-size:11.5px;font-weight:600;line-height:1.35;transition:opacity .25s ease;'; const body = panel.querySelector('#obpt-body'); body.parentNode.insertBefore(m, body); }
        m.style.background = color === 'err' ? 'rgba(255,69,58,0.14)' : color === 'warn' ? 'rgba(255,159,10,0.14)' : 'rgba(48,209,88,0.14)';
        m.style.color = color === 'err' ? '#ff453a' : color === 'warn' ? '#ff9f0a' : '#30d158';
        m.textContent = texto; m.style.opacity = '1'; clearTimeout(m._h);
        m._h = setTimeout(function() { m.style.opacity = '0'; setTimeout(function() { if (m.parentNode && m.style.opacity === '0') m.remove(); }, 260); }, color === 'err' ? 9000 : 5500);
    }
    async function wpHandleFile(file) {
        if (!file) return;
        wpMsg('Leyendo ' + file.name + '\u2026', 'warn');
        const r = await wpUpload(file);
        if (!r.ok) { wpMsg('No se pudo leer el plan: ' + r.error, 'err'); return; }
        const act = wpPlanActual(), n = Object.keys(act.vals).length;
        if (act.found && n) wpMsg('Plan ' + r.plan.week + ' cargado \u00B7 ' + n + ' de ' + act.total + ' flujos para ' + act.key.replace('_', ' '), 'ok');
        else if (act.found) wpMsg('Plan ' + r.plan.week + ' cargado, pero no encontr\u00E9 vol\u00FAmenes para ' + act.key.replace('_', ' ') + '. Revisa el formato del archivo.', 'warn');
        else wpMsg('Plan ' + r.plan.week + ' cargado, pero no incluye ' + act.key.replace('_', ' ') + ' (' + (r.plan.cols[0] ? r.plan.cols[0].date : '?') + ' \u2192 ' + (r.plan.cols[r.plan.cols.length - 1] ? r.plan.cols[r.plan.cols.length - 1].date : '?') + ')', 'warn');
        if (ptView === 'avance' && !ptEditing) ptRefresh();
    }
    function wpPickFile() {
        let inp = document.getElementById('obpt-wp-file');
        if (!inp) { inp = document.createElement('input'); inp.type = 'file'; inp.id = 'obpt-wp-file'; inp.accept = '.pdf,.xlsx,.xls,.xlsm,.csv'; inp.style.display = 'none'; inp.addEventListener('change', function() { const f = inp.files && inp.files[0]; inp.value = ''; wpHandleFile(f); }); document.body.appendChild(inp); }
        inp.click();
    }
    // Delegado: bot\u00F3n "Cargar plan" (se redibuja con cada actualizaci\u00F3n) + arrastrar y soltar sobre el panel
    document.addEventListener('click', function(e) { const b = e.target && e.target.closest ? e.target.closest('#obpt-wp-btn') : null; if (b) { e.preventDefault(); wpPickFile(); } });
    document.addEventListener('dragover', function(e) { const p = document.getElementById('ob-pt-panel'); if (p && p.contains(e.target) && ptView === 'avance' && ptPlanMode() === 'auto') { e.preventDefault(); p.style.boxShadow = '0 24px 60px rgba(0,0,0,0.55), 0 0 0 2px #0a84ff'; } });
    document.addEventListener('dragleave', function(e) { const p = document.getElementById('ob-pt-panel'); if (p && !p.contains(e.relatedTarget)) p.style.boxShadow = '0 24px 60px rgba(0,0,0,0.55)'; });
    document.addEventListener('drop', function(e) {
        const p = document.getElementById('ob-pt-panel'); if (!p || !p.contains(e.target) || ptView !== 'avance') return;
        e.preventDefault();
        if (ptPlanMode() !== 'auto') { wpMsg('Cambia el selector a Auto para cargar un plan desde archivo', 'warn'); return; } p.style.boxShadow = '0 24px 60px rgba(0,0,0,0.55)';
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) wpHandleFile(f);
    });
    async function wpUpload(file) {
        if (!file) return { ok: false };
        try { const plan = wpSave(await wpReadFile(file)); return { ok: true, plan: plan }; }
        catch (e) { console.warn('[OB FCLM] Plan semanal:', e); return { ok: false, error: (e && e.message) ? e.message : String(e) }; }
    }

    // ---------- integración con ⚙️ Configuración del OB ----------
    // Devuelve un objeto con las tarjetas de configuración agrupadas: { plan, turno, refresh, breaks }
    function ptSettingsParts() {
        const plan = ptCargarPlan(), cfg = ptCargarConfig();
        const card = function(ico, titulo, color, cuerpo, extra) {
            return '<div class="obcfg-card"' + (extra || '') + '><div class="obcfg-ct" style="--cc:' + (color || '#0a84ff') + ';"><span class="obcfg-ci">' + ico + '</span>' + titulo + '</div>' + cuerpo + '</div>';
        };
        const inp = 'background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.10);border-radius:8px;color:#f5f5f7;padding:4px 7px;font-size:11px;text-align:center;font-family:inherit;color-scheme:dark;';
        const fila = function(lbl, ctrl) { return '<div class="obcfg-row"><span class="obcfg-lb">' + lbl + '</span>' + ctrl + '</div>'; };
        const hm = function(o) { return ptPad(o.h) + ':' + ptPad(o.m); };
        const out = { plan: '', turno: '', refresh: '', breaks: '' };

        Object.keys(PT.nodos).forEach(function(nk) {
            let c = '';
            PT.nodos[nk].flujos.forEach(function(f) {
                const v = plan[nk] && plan[nk][f.id] ? plan[nk][f.id] : '';
                c += fila(f.label + ' <span class="obcfg-un">(' + (f.unidad || 'units') + ')</span>', '<input type="number" min="0" step="1" data-pt-plan="' + nk + ':' + f.id + '" value="' + v + '" placeholder="Plan" style="width:90px;' + inp + '">');
            });
            out.plan += card('\uD83D\uDCC8', 'Plan del turno \u00B7 ' + nk, nk === 'TLC1' ? '#0073bb' : '#7b2d8b', c);
        });
        // Modo Auto: el plan sale del PDF, as\u00ED que no se muestran los campos manuales; se muestran las semanas guardadas
        if (ptPlanMode() === 'auto') out.plan = wpSavedHTML();
        else out.plan = '<div class="obcfg-card" style="grid-column:1/-1;"><div class="obcfg-row"><span class="obcfg-lb obcfg-un">\u270D\uFE0F Modo Manual: captura aqu\u00ED el plan del turno. Para usar el PDF semanal cambia el selector a \uD83D\uDCC4 Auto.</span></div></div>' + out.plan;

        let t = fila('Detecci\u00F3n autom\u00E1tica', '<input type="checkbox" id="obpt-auto" ' + (!cfg.turnoManual ? 'checked' : '') + ' style="width:16px;height:16px;accent-color:#0a84ff;cursor:pointer;">');
        t += '<div id="obpt-manual" style="' + (cfg.turnoManual ? '' : 'display:none;') + '">';
        t += fila('Tipo de turno', '<select id="obpt-tipo" style="' + inp + '"><option value="day"' + (cfg.manualTurnoTipo === 'day' ? ' selected' : '') + '>Day Shift</option><option value="night"' + (cfg.manualTurnoTipo === 'night' ? ' selected' : '') + '>Night Shift</option></select>');
        t += fila('Inicio', '<input type="datetime-local" id="obpt-ini" value="' + (cfg.manualInicio || '') + '" style="' + inp + '">');
        t += fila('Fin', '<input type="datetime-local" id="obpt-fin" value="' + (cfg.manualFin || '') + '" style="' + inp + '">');
        t += '</div>';
        out.turno = card('\uD83D\uDD52', 'Turno', '#0a84ff', t);

        const ar = arLoad();
        let r = fila('Auto-refresh (todo el tamper)', '<input type="checkbox" id="obpt-ar-on" ' + (ar.on ? 'checked' : '') + ' style="width:16px;height:16px;accent-color:#0a84ff;cursor:pointer;">');
        r += fila('Actualizar cada', '<span style="display:flex;align-items:center;gap:6px;"><input type="number" id="obpt-ar-min" min="1" max="240" step="1" value="' + ar.minutes + '" style="width:64px;' + inp + '"><span class="obcfg-un">min</span></span>');
        out.refresh = card('\uD83D\uDD04', 'Auto-refresh', '#30d158', r);

        let sm = fila('<span style="color:#30d158;">\u25CF</span> Verde \u2265 (% del esperado)', '<input type="number" id="obpt-verde" min="1" max="200" value="' + PT.semaforo.verde + '" style="width:64px;' + inp + '">');
        sm += fila('<span style="color:#ff9f0a;">\u25CF</span> Amarillo \u2265 (% del esperado)', '<input type="number" id="obpt-amarillo" min="1" max="200" value="' + PT.semaforo.amarillo + '" style="width:64px;' + inp + '">');
        out.refresh += card('\uD83D\uDEA6', 'Sem\u00E1foro', '#ff9f0a', sm);

        ['night', 'day'].forEach(function(k) {
            const b = PT.turnos[k].breaks; let c = '';
            [0, 1].forEach(function(i) {
                c += fila('Break ' + (i + 1), '<span style="display:flex;gap:6px;align-items:center;"><input type="time" id="obpt-' + k + '-b' + i + '-ini" value="' + hm(b[i].inicio) + '" style="' + inp + '"><span style="color:#8e8e93;">\u2192</span><input type="time" id="obpt-' + k + '-b' + i + '-fin" value="' + hm(b[i].fin) + '" style="' + inp + '"></span>');
            });
            out.breaks += card(k === 'night' ? '\uD83C\uDF19' : '\u2600\uFE0F', 'Breaks \u00B7 ' + PT.turnos[k].nombre, k === 'night' ? '#5e5ce6' : '#ff9f0a', c);
        });
        return out;
    }

    // Tarjeta con las semanas guardadas (editor ✎): ver, qué turno actual cubre y borrar
    function wpSavedHTML() {
        const idx = wpIndex(), act = wpPlanActual();
        let h = '<div class="obcfg-card" style="grid-column:1/-1;"><div class="obcfg-ct" style="--cc:#30d158;"><span class="obcfg-ci">\uD83D\uDCC5</span>Plan semanal guardado</div>';
        if (!idx.length) h += '<div class="obcfg-row"><span class="obcfg-lb" style="color:#8e8e93;">Sin archivos. Usa \uD83D\uDCC4 Cargar plan para subir el PDF, Excel o CSV.</span></div>';
        idx.forEach(function(x) {
            h += '<div class="obcfg-row"><span class="obcfg-lb">\uD83D\uDCC5 ' + x.week + ' <span class="obcfg-un">' + String(x.from).slice(2) + ' \u2192 ' + String(x.to).slice(2) + ' \u00B7 ' + (x.file || '') + '</span></span>' +
                 '<button type="button" data-wp-del="' + x.id + '" style="padding:3px 10px;border:none;border-radius:980px;background:rgba(255,69,58,0.15);color:#ff453a;font-size:10.5px;font-weight:600;cursor:pointer;font-family:inherit;">Borrar</button></div>';
        });
        h += '<div class="obcfg-row"><span class="obcfg-lb obcfg-un">Turno actual: ' + act.key.replace('_', ' ') + ' \u00B7 ' + (act.found ? Object.keys(act.vals).length + ' de ' + act.total + ' flujos encontrados' : 'no est\u00E1 en ning\u00FAn plan guardado') + '</span></div></div>';
        return h;
    }

    // Compatibilidad: HTML plano de todo el tracker (lo usa el editor ✎ del panel)
    function ptSettingsHTML() {
        const q = ptSettingsParts();
        return '<div class="obcfg-flat">' + q.plan + q.turno + q.refresh + q.breaks + '</div>';
    }

    function ptBindSettings(ov) {
        const auto = ov.querySelector('#obpt-auto'), box = ov.querySelector('#obpt-manual');
        if (auto && box) auto.addEventListener('change', function() { box.style.display = auto.checked ? 'none' : ''; });
    }
    function ptSaveSettings(ov) {
        if (!ov.querySelector('#obpt-auto')) return;
        const campos = ov.querySelectorAll('input[data-pt-plan]');
        if (campos.length) {   // en modo Auto no existen estos campos: no se toca el plan manual guardado
            const plan = {};
            campos.forEach(function(i) {
                const kk = i.dataset.ptPlan.split(':'), v = parseInt(i.value, 10);
                plan[kk[0]] = plan[kk[0]] || {};
                plan[kk[0]][kk[1]] = (isNaN(v) || v <= 0) ? null : v;
            });
            ptSave(PT_KEY_PLAN, plan);
        }
        const t = function(id) { const v = (ov.querySelector('#' + id) || {}).value || '00:00'; const p = v.split(':').map(Number); return { h: p[0] || 0, m: p[1] || 0 }; };
        const br = {};
        ['night', 'day'].forEach(function(k) {
            br[k] = [0, 1].map(function(i) {
                const ini = t('obpt-' + k + '-b' + i + '-ini'), fin = t('obpt-' + k + '-b' + i + '-fin');
                if (fin.h < ini.h || (fin.h === 0 && fin.m === 0)) fin.nextDay = true;
                return { inicio: ini, fin: fin, nombre: 'Break ' + (i + 1) };
            });
        });
        ptSave(PT_KEY_CFG, {
            refreshMinutes: parseInt(ov.querySelector('#obpt-ar-min').value, 10) || AR_DEFAULT.minutes,
            breaks: br,
            turnoManual: !ov.querySelector('#obpt-auto').checked,
            manualTurnoTipo: ov.querySelector('#obpt-tipo').value,
            manualInicio: ov.querySelector('#obpt-ini').value,
            manualFin: ov.querySelector('#obpt-fin').value,
            semaforoVerde: parseInt(ov.querySelector('#obpt-verde').value, 10) || 95,
            semaforoAmarillo: parseInt(ov.querySelector('#obpt-amarillo').value, 10) || 85
        });
        const arMin = parseInt(ov.querySelector('#obpt-ar-min').value, 10);
        arSave({ on: ov.querySelector('#obpt-ar-on').checked, minutes: (arMin >= 1 && arMin <= 240) ? arMin : AR_DEFAULT.minutes });
        arStart();
        ptCargarConfig();
        if (ptView && !ptEditing) ptRefresh();
    }


    // ============= PLAN EDITOR MODAL =============
    function openPlanEditor(cpc, mm, wc) {
        // Remove existing modal
        const existing = document.getElementById('fclm-plan-editor');
        if (existing) existing.remove();

        // Single target mode (e.g. Inbound productivity)
        if (cpc.isSingleTarget) {
            const current = localStorage.getItem(cpc.key) || cpc.currentTarget;
            const overlay = document.createElement('div');
            overlay.id = 'fclm-plan-editor';
            overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.45);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:100000;display:flex;align-items:center;justify-content:center;';
            const modal = document.createElement('div');
            modal.style.cssText = 'background:rgba(10,10,12,0.97);border:1px solid rgba(255,255,255,0.10);border-radius:16px;padding:18px;min-width:300px;color:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;box-shadow:0 24px 60px rgba(0,0,0,0.55);';
            modal.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><span style="font-weight:600;font-size:14px;color:#f5f5f7;white-space:nowrap;">\u2699\uFE0F Rates de ' + cpc.title + '</span><span id="fclm-plan-close" style="cursor:pointer;font-size:18px;color:#6b7280;">\u2715</span></div><div style="display:flex;align-items:center;gap:10px;padding:10px 0;"><span style="font-size:12px;color:#9ca3af;">Target Rate:</span><input id="fclm-single-target" type="number" value="' + current + '" style="width:100px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.10);border-radius:8px;color:#f5f5f7;padding:6px 8px;font-size:13px;text-align:center;" /></div><div style="display:flex;gap:8px;margin-top:14px;"><button id="fclm-plan-save" style="flex:1;padding:8px;background:#0a84ff;border:none;border-radius:980px;color:#fff;font-weight:600;font-size:12px;cursor:pointer;">Guardar</button><button id="fclm-plan-cancel" style="flex:1;padding:8px;background:rgba(255,255,255,0.08);border:none;border-radius:980px;color:#aeaeb2;font-weight:600;font-size:12px;cursor:pointer;">Cancelar</button></div>';
            overlay.appendChild(modal);
            document.body.appendChild(overlay);
            overlay.querySelector('#fclm-plan-close').addEventListener('click', () => overlay.remove());
            overlay.querySelector('#fclm-plan-cancel').addEventListener('click', () => overlay.remove());
            overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
            overlay.querySelector('#fclm-plan-save').addEventListener('click', () => {
                const val = overlay.querySelector('#fclm-single-target').value;
                if (val && !isNaN(parseFloat(val))) { localStorage.setItem(cpc.key, parseFloat(val)); overlay.remove(); initBanner(true); }
            });
            return;
        }

        const saved = JSON.parse(localStorage.getItem(cpc.key) || '{}');
        const isManual = saved.mode === 'manual';

        const overlay = document.createElement('div');
        overlay.id = 'fclm-plan-editor';
        overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.45);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:100000;display:flex;align-items:center;justify-content:center;';

        const modal = document.createElement('div');
        modal.style.cssText = 'background:rgba(10,10,12,0.97);border:1px solid rgba(255,255,255,0.10);border-radius:16px;padding:18px;min-width:340px;max-width:420px;color:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;box-shadow:0 24px 60px rgba(0,0,0,0.55);';

        let inputsHTML = '';
        cpc.subProcesses.forEach(sp => {
            const m = mm.find(x => x.name === sp);
            const autoPlan = m ? (m._origPlanRate != null ? m._origPlanRate : m.planRate) : 0;
            const manualVal = (saved.plans && saved.plans[sp] != null) ? saved.plans[sp] : '';
            const dn = (typeof DISPLAY_NAMES !== 'undefined' && DISPLAY_NAMES[sp]) ? DISPLAY_NAMES[sp] : sp;
            inputsHTML += '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.08);">';
            inputsHTML += '<span style="font-size:11px;font-weight:600;flex:1;">' + dn + '</span>';
            inputsHTML += '<span style="color:#6b7280;font-size:10px;margin-right:8px;">Auto: ' + (autoPlan != null ? Math.round(autoPlan) : '—') + '</span>';
            inputsHTML += '<input type="number" class="fclm-plan-input" data-proc="' + sp + '" placeholder="Plan" value="' + manualVal + '" style="width:70px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.10);border-radius:8px;color:#f5f5f7;padding:4px 6px;font-size:11px;text-align:center;' + (isManual ? '' : 'opacity:0.3;pointer-events:none;') + '" />';
            inputsHTML += '</div>';
        });

        modal.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">' +
            '<span style="font-weight:600;font-size:14px;color:#f5f5f7;white-space:nowrap;">\u2699\uFE0F Rates de ' + (cpc.title || 'Proceso') + '</span>' +
            '<span id="fclm-plan-close" style="cursor:pointer;font-size:18px;color:#8e8e93;transition:color 0.2s;" title="Cerrar">\u2715</span>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;padding:8px;background:#1a2332;border-radius:6px;">' +
            '<span style="font-size:11px;color:#9ca3af;">Modo:</span>' +
            '<label style="display:flex;align-items:center;gap:4px;cursor:pointer;font-size:11px;font-weight:600;color:' + (!isManual ? '#f5f5f7' : '#8e8e93') + ';"><input type="radio" name="fclm-plan-mode" value="auto" ' + (!isManual ? 'checked' : '') + ' style="accent-color:#0a84ff;" /> Auto</label>' +
            '<label style="display:flex;align-items:center;gap:4px;cursor:pointer;font-size:11px;font-weight:600;color:' + (isManual ? '#f5f5f7' : '#8e8e93') + ';"><input type="radio" name="fclm-plan-mode" value="manual" ' + (isManual ? 'checked' : '') + ' style="accent-color:#0a84ff;" /> Manual</label>' +
            '</div>' +
            '<div id="fclm-plan-inputs">' + inputsHTML + '</div>' +
            '<div style="display:flex;gap:8px;margin-top:14px;">' +
            '<button id="fclm-plan-save" style="flex:1;padding:8px;background:#0a84ff;border:none;border-radius:980px;color:#fff;font-weight:600;font-size:12px;cursor:pointer;transition:background .15s ease;">Guardar</button>' +
            '<button id="fclm-plan-cancel" style="flex:1;padding:8px;background:rgba(255,255,255,0.08);border:none;border-radius:980px;color:#aeaeb2;font-weight:600;font-size:12px;cursor:pointer;">Cancelar</button>' +
            '</div>';

        overlay.appendChild(modal);
        document.body.appendChild(overlay);

        // Mode toggle
        overlay.querySelectorAll('input[name="fclm-plan-mode"]').forEach(r => {
            r.addEventListener('change', () => {
                const isM = r.value === 'manual';
                overlay.querySelectorAll('.fclm-plan-input').forEach(inp => {
                    inp.style.opacity = isM ? '1' : '0.3';
                    inp.style.pointerEvents = isM ? 'auto' : 'none';
                });
                overlay.querySelectorAll('label').forEach(l => { l.style.color = '#8e8e93'; });
                r.parentElement.style.color = '#f5f5f7';
            });
        });

        // Close handlers
        overlay.querySelector('#fclm-plan-close').addEventListener('click', () => overlay.remove());
        overlay.querySelector('#fclm-plan-cancel').addEventListener('click', () => overlay.remove());
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

        // Save handler
        overlay.querySelector('#fclm-plan-save').addEventListener('click', () => {
            const mode = overlay.querySelector('input[name="fclm-plan-mode"]:checked').value;
            const plans = {};
            overlay.querySelectorAll('.fclm-plan-input').forEach(inp => {
                const val = inp.value.trim();
                if (val !== '') plans[inp.dataset.proc] = parseFloat(val);
            });
            localStorage.setItem(cpc.key, JSON.stringify({ mode, plans }));
            overlay.remove();
            initBanner(true);
        });
    }


    // ============= CENTRALIZED SETTINGS PANEL =============
    function openSettingsPanel() {
        ptInjectStyles();
        const existing = document.getElementById('fclm-settings-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'fclm-settings-overlay';
        overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px;';

        const modal = document.createElement('div');
        modal.style.cssText = 'background:rgba(10,10,12,0.97);border:1px solid rgba(255,255,255,0.10);border-radius:18px;width:min(1180px,96vw);height:min(640px,90vh);display:flex;flex-direction:column;color:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;box-shadow:0 30px 80px rgba(0,0,0,0.6);overflow:hidden;';

        // JPH / UPH y objetivos (misma lógica y mismas claves de siempre)
        const allConfigs = [
            { wh: 'TLC1', ico: '\u26A1', title: 'JPH / UPH \u00B7 TLC1', items: [
                { label: 'RC Sort UPH', key: 'fclm_jph_tlc1_rc_sort', defaultVal: 220, type: 'single' },
                { label: 'TO Palletize JPH', key: 'fclm_jph_tlc1_transfer_out', defaultVal: 55, type: 'single' },
                { label: 'TO RWC JPH', key: 'fclm_jph_tlc1_to_rwc', defaultVal: 60, type: 'single' }
            ]},
            { wh: 'QYY7', ico: '\u26A1', title: 'JPH \u00B7 QYY7', items: [
                { label: 'Transfer Out Pick', key: 'fclm_jph_qyy7_to_pick', defaultVal: 60, type: 'single' },
                { label: 'Transfer Out (TO Palletize)', key: 'fclm_jph_qyy7_transfer_out', defaultVal: 60, type: 'single' }
            ]}
        ];

        function jphCard(section) {
            const whColor = section.wh === 'TLC1' ? '#0073bb' : '#7b2d8b';
            let c = '<div class="obcfg-card"><div class="obcfg-ct" style="--cc:' + whColor + ';"><span class="obcfg-ci">' + section.ico + '</span>' + section.title + '</div>';
            section.items.forEach(item => {
                let currentVal = '', isManual = false;
                if (item.type === 'single') {
                    const saved = localStorage.getItem(item.key);
                    currentVal = saved || item.defaultVal || '';
                    isManual = saved != null;
                } else if (item.type === 'subplan') {
                    const saved = JSON.parse(localStorage.getItem(item.key) || '{}');
                    isManual = saved.mode === 'manual';
                    currentVal = (saved.plans && saved.plans[item.subKey] != null) ? saved.plans[item.subKey] : (item.defaultVal || '');
                }
                const inputId = 'fclm-cfg-' + item.key.replace(/[^a-zA-Z0-9]/g, '') + '-' + (item.subKey || '').replace(/[^a-zA-Z0-9]/g, '');
                c += '<div class="obcfg-row">';
                c += '<span class="obcfg-lb">' + item.label + '</span>';
                c += '<div style="display:flex;align-items:center;gap:6px;">';
                c += '<label style="display:flex;align-items:center;gap:3px;font-size:9px;color:' + (isManual ? '#8e8e93' : '#f5f5f7') + ';cursor:pointer;"><input type="radio" name="mode-' + inputId + '" value="auto" ' + (!isManual ? 'checked' : '') + ' class="fclm-cfg-mode" data-input="' + inputId + '" style="accent-color:#0a84ff;width:12px;height:12px;" />Auto</label>';
                c += '<label style="display:flex;align-items:center;gap:3px;font-size:9px;color:' + (isManual ? '#f5f5f7' : '#8e8e93') + ';cursor:pointer;"><input type="radio" name="mode-' + inputId + '" value="manual" ' + (isManual ? 'checked' : '') + ' class="fclm-cfg-mode" data-input="' + inputId + '" style="accent-color:#0a84ff;width:12px;height:12px;" />Manual</label>';
                c += '<input type="number" id="' + inputId + '" value="' + currentVal + '" data-key="' + item.key + '" data-subkey="' + (item.subKey || '') + '" data-type="' + item.type + '" data-default="' + (item.defaultVal || '') + '" style="width:62px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.10);border-radius:8px;color:#f5f5f7;padding:4px 7px;font-size:11px;text-align:center;' + (!isManual ? 'opacity:0.3;pointer-events:none;' : '') + '" />';
                c += '</div></div>';
            });
            return c + '</div>';
        }

        const parts = ptSettingsParts();
        // Misma fórmula del editor ✎ de Avance al Plan: todo en una sola vista, en tarjetas separadas.
        // Cada grupo lleva su propio título y se acomoda en columnas según el ancho de la pantalla.
        const grupos = [
            { ico: '\uD83D\uDCC8', name: 'Plan del turno',            color: '#0a84ff', html: parts.plan },
            { ico: '\u26A1',       name: 'JPH / UPH y metas',         color: '#ff9f0a', html: allConfigs.map(jphCard).join('') },
            { ico: '\uD83D\uDD52', name: 'Turno y breaks',            color: '#5e5ce6', html: parts.turno + parts.breaks },
            { ico: '\uD83D\uDD04', name: 'Refresh y sem\u00E1foro',   color: '#30d158', html: parts.refresh }
        ];

        let html = '<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 18px 12px;border-bottom:1px solid rgba(255,255,255,0.08);">' +
                     '<div style="display:flex;align-items:center;gap:10px;"><span style="width:32px;height:32px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:16px;background:linear-gradient(135deg,#0a84ff,#5e5ce6);box-shadow:0 4px 14px rgba(10,132,255,0.35);">\u2699\uFE0F</span>' +
                     '<div><div style="font-weight:700;font-size:16px;letter-spacing:-0.2px;">Configuraci\u00F3n</div><div style="color:#8e8e93;font-size:10.5px;">OB FCLM Report \u00B7 v' + SCRIPT_VERSION + '</div></div></div>' +
                     '<span id="fclm-settings-close" title="Cerrar" style="cursor:pointer;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.08);font-size:13px;color:#aeaeb2;transition:background .15s ease,color .15s ease;">\u2715</span></div>';
        html += '<div style="flex:1;overflow:auto;padding:14px 18px 6px;">';
        grupos.forEach(function(g) {
            html += '<div class="obcfg-group" style="--gc:' + g.color + ';">' +
                      '<div class="obcfg-gt"><span class="obcfg-gi">' + g.ico + '</span>' + g.name + '<i></i></div>' +
                      '<div class="obcfg-flat">' + g.html + '</div></div>';
        });
        html += '</div>';
        html += '<div style="display:flex;gap:8px;padding:12px 18px;border-top:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.02);"><button id="fclm-settings-save" style="flex:2;padding:9px;background:#0a84ff;border:none;border-radius:980px;color:#fff;font-weight:600;font-size:12.5px;cursor:pointer;transition:background .15s ease;">Guardar</button><button id="fclm-settings-reset" style="padding:9px 18px;background:rgba(255,255,255,0.08);border:none;border-radius:980px;color:#ff9f0a;font-weight:600;font-size:12.5px;cursor:pointer;">Resetear</button><button id="fclm-settings-cancel" style="flex:1;padding:9px;background:rgba(255,255,255,0.08);border:none;border-radius:980px;color:#aeaeb2;font-weight:600;font-size:12.5px;cursor:pointer;">Cancelar</button></div>';

        modal.innerHTML = html;
        overlay.appendChild(modal);
        document.body.appendChild(overlay);


        // Mode toggles
        ptBindSettings(overlay);
        overlay.querySelectorAll('.fclm-cfg-mode').forEach(r => {
            r.addEventListener('change', () => {
                const inputEl = document.getElementById(r.dataset.input);
                if (inputEl) {
                    const isM = r.value === 'manual';
                    inputEl.style.opacity = isM ? '1' : '0.3';
                    inputEl.style.pointerEvents = isM ? 'auto' : 'none';
                }
                r.closest('div').querySelectorAll('label').forEach(l => l.style.color = '#8e8e93');
                r.parentElement.style.color = '#f5f5f7';
            });
        });

        // Close
        overlay.querySelector('#fclm-settings-close').addEventListener('click', () => overlay.remove());
        overlay.querySelector('#fclm-settings-cancel').addEventListener('click', () => overlay.remove());
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

        // Save
        overlay.querySelector('#fclm-settings-save').addEventListener('click', () => {
            const inputs = overlay.querySelectorAll('input[type="number"]');
            const subplanGroups = {};

            inputs.forEach(inp => {
                const key = inp.dataset.key;
                const subKey = inp.dataset.subkey;
                const type = inp.dataset.type;
                const modeRadio = overlay.querySelector('input[name="mode-' + inp.id + '"]:checked');
                const isManual = modeRadio && modeRadio.value === 'manual';
                const val = inp.value.trim();

                if (type === 'single') {
                    if (isManual && val !== '') {
                        localStorage.setItem(key, parseFloat(val));
                    } else {
                        localStorage.removeItem(key);
                    }
                } else if (type === 'subplan') {
                    if (!subplanGroups[key]) subplanGroups[key] = { mode: 'auto', plans: {} };
                    if (isManual) {
                        subplanGroups[key].mode = 'manual';
                        if (val !== '') subplanGroups[key].plans[subKey] = parseFloat(val);
                    }
                }
            });

            for (let [key, data] of Object.entries(subplanGroups)) {
                if (data.mode === 'manual') {
                    localStorage.setItem(key, JSON.stringify(data));
                } else {
                    localStorage.removeItem(key);
                }
            }

            ptSaveSettings(overlay);
            overlay.remove();
            initBanner(true);
        });

        // Reset
        overlay.querySelector('#fclm-settings-reset').addEventListener('click', () => {
            if (confirm('\u00BFResetear todos los planes a valores autom\u00E1ticos?')) {
                ['fclm_jph_tlc1_rc_sort','fclm_jph_tlc1_transfer_out','fclm_jph_tlc1_to_rwc','fclm_jph_qyy7_to_pick','fclm_jph_qyy7_transfer_out'].forEach(k => localStorage.removeItem(k));
                overlay.remove();
                initBanner(true);
            }
        });
    }

    // Descarga el script de GitHub: usa GM_xmlhttpRequest (evita CSP/CORS de FCLM) y si no, fetch
    function fetchRemoteScript(url) {
        const u = url + '?t=' + Date.now();
        return new Promise((resolve, reject) => {
            if (typeof GM_xmlhttpRequest === 'function') {
                GM_xmlhttpRequest({ method: 'GET', url: u, nocache: true, timeout: 15000,
                    headers: { 'Cache-Control': 'no-cache' },
                    onload: (r) => (r.status >= 200 && r.status < 300) ? resolve(r.responseText) : reject(new Error('HTTP ' + r.status)),
                    onerror: () => reject(new Error('Error de red')), ontimeout: () => reject(new Error('Timeout')) });
            } else {
                fetch(u, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(resolve, reject);
            }
        });
    }

    // ============= VERSION STATUS BADGE =============
    async function checkVersionStatus(btnEl) {
        const URL_RAW = 'https://raw.githubusercontent.com/JGArzate/tampermonkey-scripts/main/OB%20FCLM%20Report.user.js';
        if (!btnEl || !btnEl.isConnected) return;
        const setOk = (txt) => { btnEl.onclick = null; btnEl.style.cursor = 'default'; btnEl.textContent = txt; btnEl.style.color = '#8e8e93'; btnEl.style.background = 'rgba(255,255,255,0.08)'; };
        try {
            let text;
            try { text = await fetchRemoteScript(URL_RAW); } catch (er) { console.warn('[OB FCLM] Badge update:', er); setOk('No se pudo verificar'); return; }
            const vMatch = text.match(/\/\/ @version\s+([\d.]+)/);
            const remoteVersion = vMatch ? vMatch[1] : null;
            if (!remoteVersion) { setOk('Sin versi\u00F3n'); return; }
            if (compareVersions(remoteVersion, SCRIPT_VERSION) > 0) {
                btnEl.textContent = 'Actualizar a v' + remoteVersion;
                btnEl.style.color = '#ffffff';
                btnEl.style.fontWeight = '600';
                btnEl.style.background = '#0a84ff';
                btnEl.style.cursor = 'pointer';
                btnEl.onmouseenter = () => { btnEl.style.background = '#409cff'; };
                btnEl.onmouseleave = () => { btnEl.style.background = '#0a84ff'; };
                btnEl.onclick = () => { window.open(URL_RAW + '?t=' + Date.now(), '_blank'); };
            } else {
                setOk('Actualizado');
            }
        } catch (e) {
            setOk('Sin conexi\u00F3n');
        }
    }

    function compareVersions(v1, v2) {
        const parts1 = v1.split('.').map(Number);
        const parts2 = v2.split('.').map(Number);
        for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
            const p1 = parts1[i] || 0;
            const p2 = parts2[i] || 0;
            if (p1 > p2) return 1;
            if (p1 < p2) return -1;
        }
        return 0;
    }

    // ============= AUTO-UPDATE CHECKER =============
    const UPDATE_NOTIFICATION_KEY = 'obfclm_update_notified_version';

    async function checkForUpdates() {
        try {
            const currentVersion = SCRIPT_VERSION;
            const rawUrl = 'https://raw.githubusercontent.com/JGArzate/tampermonkey-scripts/main/OB%20FCLM%20Report.user.js';
            const text = await fetchRemoteScript(rawUrl);
            const versionMatch = text.match(/\/\/ @version\s+([\d.]+)/);
            const remoteVersion = versionMatch ? versionMatch[1] : null;
            if (!remoteVersion) return;
            console.log(`[FCLM] Versi\u00F3n local: ${currentVersion}, Versi\u00F3n remota: ${remoteVersion}`);
            if (compareVersions(remoteVersion, currentVersion) > 0) {
                const notifiedVersion = localStorage.getItem(UPDATE_NOTIFICATION_KEY);
                if (notifiedVersion !== remoteVersion) {
                    showUpdateNotification(remoteVersion, currentVersion);
                    localStorage.setItem(UPDATE_NOTIFICATION_KEY, remoteVersion);
                }
            }
        } catch (error) {
            console.error('[FCLM] Error checking updates:', error);
        }
    }

    function showUpdateNotification(newVersion, currentVersion) {
        document.getElementById('obfclm-update-pop')?.remove();
        const URL_INSTALL = 'https://raw.githubusercontent.com/JGArzate/tampermonkey-scripts/main/OB%20FCLM%20Report.user.js';
        // Estilos en línea (inmunes a CSP) + transiciones estilo Apple
        const wrap = document.createElement('div');
        wrap.id = 'obfclm-update-pop';
        wrap.style.cssText = 'position:fixed;top:24px;left:50%;z-index:2147483000;width:min(440px,calc(100vw - 32px));' +
            'background:rgba(18,18,22,0.82);backdrop-filter:blur(40px) saturate(190%);-webkit-backdrop-filter:blur(40px) saturate(190%);' +
            'border:1px solid rgba(255,255,255,0.14);border-radius:22px;padding:22px 22px 18px;color:#f5f5f7;' +
            'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Inter,Roboto,sans-serif;' +
            'box-shadow:0 30px 80px rgba(0,0,0,0.55),0 0 0 0.5px rgba(255,255,255,0.06) inset;' +
            'opacity:0;transform:translate(-50%,-28px) scale(0.86);filter:blur(10px);' +
            'transition:opacity .45s ease,transform .7s cubic-bezier(.34,1.56,.64,1),filter .45s ease,box-shadow .3s ease;';
        wrap.innerHTML =
            '<div style="display:flex;align-items:center;gap:16px;">' +
              '<div style="flex-shrink:0;width:56px;height:56px;border-radius:16px;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#0a84ff,#5e5ce6);box-shadow:0 8px 22px rgba(10,132,255,0.45);">' +
                '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M5 21h14"/></svg>' +
              '</div>' +
              '<div style="flex:1;min-width:0;">' +
                '<div style="font-size:17px;font-weight:700;letter-spacing:-0.3px;">Nueva versi\u00F3n disponible</div>' +
                '<div style="font-size:13px;color:#aeaeb2;margin-top:3px;">OB FCLM Report</div>' +
                '<div style="display:inline-flex;align-items:center;gap:8px;margin-top:8px;padding:4px 12px;border-radius:980px;background:rgba(255,255,255,0.08);font-size:12.5px;font-weight:600;">' +
                  '<span style="color:#8e8e93;">v' + currentVersion + '</span><span style="color:#636366;">\u2192</span><span style="color:#30d158;">v' + newVersion + '</span>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div style="display:flex;gap:10px;margin-top:18px;">' +
              '<button data-act="later" style="flex:1;padding:11px 0;border:none;border-radius:980px;background:rgba(255,255,255,0.10);color:#f5f5f7;font-size:13.5px;font-weight:600;font-family:inherit;cursor:pointer;transition:background .2s ease,transform .2s ease;">M\u00E1s tarde</button>' +
              '<button data-act="install" style="flex:1.4;padding:11px 0;border:none;border-radius:980px;background:#0a84ff;color:#fff;font-size:13.5px;font-weight:600;font-family:inherit;cursor:pointer;box-shadow:0 6px 18px rgba(10,132,255,0.40);transition:background .2s ease,transform .2s ease,box-shadow .2s ease;">Instalar ahora</button>' +
            '</div>' +
            '<div data-bar style="height:3px;border-radius:3px;background:rgba(255,255,255,0.08);margin-top:14px;overflow:hidden;"><div style="height:100%;width:100%;background:#0a84ff;transform-origin:left;transition:transform 15s linear;"></div></div>';
        document.body.appendChild(wrap);

        const bar = wrap.querySelector('[data-bar] > div');
        let timer = null, cerrado = false;
        const cerrar = () => {
            if (cerrado) return; cerrado = true; clearTimeout(timer);
            wrap.style.transition = 'opacity .3s ease,transform .38s cubic-bezier(.4,0,1,1),filter .3s ease';
            wrap.style.opacity = '0';
            wrap.style.transform = 'translate(-50%,-20px) scale(0.92)';
            wrap.style.filter = 'blur(8px)';
            setTimeout(() => wrap.remove(), 400);
        };
        const arrancar = () => { bar.style.transition = 'transform 15s linear'; bar.style.transform = 'scaleX(0)'; timer = setTimeout(cerrar, 15000); };
        const pausar = () => { clearTimeout(timer); const w = bar.getBoundingClientRect().width / bar.parentElement.getBoundingClientRect().width; bar.style.transition = 'transform .3s ease'; bar.style.transform = 'scaleX(1)'; return w; };

        // Aparición
        requestAnimationFrame(() => requestAnimationFrame(() => {
            wrap.style.opacity = '1';
            wrap.style.transform = 'translate(-50%,0) scale(1)';
            wrap.style.filter = 'blur(0)';
            setTimeout(arrancar, 500);
        }));

        // Hover del popup: se eleva un poco y pausa el cierre automático
        wrap.addEventListener('mouseenter', () => {
            if (cerrado) return; pausar();
            wrap.style.transform = 'translate(-50%,2px) scale(1.025)';
            wrap.style.boxShadow = '0 40px 100px rgba(0,0,0,0.65),0 0 0 1px rgba(10,132,255,0.45)';
        });
        wrap.addEventListener('mouseleave', () => {
            if (cerrado) return;
            wrap.style.transform = 'translate(-50%,0) scale(1)';
            wrap.style.boxShadow = '0 30px 80px rgba(0,0,0,0.55),0 0 0 0.5px rgba(255,255,255,0.06) inset';
            setTimeout(() => { if (!cerrado) arrancar(); }, 50);
        });

        // Botones (sin onclick inline: CSP)
        const bLater = wrap.querySelector('[data-act="later"]'), bInst = wrap.querySelector('[data-act="install"]');
        bLater.addEventListener('mouseenter', () => { bLater.style.background = 'rgba(255,255,255,0.18)'; bLater.style.transform = 'translateY(-1px)'; });
        bLater.addEventListener('mouseleave', () => { bLater.style.background = 'rgba(255,255,255,0.10)'; bLater.style.transform = 'none'; });
        bInst.addEventListener('mouseenter', () => { bInst.style.background = '#409cff'; bInst.style.transform = 'translateY(-1px) scale(1.02)'; bInst.style.boxShadow = '0 10px 26px rgba(10,132,255,0.55)'; });
        bInst.addEventListener('mouseleave', () => { bInst.style.background = '#0a84ff'; bInst.style.transform = 'none'; bInst.style.boxShadow = '0 6px 18px rgba(10,132,255,0.40)'; });
        bLater.addEventListener('click', cerrar);
        bInst.addEventListener('click', () => { window.open(URL_INSTALL + '?t=' + Date.now(), '_blank'); cerrar(); });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => { setTimeout(checkForUpdates, 2000); });
    } else {
        setTimeout(checkForUpdates, 2000);
    }
    arStart();   // auto-refresh global (ya están declaradas todas las variables del panel)

    // Revisa GitHub cada 5 minutos (antes dependía de que el banner se redibujara)
    setInterval(() => {
        checkForUpdates();
        const vb = document.getElementById('fclm-version-status-btn');
        if (vb) checkVersionStatus(vb);
    }, 5 * 60 * 1000);

})();
