import { BadRequestException, Injectable } from '@nestjs/common'
import { InjectEntityManager, InjectRepository } from '@nestjs/typeorm'
import Redis from 'ioredis'
import { EntityManager, In, Repository } from 'typeorm'
import { InjectRedis } from '~/common/decorators/inject-redis.decorator'

import { BusinessException } from '~/common/exceptions/biz.exception'

import { ErrorEnum } from '~/constants/error-code.constant'
import { ROOT_ROLE_ID, ROOT_USER_ID, SYS_USER_INITPASSWORD } from '~/constants/system.constant'
import { genAuthPermKey, genAuthPVKey, genAuthTokenKey, genOnlineUserKey } from '~/helper/genRedisKey'
import { paginate } from '~/helper/paginate'

import { Pagination } from '~/helper/paginate/pagination'
import { AccountUpdateDto } from '~/modules/auth/dto/account.dto'
import { RegisterDto } from '~/modules/auth/dto/auth.dto'
import { containing } from '~/shared/database/query.util'
import { QQService } from '~/shared/helper/qq.service'

import { hashPassword, verifyPassword } from '~/utils'

import { AccessTokenEntity } from '../auth/entities/access-token.entity'
import { DeptEntity } from '../system/dept/dept.entity'
import { ParamConfigService } from '../system/param-config/param-config.service'
import { RoleEntity } from '../system/role/role.entity'

import { UserStatus } from './constant'
import { assertDemoAdminAccountProtected, assertDemoAdminProfileChange, isDemoAdminProtectionEnabled } from './demo-admin.util'
import { PasswordUpdateDto } from './dto/password.dto'
import { UserDto, UserQueryDto, UserUpdateDto } from './dto/user.dto'
import { UserEntity } from './user.entity'
import { AccountInfo } from './user.model'

@Injectable()
export class UserService {
  constructor(
    @InjectRedis()
    private readonly redis: Redis,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(RoleEntity)
    private readonly roleRepository: Repository<RoleEntity>,
    @InjectRepository(AccessTokenEntity)
    private readonly accessTokenRepository: Repository<AccessTokenEntity>,
    @InjectEntityManager() private entityManager: EntityManager,
    private readonly paramConfigService: ParamConfigService,
    private readonly qqService: QQService,
  ) {}

  /**
   * 校验密码。旧数据是 md5(password + psalt)，通过后就地换成 scrypt，并清空 psalt。
   * 这只是存储格式升级，口令没变，不能去动 passwordVersion，否则这次登录会把其它端踢下线。
   */
  async verifyPassword(user: UserEntity, password: string): Promise<boolean> {
    const { valid, needsRehash } = await verifyPassword(password, user.password, user.psalt)
    if (valid && needsRehash)
      await this.userRepository.update(user.id, { password: await hashPassword(password), psalt: '' })
    return valid
  }

  async findUserById(id: number): Promise<UserEntity | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .where({
        id,
        status: UserStatus.Enabled,
      })
      .getOne()
  }

  async findUserByUserName(username: string): Promise<UserEntity | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .where({
        username,
        status: UserStatus.Enabled,
      })
      .getOne()
  }

  /**
   * 获取用户信息
   * @param uid user id
   */
  async getAccountInfo(uid: number): Promise<AccountInfo> {
    const user = await this.userRepository.findOneBy({ id: uid })
    if (!user)
      throw new BusinessException(ErrorEnum.USER_NOT_FOUND)

    return AccountInfo.from(user)
  }

  /**
   * 更新个人信息
   */
  async updateAccountInfo(uid: number, info: AccountUpdateDto): Promise<void> {
    const user = await this.userRepository.findOneBy({ id: uid })
    if (!user)
      throw new BusinessException(ErrorEnum.USER_NOT_FOUND)

    const data: Partial<UserEntity> = {
      ...(info.nickname
        ? { nickname: info.nickname }
        : null),
      ...(info.avatar
        ? { avatar: info.avatar }
        : null),
      ...(info.email
        ? { email: info.email }
        : null),
      ...(info.phone
        ? { phone: info.phone }
        : null),
      ...(info.qq
        ? { qq: info.qq }
        : null),
      ...(info.remark
        ? { remark: info.remark }
        : null),
    }

    if (!info.avatar && info.qq) {
      // 如果qq不等于原qq，则更新qq头像
      if (info.qq !== user.qq)
        data.avatar = this.qqService.getAvatar(info.qq)
    }

    await this.userRepository.update(uid, data)
  }

  /**
   * 更改密码
   */
  async updatePassword(uid: number, dto: PasswordUpdateDto): Promise<void> {
    const user = await this.userRepository.findOneBy({ id: uid })
    if (!user)
      throw new BusinessException(ErrorEnum.USER_NOT_FOUND)

    // 演示环境先拒绝，避免用旧密码是否匹配来探测内置管理员口令
    assertDemoAdminAccountProtected(user)

    const { valid } = await verifyPassword(dto.oldPassword, user.password, user.psalt)
    if (!valid)
      throw new BusinessException(ErrorEnum.PASSWORD_MISMATCH)

    await this.userRepository.update({ id: uid }, { password: await hashPassword(dto.newPassword), psalt: '' })
    await this.upgradePasswordV(user.id)
  }

  /**
   * 直接更改密码
   */
  async forceUpdatePassword(uid: number, password: string): Promise<void> {
    const user = await this.userRepository.findOneBy({ id: uid })
    if (!user)
      throw new BusinessException(ErrorEnum.USER_NOT_FOUND)

    // 用户管理重置密码、以及 AuthService.resetPassword 都走这里
    assertDemoAdminAccountProtected(user)

    await this.userRepository.update({ id: uid }, { password: await hashPassword(password), psalt: '' })
    await this.upgradePasswordV(user.id)
  }

  /**
   * 增加系统用户，如果返回false则表示已存在该用户
   */
  async create({
    username,
    password,
    roleIds,
    deptId,
    ...data
  }: UserDto): Promise<void> {
    if (await this.userRepository.existsBy({ username }))
      throw new BusinessException(ErrorEnum.SYSTEM_USER_EXISTS)

    const plainPassword = password
      || await this.paramConfigService.findValueByKey(SYS_USER_INITPASSWORD)
      || '123456'

    await this.entityManager.transaction(async (manager) => {
      const u = manager.create(UserEntity, {
        username,
        password: await hashPassword(plainPassword),
        ...data,
        psalt: '',
        roles: roleIds?.length
          ? await manager.findBy(RoleEntity, {
              id: In(roleIds),
            })
          : [],
        // TypeORM 1 不再忽略 where 中的 undefined，未选择部门时不能直接查询；部门 id 无效时报错而不是静默建成无部门用户
        dept: deptId
          ? await manager.findOneByOrFail(DeptEntity, { id: deptId })
          : null,
      })

      await manager.save(u)
    })
  }

  /**
   * 更新用户信息
   */
  async update(
    id: number,
    dto: UserUpdateDto,
  ): Promise<void> {
    const { password, deptId, roleIds, status, ...data } = dto

    // 开关关闭时不额外查库，避免改变非演示环境的更新路径
    if (isDemoAdminProtectionEnabled()) {
      const current = await this.userRepository.findOneBy({ id })
      assertDemoAdminProfileChange(current, dto)
    }

    await this.entityManager.transaction(async (manager) => {
      if (password) {
        // forceUpdatePassword 用的是 userRepository，不在这个事务里。
        // 密码、版本号和令牌吊销会马上提交，后面的资料更新失败也不会撤回去。
        await this.forceUpdatePassword(id, password)
      }

      await manager.update(UserEntity, id, {
        ...data,
        status,
      })

      const user = await manager
        .createQueryBuilder(UserEntity, 'user')
        .leftJoinAndSelect('user.roles', 'roles')
        .leftJoinAndSelect('user.dept', 'dept')
        .where('user.id = :id', { id })
        .getOneOrFail()
      if (roleIds) {
        await manager
          .createQueryBuilder()
          .relation(UserEntity, 'roles')
          .of(id)
          .addAndRemove(roleIds, user.roles)
      }
      if (deptId) {
        await manager
          .createQueryBuilder()
          .relation(UserEntity, 'dept')
          .of(id)
          .set(deptId)
      }

      if (status === UserStatus.Disable) {
        // 禁用后马上清登录态，不等访问令牌自己过期。吊销同样不在这个事务里。
        await this.forbidden(id)
      }
    })
  }

  /**
   * 查找用户信息
   * @param id 用户id
   */
  async info(id: number): Promise<UserEntity> {
    const user = await this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.roles', 'roles')
      .leftJoinAndSelect('user.dept', 'dept')
      .where('user.id = :id', { id })
      .getOne()

    if (!user)
      throw new BusinessException(ErrorEnum.USER_NOT_FOUND)

    return user
  }

  /**
   * 根据ID列表删除用户
   */
  async delete(userIds: number[]): Promise<void | never> {
    if (isDemoAdminProtectionEnabled())
      await this.rejectProtectedDemoAdmin(userIds)

    const rootUserId = await this.findRootUserId()
    if (userIds.includes(rootUserId))
      throw new BadRequestException('不能删除root用户!')

    await this.userRepository.delete(userIds)
  }

  /** 演示环境不允许删掉内置管理员，否则公开账号会直接失效 */
  private async rejectProtectedDemoAdmin(userIds: number[]): Promise<void> {
    if (userIds.some(id => Number(id) === ROOT_USER_ID))
      assertDemoAdminAccountProtected({ id: ROOT_USER_ID })

    if (userIds.length === 0)
      return

    const users = await this.userRepository.findBy({
      id: In(userIds),
    })
    for (const user of users)
      assertDemoAdminAccountProtected(user)
  }

  /**
   * 查找超管的用户ID
   */
  async findRootUserId(): Promise<number> {
    const user = await this.userRepository.findOneByOrFail({
      roles: { id: ROOT_ROLE_ID },
    })
    return user.id
  }

  /**
   * 查询用户列表
   */
  async list({
    page,
    pageSize,
    username,
    nickname,
    deptId,
    email,
    status,
  }: UserQueryDto): Promise<Pagination<UserEntity>> {
    const queryBuilder = this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.dept', 'dept')
      .leftJoinAndSelect('user.roles', 'role')
      // .where('user.id NOT IN (:...ids)', { ids: [rootUserId, uid] })
      .where({
        ...(username
          ? {
              username: containing(username),
            }
          : null),
        ...(nickname
          ? {
              nickname: containing(nickname),
            }
          : null),
        ...(email
          ? {
              email: containing(email),
            }
          : null),
        ...(status != null
          ? { status }
          : null),
      })

    if (deptId)
      queryBuilder.andWhere('dept.id = :deptId', { deptId })

    return paginate<UserEntity>(queryBuilder, {
      page,
      pageSize,
    })
  }

  /**
   * 让用户的全部登录状态失效（禁用用户、单端登录下退出）
   */
  async forbidden(uid: number): Promise<void> {
    await this.multiForbidden([uid])
  }

  async multiForbidden(uids: number[]): Promise<void> {
    if (!uids?.length)
      return

    await this.redis.del(uids.flatMap(uid => [
      genAuthTokenKey(uid),
      genAuthPermKey(uid),
    ]))
    await Promise.all(uids.map(uid => this.revokeTokens(uid)))
  }

  /**
   * 改密之后让旧令牌失效。先把版本号加一，再删库里的令牌。
   * 顺序不能反：删库失败时，守卫仍会因为 pv 对不上而拒绝旧 JWT。
   */
  async upgradePasswordV(uid: number): Promise<void> {
    await this.redis.incr(genAuthPVKey(uid))
    await this.revokeTokens(uid)
  }

  /**
   * 读取密码版本号，不存在时初始化为 1。
   * 版本号只增不减：若登录时重置，修改密码前签发的令牌会重新生效。
   */
  async getPasswordVersion(uid: number): Promise<number> {
    const key = genAuthPVKey(uid)
    await this.redis.set(key, 1, 'NX')
    return Number(await this.redis.get(key))
  }

  /**
   * 只读密码版本，没有 key 时返回 null。
   * 守卫和刷新必须走这里。如果改用 getPasswordVersion，Redis 丢过版本号时会被初始化成 1，改密前的令牌就复活了。
   */
  async peekPasswordVersion(uid: number): Promise<string | null> {
    return this.redis.get(genAuthPVKey(uid))
  }

  /** 删除用户已签发的访问令牌（刷新令牌由外键级联删除）及其在线记录 */
  private async revokeTokens(uid: number): Promise<void> {
    const tokens = await this.accessTokenRepository.find({
      where: {
        user: { id: uid },
      },
      select: { id: true },
    })
    if (!tokens.length)
      return

    await this.accessTokenRepository.delete(tokens.map(t => t.id))
    await this.redis.del(tokens.map(t => genOnlineUserKey(t.id)))
  }

  /**
   * 判断用户名是否存在
   */
  async exist(username: string) {
    if (await this.userRepository.existsBy({ username }))
      throw new BusinessException(ErrorEnum.SYSTEM_USER_EXISTS)

    return true
  }

  /**
   * 注册
   */
  async register({ username, password }: RegisterDto): Promise<void> {
    if (await this.userRepository.existsBy({ username }))
      throw new BusinessException(ErrorEnum.SYSTEM_USER_EXISTS)

    await this.userRepository.save(this.userRepository.create({
      username,
      password: await hashPassword(password),
      status: UserStatus.Enabled,
      psalt: '',
    }))
  }
}
