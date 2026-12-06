# 模型助手（iOS）· Mac 打包说明

> 给帮忙打包的朋友：这是一份 Expo（React Native）项目，在 Mac 上按下面步骤跑就能出包。
> 包名：模型助手 / Bundle ID：`com.luosen.modelassistant`（含一个实时活动扩展 LiveActivityKitWidget）
> 目标手机：iPhone 12（iOS 16 以上）

## 一、环境准备（一次性，约 15 分钟）

1. **Node.js 22 LTS**：https://nodejs.org 下载安装（或 `brew install node@22`）
2. **Xcode**：App Store 搜 Xcode 安装（免费，装完打开过一次、同意协议）
3. **CocoaPods**：终端执行 `brew install cocoapods`（没有 Homebrew 先装：https://brew.sh）
4. 确认命令可用（终端逐条敲）：
   ```bash
   node -v     # 显示 v22.x
   xcodebuild -version
   pod --version
   ```

## 二、源码准备

把 `模型助手源码.zip` 解压到任意文件夹（路径里不要有中文），终端里进入该目录：

```bash
cd 解压出来的目录
npm ci          # 安装依赖，约 3~5 分钟
```

## 三、方式 A：直接装到你的 iPhone（最快看到效果）

用数据线把 iPhone 连上 Mac，手机弹「信任此电脑」点信任：

```bash
npx expo prebuild --platform ios --clean   # 生成 iOS 原生工程，约 2 分钟
npx expo run:ios --device --configuration Release
```

- 首次会自动用你的 Apple ID 建「免费签名团队」，中间弹窗问 Apple ID 登录/验证码，跟着提示走即可
- 装完手机上直接出现「模型助手」图标
- 免费账号限制：**签名 7 天过期**（过期后重跑一遍命令重装即可，App 数据不丢）

## 四、方式 B：产出 IPA 安装包（交给全能签/发给别人用）

```bash
npx expo prebuild --platform ios --clean
cd ios
pod install
```

打开 `ios/模型助手.xcworkspace`（注意是 .xcworkspace 不是 .xcodeproj），在 Xcode 里：

1. 顶部设备选 **Any iOS Device (arm64)**
2. 菜单 **Product → Archive**（等待归档完成，会弹 Organizer 窗口）
3. Organizer 里选中最新的 Archive，点 **Distribute App**
   - 有付费开发者账号：选 **App Store Connect** 流程导出 `model-assistant.ipa`
   - 只有免费账号：导出按钮受限，就改用 **方式 A** 装手机，或勾选 Build Settings 里 `Code Signing = None` 后从 Products 目录把 `.app` 右键 Show in Finder，压成 Payload 结构交全能签处理

## 五、常见问题

| 问题 | 解决 |
|---|---|
| `pod install` 很慢/报错 | 挂国内代理重跑；报错 `ffi` 相关就 `sudo gem install ffi` |
| 签名报 No signing certificate | Xcode → Settings → Accounts 登录 Apple ID，点 Download Manual Profiles |
| 免费团队设备数量满 | 开发者→证书里删掉旧设备记录（7 天滚动） |
| App 图标/启动图丢失 | assets 目录随源码一起给全即可 |

## 六、给装机用的产物清单

- 方式 A：Mac 连线直接装好，手机截图确认
- 方式 B：`model-assistant.ipa`（全能签签名后安装）

有任何一步卡住直接微信我。祝打包顺利！
