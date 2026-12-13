(function (root) {
 'use strict';
 const fallbackSentence = 'می‌خواهم با تلاش و امید، قدم بعدی را بردارم.';
 const clean = value => typeof value === 'string' ? value.trim() : '';
 const methods = config => config?.methods || { option: true, template: false, rule: false };

 function optionsFor(question) {
  if (question.kind !== 'scale') return (question.opts || []).map((option, i) => ({
   id: String(i), key: option.key || String(i), label: option.l, emoji: option.e,
   sub: option.s, sentence: option.sentence, tag: option.tag, phrase: option.phrase,
  }));
  return Array.from({ length: 5 }, (_, i) => {
   const value = i + 1;
   const range = (question.ranges || []).find(item => Number(item.min) <= value && Number(item.max) >= value);
   return { id: String(i), key: 'scale-' + value, label: String(value).replace(/[1-5]/g, n => '۰۱۲۳۴۵'[n]),
    emoji: '', sub: '', tag: range?.tag, phrase: range?.phrase };
  });
 }

 function conditionMatches(source, responses) {
  if (source.length > 500) throw new Error('condition');
  const lexer = /\s+|q[1-9]\d*|"(?:[^"\\\r\n]|\\["\\])*"|==|!=|&&|\|\||[!()]/gy;
  const tokens = [];
  while (lexer.lastIndex < source.length) {
   const token = lexer.exec(source);
   if (!token) throw new Error('condition');
   if (token[0].trim()) tokens.push(token[0]);
  }
  let at = 0;
  function take(value) {
   if (tokens[at] !== value) return false;
   at++;
   return true;
  }
  function unary() {
   if (take('!')) return !unary();
   if (take('(')) {
    const result = or();
    if (!take(')')) throw new Error('condition');
    return result;
   }
   const key = tokens[at++], op = tokens[at++], literal = tokens[at++];
   if (!/^q[1-9]\d*$/.test(key) || !['==', '!='].includes(op) || !literal?.startsWith('"')) throw new Error('condition');
   const index = Number(key.slice(1)) - 1;
   if (index >= responses.length) throw new Error('condition');
   const response = responses[index];
   const wanted = JSON.parse(literal);
   if (!response?.tag) return false;
   return op === '==' ? response.tag === wanted : response.tag !== wanted;
  }
  function and() {
   let result = unary();
   while (take('&&')) { const right = unary(); result = result && right; }
   return result;
  }
  function or() {
   let result = and();
   while (take('||')) { const right = and(); result = result || right; }
   return result;
  }
  const result = or();
  if (at !== tokens.length) throw new Error('condition');
  return result;
 }

 function generate({ questions, answers, config, fixed, questionKeys = [] }) {
  const warnings = [], matched = [], sentences = [];
  const on = methods(config);
  const responses = questions.map((question, i) => question.options.find(option => option.id === answers[i]));
  const tags = responses.map(option => clean(option?.tag));
  function add(raw, source, placeholders = false, output = sentences) {
   let invalid = false;
   const text = clean(raw).replace(/\{([^{}]*)\}/g, (_, key) => {
    const match = placeholders && /^q([1-9]\d*)\.(عبارت|برچسب)$/.exec(key.trim());
    const option = match && responses[Number(match[1]) - 1];
    const value = match && clean(option?.[match[2] === 'عبارت' ? 'phrase' : 'tag']);
    if (!value) invalid = true;
    return value || '';
   }).trim();
   if (!text && !invalid) return;
   if (invalid || /[{}]/.test(text)) { warnings.push({ source, reason: 'variable' }); return; }
   if ([...text].length > 140) { warnings.push({ source, reason: 'length' }); return; }
   if (!output.includes(text)) output.push(text);
  }
  if (on.rule) {
   for (const [i, rule] of (config.rules || []).entries()) {
    const source = 'rule:' + (i + 1);
    const basic = (rule.when || []).every(item => {
     const index = questionKeys.indexOf(item.question);
     return index >= 0 && !!responses[index] && (!item.option || responses[index].key === item.option);
    });
    let advanced = true;
    if (clean(rule.expression)) {
     try { advanced = conditionMatches(rule.expression, responses); }
     catch { advanced = false; warnings.push({ source, reason: 'condition' }); }
    }
    if (!basic || !advanced) continue;
    matched.push(i + 1);
    for (const line of String(rule.sentences || '').split(/\r?\n/)) add(line, source, true);
   }
   if (!matched.length) {
    for (const text of fixed || []) add(text, 'fixed');
    return { sentences: (sentences.length ? sentences : [fallbackSentence]).slice(0, 4), matched, warnings, tags, fallback: true };
   }
  }
  if (on.option) responses.forEach((option, i) => add(option?.sentence, 'option:' + (i + 1)));
  if (on.template) String(config.templates || '').split(/\r?\n/).forEach((line, i) => add(line, 'template:' + (i + 1), true));
  const fallback = !sentences.length;
  if (fallback) for (const text of fixed || []) add(text, 'fixed');
  return { sentences: (sentences.length ? sentences : [fallbackSentence]).slice(0, 4), matched, warnings, tags, fallback };
 }

 const api = { optionsFor, conditionMatches, generate, methods };
 if (typeof module !== 'undefined') module.exports = api;
 else root.PosterSentences = api;
})(globalThis);
