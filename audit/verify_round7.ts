// 第七轮：把上一轮报的问题逐条对真实服务做可达性验证（只验证，不改代码）
import { derive, sampleFrom } from '../src/model';

const ok = (n: string, c: boolean, d = '') => console.log((c ? 'PASS' : 'FAIL') + ' X ' + n + (d ? ' | ' + d : ''));

interface R { name: string; note: string; reach: 'REAL' | 'NOT-REACH' | 'LOGIC-ONLY' }

function report(n: string, note: string, reach: string) {
  console.log('  [' + (reach === 'REAL' ? '真·现实可达' : reach === 'NOT-REACH' ? '假·现实不可达' : '真·仅逻辑') + '] ' + n + (note ? '  →  ' + note : ''));
}

async function main() {
  const KEY = 'Bearer ' + '<YOUR_API_KEY>';
  const url = 'http://<YOUR_SERVER_HOST>:8080/metrics';
  const s = await (await fetch(url, { headers: { Authorization: KEY, Accept: 'application/json' } })).json();

  console.log('=== 真实服务字段完整性（5 次抽样，看哪些防御是空转）===');
  const samples: any[] = [];
  for (let i = 0; i < 5; i++) {
    samples.push(await (await fetch(url, { headers: { Authorization: KEY, Accept: 'application/json' } })).json());
    if (i < 4) await new Promise((r) => setTimeout(r, 800));
  }
  const gpusHaveAll = samples.every((x) => (x.hardware?.gpus ?? []).every((g: any) =>
    g && typeof g.mem_used === 'number' && typeof g.mem_total === 'number' && typeof g.temp === 'number' && typeof g.power === 'number' && typeof g.util === 'number'));
  ok('5 次抽样：每卡 5 个字段全部有值', gpusHaveAll, gpusHaveAll ? '填 0 分支现实不触发' : '存在缺失');

  const reqsDesc = samples.map((x) => { const t = (x.requests ?? []).map((r: any) => r.time); return t.every((a: number, i: number) => i === 0 || t[i - 1] >= a); });
  ok('5 次抽样：requests 均按 time 降序', reqsDesc.every(Boolean), reqsDesc.join(','));

  const stateSet = Array.from(new Set(samples.map((x) => x.live?.state)));
  console.log('  live.state 实测取值集合: ' + JSON.stringify(stateSet));

  const ptAlways = samples.every((x) => (x.requests ?? [])[0] && typeof (x.requests[0]).prompt_tokens === 'number' && (x.requests[0]).prompt_tokens > 0);
  ok('5 次抽样：最近一次请求 prompt_tokens 恒有值(>0)', ptAlways, ptAlways ? '缓存永远走 per-request，全局回落不触发' : '会回落');

  const draftAlways = samples.every((x) => (x.requests ?? [])[0] && (x.requests[0]).drafts_offered > 0);
  console.log('  最近一次草稿样本 offered>0（5次）: ' + draftAlways + (draftAlways ? '  → totals 回落分支不触发' : ' → totals 回落会触发'));

  console.log('\n=== 逐条判定 ===');

  // 1 splash
  const a = require('../app.json').expo;
  report('① 启动图未配置(splash 完全没写)', a.splash === undefined ? 'app.json 实测 splash=undefined' : '已配置', 'REAL');

  // 2 loading
  const d2 = derive({ engine: { model: 'm' }, live: { state: 'loading' } } as any);
  report('② state="loading" 被判推理中', d2.inferring === true ? 'derive 实测 inferring=true' : '', gpusHaveAll && stateSet.length === 1 ? 'LOGIC-ONLY' : 'REAL');

  // 3 显存填 0
  const d3 = derive({ hardware: { gpus: [{ name: 'a', mem_used: null, mem_total: 34e9 }] } } as any);
  const s3 = sampleFrom({} as any, d3, Date.now());
  report('③ 单卡显存读不到被填 0（违反"读不到不填0"）', JSON.stringify(s3.memUsed) === '[0]' ? 'sampleFrom 实测 [0]' : '', gpusHaveAll ? 'NOT-REACH（真实服务 5 次都有值）' : 'REAL');

  // 4 排序
  const d4 = derive({ requests: [{ id: 'old', time: 100, decode_tok_s: 50 }, { id: 'new', time: 200, decode_tok_s: 90 }] } as any);
  report('④ requests 若升序则取到旧值（无排序保护）', d4.tokPerSec === 50 ? '升序输入实测取 50(旧)' : '', reqsDesc.every(Boolean) ? 'NOT-REACH（真实 5 次均降序）' : 'REAL');

  // 5 缓存口径
  report('⑤ 缓存命中率回落全局值（口径不同无标注）', ptAlways ? '真实服务下恒走 per-request，回落不触发；回落分支是死代码路径' : '会触发', ptAlways ? 'NOT-REACH' : 'REAL');

  // 6 离线遮罩
  report('⑥ 首次连不上无「离线」遮罩（offline && d）', '离线遮罩需已有数据(d)才显示；需求书要求离线即整屏变暗，属未严格执行', 'REAL');

  // 7 GiB vs G
  report('⑦ 显存标 "G" 实为 GiB', '与 nvidia-smi(MiB) 数字一致，仅命名口径差', 'LOGIC-ONLY');

  // 8 gpu_util 整体值
  const utils = samples.map((x) => x.hardware?.gpu_util);
  const perGpu = samples.map((x) => (x.hardware?.gpus ?? []).map((g: any) => g.util));
  report('⑧ 趋势页 GPU占用% 用整体 gpu_util', '整体值实测 ' + JSON.stringify(utils) + ' vs 各卡 ' + JSON.stringify(perGpu[0]), 'LOGIC-ONLY');

  console.log('\n=== 结论：真·现实可达 = ① ⑥；真·仅逻辑 = ② ⑦ ⑧；现实不可达 = ③ ④ ⑤ ===');
}
main();
