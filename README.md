# 调酒手册 · Mixology Notebook

**1.7.0 家庭调酒更新**（包含 1.6.1 修复）

- 多杯制作会换算步骤中的毫升数和范围，保留内置糖浆整锅的做法。联网回复附带的配方卡片按当次问题复核无酒精、排除原料及酒柜限制。模型正文未经逐项验证。
- 酒柜按最多购买 1～3 种原料列出组合，优先解锁收藏，同等情况下优先解锁更多酒款。展开可查看详情、加入清单，勾选后批量入柜。可替代制作单独标注，原配方和精确匹配不变。
- 开始调制后可逐步阅读、计时、朗读和继续上次进度。倒计时需手动启动，离开配方会暂停。震动、提示音、中文语音和常亮取决于设备支持。待购清单和制作进度只保存在本机，不随备份迁移。

一个离线优先的个人调酒手册，支持 Android、Windows 电脑版与响应式浏览器界面。1.6 版新增 Windows 电脑版、酒单与软件更新（每天自动检查）、调酒师流式回复和 API 密钥加密保存，并换上方印图标与启动画面；1.5 版把整套界面改成印刷酒单风格，并随应用打包字体，1.5.1 把内置配方增至 331 款；1.4 版重做了配方库、酒柜、调酒师和个人手册。升级保留原有个人配方及酒柜数据。

## 日常使用

- **界面**：整体按印刷酒单设计：纸张底纹、黑墨加朱红两色套印、凸版压印标题、橡皮章与网点插画；字体随应用打包、离线可用：中文为思源宋体（Noto Serif SC 可变字重），英文为 IM Fell English 及其小型大写，数字取思源宋体的等高数字以免“1”被看成“I”；均为 SIL OFL 1.1 协议，经 Fontsource 的 npm 包引入，约占 6.4 MB。
- **配方库**：首页是“今日/今晚酒单”：票根式的今日一杯（可换一杯）、柜中可调（现在能调和只差一样的）、最近调过、我的收藏，以及基酒索引和按口味入口；全部配方像酒单一样编号列出，可按分类筛选，按能调优先、名称或由淡到烈排序。331 款内置配方，按名称、基酒、风味和材料搜索，空格分开的多个词需同时满足；列表标出现在能调或只差一两样；收藏常用配方，查看材料、份量、步骤和来源。
- **我的酒柜**：按类别点选常用原料，或输入任意材料；识别常见别名和原料类别，整颗柠檬、青柠可当作对应果汁。笼统写的烈酒（如“朗姆酒”）会提示选具体种类及能多调几杯。移除原料后可在提示条里撤销。计算完整匹配与缺少材料，并查看补买一种材料能解锁哪些配方。
- **制作与记录**：缩放份量，ml / oz 切换（按 1 oz≈30 ml），逐步勾选制作步骤，使用计时器，记录评分、口味笔记和最近调制的配方。
- **个人配方**：复制内置配方后调整，或从零建立自己的配方；保存失败会明确提示。
- **调酒师**：未配置接口时使用本地推荐；先遵守无酒精与排除原料条件（装饰也计入，无法保证识别所有过敏原），再匹配风味、季节与场合，并理解“别太烈”“别太甜”这类程度说法。联网模式使用 OpenAI Chat Completions 兼容接口，提供商可自定义；电脑版和浏览器边生成边显示回复（接口不支持流式时自动整段返回），Android 等整段回复；回复按 Markdown 显示，提到的库内配方会附上卡片。对话记录保存在本机，不进入备份。
- **酒单与软件更新**：在“我的手册”点“检查更新”。新配方和配方修订从线上酒单获取，不用重装应用，个人配方和笔记不受影响；线上酒单先从 GitHub 读取，读不到时改用 jsDelivr 镜像，下载的酒单不进入备份，之后安装的新版应用自带同样或更新的酒单时会自动换回内置版本。软件新版本从 GitHub 发行版查询，有新版时给出安装包下载链接和更新说明。每天第一次打开应用时会在后台自动检查一次：有新酒单直接换上，有新版本弹出提示；检查失败不打扰，下次打开再试。
- **备份与恢复**：在个人手册中导出或导入 JSON 备份。导入前的数据单独保留，可随时“撤销上次导入”；“撤销最近一次修改”回到最近一次保存前的状态。浏览器直接下载，Android 通过系统分享面板保存或发送文件。备份包含个人配方、酒柜、收藏和记录，**不包含 API 密钥**。

## 数据与配方说明

1.4.1 新增 60 款逐页核对出处的配方：20 款经典与开胃酒、20 款现代与热带款、20 款无酒精款。1.5.1 又新增 60 款（经典、现代、无酒精各 20 款，来源为 PUNCH 与 Difford's Guide），包括热红酒、淘金热、雨果、百香果马天尼、秀兰·邓波儿等。完整目录与链接见 [新增配方来源](./RECIPE_SOURCES.md)。oz 换算率在来源标签中注明：多数酒款按 1 oz≈30 ml，部分无酒精款按美制 fl oz≈29.6 ml；“补满”保留适量，不会随杯数显示成虚构毫升数。自制糖浆的批量做法与单杯取用量分别说明。

原有 v1 本地数据可直接读取，新写入的数据带有版本信息。读取失败时保留原始内容，不会在启动时用空数据覆盖；损坏数据需要通过有效备份恢复。导入是完整替换，操作前会保留本机快照，失败时尝试回滚。

配方由公开资料整理，部分为家用调整版本。本轮核对了 Hanky Panky 与 Singapore Sling 的当前 IBA 配方，并修正了若干水果材料的单位。带来源链接的配方可打开原文核对；没有来源链接的条目不代表已逐项核验当前官方版本。材料别名、类别包含和替代关系不同，例如通用“威士忌”可由具体威士忌满足，但不同樱桃利口酒不会一律互换。

API 密钥在 Android 上用 Android Keystore 加密保存，在电脑版用 Windows 的用户加密（Electron safeStorage）保存在应用数据目录，本机设置里只留一个标记；旧版本存在 localStorage 里的密钥会在启动时自动迁移，迁移不成功则原样保留。浏览器版没有系统加密存储，密钥仍在 localStorage。备份恢复到另一台设备时密钥无法解密，需要重新填写。请使用专用于此应用的密钥。切换提供商会清空旧密钥，导出备份会排除密钥。浏览器直连接口仍取决于提供商的 CORS 支持；Android 使用 CapacitorHttp。HTTPS 为默认要求，本机 localhost 调试接口允许 HTTP。取消原生请求会停止等待并忽略晚到的回复，底层连接由超时结束。

## 开发与验证

需要 Node.js 20 或以上。

```bash
npm ci
npm run dev
```

```bash
npm test                         # 数据、推荐、存储和接口回归
npm run build                    # TypeScript 检查与生产构建
npx playwright install chromium # 首次安装测试浏览器
npm run test:e2e                  # 先完成 build；桌面、手机与窄屏流程
```

浏览器测试使用独立上下文和模拟接口，不会调用真实付费 AI 服务。失败时的截图与 trace 位于 `test-results/`。

### 更新线上酒单

线上酒单是仓库里的 `catalog/recipes.json`，由内置配方生成。改动 `src/data` 下的配方后运行：

```bash
npm run catalog                  # 重新生成线上酒单；配方有变化时版本号自动加一
```

推送到 `main` 后，已安装的应用点“检查更新”即可拿到新配方。单元测试会检查线上酒单与内置配方一致，忘了运行会失败。如果配方的数据格式变了（例如新增字段），旧版应用读不了，需要同时把酒单格式号 `schema` 加一，旧版会提示先更新软件。

## Android 构建

需要 Java 21、Android SDK 35，以及本机 `android/local.properties` 中的 SDK 路径。

```bash
npm run android:sync
cd android
./gradlew assembleDebug
./gradlew assembleRelease
```

Windows 使用 `gradlew.bat`。本机发布签名通过 `android/keystore.properties` 配置，文件与 keystore 均不应提交：

```properties
storeFile=mixology.keystore
storePassword=your-password
keyAlias=your-alias
keyPassword=your-key-password
```

升级已有安装时必须使用相同签名，并提高 `versionCode`。切换签名前先导出备份。

### 一键打包发版文件

```bash
npm run release                  # 构建网页、签名 APK、Windows 安装程序，汇总到 release/
npm run release -- --android     # 只打 APK；--desktop 只打安装程序；--offline 让 Gradle 离线构建
```

脚本先核对 `package.json` 与 `android/app/build.gradle` 的版本号是否一致（不会替你改），再依次构建、`cap sync`（只改了换行的生成文件会还原）、`assembleRelease`、用 apksigner 校验签名，最后把 `mixology-notebook-<版本>.apk`、`mixology-notebook-setup-<版本>.exe` 和 `SHA256SUMS-<版本>.txt` 放在 `release/`。需要 `JAVA_HOME`（Java 21）和 `android/keystore.properties`；设置 `GRADLE` 可改用本机已有的 Gradle 代替 wrapper。不打标签、不上传。

## Windows 电脑版

电脑版用 Electron 装着同一套界面（`electron/`），数据存在本机用户目录，与手机版互不影响，可用备份文件互相迁移。调酒师接口和更新检查由主进程发出请求，不受浏览器跨域限制，并沿用系统代理；配方原文、更新说明和安装包链接在默认浏览器打开。窗口大小、位置、是否最大化和页面缩放会记住；用 Ctrl + = / Ctrl + -（或 Ctrl + 滚轮）缩放，Ctrl + 0 还原。

```bash
npm run desktop                  # 构建后直接打开电脑版
npm run desktop:dist             # 打包安装程序到 release/mixology-notebook-setup-<版本>.exe
```

安装程序未做代码签名，首次运行时 Windows 可能提示“未知发布者”。发布新版时把安装程序和 APK 一起附到 GitHub 发行版，电脑版“检查更新”会找 `.exe` 附件，手机版找 `.apk`。图标是 `build/icon.png`；它和安卓的启动图标、启动画面都由 `node scripts/make-icons.mjs` 生成（朱红方印、纸色底）。

## 持续集成与发布

Pull Request、推送 `main` 和手动运行会执行回归测试、生产构建、浏览器流程验证与 APK 构建。推送 `v*` 标签时，必须配置全部四个签名 Secret：`KEYSTORE_BASE64`、`KEYSTORE_PASSWORD`、`KEY_ALIAS`、`KEY_PASSWORD`。标签发布只上传正式签名的 release APK；缺少签名配置或 release 产物会失败，不会退回发布 debug APK。

## 技术结构

```text
src/App.tsx       应用外壳：导航、全局状态、提示、每日自动检查
src/screens/      各页面：配方库、酒柜、调酒师、手册、配方详情与编辑、接口设置
src/ui/           共用组件与酒杯插画
src/styles.css    响应式界面
src/grain.ts      把纸张底纹烘焙成位图，减轻滚动时的绘制负担
src/domain.ts     原料规范化、匹配、推荐与配方检索
src/storage.ts    校验、持久化、备份与恢复
src/backupExport.ts 浏览器下载与原生文件分享
src/updates.ts    线上酒单与新版本检查
src/desktop.ts    电脑版网络请求与密钥存储桥
src/keyVault.ts   API 密钥的系统加密存储与迁移
src/api.ts        请求预算、流式回复、取消、超时与错误处理
src/data/         内置配方
catalog/          线上酒单（npm run catalog 生成）
scripts/          生成线上酒单、图标与启动画面，一键打包发版文件
tests/            核心逻辑回归
e2e/              浏览器流程回归
android/          Capacitor Android 工程（含 Keystore 密钥插件 SecureKeyPlugin）
electron/         Windows 电脑版主进程与预加载脚本
build/            电脑版图标
```

配方仅供学习交流，请根据个人情况调整饮用量。代码采用 [MIT](./LICENSE) 协议。
