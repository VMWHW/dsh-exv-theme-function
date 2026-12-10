# 第三方素材声明 / Third-party notices

## Minecraft 进食 / 打嗝 / 升级音效

- 文件：`eat1.ogg`、`eat2.ogg`、`eat3.ogg`、`burp.ogg`、`levelup.ogg`。Minecraft 原版音效，资源位置分别是
  `entity.generic.eat`（Eat1–3.ogg）、`entity.player.burp`（Burp.ogg）与 `random.levelup`（Levelup.ogg，经验升级的「叮」）。
- 版权：© Mojang Studios / Microsoft。这些音频**不属于 MIT 代码**。
- 本包只把压缩后的音频（Opus 32 kbps、单声道 48 kHz）以 base64 形式内嵌在 `client.js` 里，
  作为主题自己的扣款 / 打嗝 / 充值提示音使用；**不允许把这段音频单独提取、转存或再分发**。
  需要原始文件请从你自己的 Minecraft 安装里获取，并遵守 Minecraft EULA。
- 主题代码本身仍然是 MIT；以上声明不改变这些音频的版权归属。

## 全局字体替换用到的内嵌字体

本功能只**引用**系统自带字体的名字（Segoe UI / Bahnschrift / Times New Roman / 微软雅黑 / 等线 / 黑体），
不复制这些字体文件。随包带的字体只有下面四支，放在 `fonts/`，由宿主只读路由发给客户端：

- `fonts/borda-medium.otf` —— Borda Medium（Borda-Medium，EXV 的主题字，安装器也内嵌同一支）。字体商用授权归原字体厂商，
  本仓库不转授；仅随 EXV 主题包使用。
- `fonts/fz-dabiaosong-gbk.ttf` —— 方正大标宋_GBK（方正字库商用字体，安装器内嵌同一支）。
- `fonts/fz-songsan-gbk.ttf` —— 方正宋三_GBK（方正字库商用字体）。
- `fonts/fzxidengxian-gbk.ttf` —— 方正细等线_GBK（方正字库商用字体）。

⚠️ 这几支字体**不属于 MIT 代码**。它们只以打包形式随主题分发，**本包不提供任何直接获取内置资源的渠道**：
没有下载入口、没有导出按钮、也没有对外 API；要取出来只能解包 / 反编译主题包，这种情况下责任由解包者自行承担。
本项目是非商业开源项目，与上述字体厂商没有商业关系，也不以此获利。

