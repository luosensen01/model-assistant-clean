// 报错日志页：按日期排列，每天一段带日期标题；右上角「复制全部」；长按单条复制
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, SectionList, Pressable, Alert, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { loadErrorLog, ErrorLogEntry } from '../src/store';
import { logHeaderLine } from '../src/store';
import { useMonitor } from '../src/MonitorContext';
import { useTheme } from '../src/theme';
import { fmtClock } from '../src/model';
import { RouteErrorBoundary } from '../src/RouteErrorBoundary';

// 渲染异常兜底（expo-router 约定导出）：避免整屏白屏/闪退
export const ErrorBoundary = RouteErrorBoundary;

function dayKey(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function ErrorLog() {
  const t = useTheme();
  const { appVersion } = useMonitor();
  const [entries, setEntries] = useState<ErrorLogEntry[]>([]);

  const reload = useCallback(async () => {
    const list = await loadErrorLog();
    setEntries([...list].reverse()); // 新的在前
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  const sections = useMemo(() => {
    const map = new Map<string, ErrorLogEntry[]>();
    for (const e of entries) {
      const k = dayKey(e.at);
      const arr = map.get(k) ?? [];
      arr.push(e);
      map.set(k, arr);
    }
    return Array.from(map.entries()).map(([date, data]) => ({ date, data }));
  }, [entries]);

  const copyAll = async () => {
    if (!entries.length) {
      Alert.alert('日志是空的');
      return;
    }
    // 纯文字，段抬头带 App 版本与机型（粘贴到微信可直读）
    let out = `模型助手 报错日志导出 · 共 ${entries.length} 条\n`;
    for (const sec of sections) {
      out += `\n【${sec.date}】 ${logHeaderLine(appVersion)}\n`;
      for (const e of sec.data) {
        out += `  ${new Date(e.at).toTimeString().slice(0, 8)}  ${e.kind}｜${e.message}｜${e.server.replace(/^https?:\/\//i, '')}\n`;
      }
    }
    await Clipboard.setStringAsync(out);
    if (Platform.OS === 'web') Alert.alert('已复制');
    else Alert.alert('已复制到剪贴板', '可粘贴到微信或备忘录');
  };

  const copyOne = async (e: ErrorLogEntry) => {
    const s = `${fmtClock(e.at)}  ${e.kind}｜${e.message}｜服务器 ${e.server}`;
    await Clipboard.setStringAsync(s);
    Alert.alert('已复制这一条');
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
        <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>共 {entries.length} 条 · 仅存本机</Text>
        <Pressable onPress={copyAll} hitSlop={8} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: t.accent }}>
          <Text style={{ color: '#fff', fontSize: 14 }}>复制全部</Text>
        </Pressable>
      </View>

      {entries.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30 }}>
          <Text style={{ color: t.text3, fontSize: 15, textAlign: 'center' }}>还没有报错记录{'\n'}出过一次错（比如地址填错）后，这里会留下带日期的记录</Text>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 }}>
              <Text style={{ color: t.text2, fontSize: 13, fontWeight: '600' }}>{section.date}</Text>
              {/* 需求书：每天段落的抬头写 App 版本和手机型号 */}
              <Text style={{ color: t.text3, fontSize: 11, marginTop: 2 }}>{logHeaderLine(appVersion)}</Text>
            </View>
          )}
          renderItem={({ item }) => (
            <Pressable
              onLongPress={() => copyOne(item)}
              delayLongPress={350}
              style={{ backgroundColor: t.card, marginLeft: 16, marginRight: 16, marginBottom: 8, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 3 }}>
                <Text style={{ color: t.red, fontSize: 14, fontWeight: '600', flex: 1 }}>{item.kind}</Text>
                <Text style={{ color: t.text3, fontSize: 12 }}>{new Date(item.at).toTimeString().slice(0, 8)}</Text>
              </View>
              <Text style={{ color: t.text2, fontSize: 13, marginBottom: 2 }}>{item.message || '（无原始报错文字）'}</Text>
              <Text style={{ color: t.text3, fontSize: 12 }}>{item.server.replace(/^https?:\/\//i, '')}</Text>
            </Pressable>
          )}
          contentContainerStyle={{ paddingBottom: 40 }}
        />
      )}
    </View>
  );
}
