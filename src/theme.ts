// 模型助手 · 主题（苹果原生风）
// 浅色为主：二级灰底 + 白色圆角分组卡；强调色只用系统蓝；深色跟随系统自动切换。
import { useColorScheme } from 'react-native';

export interface Theme {
  dark: boolean;
  bg: string; // 分组列表二级灰底
  card: string; // 卡片白
  cardAlt: string; // 卡片内小卡
  text: string;
  text2: string; // 二级灰字
  text3: string; // 三级更淡
  sep: string; // 分隔线
  accent: string; // 系统蓝
  green: string; // 在线绿点
  orange: string; // 警告
  red: string; // 离线/错误
  dim: string; // 遮罩（离线整屏变暗）
  skeleton: string; // 骨架灰
  chipBg: string;
  chipText: string;
}

const light: Theme = {
  dark: false,
  bg: '#F2F2F7',
  card: '#FFFFFF',
  cardAlt: '#F2F2F7',
  text: '#000000',
  text2: '#8A8A8E',
  text3: '#AEAEB2',
  sep: 'rgba(60,60,67,0.12)',
  accent: '#007AFF',
  green: '#34C759',
  orange: '#FF9F0A',
  red: '#FF3B30',
  dim: 'rgba(242,242,247,0.72)',
  skeleton: '#E5E5EA',
  chipBg: '#E9E9EF',
  chipText: '#3A3A3C',
};

const dark: Theme = {
  dark: true,
  bg: '#000000',
  card: '#1C1C1E',
  cardAlt: '#2C2C2E',
  text: '#FFFFFF',
  text2: '#98989F',
  text3: '#67676C',
  sep: 'rgba(84,84,93,0.36)',
  accent: '#0A84FF',
  green: '#30D158',
  orange: '#FF9F0A',
  red: '#FF453A',
  dim: 'rgba(0,0,0,0.62)',
  skeleton: '#2C2C2E',
  chipBg: '#2C2C2E',
  chipText: '#D0D0D5',
};

export function useTheme(): Theme {
  const s = useColorScheme();
  return s === 'dark' ? dark : light;
}

export const MONO = {
  fontFamily: 'Menlo', // 等宽数字，防抖动；iOS 上 SF Mono/Menlo
  // RN 数字用 tabularFigures：iOS 通过 fontVariant
  fontVariant: ['tabularFigures' as const],
};

export const R = 14; // 卡片圆角
