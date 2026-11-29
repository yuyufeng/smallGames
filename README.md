# 游戏合集 · smallGames

一组纯前端的 H5（HTML5）网页小游戏合集，面向手机和平板，触屏优先。打开根目录的
`index.html` 即可看到合集首页，点击卡片进入各个游戏。全部为原生
**HTML + CSS + ES-module JavaScript**，无框架、无打包工具、无 npm 依赖，直接作为静态
文件托管即可。

## 目录结构

```
.
├── index.html          # 合集首页（Hub）：展示三张游戏卡片
├── styles/
│   └── hub.css         # 首页样式（复用各游戏的深色主题调色板）
├── super-decoder/      # 超级密码机（经典猜色解谜，从原单游戏仓库迁移而来）
│   ├── index.html
│   ├── src/            # logic.js / ui.js / audio.js / main.js
│   └── styles/style.css
├── cat-engine/         # 猫猫发动机（全新 ASMR 小游戏）
│   ├── index.html
│   ├── src/
│   └── styles/style.css
├── tests/              # 超级密码机纯逻辑的 Node 测试
│   ├── logic.test.mjs
│   └── run.mjs
└── README.md
```

## 游戏一览

- **超级密码机**（`super-decoder/index.html`）：经典 Mastermind 风格的猜色解谜，在
  7 次机会内破解隐藏的 4 色密码，支持间接 / 直接提示与是否允许颜色重复。
- **撸猫**（外部链接 <https://pet-the-cat.pages.dev>）：一只治愈的小猫，摸一摸放松
  一下。首页卡片会在新标签页打开该外部站点，本仓库不包含其任何代码或素材。
- **猫猫发动机**（`cat-engine/index.html`）：可选择 1 到 4 只熟睡的猫咪，用 Web Audio
  合成的低频呼噜声陪你放松的 ASMR 小游戏，无需任何音频素材文件。

## 本地运行

ES 模块在大多数浏览器里无法从 `file://` 路径加载，所以请在仓库根目录用 `http://`
方式提供静态文件，而不要直接双击打开 `index.html`。

在仓库根目录启动一个静态服务器（任选其一）：

```bash
python -m http.server 8080
```

```bash
npx serve
```

然后在浏览器打开 `http://localhost:8080`，即可看到合集首页并进入各游戏。

在真实手机或平板上游玩时，让设备与电脑处于同一网络，访问
`http://<你的电脑IP>:8080` 即可；也可以用桌面浏览器的设备模拟（例如 Chrome
DevTools 的设备工具栏）来模拟手机或平板。

## 运行逻辑测试

超级密码机的纯逻辑带有一套无需浏览器的 Node 测试。游戏迁移到 `super-decoder/`
子目录后，测试文件的导入已指向 `super-decoder/src/logic.js`。在仓库根目录运行：

```bash
node tests/logic.test.mjs
```

全部断言通过时会打印通过 / 失败汇总并以退出码 0 结束（当前为 11 passed, 0 failed）。

## 部署到 GitHub Pages

首页与各游戏之间的所有仓库内链接均为**相对路径**（不以 `/` 开头），因此可以直接部署
到形如 `https://user.github.io/smallGames/` 的子路径下而不会断链。将整个仓库根目录作为
Pages 站点发布即可。
