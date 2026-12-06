// 模型助手 · 数据模型层
// 类型 + 解析 /metrics + 拉取。全部只读，不向服务器写任何东西。

export interface GpuInfo {
  index: number;
  name: string;
  util: number;
  mem_used: number; // 字节
  mem_total: number; // 字节
  temp: number;
  power: number; // W
}

export interface RequestRow {
  id: string;
  time: number;
  duration_s?: number;
  finish?: string;
  prompt_tokens?: number;
  reused?: number;
  output_tokens?: number;
  prompt_total?: number;
  prompt_read?: number;
  engine_generated?: number;
  decode_tok_s?: number;
  hit_rate?: number | null;
  drafts_offered?: number;
  drafts_accepted?: number;
}

export interface MetricsSnapshot {
  engine?: {
    model?: string;
    max_context?: number;
    drafting?: string;
    version?: string;
    vram_free_mib?: number;
  };
  live?: {
    state?: string;
    queued?: number;
    phase?: string | null;
    running?: number;
    slots?: Array<{ slot: number; state: string; held_tokens: number }>;
    tok_s?: number | null;
    tok_s_mean?: number | null;
    generated?: number | null;
    elapsed_s?: number | null;
    prompt_total?: number | null;
    prompt_read?: number | null;
    parallel?: number;
    waiting?: number;
    admitting?: number;
  };
  requests?: RequestRow[];
  conversation_cache?: {
    enabled?: boolean;
    requests?: number;
    requests_reused?: number;
    reused_tokens?: number;
    prompt_tokens?: number;
    last_reused?: number;
    last_prompt?: number;
  };
  totals?: {
    requests?: number;
    prompt_tokens?: number;
    reused?: number;
    output_tokens?: number;
    drafts_offered?: number;
    drafts_accepted?: number;
  };
  hardware?: {
    gpus?: GpuInfo[];
    gpu_util?: number;
    gpu_mem_used?: number;
    gpu_mem_total?: number;
    gpu_temp?: number;
    gpu_power?: number;
    cpu?: number;
    ram_used?: number;
    ram_total?: number;
    tok_s?: number;
    tok_s_mean?: number;
  };
  hardware_static?: {
    gpu_name?: string;
    gpu_count?: number;
    cpu_name?: string;
    cores?: number;
  };
  history?: {
    gpu_util?: number[];
    gpu_mem_used?: number[];
    gpu_temp?: number[];
    gpu_power?: number[];
    tok_s?: number[];
    cpu?: number[];
    ram_used?: number[];
    prefill_tok_s_mean?: number[];
  };
  time?: number;
}

// 一次采样快照（1 秒 1 条，手机本地 30 分钟滚动，关 App 即丢）
// 需求：每条记 时间/token/s/草稿命中率%/缓存命中率%/GPU显存已用·总量/GPU占用%/温度/功耗/模型名/是否推理中
// 读不到一律留空（null → 显示「—」），不填 0。
export interface Sample {
  t: number; // 采样时刻（手机本地 Date.now）
  tokPerSec: number | null; // 最近一次推理的平均生成速度
  liveTokPerSec: number | null; // 推理进行中的实时速度（空闲为 null）
  draftRate: number | null; // 草稿命中率 0-100
  cacheRate: number | null; // 上下文缓存命中率 0-100
  memUsed: number[] | null; // 每卡已用（字节）
  memTotal: number[] | null; // 每卡总量（字节）
  gpuUtil: number | null; // GPU 占用 %
  temp: number | null; // 最高温 °C
  power: number | null; // 合计功耗 W
  model: string | null;
  inferring: boolean; // 是否推理中
}

// 一次推理结束产生的走势点
export interface InferenceEvent {
  t: number;
  tokPerSec: number | null;
  draftRate: number | null;
  cacheRate: number | null;
  outputTokens: number | null;
}

export interface Derived {
  model: string | null;
  inferring: boolean;
  stateLabel: string; // 推理中 / 空闲 / 未加载模型
  tokPerSec: number | null; // 最近一次推理平均生成速度（大数字）
  liveTokPerSec: number | null; // 推理进行中的实时速度（若服务给了）
  draftRate: number | null;
  draftEnabled: boolean;
  draftNote: string | null; // 未启用投机解码 等说明
  cacheRate: number | null;
  gpus: GpuInfo[]; // 逐卡
  gpuUtil: number | null;
  memUsedTotal: number | null;
  memTotalTotal: number | null;
  temp: number | null;
  power: number | null;
  gpuNames: string[];
}

function num(v: unknown): number | null {
  return typeof v === 'number' && isFinite(v) ? v : null;
}

// 比率：分母>0 才有值，否则 null（显示「—」）
function ratio(a?: number, b?: number): number | null {
  const x = num(a);
  const y = num(b);
  if (x === null || y === null || y <= 0) return null;
  return (x / y) * 100;
}

// 服务器历史数组按 1/s 采样，与手机时钟对齐用于走势；这里只做长度裁剪。
export function derive(s: MetricsSnapshot): Derived {
  const reqs = Array.isArray(s.requests) ? s.requests.slice() : [];
  // requests 按 time 降序；取最近一次「已完成」推理（有 decode_tok_s 的）
  const finished = reqs.filter((r) => num(r.decode_tok_s) !== null);
  const latestFinished =
    finished[0] ??
    reqs.find((r) => num(r.output_tokens) && (r.finish ?? '') !== '') ??
    null;

  const liveState = (s.live?.state ?? '').toLowerCase();
  const running = num(s.live?.running) ?? 0;
  const queued = num(s.live?.queued) ?? 0;
  const inferring =
    (liveState !== '' && liveState !== 'idle') || running > 0 || queued > 0;

  // 大数字 token/s：最近一次推理平均生成速度（推理中保持上一次值）
  const tokPerSec = latestFinished ? num(latestFinished.decode_tok_s) : null;
  // 推理中的实时速度：只在推理中才有意义；空闲时服务返回 0.0，不能当真值
  const rawLive = num(s.live?.tok_s) ?? num(s.hardware?.tok_s) ?? null;
  const liveTokPerSec = inferring && rawLive !== null && rawLive > 0 ? rawLive : null;

  // 草稿命中率：最近一次推理；无 draft 数据 → 看引擎 drafting 判定是否未启用
  let draftRate: number | null = null;
  let draftEnabled = false;
  let draftNote: string | null = null;
  const drafting = (s.engine?.drafting ?? '').toLowerCase();
  const engineDraftOn = drafting !== '' && drafting !== 'none' && drafting !== 'off';
  if (latestFinished && num(latestFinished.drafts_offered) && (latestFinished.drafts_offered ?? 0) > 0) {
    draftRate = ratio(latestFinished.drafts_accepted, latestFinished.drafts_offered);
    draftEnabled = true;
  } else {
    const totOff = num(s.totals?.drafts_offered);
    if (totOff && totOff > 0) {
      // 引擎在跑草稿，只是最近一次推理没有草稿样本 → 用累计值兜底，并说明来源
      draftRate = ratio(s.totals?.drafts_accepted, s.totals?.drafts_offered);
      draftEnabled = true;
      draftNote = '本次无草稿样本，显示累计值';
    } else if (engineDraftOn) {
      draftEnabled = true;
      draftNote = '本次推理无草稿样本';
    } else {
      draftEnabled = false;
      draftNote = '未启用投机解码';
    }
  }

  // 缓存命中率：最近一次推理 reused/prompt_tokens；否则用 conversation_cache 全局
  let cacheRate: number | null = null;
  if (latestFinished && num(latestFinished.prompt_tokens) && (latestFinished.prompt_tokens ?? 0) > 0) {
    cacheRate = ratio(latestFinished.reused, latestFinished.prompt_tokens);
  }
  if (cacheRate === null && s.conversation_cache) {
    cacheRate = ratio(s.conversation_cache.reused_tokens, s.conversation_cache.prompt_tokens);
  }

  const gpus = Array.isArray(s.hardware?.gpus) ? s.hardware!.gpus! : [];
  const gpuNames = gpus.map((g) => g.name);

  // 温度：取各卡最高；功耗：合计。
  // 所有卡都读不到温度 → null（显示「—」），不能把 -1 哨兵或 0 当真值
  const gpuTemps = gpus.map((g) => num(g.temp)).filter((v): v is number => v !== null);
  const gpuPowers = gpus.map((g) => num(g.power)).filter((v): v is number => v !== null);
  const temp = gpuTemps.length ? Math.max(...gpuTemps) : num(s.hardware?.gpu_temp);
  const power = gpuPowers.length ? gpuPowers.reduce((a, b) => a + b, 0) : num(s.hardware?.gpu_power);

  const memUsedTotal =
    num(s.hardware?.gpu_mem_used) ??
    (gpus.length ? gpus.reduce((a, g) => a + (num(g.mem_used) ?? 0), 0) : null);
  const memTotalTotal =
    num(s.hardware?.gpu_mem_total) ??
    (gpus.length ? gpus.reduce((a, g) => a + (num(g.mem_total) ?? 0), 0) : null);

  let stateLabel: string;
  if (inferring) stateLabel = '推理中';
  else if (!s.engine?.model) stateLabel = '未加载模型';
  else stateLabel = '空闲';

  return {
    model: s.engine?.model ?? null,
    inferring,
    stateLabel,
    tokPerSec,
    liveTokPerSec,
    draftRate,
    draftEnabled,
    draftNote,
    cacheRate,
    gpus,
    gpuUtil: num(s.hardware?.gpu_util),
    memUsedTotal,
    memTotalTotal,
    temp,
    power,
    gpuNames,
  };
}

export function sampleFrom(s: MetricsSnapshot, d: Derived, t: number): Sample {
  return {
    t,
    tokPerSec: d.tokPerSec,
    liveTokPerSec: d.inferring ? d.liveTokPerSec : null, // 空闲时实时速度不算数（避免曲线被 0 拉平）
    draftRate: d.draftRate,
    cacheRate: d.cacheRate,
    memUsed: d.gpus.length ? d.gpus.map((g) => num(g.mem_used) ?? 0) : (d.memUsedTotal !== null ? [d.memUsedTotal] : null),
    memTotal: d.gpus.length ? d.gpus.map((g) => num(g.mem_total) ?? 0) : (d.memTotalTotal !== null ? [d.memTotalTotal] : null),
    gpuUtil: d.gpuUtil,
    temp: d.temp,
    power: d.power,
    model: d.model,
    inferring: d.inferring,
  };
}

export function eventFrom(d: Derived, t: number): InferenceEvent {
  return {
    t,
    tokPerSec: d.tokPerSec,
    draftRate: d.draftRate,
    cacheRate: d.cacheRate,
    outputTokens: null,
  };
}

export class ApiError extends Error {
  kind: 'network' | 'auth' | 'format' | 'http' | 'timeout';
  detail?: string;
  constructor(kind: ApiError['kind'], message: string, detail?: string) {
    super(message);
    this.kind = kind;
    this.detail = detail;
  }
}

// 日志脱敏：密钥、PIN 一律不落盘（需求书红线：报错日志不记录任何密钥或 PIN）
export function redactSecrets(s: string, apiKey?: string): string {
  let out = s ?? '';
  if (apiKey && apiKey.length > 3) out = out.split(apiKey).join('sk-***');
  out = out.replace(/sk-[A-Za-z0-9_\-]{8,}/g, 'sk-***'); // 任何 sk- 开头的串
  out = out.replace(/([?&](?:key|api_key|apikey|token|pin)=)[^&\s]+/gi, '$1***'); // 查询串里的密钥
  out = out.replace(/(Bearer\s+)[A-Za-z0-9_\-.]+/gi, '$1***'); // Authorization 头
  return out;
}

export function metricsUrl(base: string): string {
  const b = base.replace(/\/+$/, '');
  const m = /^https?:\/\//i.test(b) ? b : 'http://' + b;
  return m + '/metrics';
}

// 只读拉取 /metrics，带 Bearer key，超时 AbortController
export async function fetchMetrics(
  base: string,
  apiKey: string,
  timeoutMs = 4000,
  webProxyPrefix?: string
): Promise<MetricsSnapshot> {
  let url = metricsUrl(base);
  // 开发期网页预览：服务器无 CORS 头，web 下走本地代理前缀。
  // 密钥只通过 X-Proxy-Key 请求头传给代理，不进 URL（避免出现在日志/历史里）。
  if (webProxyPrefix) url = webProxyPrefix + (webProxyPrefix.includes('?') ? '&' : '?') + 'url=' + encodeURIComponent(url);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) headers['Authorization'] = 'Bearer ' + apiKey;
    if (webProxyPrefix) headers['X-Proxy-Key'] = apiKey;
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if (res.status === 401 || res.status === 403) {
      throw new ApiError('auth', '服务器拒绝了密钥（API key 可能不对）', String(res.status));
    }
    if (!res.ok) {
      throw new ApiError('http', '监控服务返回异常状态', 'HTTP ' + res.status);
    }
    const text = await res.text();
    let data: MetricsSnapshot;
    try {
      data = JSON.parse(text) as MetricsSnapshot;
    } catch {
      throw new ApiError('format', '数据格式不对，无法解析', text.slice(0, 80));
    }
    if (!data || (typeof data !== 'object')) {
      throw new ApiError('format', '数据格式不对，无法解析');
    }
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error)?.name === 'AbortError') {
      throw new ApiError('timeout', '连接超时，模型服务没响应');
    }
    throw new ApiError('network', '连不上模型服务（检查地址或网络）', (e as Error)?.message);
  } finally {
    clearTimeout(timer);
  }
}

export function fmtNum(v: number | null, digits = 0): string {
  if (v === null || !isFinite(v)) return '—';
  return v.toFixed(digits);
}

export function fmtGib(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !isFinite(bytes)) return '—';
  const gib = bytes / (1024 * 1024 * 1024);
  return gib.toFixed(1);
}

export function fmtTime(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => (n < 10 ? '0' + n : '' + n);
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function fmtClock(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
