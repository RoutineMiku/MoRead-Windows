/* 展示宽度三种模式 + 关书全屏回归（作为 MOREAD_SHOT_JS 执行）
 * 校验：舒适居中 / 宽幅 / 铺满三档的宽度与留白、铺满是否横向溢出、
 *       翻页模式下的边距、设置是否落盘、关书是否误触全屏。
 * 由 test/probe-demo.js 跑：node test/probe-demo.js test/width-check.js */
const t = window.__t;
if (!t) return 'NO_TEST_HOOK';
const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = s => document.querySelector(s);
const out = { win: [innerWidth, innerHeight], checks: [] };
const ok = (name, pass, detail) => out.checks.push({ name, pass: !!pass, detail: String(detail == null ? '' : detail) });

function measure() {
  const page = $('#r-page'), stage = $('#r-stage'), reader = $('#reader');
  if (!page || !stage) return null;
  const cs = getComputedStyle(page);
  const r = page.getBoundingClientRect(), sr = stage.getBoundingClientRect();
  return {
    width: reader.dataset.width,
    paged: reader.classList.contains('mode-paged'),
    w: Math.round(r.width),
    /* 用 clientWidth：滚动条那 10px 不该算成右边距 */
    stage: stage.clientWidth,
    padL: Math.round(parseFloat(cs.paddingLeft) || 0),
    padR: Math.round(parseFloat(cs.paddingRight) || 0),
    left: Math.round(r.left - sr.left),
    right: Math.round(sr.left + stage.clientWidth - r.right),
    hOver: Math.max(0, page.scrollWidth - page.clientWidth),
    docOver: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
  };
}
const clickWidth = async n => {
  for (let i = 0; i < n; i++) { $('#r-width').click(); await wait(450); }
};
const fs = () => innerWidth + 'x' + innerHeight;

await t.openReader('L1', 1);
await wait(700);
const S = t.state;

/* ---------- 1. 滚动 + 舒适（原有行为不能变） ---------- */
while (measure().width !== 'comfort') await clickWidth(1);
const comfort = measure();
/* 宽屏才有「窄栏 vs 铺满」的差别；手机本来就一屏宽，三档都贴着屏宽 */
const wideScreen = comfort.stage >= 1000;
ok('舒适：仍是居中窄栏',
  comfort.w <= comfort.stage && (!wideScreen || (comfort.w < comfort.stage * 0.95 && Math.abs(comfort.left - comfort.right) <= 12)),
  `${comfort.w}/${comfort.stage} 左${comfort.left} 右${comfort.right}${wideScreen ? '' : '（窄屏）'}`);

/* ---------- 2. 滚动 + 宽幅 ---------- */
await clickWidth(1);
const wide = measure();
ok('宽幅：比舒适更宽', wide.width === 'wide' && (wideScreen ? wide.w > comfort.w + 120 : wide.w >= comfort.w),
  `${comfort.w} → ${wide.w}`);
ok('宽幅：仍然居中', Math.abs(wide.left - wide.right) <= 12, `左${wide.left} 右${wide.right}`);

/* ---------- 3. 滚动 + 铺满 ---------- */
await clickWidth(1);
const fill = measure();
ok('铺满：正文占满阅读区', fill.width === 'fill' && fill.w >= fill.stage - 2,
  `${fill.w}/${fill.stage}`);
ok('铺满：只留最小边距', fill.padL >= 24 && fill.padR >= 24, `${fill.padL}/${fill.padR}`);
ok('铺满：没有横向溢出', fill.hOver <= 1 && fill.docOver <= 1,
  `page溢出${fill.hOver} 文档溢出${fill.docOver}`);
const rb = $('.rb-row');
ok('铺满：底栏跟着放宽', rb && rb.getBoundingClientRect().width > fill.stage * 0.9,
  rb ? Math.round(rb.getBoundingClientRect().width) + '/' + fill.stage : 'no .rb-row');

/* ---------- 4. 落盘（save 有 700ms 防抖，等它跑完再读） ---------- */
await wait(900);
const saved = await mo.state.get();
ok('宽度写入存档', saved && saved.settings && saved.settings.widthMode === 'fill',
  saved && saved.settings && saved.settings.widthMode);

/* ---------- 5. 关书不误触全屏（普通窗口） ---------- */
const beforeClose = fs();
const fullBefore = !!(await mo.win.isFull());
$('#r-close').click();
await wait(800);
const fullAfter = !!(await mo.win.isFull());
ok('普通窗口关书：不进全屏', !fullBefore && !fullAfter && !document.body.classList.contains('is-full'),
  `关书前${fullBefore} 关书后${fullAfter}`);
ok('普通窗口关书：窗口尺寸不变', fs() === beforeClose, `${beforeClose} → ${fs()}`);
ok('关书：回到书架', !$('#reader').classList.contains('open') && $('#view-shelf') && !$('#view-shelf').hidden,
  `open=${$('#reader').classList.contains('open')}`);

/* ---------- 6. 全屏下关书：仍然要退出全屏 ---------- */
await t.openReader('L1', 1);
await wait(600);
$('#r-full').click();
await wait(900);
const fullOn = !!(await mo.win.isFull());
ok('全屏按钮生效', fullOn && document.body.classList.contains('is-full'), `isFull=${fullOn}`);
$('#r-back').click();
await wait(900);
const fullExit = !!(await mo.win.isFull());
ok('全屏关书：退出全屏并复原尺寸', !fullExit && fs() === beforeClose, `isFull=${fullExit} ${beforeClose} → ${fs()}`);

/* ---------- 7. 翻页模式下的三档（先关书本双页，专测单页边距） ---------- */
await t.openReader('L1', 1);
await wait(600);
for (let i = 0; i < 3 && S.settings.spreadMode !== 'off'; i++) { $('#r-book').click(); await wait(250); }
$('#r-type').click();
await wait(300);
const pagedBtn = document.querySelector('#ts-mode button[data-v="paged"]');
ok('排版面板有宽度三档', !!document.querySelector('#ts-width button[data-v="fill"]'));
pagedBtn.click();
await wait(700);
document.querySelector('#ts-width button[data-v="comfort"]').click();
await wait(700);
const cPaged = measure();
ok('翻页+舒适：保持 58 字上限', cPaged.paged && cPaged.padL >= 24 && cPaged.w >= cPaged.stage - 2 &&
  (!wideScreen || cPaged.padL >= 40),
  `pad=${cPaged.padL}/${cPaged.padR} 页宽=${cPaged.w}/${cPaged.stage}`);
ok('翻页+舒适：一行约 58 字', Math.round((cPaged.w - cPaged.padL - cPaged.padR) / S.settings.fontSize) <= 62,
  Math.round((cPaged.w - cPaged.padL - cPaged.padR) / S.settings.fontSize) + ' 字/行');

document.querySelector('#ts-width button[data-v="fill"]').click();
await wait(700);
const fPaged = measure();
ok('翻页+铺满：边距收紧', fPaged.width === 'fill' && fPaged.padL <= cPaged.padL && fPaged.padL <= 26 &&
  (!wideScreen || fPaged.padL < cPaged.padL - 10),
  `${cPaged.padL} → ${fPaged.padL}`);
ok('翻页+铺满：不溢出书页', fPaged.w >= fPaged.stage - 2 && fPaged.hOver <= 1 && fPaged.docOver <= 1,
  `页宽${fPaged.w}/${fPaged.stage} 溢出${fPaged.hOver}`);

out.pass = out.checks.every(c => c.pass);
return out;
