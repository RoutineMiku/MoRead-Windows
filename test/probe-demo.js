'use strict';
/**
 * 演示数据探针：不依赖任何用户备份 zip，用 test/demo-data.js 造一套全虚构书架，
 * 再把任意 JS 片段放进真实 Electron 应用里执行，打印 [shot-js-result]。
 *
 * 用法：node test/probe-demo.js <脚本文件>
 *       MOREAD_WIN=390x844 node test/probe-demo.js <脚本文件>   （模拟手机竖屏）
 *
 * 脚本文件里的代码会被包进 async IIFE，可以直接写 await，最后 return 一个值。
 */
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const SCRIPT = process.argv[2];
const PROFILE = path.join(ROOT, '.tmp-demo-probe', 'profile');
const SHOT = path.join(ROOT, '.tmp-demo-probe', 'shot.png');
const LOG = path.join(PROFILE, 'renderer.log');

if (!SCRIPT || !fs.existsSync(SCRIPT)) { console.error('缺少脚本文件'); process.exit(1); }
if (!fs.existsSync(ELECTRON)) { console.error('没有 electron（先 npm install）'); process.exit(1); }
const body = fs.readFileSync(SCRIPT, 'utf8');

/* 用数组拼接而不是模板字符串：脚本正文里本来就有 ${...} 和反引号，
   塞进模板字符串会被 Node 先插值一遍，注入到渲染进程时就成了坏代码。
   两种脚本写法都支持：语句式（末尾自己 return）与整体是一个 async IIFE 的表达式式。 */
const isExpr = /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*\(/.test(body);
const js = isExpr
  ? [
    '(async () => {',
    '  try {',
    '    return await (' + body + ');',
    "  } catch (e) { return { fatal: e.message, stack: (e.stack || '').split('\\n').slice(0, 6) }; }",
    '})()'
  ].join('\n')
  : [
    '(async () => {',
    '  try {',
    body,
    "  } catch (e) { return { fatal: e.message, stack: (e.stack || '').split('\\n').slice(0, 6) }; }",
    '})()'
  ].join('\n');

try { fs.rmSync(path.join(ROOT, '.tmp-demo-probe'), { recursive: true, force: true }); } catch (e) {}
fs.mkdirSync(PROFILE, { recursive: true });

const gen = spawnSync(process.execPath, [path.join(__dirname, 'demo-data.js'), PROFILE], { cwd: ROOT, stdio: 'inherit' });
if (gen.status !== 0) { console.error('演示数据生成失败'); process.exit(1); }

const env = Object.assign({}, process.env, { MOREAD_SHOT: SHOT, MOREAD_SHOT_JS: js });
delete env.ELECTRON_RUN_AS_NODE;

const p = spawn(ELECTRON, ['.', '--user-data-dir=' + PROFILE], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
let out = '', err = '';
p.stdout.on('data', d => { out += d.toString(); });
p.stderr.on('data', d => { err += d.toString(); });
p.on('exit', () => {
  const log = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '';
  const m = log.match(/\[shot-js-result\] ([\s\S]*?)(?=\n\[|\n?$)/);
  if (!m) {
    console.log('NO RESULT');
    console.log('--- main stdout ---\n' + out.slice(-800));
    console.log('--- main stderr ---\n' + err.slice(-1500));
    console.log('--- renderer.log tail ---\n' + log.split('\n').slice(-20).join('\n'));
    process.exit(2);
  }
  let r; try { r = JSON.parse(m[1]); } catch (e) { r = m[1]; }
  if (typeof r === 'string') { console.log(r); return; }
  console.log(JSON.stringify(r, null, 2));
  if (Array.isArray(r.checks)) {
    const bad = r.checks.filter(c => !c.pass);
    console.log(bad.length ? `\n${bad.length} 项未通过` : '\n全部通过');
    if (bad.length) process.exitCode = 1;
  }
});
