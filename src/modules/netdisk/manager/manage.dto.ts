import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator'
import { NETDISK_HANDLE_MAX_ITEM } from '~/constants/oss.constant'

import { isEmpty } from '~/utils/is.util'

@ValidatorConstraint({ name: 'IsLegalNameExpression', async: false })
export class IsLegalNameExpression implements ValidatorConstraintInterface {
  validate(value: string) {
    try {
      if (isEmpty(value))
        throw new Error('dir name is empty')

      if (value.includes('/'))
        throw new Error('dir name not allow /')

      return true
    }
    catch {
      return false
    }
  }

  defaultMessage(_args: ValidationArguments) {
    // here you can provide default error message if validation failed
    return 'file or dir name invalid'
  }
}

export class FileOpItem {
  @ApiProperty({
    description: '文件类型',
    enum: ['file', 'dir'],
  })
  @IsString()
  @Matches(/(^file$)|(^dir$)/)
  type: string

  @ApiProperty({ description: '文件名称' })
  @IsString()
  @IsNotEmpty()
  @Validate(IsLegalNameExpression)
  name: string
}

export class GetFileListDto {
  @ApiProperty({ description: '分页标识' })
  @IsOptional()
  @IsString()
  marker: string

  @ApiProperty({ description: '当前路径' })
  @IsString()
  path: string

  @ApiPropertyOptional({ description: '搜索关键字' })
  @Validate(IsLegalNameExpression)
  @ValidateIf(o => !isEmpty(o.key))
  @IsString()
  key: string
}

export class MKDirDto {
  @ApiProperty({ description: '文件夹名称' })
  @IsNotEmpty()
  @IsString()
  @Validate(IsLegalNameExpression)
  dirName: string

  @ApiProperty({ description: '所属路径' })
  @IsString()
  path: string
}

export class RenameDto {
  @ApiProperty({ description: '文件类型' })
  @IsString()
  @Matches(/(^file$)|(^dir$)/)
  type: string

  @ApiProperty({ description: '更改的名称' })
  @IsString()
  @IsNotEmpty()
  @Validate(IsLegalNameExpression)
  toName: string

  @ApiProperty({ description: '原来的名称' })
  @IsString()
  @IsNotEmpty()
  @Validate(IsLegalNameExpression)
  name: string

  @ApiProperty({ description: '路径' })
  @IsString()
  path: string
}

export class FileInfoDto {
  @ApiProperty({ description: '文件名' })
  @IsString()
  @IsNotEmpty()
  @Validate(IsLegalNameExpression)
  name: string

  @ApiProperty({ description: '文件所在路径' })
  @IsString()
  path: string
}

export class DeleteDto {
  @ApiProperty({
    description: '需要操作的文件或文件夹',
    type: [FileOpItem],
  })
  @Type(() => FileOpItem)
  @ArrayMaxSize(NETDISK_HANDLE_MAX_ITEM)
  @ValidateNested({ each: true })
  files: FileOpItem[]

  @ApiProperty({ description: '所在目录' })
  @IsString()
  path: string
}

export class MarkFileDto {
  @ApiProperty({ description: '文件名' })
  @IsString()
  @IsNotEmpty()
  @Validate(IsLegalNameExpression)
  name: string

  @ApiProperty({ description: '文件所在路径' })
  @IsString()
  path: string

  @ApiProperty({ description: '备注信息' })
  @IsString()
  mark: string
}

export class FileOpDto {
  @ApiProperty({
    description: '需要操作的文件或文件夹',
    type: [FileOpItem],
  })
  @Type(() => FileOpItem)
  @ArrayMaxSize(NETDISK_HANDLE_MAX_ITEM)
  @ValidateNested({ each: true })
  files: FileOpItem[]

  @ApiProperty({ description: '操作前的目录' })
  @IsString()
  originPath: string

  @ApiProperty({ description: '操作后的目录' })
  @IsString()
  toPath: string
}

export class UploadTicketDto {
  @ApiProperty({ description: '上传到的目录，根目录为空字符串，其余以 / 结尾' })
  @IsString()
  path: string

  @ApiProperty({ description: '文件名称' })
  @IsString()
  @Validate(IsLegalNameExpression)
  name: string

  @ApiProperty({ description: '文件大小（字节）' })
  @IsInt()
  @Min(0)
  size: number

  @ApiProperty({ description: '文件 MIME 类型，未知时传 application/octet-stream' })
  @IsString()
  @IsNotEmpty()
  mimeType: string
}
