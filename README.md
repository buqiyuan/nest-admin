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
- `mysql` `8.x`+ 或 `PostgreSQL` `13`+（二选一，见[切换到 PostgreSQL](#切换到-postgresql)），`redis` `6.2`+（验证码使用 `GETDEL`）
- 使用 [`pnpm`](https://pnpm.io/zh/) `12` 安装项目依赖（版本由 `packageManager` 字段锁定，执行 `corepack enable` 即可）

## 技术栈

| 分类 | 选型 |
| --- | --- |
| 框架 | NestJS 12，HTTP 层使用官方 `@nestjs/platform-node` |
| ORM | TypeORM 1，MySQL（`mysql2`）/ PostgreSQL（`pg`）通过 `DB_TYPE` 切换，迁移按驱动分别维护 |
| 模块协作 | 跨模块副作用（权限缓存刷新、SSE 通知）通过 `@nestjs/event-emitter` 领域事件解耦，Service 之间无循环依赖 |
| 缓存 / 限流 | Redis（`ioredis`），接口缓存基于 cache-manager 7，限流计数存放在 Redis，多实例共享 |
| 队列 / 定时任务 | BullMQ Job Scheduler，系统定时任务与用户任务均为分布式调度，多实例只执行一次 |
| 认证 | `@nestjs/jwt` 自定义守卫（无 passport），scrypt 密码哈希，旧 md5 密码登录时自动升级 |
| 日志 | `nestjs-pino`，开发环境 `pino-pretty`，生产输出 JSON 到 stdout，可选按天滚动文件 |
| 配置 | `@nestjs/config` + Zod 启动时校验全部环境变量 |
| 实时通信 | Socket.IO Redis adapter；SSE 通过 Redis Pub/Sub 跨实例推送 |
| 健康检查 | `@nestjs/terminus`，`/api/health/live` 存活探针、`/api/health/ready` 就绪探针（数据库 + Redis） |
| 测试 / 规范 | Vitest、ESLint（`@antfu/eslint-config`）、TypeScript 6 `strict`；PR 上跑 lint / 类型检查 / 测试，并在 MySQL 与 PostgreSQL 上各跑一遍迁移 |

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

镜像启动时会等待 `DB_HOST`（默认 `mysql`）的 `DB_PORT`（未设置时 MySQL 为 `3306`，`DB_TYPE=postgres` 时为 `5432`），执行迁移后以单进程运行 `node dist/main.js`。需要更多算力时请增加容器副本数，而不是在容器内开 cluster；限流、缓存、定时任务、SSE、WebSocket 均已支持多实例。生产镜像不包含 devDependency `cross-env`，因此迁移直接调用 `typeorm` CLI，而不是 `pnpm migration:run`。`JWT_SECRET` 和 `REFRESH_TOKEN_SECRET` 需要在运行时注入，不要写进镜像。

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

两种数据库的建表语句与初始数据互不通用，迁移按驱动分目录维护：`src/migrations/mysql/`、`src/migrations/postgres/`。所有命令都根据 `DB_TYPE` 自动选择目录。

1. 更新数据库（或初始化数据）

```bash
pnpm migration:run
```

2. 修改实体后生成迁移（`<name>` 用短横线命名，例如 `add-user-phone`）

```bash
pnpm migration:generate <name>
# 只检查实体与数据库是否一致、不生成文件（CI 使用）
pnpm migration:generate drift --check
```

3. 回滚到最后一次更新

```bash
pnpm migration:revert
```

更多细节，请移步至[官方文档](https://typeorm.io/migrations)

> [!IMPORTANT]
> 实体改动需要在**两种数据库上各生成一次**迁移（切换 `DB_TYPE` 后分别执行 `migration:generate`），CI 会在 MySQL 与 PostgreSQL 上分别跑全部迁移。
>
> 提交前请人工检查生成的 SQL：TypeORM 修改列类型时会生成 `DROP COLUMN` + `ADD COLUMN`，这会清空该列的数据，需要手动改写成 `ALTER TABLE ... MODIFY`（MySQL）或 `ALTER COLUMN ... TYPE`（PostgreSQL），参考 `src/migrations/mysql/1797179674471-portable-column-types.ts`。

> [!TIP]
> 如果你的`实体类`或`数据库配置`有更新，请执行`pnpm build`后再进行数据库迁移相关操作。TypeORM CLI 使用 `dist/config/data-source.js`，会按 `.env.local`、`.env.${NODE_ENV}`、`.env` 的顺序加载环境变量。

### 切换到 PostgreSQL

1. 设置 `DB_TYPE=postgres`，`DB_PORT` / `DB_USERNAME` 未设置时默认为 `5432` / `postgres`。
2. 在空库上执行 `pnpm migration:run`，会建表并写入与 MySQL 版本相同的初始数据（菜单、角色、admin 账号等）。
3. 需要 PostgreSQL 13 及以上版本：uuid 主键使用内置的 `gen_random_uuid()`，不需要超级用户安装扩展。

本地可以用 Docker 起一个实例：

```bash
docker run -d --name nest-admin-postgres -e POSTGRES_PASSWORD=root -e POSTGRES_DB=nest_admin -p 5432:5432 postgres:16-alpine
```

编写新代码时需要注意：

- 实体只能使用两边都支持的列类型（例如状态用 `smallint` 而不是 `tinyint`，时间列省略 `type` 交给 TypeORM 按驱动映射），ESLint 会拦截 MySQL 专属类型。
- 模糊查询使用 `~/shared/database/query.util` 的 `containing()`：PostgreSQL 的 `LIKE` 区分大小写，`containing()` 在两种数据库上都不区分大小写，并会转义用户输入中的 `%` / `_`。
- QueryBuilder 里引用列时写 `'别名.属性名'`（如 `'dict_item.orderNo'`），不要写裸列名：PostgreSQL 会把未加引号的标识符转成小写。

### 网盘存储

网盘通过 `STORAGE_DRIVER` 选择对象存储：`qiniu`（默认，七牛云）或 `s3`（AWS S3 及所有兼容 S3 协议的服务，如 MinIO、RustFS、Cloudflare R2、阿里云 OSS、腾讯云 COS）。配置项见 `.env` 中的 `OSS_*` 与 `S3_*`。

- 上传由浏览器直传到对象存储：前端先调用 `POST /netdisk/manage/upload-ticket` 为每个文件申请凭证，服务端检查同名文件与大小上限（10MB）后签发；S3 驱动会把文件大小签进上传链接，超出的上传会被存储拒绝。
- 使用 S3 时需要在存储桶上为前端域名配置跨域（允许 `PUT`、`GET`，以及请求头 `Content-Type` 与 `x-amz-meta-*`）。
- 用量统计（网盘概览）依赖七牛的统计接口，S3 驱动下返回业务码 `1404`。
- 新增其他存储：继承 `src/modules/netdisk/storage/object-storage.ts` 中的 `ObjectStorage` 实现对象级原语即可，目录语义由 `NetDiskManageService` 统一处理。

本地可以用 RustFS（兼容 S3 的开源对象存储）调试：

```bash
docker run -d --name nest-admin-s3 -p 9000:9000 -e RUSTFS_ACCESS_KEY=admin -e RUSTFS_SECRET_KEY=admin12345 rustfs/rustfs
# .env.local：STORAGE_DRIVER=s3、S3_ENDPOINT=http://127.0.0.1:9000、S3_FORCE_PATH_STYLE=true、S3_ACCESS_KEY_ID=admin、S3_SECRET_ACCESS_KEY=admin12345
```

## 后端约定

- **响应模型**：接口返回 `*.model.ts` 中的响应模型（如 `UserInfo`、`DeptInfo`），由 Controller 通过 `XxxInfo.from(entity)` 显式转换，不直接返回实体；请求 DTO 也不从实体派生。这样表结构调整或更换 ORM 不会改变接口契约，也不会把密码、令牌等关联字段意外带给前端。关联对象只输出 `{ id, name }` 引用。
- **HTTP 动词**：查询用 `GET`（不产生副作用），更新资源用 `PUT /:id`，非幂等的动作用 `POST`（如 `POST /tasks/:id/once`）。
- **审计字段**：继承 `CompleteEntity` 的实体，`create_by` / `update_by` 由 `AuditSubscriber` 在写库时根据当前登录用户自动填写，业务代码不需要传操作人。
- **唯一性**：在 Service 中用 `assertUnique()` 预检并给出具体提示，数据库唯一索引兜底；并发写入撞上唯一索引时，统一返回业务码 `1024`，而不是 500。
- **资源不存在**：查询「必须存在」的记录时使用 `findOneByOrFail` 等 `*OrFail` 方法，全局异常过滤器统一返回业务码 `1107`。
- **业务错误**：`BusinessException` 只接受 `ErrorEnum`，保证每个业务错误都有稳定的错误码。
- **跨模块副作用**：写操作完成后发布领域事件（如 `menu.changed`、`role.changed`），由监听器负责刷新权限缓存、推送 SSE。监听器出错只记录日志，不会让已经成功的写操作返回失败。

## 从旧版本升级

- 登录、修改密码都会使用 scrypt 重新哈希；旧的 md5 密码在下次成功登录时自动升级，无需迁移脚本。
- 修改密码、禁用账号会立即吊销该用户全部已签发令牌，并递增密码版本号。
- 验证码改为一次性使用（校验后立即删除），前端在登录失败后需要刷新验证码。
- 定时任务由 Bull 迁移到 BullMQ，队列前缀变为 `bullmq`。应用启动时会根据数据库中「运行中」的任务自动重建调度，旧 `bull` 前缀下的 Redis 数据可以手动清理。
- 健康检查接口返回 terminus 标准结构（`status` / `info` / `error` / `details`）。
- 新增环境变量 `CORS_ORIGIN`（默认 `*`，多个来源用逗号分隔）；删除不再使用的 `SWAGGER_VERSION`。
- 新增 `DB_TYPE`（`mysql` / `postgres`，默认 `mysql`），已有 MySQL 部署无需修改。MySQL 迁移文件移动到 `src/migrations/mysql/`，TypeORM 按类名记录迁移历史，不会重复执行。
- 新增迁移 `PortableColumnTypes`：把 MySQL 中的状态类列从 `tinyint` 改为 `smallint`，使用 `MODIFY` 原地修改，数据不受影响，部署时随 `migration:run` 自动执行。
- 新增 `DB_ALLOW_PUBLIC_KEY_RETRIEVAL`（仅 MySQL，默认 `false`）。`mysql2` 3.25 起默认禁止在非 TLS 连接上获取服务端 RSA 公钥，MySQL 8 默认的 `caching_sha2_password` 认证在首次连接时需要它，否则会报 `needs the server's RSA public key`。数据库与应用在可信内网（同一台机器或同一个 Docker 网络）时可设为 `true`，跨公网请改用 TLS。仓库自带的 `docker-compose.yml` / `docker-compose.prod.yml` 已默认设为 `true`，可在 `.env.production` 中覆盖。
- 业务错误码调整：删除超级管理员角色返回 `1016`（原为 500），删除仍有用户的角色返回 `1008`，删除仍被角色授权的菜单返回 `1025`，唯一性冲突返回 `1024`（原为参数校验的 400），查询不存在的字典、参数配置等详情返回 `1107`（原为 `data: null`）。
- 接口动词调整（前端 [vue3-antdv-admin](https://github.com/buqiyuan/vue3-antdv-admin) 已同步）：
  - 字典类型、字典项、参数配置的更新由 `POST /:id` 改为 `PUT /:id`
  - 退出登录由 `GET /account/logout` 改为 `POST`
  - 修改资料由 `PUT /account/update` 改为 `PUT /account/profile`
  - 修改密码 `/account/password`、`/system/users/:id/password` 由 `POST` 改为 `PUT`
  - 任务的 `once` / `start` / `stop` 由 `PUT` 改为 `POST`
- 接口返回响应模型而不是实体，部分字段有变化：
  - 用户的 `roles` / `dept` 只包含 `{ id, name }`
  - 部门用 `parentId` 代替 `parent` 对象
  - 任务日志的 `task` 只包含 `{ id, name }`
  - `/account/profile` 新增 `id`，不再返回 `roles`
  - 没有下级的菜单 / 部门不返回 `children`
- 修复：字典项的「排序」此前会被参数白名单过滤掉，从未真正保存；待办列表此前必须传 `value` 才能查询。
- 网盘重构为存储无关：新增 `STORAGE_DRIVER`（默认 `qiniu`，原有七牛配置无需修改），支持 S3 协议。
  - 上传凭证接口由 `GET /netdisk/manage/token` 改为按文件申请的 `POST /netdisk/manage/upload-ticket`。
  - 新增 `GET /netdisk/manage/preview` 获取图片缩略图地址。
  - 文件详情去掉七牛特有的 `type`、`md5` 字段。
  - 修复：重命名文件夹 `a` 时会误改 `ab/` 下的文件；把文件夹复制 / 移动到自身子目录会无限递归，现在返回 `1407`；对不存在的文件操作返回 `1406` 而不是 500。
  - 网盘概览的缓存时间原本误按秒写成 `3600`（cache-manager 7 的单位是毫秒，实际只缓存 3.6 秒），已改为 1 小时。
- `keyv` 升级到 6：接口缓存写入 Redis 时使用绝对过期时间（`PXAT`，需要 Redis 6.2+），键名不再带 `keyv:` 命名空间。升级后旧的缓存键会自然过期，无需处理。
- 新增部门时不传 `parentId` 即为顶级部门（原先会因 TypeORM 1 拒绝 `where` 中的 `undefined` 而报错）；指定的上级部门不存在时返回 `1019`。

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
