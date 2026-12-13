/* Shared bridge from the local admin editor to the published student settings. */
const localAdmin = window.posterAdmin;
const localAdminPending = new WeakSet();
const presetColors = [
 ['#4c7a46','#14231a'], ['#2f5f8f','#101b2e'], ['#8a4a3a','#241210'],
 ['#7a6a2c','#1f1b0c'], ['#5b4a9a','#15112b'], ['#2c7a70','#0c1f1c'],
];
const photoData = value => /^data:image\/(?:jpeg|png|webp);base64,[\w+/=]+$/i.test(value || '') ? value : '';
const paletteHex = value => /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#dfff69';

function editorCampaign(row) {
 const settings = row.draft.settings || {};
 const content = settings.studentContent || {};
 const modern = settings.editor;
 const legacyCards = ['never','dream','team'].map((key,i) => ({
   ...mkCards()[i], name:content[key+'Label'] || mkCards()[i].name, img:content[key+'Photo'] || '',
 }));
 const c = base({
   title:row.draft.title, description:settings.description || '', type:settings.type || 'مناسبتی',
   audience:content.audience || undefined, headline:content.headline || row.draft.title,
   intro:content.intro || settings.description || '', kicker:content.kicker || '',
   btn:content.start || 'شروع کنیم', bg:content.coverPhoto || '',
   guided:settings.permissions?.studio?.guidedQuestions ?? Boolean(content.questionOrder?.length),
   counter:content.counter !== false, cards:legacyCards,
   colors:mkColors().map(([color,label],i)=>[content['color'+i] || color, content['colorLabel'+i] || label]),
   ...modern,
   stagePhotos:Object.fromEntries(Object.keys(stagePhotoLabels).map(key=>[key,photoData(content[key+'Photo'])])),
   buttonTheme:['workbook','pill','outline'].includes(content.buttonTheme)?content.buttonTheme:'workbook', exitTransition:content.exitTransition==='fade'?'fade':'none',
 });
 c.audience ||= 'دانش‌آموزان';
 c.id = settings.id || 'camp'+row.id;
 c.serverId = row.id;
 c.status = row.ended ? 'end' : row.paused ? 'paused' : row.isPublished ? 'run' : 'draft';
 c.stats = {part:row.participants, posters:row.posters, dl:row.downloads??null, days:[]};
 c.previous = settings;
 c.campaignMetadata = {template:row.draft.template, layout:row.draft.layout, moderation:row.draft.moderation};
 c.layout = c.campaignMetadata.layout && typeof c.campaignMetadata.layout==='object' ? structuredClone(c.campaignMetadata.layout) : {order:['intro','questions','write','design','result'],pages:[],transitions:{},backgrounds:{},elements:{}};
 return c;
}

function studentLayout(campaign) {
 const layout=structuredClone(campaign.layout||{});
 const pageKey=key=>key==='result'?'output':key;
 layout.order=(layout.order||[]).map(pageKey);
 for(const name of ['backgrounds','transitions','elements']){
  if(layout[name]?.result!==undefined){layout[name].output=layout[name].result;delete layout[name].result}
 }
 return layout;
}

function studentSettings(c) {
 const {id, serverId, status, stats, previous, stagePhotos, exitTransition, buttonTheme, campaignMetadata, layout, ...editor} = c;
 const old = previous || {};
 const content = {
   ...old.studentContent, headline:c.headline, intro:c.intro, kicker:c.kicker, start:c.btn,
   counter:c.counter, counterLabel:c.counterLabel, coverPhoto:photoData(c.bg),
   coverTint:presetColors[c.bgG]?.[1] || presetColors[0][1],
   ...Object.fromEntries(Object.entries(stagePhotos).map(([key,photo])=>[key+'Photo',photoData(photo)])),
   exitTransition, buttonTheme,
   showCards:true,
   editorControls:{
     mark:c.pt.showNum ? c.pt.num : '', position:c.pt.pos, size:c.pt.size,
     dark:c.pt.dark, scale:c.pt.ratio==='۱۵۰۰×۲۰۰۰' ? 2 : 1,
   },
   posterHeading:c.pt.label, posterPlaceholder:c.pt.sample, posterName:c.pt.name,
   download:c.pt.downloadLabel || 'دانلود', share:c.pt.shareLabel || 'کپی لینک پویش',
   edit:c.pt.editLabel || 'ویرایش',
   editorCards:c.cards.map(card=>({
     label:card.name, photo:photoData(card.img), gradient:presetColors[card.g] || presetColors[0],
   })),
   defaultCard:c.defCard,
   editorQuestions:sentenceQuestions(c),
   sentenceGeneration:c.sentenceGeneration,
   editorSuggestions:c.sug.map(s=>s.trim()).filter(Boolean),
 };
 c.colors.forEach(([color,label],i)=>{content['color'+i]=paletteHex(color);content['colorLabel'+i]=label});
 return {
   ...old, id, title:c.title, description:c.description, type:c.type, enabled:true,
   lifecycle:'active', defaultText:c.pt.sample, editor, studentContent:content, layout:studentLayout(c),
   permissions:{...old.permissions, studio:{...old.permissions?.studio,guidedQuestions:c.guided}},
 };
}

async function editorRequest(path, method, body) {
 const response = await fetch('/api/admin/campaigns'+path,{
   method, headers:{'Content-Type':'application/json'},
   body:body ? JSON.stringify(body) : undefined,
 });
 if(!response.ok) throw Error(response.status===413?'حجم تصاویر بیشتر از ظرفیت ذخیره است.':'تغییر در پایگاه داده ذخیره نشد.');
 return response.json();
}

async function saveEditorCampaign(c, action) {
 if(localAdminPending.has(c))return false;
 if(action!=='end'&&!c.title?.trim()){toast('عنوان پویش را وارد کن.');return false}
 localAdminPending.add(c);
 try {
   c.campaignMetadata??={};c.campaignMetadata.layout=structuredClone(c.layout||{});
   const snapshot = studentSettings(c);
   const payload = {template:'student-studio',...c.campaignMetadata,title:c.title,settings:snapshot};
   if(!c.serverId){
     const result = await editorRequest('','POST',payload);
     c.serverId = result.id;
     if(action==='draft')return true;
   }
   const path = '/'+c.serverId;
   if(action==='publish')await editorRequest(path+'/publish','POST',payload);
   else if(action==='pause'||action==='resume')await editorRequest(path+'/'+action,'POST');
   else await editorRequest(path,'PUT',payload);
   return true;
 }catch(error){toast(error.message);return false}
 finally{localAdminPending.delete(c)}
}

function openStudentPreview(c) {
 const campaign = studentSettings(c);
 window.posterAdminPreview={...campaign,serverId:c.serverId,localCounts:{posters:c.stats.posters,participants:c.stats.part}};
 const params = new URLSearchParams({preview:'1', managed:'1', campaign:c.id});
 $('#flc').innerHTML = '<div class="local-preview-panel"><div class="fl-banner"><span>پیش‌نمایش تعاملی دانش‌آموز</span><button type="button" data-fl="close">✕ بستن</button></div>' +
  '<iframe id="wb-full-preview" title="پیش‌نمایش دانش‌آموز" src="/?'+params+'"></iframe></div>';
 FL={};
 $('#flow').classList.add('on');
}

function closeStudentPreview() {
 delete window.posterAdminPreview;
 $('#flow').classList.remove('on');
 $('#flc').replaceChildren();
 FL=null;
}

function updateDashboardDownloadCounts() {
 const total=C.some(c=>c.stats.dl===null)?null:C.reduce((sum,c)=>sum+c.stats.dl,0);
 const ratio=$('#main [data-dashboard-download-ratio]');
 if(ratio){
  const posters=C.reduce((sum,c)=>sum+c.stats.posters,0);
  ratio.hidden=total===null||!posters;
  ratio.textContent=ratio.hidden?'':downloadRatio(total,posters);
 }
 $('#main').querySelectorAll('[data-dashboard-downloads]').forEach(element=>{
  const id=element.dataset.dashboardDownloads;
  const count=id==='total'?total:C.find(c=>c.id===id)?.stats.dl;
  element.textContent=count==null?'—':fa(count);
 });
}

async function loadDashboardDownloads() {
 const pending=C.filter(c=>c.serverId&&c.stats.dl===null);
 if(!pending.length)return;
 await Promise.allSettled(pending.map(async c=>{
  const report=await editorRequest('/'+c.serverId+'/report','GET');
  c.stats.dl=report.events.filter(row=>row.kind==='download').reduce((n,row)=>n+row.count,0);
 }));
 updateDashboardDownloadCounts();
}

function openLocalReport(section) {
 const gallery=section==='posters';
 const selectedKey=section==='stats'?'statC':'pc';
 const campaigns=C.filter(c=>c.serverId);
 const selected=campaigns.find(c=>c.id===S[selectedKey])||campaigns.find(c=>c.status==='run')||campaigns[0];
 const title=section==='stats'?'آمار پویش':'پوسترهای ساخته‌شده';
 const selectId=section==='stats'?'sc':'pc';
 if(!selected){
  $('#main').innerHTML='<div class="top"><h1>'+title+'</h1></div><p>هنوز پویشی ساخته نشده است.</p>';
  return;
 }
 S[selectedKey]=selected.id;
 const header='<div class="top"><div><h1>'+title+'</h1>'+
  (gallery?'<p>پوسترهای ثبت‌شدهٔ هر پویش را ببینید و لینک نمایش آن‌ها را در پنل کپی کنید.</p>':
   '<p>عددها از پایگاه داده خوانده می‌شوند. پیش‌نمایش مدیر شمرده نمی‌شود.</p>')+
  '</div><div class="row">'+
  '<label for="'+selectId+'" style="font-weight:700">پویش</label><select class="campaign-picker" id="'+selectId+'">'+
  campaigns.map(c=>'<option value="'+esc(c.id)+'" '+(c===selected?'selected':'')+'>'+esc(c.title)+'</option>').join('')+'</select></div></div>';
 $('#main').innerHTML=header+'<div id="localReport" role="status">در حال دریافت اطلاعات…</div>'+
  (gallery?'':'<button id="refreshLocalReport" type="button" class="btn sm" style="margin-top:12px">به‌روزرسانی</button>');
 const container=$('#localReport');
 const refresh=$('#refreshLocalReport');
 const load=async()=>{
  if(refresh)refresh.disabled=true;
  const selection=container.querySelector('[data-local-filter][aria-pressed="true"]')?.dataset.localFilter||'all';
  const detailsOpen=Boolean(container.querySelector('#localClickDetails')?.open);
  const visitorsOpen=Boolean(container.querySelector('#localVisitorDetails')?.open);
  try{
   const report=await editorRequest('/'+selected.serverId+'/report','GET');
   if(!container.isConnected)return;
   container.removeAttribute('role');
   if(section==='stats')renderLocalStats(container,report,{selection,detailsOpen,visitorsOpen});
   else renderLocalPosters(container,report,selected);
  }catch{
   if(container.isConnected)toast(gallery?'اطلاعات دریافت نشد. صفحه را دوباره بارگیری کنید.':'اطلاعات دریافت نشد. دوباره به‌روزرسانی کنید.');
   if(container.isConnected&&container.getAttribute('role'))container.textContent='اطلاعات دریافت نشد.';
  }finally{if(refresh)refresh.disabled=false}
 };
 if(refresh)refresh.onclick=load;
 load();
}

function renderLocalStats(container,report,{selection,detailsOpen,visitorsOpen}) {
 const downloads=report.events.filter(row=>row.kind==='download').reduce((n,row)=>n+row.count,0);
 const funnel=[
  ['open','باز کردن لینک'],['start','شروع ساخت'],['questions','پاسخ سؤال‌ها'],
  ['design','انتخاب طرح'],['posters','پوستر ساخته‌شده'],['download','دانلود'],
 ].map(([kind,label])=>[label,kind==='posters'?report.posters:
   report.events.filter(row=>row.kind===kind).reduce((n,row)=>n+row.count,0)]);
 const days=report.days.map(({day,count})=>({
  label:new Date(day+'T12:00:00Z').toLocaleDateString('fa-IR',{weekday:'narrow',timeZone:'UTC'}),count,
 }));
 const groups={card:'کارت',color:'رنگ',ans:'پاسخ',out:'دکمه‌های خروجی',download:'دکمه‌های خروجی',
  start:'مسیر دانش‌آموز',questions:'مسیر دانش‌آموز',design:'مسیر دانش‌آموز'};
 const stages=new Set(['start','questions','design']);
 const categories=[['all','همه'],['card','کارت'],['color','رنگ'],['ans','پاسخ'],['out','دکمه‌های خروجی'],['path','مراحل']];
 container.innerHTML=statsOverview({participants:report.participants,posters:report.posters,downloads,steps:funnel,days})+
  '<details id="localClickDetails" style="margin-top:16px"'+(detailsOpen?' open':'')+'><summary>جزئیات کلیک‌ها <span id="localClickTotal"></span></summary>'+
  '<div class="row" style="margin-bottom:12px"><span class="lbl">مرحله</span><div class="seg" id="localClickFilters">'+
  categories.map(([key,label])=>'<button type="button" data-local-filter="'+key+'" aria-pressed="'+(key===selection)+'">'+label+'</button>').join('')+
  '</div></div><div id="localClickRows" style="margin-bottom:14px"></div></details>'+
  '<details id="localVisitorDetails" style="margin-top:16px"'+(visitorsOpen?' open':'')+'><summary>تعداد پوستر هر شرکت‌کننده</summary><div class="tw">'+
  (report.visitors.length?'<table><thead><tr><th scope="col">مرورگر شرکت‌کننده</th><th scope="col">تعداد پوستر</th></tr></thead><tbody>'+
  report.visitors.map(({count},i)=>'<tr><td>مرورگر '+fa(i+1)+'</td><td>'+fa(count)+'</td></tr>').join('')+'</tbody></table>':
  '<p>هنوز پوستری ثبت نشده است.</p>')+'</div></details>'+
  '<p class="sub" style="margin-top:16px">آمار کلیک و نمودار روزانه از زمان فعال شدن ثبت رویدادها محاسبه می‌شوند. شرکت‌کنندهٔ یکتا بر اساس مرورگر است.</p>';
 const details=new Map();
 const aliases=new Map();
 const rowKey=(kind,label)=>kind+'\n'+label;
 for(const {kind,label,previousLabel} of report.clickOptions||[]){
  if(!groups[kind])continue;
  const key=rowKey(kind,label);
  details.set(key,{kind,label,count:0});
  if(previousLabel)aliases.set(rowKey(kind,previousLabel),key);
 }
 for(const row of report.events){
  if(!groups[row.kind])continue;
  const key=rowKey(row.kind,row.label);
  const rowId=aliases.get(key)||key;
  const existing=details.get(rowId);
  if(existing)existing.count+=row.count;
  else details.set(rowId,{...row});
 }
 const totalClicks=[...details.values()].reduce((n,row)=>n+row.count,0);
 $('#localClickTotal').textContent='('+fa(totalClicks)+')';
 const renderRows=key=>{
  const rows=[...details.values()].filter(row=>row.count>0&&(key==='all'||row.kind===key||
   (key==='out'&&row.kind==='download')||(key==='path'&&stages.has(row.kind))));
  const total=rows.reduce((n,row)=>n+row.count,0);
  $('#localClickRows').innerHTML=rows.length?'<div class="tw"><table><thead><tr><th scope="col">مرحله</th><th scope="col">مورد</th><th scope="col">کلیک</th><th scope="col">سهم</th></tr></thead><tbody>'+
   rows.map(row=>'<tr><td>'+groups[row.kind]+'</td><td>'+esc(row.label)+'</td><td>'+fa(row.count)+'</td><td>'+fa(total?Math.round(row.count/total*100):0)+'٪</td></tr>').join('')+'</tbody></table></div>':
   '<p>برای این گروه گزینه‌ای در پویش تعریف نشده است.</p>';
 };
 const filters=$('#localClickFilters');
 filters.onclick=event=>{
  const button=event.target.closest('button');
  if(!button)return;
  filters.querySelectorAll('button').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
  renderRows(button.dataset.localFilter);
 };
 renderRows(selection);
}

function renderLocalPosters(container,report,campaign) {
 const counts={ok:report.posters,pending:0,hidden:0};
 const filters=[['all','همه'],['ok','تأییدشده'],['pending','در انتظار'],['hidden','مخفی']];
 const date=value=>value?new Date(value).toLocaleString('fa-IR',{dateStyle:'medium',timeStyle:'short'}):'تاریخ ثبت نشده';
 const posterLink=id=>{
  const url=new URL('/admin/',location.origin);
  url.search=new URLSearchParams({campaign:campaign.id,poster:id});
  return url.href;
 };
 container.innerHTML=`<div class="grid kpis gallery-kpis">
  ${[['کل پوسترها',report.posters],['در انتظار تأیید',counts.pending],['مخفی‌شده',counts.hidden]].map(([label,count])=>
    `<div class="card kpi"><small>${label}</small><b>${fa(count)}</b></div>`).join('')}
 </div>
 <div class="tabs" role="group" aria-label="وضعیت پوستر">${filters.map(([key,label])=>
   `<button type="button" data-gallery-filter="${key}" aria-pressed="false">${label}${key==='all'?'':`<span class="n">${fa(counts[key])}</span>`}</button>`).join('')}</div>
 <div class="pgrid"></div><p class="sub gallery-empty" hidden></p>`;
 const grid=container.querySelector('.pgrid');
 const empty=container.querySelector('.gallery-empty');
 const showPoster=(poster,trigger)=>{
  const photo=photoData(poster.thumbnail);
  if(!photo)return;
  const pub=$('#pub');
  $('#pubc').innerHTML=`<div class="pub-top"><button type="button" class="ib" data-closepub aria-label="بستن">✕</button><span>پوستر ثبت‌شده · ${esc(campaign.title)}</span></div>
   <div class="pubphone"><img class="gallery-full-poster" src="${esc(photo)}" alt="پوستر ثبت‌شده"><a class="btn sm" href="${esc(photo)}" download="poster.${photo.startsWith('data:image/webp')?'webp':'png'}">دانلود پیش‌نمایش</a></div>`;
  pub.classList.add('on');
  const close=pub.querySelector('[data-closepub]');
  close.addEventListener('click',()=>trigger?.focus(),{once:true});
  close.focus();
 };
 const select=key=>{
  S.pf=key;
  container.querySelectorAll('[data-gallery-filter]').forEach(button=>{
   const active=button.dataset.galleryFilter===key;
   button.setAttribute('aria-pressed',String(active));
  });
  const rows=key==='all'||key==='ok'?report.postersList:[];
  grid.innerHTML=rows.map(poster=>{
   const thumb=photoData(poster.thumbnail);
   return `<article class="pcard">
    ${thumb?`<button type="button" class="pcont gallery-thumb" data-gallery-view="${esc(poster.id)}" aria-label="باز کردن پوستر"><img src="${esc(thumb)}" alt="پیش‌نمایش پوستر" loading="lazy" width="240" height="320"></button>`:
     '<div class="pcont gallery-thumb gallery-unavailable">پیش‌نمایش موجود نیست</div>'}
    <div class="meta"><b style="color:var(--ink)">پوستر ثبت‌شده</b><span class="chip run">تأییدشده</span></div>
    <div class="url ltr" title="${esc(posterLink(poster.id))}">${esc(posterLink(poster.id).replace(/^https?:\/\//,''))}</div>
    <div class="meta">${esc(date(poster.createdAt))}</div>
    <div class="acts"><button type="button" class="btn sm vio" data-gallery-view="${esc(poster.id)}" ${thumb?'':'disabled'}>دیدن</button>
    <button type="button" class="btn sm" data-gallery-copy="${esc(poster.id)}" ${thumb?'':'disabled'}>${IC.copy}لینک</button></div>
   </article>`;
  }).join('');
  empty.hidden=rows.length>0;
  empty.textContent=key==='all'?'هنوز پوستری برای این پویش ثبت نشده است.':'پوستری در این بخش نیست.';
 };
 container.onclick=async event=>{
  const button=event.target.closest('button');
  if(!button)return;
  const {galleryFilter,galleryView,galleryCopy}=button.dataset;
  if(galleryFilter)select(galleryFilter);
  if(galleryView)showPoster(report.postersList.find(p=>p.id===galleryView),button);
  if(galleryCopy){
   const url=posterLink(galleryCopy);
   try{await navigator.clipboard.writeText(url);toast('لینک پوستر در پنل کپی شد.')}
   catch{toast(url)}
  }
 };
 select(S.pf||'all');
 const params=new URLSearchParams(location.search);
 if(params.get('campaign')===campaign.id&&S.deepLinkPoster){
  const poster=report.postersList.find(p=>p.id===S.deepLinkPoster);
  S.deepLinkPoster=null;
  if(poster&&photoData(poster.thumbnail))showPoster(poster);
  else toast('پوستر در فهرست پوسترهای اخیر پیدا نشد.');
 }
}
