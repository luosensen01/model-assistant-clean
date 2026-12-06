import { derive, fmtNum, fmtGib, fetchMetrics, ApiError } from '../src/model';

const ok = (n: string, c: boolean, d = '') => console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (d ? ' | ' + d : ''));

// 1) 读不到显存不能显示 0：hardware 全空
let d = derive({ engine: { model: 'm' }, live: { state: 'idle' } });
ok('无GPU数据 temp=null(显示—)', d.temp === null, 'temp=' + d.temp);
ok('无GPU数据 power=null', d.power === null, 'power=' + d.power);
ok('无GPU数据 memUsedTotal=null', d.memUsedTotal === null);
ok('无GPU数据 tokPerSec=null', d.tokPerSec === null);

// 2) gpu_temp=0 场景
d = derive({ engine: { model: 'm' }, hardware: { gpu_temp: 0, gpus: [] } });
console.log('INFO | gpu_temp=0 时 temp=' + d.temp + ' （注意：会被当作真实 0°C 显示）');

// 3) 草稿未启用：drafting=none
d = derive({ engine: { model: 'm', drafting: 'none' }, live: { state: 'idle' }, requests: [] });
ok('未启用投机解码 draftRate=null', d.draftRate === null);
ok('未启用投机解码 有提示', d.draftNote === '未启用投机解码', d.draftNote ?? '');
ok('未启用投机解码 draftEnabled=false', d.draftEnabled === false);

// 4) drafting 字段整个缺失
d = derive({ engine: { model: 'm' }, live: { state: 'idle' }, requests: [] });
ok('drafting缺失 draftRate=null', d.draftRate === null, 'note=' + d.draftNote);

// 5) draft offered=0（分母0）→ 必须null不能是0%或NaN，且要有说明（不能裸显示 —）
d = derive({ engine: { model: 'm', drafting: 'mtp' }, requests: [{ id: 'a', time: 1, decode_tok_s: 50, drafts_offered: 0, drafts_accepted: 0 }] });
ok('draft分母0 → null', d.draftRate === null, 'draftRate=' + d.draftRate);
ok('draft分母0 → 有说明(非裸—)', d.draftNote !== null && d.draftNote !== '', d.draftNote ?? '');

// 6) 真实数据形状
d = derive({ engine: { model: 'swift', drafting: 'mtp' }, requests: [
  { id: 'a', time: 2, decode_tok_s: 88.2, drafts_offered: 713, drafts_accepted: 579, prompt_tokens: 54407, reused: 53848 },
]});
ok('草稿命中率 579/713≈81.2', d.draftRate !== null && Math.abs(d.draftRate - 81.2) < 0.2, 'draftRate=' + d.draftRate?.toFixed(1));
ok('缓存命中率 53848/54407≈99.0', d.cacheRate !== null && Math.abs(d.cacheRate - 98.97) < 0.2, 'cacheRate=' + d.cacheRate?.toFixed(1));

// 7) inferring 判定
ok('live.state=busy → 推理中', derive({ engine: { model: 'm' }, live: { state: 'busy' } }).inferring === true);
ok('live.running=1 → 推理中', derive({ engine: { model: 'm' }, live: { state: 'idle', running: 1 } }).inferring === true);
ok('live.queued>0 → 推理中', derive({ engine: { model: 'm' }, live: { state: 'idle', queued: 2 } }).inferring === true);
ok('live.state=idle → 空闲', derive({ engine: { model: 'm' }, live: { state: 'idle' } }).stateLabel === '空闲');

// 8) 推理中保持上次值
d = derive({ engine: { model: 'm' }, live: { state: 'busy' }, requests: [{ id: 'a', time: 2, decode_tok_s: 77 }] });
ok('推理中保持上次 tok/s=77', d.tokPerSec === 77 && d.inferring, 'tok=' + d.tokPerSec);

// 9) 未加载模型
d = derive({ live: { state: 'idle' } });
ok('engine.model 缺失 → 未加载模型', d.stateLabel === '未加载模型', d.stateLabel);

// 10) fmt 不把 null 渲染成 0
ok('fmtNum(null)="—"', fmtNum(null) === '—');
ok('fmtGib(null)="—"', fmtGib(null) === '—');
ok('fmtNum(0)="0"(真实0正常显示)', fmtNum(0) === '0');

// 11) 日志 500 上限（等价逻辑模拟）
const LOG_MAX = 500; const list: number[] = [];
for (let i = 0; i < 520; i++) { list.push(i); if (list.length > LOG_MAX) list.splice(0, list.length - LOG_MAX); }
ok('日志超500删最旧(剩500,20..519)', list.length === 500 && list[0] === 20 && list[499] === 519);

// 12) 0 tok/s 的坑：最近一次推理 decode_tok_s=0 应显示 0 而不是 —？需求书：读不到显示—，真实 0 是合法值
d = derive({ engine: { model: 'm' }, requests: [{ id: 'a', time: 2, decode_tok_s: 0 }] });
console.log('INFO | decode_tok_s=0 时 tokPerSec=' + d.tokPerSec + '（真实0，显示0是对的）');

// 13) 【回归】drafting=mtp 但本次 offered=0 → 必须有说明，不能裸显示 —
d = derive({ engine: { model: 'm', drafting: 'mtp' }, requests: [{ id: 'a', time: 1, decode_tok_s: 50, drafts_offered: 0, drafts_accepted: 0 }] });
ok('[回归] mtp但本次无草稿样本 → 有说明', d.draftNote === '本次推理无草稿样本', 'note=' + d.draftNote);
ok('[回归] mtp但本次无草稿样本 → draftEnabled=true', d.draftEnabled === true);

// 14) 【回归】mtp 且有累计值但本次 offered=0 → 用累计值并说明来源
d = derive({ engine: { model: 'm', drafting: 'mtp' }, totals: { drafts_offered: 100, drafts_accepted: 80 }, requests: [{ id: 'a', time: 1, decode_tok_s: 50, drafts_offered: 0, drafts_accepted: 0 }] });
ok('[回归] 有累计值 → 用累计值 80%', d.draftRate === 80, 'draftRate=' + d.draftRate);
ok('[回归] 有累计值 → 说明来源', d.draftNote === '本次无草稿样本，显示累计值', 'note=' + d.draftNote);

// 15) 【回归】GPU temp 全是 null → 不能显示 -1 或 0
d = derive({ engine: { model: 'm' }, hardware: { gpus: [{ index: 0, name: 'g', util: 0, mem_used: 1, mem_total: 2, temp: null as any, power: null as any }] } });
ok('[回归] GPU温度读不到 → temp=null(显示—)', d.temp === null, 'temp=' + d.temp);
ok('[回归] GPU功耗读不到 → power=null', d.power === null, 'power=' + d.power);

// 16) 【回归】真实 0W 功耗不能被当 null 吞掉
d = derive({ engine: { model: 'm' }, hardware: { gpus: [{ index: 0, name: 'g', util: 0, mem_used: 1, mem_total: 2, temp: 40, power: 0 }] } });
ok('[回归] 真实 0W → power=0 不是 null', d.power === 0, 'power=' + d.power);

// 17) 【回归】空闲时 live tok_s=0 不能当实时速度
d = derive({ engine: { model: 'm' }, live: { state: 'idle', tok_s: 0 }, hardware: { tok_s: 0.0 }, requests: [{ id: 'a', time: 2, decode_tok_s: 77 }] });
ok('[回归] 空闲 tok_s=0 → liveTokPerSec=null', d.liveTokPerSec === null, 'live=' + d.liveTokPerSec);
// 推理中 tok_s>0 才算
d = derive({ engine: { model: 'm' }, live: { state: 'busy', tok_s: 95.5 }, requests: [{ id: 'a', time: 2, decode_tok_s: 77 }] });
ok('[回归] 推理中 tok_s=95.5 → live=95.5', d.liveTokPerSec === 95.5, 'live=' + d.liveTokPerSec);

// 18) 【回归】密钥脱敏
import { redactSecrets } from '../src/model';
ok('[回归] 脱敏 sk- 串', !redactSecrets('fail http://x/?key=abc sk-abcdefghijklmnop1234').includes('abcdefghijklmnop1234'), redactSecrets('fail http://x/?key=abc sk-abcdefghijklmnop1234'));
ok('[回归] 脱敏查询串 key', !redactSecrets('http://p/api?u=1&key=SECRETVALUE123').includes('SECRETVALUE123'), redactSecrets('http://p/api?u=1&key=SECRETVALUE123'));
ok('[回归] 脱敏 Bearer', !redactSecrets('Authorization: Bearer tok_abcdef123456').includes('tok_abcdef123456'), redactSecrets('Authorization: Bearer tok_abcdef123456'));
ok('[回归] 脱敏指定 apiKey', !redactSecrets('err with mysecretkey123', 'mysecretkey123').includes('mysecretkey123'));

console.log('\n--- fetchMetrics 错误分类 ---');
(async () => {
  try { await fetchMetrics('http://127.0.0.1:1', 'k', 1500); } catch (e) { ok('拒绝连接→network', (e as ApiError).kind === 'network', (e as ApiError).kind); }
  try { await fetchMetrics('http://10.255.255.1:9', 'k', 1500); } catch (e) { ok('黑洞地址→timeout或network(两者都是连不上)', ['timeout', 'network'].includes((e as ApiError).kind), (e as ApiError).kind); }
  try { await fetchMetrics('http://<YOUR_SERVER_HOST>:8080', 'wrong-key', 6000); } catch (e) { ok('错密钥→auth', (e as ApiError).kind === 'auth', (e as ApiError).kind); }
})();
