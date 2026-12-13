function sentenceSettings(c) {
 const config = c.sentenceGeneration ??= { methods: { option: true, template: false, rule: false }, templates: '', rules: [] };
 c.qs.forEach(q => {
  q.key ||= crypto.randomUUID();
  q.kind ||= 'poll';
  q.ranges ??= [{min:1,max:2,tag:'کم'}, {min:3,max:3,tag:'متوسط'}, {min:4,max:5,tag:'زیاد'}];
  q.opts.forEach(option => { option.key ||= crypto.randomUUID(); });
 });
 return config;
}

function sentenceQuestions(c) {
 sentenceSettings(c);
 return c.qs.map(q => ({
  key: q.key, title: q.title, hint: q.hint, options: PosterSentences.optionsFor(q),
  ...(q.kind === 'quiz' ? { correctOptionId: String(q.opts.findIndex(option => option.key === q.correctKey)) } : {}),
 }));
}

function sentenceQuestionFields(q, i) {
 const selected = (value, current) => value === current ? 'selected' : '';
 const number = (which, range, j) => `<label class="f">${which === 'min' ? 'از' : 'تا'}<select data-b="qs.${i}.ranges.${j}.${which}">${[1,2,3,4,5].map(n=>`<option value="${n}" ${selected(n,Number(range[which]))}>${fa(n)}</option>`).join('')}</select></label>`;
 return `<label class="f">نوع سؤال<select data-b="qs.${i}.kind"><option value="poll" ${selected('poll',q.kind)}>نظرسنجی</option><option value="quiz" ${selected('quiz',q.kind)}>گزینهٔ درست دارد</option><option value="scale" ${selected('scale',q.kind)}>مقیاس ۱ تا ۵</option></select></label>
 ${q.kind === 'scale' ? `<div class="sentence-stack"><p class="sub">از بالا به پایین، اولین بازه‌ای که عدد در آن باشد اعمال می‌شود.</p>${q.ranges.map((range,j)=>`<div class="sentence-box"><div class="two">${number('min',range,j)}${number('max',range,j)}</div><div class="two">${F('برچسب',`qs.${i}.ranges.${j}.tag`,range.tag,{max:30})}${F('عبارت',`qs.${i}.ranges.${j}.phrase`,range.phrase,{max:140})}</div><button type="button" class="btn sm" data-sentence-action="remove-range" data-question="${i}" data-index="${j}">حذف بازه</button></div>`).join('')}<button type="button" class="btn sm" data-sentence-action="add-range" data-question="${i}">افزودن بازه</button></div>` : ''}`;
}

function sentenceOptionFields(option, i, j) {
 const path = `qs.${i}.opts.${j}`;
 return `<div class="sentence-option"><div class="two">${F('برچسب',path+'.tag',option.tag,{max:30})}${F('عبارت',path+'.phrase',option.phrase,{max:140})}</div>${F('جملهٔ مخصوص این گزینه',path+'.sentence',option.sentence,{area:true,rows:2,max:140})}</div>`;
}

function sentenceEditorCards(c) {
 const config = sentenceSettings(c), questions = sentenceQuestions(c);
 const action = (name,label,i='', j='') => `<button type="button" class="btn sm" data-sentence-action="${name}" data-index="${i}" data-condition="${j}">${label}</button>`;
 const option = (value,label,current) => `<option value="${esc(value)}" ${value===current?'selected':''}>${esc(label)}</option>`;
 return `<section class="card sentence-card"><h3>تولید جمله از پاسخ‌ها</h3>
 <div class="sentence-methods">${[['option','جملهٔ مخصوص گزینه'],['template','قالب با تکه‌های پاسخ'],['rule','جدول قاعده‌ها']].map(([key,label])=>`<label><input type="checkbox" data-b="sentenceGeneration.methods.${key}" ${config.methods[key]?'checked':''}>${label}</label>`).join('')}</div>
 ${config.methods.template ? `<p class="sub">هر قالب در یک سطر. شمارهٔ سؤال بر اساس ترتیب جاری پویش است.</p>${F('قالب‌ها','sentenceGeneration.templates',config.templates,{area:true,ph:'برای من {q1.عبارت} یعنی {q2.عبارت}'})}<code>برای من {q1.عبارت} یعنی {q2.عبارت}</code>` : ''}
 ${config.methods.rule ? `<p class="sub">همهٔ شرط‌های یک ردیف باید برقرار باشند. برای ردیف همیشگی، شرط اضافه نکنید.</p>
 <div class="sentence-stack">${config.rules.map((rule,i)=>{
  const path = `sentenceGeneration.rules.${i}`;
  return `<section class="sentence-box"><h4>قاعدهٔ ${fa(i+1)}</h4>${rule.when.map((item,j)=>{
   const chosen = questions.find(q=>q.key===item.question);
   return `<div class="sentence-condition"><label class="f">سؤال<select data-b="${path}.when.${j}.question">${option('','انتخاب سؤال',item.question)}${questions.map((q,n)=>option(q.key,`سؤال ${fa(n+1)} · ${q.title}`,item.question)).join('')}</select></label>
   <label class="f">پاسخ<select data-b="${path}.when.${j}.option">${option('','هر چیز',item.option)}${!chosen?.options.some(o=>o.key===item.option)&&item.option?option(item.option,'گزینهٔ حذف‌شده',item.option):''}${(chosen?.options||[]).map((o,n)=>option(o.key,`گزینهٔ ${fa(n+1)} · ${o.label}`,item.option)).join('')}</select></label>${action('remove-condition','حذف شرط',i,j)}</div>`;
  }).join('')}${action('add-condition','افزودن شرط',i)}
  ${F('جمله‌ها، هر جمله در یک سطر',path+'.sentences',rule.sentences,{area:true})}
  <details><summary>شرط پیشرفته</summary><code dir="ltr">q1 == "تلاش" &amp;&amp; q2 != "رؤیا"</code>${F('عبارت شرطی',path+'.expression',rule.expression,{max:500})}</details>
  <div class="row">${i?action('rule-up','انتقال به قبل',i):''}${i+1<config.rules.length?action('rule-down','انتقال به بعد',i):''}${action('remove-rule','حذف قاعده',i)}</div></section>`;
 }).join('')}</div>${action('add-rule','افزودن قاعده')}` : ''}
 </section>
 <section class="card sentence-card"><h3>شبیه‌ساز</h3><div class="two">${questions.map((q,i)=>`<label class="f">${esc(`سؤال ${fa(i+1)} · ${q.title}`)}<select data-sentence-sample="${esc(q.key)}">${option('','بدون پاسخ',S.sentenceSamples?.[q.key]||'')}${q.options.map((o,n)=>option(o.key,`گزینهٔ ${fa(n+1)} · ${o.label}`,S.sentenceSamples?.[q.key])).join('')}</select></label>`).join('')}</div><div id="sentence-simulation" aria-live="polite"></div></section>
 <section class="card sentence-card"><h3>قاعدهٔ امتیاز</h3><p class="sub">هر پاسخ درست یک امتیاز دارد. سؤال نظرسنجی و مقیاس امتیاز ندارند.</p>
 ${questions.map((q,i)=>c.qs[i].kind==='quiz'?`<label class="f">${esc(q.title||`سؤال ${fa(i+1)}`)}<select data-b="qs.${i}.correctKey">${option('','بدون گزینهٔ درست',c.qs[i].correctKey||'')}${q.options.map(o=>option(o.key,o.label,c.qs[i].correctKey)).join('')}</select></label>`:'').join('')}</section>`;
}

function updateSentenceSimulation(c) {
 const target = document.querySelector('#sentence-simulation');
 if (!target) return;
 const questions = sentenceQuestions(c);
 const answers = questions.map(q => q.options.find(o => o.key === S.sentenceSamples?.[q.key])?.id);
 const result = PosterSentences.generate({questions, answers, config:c.sentenceGeneration, fixed:c.sug, questionKeys:questions.map(q=>q.key)});
 const reasons = {length:'جمله از ۱۴۰ نویسه بلندتر است و نمایش داده نمی‌شود.',variable:'متغیر نامعتبر است یا در پاسخ نمونه مقدار ندارد.',condition:'شرط پیشرفته نامعتبر است.'};
 const sourceLabel = source => {
  const [type,n] = source.split(':');
  return ({rule:'قاعده',template:'قالب',option:'سؤال',fixed:'جملهٔ ثابت'}[type])+(n?' '+fa(Number(n)):'');
 };
 target.innerHTML = `<p>قاعده‌های منطبق: ${result.matched.length ? result.matched.map(fa).join('، ') : 'هیچ‌کدام'}</p><p>${result.fallback?'جمله‌های جایگزین':'جمله‌های پیشنهادی'}</p><ol>${result.sentences.map(text=>`<li>${esc(text)}</li>`).join('')}</ol>${result.warnings.length?`<ul class="sentence-warnings">${result.warnings.map(w=>`<li>${sourceLabel(w.source)}: ${reasons[w.reason]}</li>`).join('')}</ul>`:''}`;
}

function handleSentenceAction(button, c) {
 const config = sentenceSettings(c), i = Number(button.dataset.index), j = Number(button.dataset.condition);
 const rule = config.rules[i], question = c.qs[Number(button.dataset.question)];
 switch (button.dataset.sentenceAction) {
  case 'add-rule': config.rules.push({when:[],sentences:'',expression:''}); break;
  case 'remove-rule': config.rules.splice(i,1); break;
  case 'rule-up': [config.rules[i-1],config.rules[i]] = [rule,config.rules[i-1]]; break;
  case 'rule-down': [config.rules[i+1],config.rules[i]] = [rule,config.rules[i+1]]; break;
  case 'add-condition': rule.when.push({question:'',option:''}); break;
  case 'remove-condition': rule.when.splice(j,1); break;
  case 'add-range': question.ranges.push({min:1,max:1,tag:'',phrase:''}); break;
  case 'remove-range': question.ranges.splice(i,1); break;
 }
 touch();renderForm();renderPV();
}
