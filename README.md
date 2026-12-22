# TOPMAX网址导航

用于集中打开和切换公司内网网站的聚合首页，基于 React、TypeScript 和 Radix Themes 构建。首页支持业务、开发、运维和外站多选分类，点开网站后通过顶部标签栏直接切换，并支持网页全屏查看。

## 快速启动

使用 Node.js 24.15+（24.x，本机 24.19.0）与 pnpm 11.25.0。已安装对应 pnpm 时可跳过第一行。

```sh
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm dev
```

按终端输出访问开发地址，默认 http://localhost:5173 。

| 用途            | 固定版本                                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 前端            | React / React DOM 19.3.1，Radix Themes 3.3.0，Radix React Icons 1.3.2                                                                                             |
| 编译            | Vite 8.4.5，@vitejs/plugin-react 6.3.1，TypeScript 6.0.3                                                                                                          |
| 类型            | @types/react 19.3.4，@types/react-dom 19.3.0，@types/node 24.19.5                                                                                                 |
| 测试            | Vitest / @vitest/coverage-v8 5.1.2，jsdom 31.3.0                                                                                                                  |
| Testing Library | react 16.3.3，dom 10.4.2，jest-dom 8.0.0，user-event 14.6.15                                                                                                      |
| 质量            | ESLint 10.17.0，@eslint/js 10.0.1，typescript-eslint 8.77.0，eslint-plugin-react-hooks 7.1.1，eslint-plugin-react-refresh 0.5.8，globals 17.15.1，Prettier 3.10.3 |

两个 Radix 包的 peer 范围均覆盖 React 19。typescript-eslint 8.77.0 要求 TypeScript >=4.8.4 且 <6.1.0，因此选择 6.0.3。pnpm-workspace.yaml 保存 pnpm 为近期发布的固定版本生成的发布时间例外。

## 使用说明

- **首页浏览与多选分类**：首页默认使用深色模式，可在顶栏切换浅色或深色。按可视范围自动加载 1280 × 800 网站缩略预览；支持「全部、业务、开发、运维、外站」多选筛选及关键词搜索，点击「全部打开」或「打开 (N)」即可批量打开，已有标签会自动复用。
- **局域网扫描**：点击「扫描局域网」可自动探测当前局域网内的常见 Web 端口（支持 `/20` 到 `/32` 网段如 `192.168.0.0/22`、IP 范围及逗号分隔多网段），自动读取网站标题与图标，支持单个或批量添加到首页。
- **搜索框直达**：在搜索框输入 `192.168.1.20:8080` 或完整网址后回车，可直接打开页面。未收录的网址会以临时标签打开，需要保存时可在「更多 → 添加到首页」中收录；关闭临时标签不会留在首页。
- **多标签管理**：点击标签切换，中键或点击 `×` 关闭单个标签；标签聚焦时可用左右方向键、Home、End 和 Delete 操作。点击「已开标签」菜单可切换网站、关闭其他或关闭全部标签。
- **快速切换与网页全屏**：按 Ctrl+K（macOS 为 ⌘K）或点击顶栏「快速切换」打开面板，支持上下键选择与回车打开，输入“首页”或“home”可返回首页。点击「网页全屏」会铺满浏览器窗口并隐藏顶栏，底部悬浮栏支持切站、刷新、收起和退出（也可按 Esc 退出）。
- **状态保持与本地存储**：切换标签会保留页面内的输入和滚动位置；仅在刷新、修改网址、关闭标签或刷新整个页面时重新加载。自定义网站、深浅主题和已开标签保存在浏览器的 `localStorage`（键名 `web-home:v1`）。

## 演示与接入真实网站

默认自带八个可交互演示页（配置在 `src/config/sites.ts`，页面位于 `public/demo/`），卡片中显示的 `*.intra.example.com` 仅作展示。点击「添加网站」支持填写完整网址或以单个斜杠开头的相对路径，可多选分类或添加新分类；输入同源或局域网网址时，会自动读取网页标题和图标（需运行开发服务或 `pnpm lan-server`，仅限局域网和本机地址）。

在网站卡片标题右侧（桌面端悬停显示、移动端常驻）可编辑或在新窗口打开。删除和「更多 → 恢复默认网站」都需要二次确认。

统一部署时，修改 `src/config/sites.ts` 中的 `defaultSites` 后重新构建即可，每项使用唯一的字母数字、下划线或连字符 ID：

```ts
{
  id: 'jenkins',
  name: 'Jenkins CI',
  group: '开发',
  groups: ['开发', '运维'],
  url: 'https://ci.intra.example.com/',
  favicon: '/demo/icons/jenkins.svg',
  description: '持续集成与自动化构建',
  mode: 'iframe',
}
```

浏览器已有自定义记录时，会优先使用本地列表。若目标网站禁止被 iframe 嵌入（如设置了 `X-Frame-Options` 或 CSP `frame-ancestors`），可将打开方式设为 `mode: 'external'`，或在打开后通过顶部提示栏点击「新窗口打开」或「设为新窗口打开」。

## 目录

```text
src/main.tsx          入口与全局样式
src/App.tsx           工作台、主题与标签状态
src/workspace.ts      本地存储校验、读写和关闭标签逻辑
src/components/       站点导航、局域网扫描、编辑、标签栏、全屏控制、速切和环境配置
server/lan-scanner.mjs 局域网 Web 自动发现与标题/图标代理（Vite 中间件与独立服务）
src/config/sites.ts   默认站点、地址校验和搜索
public/demo/          八个可交互的本地演示站
src/config/env.ts     配置解析和环境判断
src/test/setup.ts     jsdom 初始化与用例清理
src/**/*.test.*       环境配置与组件交互测试
vite.config.ts        路径别名、代理、构建选项
vite.config.test.ts   代理前缀与完整 API 地址的配置测试
vitest.config.ts      复用 Vite 配置并设置覆盖率
Jenkinsfile           构建、归档与可选部署
Dockerfile            多阶段镜像
deploy/nginx.conf     静态站点配置
```

Vite、Vitest 和 TypeScript 统一使用 `@/` 引用 `src/` 下的模块。

## 环境与构建

| 模式        | 启动                     | 构建                              | 开发代理              | Mock / 环境标识 / Source map |
| ----------- | ------------------------ | --------------------------------- | --------------------- | ---------------------------- |
| development | `pnpm dev`               | `pnpm build:dev`                  | http://localhost:8080 | 开 / 开 / 开                 |
| test        | `pnpm dev:test`          | `pnpm build:test`                 | http://localhost:8081 | 关 / 开 / 开                 |
| production  | `pnpm preview`（先构建） | `pnpm build` 或 `pnpm build:prod` | 关闭                  | 关 / 关 / 关                 |

每次构建覆盖 `dist/`。预览测试版先执行 `pnpm build:test`，再执行 `pnpm preview:test`。预览直接使用已有产物。

`.env` 提供默认值，`.env.development`、`.env.test` 和 `.env.production` 按模式覆盖。本机可参考 `.env.example` 创建 `.env.development.local` 等文件。已有进程环境变量优先。修改后重启开发服务或重新构建。所有 `VITE_` 变量都可能出现在浏览器产物中，请只填写公开配置。

- `VITE_APP_TITLE` 控制应用名称，`VITE_APP_ENV` 确定环境，非法值回退到 Vite 模式，最后回退到 production。
- `VITE_API_BASE_URL` 默认 `/api`。配置 `VITE_API_PROXY_TARGET` 后，Vite 以相对路径作为代理前缀，去除末尾的斜杠。例如 `/v2/` 会将 `/v2/users` 原路径转发给代理目标。完整 HTTP(S) 地址、协议相对地址、根路径 `/` 或空代理目标均关闭开发代理。生产接口由网关转发或构建时填写完整地址。
- `VITE_ENABLE_MOCK` 展示 Mock 开关状态，示例页使用本地配置，未接入模拟接口。`VITE_SHOW_ENV_BANNER` 作为历史配置在「环境信息」中展示。两者支持 true/false、1/0、yes/no 和 on/off，忽略大小写。

## 质量与测试

- `pnpm typecheck`、`pnpm lint`、`pnpm format:check` 分别检查类型、ESLint 规则与格式。`pnpm lint:fix` 和 `pnpm format` 自动修复。
- `pnpm test` 监听变化，`pnpm test:run` 单次运行，`pnpm test:coverage` 同时生成 V8 覆盖率。`pnpm test:ci` 还生成 `reports/junit.xml`。
- `coverage/index.html` 可查看逐行覆盖率，`coverage/lcov.info` 可供分析工具读取。统计应用组件及配置逻辑，排除入口、类型声明与测试文件。

## Docker

```sh
docker build --build-arg BUILD_MODE=test -t web-home:test .
docker run --rm -p 8088:80 web-home:test
```

`BUILD_MODE` 支持 development、test、production，默认 production。访问 http://localhost:8088/ 或检查 `/healthz`。Nginx 提供 SPA 回退、gzip、带哈希资源一年缓存和 HTML 重新验证。

## Jenkins

1. 使用 Linux 构建节点和来自 SCM 的流水线，分支选 `main`，脚本路径填 `Jenkinsfile`。需要 Declarative Pipeline、Git、GitHub、Credentials Binding 和 SSH Credentials 插件。流水线将测试报告 `reports/junit.xml` 作为构建产物归档。首次运行后，GitHub 的推送事件可触发 `githubPush()`。
2. 构建优先使用节点上的 Node.js 24 或更高版本和 Corepack，项目推荐 Node.js 24.15 以上的 24.x 版本。缺少任一条件时，节点通过 Docker 以构建用户身份运行 `node:24-alpine`。两种方式都使用工作区内的 `.ci/` 缓存和项目指定的 pnpm。节点还需要 Git、tar、sha256sum、Bash、SSH、SCP 和 curl。
3. 默认 `ACTION=deploy`、`DEPLOY_ENV=prod`。流水线按锁文件安装依赖，检查类型、代码和格式，运行测试，再构建并归档 `release/web-home-<环境>-<提交短哈希>-<构建号>.tar.gz` 和对应的 `.sha256`。`SKIP_TESTS` 可跳过测试。`ACTION=build-only` 在归档后结束。
4. `DEPLOY_ENV` 选择 prod、test 或 dev 构建模式。发布目标由 `DEPLOY_HOST`、`DEPLOY_PORT`、`DEPLOY_DIR` 和 `PUBLIC_HEALTH_URL` 指定，默认发布到 `192.168.3.253:22` 的 `/opt/1panel/www/sites/web-home`。发布其他环境时请同时核对目标参数。使用 SSH 用户名和私钥凭据 `web-home-deploy-ssh`，也可以通过 `SSH_CREDENTIAL_ID` 指定。节点可设置 `KNOWN_HOSTS_FILE` 指向已核对的主机公钥文件，默认首次连接接受新主机公钥。
5. 部署用户需要站点目录的写权限，目标 Linux 主机需要 Bash、flock 和 GNU 命令行工具。`deploy/jenkins-remote.sh` 校验包和首页后，原子切换相对软链接 `current`。`KEEP_RELEASES` 默认保留 5 版，包含当前版本。`ACTION=rollback` 直接切换到当前版本以外最近发布的版本。发布和回滚后都检查 `http://192.168.3.253/healthz` 是否返回 `ok`。
6. 1Panel 使用独立 IP 站点模板 `deploy/openresty-web-home.conf`。启用前确认站点目录在容器内挂载为 `/www/sites/web-home`，且 OpenResty 可读取 `current/index.html`。
