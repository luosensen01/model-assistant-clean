// 模型助手 · 本地存储与状态容器
// 1) 设置（服务器地址 + API key）：AsyncStorage 持久
// 2) 报错日志：只存手机本地，最多 500 条，超了删最旧，关 App 不丢
// 3) 采样读数：手机内存里 30 分钟滚动（1 秒 1 条 ≈1800 条），关 App 即丢

import AsyncStorage from '@react-native-async-storage/async-storage';
import { redactSecrets } from './model';

export interface ServerConfig {
  baseUrl: string;
  apiKey: string;
}

// 不内置任何服务器/密钥（IPA 分发后用户自己在设置页填，首次为「未配置」状态）
export const DEFAULT_CONFIG: ServerConfig = { baseUrl: '', apiKey: '' };

const CFG_KEY = 'ma.config.v1';

export async function loadConfig(): Promise<ServerConfig> {
  try {
    const raw = await AsyncStorage.getItem(CFG_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const p = JSON.parse(raw);
    return {
      baseUrl: typeof p.baseUrl === 'string' && p.baseUrl ? p.baseUrl : DEFAULT_CONFIG.baseUrl,
      apiKey: typeof p.apiKey === 'string' ? p.apiKey : DEFAULT_CONFIG.apiKey,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveConfig(c: ServerConfig): Promise<void> {
  await AsyncStorage.setItem(CFG_KEY, JSON.stringify(c));
}

// —— 报错日志 ——
export interface ErrorLogEntry {
  id: string;
  at: number; // 发生时间（手机本地）
  kind: string; // 错误类型：连不上电脑/监控服务没响应/数据格式不对/服务器拒绝密钥…
  message: string; // 原始报错文字
  server: string; // 当时连的服务器地址
}

const LOG_KEY = 'ma.errorlog.v1';
const LOG_MAX = 500;

let logCache: ErrorLogEntry[] | null = null;

export async function loadErrorLog(): Promise<ErrorLogEntry[]> {
  if (logCache) return logCache;
  try {
    const raw = await AsyncStorage.getItem(LOG_KEY);
    logCache = raw ? (JSON.parse(raw) as ErrorLogEntry[]) : [];
  } catch {
    logCache = [];
  }
  // 历史记录兜底脱敏：早期版本可能把含密钥的原文写进去了，读出来时清洗一遍并回写
  let dirty = false;
  logCache = logCache.map((e) => {
    const m = redactSecrets(e.message ?? '');
    const s = redactSecrets(e.server ?? '');
    if (m !== e.message || s !== e.server) { dirty = true; return { ...e, message: m, server: s }; }
    return e;
  });
  if (dirty) {
    try { await AsyncStorage.setItem(LOG_KEY, JSON.stringify(logCache)); } catch { /* 忽略 */ }
  }
  return logCache;
}

export async function appendErrorLog(e: ErrorLogEntry): Promise<ErrorLogEntry[]> {
  const list = await loadErrorLog();
  list.push(e);
  // 超过 500 条删最旧的（可能一次删多条）
  if (list.length > LOG_MAX) list.splice(0, list.length - LOG_MAX);
  logCache = list;
  try {
    await AsyncStorage.setItem(LOG_KEY, JSON.stringify(list));
  } catch {
    // 存储失败不影响主流程
  }
  return list;
}

// —— 最近走势持久缓存（推理结束事件）——
// 关 App 不丢；上限 100 条，超了删最旧
import type { InferenceEvent } from './model';

const EVENTS_KEY = 'ma.events.v1';
const EVENTS_MAX = 100;

let eventsCache: InferenceEvent[] | null = null;

export async function loadEvents(): Promise<InferenceEvent[]> {
  if (eventsCache) return eventsCache;
  try {
    const raw = await AsyncStorage.getItem(EVENTS_KEY);
    eventsCache = raw ? (JSON.parse(raw) as InferenceEvent[]) : [];
  } catch {
    eventsCache = [];
  }
  return eventsCache;
}

export async function appendEvent(e: InferenceEvent): Promise<InferenceEvent[]> {
  const list = await loadEvents();
  list.push(e);
  if (list.length > EVENTS_MAX) list.splice(0, list.length - EVENTS_MAX);
  eventsCache = list;
  try {
    await AsyncStorage.setItem(EVENTS_KEY, JSON.stringify(list));
  } catch {
    // 存储失败不影响主流程
  }
  return list;
}

export function makeLogId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// 每天段落抬头：App 版本 + 手机型号 + 系统版本（需求书：手机型号写在每天段落的抬头）
// iOS: modelName="iPhone 12" / modelId="iPhone13,2" / osVersion="17.5"
let cachedHeader = '';
export function deviceLabel(): string {
  if (cachedHeader) return cachedHeader;
  let label = '未知设备';
  try {
    const Platform = require('react-native').Platform;
    const Dev = require('expo-device');
    const name = Dev.modelName || Dev.productName || '';
    const id = Dev.modelId || '';
    const os = Dev.osVersion || (typeof Platform.Version === 'number' || typeof Platform.Version === 'string' ? String(Platform.Version) : '');
    const osName = Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS;
    const parts = [name, id && id !== name ? id : '', os ? `${osName} ${os}` : ''].filter(Boolean);
    label = parts.length ? parts.join(' · ') : `${osName} ${os}`.trim() || '未知设备';
  } catch {
    const Platform = require('react-native').Platform;
    label = Platform.OS === 'web' ? '网页预览' : Platform.OS;
  }
  cachedHeader = label;
  return label;
}

export function logHeaderLine(appVersion: string): string {
  return `模型助手 v${appVersion} · ${deviceLabel()}`;
}

// —— 采样环形缓冲 ——
export const SAMPLE_MS = 1000;
export const SAMPLE_WINDOW = 30 * 60 * 1000; // 30 分钟
