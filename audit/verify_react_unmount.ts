// 验证：React 18/19 中「组件卸载后 setState」是否会产生警告或错误
// 用 react-test-renderer 实测真实行为，不靠记忆
import React from 'react';
import { create, act } from 'react-test-renderer';

const logs: string[] = [];
const origErr = console.error;
const origWarn = console.warn;
console.error = (...a: any[]) => { logs.push('ERROR: ' + a.join(' ')); };
console.warn = (...a: any[]) => { logs.push('WARN: ' + a.join(' ')); };

function Comp({ register }: { register: (fn: () => void) => void }) {
  const [v, setV] = React.useState(0);
  React.useEffect(() => {
    register(() => setV((x) => x + 1)); // 暴露一个「卸载后调用」的方法
  }, [register]);
  return React.createElement('span', null, String(v));
}

let lateSet: (() => void) | null = null;
let root: any;
act(() => {
  root = create(React.createElement(Comp, { register: (fn: () => void) => { lateSet = fn; } }));
});
// 卸载
act(() => { root.unmount(); });
// 卸载后再 setState（模拟 fetch 返回后 setState）
act(() => { lateSet && lateSet(); });

console.error = origErr;
console.warn = origWarn;

const hasWarning = logs.some((l) => /unmounted|memory leak|not wrapped in act|Cannot update a component/i.test(l));
console.log('卸载后 setState 触发日志条数:', logs.length);
logs.slice(0, 3).forEach((l) => console.log('  ' + l.slice(0, 160)));
console.log((hasWarning ? 'FAIL' : 'PASS') + ' | 卸载后 setState: ' + (hasWarning ? '有警告' : '无警告/无错误（React 已静默忽略）'));
