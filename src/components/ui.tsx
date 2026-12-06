// 通用 UI 元件：分组卡、行、分隔线、状态点、骨架、迷你走势线、离线遮罩
import React from 'react';
import { View, Text, StyleSheet, ViewStyle, StyleProp, ActivityIndicator, Modal, Pressable, ScrollView, Platform } from 'react-native';
import Svg, { Path, Circle, Text as SvgText } from 'react-native-svg';
import { useTheme, R } from '../theme';
import { MonoText } from './MonoText';

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.card, borderRadius: R, marginLeft: 16, marginRight: 16, marginBottom: 16, overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <Text style={{ color: t.text2, fontSize: 13, marginLeft: 20, marginRight: 16, marginTop: 6, marginBottom: 6, textTransform: 'none' }}>{children}</Text>;
}

export function Sep({ inset = true }: { inset?: boolean }) {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.sep, marginLeft: inset ? 16 : 0 }} />;
}

export function Row({ label, value, mono = true, valueColor, left }: { label: string; value?: React.ReactNode; mono?: boolean; valueColor?: string; left?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingLeft: 16, paddingRight: 16, paddingVertical: 8 }}>
      {left}
      <Text style={{ color: t.text, fontSize: 16, flex: 1 }}>{label}</Text>
      {typeof value === 'string' ? (
        mono ? <MonoText style={{ color: valueColor ?? t.text2, fontSize: 16 }}>{value}</MonoText>
             : <Text style={{ color: valueColor ?? t.text2, fontSize: 16 }}>{value}</Text>
      ) : value}
    </View>
  );
}

export function StatusDot({ on, offline }: { on: boolean; offline: boolean }) {
  const t = useTheme();
  const color = offline ? t.red : on ? t.green : t.orange;
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color, marginRight: 6 }} />;
}

// 迷你走势线（sparkline）
export function Spark({ data, width = 92, height = 28, color, fill }: { data: (number | null)[]; width?: number; height?: number; color: string; fill?: string }) {
  const pts = (data ?? []).filter((v): v is number => v !== null && isFinite(v as number));
  if (pts.length < 2) return <View style={{ width, height }} />;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const n = pts.length;
  const xs = (i: number) => (i / (n - 1)) * width;
  const ys = (v: number) => height - 3 - ((v - min) / span) * (height - 6);
  let d = '';
  pts.forEach((v, i) => { d += (i === 0 ? 'M' : 'L') + xs(i).toFixed(1) + ' ' + ys(v).toFixed(1) + ' '; });
  return (
    <Svg width={width} height={height}>
      {fill ? <Path d={d + `L${width} ${height} L0 ${height} Z`} fill={fill} opacity={0.12} /> : null}
      <Path d={d} stroke={color} strokeWidth={1.6} fill="none" />
    </Svg>
  );
}

// 数值走势大图（趋势页/卡片内展开用）
export function LineChart({ series, width, height = 160, showDots }: {
  series: { data: number[]; color: string }[]; width: number; height?: number; showDots?: boolean;
}) {
  const t = useTheme();
  const all = series.flatMap((s) => s.data).filter((v) => isFinite(v));
  if (all.length < 2) return <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: t.text3 }}>还没有足够数据</Text></View>;
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const pad = 8;
  const W = width;
  const H = height;
  const build = (arr: number[]) => {
    const n = arr.length;
    if (n < 2) return '';
    return arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${(pad + (i / (n - 1)) * (W - pad * 2)).toFixed(1)} ${(H - pad - ((v - min) / span) * (H - pad * 2)).toFixed(1)}`).join(' ');
  };
  return (
    <Svg width={W} height={H}>
      {[0.25, 0.5, 0.75].map((g) => (
        <Path key={g} d={`M0 ${(H * g).toFixed(1)} L${W} ${(H * g).toFixed(1)}`} stroke={t.sep} strokeWidth={1} />
      ))}
      {series.map((s, i) => (
        <React.Fragment key={i}>
          <Path d={build(s.data)} stroke={s.color} strokeWidth={2} fill="none" />
          {showDots && s.data.length && (() => {
            const arr = s.data; const n = arr.length;
            return arr.map((v, idx) => (
              <Circle key={idx} cx={pad + (idx / (n - 1)) * (W - pad * 2)} cy={H - pad - ((v - min) / span) * (H - pad * 2)} r={2.2} fill={s.color} />
            ));
          })()}
        </React.Fragment>
      ))}
    </Svg>
  );
}

// 单指标带坐标轴折线图（仿苹果股市：真实数值 Y 轴 + 面积填充 + 网格线）
export function AxisChart({
  data, width, height = 190, color, unit = '', decimals = 0,
}: {
  data: number[]; width: number; height?: number; color: string; unit?: string; decimals?: number;
}) {
  const t = useTheme();
  const padL = 44, padR = 12, padT = 12, padB = 18;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = data.filter((v) => isFinite(v));
  if (vals.length < 2) {
    return (
      <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: t.text3, fontSize: 13 }}>还没有足够数据</Text>
      </View>
    );
  }

  let min = Math.min(...vals);
  let max = Math.max(...vals);
  if (max - min < 1e-9) { max = max + 1; min = min - 1; }
  const range = max - min;
  const pad = range * 0.08;
  const lo = min - pad;
  const hi = max + pad;
  const span = hi - lo;

  const xAt = (i: number) => padL + (i / (data.length - 1)) * plotW;
  const yAt = (v: number) => padT + (1 - (v - lo) / span) * plotH;

  let d = '';
  data.forEach((v, i) => { d += (i === 0 ? 'M' : 'L') + xAt(i).toFixed(1) + ' ' + yAt(v).toFixed(1) + ' '; });
  const areaD = `${d}L${xAt(data.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L${xAt(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const gridVals = [hi, (hi + lo) / 2, lo];
  const fmtAxis = (v: number) => (decimals === 0 ? String(Math.round(v)) : v.toFixed(decimals));
  const lastV = data[data.length - 1];

  return (
    <Svg width={width} height={height}>
      {gridVals.map((gv, gi) => {
        const y = yAt(gv);
        return (
          <React.Fragment key={gi}>
            <Path d={`M${padL} ${y.toFixed(1)} L${width - padR} ${y.toFixed(1)}`} stroke={t.sep} strokeWidth={1} />
            <SvgText x={padL - 6} y={y + 4} fontSize={11} fill={t.text3} textAnchor="end">
              {fmtAxis(gv)}{unit && gi === 0 ? unit : ''}
            </SvgText>
          </React.Fragment>
        );
      })}
      <Path d={areaD} fill={color} opacity={0.12} />
      <Path d={d} stroke={color} strokeWidth={2} fill="none" />
      <Circle cx={xAt(data.length - 1)} cy={yAt(lastV)} r={3} fill={color} />
      <SvgText x={xAt(data.length - 1)} y={yAt(lastV) - 8} fontSize={11} fill={color} textAnchor="middle" fontWeight="600">
        {fmtAxis(lastV)}{unit}
      </SvgText>
    </Svg>
  );
}

export function Skeleton({ w = 60, h = 20, style }: { w?: number; h?: number; style?: StyleProp<ViewStyle> }) {  const t = useTheme();
  return <View style={[{ width: w, height: h, borderRadius: 6, backgroundColor: t.skeleton }, style]} />;
}

export function Spinner() {
  const t = useTheme();
  return <ActivityIndicator size="small" color={t.accent} />;
}

// iOS 分段控件（设置/趋势的时间窗口切换）
export function Segmented<T extends string | number>({ options, selected, onSelect }: {
  options: { value: T; label: string }[]; selected: T; onSelect: (v: T) => void;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.chipBg, borderRadius: 9, padding: 2 }}>
      {options.map((o) => {
        const sel = o.value === selected;
        return (
          <Pressable key={String(o.value)} onPress={() => onSelect(o.value)} style={{ flex: 1, borderRadius: 7, paddingVertical: 6, alignItems: 'center', backgroundColor: sel ? t.card : 'transparent' }}>
            <Text style={{ color: sel ? t.text : t.text2, fontSize: 13, fontWeight: sel ? '600' : '400' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// 用量进度条（仿「iPhone 储存空间」）
export function ProgressBar({ pct, color }: { pct: number; color: string }) {
  const t = useTheme();
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: t.chipBg, overflow: 'hidden' }}>
      <View style={{ height: 6, borderRadius: 3, width: `${clamped}%` as any, backgroundColor: color, maxWidth: '100%' }} />
    </View>
  );
}

// iOS 列表行右侧灰色尖角（chevron）
export function Chevron() {
  const t = useTheme();
  return (
    <Svg width={8} height={14} viewBox="0 0 8 14">
      <Path d="M1 1 L7 7 L1 13" stroke={t.text3} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// iOS inset 分组列表行（左标题 / 右灰值 + 可选 chevron）
export function Cell({ label, value, chevron, onPress, labelColor, valueColor }: {
  label: string; value?: React.ReactNode; chevron?: boolean; onPress?: () => void; labelColor?: string; valueColor?: string;
}) {
  const t = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingLeft: 16, paddingRight: 14, paddingVertical: 8 }}>
      <Text style={{ color: labelColor ?? t.text, fontSize: 16, flex: 1 }}>{label}</Text>
      {typeof value === 'string' ? <Text style={{ color: valueColor ?? t.text2, fontSize: 16 }}>{value}</Text> : value}
      {chevron ? <View style={{ marginLeft: 6 }}><Chevron /></View> : null}
    </View>
  );
  return onPress ? <Pressable onPress={onPress} style={{ backgroundColor: t.card }}>{body}</Pressable> : body;
}

// 底部弹出错误卡片（需求书：一行说明哪里出问题 / 发生时间 / 下方「重试」「查看详情」两个按钮）
export function ErrorSheet({ visible, title, detail, at, onClose, onRetry, onDetail }: {
  visible: boolean; title: string; detail?: string; at?: number; onClose: () => void; onRetry: () => void; onDetail: () => void;
}) {
  const t = useTheme();
  const timeText = at
    ? (() => { const d = new Date(at); const p = (n: number) => (n < 10 ? '0' + n : '' + n); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; })()
    : '';
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.32)' }}>
        <Pressable onPress={onClose} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        <View style={{ backgroundColor: t.card, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: Platform.OS === 'ios' ? 28 : 16, paddingLeft: 20, paddingRight: 20, paddingTop: 18 }}>
          {/* 抓手条（iOS 原生 sheet 样式） */}
          <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: t.sep, marginBottom: 14 }} />
          <Text style={{ color: t.text, fontSize: 18, fontWeight: '700', marginBottom: 6 }}>{title}</Text>
          {detail ? <Text style={{ color: t.text2, fontSize: 14, marginBottom: 8, lineHeight: 19 }}>{detail}</Text> : null}
          {timeText ? <Text style={{ color: t.text3, fontSize: 13, marginBottom: 16 }}>发生时间 {timeText}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Pressable onPress={onDetail} hitSlop={0} style={{ flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.chipBg }}>
              <Text style={{ color: t.accent, fontSize: 16 }}>查看详情</Text>
            </Pressable>
            <Pressable onPress={onRetry} hitSlop={0} style={{ flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent }}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>重试</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// 原生风滚轮 Picker（点击弹出底部选择，模拟 UIPickerView / 系统滚轮）
export function WheelPicker<T extends string>({ visible, options, selected, onPick, onClose, title }: {
  visible: boolean; options: { value: T; label: string }[]; selected: T; onPick: (v: T) => void; onClose: () => void; title?: string;
}) {
  const t = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.32)' }}>
        <Pressable onPress={onClose} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        <View style={{ backgroundColor: t.card, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: Platform.OS === 'ios' ? 24 : 12, maxHeight: 380 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, paddingRight: 16, height: 48 }}>
            <Pressable onPress={onClose} hitSlop={10}><Text style={{ color: t.accent, fontSize: 16 }}>取消</Text></Pressable>
            {title ? <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>{title}</Text> : <View />}
            <Text style={{ width: 32 }} />
          </View>
          <Sep inset={false} />
          <ScrollView style={{ maxHeight: 300 }}>
            {options.map((o) => {
              const sel = o.value === selected;
              return (
                <Pressable key={o.value} onPress={() => { onPick(o.value); onClose(); }} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingLeft: 16, paddingRight: 16 }}>
                  <Text style={{ color: sel ? t.accent : t.text, fontSize: 17, fontWeight: sel ? '600' : '400' }}>{o.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export { MonoText };
