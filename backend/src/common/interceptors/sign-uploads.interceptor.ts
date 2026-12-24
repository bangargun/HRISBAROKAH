import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { isUploadPath, signUploadPath } from '../utils/signed-upload.util';

/** Setiap path /uploads/... di jawaban API menjadi alamat bertanda tangan (lihat signed-upload.util). */
export function signUploads(value: unknown): unknown {
  if (typeof value === 'string') return isUploadPath(value) ? signUploadPath(value) : value;
  if (!value || typeof value !== 'object') return value;
  if (!Array.isArray(value)) {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value; // Date, Decimal, Buffer, dll.
  }
  const node = value as Record<string, unknown>;
  for (const key of Object.keys(node)) {
    const signed = signUploads(node[key]);
    if (signed !== node[key]) node[key] = signed;
  }
  return value;
}

@Injectable()
export class SignUploadsInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map(signUploads));
  }
}
