# 完整版主题封面

源码和 XPI 均包含六款主题。五张非官方角色封面存放在 `src/content/assets/characters/`，原创「阅微原色」封面位于 `src/content/assets/yuewei-cover.svg`。明日香、碇真嗣、绫波丽、蜘蛛侠和奇异博士均配备人物插画、全画布氛围底色与主题底纹。可在「设置 → 主题外观」选择。

角色名称、可识别形象和商标的相关权利属于各自权利人。MIT 许可证覆盖贡献者有权许可的软件及文档。角色形象及相关商标的再利用依其权利人的授权。

五张人物封面均为 1280×720 横向 WebP，将人物视觉焦点与双眼放在画面偏右、纵向约 42% 处，左侧保留宁静深色负空间供标题排版，适配宽窄侧栏与设置页主题缩略图。如需自定义替换，覆盖 `src/content/assets/characters/<id>.webp` 并更新主题预览图 `docs/screens/themes-full.webp` 后重新打包即可。

运行以下命令即可从完整源码构建插件。

```sh
python scripts/build.py
```

安装 `dist/yuewei-0.2.0.xpi` 后，可在设置中选择主题。运行 `python scripts/package_release.py` 可重建 GitHub 发布材料。
