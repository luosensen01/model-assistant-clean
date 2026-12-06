// 设置页：服务器地址 + API key、连接状态、测试连接、报错日志入口
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useMonitor } from '../../src/MonitorContext';
import { useTheme } from '../../src/theme';
import { Card, Sep, Row, StatusDot, Cell } from '../../src/components/ui';
import { RouteErrorBoundary } from '../../src/RouteErrorBoundary';

// 渲染异常兜底（expo-router 约定导出）：避免整屏白屏/闪退
export const ErrorBoundary = RouteErrorBoundary;

export default function Settings() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { config, setConfig, conn, testConnection, appVersion } = useMonitor();
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [apiKey, setApiKey] = useState(config.apiKey);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);

  // 表单字段跟随外部 config 变化（首次载入 / 重试后同步）
  useEffect(() => { setBaseUrl(config.baseUrl); }, [config.baseUrl]);
  useEffect(() => { setApiKey(config.apiKey); }, [config.apiKey]);

  const dirty = baseUrl.trim() !== config.baseUrl || apiKey !== config.apiKey;

  // 规范化地址：去空格、补 http://、拒绝空值（空地址会拼出 http:///metrics 畸形 URL）
  const normalize = (raw: string) => {
    const u = raw.trim();
    if (!u) return '';
    return /^https?:\/\//i.test(u) ? u : 'http://' + u;
  };

  const save = async () => {
    const url = normalize(baseUrl);
    if (!url) { setResult({ ok: false, msg: '地址不能为空' }); return false; }
    setBaseUrl(url);
    await setConfig({ baseUrl: url, apiKey: apiKey.trim() });
    return true;
  };

  const test = async () => {
    if (dirty) { const ok = await save(); if (!ok) return; } // 空地址则不发起测试
    if (!normalize(baseUrl)) { setResult({ ok: false, msg: '地址不能为空' }); return; }
    setTesting(true);
    setResult(null);
    const r = await testConnection();
    setResult(r);
    setTesting(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ paddingLeft: 16, paddingTop: insets.top + 12, paddingBottom: 8 }}>
        <Text style={{ color: t.text, fontSize: 32, fontWeight: '700' }}>设置</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}>
        <Card>
          <View style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
            <Text style={{ color: t.text2, fontSize: 13, marginBottom: 6 }}>服务器地址（IP:端口）</Text>
            <TextInput
              value={baseUrl}
              onChangeText={setBaseUrl}
              placeholder="http://192.168.1.250:8080 或 http://example.com:8080"
              placeholderTextColor={t.text3}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ color: t.text, fontSize: 16, paddingVertical: 0 }}
            />
          </View>
          <Sep />
          <View style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
            <Text style={{ color: t.text2, fontSize: 13, marginBottom: 6 }}>API key</Text>
            <TextInput
              value={apiKey}
              onChangeText={setApiKey}
              placeholder="Bearer 后的密钥（只存在手机本机）"
              placeholderTextColor={t.text3}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              style={{ color: t.text, fontSize: 16, paddingVertical: 0 }}
            />
          </View>
        </Card>

        <Card>
          <Row
            label="连接状态"
            value={
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <StatusDot on={conn.status === 'online'} offline={conn.status === 'offline'} />
                <Text style={{ color: t.text2, fontSize: 15 }}>
                  {conn.status === 'online' ? '已连接' : conn.status === 'offline' ? '离线' : '连接中'}
                </Text>
              </View>
            }
          />
          <Sep />
          <Row label="服务器" value={<Text style={{ color: t.text2, fontSize: 15, maxWidth: 180 }} numberOfLines={1}>{config.baseUrl.replace(/^https?:\/\//i, '') || '—'}</Text>} mono={false} />
        </Card>

        <View style={{ paddingLeft: 16, paddingRight: 16, marginBottom: 16 }}>
          <Pressable
            onPress={test}
            disabled={testing}
            style={{ height: 50, borderRadius: 12, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', opacity: testing ? 0.6 : 1 }}
          >
            <Text style={{ color: '#fff', fontSize: 17, fontWeight: '600' }}>{testing ? '连接中…' : '测试连接'}</Text>
          </Pressable>
          {dirty ? <Text style={{ color: t.text3, fontSize: 12, marginTop: 8, textAlign: 'center' }}>地址或密钥已修改，点测试连接会先保存</Text> : null}
          {result ? (
            <Text style={{ color: result.ok ? t.green : t.red, fontSize: 15, marginTop: 10, textAlign: 'center' }}>
              {result.ok ? result.msg : '连接失败：' + result.msg}
            </Text>
          ) : null}
        </View>

        <Card>
          <Cell label="报错日志" chevron onPress={() => router.push('/errorlog')} />
        </Card>

        <Card>
          <Row label="深色模式" value={<Text style={{ color: t.text2, fontSize: 15 }}>跟随系统</Text>} mono={false} />
          <Sep />
          <Row label="版本" value={<Text style={{ color: t.text2, fontSize: 15 }}>v{appVersion}</Text>} mono={false} />
        </Card>

        <Text style={{ color: t.text3, fontSize: 12, paddingHorizontal: 20, marginBottom: 12, lineHeight: 18 }}>
          模型助手只读取模型服务的状态，不向电脑写任何东西；报错日志仅存在本机手机。
        </Text>
      </ScrollView>
    </View>
  );
}
