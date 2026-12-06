// 底部两 Tab：首页 / 设置
import React from 'react';
import { Tabs } from 'expo-router';
import { useColorScheme } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';

function TabIcon({ name, color }: { name: 'home' | 'gear'; color: string }) {
  if (name === 'home') {
    return (
      <Svg width={26} height={26} viewBox="0 0 24 24">
        <Path d="M3 11l9-8 9 8" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M5 10v9h14v-9" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24">
      <Circle cx="12" cy="12" r="3.2" stroke={color} strokeWidth={1.8} fill="none" />
      <Path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

export default function TabsLayout() {
  const scheme = useColorScheme();
  const active = '#007AFF';
  const inactive = '#8E8E93';
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: active,
        tabBarInactiveTintColor: inactive,
        headerShown: false,
        tabBarStyle: { backgroundColor: scheme === 'dark' ? 'rgba(30,30,32,0.96)' : 'rgba(249,249,249,0.96)' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: '首页', tabBarIcon: ({ color }) => <TabIcon name="home" color={String(color)} /> }} />
      <Tabs.Screen name="settings" options={{ title: '设置', tabBarIcon: ({ color }) => <TabIcon name="gear" color={String(color)} /> }} />
    </Tabs>
  );
}
