import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository, TreeRepository } from 'typeorm'
import { BusinessException } from '~/common/exceptions/biz.exception'

import { ErrorEnum } from '~/constants/error-code.constant'
import { DeptEntity } from '~/modules/system/dept/dept.entity'
import { UserEntity } from '~/modules/user/user.entity'
import { containing } from '~/shared/database/query.util'
import { deleteEmptyChildren } from '~/utils/list2tree.util'

import { DeptDto, DeptQueryDto } from './dept.dto'

@Injectable()
export class DeptService {
  constructor(
    @InjectRepository(UserEntity)
    private userRepository: Repository<UserEntity>,
    @InjectRepository(DeptEntity)
    private deptRepository: TreeRepository<DeptEntity>,
  ) {}

  async list(): Promise<DeptEntity[]> {
    return this.deptRepository.find({
      order: { orderNo: 'DESC' },
    })
  }

  async info(id: number): Promise<DeptEntity> {
    const dept = await this.deptRepository
      .createQueryBuilder('dept')
      .leftJoinAndSelect('dept.parent', 'parent')
      .where({ id })
      .getOne()

    if (!dept)
      throw new BusinessException(ErrorEnum.DEPARTMENT_NOT_FOUND)

    return dept
  }

  async create({ parentId, ...data }: DeptDto): Promise<void> {
    await this.deptRepository.save({
      ...data,
      parent: await this.findParent(parentId),
    })
  }

  async update(id: number, { parentId, ...data }: DeptDto): Promise<void> {
    const item = await this.deptRepository.findOneByOrFail({ id })

    await this.deptRepository.save({
      ...item,
      ...data,
      parent: await this.findParent(parentId),
    })
  }

  /** 未指定上级时作为顶级部门；TypeORM 1 不允许 where 中出现 undefined，所以不能直接拿 parentId 去查 */
  private async findParent(parentId?: number): Promise<DeptEntity | null> {
    if (!parentId)
      return null
    const parent = await this.deptRepository.findOneBy({ id: parentId })
    if (!parent)
      throw new BusinessException(ErrorEnum.DEPARTMENT_NOT_FOUND)
    return parent
  }

  /** 还有用户或子部门的部门不允许删除 */
  async delete(id: number): Promise<void> {
    if (await this.countUserByDeptId(id) > 0)
      throw new BusinessException(ErrorEnum.DEPARTMENT_HAS_ASSOCIATED_USERS)
    if (await this.countChildDept(id) > 0)
      throw new BusinessException(ErrorEnum.DEPARTMENT_HAS_CHILD_DEPARTMENTS)

    await this.deptRepository.delete(id)
  }

  /**
   * 根据部门查询关联的用户数量
   */
  async countUserByDeptId(id: number): Promise<number> {
    return this.userRepository.countBy({
      dept: { id },
    })
  }

  /**
   * 子部门数量。countDescendants 连自己也算进去，所以要减 1。
   */
  async countChildDept(id: number): Promise<number> {
    const item = await this.deptRepository.findOneByOrFail({ id })
    return (await this.deptRepository.countDescendants(item)) - 1
  }

  /**
   * 获取部门列表树结构
   */
  async getDeptTree(
    uid: number,
    { name }: DeptQueryDto,
  ): Promise<DeptEntity[]> {
    const tree: DeptEntity[] = []

    if (name) {
      const deptList = await this.deptRepository.findBy({
        name: containing(name),
      })

      for (const dept of deptList) {
        const deptTree = await this.deptRepository.findDescendantsTree(dept)
        tree.push(deptTree)
      }

      deleteEmptyChildren(tree)

      return tree
    }

    // 列表只展开有限层。depth 2 表示根下面再带两级，部门一多时不把整棵树一次塞给前端。
    // 按名称搜时不限制深度，否则命中节点的下级会丢。
    const deptTree = await this.deptRepository.findTrees({
      depth: 2,
      relations: ['parent'],
    })

    deleteEmptyChildren(deptTree)

    return deptTree
  }
}
