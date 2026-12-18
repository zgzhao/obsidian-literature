# Obsidian-literature：Obsidian 文献管理器

Obsidian 文献管理插件：文献条目、PDF 附件、阅读笔记与 OCR 文本，全部以普通文件形式存放在仓库内的 `literatures/` 目录，随仓库一起同步、备份和版本管理。

- 插件 ID：`obsidian-literature`
- 显示名：Literature
- 当前版本：见 `manifest.json`
- 最低 Obsidian 版本：1.0.0
- 平台：桌面端（Windows / macOS / Linux）
- 许可证：GPL-3.0

## 功能

### 文献导入

- 支持 BibTeX / RIS / CNKI 导出文件，以及 PubMed/MEDLINE 纯文本记录（`.nbib` / `.txt`），格式按**内容**识别，不依赖扩展名
- PubMed 在线检索导入；文献图谱可选 Crossref 引用关系连线
- 记录缺标题、作者或年份时跳过；id 重复计入「重复」，不覆盖已有条目
- 可选「导入后删除该文件」：导入完成后把源文件移入系统回收站（仅当至少导入 1 篇时执行）

### 组织与查询

- 分组（父分组查全部、子分组按关键词合并）、标签、「新/修文献」伪分组（本次 Obsidian 启动以来导入或修改的文献）、多栏布局
- 布尔表达式查询：`and` / `or` / 括号 / 引号短语；含正则元字符的关键词按正则匹配
- 大库走 `ripgrep` 子进程搜索，小库或未安装 rg 时回退内存查询，两者语义一致

### 阅读与笔记

- 一篇文献可有多篇阅读笔记；OCR 文本单独存放，支持追加/覆盖
- 通过本地 Ollama 做 AI 分析与 PDF OCR（默认 `localhost:11434`）
- PDF 索引 `literatures/config/pdfIndex.json`：PDF ↔ 文献关联清单，支持手动全库重建

### 引用

- 行内引用 `[@key1; key2]`，`Ctrl+Shift+K` 插入
- `Ctrl+Shift+B` 刷新参考文献块，`Ctrl+Shift+E` 导出格式化文件
- 内置 APA / GB7714 / Vancouver 预设，模板与排序可配置

### 其他

- 生成文献图谱（Canvas）、导出选定文献到其他仓库、批量导出 PDF 附件
- 简体中文 / 繁體中文 / English 三语界面

## 安装

### 手动安装

1. 从仓库的 Releases 页面下载 `main.js`、`manifest.json`、`styles.css`
2. 放入 `<你的仓库>/.obsidian/plugins/obsidian-literature/`
3. 在 Obsidian「设置 → 第三方插件」中关闭安全模式，启用 **Literature**

### 从源码构建

```bash
git clone https://github.com/zgzhao/obsidian-literature.git
cd obsidian-literature
npm install
npm run build
```

把生成的 `main.js` 与 `manifest.json`、`styles.css` 一起复制到插件目录即可。

## 快速上手

1. 点击左侧 ribbon 的库图标，或从命令面板执行「Literature: 打开文献视图」
2. 工具栏「导入文献」选择 BibTeX / RIS / CNKI / PubMed（MEDLINE）文件
3. 在文献列表右键可新建笔记、打开附件、生成图谱、导出等
4. 在任意笔记中按 `Ctrl+Shift+K` 插入当前选中文献的引用

插件首次启动会在仓库根目录创建 `literatures/`，并扫描已有 PDF 建立索引。所有内容都是普通 Markdown / JSON / PDF 文件，可以直接用 Git 管理整个文献库。

## 数据布局

```
<vault>/
└── literatures/
    ├── entries/{year}/{id}.md      # 文献条目（frontmatter）
    ├── entries/_unknown/           # 年份缺失的条目
    ├── pdfs/{id}-s{n}.pdf          # PDF 附件
    ├── notes/{id}@notes-{n}.md     # 阅读笔记（可多篇）
    ├── notes/{id}@ocr.md           # OCR 文本
    ├── data/{id}/                  # 附加数据集
    ├── canvas/                     # 文献图谱
    └── config/                     # 分组、标签、布局、PDF 索引等配置
```

- 文献 id 形如 `2021-Smith-abc123`，同时用作 Citekey
- 配置项：`config/groups.json`、`tags.json`、`views.json`、`settings.json`、`pdfIndex.json`、`ollama.json`
- 条目仍有 PDF 或数据集附件时，删除会被拒绝；删除条目不会自动删除附件文件

## 可选依赖

| 依赖 | 用途 | 缺失时 |
| :--- | :--- | :--- |
| `ripgrep`（`rg`） | 大库全文搜索加速 | 回退内存查询，结果一致 |
| Ollama | AI 分析、OCR | 相关按钮提示不可用 |
| `pdftoppm`（poppler） | OCR 的 PDF 转图 | OCR 不可用 |
| Electron 桌面能力 | 导出 PDF、打开附件、回收站 | 仅桌面端提供 |

## 隐私

- 文献数据只写入当前仓库的 `literatures/` 目录
- AI 分析与 OCR 请求发往本机 Ollama，不经过第三方服务
- PubMed / Crossref 检索需要联网；PubMed API Key 仅保存在插件 `data.json` 中
- 插件不收集遥测

## 开发

```bash
npm install
npm run typecheck   # tsc --noEmit
npm run build       # 生产构建，生成 main.js
npm run dev         # 带 inline sourcemap 的构建
```

发布新版本时同步修改 `package.json`、`manifest.json` 和 `versions.json` 的版本号，重新构建 `main.js`，提交后打与版本号同名的 tag（如 `1.0.15`）。推送 tag 会触发 GitHub Actions 构建并创建 Release，附带 `main.js`、`manifest.json`、`styles.css`。

## 已知限制

- 仅支持桌面端：插件在模块加载阶段使用 Node/Electron 能力，移动端会在加载时失败
- 暂无自动化测试，验证方式为 `npm run typecheck` 加手动测试
- 删除文献前需先处理其附件；插件不会级联删除 PDF 或数据集

## 许可证

Copyright (C) 2026 ZG Zhao

本项目以 GNU General Public License v3.0 发布，全文见 [LICENSE](LICENSE)。
