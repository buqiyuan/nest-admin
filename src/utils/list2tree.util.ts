interface TreeLike {
  children?: TreeLike[]
}

/**
 * 原地删除树中所有空的 children 数组，前端树组件据此把节点渲染成叶子而不是可展开的空目录
 */
export function deleteEmptyChildren<T extends TreeLike>(nodes: T[] | undefined): void {
  nodes?.forEach((node) => {
    if (node.children?.length === 0)
      delete node.children
    else
      deleteEmptyChildren(node.children)
  })
}
