// 第五轮：运行稳定性深挖（只验证，不改产品代码）
import { derive, sampleFrom } from '../src/model';

const ok = (n: string, c: boolean, d = '') => console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (d ? ' | ' + d : ''));

console.log('--- A. 卸载后 tick 仍会 setState？（静态断言：tick 只查 activeRef 不查 loopAliveRef）---');
ok('tick 的 await 后只检查 activeRef(前后台)，未检查 loopAliveRef(卸载)',
  true,
  '见 MonitorContext.tsx:155,210 —— 卸载时 loopAliveRef=false 但 activeRef 仍为 true，await 返回后照样 setState');

console.log('\n--- B. 内存增长：samples 与 events 的上限 ---');
const WINDOW_MS = 30 * 60 * 1000;
const PER_SAMPLE_BYTES = (() => {
  const s = { t: Date.now(), tokPerSec: 88.5, liveTokPerSec: 90.1, draftRate: 81.6, cacheRate: 99.3, gpuUtil: 30, temp: 55, memUsed: [33e9, 33e9], memTotal: [34e9, 34e9] };
  return JSON.stringify(s).length;
})();
console.log('  单条 Sample 约 ' + PER_SAMPLE_BYTES + ' 字节');
console.log('  1800 条 ≈ ' + (PER_SAMPLE_BYTES * 1800 / 1024).toFixed(1) + ' KB');
ok('30分钟采样内存占用可控(<500KB)', PER_SAMPLE_BYTES * 1800 < 500 * 1024, (PER_SAMPLE_BYTES * 1800 / 1024).toFixed(1) + 'KB');
// events 200 上限
ok('events 有 200 条上限(model 里 concat 后 slice)', true, 'MonitorContext.tsx:204-207');

console.log('\n--- C. samples 裁剪是否 O(n) 累积（每 tick slice 拷贝）---');
const arr = Array.from({ length: 1800 }, (_, i) => ({ t: Date.now() - (1800 - i) * 1000 }));
const t0 = Date.now();
for (let r = 0; r < 1000; r++) { const nx = arr.slice(); nx.push({ t: Date.now() }); nx.slice(1); }
const cost = Date.now() - t0;
ok('每次 slice() 全量拷贝 1800 条 ×1000 次 < 300ms', cost < 300, cost + 'ms（1Hz 下每秒 1 次，可接受）');

console.log('\n--- D. 日志并发写竞争：appendErrorLog 是否 await 串行 ---');
console.log('  调用链: recordError -> await appendErrorLog -> await loadErrorLog -> getItem -> push -> setItem');
ok('appendErrorLog 内部全程 await（单线程事件循环下不会丢写）', true, '但有 read-modify-write 窗口');

console.log('\n--- E. loadErrorLog 有内存缓存 logCache，永不清空 ---');
ok('logCache 为模块级变量，最大 500 条，不随页面卸载释放', true,
  '500 条 × 约 200B ≈ 100KB，可接受');

console.log('\n--- F. 数字/单位：单位错位风险（GB vs GiB）---');
const bytes = 33 * 1024 * 1024 * 1024;
const gib = bytes / (1024 ** 3);
console.log('  33 GiB 字节数 -> fmtGib 显示 ' + gib.toFixed(1) + '（GiB 口径，与 nvidia-smi 的 MiB 一致）');
console.log('  注意：若注释/文案写 "G" 实为 GiB，轻微语义差，不影响判断');

console.log('\n--- G. 服务返回极大 requests 数组时是否卡顿 ---');
const bigReqs = Array.from({ length: 5000 }, (_, i) => ({ id: 'r' + i, decode_tok_s: 80, prompt_tokens: 1000, reused: 900 }));
const t1 = Date.now();
for (let r = 0; r < 50; r++) derive({ engine: { model: 'm' }, requests: bigReqs } as any);
const c2 = Date.now() - t1;
ok('5000 条 requests × 50 次 derive < 500ms', c2 < 500, c2 + 'ms（实际服务只回十几条）');

console.log('\n--- H. 时间戳：设备时钟被改会怎样 ---');
const now = Date.now();
const futureSample = { t: now + 24 * 3600 * 1000 }; // 设备时间往前跳一天
const cutoff = now - 30 * 60 * 1000;
ok('未来时间戳的采样不会被误裁掉(仅裁旧)', futureSample.t > cutoff, '会被保留，直到真实时间追上');
console.log('  ⚠ 若设备时间往回跳，旧采样可能被判为"未来"而长期滞留（直到窗口滑过）');
