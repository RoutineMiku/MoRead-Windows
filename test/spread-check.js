/* 书本双页模式 + 书源多页正文合并回归（作为 MOREAD_SHOT_JS 执行）
 * 由 test/probe-demo.js 跑：
 *   node test/probe-demo.js test/spread-check.js                  （横屏 1200x800）
 *   MOREAD_WIN=390x844 node test/probe-demo.js test/spread-check.js（竖屏手机）
 */
const t = window.__t;
if (!t) return 'NO_TEST_HOOK';
const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const out = { win: [innerWidth, innerHeight], checks: [] };
const ok = (name, pass, detail) => out.checks.push({ name, pass: !!pass, detail: String(detail == null ? '' : detail) });
const landscape = innerWidth >= 860 && innerWidth > innerHeight * 1.1;

/* ---------- A. 书源多页正文合并（不再只读第一页） ---------- */
const src = {
  ruleContent: {
    content: '#content',
    nextContentUrl: 'a.next@href',
    replace: []
  }
};
/* 三页字数接近（旧的 contentScore 指纹会误判重复），但段落内容完全不同 */
const pagesHtml = [
  '<html><head><title>第1章 开始</title></head><body><div id="content">' +
    '<p>第一页的正文内容甲乙丙丁戊己庚辛壬癸，这一段讲清晨的雾与远处的山，字句平缓，长度适中。</p>' +
    '<p>雾气慢慢散开，镇上的钟楼敲了三下，街边有人推着木车经过，车轮碾过石板发出沉闷的声响。</p>' +
    '</div><a class="next" href="/ch/1_2.html">下一页</a></body></html>',
  '<html><head><title>第1章 开始</title></head><body><div id="content">' +
    '<p>第二页的正文内容甲乙丙丁戊己庚辛壬癸，这一段讲午后的风与河边的苇，字句平缓，长度适中。</p>' +
    '<p>河水绕过长堤，几只白鹭停在浅滩上，远处传来船工拉纤的号子，声音被风吹得忽近忽远。</p>' +
    '</div><a class="next" href="/ch/1_3.html">下一页</a></body></html>',
  '<html><head><title>第1章 开始</title></head><body><div id="content">' +
    '<p>第三页的正文内容甲乙丙丁戊己庚辛壬癸，这一段讲傍晚的灯与归家的路，字句平缓，长度适中。</p>' +
    '<p>天色一点点暗下来，巷口亮起第一盏油灯，他合上书页，听见门外熟悉脚步声正慢慢靠近。</p>' +
    '</div></body></html>'
];
const pageNo = u => { const m = /_(\d+)\.html$/.exec(String(u)); return m ? +m[1] : 0; };
const mockFetch = async o => {
  const url = typeof o === 'string' ? o : o.url;
  return { ok: true, status: 200, url, text: pagesHtml[pageNo(url) - 1] || '' };
};
const merged = await Engine.getContent(mockFetch, src, '/ch/1_1.html');
const text = merged.paras.join('');
ok('书源三页全部合并', ['第一页', '第二页', '第三页'].every(k => text.includes(k)),
  `段数=${merged.paras.length} 命中=${['第一页','第二页','第三页'].filter(k=>text.includes(k)).join(',')} partial=${!!merged.partial}`);
ok('书源合并无重复页', !merged.partial && text.indexOf('第一页') === text.lastIndexOf('第一页'));

/* 只有「下一页」链接、没有 nextContentUrl 规则的站也能翻 */
const guessSrc = { ruleContent: { content: '#content', nextContentUrl: '' } };
const guessed = await Engine.getContent(mockFetch, guessSrc, '/ch/1_1.html');
ok('无规则时按「下一页」链接续抓', guessed.paras.join('').includes('第三页'),
  `段数=${guessed.paras.length}`);

/* 后续页抓取失败时标记 partial，不能当完整章节缓存 */
const failFetch = async o => {
  const url = typeof o === 'string' ? o : o.url;
  return url.endsWith('1_2.html')
    ? { ok: true, status: 200, url, text: '<html><body>502 Bad Gateway</body></html>' }
    : mockFetch(o);
};
const partial = await Engine.getContent(failFetch, src, '/ch/1_1.html');
ok('后续页失败标记 partial', partial.partial === true && !partial.paras.join('').includes('第三页'),
  `partial=${partial.partial} 段数=${partial.paras.length}`);

/* ---------- B. 书本双页模式 ---------- */
const S = t.state;
S.settings.pageMode = 'paged';
S.settings.spreadMode = 'auto';
await t.openReader('L1', 1);
await wait(700);
/* 演示书第一章只有 8 段，双页只需 2 叶，不适合验证跨页翻页；
   注入一份长章节正文（不改存档），触发重排得到多跨页 */
t.reader.paras = Array.from({ length: 120 }, (_, i) =>
  `第${i + 1}段：清晨的雾沿着河岸慢慢散开，镇上的钟楼敲了三下，有人推着木车经过石板路，车轮声由远及近又渐渐远去，书页在风里轻轻翻动。`);
t.reader.chars = t.reader.paras.reduce((n, p) => n + p.length, 0);
t.reader.page = 0;
window.dispatchEvent(new Event('resize'));
await wait(500);
const reader = $('#reader');
const stage = $('#r-stage');
const page = $('#r-page');
const leaves = () => $$('#r-page .leaf');
const bookOn = reader.classList.contains('mode-book');
ok('横屏且足够宽时自动开启书本模式', landscape ? bookOn : !bookOn,
  `win=${innerWidth}x${innerHeight} mode-book=${bookOn} spread=${reader.dataset.spread}`);
ok('分页结果多于两叶（不会一页跳章）', t.reader.pages.length >= 3,
  `R.pages=${t.reader.pages.length} 段数=${t.reader.paras.length}`);

if (landscape && bookOn) {
  const ls = leaves();
  const lr = ls.map(el => el.getBoundingClientRect());
  ok('渲染左右两叶', ls.length === 2, `leaf=${ls.length}`);
  ok('两叶填满阅读区并左右均分',
    Math.abs(lr[0].width - lr[1].width) <= 2 &&
    Math.abs(lr[1].right - stage.getBoundingClientRect().right) <= 2 &&
    Math.abs(lr[0].left - stage.getBoundingClientRect().left) <= 2,
    `左${Math.round(lr[0].width)} 右${Math.round(lr[1].width)} 舞台${stage.clientWidth}`);
  ok('两叶都有正文且无横向/纵向溢出',
    ls.every(el => el.querySelector('.body') && el.querySelector('.body p')) &&
    ls.every(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1),
    ls.map(el => `${el.scrollWidth}/${el.clientWidth},${el.scrollHeight}/${el.clientHeight}`).join(' | '));
  ok('页码显示双叶范围', /1-2\/\d+ 页/.test($('#r-pagenum').textContent), $('#r-pagenum').textContent);

  const beforePage = t.reader.page;
  $('#r-next').click();
  await wait(350);
  ok('下一跨页一次前进两叶', t.reader.page === beforePage + 2 && /3-4\/\d+ 页/.test($('#r-pagenum').textContent),
    `${beforePage} → ${t.reader.page} / ${$('#r-pagenum').textContent}`);
  $('#r-prev').click();
  await wait(350);
  ok('上一跨页一次退回两叶', t.reader.page === beforePage, `page=${t.reader.page}`);

  /* 点击右半屏下一跨页、左半屏上一跨页 */
  const sr = stage.getBoundingClientRect();
  stage.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: sr.left + sr.width * 0.8, clientY: sr.top + sr.height / 2 }));
  await wait(350);
  ok('点右叶翻到下一跨页', t.reader.page === beforePage + 2, `page=${t.reader.page}`);
  stage.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: sr.left + sr.width * 0.2, clientY: sr.top + sr.height / 2 }));
  await wait(350);
  ok('点左叶翻到上一跨页', t.reader.page === beforePage, `page=${t.reader.page}`);

  /* 顶栏 / 设置页 / 排版面板都能切书本模式：自动 → 双页 → 关闭 → 自动 */
  $('#r-book').click();
  await wait(450);
  ok('顶栏按钮切「双页」', S.settings.spreadMode === 'on' && reader.classList.contains('mode-book'),
    `spread=${S.settings.spreadMode} mode-book=${reader.classList.contains('mode-book')}`);
  $('#r-book').click();
  await wait(450);
  ok('顶栏按钮可关闭书本模式', S.settings.spreadMode === 'off' && !reader.classList.contains('mode-book') && leaves().length === 0,
    `spread=${S.settings.spreadMode} mode-book=${reader.classList.contains('mode-book')}`);
  $('#r-book').click();
  await wait(600);
  ok('顶栏按钮可恢复自动书本模式', S.settings.spreadMode === 'auto' && reader.classList.contains('mode-book') && leaves().length === 2,
    `spread=${S.settings.spreadMode}`);
  $('#r-type').click();
  await wait(250);
  ok('排版面板有书本模式选项', !!$('#ts-spread button[data-v="off"]'));
  $('#modal').click();
  await wait(200);

  /* 翻到最后一跨页：末叶有「本章完」，不出现空白双叶 */
  t.reader.page = t.reader.pages.length - 2;
  window.dispatchEvent(new Event('resize'));
  await wait(450);
  const lastLeaves = leaves();
  ok('最后一跨页显示「本章完」', !!page.querySelector('.end') &&
    lastLeaves.some(el => !el.classList.contains('blank')),
    `page=${t.reader.page}/${t.reader.pages.length} end=${!!page.querySelector('.end')}`);
  ok('跨页页码与进度一致', $('#r-pagenum').textContent.includes(`${t.reader.pages.length}`), $('#r-pagenum').textContent);
} else if (!landscape) {
  ok('竖屏手机不启用自动书本模式', leaves().length === 0 && !bookOn, `mode-book=${bookOn}`);
  ok('竖屏手机仍是单页翻页', t.reader.pages.length >= 3 && /1\/\d+ 页/.test($('#r-pagenum').textContent),
    $('#r-pagenum').textContent);
}

/* ---------- C. 存档落盘 ---------- */
await wait(900);
const saved = await mo.state.get();
ok('书本模式写入存档', saved && saved.settings && typeof saved.settings.spreadMode === 'string',
  saved && saved.settings && saved.settings.spreadMode);

out.pass = out.checks.every(c => c.pass);
return out;
