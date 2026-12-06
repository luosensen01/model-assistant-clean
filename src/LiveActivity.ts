// Live Activity（锁屏实况卡片）封装
// - iOS 开发构建：调用 react-native-live-activity-kit（ActivityKit 原生）
// - web / Android / 未装原生时：安全降级为 no-op，不报错不阻塞
// 卡片内容：token/s、推理状态；推理结束保留上次值

import { Platform } from 'react-native';

export interface LiveActivityPayload {
  title: string; // 大数字，如 "88 token/s"
  status: string; // "推理中" / "空闲" / "离线"
  subtitle?: string; // "swift-1.5-iq3_s"
  progress?: number; // 0-1
  tintHex?: string;
}

interface LAK {
  isSupported: boolean;
  areActivitiesEnabled: () => boolean;
  startLiveActivity: (o: any) => Promise<any>;
  updateLiveActivity: (o: any) => Promise<any>;
  endLiveActivity: (o?: any) => Promise<any>;
  endAllLiveActivities: (o?: any) => Promise<any>;
}

let lak: LAK | null = null;
let loadError: string | null = null;
let started = false;

function load(): LAK | null {
  if (lak || loadError) return lak;
  try {
    const mod = require('react-native-live-activity-kit') as LAK;
    lak = mod;
  } catch (e) {
    loadError = (e as Error).message || 'LiveActivityKit 不可用';
    lak = null;
  }
  return lak;
}

export function liveActivityAvailable(): boolean {
  if (Platform.OS !== 'ios') return false;
  const m = load();
  if (!m || !m.isSupported) return false;
  try {
    return m.areActivitiesEnabled();
  } catch {
    return false;
  }
}

export function liveActivityLoadError(): string | null {
  return loadError;
}

export async function pushLiveActivity(p: LiveActivityPayload): Promise<void> {
  const m = load();
  if (!m || !m.isSupported) return; // 非 iOS / 未装原生 → no-op
  try {
    const state = {
      title: p.title,
      status: p.status,
      subtitle: p.subtitle,
      progress: p.progress,
      imageName: 'cpu',
      tintColorHex: p.tintHex ?? '#0A84FF',
    };
    if (!started) {
      await m.startLiveActivity({
        attributes: { name: 'ModelMonitor' },
        state,
      });
      started = true;
    } else {
      await m.updateLiveActivity({ state });
    }
  } catch (e) {
    loadError = (e as Error).message || String(e);
    started = false;
  }
}

export async function stopLiveActivity(): Promise<void> {
  const m = load();
  if (!m || !started) return;
  try {
    // 不猜选项字段：无参调用即「按系统默认策略结束」
    await m.endLiveActivity();
  } catch {
    /* 忽略 */
  }
  started = false;
}

// App 启动时调用：清掉上次被强杀残留的冻结卡片（强杀时收尾代码来不及执行，
// 卡片由系统托管会留在灵动岛/锁屏上）。endAll 只结束「本 App」创建的活动。
export async function cleanupStaleActivities(): Promise<void> {
  const m = load();
  if (!m || !m.isSupported) return;
  try {
    await m.endAllLiveActivities();
  } catch {
    /* 忽略：清不掉就留给系统过期策略 */
  }
  started = false; // 残留旧卡已全部结束，下次 push 重新 start
}
