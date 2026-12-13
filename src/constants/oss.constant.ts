export const OSS_CONFIG = 'admin_module:qiniu_config'
export const OSS_API = 'http://api.qiniu.com'

// 目录分隔符
export const NETDISK_DELIMITER = '/'
export const NETDISK_LIMIT = 100
export const NETDISK_HANDLE_MAX_ITEM = 1000
export const NETDISK_COPY_SUFFIX = '的副本'
/** 网盘单个文件的上传上限（字节） */
export const NETDISK_MAX_UPLOAD_SIZE = 10 * 1024 ** 2

/** 七牛 stat：没有这个条目。不是服务故障。 */
export const QINIU_STATUS_NOT_FOUND = 612

/** 七牛 batch：同一批里有的成功、有的失败，整批不能当成成功。 */
export const QINIU_STATUS_PARTIAL = 298
