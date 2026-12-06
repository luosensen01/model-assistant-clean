// 全局错误边界页：路由内渲染抛异常时兜底，避免整屏白屏/闪退
// expo-router 约定：路由文件导出 `export const ErrorBoundary = RouteErrorBoundary` 即可生效
import React from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from './theme';

export function RouteErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingHorizontal: 24, justifyContent: 'center' }}>
      <Text style={{ color: t.red, fontSize: 22, fontWeight: '700', marginBottom: 8 }}>页面出错了</Text>
      <Text style={{ color: t.text2, fontSize: 15, lineHeight: 21, marginBottom: 12 }}>
        App 遇到了意外问题，已经拦下来没有闪退。可以重试；如果一直这样，把下面的信息发给开发者。
      </Text>
      <ScrollView style={{ maxHeight: 180, backgroundColor: t.card, borderRadius: 10, padding: 12, marginBottom: 16 }}>
        <Text style={{ color: t.text3, fontSize: 12 }}>
          {(error?.message || String(error)) + '\n\n' + (error?.stack ?? '')}
        </Text>
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pressable
          onPress={() => { router.replace('/'); }}
          style={{ flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.chipBg }}
        >
          <Text style={{ color: t.accent, fontSize: 16 }}>回首页</Text>
        </Pressable>
        <Pressable
          onPress={() => { retry(); }}
          style={{ flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent }}
        >
          <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>重试</Text>
        </Pressable>
      </View>
    </View>
  );
}
