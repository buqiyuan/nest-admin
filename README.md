# nest-admin

[![OpenRepos](https://img.shields.io/endpoint?url=https://openrepos.org/status/nest-admin.openrepos.org.json&style=flat-square)](https://nest-admin.openrepos.org/) ![commit activity](https://img.shields.io/github/commit-activity/m/buqiyuan/nest-admin) ![license](https://img.shields.io/github/license/buqiyuan/nest-admin) ![repo size](https://img.shields.io/github/repo-size/buqiyuan/nest-admin) ![top language](https://img.shields.io/github/languages/top/buqiyuan/nest-admin)

**基于 NestJs + TypeScript + TypeORM + Redis + MySql + Vue3 + Ant Design Vue 编写的一款简单高效的前后端分离的权限管理系统。希望这个项目在全栈的路上能够帮助到你。**

- 前端项目地址：[传送门](https://github.com/buqiyuan/vue3-antdv-admin)

## 演示地址

当前公开演示：

- 前端：<https://vue3-antdv-admin.pages.dev>
- 接口：<https://nest-admin-api.pages.dev>
- Swagger：<https://nest-admin-api.pages.dev/api-docs/>

前端配合上面的接口使用。演示环境账号见下方表格。

## 项目启动前的准备工作

- sql 文件：[/deploy/sql/nest_admin.sql](https://github.com/buqiyuan/nest-admin/tree/main/deploy/sql/nest_admin.sql) 用于数据库初始化
- 项目相关配置，如：配置 mysql 和 redis 连接
  - 公共配置: [.env](https://github.com/buqiyuan/nest-admin/blob/main/.env)
  - 开发环境模板: [.env.development.example](https://github.com/buqiyuan/nest-admin/blob/main/.env.development.example)
  - 生产环境模板: [.env.production.example](https://github.com/buqiyuan/nest-admin/blob/main/.env.production.example)

`.env.development` 与 `.env.production` 已加入 `.gitignore`，不会再随仓库分发密钥。首次启动前复制模板并填写密钥：

```bash
cp .env.development.example .env.development
cp .env.production.example .env.production
openssl rand -base64 48   # JWT_SECRET
openssl rand -base64 48   # REFRESH_TOKEN_SECRET
```

`JWT_SECRET` 和 `REFRESH_TOKEN_SECRET` 必须各自设置为至少 32 位的随机字符串。缺失、为空、短于 32 位，或仍使用已知占位值时，进程会拒绝启动。已经部署过的环境在升级后必须轮换这两个密钥，并重新拉取或构建镜像；旧的登录令牌会因此失效。仓库历史里出现过的 SMTP 授权码也应在邮件服务商处作废。

接口权限使用数据库里的当前角色，不信任 JWT 中的 `roles`。未写入 `user_access_tokens` 的令牌会被拒绝。仍保存在该表中的已签发令牌，在过期、退出登录或密钥轮换之前继续有效。

## 环境要求

- `nodejs` `24.11`+
- `docker` `20.x`+ ，其中 `docker compose`版本需要 `2.17.0`+
- `mysql` `8.x`+，`redis` `6.2`+（验证码使用 `GETDEL`）
- 使用 [`pnpm`](https://pnpm.io/zh/) `12` 安装项目依赖（版本由 `packageManager` 字段锁定，执行 `corepack enable` 即可）

## 技术栈

| 分类 | 选型 |
| --- | --- |
| 框架 | NestJS 12，HTTP 层使用官方 `@nestjs/platform-node` |
| ORM | TypeORM 1 + MySQL（`mysql2`） |
| 缓存 / 限流 | Redis（`ioredis`），接口缓存基于 cache-manager 7，限流计数存放在 Redis，多实例共享 |
| 队列 / 定时任务 | BullMQ Job Scheduler，系统定时任务与用户任务均为分布式调度，多实例只执行一次 |
| 认证 | `@nestjs/jwt` 自定义守卫（无 passport），scrypt 密码哈希，旧 md5 密码登录时自动升级 |
| 日志 | `nestjs-pino`，开发环境 `pino-pretty`，生产输出 JSON 到 stdout，可选按天滚动文件 |
| 配置 | `@nestjs/config` + Zod 启动时校验全部环境变量 |
| 实时通信 | Socket.IO Redis adapter；SSE 通过 Redis Pub/Sub 跨实例推送 |
| 健康检查 | `@nestjs/terminus`，`/api/health/live` 存活探针、`/api/health/ready` 就绪探针（数据库 + Redis） |
| 测试 / 规范 | Vitest、ESLint（`@antfu/eslint-config`）、TypeScript 6 |

演示环境账号密码：

|   账号    |  密码  |    权限    |
| :-------: | :----: | :--------: |
| admin | a123456 | 超级管理员 |

公开演示请设置 `DEMO_MODE=true`（`IS_DEMO=true` 同样会锁定该账号）。开启后不能修改内置管理员 `admin`（用户 id 为 1）的用户名或密码，也不能禁用或删除该账号，接口返回「演示环境不允许修改管理员账号或密码」。其它账号仍按原逻辑处理。变量未设置或为 `false` / `0` 时不做这层限制。`IS_DEMO=true` 还会拒绝除 GET、登录和刷新令牌以外的写请求。

> 所有新建的用户初始密码都为 a123456

本地部署账号密码：

|   账号    |  密码  |    权限    |
| :-------: | :----: | :--------: |
| admin | a123456 | 超级管理员 |

## 快速体验

先按上一节复制 `.env.production` 并写入足够长的 `JWT_SECRET` / `REFRESH_TOKEN_SECRET`。未配置密钥时服务会启动失败。

启动成功后，通过 <http://localhost:7001/api-docs/> 访问。

只构建后端镜像时，在仓库根目录执行。`PROJECT_DIR` 默认为 `/nest-admin`，不需要额外的 build-arg。要改安装路径时再加上 `--build-arg PROJECT_DIR=/your-path`。`docker compose` 构建时仍从 `.env` 读取 `PROJECT_DIR`。

```bash
docker build -t web-api .
```

镜像启动时会等待 `DB_HOST`（默认 `mysql`）的 `${DB_PORT:-3306}`，执行迁移后以单进程运行 `node dist/main.js`。需要更多算力时请增加容器副本数，而不是在容器内开 cluster；限流、缓存、定时任务、SSE、WebSocket 均已支持多实例。生产镜像不包含 devDependency `cross-env`，因此迁移直接调用 `typeorm` CLI，而不是 `pnpm migration:run`。`JWT_SECRET` 和 `REFRESH_TOKEN_SECRET` 需要在运行时注入，不要写进镜像。

compose 会把 `./logs` 与 `./__data/upload` 挂载进容器，分别保存滚动日志与本地上传文件；并对应用配置了基于 `/api/health/ready` 的健康检查。

```bash
pnpm docker:up
# or
docker compose --env-file .env --env-file .env.production up -d --no-build
```

停止并删除所有容器

```bash
pnpm docker:down
# or
docker compose --env-file .env --env-file .env.production down
```

删除镜像

```bash
pnpm docker:rmi
# or
docker rmi buqiyuan/nest-admin-server:stable
```

查看实时日志输出

```bash
pnpm docker:logs
# or
docker compose --env-file .env --env-file .env.production logs -f

```

## 本地开发

- 获取项目代码

```bash
git clone https://github.com/buqiyuan/nest-admin
```

- 【可选】如果你是新手，还不太会搭建`mysql/redis`，你可以使用 `Docker` 启动指定服务供本地开发时使用, 例如（需先复制并填写 `.env.development`）：

```bash
# 启动MySql服务
docker compose --env-file .env --env-file .env.development run -d --service-ports mysql
# 启动Redis服务
docker compose --env-file .env --env-file .env.development run -d --service-ports redis
```

- 安装依赖

```bash
cd nest-admin

pnpm install

```

- 运行
  启动成功后，通过 <http://localhost:7001/api-docs/> 访问。

```bash
pnpm dev
```

- 打包

```bash
pnpm build
```

## 数据库迁移

1. 更新数据库(或初始化数据)

```bash
pnpm migration:run
```

2. 生成迁移

```bash
pnpm migration:generate
```

3. 回滚到最后一次更新

```bash
pnpm migration:revert
```

更多细节，请移步至[官方文档](https://typeorm.io/migrations)

> [!TIP]
> 如果你的`实体类`或`数据库配置`有更新，请执行`pnpm build`后再进行数据库迁移相关操作。TypeORM CLI 使用 `dist/config/data-source.js`，会按 `.env.local`、`.env.${NODE_ENV}`、`.env` 的顺序加载环境变量。

## 从旧版本升级

- 登录、修改密码都会使用 scrypt 重新哈希；旧的 md5 密码在下次成功登录时自动升级，无需迁移脚本。
- 修改密码、禁用账号会立即吊销该用户全部已签发令牌，并递增密码版本号。
- 验证码改为一次性使用（校验后立即删除），前端在登录失败后需要刷新验证码。
- 定时任务由 Bull 迁移到 BullMQ，队列前缀变为 `bullmq`。应用启动时会根据数据库中「运行中」的任务自动重建调度，旧 `bull` 前缀下的 Redis 数据可以手动清理。
- 健康检查接口返回 terminus 标准结构（`status` / `info` / `error` / `details`）。
- 新增环境变量 `CORS_ORIGIN`（默认 `*`，多个来源用逗号分隔）；删除不再使用的 `SWAGGER_VERSION`。

## 系统截图

![系统截图 1](https://s1.ax1x.com/2021/12/11/oTi1nf.png)

![系统截图 2](https://s1.ax1x.com/2021/12/11/oTithj.png)

![系统截图 3](https://s1.ax1x.com/2021/12/11/oTirHU.png)

![系统截图 4](https://s1.ax1x.com/2021/12/11/oTia3n.png)

### 欢迎 Star && PR

**如果项目有帮助到你可以点个 Star 支持下。有更好的实现欢迎 PR。**

### 致谢

- [sf-nest-admin](https://github.com/hackycy/sf-nest-admin)

### LICENSE

[MIT](LICENSE)
