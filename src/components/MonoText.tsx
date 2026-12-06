// 等宽数字文本：防止数字跳动
// - iOS：系统字体 + tabular-nums（数字等宽），即「股市」App 的数字观感，不加载外部字体
// - 网页(Windows)：Consolas/Cascadia 等现代等宽栈，避免 Courier 衬线回退
// - Android：monospace
import React from 'react';
import { Text, TextStyle, Platform, StyleProp } from 'react-native';

export function MonoText({
  style,
  children,
}: {
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
}) {
  const monoStyle = (
    Platform.OS === 'ios'
      ? { fontVariant: ['tabular-nums'], fontWeight: '600' }
      : Platform.OS === 'android'
        ? { fontFamily: 'monospace', fontWeight: '600' }
        : { fontFamily: "'Cascadia Mono',Consolas,'SF Mono',Menlo,'Roboto Mono',monospace", fontWeight: '600' as const }
  ) as TextStyle;
  return <Text style={[monoStyle, style]}>{children}</Text>;
}
