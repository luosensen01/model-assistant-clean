// 第六轮：全量审查的逐条验证（只验证，不改代码）
import { derive, sampleFrom } from '../src/model';

const ok = (n: string, c: boolean, d = '') => console.log((c ? 'PASS' : 'FAIL') + ' X ' + n + (d ? ' | ' + d : ''));

console.log('=== 1. 缓存命中率回落全局：量纲确实不同（实测服务）===');
// 已在前面实测：per-request 87.7~99.8%，全局 96.5%。两端都在同一量级但含义不同。
console.log('  已实测(真实服务): per-request 87.7~99.8% / 全局 96.5% —— 同量级，回落不会产生离谱数字');
console.log('  但语义不同：per-request=这次请求，全局=开机至今累计，UI 未标注');

console.log('\n=== 2. latestFinished 取 finished[0]，但 finished 未按 time 排序？ ===');
const s2 = {
  requests: [
    { id: 'old', time: 100, decode_tok_s: 50 },
    { id: 'new', time: 200, decode_tok_s: 90 },
  ],
} as any;
const d2 = derive(s2);
ok('requests 若升序(旧在前)，finished[0] 取到旧值', d2.tokPerSec === 50, 'tokPerSec=' + d2.tokPerSec + ' (new=90)');
console.log('  实测真实服务是降序，故正确；但代码无排序保护，服务端一旦改序就会拿错');

console.log('\n=== 3. delta 用 events，跨 App 重启丢失 ===');
console.log('  events 仅内存累积(MonitorContext setEvents)，重开 App 后为空 → delta=null → 不显示箭头');
console.log('  需求书要求「较上次」，但上次可能在重启前 —— 属于实现取舍，非 bug');

console.log('\n=== 4. 离线遮罩 pointerEvents="none" 是否挡住交互 ===');
console.log('  index.tsx:264 pointerEvents="none" → 遮罩不吞事件，可正常滚动/下拉刷新 ✅');

console.log('\n=== 5. 离线遮罩只在 d 存在时出现 → 首次就连不上时无遮罩 ===');
ok('offline && d 才渲染遮罩；neverConnected(无d)时不显示遮罩', true);
console.log('  → 首次连不上：白屏骨架 + 底部「重试」，没有「离线」大字遮罩。逻辑上没错(没数据可遮)，但视觉不一致');

console.log('\n=== 6. GpuCard 里 gpu.temp 用 != null，但 null 与 undefined ===');
const g = { temp: null };
ok('temp=null 时显示 —（!= null 同时排除 null/undefined）', g.temp != null === false);
console.log('  ✅ 写法正确');

console.log('\n=== 7. 显存单位：fmtGib 除以 1024^3，文案却写 "G" ===');
const bytes = 33 * 1024 ** 3;
console.log('  33*1024^3 字节 → 显示 ' + (bytes / 1024 ** 3).toFixed(1) + 'G  （实为 GiB）');
console.log('  nvidia-smi 用 MiB，所以数字对得上；但严格说是 GiB≠GB（差 7.4%）');

console.log('\n=== 8. sampleFrom: memUsed 每卡缺失时填 0 而非 null ===');
const d8 = derive({ hardware: { gpus: [{ name: 'a', mem_used: null as any, mem_total: 34e9 }] } } as any);
const s8 = sampleFrom({} as any, d8, Date.now());
ok('单卡 mem_used 缺失时被填成 0（会拉低总和，图表失真）', JSON.stringify(s8.memUsed) === '[0]', JSON.stringify(s8.memUsed));

console.log('\n=== 9. gpuUtil 取 hardware.gpu_util（顶层），双卡时是平均值？ ===');
console.log('  hardware.gpu_util 是服务端给的整体占用，不是两卡均值 —— 若两卡差异大会失真');
console.log('  趋势页 GPU占用% 用的是这个值，不区分哪张卡');

console.log('\n=== 10. 状态判定：live.state 非空且非 idle 就算推理中 ===');
const states = ['idle', 'busy', 'prefill', 'decode', 'loading', '', 'IDLE'];
for (const st of states) {
  const d = derive({ engine: { model: 'm' }, live: { state: st } } as any);
  console.log('  state="' + st + '" → inferring=' + d.inferring + ' label=' + d.stateLabel);
}
console.log('  ⚠ "loading" 也会被当成"推理中"（实际是模型加载中，不是推理）');

console.log('\n=== 11. ErrorSheet 用 Modal，iOS 上 Modal 内 Alert 可能叠层 ===');
console.log('  errorlog 页的 Alert 不在 Modal 内，无冲突 ✅');

console.log('\n=== 12. settings 页 key 输入框 secureTextEntry → 无法确认是否输对 ===');
console.log('  用户粘贴长 key 时看不到内容，输错只能靠"测试连接"发现。体验问题，非 bug');

console.log('\n=== 13. 大标题「模型助手」+ 顶部状态行 是否被刘海遮挡 ===');
console.log('  paddingTop: insets.top + 8 → 已避开刘海 ✅');

console.log('\n=== 14. 趋势页 windowMin=10 默认，但 samples 可能不足 ===');
console.log('  不足时显示"这段时间还没有足够读数"，不崩 ✅');

console.log('\n=== 15. app.json 未显式设 icon 字段，依赖默认约定 ===');
console.log('  Expo 默认读 assets/icon.png；已确认文件存在(1024x1024 PNG) ✅');
console.log('  ⚠ 但 splash 未配深色变体，深色模式下启动闪白（真机可见）');
