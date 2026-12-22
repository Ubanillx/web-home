# TOPMAX网址导航

公司内网网站的聚合首页。Next.js 16.5.3 App Router 提供首页和健康接口，React 19.3.1、TypeScript 和 Radix Themes 负责工作台交互。

## 快速启动

运行环境需要 Node.js 22.12.0 或更高版本，推荐使用 Node.js 24 和 pnpm 11.25.0 构建。

```sh
corepack enable pnpm
pnpm install --frozen-lockfile --strict-peer-dependencies
pnpm dev
```

开发地址默认为 http://localhost:3000 。使用 `pnpm build:prod` 后执行 `pnpm start`，可在本机运行完整的 standalone 产物。

## 使用说明

- **首页浏览与多选分类**：首页默认使用深色模式，可在顶栏切换浅色或深色。按可视范围自动加载 1280 × 800 网站缩略预览；支持「全部、业务、开发、运维、外站」多选筛选及关键词搜索，点击「全部打开」或「打开 (N)」即可批量打开，已有标签会自动复用。
- **局域网扫描**：当前 Next.js 版本保留弹窗，扫描服务尚未接入。已知网址可通过「添加网站」收录。
- **搜索框直达**：在搜索框输入 `192.168.1.20:8080` 或完整网址后回车，可直接打开页面。未收录的网址会以临时标签打开，需要保存时可在「更多 → 添加到首页」中收录；关闭临时标签不会留在首页。
- **多标签管理**：点击标签切换，中键或点击 `×` 关闭单个标签；标签聚焦时可用左右方向键、Home、End 和 Delete 操作。点击「已开标签」菜单可切换网站、关闭其他或关闭全部标签。
- **快速切换与网页全屏**：按 Ctrl+K（macOS 为 ⌘K）或点击顶栏「快速切换」打开面板，支持上下键选择与回车打开，输入“首页”或“home”可返回首页。点击「网页全屏」会铺满浏览器窗口并隐藏顶栏，底部悬浮栏支持切站、刷新、收起和退出（也可按 Esc 退出）。
- **状态保持与本地存储**：切换标签会保留页面内的输入和滚动位置；仅在刷新、修改网址、关闭标签或刷新整个页面时重新加载。自定义网站、深浅主题和已开标签保存在浏览器的 `localStorage`（键名 `web-home:v1`）。

## 演示与接入真实网站

默认自带八个可交互演示页（配置在 `src/config/sites.ts`，页面位于 `public/demo/`），卡片中显示的 `*.intra.example.com` 仅作展示。点击「添加网站」支持填写完整网址或以单个斜杠开头的相对路径，可多选分类或添加新分类；输入同源网址时，会自动读取网页标题和图标。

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

## 环境与构建

| 环境 | 启动            | 构建                              |
| ---- | --------------- | --------------------------------- |
| 开发 | `pnpm dev`      | `pnpm build:dev`                  |
| 测试 | `pnpm dev:test` | `pnpm build:test`                 |
| 生产 | `pnpm start`    | `pnpm build` 或 `pnpm build:prod` |

`.env` 提供默认值，开发、测试和生产分别使用 `.env.development`、`.env.test` 和 `.env.production`。显式指定的进程环境变量优先。开发和测试构建预先加载相应环境文件，Next.js 构建进程仍使用生产模式。`NEXT_PUBLIC_*` 在构建时写入浏览器代码，只填写公开配置。

`src/config/env.ts` 解析应用标题和环境名。环境信息面板还会显示 API 地址、代理目标、Mock 和环境标识配置。内置接口使用同源路径，代理目标仅用于展示。

## 目录与测试

- `src/app/layout.tsx` 引入全局样式及品牌图标。`src/app/page.tsx` 渲染工作台。服务端和浏览器首次渲染使用相同默认值，挂载后读取保存的工作区。
- `src/app/healthz/route.ts` 返回纯文本 `ok`，`src/app/api/health/route.ts` 返回 `{"status":"ok"}`。两者均通过 Node.js 动态响应。
- `pnpm typecheck`、`pnpm lint`、`pnpm format:check` 分别检查类型、代码和格式。`pnpm lint:fix` 和 `pnpm format` 自动修复。
- `pnpm test` 监听文件变化，`pnpm test:run` 单次运行，`pnpm test:coverage` 生成覆盖率。`pnpm test:ci` 同时生成 `reports/junit.xml`。原本地扫描器测试与工作台的模拟数据用例保留在测试套件中。

## Docker

```sh
docker build --build-arg BUILD_MODE=production -t web-home:prod .
docker run --rm -p 8088:3000 web-home:prod
```

`BUILD_MODE` 可选 development、test、production。构建会将 `public/` 与 `.next/static/` 复制进 `.next/standalone/`。运行镜像使用 Node.js 24 Alpine，以 node 用户运行 `server.js`，通过 `/healthz` 检查服务状态。

## Jenkins 与发布

1. 使用 Linux 构建节点和来自 SCM 的流水线，分支选 `main`，脚本路径填 `Jenkinsfile`。需要 Declarative Pipeline、Git、GitHub、Credentials Binding 和 SSH Credentials 插件。流水线将测试报告 `reports/junit.xml` 作为构建产物归档。首次运行后，GitHub 的推送事件可触发 `githubPush()`。
2. 构建优先使用节点上的 Node.js 24 或更高版本和 Corepack，项目推荐 Node.js 24.15 以上的 24.x 版本。缺少任一条件时，节点通过 Docker 以构建用户身份运行 `node:24-alpine`。两种方式都使用工作区内的 `.ci/` 缓存和项目指定的 pnpm。节点还需要 Git、tar、sha256sum、Bash、SSH、SCP 和 curl。
3. 默认 `ACTION=deploy`、`DEPLOY_ENV=prod`。流水线按锁文件安装依赖，检查类型、代码和格式，运行测试，再构建并归档 `release/web-home-<环境>-<提交短哈希>-<构建号>.tar.gz` 和对应的 `.sha256`。`SKIP_TESTS` 可跳过测试。`ACTION=build-only` 在归档后结束。
4. `DEPLOY_ENV` 选择 prod、test 或 dev 构建模式。发布目标由 `DEPLOY_HOST`、`DEPLOY_PORT`、`DEPLOY_DIR` 和 `PUBLIC_HEALTH_URL` 指定，默认发布到 `192.168.3.253:22` 的 `/opt/1panel/www/sites/web-home`。发布其他环境时请同时核对目标参数。使用 SSH 用户名和私钥凭据 `web-home-deploy-ssh`，也可以通过 `SSH_CREDENTIAL_ID` 指定。节点可设置 `KNOWN_HOSTS_FILE` 指向已核对的主机公钥文件，默认首次连接接受新主机公钥。
5. 归档根目录包含 `server.js`、运行时依赖、`.next/`、`public/` 和 `RELEASE.txt`。部署脚本在文件锁内校验 SHA256 和必要文件，原子切换 `current`，重启 `web-home.service` 并在 20 秒内检查本机健康接口。失败时恢复原链接，并重启原有的 Next.js 版本。`previous` 指向上一个通过检查的应用版本。`KEEP_RELEASES` 默认保留 5 版，设为 1 时清除历史应用版本。静态版本单独保留。
6. `deploy/init-web-home.sh` 需要管理员使用 sudo 执行。首次迁移先用 `prepare` 校验 Node、监听端口、OpenResty 网络模式和权限文件，安装并启用服务，将旧静态站点固定到当前静态版本。首个应用版本通过本机检查后，用 `activate` 安装 IP 站点配置，校验并重载 OpenResty。首次切换后需从 80 端口复核首页、`/healthz` 和 `/api/health`。
