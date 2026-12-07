// 最近走势详情页：持久缓存里的全部推理记录（最多 100 条），新的在前；长按单条复制
import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, Pressable, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { loadEvents } from '../src/store';
import { InferenceEvent } from '../src/model';
import { fmtNum } from '../src/model';
import { useTheme } from '../src/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sep, MonoText } from '../src/components/ui';
import { RouteErrorBoundary } from '../src/RouteErrorBoundary';

// 渲染异常兜底（expo-router 约定导出）：避免整屏白屏/闪退
export const ErrorBoundary = RouteErrorBoundary;

function rowText(e: InferenceEvent): string {
  const time = new Date(e.t).toTimeString().slice(0, 8);
  const tok = e.tokPerSec !== null ? fmtNum(e.tokPerSec, 0) : '—';
  const draft = e.draftRate !== null ? fmtNum(e.draftRate, 0) + '%' : '—';
  const cache = e.cacheRate !== null ? fmtNum(e.cacheRate, 0) + '%' : '—';
  const out = e.outputTokens !== null ? fmtNum(e.outputTokens, 0) : '—';
  return `${time}  ${tok} tok/s  草稿${draft}  缓存${cache}  输出${out} tokens`;
}

export default function EventLog() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<InferenceEvent[]>([]);

  useFocusEffect(
    useCallback(() => {
      loadEvents().then((l) => setList([...l].reverse())); // 新的在前
    }, [])
  );

  const copyOne = async (e: InferenceEvent) => {
    await Clipboard.setStringAsync(rowText(e));
    Alert.alert('已复制', rowText(e));
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ paddingLeft: 16, paddingTop: insets.top + 12, paddingBottom: 8, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingRight: 16 }}>
        <Text style={{ color: t.text, fontSize: 32, fontWeight: '700' }}>最近走势</Text>
        <Text style={{ color: t.text3, fontSize: 12, paddingBottom: 6 }}>{list.length} 条 · 最多保留 100 条</Text>
      </View>
      <FlatList
        data={list}
        keyExtractor={(e) => String(e.t)}
        ItemSeparatorComponent={Sep}
        contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}
        renderItem={({ item }) => (
          <Pressable onLongPress={() => copyOne(item)} delayLongPress={350}>
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 16 }}>
              <MonoText style={{ color: t.text2, fontSize: 13, width: 70 }}>{new Date(item.t).toTimeString().slice(0, 8)}</MonoText>
              <MonoText style={{ color: t.text, fontSize: 15, flex: 1 }}>{fmtNum(item.tokPerSec, 0)} <Text style={{ color: t.text3, fontSize: 12 }}>tok/s</Text></MonoText>
              <MonoText style={{ color: t.text2, fontSize: 13 }}>草稿 <Text style={{ color: t.green }}>{item.draftRate !== null ? fmtNum(item.draftRate, 0) + '%' : '—'}</Text></MonoText>
              <MonoText style={{ color: t.text2, fontSize: 13, marginLeft: 10 }}>缓存 <Text style={{ color: t.green }}>{item.cacheRate !== null ? fmtNum(item.cacheRate, 0) + '%' : '—'}</Text></MonoText>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}
