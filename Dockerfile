# 遇到网络问题可以配置镜像加速：https://gist.github.com/y0ngb1n/7e8f16af3242c7815e7ca2f0833d3ea6
FROM node:24-slim AS base

# 直接 `docker build -t web-api .` 时不要求额外 build-arg，docker compose 可通过 --build-arg PROJECT_DIR 覆盖
ARG PROJECT_DIR=/nest-admin

# PATH 必须单独一条 ENV：写在同一条里时 $PNPM_HOME 还没生效，结果会变成空前缀
ENV PROJECT_DIR=${PROJECT_DIR} \
    PNPM_HOME="/pnpm" \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    TZ=Asia/Shanghai
ENV PATH="${PNPM_HOME}:${PATH}"

# 与 package.json 的 packageManager 保持一致，预先激活避免非交互构建时 corepack 等待确认
RUN corepack enable && corepack prepare pnpm@12.23.0 --activate

WORKDIR $PROJECT_DIR

# 先只复制依赖清单，源码变化时可复用依赖安装层
# 不使用 RUN --mount 缓存：Ubuntu 自带的 docker.io 往往没有 buildx，legacy builder 遇到 --mount 会直接失败
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --prod --frozen-lockfile

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build

FROM base
ENV NODE_ENV=production \
    APP_PORT=7001

COPY --from=prod-deps $PROJECT_DIR/node_modules ./node_modules
COPY --from=build $PROJECT_DIR/dist ./dist
# 初始化迁移读取 deploy/sql/nest_admin.sql
COPY package.json wait-for-it.sh ./
COPY deploy/sql ./deploy/sql
# public/upload 为本地上传目录、logs 为滚动日志目录，生产环境应挂载为数据卷。
# compose 使用宿主机目录绑定挂载（Docker 自动创建时属主为 root），因此这里不切换为非 root 用户
RUN chmod +x ./wait-for-it.sh && mkdir -p logs public/upload

EXPOSE $APP_PORT

# 先等待数据库就绪并执行迁移，再以单进程启动；水平扩展交给容器编排（多副本），而不是在容器里跑 pm2 cluster
# 未设置 DB_PORT 时按 DB_TYPE 取默认端口（mysql 3306 / postgres 5432），与 src/config/database.config.ts 一致
ENTRYPOINT ["sh", "-c", "DEFAULT_DB_PORT=$([ \"$DB_TYPE\" = postgres ] && echo 5432 || echo 3306); ./wait-for-it.sh ${DB_HOST:-mysql}:${DB_PORT:-$DEFAULT_DB_PORT} -- node ./node_modules/typeorm/cli.js -d ./dist/config/data-source.js migration:run && exec node --enable-source-maps dist/main.js"]

# 启动前复制 .env.production.example 为 .env.production，并设置至少 32 位的随机
# JWT_SECRET 与 REFRESH_TOKEN_SECRET。密钥缺失、过短或仍是已知占位值时，应用会拒绝启动。
