# 发布阅微完整版

本仓库发行适用于 Zotero 10 的阅微完整版。本次发布标签为 `v0.2.2`。GitHub Releases 的安装附件是 `yuewei-0.2.2.xpi`。

## 构建和验证

在源码根目录运行以下命令。需要 Python 3.9+ 和 Node.js 22+。

```sh
python scripts/package_release.py
```

脚本从文件白名单生成源码 ZIP，在临时目录解包后，运行默认构建命令及离线测试，并逐字节比对两个 XPI。提交到 GitHub 后，相同流程会在 Actions 中运行。

| 生成位置 | 用途 |
| --- | --- |
| `release/full-assets/yuewei-0.2.2.xpi` | Zotero 安装包 |
| `release/full-assets/updates.json` | Zotero 原生更新清单，指向本次发布的 XPI |
| `release/full-assets/SHA256SUMS.txt` | 校验 XPI 与更新清单 |
| `release/yuewei-full-source-0.2.2.zip` | 含全部五张人物封面和原色主题的完整源码 |
| `release/SHA256SUMS.txt` | 核验本地源码 ZIP 和安装包 |

如需创建可直接上传的源码目录，可在打包命令末尾加 `--export-tree release/github-full`。首次导出请使用空目录。已初始化的 Git 仓库请从工作树直接提交。

## 发布到 GitHub

1. 将完整源码提交到目标仓库的 `main` 分支，确认根目录包含 `src/`、`ARTWORK.md` 和 `.github/workflows/ci.yml`。网页上传也可先解压完整源码 ZIP，再上传其内容。
2. 在目标提交创建或推送 `v0.2.2` 标签。在 **Releases → Draft a new release** 选择该标签，标题填写「阅微 0.2.2 完整版」。可直接复制本版本的[发行说明](releases/v0.2.2.md)。
3. 在草稿 Release 中上传 `full-assets/` 里的 XPI、`updates.json` 和 `SHA256SUMS.txt`，确认三项均已到位后发布为 Latest。Zotero 通过固定的 `releases/latest/download/updates.json` 地址获取清单，再下载清单内指定版本的 XPI 并核验 SHA-256。

在 Windows 中运行 `Get-FileHash -Algorithm SHA256 yuewei-0.2.2.xpi`，或在 Linux 的下载目录运行 `sha256sum -c SHA256SUMS.txt`，即可对照发布的哈希值。

## 后续版本

同步更新 `src/manifest.json`、`package.json`、更新日志和 `docs/releases/` 中对应版本的发行说明。清单的插件 ID 用于覆盖升级。每次发布稳定版都需要随包上传新生成的更新清单。
