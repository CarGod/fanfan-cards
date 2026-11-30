# 翻翻词卡 v2.6.3 提交回执

2026-11-30，Chrome Web Store 已接收现有翻翻词卡条目 `ejhmidlnfffkpolnaiflfaojgfbngjba` 的 X 推文译文链接可点击修复。提交时已确认勾选审核通过后自动发布（`Publish automatically after it has passed review`）。

- 提交状态从 “Submitting item...” 更新为顶部 `Status: Pending review`，状态页 Draft 面板显示 “This draft is pending review.”。包管理页显示送审草稿为 `2.6.3`，当前公开版为 `2.6.2`，权限列表无新增变化。
- 上传的 `fanfan-cards-v2.6.3.zip` 从已合入远程 `main` 的 `v2.6.3` 标签构建，修复提交为 `13c24e0df9e6ef06278045d532b21c6f8bbd1f44`，发版提交为 `d5051c9fc1251a262cbb740807b64d4886ba05f7`。包大小为 7,251,172 字节，SHA-256 为 `4efc6263fcaf6aad1ea7b44745d071735703fc7e3d1fd39a9c9ea8d533596f73`。
- 类型检查、110 个测试文件的 1,096 项测试、构建、manifest 校验与解包冒烟测试全部通过。
- Ego Lite 在真实推文 `https://x.com/__NopiA/status/2126994600896115043?s=20` 上使用新构建的 `dist/assets/content.js` 复测：`▼BOOTH:` 后的 `nopia31.booth.pm/items/7726034` 正确重建为蓝色可点击 `<a>`（`href="https://t.co/Y3Y0ioWld5"`, `target="_blank"`），实点在新标签页正常打开 `https://nopia31.booth.pm/items/7726034`。

[开发者后台审核状态](https://chrome.google.com/webstore/devconsole/0e3e4b0a-d4df-48f7-8d09-7467825e69e8/ejhmidlnfffkpolnaiflfaojgfbngjba/edit/status) · [公开商店条目](https://chromewebstore.google.com/detail/ejhmidlnfffkpolnaiflfaojgfbngjba)
