import fs from 'fs';
import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { MulterError } from 'multer';
import { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors';
import { env } from '../config/env';

const send = (res: Response, status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  res.status(status).json({ error: { code, message, ...extra } });

export const errorHandler = (err: any, req: Request, res: Response, _next: NextFunction): void => {
  // Se o pedido falhou depois de um upload, apaga o ficheiro órfão
  if (req.file?.path) fs.rm(req.file.path, { force: true }, () => undefined);

  if (err instanceof ZodError) {
    send(res, 400, 'VALIDATION_ERROR', err.issues[0]?.message || 'Dados inválidos', {
      details: err.issues.map((e) => ({ field: e.path.join('.'), message: e.message })),
    });
    return;
  }

  if (err instanceof MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE' ? 'O ficheiro é demasiado grande.' : 'Erro no carregamento do ficheiro.';
    send(res, 400, err.code, message);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return void send(res, 409, 'CONFLICT', 'Já existe um registo com esse valor.');
    if (err.code === 'P2025') return void send(res, 404, 'NOT_FOUND', 'Registo não encontrado.');
    if (err.code === 'P2034') {
      return void send(res, 409, 'CONCURRENT_UPDATE', 'Outra operação alterou estes dados ao mesmo tempo. Tenta novamente.');
    }
    console.error('[DB]', err.code, err.message);
    // A mensagem do Prisma pode expor nomes de tabelas/colunas: nunca a devolvemos ao cliente
    return void send(res, 400, 'DATABASE_ERROR', 'Não foi possível concluir a operação.');
  }

  if (err?.type === 'entity.parse.failed') return void send(res, 400, 'INVALID_JSON', 'Pedido inválido.');
  if (err?.type === 'entity.too.large') return void send(res, 413, 'PAYLOAD_TOO_LARGE', 'Pedido demasiado grande.');

  const status: number = err instanceof AppError ? err.statusCode : err?.statusCode || err?.status || 500;
  if (status >= 500) console.error('💥 Unhandled Error:', err);

  const isClientError = status < 500;
  send(
    res,
    status,
    isClientError ? err?.code || 'BAD_REQUEST' : 'INTERNAL_SERVER_ERROR',
    isClientError ? err?.message || 'Pedido inválido.' : 'Ocorreu um erro inesperado. Tenta novamente.',
    env.NODE_ENV === 'development' && !isClientError ? { stack: err?.stack } : {}
  );
};
