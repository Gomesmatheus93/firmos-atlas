import { Prisma } from '@prisma/client';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new AppError(400, 'REQUISICAO_INVALIDA', msg, details);
/** Substantivos femininos usados nas mensagens (concordância de "encontrado/encontrada"). */
const FEMININE = new Set(['Categoria', 'Compra', 'Entrega', 'Instalação', 'Linha de estoque', 'Ordem de produção', 'Conta', 'Conta financeira', 'Movimentação', 'Nota']);
export const notFound = (what = 'Registro') => new AppError(404, 'NAO_ENCONTRADO', `${what} não ${FEMININE.has(what) ? 'encontrada' : 'encontrado'}.`);
export const forbidden = (msg = 'Você não tem permissão para esta ação.') => new AppError(403, 'SEM_PERMISSAO', msg);
export const unauthorized = (msg = 'Sessão expirada. Entre novamente.') => new AppError(401, 'NAO_AUTENTICADO', msg);
export const conflict = (msg: string, details?: unknown) => new AppError(409, 'CONFLITO', msg, details);
export const businessRule = (msg: string, details?: unknown) => new AppError(422, 'REGRA_DE_NEGOCIO', msg, details);

const FIELD_LABELS: Record<string, string> = { sku: 'código/SKU', email: 'e-mail', slug: 'identificador', number: 'número' };

export function errorHandler(err: FastifyError | Error, req: FastifyRequest, reply: FastifyReply) {
  if (err instanceof AppError) {
    return reply.status(err.status).send({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.');
      if (!fields[key]) fields[key] = issue.message;
    }
    const first = err.issues[0];
    return reply.status(400).send({
      error: {
        code: 'VALIDACAO',
        message: first ? `Dados inválidos: ${first.message}` : 'Dados inválidos.',
        details: { fields },
      },
    });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = ((err.meta?.target as string[]) ?? []).filter((t) => t !== 'tenantId');
      const label = target.map((t) => FIELD_LABELS[t] ?? t).join(', ');
      return reply
        .status(409)
        .send({ error: { code: 'DUPLICADO', message: `Já existe um registro com este ${label || 'valor'}.` } });
    }
    if (err.code === 'P2025') {
      return reply.status(404).send({ error: { code: 'NAO_ENCONTRADO', message: 'Registro não encontrado.' } });
    }
    if (err.code === 'P2003') {
      return reply.status(409).send({
        error: { code: 'EM_USO', message: 'Este registro está vinculado a outros dados e não pode ser removido.' },
      });
    }
  }
  const fe = err as FastifyError;
  if (fe.statusCode === 429) {
    return reply
      .status(429)
      .send({ error: { code: 'MUITAS_TENTATIVAS', message: 'Muitas tentativas. Aguarde um minuto e tente novamente.' } });
  }
  if (fe.statusCode && fe.statusCode < 500) {
    return reply.status(fe.statusCode).send({ error: { code: fe.code ?? 'ERRO', message: fe.message } });
  }
  req.log.error(err);
  return reply
    .status(500)
    .send({ error: { code: 'ERRO_INTERNO', message: 'Erro interno no servidor. Tente novamente em instantes.' } });
}
