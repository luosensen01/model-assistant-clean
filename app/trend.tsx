// 趋势页：一次看一个指标（仿苹果股市），真实 Y 轴 + 面积填充 + 一句人话总结 + 时间范围分段
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, useWindowDimensions, Pressable } from 'react-native';
import { useMonitor } from '../src/MonitorContext';
import { useTheme } from '../src/theme';
import { Card, AxisChart, Segmented } from '../src/components/ui';
import { MonoText } from '../src/components/MonoText';
import { fmtNum } from '../src/model';
import { RouteErrorBoundary } from '../src/RouteErrorBoundary';

// 渲染异常兜底（expo-router 约定导出）：避免整屏白屏/闪退
export const ErrorBoundary = RouteErrorBoundary;

type Key = 'tok' | 'draft' | 'cache' | 'mem' | 'util' | 'temp';
type ColorName = 'accent' | 'green' | 'orange' | 'red';
const METRICS: { key: Key; label: string; colorName: ColorName; unit: string; decimals: number }[] = [
  { key: 'tok', label: 'token/s', colorName: 'accent', unit: '', decimals: 0 },
  { key: 'draft', label: '草稿命中%', colorName: 'green', unit: '%', decimals: 0 },
  { key: 'cache', label: '缓存命中%', colorName: 'orange', unit: '%', decimals: 0 },
  { key: 'mem', label: '显存', colorName: 'accent', unit: 'G', decimals: 1 },
  { key: 'util', label: 'GPU占用%', colorName: 'green', unit: '%', decimals: 0 },
  { key: 'temp', label: '温度°C', colorName: 'red', unit: '°', decimals: 0 },
];

function pick(s: any, k: Key): number | null {
  switch (k) {
    case 'tok': return s.liveTokPerSec ?? s.tokPerSec;
    case 'draft': return s.draftRate;
    case 'cache': return s.cacheRate;
    case 'mem': return s.memUsed ? s.memUsed.reduce((a: number, x: number) => a + x, 0) / (1024 * 1024 * 1024) : null;
    case 'util': return s.gpuUtil;
    case 'temp': return s.temp;
  }
}

export default function Trend() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { samples } = useMonitor();
  const [metric, setMetric] = useState<Key>('tok');
  const [windowMin, setWindowMin] = useState(10); // 3 / 10 / 30 分钟

  const chartW = width - 32; // 卡片左右各 16
  const meta = METRICS.find((m) => m.key === metric)!;

  // 把窗口内的采样对齐成同一组时间点，缺值沿用前一个有效值（横轴不错位）
  const { series, summary } = useMemo(() => {
    const cutoff = Date.now() - windowMin * 60 * 1000;
    const win = samples.filter((s) => s.t >= cutoff);
    const stride = Math.max(1, Math.floor(win.length / 200));
    const thin = win.filter((_, i) => i % stride === 0);
    const vals: number[] = [];
    let last: number | null = null;
    for (const s of thin) {
      const v = pick(s, metric);
      if (v !== null && isFinite(v)) last = v;
      if (last !== null) vals.push(last);
    }
    if (vals.length < 2) return { series: [] as number[], summary: null as null | { cur: number; lo: number; hi: number; first: number } };
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return { series: vals, summary: { cur: vals[vals.length - 1], lo, hi, first: vals[0] } };
  }, [samples, metric, windowMin]);

  const anyData = series.length >= 2;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {/* 指标单选（一次只看一个，仿股市详情区） */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
          {METRICS.map((m) => {
            const sel = m.key === metric;
            return (
              <Pressable
                key={m.key}
                onPress={() => setMetric(m.key)}
                style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: sel ? t.card : t.chipBg, borderWidth: sel ? 1 : 0, borderColor: t[m.colorName] }}
              >
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t[m.colorName], marginRight: 6, opacity: sel ? 1 : 0.4 }} />
                <Text style={{ color: sel ? t.text : t.text2, fontSize: 13, fontWeight: sel ? '600' : '400' }}>{m.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* 时间范围：iOS 分段控件 */}
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <Segmented
            options={[{ value: 3, label: '近 3 分钟' }, { value: 10, label: '近 10 分钟' }, { value: 30, label: '近 30 分钟' }]}
            selected={windowMin}
            onSelect={(v) => setWindowMin(Number(v))}
          />
        </View>

        <Card style={{ marginTop: 16 }}>
          <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
            {/* 大数字 = 当前值（苹果股市详情区：先给结论数字） */}
            <Text style={{ color: t.text2, fontSize: 13, marginBottom: 2 }}>{meta.label} · 当前</Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: 12 }}>
              <MonoText style={{ color: t[meta.colorName], fontSize: 40, lineHeight: 46 }}>
                {summary ? fmtNum(summary.cur, meta.decimals) : '—'}
              </MonoText>
              {meta.unit ? <Text style={{ color: t.text2, fontSize: 15, marginBottom: 8, marginLeft: 4 }}>{meta.unit}</Text> : null}
            </View>
            {anyData ? (
              <AxisChart data={series} width={chartW - 32} height={190} color={t[meta.colorName]} unit={meta.unit} decimals={meta.decimals} />
            ) : (
              <View style={{ height: 190, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: t.text3, fontSize: 13 }}>这段时间还没有足够读数{'\n'}（模型跑一次推理后就会出现）</Text>
              </View>
            )}
          </View>

          {/* 一句人话总结（苹果 WWDC 图表指南：描述本身要有信息量） */}
          {summary && (
            <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14, borderTopWidth: 1, borderTopColor: t.sep }}>
              <Text style={{ color: t.text2, fontSize: 13, lineHeight: 19 }}>
                近 {windowMin} 分钟最高 {fmtNum(summary.hi, meta.decimals)}{meta.unit}、最低 {fmtNum(summary.lo, meta.decimals)}{meta.unit}
                ，当前较起点{summary.cur >= summary.first ? '上升' : '下降'} {fmtNum(Math.abs(summary.cur - summary.first), meta.decimals)}{meta.unit}。
              </Text>
            </View>
          )}
        </Card>

        <Text style={{ color: t.text3, fontSize: 12, paddingHorizontal: 20, lineHeight: 18 }}>
          数据为手机本地 30 分钟滚动采样（1 秒 1 点），关掉 App 即丢。切换上方指标、右侧时间范围即可换看其它趋势。
        </Text>
      </ScrollView>
    </View>
  );
}
