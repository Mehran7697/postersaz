const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { existsSync } = require('node:fs');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('./dist/app');
const engine = require('../sentence-engine');

const editorQuestions = [
 { key:'first', title:'سؤال آزمایشی یک', opts:[{key:'a',l:'گزینه اول',tag:'دوستی'},{key:'b',l:'گزینه دوم',tag:'تلاش',phrase:'ادامه دادن',sentence:'جمله مخصوص تلاش.'}] },
 { key:'second', title:'سؤال آزمایشی دو', opts:[{key:'c',l:'گزینه اول',tag:'امید',phrase:'تسلیم نشدن'},{key:'d',l:'گزینه دوم',tag:'رؤیا'}] },
];
const questions = editorQuestions.map(q => ({key:q.key,title:q.title,options:engine.optionsFor(q)}));
const fixed = ['جملهٔ ثابت پویش.'];
const config = {
 methods:{option:true,template:true,rule:true},
 templates:'برای من {q1.عبارت} یعنی {q2.عبارت}.\n{q1.نام}',
 rules:[
  {when:[{question:'first',option:'b'},{question:'second',option:''}],expression:'q1 == "تلاش" && q2 != "رؤیا"',sentences:'نتیجهٔ مشترک.\n<em>متن ساده</em>'},
  {when:[{question:'second',option:'c'}],sentences:'نتیجهٔ مشترک.'},
 ],
};
const expected = ['نتیجهٔ مشترک.','<em>متن ساده</em>','جمله مخصوص تلاش.','برای من ادامه دادن یعنی تسلیم نشدن.'];

test('ordered rules, wildcard, deduplication, templates, fallback, limits and scale', () => {
 const generate = (answers, settings=config) => engine.generate({questions,answers,config:settings,fixed,questionKeys:questions.map(q=>q.key)});
 const result = generate(['1','0']);
 assert.deepEqual(result.sentences,expected);
 assert.deepEqual(result.matched,[1,2]);
 assert.deepEqual(result.tags,['تلاش','امید']);
 assert.deepEqual(generate(['0','1']).sentences,fixed);
 assert.deepEqual(generate(['1','0'],{methods:{template:true},templates:'x'.repeat(141)+'\n{q1.ناشناخته}'}).warnings.map(x=>x.reason),['length','variable']);
 assert.deepEqual(engine.optionsFor({kind:'scale',ranges:[{min:1,max:2,tag:'کم'},{min:3,max:3,tag:'متوسط'},{min:4,max:5,tag:'زیاد'}]}).map(x=>x.tag),['کم','کم','متوسط','زیاد','زیاد']);
 assert.deepEqual(engine.generate({questions,answers:[],fixed:[]}).sentences.length,1);
});

test('condition parser accepts only the permitted tokens and validates all branches', () => {
 const answers = [{tag:'تلاش'},{tag:'امید'}];
 assert.equal(engine.conditionMatches('!(q1 != "تلاش") && (q2 == "امید" || q2 == "رؤیا")', answers),true);
 for (const expression of ['constructor','window','q1 == "تلاش";','q1 == "تلاش" || window','q1.constructor == "تلاش"','q3 == "تلاش"']) {
  assert.throws(() => engine.conditionMatches(expression,answers));
 }
});

test('answer endpoint snapshots the published option tag', async () => {
 const database = new PGlite(), token = 'isolated-answer-test';
 let app;
 try {
  app = await createApp(database,token);
  await app.listen(0,'127.0.0.1');
  const url = await app.getUrl(), id = randomUUID(), visitor = randomUUID();
  const snapshot = { title:'تست برچسب',template:'student-studio',settings:{studentContent:{editorQuestions:questions}} };
  await database.query('INSERT INTO campaigns (id,draft,published,template) VALUES ($1,$2,$2,$3)',[id,snapshot,snapshot.template]);
  const result = await fetch(url+'/api/campaigns/'+id+'/answers/'+visitor,{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({question:0,option:'1',tag:'مقدار ارسالی مرورگر'}),
  });
  assert.equal(result.status,201);
  const { rows } = await database.query('SELECT option_id, option_tag FROM answers WHERE campaign_id = $1',[id]);
  assert.deepEqual(rows,[{option_id:'1',option_tag:'تلاش'}]);
 } finally {
  if(app)await app.close();
  await database.close();
 }
});

const chromePath = [process.env.CHROME_BIN,'C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(path=>path&&existsSync(path));
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function until(get) {
 for(let i=0;i<100;i++){
  try { const result=await get(); if(result)return result; } catch {}
  await delay(50);
 }
 throw new Error('Timed out waiting for browser state');
}

test('390px Chrome: student choices match the admin simulator and persist a tag', {skip:!chromePath,timeout:45000}, async () => {
 const profile = await mkdtemp(join(tmpdir(),'postersaz-chrome-'));
 const database = new PGlite();
 const token = 'isolated-browser-test';
 let app, chrome, socket;
 try {
  app = await createApp(database,token);
  await app.listen(0,'127.0.0.1');
  const url = await app.getUrl();
  const admin = url+'/api/admin/campaigns';
  const headers = {Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const settings = {id:'sentence-test',title:'پویش آزمون جمله',enabled:true,editor:{qs:editorQuestions,sug:fixed,sentenceGeneration:config},
   permissions:{studio:{guidedQuestions:true}},studentContent:{editorQuestions:questions,editorSuggestions:fixed,sentenceGeneration:config}};
  const draft = await fetch(admin,{method:'POST',headers,body:JSON.stringify({title:settings.title,template:'student-studio',settings})});
  assert.equal(draft.status,201);
  const {id} = await draft.json();
  const publish=await fetch(admin+'/'+id+'/publish',{method:'POST',headers:{Authorization:headers.Authorization}});
  assert.equal(publish.status,201,await publish.text());
  const login = await fetch(url+'/admin/',{headers:{Authorization:'Basic '+Buffer.from('admin:'+token).toString('base64')}});
  assert.equal(login.status,200);
  const cookie = login.headers.get('set-cookie').split(';')[0].split('=');
  chrome = spawn(chromePath,['--headless','--disable-gpu','--disable-crashpad-for-testing','--no-first-run','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
  let diagnostics='';
  chrome.stderr.on('data',data=>{diagnostics+=data;});
  const port = await until(async()=>Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]))
   .catch(error=>{throw new Error('Chrome did not open its test session (exit '+chrome.exitCode+'). '+diagnostics,{cause:error});});
  const [page] = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let seq=0;
  const pending=new Map();
  socket.addEventListener('message',e=>{
   const data=JSON.parse(e.data), next=pending.get(data.id);
   if(next){pending.delete(data.id);if(data.error)next.reject(new Error(data.error.message));else next.resolve(data.result);}
  });
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  const browser = async expression=>{
   const value=await call('Runtime.evaluate',{expression,returnByValue:true});
   if(value.exceptionDetails)throw new Error(value.exceptionDetails.exception?.description||value.exceptionDetails.text);
   return value.result.value;
  };
  const click = async selector=>{
   await until(()=>browser('!!document.querySelector('+JSON.stringify(selector)+')'));
   await browser('document.querySelector('+JSON.stringify(selector)+').click()');
  };
  const texts = selector=>browser('Array.from(document.querySelectorAll('+JSON.stringify(selector)+'), el => el.textContent)');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  await call('Network.setCookie',{url,name:cookie[0],value:cookie[1],httpOnly:true});
  await call('Page.navigate',{url:url+'/admin/'});
  await click('[data-act="edit"],[data-edit]');
  await click('[data-et="qs"]');
  const setSamples = async (a,b) => browser(`[...document.querySelectorAll('[data-sentence-sample]')].forEach((el,i)=>{el.value=[${JSON.stringify(a)},${JSON.stringify(b)}][i];el.dispatchEvent(new Event('input',{bubbles:true}));})`);
  await setSamples('b','c');
  const simulation = await texts('#sentence-simulation ol li');
  assert.deepEqual(simulation,expected);
  assert.match(await browser('document.querySelector("#sentence-simulation").textContent'),/۱، ۲/);
  assert.equal((await database.query('SELECT option_tag FROM answers')).rows.length,0);
  async function student(a,b) {
   await call('Page.navigate',{url:url+'/c/'+id});
   const start = '.ss-wizard-cover .ss-action,#gq-start';
   await click(start);
   await until(()=>browser('document.querySelector(".gq-title")?.textContent === "سؤال آزمایشی یک"'));
   assert.equal(await browser('innerWidth'),390);
   await click('[data-gq-answer="'+a+'"]');
   await click('#gq-next');
   await until(()=>browser('document.querySelector(".gq-title")?.textContent === "سؤال آزمایشی دو"'));
   await click('[data-gq-answer="'+b+'"]');
   await click('#gq-next');
   await until(()=>browser('!!document.querySelector(".gq-suggestion")'));
   assert.equal(await browser('document.querySelectorAll(".gq-suggestion em").length'),0);
   return (await texts('.gq-suggestion strong')).map(text=>text.slice(1,-1));
  }
  assert.deepEqual(await student('1','0'),simulation);
  await until(async()=>(await database.query("SELECT option_tag FROM answers WHERE option_tag = 'تلاش'")).rows.length);
  assert.deepEqual(await student('0','1'),fixed);
  await call('Page.navigate',{url:url+'/admin/'});
  await click('[data-act="edit"],[data-edit]');
  await click('#pv [data-pv="intro"]');
  await click('#pv [data-layout-edit]');
  await until(()=>browser('editorialPage === "intro" && editorialElements.length > 0'));
  await click('[data-editorial-action="text"]');
  await browser("const field=document.querySelector('[data-editorial-field=size]');field.value='31';field.dispatchEvent(new Event('change',{bubbles:true}));");
  await until(()=>browser("document.querySelector('#wb-mini').contentDocument.querySelector('[data-editorial-layer]')?.style.fontSize==='31px'"));
  await click('[data-act="draft"]');
  await until(async()=>{const {rows}=await database.query('SELECT draft, published FROM campaigns WHERE id=$1',[id]);const entries=Object.values(rows[0].draft.layout?.elements?.intro||{});return entries.some(entry=>entry.kind==='text'&&entry.size===31)&&!rows[0].published.layout?.elements?.intro;});
  await click('[data-act="publish"]');
  await until(async()=>{const {rows}=await database.query('SELECT published FROM campaigns WHERE id=$1',[id]);return Object.values(rows[0].published.layout?.elements?.intro||{}).some(entry=>entry.kind==='text'&&entry.size===31);});
  await call('Page.navigate',{url:url+'/c/'+id});
  await until(()=>browser("document.querySelector('[data-editorial-layer]')?.style.fontSize==='31px'"));
 } finally {
  socket?.close();
  if(chrome){chrome.kill();await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),delay(1000)]);}
  if(app)await app.close();
  await database.close();
  await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:150});
 }
});
