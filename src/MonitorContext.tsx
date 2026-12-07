// 模型助手 · 全局监控状态
// 轮询 /metrics（前台每 1 秒；退后台暂停，回前台自动恢复）
// 维护：最新快照/派生指标、连接状态点、最后更新时间、30 分钟采样、推理结束走势点、错误弹卡与日志

import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import Constants from 'expo-constants';
import {
  MetricsSnapshot,
  Derived,
  Sample,
  InferenceEvent,
  derive,
  sampleFrom,
  fetchMetrics,
  ApiError,
  redactSecrets,
} from './model';
import {
  ServerConfig,
  loadConfig,
  saveConfig,
  appendEvent,
  loadEvents,
  appendErrorLog,
  ErrorLogEntry,
  makeLogId,
  SAMPLE_MS,
  SAMPLE_WINDOW,
} from './store';
import { pushLiveActivity, stopLiveActivity, cleanupStaleActivities } from './LiveActivity';

export interface ConnState {
  status: 'unknown' | 'connecting' | 'online' | 'offline';
  lastOkAt: number | null; // 最后成功拉取时间
  lastError: UIMessage | null; // 当前底部弹卡
}

export interface UIMessage {
  id: string;
  title: string; // 哪里出问题：连不上模型服务 / 监控服务没响应 / 数据格式不对…
  detail?: string; // 原始报错
  at: number;
  server: string;
  kind: string;
}

interface MonitorCtx {
  config: ServerConfig;
  setConfig: (c: ServerConfig) => Promise<void>;
  snapshot: MetricsSnapshot | null;
  derived: Derived | null;
  conn: ConnState;
  samples: Sample[];
  events: InferenceEvent[];
  manualRefresh: () => void;
  testConnection: () => Promise<{ ok: boolean; msg: string }>;
  dismissError: () => void;
  retryError: () => void;
  appVersion: string;
}

const Ctx = createContext<MonitorCtx | null>(null);
export function useMonitor(): MonitorCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useMonitor must be inside MonitorProvider');
  return v;
}

const IS_WEB = Platform.OS === 'web';

export function MonitorProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfigState] = useState<ServerConfig>({ baseUrl: '', apiKey: '' });
  const [snapshot, setSnapshot] = useState<MetricsSnapshot | null>(null);
  const [derived, setDerived] = useState<Derived | null>(null);
  const [conn, setConn] = useState<ConnState>({ status: 'connecting', lastOkAt: null, lastError: null });
  const [samples, setSamples] = useState<Sample[]>([]);
  const [events, setEvents] = useState<InferenceEvent[]>([]);

  const cfgRef = useRef<ServerConfig>({ baseUrl: '', apiKey: '' });
  const firstOkRef = useRef(false);
  const lastReqIdRef = useRef<string>(''); // 最近一次已完成推理 id，用于检测「推理结束」
  const errCooldownRef = useRef<Record<string, number>>({}); // 同类错误 60s 内只记一条
  const laThrottleRef = useRef(0); // Live Activity 推送节流（5 秒）
  const activeRef = useRef(true); // 前台才轮询
  const busyRef = useRef(false);
  const loopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectStartRef = useRef<number>(Date.now()); // 本轮连接开始时刻（用于 2 秒「连接中」阈值）

  const appVersion = (Constants.expoConfig?.version ?? '1.0.0') as string;

  // 启动：读本地设置；并清掉上次强杀残留的灵动岛冻结卡片；载入持久化的历史走势
  useEffect(() => {
    cleanupStaleActivities();
    loadConfig().then((c) => {
      cfgRef.current = c;
      setConfigState(c);
    });
    loadEvents().then((list) => {
      if (list.length) setEvents(list);
    });
  }, []);

  const recordError = useCallback(async (e: ApiError | Error, server: string) => {
    const kind = (e as ApiError).kind ?? 'unknown';
    // 一行说明「哪里出问题」（需求书例：连不上电脑 / 监控服务没响应 / 数据格式不对）
    const titleMap: Record<string, string> = {
      network: '连不上电脑',
      timeout: '监控服务没响应',
      auth: '密钥被拒绝',
      http: '监控服务返回异常',
      format: '数据格式不对',
      unknown: '出错了',
    };
    // 需求书：电脑端没开服务时提示「电脑上监控服务没在跑」（连接被拒即此情形）
    const hintMap: Record<string, string> = {
      network: '电脑上监控服务没在跑，或地址不对',
      timeout: '服务在跑但没响应，可能正忙或网络不稳',
      auth: '请检查设置页的 API key',
      http: '服务返回了异常状态码',
      format: '服务返回的不是预期 JSON',
    };
    const now = Date.now();
    const cd = errCooldownRef.current[kind] ?? 0;
    const isErr = (e as ApiError).kind !== undefined;
    // 原始报错文字：只取底层 detail（不含我们自己的中文说明，避免与提示重复），脱敏后再用
    const rawOnly = (e as ApiError).detail ? String((e as ApiError).detail) : '';
    const rawDetail = redactSecrets(rawOnly, cfgRef.current.apiKey);
    // 更新弹卡：同一次断连期间只弹一次（已有卡就不覆盖，避免被关掉后每秒再弹）
    const msg: UIMessage = {
      id: makeLogId(),
      title: titleMap[kind] ?? '出错了',
      detail: (hintMap[kind] ? hintMap[kind] + (rawDetail ? ' · ' + rawDetail : '') : rawDetail) || undefined,
      at: now,
      server,
      kind,
    };
    setConn((c) => (c.lastError ? c : { ...c, lastError: msg }));
    // 写日志：同类 60s 冷却，避免每秒刷日志
    if (isErr && now - cd > 60000) {
      errCooldownRef.current[kind] = now;
      const entry: ErrorLogEntry = {
        id: msg.id,
        at: now,
        kind: msg.title,
        message: msg.detail ?? '',
        server,
      };
      await appendErrorLog(entry);
    }
  }, []);

  const tick = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const c = cfgRef.current;
    // 未配置服务器（用户还没在设置页填地址）：不发请求，状态置「未配置」
    if (!c.baseUrl) {
      setConn({ status: 'unknown', lastOkAt: null, lastError: null });
      busyRef.current = false;
      return;
    }
    try {
      // 网页预览走 Metro 代理（服务器无 CORS 头）；真机直连
      const proxy = IS_WEB ? '/api/metrics-proxy' : undefined;
      const snap = await fetchMetrics(c.baseUrl, c.apiKey, 4000, proxy);
      if (!activeRef.current) { busyRef.current = false; return; }
      const d = derive(snap);
      setSnapshot(snap);
      setDerived(d);
      const now = Date.now();
      firstOkRef.current = true;
      setConn((prev) => ({ ...prev, status: 'online', lastOkAt: now, lastError: null }));

      // 锁屏实况（iOS）：最多每 5 秒推一次，非 iOS 自动 no-op
      const now2 = Date.now();
      if (Platform.OS === 'ios' && now2 - laThrottleRef.current > 5000) {
        laThrottleRef.current = now2;
        const tok = d.tokPerSec;
        pushLiveActivity({
          title: tok !== null ? `${Math.round(tok)} token/s` : '—',
          status: d.inferring ? '推理中' : d.stateLabel,
          subtitle: d.model ?? undefined,
          tintHex: d.inferring ? '#FF9F0A' : '#0A84FF',
        });
      }

      // 采样：每 tick 一条，30 分钟滚动
      setSamples((prev) => {
        const next = prev.length ? prev.slice() : [];
        next.push(sampleFrom(snap, d, now));
        const cutoff = now - SAMPLE_WINDOW;
        let start = 0;
        while (start < next.length && next[start].t < cutoff) start++;
        return start ? next.slice(start) : next;
      });

      // 推理结束检测：最近一个已完成请求 id 变化 → 追加走势点
      const reqs = Array.isArray(snap.requests) ? snap.requests : [];
      const latest = reqs.find((r) => typeof r.decode_tok_s === 'number' && r.decode_tok_s !== null);
      if (latest && latest.id !== lastReqIdRef.current) {
        lastReqIdRef.current = latest.id;
        const ev: InferenceEvent = {
          t: now,
          tokPerSec: typeof latest.decode_tok_s === 'number' ? latest.decode_tok_s : null,
          draftRate:
            latest.drafts_offered && latest.drafts_offered > 0 && typeof latest.drafts_accepted === 'number'
              ? (latest.drafts_accepted / latest.drafts_offered) * 100
              : null,
          cacheRate:
            latest.prompt_tokens && latest.prompt_tokens > 0 && typeof latest.reused === 'number'
              ? (latest.reused / latest.prompt_tokens) * 100
              : null,
          outputTokens: typeof latest.output_tokens === 'number' ? latest.output_tokens : null,
        };
        setEvents((prev) => {
          const next = prev.concat(ev);
          const trimmed = next.length > 200 ? next.slice(next.length - 200) : next;
          appendEvent(ev); // 持久缓存（上限 100 条，关 App 不丢）
          return trimmed;
        });
      }
    } catch (e) {
      if (!activeRef.current) { busyRef.current = false; return; }
      // 首次连接：前 2 秒保持「连接中」骨架（需求书：超 2 秒才显示「连接电脑中…」）；之后进「离线」
      const firstConnectElapsed = Date.now() - connectStartRef.current;
      const nextStatus: ConnState['status'] = !firstOkRef.current && firstConnectElapsed < 2000 ? 'connecting' : 'offline';
      setConn((prev) => ({ ...prev, status: nextStatus }));
      await recordError(e as ApiError, cfgRef.current.baseUrl);
    } finally {
      busyRef.current = false;
    }
  }, [recordError]);

  // 轮询循环：前台每 1 秒一次；退后台停表，回前台重启。
  // 用「循环是否在跑」的标志保证任何时刻只有一条循环链，避免回前台后断链或双链。
  const loopingRef = useRef(false);
  const loopAliveRef = useRef(true);

  const startLoop = useCallback(() => {
    if (loopingRef.current) return; // 已有循环在跑
    loopingRef.current = true;
    const loop = async () => {
      while (loopAliveRef.current && activeRef.current) {
        await tick();
        if (!loopAliveRef.current || !activeRef.current) break;
        await new Promise<void>((r) => {
          loopTimerRef.current = setTimeout(r, SAMPLE_MS);
        });
      }
      loopingRef.current = false;
    };
    loop();
  }, [tick]);

  // 启动：读本地设置后开始轮询
  useEffect(() => {
    loopAliveRef.current = true;
    (async () => {
      const c = await loadConfig();
      cfgRef.current = c;
      setConfigState(c);
      startLoop();
    })();
    return () => {
      loopAliveRef.current = false;
      if (loopTimerRef.current) clearTimeout(loopTimerRef.current);
      loopingRef.current = false;
      // 组件卸载（App 关闭/热重载）时结束锁屏实况卡，避免卡片残留不消失。
      // 注意：不在此监听「退后台」——需求要求退后台后锁屏仍能看到，故只有卸载才收尾。
      stopLiveActivity();
    };
  }, [startLoop]);

  // 后台专用轮询：进后台后主循环停表，但锁屏实况（灵动岛）还要反映推理状态。
  // iOS 允许 App 在后台存活一段时间（锁屏状态下更久），这段时间每 5 秒拉一次
  // 指标刷新灵动岛；App 被系统挂起后自然停更，回前台立即全速恢复。
  const bgLoopRef = useRef(false);
  const startBgLoop = useCallback(() => {
    if (bgLoopRef.current) return;
    bgLoopRef.current = true;
    const loop = async () => {
      while (loopAliveRef.current && !activeRef.current) {
        try {
          const c = cfgRef.current;
          if (!c.baseUrl) break; // 未配置：后台也不发请求
          const snap = await fetchMetrics(c.baseUrl, c.apiKey, 4000);
          if (activeRef.current || !loopAliveRef.current) break;
          const d = derive(snap);
          const tok = d.tokPerSec;
          await pushLiveActivity({
            title: tok !== null ? `${Math.round(tok)} token/s` : '—',
            status: d.inferring ? '推理中' : d.stateLabel,
            subtitle: d.model ?? undefined,
            tintHex: d.inferring ? '#FF9F0A' : '#0A84FF',
          });
        } catch {
          /* 后台拉取失败静默，等下一轮 */
        }
        if (!loopAliveRef.current || activeRef.current) break;
        await new Promise<void>((r) => setTimeout(r, 5000));
      }
      bgLoopRef.current = false;
    };
    loop();
  }, []);

  // 前后台切换：退后台暂停前台刷新、启动后台灵动岛刷新；回前台自动恢复（重启循环链）
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s: AppStateStatus) => {
      if (s === 'active') {
        activeRef.current = true;
        // 回前台：若卡片已被系统回收或用户手动滑掉，endAll 清理后下一轮 push 重开新卡。
        // 卡片健在时清理也安全：endAll 只是结束本 App 的旧卡，1 秒内新卡即重建。
        if (Platform.OS === 'ios') cleanupStaleActivities();
        startLoop();
      } else {
        // 只置标志，绝不 clearTimeout：睡眠中的 setTimeout 若被 clear，其 await 的
        // promise 永不 settle，while 循环会永久卡死、loopingRef 永远 true、回前台 startLoop 早退。
        // 让当前这轮 ≤1s 的睡眠自然跑完，循环在下一句 while 检查到 activeRef=false 自行退出。
        activeRef.current = false;
        if (Platform.OS === 'ios') startBgLoop();
      }
    });
    return () => sub.remove();
  }, [startLoop, startBgLoop]);

  const setConfig = useCallback(async (c: ServerConfig) => {
    cfgRef.current = c;
    setConfigState(c);
    firstOkRef.current = false;
    lastReqIdRef.current = ''; // 换服务器后重新学习「最近一次推理」，避免把旧服务器的请求当新事件
    connectStartRef.current = Date.now();
    setSnapshot(null); // 清掉上一台服务器的残留读数，避免「假的正常」
    setDerived(null);
    setConn((prev) => ({ ...prev, status: 'connecting', lastOkAt: null, lastError: null }));
    await saveConfig(c);
    tick();
  }, [tick]);

  const testConnection = useCallback(async () => {
    const c = cfgRef.current;
    if (!c.baseUrl) return { ok: false, msg: '请先填写服务器地址' };
    try {
      const proxy = IS_WEB ? '/api/metrics-proxy' : undefined;
      const snap = await fetchMetrics(c.baseUrl, c.apiKey, 6000, proxy);
      const host = c.baseUrl.replace(/^https?:\/\//i, '').split(':')[0];
      const model = snap.engine?.model ?? '';
      // 测试成功 = 服务确实可达：同步连接状态为在线，并立即给首页喂数据（不等下一秒轮询）
      firstOkRef.current = true;
      setSnapshot(snap);
      setDerived(derive(snap));
      setConn((prev) => ({ ...prev, status: 'online', lastOkAt: Date.now(), lastError: null }));
      return { ok: true, msg: `已连接 ${host}${model ? ' · ' + model : ''}` };
    } catch (e) {
      const err = e as ApiError;
      // 测试失败也同步状态（离线）并记录，避免「按钮说失败、状态点却还是绿的」
      setConn((prev) => ({ ...prev, status: 'offline' }));
      await recordError(err, c.baseUrl);
      return { ok: false, msg: err.message || '连不上模型服务' };
    }
  }, [recordError]);

  const manualRefresh = useCallback(() => {
    tick();
  }, [tick]);

  const dismissError = useCallback(() => {
    setConn((c) => ({ ...c, lastError: null }));
  }, []);

  const retryError = useCallback(() => {
    setConn((c) => ({ ...c, lastError: null }));
    tick();
  }, [tick]);

  const value = useMemo(
    () => ({ config, setConfig, snapshot, derived, conn, samples, events, manualRefresh, testConnection, dismissError, retryError, appVersion }),
    [config, setConfig, snapshot, derived, conn, samples, events, manualRefresh, testConnection, dismissError, retryError, appVersion]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
