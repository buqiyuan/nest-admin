import fs from 'node:fs/promises'
import path from 'node:path'

import dayjs from 'dayjs'

/** 静态资源根目录（dist 的上一级，即项目根目录下的 public） */
export const PUBLIC_DIR = path.join(__dirname, '../../public')

enum Type {
  IMAGE = '图片',
  TXT = '文档',
  MUSIC = '音乐',
  VIDEO = '视频',
  OTHER = '其他',
}

const FILE_TYPES: [Type, Set<string>][] = [
  [
    Type.IMAGE,
    new Set('bmp dib pcp dif wmf gif jpg tif eps psd cdr iff tga pcd mpt png jpeg webp svg'.split(' ')),
  ],
  [
    Type.TXT,
    new Set('txt doc pdf ppt pps xlsx xls docx'.split(' ')),
  ],
  [
    Type.MUSIC,
    new Set('mp3 wav wma mpa ram ra aac aif m4a'.split(' ')),
  ],
  [
    Type.VIDEO,
    new Set('avi mpg mpe mpeg asf wmv mov qt rm mp4 flv m4v webm ogv ogg'.split(' ')),
  ],
]

export function getFileType(extName: string) {
  const ext = extName.toLowerCase()
  return FILE_TYPES.find(([, exts]) => exts.has(ext))?.[0] ?? Type.OTHER
}

export function getName(fileName: string) {
  return path.parse(fileName).name
}

export function getExtname(fileName: string) {
  return path.extname(fileName).replace('.', '')
}

export function getSize(bytes: number, decimals = 2) {
  if (bytes === 0)
    return '0 Bytes'

  const k = 1024
  const dm = decimals < 0
    ? 0
    : decimals
  const sizes = [
    'B',
    'KB',
    'MB',
    'GB',
    'TB',
    'PB',
    'EB',
    'ZB',
    'YB',
  ]

  const i = Math.floor(Math.log(bytes) / Math.log(k))

  return `${Number.parseFloat((bytes / k ** i).toFixed(dm))} ${sizes[i]}`
}

/**
 * 生成落盘文件名：只保留原文件名的安全字符并追加时间戳，防止路径穿越和同名覆盖
 */
export function fileRename(fileName: string) {
  const { name, ext } = path.parse(path.basename(fileName))
  const safeName = name.replace(/[^\w\u4E00-\u9FA5-]/g, '_').slice(0, 100) || 'file'
  const safeExt = ext.replace(/[^\w.]/g, '')
  const time = dayjs().format('YYYYMMDDHHmmssSSS')
  return `${safeName}-${time}${safeExt}`
}

export function getFilePath(name: string, currentDate: string, type: string) {
  return `/upload/${currentDate}/${type}/${name}`
}

export async function saveLocalFile(buffer: Buffer, name: string, currentDate: string, type: string) {
  const dir = path.join(PUBLIC_DIR, 'upload', currentDate, type)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, name), buffer)
}

/**
 * 删除 public 目录下的文件，路径越出 public 时直接忽略
 */
export async function deleteFile(name: string) {
  const target = path.join(PUBLIC_DIR, name)
  if (!target.startsWith(PUBLIC_DIR + path.sep))
    return
  await fs.rm(target, { force: true })
}
