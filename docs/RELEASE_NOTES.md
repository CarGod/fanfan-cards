# Release notes

## 2.6.7

### 简体中文

- 修复整页翻译 X 长文和其他长篇网页时，正文偶尔混入带有【页面】标记的网页标题、译文错位或部分段落漏翻的问题。

### English

- Fixed an issue where full-page translation of long articles on X and other sites could insert the page title with a “【页面】” prefix into the body, misalign translations, or skip paragraphs.

### Permissions and privacy

No new permissions compared with 2.6.6.

## 2.6.6

### 简体中文

- 优化设置页「配置同步 → 配置目录」文案与排版：将原先写死 iCloud 的说明改为中性的多云盘表述（涵盖 Google Drive、iCloud Drive、OneDrive 与本地目录），并拉开操作按钮组水平与垂直间距，界面更舒展清晰。

### English

- Polished Settings → Configuration Sync → Configuration folder copy and spacing: replaced iCloud-only wording with cloud-agnostic guidance (Google Drive, iCloud Drive, OneDrive, or local folders) and added comfortable spacing between action buttons and the selected path.

### Permissions and privacy

No new permissions compared with 2.6.5.

## 2.6.5

### 简体中文

- 设置页「配置同步 → 配置目录」展示所选目录及实际配置文件的完整相对路径（如 `fanfan-cards/FanFan Cards/config.json` 或 `FanFan Cards/config.json`），并补充说明因浏览器隐私沙盒限制无法显示操作系统绝对路径。

### English

- Show the full relative configuration file path under Settings → Configuration Sync → Configuration folder (for example `fanfan-cards/FanFan Cards/config.json` or `FanFan Cards/config.json`), along with a concise note explaining that browser privacy restrictions only allow displaying the selected folder name and internal config path.

### Permissions and privacy

No new permissions compared with 2.6.4.

## 2.6.4

### 简体中文

- 优化英文单词与短语（最多 4 个词）的读音质量：优先通过后台拉取并播放清晰的美式真人词典音频，支持单实例防叠音，离线或 2.5 秒超时时自动平滑降级。
- 改进离线与例句朗读的英语音色挑选：不再强制限制本地音色，优先选择 `Google US English`、`Samantha` 及 Natural / Enhanced / Siri 等高质量音色，显式排除 `Albert`、`Whisper`、`Zarvox` 等系统搞笑/沙哑合成音色。

### English

- Improved pronunciation quality for English words and short phrases (up to 4 words) by preferring clear US English human dictionary audio fetched via the background worker, with single-instance playback and a 2.5-second automatic fallback.
- Improved offline and sentence speech synthesis voice selection by removing the `localService` restriction, prioritizing `Google US English`, `Samantha`, and Natural / Enhanced / Siri voices, and explicitly excluding raspy novelty system voices such as `Albert`, `Whisper`, and `Zarvox`.

### Permissions and privacy

Added host permission `https://dict.youdao.com/*` so the background worker can fetch pronunciation audio with `credentials: 'omit'` without being blocked by extension COEP or host-page CSP. Only the English word or short phrase (up to 4 words) being pronounced is sent; no cookies, page content, vocabulary, or API keys are transmitted. The privacy policy now documents this request.

## 2.6.3

### 简体中文

- 修复 X（Twitter）等网站推文中紧跟在英文冒号（如 `▼BOOTH:example.com/path`）后的链接在翻译后失去可点击状态的问题，并兼容译文里的省略号与尾部斜杠变体。
- 在「仅译文」模式下避免将无协议前缀的长裸链当作普通文本送去翻译。

### English

- Fixed translated links losing clickability on X (Twitter) and similar sites when immediately preceded by an ASCII colon (such as `▼BOOTH:example.com/path`), while also handling trailing-slash and ASCII ellipsis variants safely.
- Prevented long bare domain URLs without a visible protocol prefix from being sent for translation in translation-only mode.

## 2.6.2

### 简体中文

- 修复「仅译文」模式下单段翻译无法用快捷键还原的问题。鼠标停在译文上，再按一次单段翻译快捷键即可恢复该段原文。

### English

- Fixed the paragraph translation shortcut in translation-only mode. Hover over a translated paragraph and press the same shortcut again to restore its original text.

## 2.6.1

### 简体中文

- 修复 X 等网站在整页翻译切到「仅译文」后，设置链接无法点击、箭头消失和隐藏提示意外显示的问题。
- 译文保留网页原有按钮、链接和键盘焦点。网站更新文字后，点击「还原原文」会恢复最新内容。

### English

- Fixed broken settings links, missing icons, and exposed hidden hints in translation-only mode on X and other interactive sites.
- Page translation preserves native buttons, links, and keyboard focus. Restoring the page keeps text updates made by the site.

## 2.6.0

### 简体中文

- 在模型设置中点击获取或刷新服务商的模型列表，支持 OpenAI、Anthropic、DeepSeek、小米 MiMo、Gemini 及提供标准模型列表接口的兼容网关。
- 可搜索模型名称，区分内置推荐与接口发现的待测试模型。保留手动填写，不自动更换当前模型。
- 接口不可用、权限不足或限流时，保留当前选择、已有列表与手动入口。更换服务商、地址或 Key 后，取消旧请求并清除旧列表。
- Gemini 按生成能力筛选，过滤明确的纯图像、嵌入与语音模型。列表可见不代表兼容全部查词功能，选定后仍可使用“测试连接”确认。

### English

- Fetch or refresh model lists from OpenAI, Anthropic, DeepSeek, Xiaomi MiMo, Gemini, and compatible gateways that expose a standard models endpoint.
- Search model names, with built-in suggestions and unverified discovered models shown separately. Manual entry remains available, and the current model never changes automatically.
- Keep the current selection, previous list, and manual fallback when discovery fails. Cancel old requests and clear discovered models when the provider, endpoint, or key changes.
- Filter Gemini by generation support and exclude clearly image-only, embedding, and speech models. A listed model is not a guarantee of full lookup compatibility; use Test connection to check it.

### Permissions and privacy

No new extension permissions or host permissions. Discovery runs only after a click and sends the configured key directly to the selected provider or gateway, without page content or vocabulary. Model metadata stays in the current settings-page session and is not included in configuration backups or sync. The privacy policy now describes this request.

## 2.5.2

### 简体中文

- 修复 GPT-6 Luna 等 OpenAI 推理模型因输出长度参数不兼容而无法使用的问题，测试连接、查词、翻译和 AI 听译均使用适配后的请求参数。
- 按具体模型处理思考深度：Luna 的「关闭」会真正关闭思考；不支持关闭的模型使用其最低档位。推理开启时不再发送不兼容的采样参数。
- 修复查词结果格式中的嵌套对象约束和例句必填字段，避免 OpenAI 严格格式校验拒绝请求。
- 模型列表加入 GPT-6 Luna。保留已有模型选择、密钥与配置，以及 GPT-4、DeepSeek、小米 MiMo 和兼容网关的原有行为。

### English

- Fix output-token parameter errors with GPT-6 Luna and other OpenAI reasoning models across connection tests, context lookup, translation and AI listening.
- Apply model-specific reasoning settings. Off disables reasoning on Luna; models without an off setting use their lowest supported effort. Active reasoning no longer sends incompatible sampling parameters.
- Fix nested-object constraints and required example fields in lookup output schemas so OpenAI's strict validation accepts the request.
- Add GPT-6 Luna to the model suggestions. Keep existing model choices, keys and settings, and preserve GPT-4, DeepSeek, Xiaomi MiMo and compatible gateway behavior.

### Permissions and privacy

No new extension permissions, host permissions, data categories, or data recipients.

## 2.5.1

### 简体中文

- 浏览网页时不再无故弹出「翻译响应较慢」：视频字幕、记住的整页翻译、滚动加载的新内容等后台翻译即使较慢也不再提示；只有按键翻译一段、等待超过 8 秒时才提示。超时和失败照常提示。
- 提示文案去掉「请勿重复点击」。

### English

- Stop showing "Translation is taking longer than usual" while just browsing. Background translation — video subtitles, a remembered page translation, newly loaded content — no longer announces itself when slow; the notice appears only when a paragraph you translated with the key takes more than 8 seconds. Timeouts and failures are still reported.
- The notice no longer says "Please do not click again".

### Permissions and privacy

No new extension permissions, host permissions, data categories, or data recipients.

## 2.5.0

### 简体中文

- 修复升级后 AI 密钥、GitHub 连接等配置丢失：某一项设置无法读取时只影响这一项；保存和配置同步只写入实际改动，不再用默认值覆盖其他设置。
- 已在本机保存过 AI 密钥或 GitHub Token 的安装，升级后直接进入原有设置，不再显示首次设置引导。
- 每次升级前在本机保留一份设置副本；升级后如果 AI 密钥或 GitHub 连接缺失，设置页顶部可一键恢复升级前的配置。

### English

- Fix AI keys, the GitHub connection and other settings going missing after an update. A setting that cannot be read now affects only itself, and saves and configuration sync write only actual changes instead of overwriting other settings with defaults.
- Installations that already saved an AI key or GitHub token open their existing settings after an update instead of first-time setup.
- Settings are copied locally before each update. If an AI key or the GitHub connection is missing afterwards, the settings page offers to restore the settings from before the update.

### Permissions and privacy

No new extension permissions, host permissions, data categories, or data recipients. The pre-update copy of settings, including keys, stays in the browser's local extension storage: it is not written to the configuration file or browser sync, not exported, and not sent anywhere. The privacy policy now describes this copy.

## 2.4.1

### 简体中文

- 在「设置 → 视频翻译」新增「允许 AI 听译」开关，默认关闭；开启后仍需点击无字幕视频上的听译按钮才采集播放器音频。关闭开关会停止当前听译。
- AI 听译默认使用 Base 本地 GPU 识别（首次模型下载约 85 MB）；GPU 不可用时回退 Tiny 本地 CPU 识别。改进多线程性能，修复旧 GPU 运行时的数值异常，并避免下载失败反复切换模型。
- 视频字幕与语音按实际语言翻译，不再限制为英语。可靠识别为目标语言时静默跳过，保留手动字幕轨偏好。
- 修复全屏视频中长期残留或重复的「字幕准备中」提示，改进停止、重启和设置切换时的取消处理。

### English

- Add an opt-in Enable AI listening switch under Video subtitles. It is off by default; users must still click the listening button on a video without subtitles to capture player audio. Turning the setting off stops listening.
- Prefer local Base GPU speech recognition (about 85 MB on first model download), with local Tiny CPU fallback when GPU support is unavailable. Improve CPU threading, fix numerical errors in the previous GPU runtime, and avoid repeated model switching after download failures.
- Translate captions and speech in their actual language rather than restricting them to English. Silently skip content reliably identified as the target language while retaining preferred caption-track selection.
- Fix persistent or duplicate preparing-subtitles indicators in full-screen video, and improve cancellation when stopping, restarting, or changing settings.

### Review and privacy notes

Player audio stays in local memory and is recognized locally; no microphone is used. Recognition text, recent textual context and the page title may be sent to the user's configured AI service for correction and translation. Fixed-revision model data is fetched from Hugging Face and cached; executable JavaScript and WebAssembly are packaged with the extension. The feature is disabled by default and requires an explicit player action after enabling. Existing host/extension permissions are retained relative to the repository's 2.4.0 manifest; reviewers comparing an older store version should review `offscreen` and the Hugging Face model-download hosts. Speech recognition can still make errors, especially on short or mixed-language clips; no universal accuracy or real-time guarantee is claimed.

## 2.3.3

### 简体中文

- 首次设置先选择配置目录：已有配置自动恢复，空目录进入初次配置；后续修改自动保存。浏览器账号同步、文件导入和仅本机配置仍可在「其他方式」中选择，已有安装保留原配置方式。
- 双语字幕按同一组完整原文与译文配对显示，保留原字幕时间窗和静音间隙，并修正重叠字幕边界。
- 防止 AI 译文重复附带整段原文，并修复已有翻译缓存中的此类重复，无需再次请求模型。

### English

- First-time setup starts with choosing a configuration folder: restore existing settings or configure a new empty folder, then save changes automatically. Browser account sync, file import, and local-only setup remain available under Other methods. Existing installations retain their selected mode.
- Bilingual captions now pair each translated group with the same complete source text, preserving caption windows and silent gaps while correcting overlapping boundaries.
- Prevent complete source passages from being repeated beside AI translations and repair affected cached translations without another model request.

### Permissions and privacy

No new extension permissions, host permissions, data categories, or data recipients. First-time setup now asks users to choose a configuration destination instead of enabling browser account sync by default. The privacy documentation and store copy reflect this behavior; existing sync choices are preserved.

## 2.3.2

### 简体中文

- 保留 X 等页面通过 CSS 显示的文本换行和空行，修复两段原文被压成一行译文的问题；可见分段变化也会触发译文更新。
- 译文跟随原文的字号和行高；原有网址恢复为可点击链接，并保留页面显示的链接文字。仅使用原文中的安全链接，不将模型返回内容当作 HTML 执行。

### English

- Preserve visible text newlines and blank lines on pages such as X, including updates that only change paragraph breaks.
- Match source typography and restore existing safe links with their original display labels. Model output remains text, never executable HTML.

## 2.3.1

### 简体中文

- X / Twitter 整页和段落翻译跳过作者名、推荐用户和直播主持人的身份标签，保留帖子正文、短评论和正文中的提及。
- 不再插入仅多出批次编号的重复译文，例如 `[1] Tibo`。
- 整页翻译遇到临时消息通道中断时最多重试一次；扩展重载导致旧页面脚本失效时停止请求并提示刷新，不将临时断连误判为永久失效。

### English

- Skip identity labels for authors, suggested users, and live hosts on X / Twitter while preserving post text, short replies, and inline mentions.
- Suppress duplicate translations that only add a batch number, such as `[1] Tibo`.
- Retry interrupted page-translation messaging once while the extension context remains valid. Stop and request a refresh when an extension reload invalidates the old page script.

## 2.3.0

### 简体中文

- 双语字幕默认显示英语原文和简体中文译文，可在视频翻译设置或播放器菜单中修改源语言和目标语言。YouTube 缺少所选语言字幕时会明确提示，避免误选其他语言。
- 改进跨设备配置接收：设置页可见时约每 15 秒检查所选目录，后台约每分钟检查，切回浏览器也会检查。iCloud 下载和浏览器休眠仍可能延迟更新。
- 新增恢复已有目录授权入口；授权恢复后自动同步待保存的修改，并明确区分目录同步与一次性文件导入。

### English

- Bilingual subtitles now default to English with Simplified Chinese translation. Choose source and target languages in video settings or the player menu. YouTube clearly reports when subtitles in the selected language are unavailable instead of choosing another language.
- Configuration updates from other devices are checked about every 15 seconds while settings are visible, every minute in the background, and when returning to the browser. iCloud downloads and browser sleep may still delay updates.
- Restore access to a previously selected folder and resume saving pending changes. Folder synchronization and one-time file imports are now clearly distinguished.

### Permissions and privacy

No new extension permissions, host permissions, data categories, or data recipients. Folder access remains user-authorized; iCloud file transfer is handled by the operating system. The existing privacy policy continues to apply.
