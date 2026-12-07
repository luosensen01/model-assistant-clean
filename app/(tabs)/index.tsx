// 首页 v2：苹果「股市」风
// 大标题 + 状态行；hero 大数字 + 状态药丸；一行三指标竖线分隔（股市报价卡样式）；
// 指标选择卡 + 展开指标卡；「硬件」分区双 GPU 卡（名称+在用徽标+四格统计）；模型状态卡。
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useMonitor } from '../../src/MonitorContext';
import { useTheme } from '../../src/theme';
import { Sep, StatusDot, Spark, Skeleton, MonoText, WheelPicker, Spinner, ErrorSheet, ProgressBar } from '../../src/components/ui';
import { fmtNum, fmtGib } from '../../src/model';
import { RouteErrorBoundary } from '../../src/RouteErrorBoundary';

// 渲染异常兜底（expo-router 约定导出）：避免整屏白屏/闪退
export const ErrorBoundary = RouteErrorBoundary;

type Metric = 'overview' | 'draft' | 'cache' | 'tokspeed' | 'mem';

const METRIC_OPTIONS: { value: Metric; label: string }[] = [
  { value: 'overview', label: '实时概览' },
  { value: 'draft', label: '草稿命中率' },
  { value: 'cache', label: '缓存命中率' },
  { value: 'tokspeed', label: 'token速度' },
  { value: 'mem', label: '显存占用' },
];

function shortGpu(name: string, i: number): string {
  const n = name.replace(/Tesla\s*/i, '').replace(/GeForce\s*RTX\s*/i, 'RTX ').replace(/-PCIE.*$/i, '').trim();
  return (n || 'GPU') + ' ' + ('①②③④'[i] ?? '#' + i);
}

export default function Home() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { derived, conn, samples, events, manualRefresh, dismissError, retryError, appVersion, config } = useMonitor();
  const notConfigured = !config.baseUrl;
  const [metric, setMetric] = useState<Metric>('overview');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const d = derived;
  const offline = conn.status === 'offline';
  const neverConnected = !d;

  // 首次加载超过 2 秒还没数 → 文案从「加载中…」切到「连接电脑中…」（需求书要求）
  const connectStartRef = React.useRef<number>(Date.now());
  const [connectingLong, setConnectingLong] = useState(false);
  React.useEffect(() => {
    // 每次 neverConnected 状态翻转都重新起表：挂载、换地址后断连(true)、恢复连接(false)。
    // 不重置的话，空闲 10 分钟后换地址，计时起点还是旧的 → 「连接电脑中…」瞬间出现，没等 2 秒。
    connectStartRef.current = Date.now();
    setConnectingLong(false);
    if (!neverConnected) return;
    const id = setInterval(() => {
      if (Date.now() - connectStartRef.current > 2000) setConnectingLong(true);
    }, 250);
    return () => clearInterval(id);
  }, [neverConnected]);

  const sparkSeries = useMemo(() => {
    const map: Record<Metric, (s: any) => number | null> = {
      overview: (s) => s.tokPerSec, // 概览曲线：最近一次推理速度（空闲也有值，不会空白）
      draft: (s) => s.draftRate,
      cache: (s) => s.cacheRate,
      tokspeed: (s) => s.tokPerSec,
      mem: (s) => (s.memUsed ? s.memUsed.reduce((a: number, x: number) => a + x, 0) / (1024 * 1024 * 1024) : null),
    };
    return samples.slice(-90).map(map[metric]);
  }, [samples, metric]);

  const onRefresh = () => {
    setRefreshing(true);
    manualRefresh();
    setTimeout(() => setRefreshing(false), 600);
  };

  const recentEvents = events.slice(-5).reverse(); // 首页最多展示 5 条，其余折叠进详情页

  // 「较上次」变化（股市详情区样式：▲红 / ▼绿，中国习惯涨红跌绿）
  const delta = useMemo(() => {
    if (events.length < 2) return null;
    const a = events[events.length - 1].tokPerSec;
    const b = events[events.length - 2].tokPerSec;
    if (a == null || b == null) return null;
    return Math.round(a - b);
  }, [events]);

  const pill = (label: string, fg: string, bg: string) => (
    <View style={{ backgroundColor: bg, borderRadius: 11, paddingHorizontal: 9, paddingVertical: 3 }}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {/* 顶部：状态点 + 最后更新 + 趋势入口 */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 14, paddingTop: insets.top + 8 }}>
        <StatusDot on={conn.status === 'online'} offline={offline} />
        <Text style={{ color: t.text2, fontSize: 13, flex: 1 }}>
          {offline ? '离线' : conn.status === 'online' ? '已连接' : '连接中'}
          {conn.lastOkAt ? ' · ' + new Date(conn.lastOkAt).toTimeString().slice(0, 8) : ''}
        </Text>
        <Pressable onPress={() => router.push('/trend')} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingLeft: 12 }}>
          <Text style={{ color: t.accent, fontSize: 15 }}>趋势</Text>
          <Text style={{ color: t.accent, fontSize: 15, marginLeft: 2 }}>›</Text>
        </Pressable>
      </View>

      {/* 大标题 */}
      <Text style={{ color: t.text, fontSize: 34, fontWeight: '700', paddingLeft: 20, paddingTop: 2, paddingBottom: 10 }}>模型助手</Text>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.accent} colors={[t.accent]} />}
      >
        {/* Hero 大数字 */}
        <View style={{ paddingLeft: 20, paddingRight: 20, paddingTop: 2, paddingBottom: 14 }}>
          <Text style={{ color: t.text2, fontSize: 14, marginBottom: 4 }}>生成速度 · 实时</Text>
          {/* 未配置：引导去设置页填服务器地址；已配置：首次进页面灰色转圈骨架；超 2 秒没数：「连接电脑中…」；读不到：「—」 */}
          {notConfigured ? (
            <Pressable onPress={() => router.push('/settings')} style={{ alignSelf: 'flex-start', marginTop: 6 }}>
              <Text style={{ color: t.accent, fontSize: 15 }}>尚未配置服务器 · 点击去设置 ›</Text>
            </Pressable>
          ) : neverConnected ? (
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                <Skeleton w={140} h={56} />
                <View style={{ marginBottom: 14 }}>{conn.status === 'connecting' ? <Spinner /> : null}</View>
              </View>
              {conn.status === 'connecting' ? (
                <Text style={{ color: t.text2, fontSize: 14, marginTop: 6 }}>
                  {connectingLong ? '连接电脑中…' : '加载中…'}
                </Text>
              ) : (
                <Text style={{ color: t.text3, fontSize: 12, marginTop: 6 }}>—</Text>
              )}
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
              <MonoText style={{ color: t.text, fontSize: 56, lineHeight: 66, letterSpacing: -1 }}>
                {/* 实时速度：推理中显当前生成速度；空闲显 0（不再保留上一次推理的值） */}
                {d ? fmtNum(d.liveTokPerSec ?? (d.inferring ? d.tokPerSec : 0), 0) : '—'}
              </MonoText>
              <Text style={{ color: t.text2, fontSize: 17, marginBottom: 12, marginLeft: 8 }}>token/s</Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 10 }}>
            {d ? (
              d.inferring
                ? pill('● 推理中', t.orange, t.dark ? 'rgba(255,159,10,0.16)' : 'rgba(255,149,0,0.12)')
                : pill('○ ' + d.stateLabel, t.text2, t.chipBg)
            ) : (
              <Text style={{ color: t.text2, fontSize: 14 }}>{conn.status === 'connecting' ? '连接模型服务中…' : '—'}</Text>
            )}
            {d && d.inferring && d.liveTokPerSec !== null && d.liveTokPerSec > 0 ? (
              <MonoText style={{ color: t.text2, fontSize: 13 }}>实时 {fmtNum(d.liveTokPerSec, 0)}/s</MonoText>
            ) : null}
            {delta !== null && delta !== 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 'auto', marginRight: 2 }}>
                <MonoText style={{ color: delta > 0 ? t.red : t.green, fontSize: 15 }}>
                  {delta > 0 ? '▲' : '▼'} {Math.abs(delta)}
                </MonoText>
                <Text style={{ color: t.text3, fontSize: 12, marginLeft: 4 }}>较上次</Text>
              </View>
            ) : null}
            {d && !d.inferring && d.tokPerSec !== null ? (
              <Text style={{ color: t.text3, fontSize: 12, marginLeft: 'auto', marginRight: 2 }}>保持上一次结果</Text>
            ) : null}
          </View>
        </View>

        {/* 三指标一行（股市报价卡样式：竖线分隔） */}
        <View style={{ marginHorizontal: 16, marginBottom: 16, backgroundColor: t.card, borderRadius: 14, flexDirection: 'row', paddingVertical: 14 }}>
          <QuoteStat label="token/s" value={d ? fmtNum(d.tokPerSec, 0) : '—'} color={t.text} loading={neverConnected} />
          <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: t.sep }} />
          <QuoteStat
            label="草稿命中率"
            value={d ? (d.draftRate !== null ? fmtNum(d.draftRate, 0) + '%' : '—') : '—'}
            color={d && d.draftEnabled ? t.green : t.text3}
            sub={d && !d.draftEnabled ? (d.draftNote ?? '未启用') : undefined}
            loading={neverConnected}
          />
          <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: t.sep }} />
          <QuoteStat label="缓存命中率" value={d ? (d.cacheRate !== null ? fmtNum(d.cacheRate, 0) + '%' : '—') : '—'} color={t.green} loading={neverConnected} />
        </View>

        {/* 指标选择（弹出滚轮） */}
        <View style={{ marginHorizontal: 16, marginBottom: 10 }}>
          <Pressable
            onPress={() => setPickerOpen(true)}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48, backgroundColor: t.card, borderRadius: 12, paddingHorizontal: 14 }}
          >
            <Text style={{ color: t.text, fontSize: 16 }}>{METRIC_OPTIONS.find((o) => o.value === metric)?.label}</Text>
            <Text style={{ color: t.accent, fontSize: 14 }}>选择指标 ▾</Text>
          </Pressable>
        </View>

        {/* 选中指标展开卡 */}
        <MetricCard metric={metric} d={d} spark={sparkSeries} />

        {/* 走势列表 */}
        <View style={{ marginHorizontal: 20, marginBottom: 6, marginTop: 6 }}>
          <Text style={{ color: t.text2, fontSize: 13, fontWeight: '600' }}>最近走势</Text>
          <Text style={{ color: t.text3, fontSize: 11, marginTop: 1 }}>每次推理结束新增一个点</Text>
        </View>
        <View style={{ marginHorizontal: 16, marginBottom: 18, backgroundColor: t.card, borderRadius: 14, overflow: 'hidden' }}>
          {recentEvents.length === 0 ? (
            <View style={{ padding: 16 }}><Text style={{ color: t.text3, fontSize: 14, textAlign: 'center' }}>还没有推理记录 — 去电脑上跑一次对话</Text></View>
          ) : (
            <>
              {recentEvents.map((e, i) => (
                <React.Fragment key={e.t}>
                  {i > 0 ? <Sep /> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 16 }}>
                    <MonoText style={{ color: t.text2, fontSize: 13, width: 70 }}>{new Date(e.t).toTimeString().slice(0, 8)}</MonoText>
                    <MonoText style={{ color: t.text, fontSize: 15, flex: 1 }}>{fmtNum(e.tokPerSec, 0)} <Text style={{ color: t.text3, fontSize: 12 }}>tok/s</Text></MonoText>
                    <MonoText style={{ color: t.text2, fontSize: 13 }}>草稿 <Text style={{ color: t.green }}>{fmtNum(e.draftRate, 0)}%</Text></MonoText>
                    <MonoText style={{ color: t.text2, fontSize: 13, marginLeft: 10 }}>缓存 <Text style={{ color: t.green }}>{fmtNum(e.cacheRate, 0)}%</Text></MonoText>
                  </View>
                </React.Fragment>
              ))}
              {events.length > 5 ? (
                <Pressable onPress={() => router.push('/eventlog')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44 }}>
                  <Sep />
                  <Text style={{ color: t.accent, fontSize: 14 }}>展开全部 {events.length} 条记录 ›</Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>

        {/* 硬件分区 */}
        <View style={{ marginHorizontal: 20, marginBottom: 6 }}>
          <Text style={{ color: t.text2, fontSize: 13, fontWeight: '600' }}>硬件</Text>
        </View>
        {d ? (
          d.gpus.length === 0 ? (
            <GpuCard name="GPU" gpu={null} />
          ) : (
            d.gpus.map((g, i) => <GpuCard key={g.index} name={shortGpu(g.name, i)} gpu={g} />)
          )
        ) : (
          <View style={{ marginHorizontal: 16, marginBottom: 16, backgroundColor: t.card, borderRadius: 14, padding: 16 }}>
            <Skeleton w={140} h={16} style={{ marginBottom: 10 }} />
            <Skeleton w={200} h={14} />
          </View>
        )}

        {/* 模型状态 */}
        <View style={{ marginHorizontal: 16, marginBottom: 16, backgroundColor: t.card, borderRadius: 14, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 16 }}>
            <Text style={{ color: t.text, fontSize: 16, flex: 1 }}>模型</Text>
            <Text style={{ color: t.text2, fontSize: 15, maxWidth: 200 }} numberOfLines={1}>{d?.model ?? '—'}</Text>
          </View>
          <Sep />
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 16 }}>
            <Text style={{ color: t.text, fontSize: 16, flex: 1 }}>运行状态</Text>
            {d ? (d.inferring ? pill('推理中', t.orange, t.dark ? 'rgba(255,159,10,0.16)' : 'rgba(255,149,0,0.12)') : pill(d.stateLabel, t.text2, t.chipBg)) : <Text style={{ color: t.text2 }}>—</Text>}
          </View>
        </View>

        {neverConnected && conn.status !== 'connecting' ? (
          <View style={{ paddingHorizontal: 20, marginTop: 4 }}>
            <Text style={{ color: t.text2, fontSize: 14, textAlign: 'center', marginBottom: 12, lineHeight: 20 }}>
              还没连上电脑：先确认模型服务在跑、并且手机能联网（出门在外需手机流量或 Wi-Fi 可达）
            </Text>
            <Pressable onPress={onRefresh} style={{ alignSelf: 'center', minWidth: 120, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent }}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>重试</Text>
            </Pressable>
          </View>
        ) : null}

        <Text style={{ color: t.text3, fontSize: 11, textAlign: 'center', marginTop: 8 }}>模型助手 v{appVersion} · 只读监控</Text>
      </ScrollView>

      {offline && d ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.dim, alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ color: t.text, fontSize: 22, fontWeight: '700' }}>离线</Text>
        </View>
      ) : null}

      <WheelPicker<Metric> visible={pickerOpen} options={METRIC_OPTIONS} selected={metric} onPick={(v) => setMetric(v)} onClose={() => setPickerOpen(false)} title="指标选择" />

      <ErrorSheet
        visible={!!conn.lastError}
        title={conn.lastError?.title ?? ''}
        detail={conn.lastError?.detail}
        at={conn.lastError?.at}
        onClose={dismissError}
        onRetry={retryError}
        onDetail={() => router.push('/errorlog')}
      />
    </View>
  );
}

// 股市报价卡风格的一格
function QuoteStat({ label, value, color, sub, loading }: { label: string; value: string; color: string; sub?: string; loading?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      {loading ? <Skeleton w={54} h={22} style={{ marginBottom: 4 }} /> : <MonoText style={{ color, fontSize: 21 }}>{value}</MonoText>}
      <Text style={{ color: t.text2, fontSize: 12, marginTop: 4 }}>{label}</Text>
      {sub ? <Text style={{ color: t.text3, fontSize: 11, marginTop: 1 }}>{sub}</Text> : null}
    </View>
  );
}

// GPU 卡：名称 + 在用徽标 + 四格统计（竖线分隔）
function GpuCard({ name, gpu }: { name: string; gpu: any }) {
  const t = useTheme();
  const memUsed = gpu ? fmtGib(gpu.mem_used) : '—';
  const memTotal = gpu ? fmtGib(gpu.mem_total) : '—';
  // 进度条绑算力占用（推理时飙高、空闲回落，实时跳动）；显存只留数字
  const utilPct = gpu && gpu.util != null ? Math.min(100, Math.max(0, Math.round(gpu.util))) : null;
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 16, backgroundColor: t.card, borderRadius: 14, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 }}>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: '600', flex: 1 }}>{name}</Text>
        {utilPct !== null ? (
          <View style={{ backgroundColor: t.chipBg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
            <MonoText style={{ color: t.accent, fontSize: 12 }}>算力 {utilPct}%</MonoText>
          </View>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
        {utilPct !== null ? <ProgressBar pct={utilPct} color={t.accent} /> : null}
      </View>
      <View style={{ flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 14 }}>
        <View style={{ flex: 1.4 }}>
          <Text style={{ color: t.text2, fontSize: 11, marginBottom: 3 }}>显存</Text>
          <MonoText style={{ color: t.text, fontSize: 16 }}>{memUsed}<Text style={{ color: t.text3, fontSize: 12 }}> / {memTotal}G</Text></MonoText>
        </View>
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: t.sep, marginVertical: 2 }} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ color: t.text2, fontSize: 11, marginBottom: 3 }}>占用</Text>
          <MonoText style={{ color: t.text, fontSize: 16 }}>{gpu ? fmtNum(gpu.util, 0) + '%' : '—'}</MonoText>
        </View>
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: t.sep, marginVertical: 2 }} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ color: t.text2, fontSize: 11, marginBottom: 3 }}>温度</Text>
          <MonoText style={{ color: t.text, fontSize: 16 }}>{gpu && gpu.temp != null ? fmtNum(gpu.temp, 0) + '°C' : '—'}</MonoText>
        </View>
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: t.sep, marginVertical: 2 }} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ color: t.text2, fontSize: 11, marginBottom: 3 }}>功耗</Text>
          <MonoText style={{ color: t.text, fontSize: 16 }}>{gpu && gpu.power != null ? fmtNum(gpu.power, 0) + 'W' : '—'}</MonoText>
        </View>
      </View>
    </View>
  );
}

// 指标展开卡：当前值 + 卡片内小曲线；「实时概览」用实时 tok/s 曲线
function MetricCard({ metric, d, spark }: { metric: Metric; d: any; spark: (number | null)[] }) {
  const t = useTheme();
  if (!d) return null;

  let big = '—';
  let unit = '';
  let sub = '';
  let color = t.accent;
  let caption = '';

  if (metric === 'overview') {
    // 概览：推理中显示实时速度（逐秒变化）；空闲回落到最近一次推理速度，避免大数字空白
    if (d.liveTokPerSec !== null) {
      big = fmtNum(d.liveTokPerSec, 0);
      unit = 'token/s 实时';
      caption = '推理进行中 · 每秒更新';
    } else {
      big = d.tokPerSec !== null ? fmtNum(d.tokPerSec, 0) : '—';
      unit = 'token/s';
      caption = d.tokPerSec !== null ? '最近一次推理 · 保持上一次结果' : '暂无推理数据';
    }
  } else if (metric === 'draft') {
    big = d.draftRate !== null ? fmtNum(d.draftRate, 0) : '—';
    unit = '%';
    color = d.draftRate !== null ? t.green : t.text2;
    if (d.draftNote) sub = d.draftNote;
  } else if (metric === 'cache') {
    big = d.cacheRate !== null ? fmtNum(d.cacheRate, 0) : '—';
    unit = '%';
    color = d.cacheRate !== null ? t.green : t.text2;
  } else if (metric === 'tokspeed') {
    big = d.tokPerSec !== null ? fmtNum(d.tokPerSec, 0) : '—';
    unit = 'token/s';
  } else if (metric === 'mem') {
    big = d.memUsedTotal !== null ? fmtGib(d.memUsedTotal) : '—';
    unit = d.memTotalTotal !== null ? '/ ' + fmtGib(d.memTotalTotal) + 'G' : '';
  }

  return (
    <View style={{ marginHorizontal: 16, marginBottom: 16, backgroundColor: t.card, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <MonoText style={{ color, fontSize: 30 }}>{big}</MonoText>
          <Text style={{ color: t.text2, fontSize: 13, marginBottom: 5, marginLeft: 4 }}>{unit}</Text>
        </View>
        {sub ? <Text style={{ color: t.text3, fontSize: 12, marginTop: 3 }}>{sub}</Text> : null}
        {caption ? <Text style={{ color: t.text3, fontSize: 12, marginTop: 3 }}>{caption}</Text> : null}
      </View>
      <Spark data={spark} color={color} fill={color} width={110} height={34} />
    </View>
  );
}
