# 翻翻词卡 v2.6.5 提交回执

2026-12-13，Chrome Web Store 已接收现有翻翻词卡条目 `ejhmidlnfffkpolnaiflfaojgfbngjba` 的读音质量升级（真人词典音频优先 + 高质量离线选声兜底）与配置目录完整相对路径展示更新。提交时已确认勾选审核通过后自动发布（`Publish automatically after it has passed review`）。

- 提交回执弹窗为 “Your extension was submitted for review”，顶部状态更新为 `Status: Pending review`，状态页 Draft 面板显示 “This draft is pending review.”。包管理页显示送审草稿为 `2.6.5`，当前公开版为 `2.6.3`。
- 隐私面板 `Host permission justification` 已补充 `dict.youdao.com` 仅用于拉取单词读音音频（不携带 Cookie、不发送页面内容）的说明（962/1,000 字符），且公开隐私政策 `docs/PRIVACY.md` 已同步更新至 `main`。
- 上传的 `fanfan-cards-v2.6.5.zip` 从已合入远程 `main` 的 `v2.6.5` 标签构建（读音修复提交 `edad099bf64250dda5dabfe3ee31b873154db5b5`，配置路径展示提交 `2dbaa9d593084e0ca5b50c7404929f41834a514f`，发版提交 `185aa1fd4753555b00cfecad58668fb04ca0a386`）。包大小为 7,255,961 字节，SHA-256 为 `612e20951ac927e09403efc3df5cc4cfa879f1a6d51d2d1939713085b7b2d425`。
- 类型检查、112 个测试文件的 1,114 项测试、生产构建、manifest/i18n 校验与解包冒烟测试全部通过；编译产物后台处理器实测有道美音接口返回有效 ID3 MP3，无效词与长句平滑降级。

[开发者后台审核状态](https://chrome.google.com/webstore/devconsole/0e3e4b0a-d4df-48f7-8d09-7467825e69e8/ejhmidlnfffkpolnaiflfaojgfbngjba/edit/status) · [公开商店条目](https://chromewebstore.google.com/detail/ejhmidlnfffkpolnaiflfaojgfbngjba)
