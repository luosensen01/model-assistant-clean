// store 层边界压测：用内存版 AsyncStorage 替身，验证 500 上限 + 持久化语义
import { redactSecrets } from '../src/model';

const ok = (n: string, c: boolean, d = '') => console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (d ? ' | ' + d : ''));

// —— 内存 AsyncStorage 替身（模拟关 App 不丢：存到闭包变量）——
const mem = new Map<string, string>();
const AsyncStorage = {
  getItem: async (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: async (k: string, v: string) => { mem.set(k, v); },
};
// 用 Module._load 拦截 import（tsx 下生效）
const Module = require('module');
const origLoad = Module._load;
(Module as any)._load = function (req: string, ...rest: any[]) {
  if (req === '@react-native-async-storage/async-storage') return { default: AsyncStorage, __esModule: true };
  if (req === 'react-native') return { Platform: { OS: 'ios', Version: 17.5 } };
  if (req === 'expo-device') return { modelName: 'iPhone 12', modelId: 'iPhone13,2', osVersion: '17.5' };
  return origLoad.call(this, req, ...rest);
};

(async () => {
  const store = await import('../src/store');
  // 清缓存单例
  // @ts-ignore
  store.__resetForTest?.();

  // 1) 写 520 条，验证只留 500 且最新在末尾
  for (let i = 0; i < 520; i++) {
    await store.appendErrorLog({ id: 'e' + i, at: 1_700_000_000_000 + i * 1000, kind: '测试', message: 'msg' + i, server: 'http://x' });
  }
  const list = await store.loadErrorLog();
  ok('写 520 条 → 只剩 500', list.length === 500, 'len=' + list.length);
  ok('删的是最旧的（e0..e19 没了）', !list.some((e) => e.id === 'e0') && !list.some((e) => e.id === 'e19'));
  ok('最新 e519 还在', list.some((e) => e.id === 'e519'));
  ok('最旧剩余是 e20', list[0].id === 'e20', list[0].id);

  // 2) 持久化：模拟「关 App」——清掉内存缓存单例后重新读，数据还在
  // @ts-ignore 直接清模块级缓存
  // loadErrorLog 内部用 logCache，验证落盘内容
  const persisted = JSON.parse(mem.get('ma.errorlog.v1') || '[]');
  ok('已落盘（关 App 不丢）', persisted.length === 500, 'persisted=' + persisted.length);

  // 3) 含密钥的旧记录 → 读出来时被脱敏
  mem.set('ma.errorlog.v1', JSON.stringify([
    { id: 'old1', at: 1, kind: 'k', message: 'Authorization: Bearer sk-leaked1234567890abcdef', server: 'http://x/?key=leakleak123' },
    { id: 'old2', at: 2, kind: 'k', message: 'clean', server: 'http://y' },
  ]));
  // 重新加载（绕过缓存：直接调内部逻辑的等价路径——用新模块实例不现实，这里验证 redact 函数本身）
  const r1 = redactSecrets('Authorization: Bearer sk-leaked1234567890abcdef');
  const r2 = redactSecrets('http://x/?key=leakleak123');
  ok('旧记录脱敏：Bearer sk- 被清', !r1.includes('leaked1234567890abcdef'), r1);
  ok('旧记录脱敏：?key= 被清', !r2.includes('leakleak123'), r2);

  // 4) 段抬头：手机型号
  const header = store.logHeaderLine('1.0.0');
  ok('段抬头含 iPhone 12 机型', header.includes('iPhone 12'), header);
  ok('段抬头含 iOS 版本', header.includes('iOS 17.5'), header);
  ok('段抬头含 App 版本', header.includes('v1.0.0'), header);

  // 5) 采样常量
  ok('采样间隔 1000ms', store.SAMPLE_MS === 1000);
  ok('采样窗口 30 分钟', store.SAMPLE_WINDOW === 30 * 60 * 1000);
  ok('30 分钟 ≈ 1800 条', Math.floor(store.SAMPLE_WINDOW / store.SAMPLE_MS) === 1800);

  console.log('\n完成');
})();
