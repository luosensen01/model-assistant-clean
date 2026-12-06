// 第三轮 3 条问题验证：只验证，不改产品代码
import { metricsUrl } from '../src/model';

const ok = (n: string, c: boolean, d = '') => console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (d ? ' | ' + d : ''));

async function main() {
  // ===== 问题②：后台→前台轮询永久卡死（我上轮自己引入的坑）=====
  // 复现循环里的睡眠：await new Promise(r => timer = setTimeout(r, T))
  // 若在睡眠窗口内退后台，AppState 执行 clearTimeout(timer)
  // 断言：该 promise 永不 resolve → while 循环卡死 → loopingRef 永远 true → startLoop 早退
  await new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sleeping = new Promise<string>((r) => {
      timer = setTimeout(() => r('RESOLVED'), 40); // 模拟 1 秒睡眠，这里缩到 40ms
    });
    // 模拟退后台：清掉定时器
    clearTimeout(timer);
    const raced = Promise.race([
      sleeping,
      new Promise<string>((r) => setTimeout(() => r('STUCK(never settled)'), 120)),
    ]);
    raced.then((v) => {
      ok('后台clearTimeout会让睡眠promise永久挂起', v.startsWith('STUCK'), v);
      resolve();
    });
  });

  // 同理，若 sleep 已经 fire（在 tick() 里），clearTimeout 无害：对照
  await new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sleeping = new Promise<string>((r) => {
      timer = setTimeout(() => r('RESOLVED'), 10);
    });
    setTimeout(() => clearTimeout(timer), 50); // sleep 先 fire（50ms 后清已无意义）
    Promise.race([sleeping, new Promise<string>((r) => setTimeout(() => r('STUCK'), 120))]).then((v) => {
      ok('若定时器已触发则clearTimeout无害(对照组)', v === 'RESOLVED', v);
      resolve();
    });
  });

  // ===== R2-2 空地址 =====
  const u = metricsUrl('');
  ok('空地址拼出畸形URL http:///metrics', u === 'http:///metrics', 'metricsUrl(\'\')=' + u);

  // 关键复核：loadConfig 的兜底会不会掩盖空地址？（模拟其逻辑）
  const DEFAULT_BASE = 'http://<YOUR_SERVER_HOST>:8080';
  const p = { baseUrl: '' }; // 假设存成空
  const reloaded = typeof p.baseUrl === 'string' && p.baseUrl ? p.baseUrl : DEFAULT_BASE;
  console.log('INFO | 存成空后，下次冷启 loadConfig 兜底返回:', JSON.stringify(reloaded), '（=> 上次说“下次打开也是空的”不准确）');

  // ===== 问题①：报错卡每秒反复弹 =====
  // 模拟 recordError 的 setConn 是否被 60s 冷却门控：冷却只作用于 appendErrorLog，
  // setConn(lastError) 无条件执行 → 每次失败 tick 都重设
  let lastErrorShown = 0;
  const cooldownSeen: Record<string, number> = {};
  const now0 = Date.now();
  for (let i = 0; i < 5; i++) {
    // 每 1 秒失败一次，模拟连续 5 秒断连
    const kind = 'network';
    // 弹卡（总是）
    lastErrorShown++;
    // 写日志（60s 冷却）
    const cd = cooldownSeen[kind] ?? 0;
    if (now0 + i * 1000 - cd > 60000) cooldownSeen[kind] = now0 + i * 1000;
  }
  ok('5次断连弹卡5次(无冷却门控, 会反复弹)', lastErrorShown === 5, '弹卡次数=' + lastErrorShown);
  ok('5次断连只写1条日志(60s冷却生效)', Object.keys(cooldownSeen).length === 1, '日志条数=' + Object.keys(cooldownSeen).length);

  // ===== 问题③：2秒计时起点错位（逻辑断言）=====
  // 首页 connectStartRef 只在 neverConnected false->true 的 else 分支不重置
  // 场景：曾连上过(neverConnected=false 时重置过ref)，挂10分钟后换服务->derived=null->neverConnected=true
  const mount = 1_000_000;
  let refValue = mount; // 初始化 = 挂载时刻
  // 首次拿到数据（约 mount+2000），effect 走 !neverConnected 分支重置 ref
  refValue = mount + 2000;
  // App 正常跑 10 分钟，neverConnected 一直 false，ref 不再更新
  const afterIdle = refValue; // 仍是 10 分钟前的重置值
  const nowT = mount + 2000 + 10 * 60 * 1000; // 换服务的时刻
  const elapsed = nowT - afterIdle;
  ok('换服务瞬间 elapsed 远超2秒 -> “连接电脑中…”立即出现(计时起点是旧的)', elapsed > 2000, 'elapsed(ms)=' + elapsed);
}

main();
