// 根布局：MonitorProvider + 手势根 + Stack（Tabs 首页/设置，push 趋势页/日志页）
import React from 'react';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme, Platform } from 'react-native';
import { MonitorProvider } from '../src/MonitorContext';

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <MonitorProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: Platform.OS === 'web' ? 'transparent' : 'rgba(0,0,0,0)' },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: scheme === 'dark' ? '#000' : '#F2F2F7' },
            headerTintColor: '#007AFF',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="trend" options={{ title: '趋势', headerShown: true, presentation: 'card' }} />
          <Stack.Screen name="errorlog" options={{ title: '报错日志', headerShown: true, presentation: 'card' }} />
          <Stack.Screen name="eventlog" options={{ title: '最近走势', headerShown: true, presentation: 'card' }} />
        </Stack>
      </MonitorProvider>
    </GestureHandlerRootView>
  );
}
