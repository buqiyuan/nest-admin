import { HttpStatus, NotAcceptableException, Param, ParseIntPipe } from '@nestjs/common'

/** 路径里的 id。不是整数时返回 406，不走校验管线的 422。 */
export function IdParam() {
  return Param('id', new ParseIntPipe({
    errorHttpStatusCode: HttpStatus.NOT_ACCEPTABLE,
    exceptionFactory: (_error) => {
      throw new NotAcceptableException('id 格式不正确')
    },
  }))
}
