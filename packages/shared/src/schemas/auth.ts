import { z } from 'zod';
import { ROLES } from '../permissions';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido'),
  password: z.string().min(1, 'Informe a senha'),
  tenantSlug: z.string().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Cadastro self-service: cria a empresa (no nicho escolhido) e o usuário administrador. */
export const signupSchema = z.object({
  vertical: z.string().min(1, 'Escolha o nicho do seu negócio'),
  companyName: z.string().trim().min(2, 'Informe o nome da empresa').max(120),
  name: z.string().trim().min(2, 'Informe seu nome').max(120),
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido'),
  phone: z.string().trim().max(20).optional().nullable(),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres').max(100),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido'),
  tenantSlug: z.string().optional(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Link inválido'),
  password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres'),
});

export const userSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  role: z.enum(ROLES, { errorMap: () => ({ message: 'Selecione o perfil' }) }),
  active: z.boolean().default(true),
  password: z.string().min(6, 'Mínimo de 6 caracteres').optional().or(z.literal('')),
  /** acesso ao bloco de notas privado (liberado pelo administrador) */
  privateNotesEnabled: z.boolean().default(false),
});
export type UserInput = z.infer<typeof userSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual'),
  newPassword: z.string().min(6, 'A nova senha deve ter pelo menos 6 caracteres'),
});

// ── Bloco de notas privado (conteúdo cifrado no navegador; o servidor só guarda texto cifrado) ──
const b64 = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9+/=]+$/, 'Formato inválido');
export const NOTE_KDF_MIN_ITERATIONS = 100_000;
export const noteVaultSchema = z.object({
  salt: b64(64),
  iterations: z.number().int().min(NOTE_KDF_MIN_ITERATIONS).max(5_000_000),
  verifier: b64(512),
});
export const privateNoteSchema = z.object({ ciphertext: b64(1_400_000) });
export const noteVaultRekeySchema = noteVaultSchema.extend({
  notes: z.array(z.object({ id: z.string().min(1), ciphertext: b64(1_400_000) })).max(2000),
});
export const noteVaultResetSchema = z.object({ password: z.string().min(1, 'Informe a senha da sua conta') });
