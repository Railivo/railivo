import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export const ReqMeta = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestMeta => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return {
      ip: request.clientIp ?? request.ip ?? null,
      userAgent: request.get('user-agent')?.slice(0, 500) ?? null,
    };
  },
);
