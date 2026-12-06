// 第四轮：稳定性/安全 深挖验证（只验证，不改产品代码）
import { derive, sampleFrom, redactSecrets, metricsUrl, fmtNum, fmtGib } from '../src/model';

const ok = (n: string, c: boolean, d = '') => console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (d ? ' | ' + d : ''));
const throws = (fn: () => any) => { try { fn(); return false; } catch { return true; } };

console.log('--- A. 畸形 / 极端输入是否会让 derive 抛异常（崩屏） ---');
const cases: [string, any][] = [
  ['null', null],
  ['undefined', undefined],
  ['空对象', {}],
  ['engine 是字符串', { engine: 'oops' }],
  ['hardware 是数组', { hardware: [] }],
  ['gpus 是字符串', { hardware: { gpus: 'x' } }],
  ['gpus 元素为 null', { hardware: { gpus: [null, null] } }],
  ['requests 是对象', { requests: { a: 1 } }],
  ['requests 元素为 null', { requests: [null] }],
  ['decode_tok_s 是字符串', { requests: [{ id: 'a', decode_tok_s: 'abc' }] }],
  ['totals 是数字', { totals: 5 }],
  ['live 是字符串', { live: 'idle' }],
  ['conversation_cache 是数组', { conversation_cache: [] }],
  ['超大数', { requests: [{ id: 'a', decode_tok_s: 1e308, prompt_tokens: 1e308, reused: 1e308 }] }],
  ['NaN 值', { requests: [{ id: 'a', decode_tok_s: NaN }] }],
  ['负数显存', { hardware: { gpus: [{ mem_used: -1, mem_total: -1 }] } }],
];
let crash = 0;
for (const [name, input] of cases) {
  const bad = throws(() => derive(input as any));
  if (bad) { crash++; console.log('  ⚠ 抛异常: ' + name); }
}
ok('derive 对 16 种畸形输入全部不抛异常', crash === 0, '崩溃数=' + crash);

console.log('\n--- B. 关键假设：requests 元素为 null 时是否被 filter 前就取属性 ---');
try {
  const d = derive({ requests: [null, { id: 'b', decode_tok_s: 50 }] } as any);
  ok('含 null 的 requests 仍能算出 tokPerSec', d.tokPerSec === 50, 'tok=' + d.tokPerSec);
} catch (e) {
  ok('含 null 的 requests 仍能算出 tokPerSec', false, '抛异常: ' + (e as Error).message);
}

console.log('\n--- C. 脱敏是否真的不放过各种密钥形态 ---');
const key = '<YOUR_API_KEY>';
const samples = [
  'Authorization: Bearer ' + key,
  'http://x/metrics?key=' + key,
  'url?api_key=abc123&x=1',
  '?token=secret-token-value',
  '?pin=1234',
  'pre ' + key + ' post',
  'sk-short12chars',
];
let leak = 0;
for (const s of samples) {
  const out = redactSecrets(s, key);
  const bad = out.includes(key) || /sk-[A-Za-z0-9_\-]{8,}/.test(out) || /\?(key|api_key|apikey|token|pin)=[^&\s*]/.test(out);
  if (bad) { leak++; console.log('  ⚠ 仍泄: ' + s + '  =>  ' + out); }
}
ok('7 种密钥形态全部脱敏', leak === 0, '泄漏=' + leak);

console.log('\n--- D. 数字格式化边界 ---');
ok('fmtNum(NaN) = —', fmtNum(NaN) === '—');
ok('fmtNum(Infinity) = —', fmtNum(Infinity) === '—');
ok('fmtGib(undefined) = —', fmtGib(undefined) === '—');
ok('fmtNum(1e308,0) 不抛', (() => { try { fmtNum(1e308, 0); return true; } catch { return false; } })());

console.log('\n--- E. metricsUrl 各种地址 ---');
const urls: [string, string][] = [
  ['', 'http:///metrics'],
  ['<YOUR_SERVER_HOST>:8080', 'http://<YOUR_SERVER_HOST>:8080/metrics'],
  ['http://a/', 'http://a/metrics'],
  ['https://a///', 'https://a/metrics'],
];
let ubad = 0;
for (const [inp, exp] of urls) { const got = metricsUrl(inp); if (got !== exp) { ubad++; console.log('  ⚠ ' + JSON.stringify(inp) + ' => ' + got + ' 期望 ' + exp); } }
ok('地址拼接 4 例符合预期', ubad === 0, '偏差=' + ubad);

console.log('\n--- F. sampleFrom 采样是否产出 NaN 污染图表 ---');
const s1 = sampleFrom({ hardware: { gpus: [{}] } } as any, derive({} as any), Date.now());
const badNums = JSON.stringify(s1).match(/null|NaN/g);
console.log('  采样含 null 数:', (JSON.stringify(s1).match(/null/g) || []).length, ' | NaN:', (JSON.stringify(s1).match(/NaN/g) || []).length);
ok('采样结果不含 NaN', !JSON.stringify(s1).includes('NaN'));

console.log('\n--- G. 大数组性能（30分钟=1800采样，趋势页抽稀）---');
const big = Array.from({ length: 1800 }, (_, i) => ({ t: Date.now() - (1800 - i) * 1000, tokPerSec: 50 + (i % 60), liveTokPerSec: null, draftRate: 80, cacheRate: 95, gpuUtil: 30, temp: 55, memUsed: [33e9, 33e9] }));
const t0 = Date.now();
for (let r = 0; r < 100; r++) big.filter((s) => s.t >= Date.now() - 30 * 60 * 1000);
const cost = Date.now() - t0;
ok('1800点×100次窗口过滤 < 200ms', cost < 200, cost + 'ms');
