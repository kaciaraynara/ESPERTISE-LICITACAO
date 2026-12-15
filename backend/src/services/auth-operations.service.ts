import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'crypto';
import axios from 'axios';
import { getJwtSecret } from '../shared/runtime-config';
import { getCommercialPlanConfig } from '../config/plan-features';
import { consultarCnpjOficial, inferirPorteERegimeReceita } from './cnpj.service';
import { isValidPasswordHash, logAuthEvent, normalizeAuthEmail } from './auth.service';
import { prisma } from '../database/prisma';
import { ApiError } from '../shared/errors/ApiError';
import { invalidateCompanyContextCache } from '../shared/middlewares/auth.middleware';
import { invalidateUserPlanCache } from './plans/plan-guard.service';

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '30d';
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 10);
const LGPD_TERMS_VERSION = process.env.LGPD_TERMS_VERSION?.trim() || '1.0';
const SUPER_ADMIN_EMAILS = new Set(
  (process.env.SUPER_ADMIN_EMAILS || 'admin@expertise.com.br,kaciaraynara@gmail.com,raynaraadsunifor@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

export type AuthUser = {
  id: string;
  tenant_id: string;
  email: string;
  nome: string | null;
  apelido?: string | null;
  telefone: string | null;
  plano: string;
  planType?: string | null;
  permissoes?: string[];
  email_verificado: boolean;
  ultimo_acesso: string | null;
  created_at: string;
  role?: 'fornecedor' | 'admin' | 'super_admin' | string;
  isAdmin?: boolean;
  is_admin?: boolean;
  oab_numero?: string | null;
  oab_uf?: string | null;
  crc_numero?: string | null;
  crc_uf?: string | null;
  company_id?: string | null;
  company?: {
    id: string;
    razaoSocial: string;
    nomeFantasia: string | null;
    cnpj: string;
    uf: string | null;
    municipio: string | null;
    cep?: string | null;
    logradouro?: string | null;
    bairro?: string | null;
    endereco?: string | null;
    telefone?: string | null;
    email?: string | null;
    porte?: string | null;
    cnaePrincipal?: string | null;
    cnae_principal?: string | null;
    palavrasChave?: string[];
    nicho?: string[];
    regioes?: string[];
    radarTiposObjeto?: string[];
    radarIncluirSemClassificacao?: boolean;
  } | null;
  isTrialActive?: boolean;
  trialEndsAt?: string | null;
  daysLeftTrial?: number | null;
};

export type TokenClaims = AuthUser & {
  token_type: 'access' | 'refresh';
};

export class AuthOperationsService {
  public hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  public buildPublicUser(user: any, primaryCompany?: any): AuthUser {
    const resolvedCompany = primaryCompany
      ? (() => {
          const enderecoParts = [
            primaryCompany.logradouro,
            primaryCompany.bairro,
            primaryCompany.municipio,
            primaryCompany.uf,
            primaryCompany.cep,
          ]
            .map((p) => (typeof p === 'string' ? p.trim() : ''))
            .filter(Boolean);
          return {
            id: String(primaryCompany.id),
            razaoSocial: String(primaryCompany.razaoSocial || primaryCompany.razao_social || 'Empresa'),
            nomeFantasia: primaryCompany.nomeFantasia ?? primaryCompany.nome_fantasia ?? null,
            cnpj: String(primaryCompany.cnpj || ''),
            uf: primaryCompany.uf ?? null,
            municipio: primaryCompany.municipio ?? null,
            cep: primaryCompany.cep ?? null,
            logradouro: primaryCompany.logradouro ?? null,
            bairro: primaryCompany.bairro ?? null,
            endereco: enderecoParts.length > 0 ? enderecoParts.join(', ') : null,
            telefone: primaryCompany.telefone ?? user.telefone ?? null,
            email: primaryCompany.email ?? normalizeAuthEmail(user.emailNormalized || user.email),
            porte: primaryCompany.porte ?? null,
            cnaePrincipal: primaryCompany.cnaePrincipal ?? null,
            cnae_principal: primaryCompany.cnaePrincipal ?? null,
            palavrasChave: Array.isArray(primaryCompany.palavrasChave) ? primaryCompany.palavrasChave : [],
            nicho: Array.isArray(primaryCompany.nicho) ? primaryCompany.nicho : [],
            regioes: Array.isArray(primaryCompany.regioes) ? primaryCompany.regioes : [],
            radarTiposObjeto: Array.isArray(primaryCompany.radarTiposObjeto) ? primaryCompany.radarTiposObjeto : [],
            radarIncluirSemClassificacao: primaryCompany.radarIncluirSemClassificacao ?? true,
          };
        })()
      : null;

    const fallbackTrialEndsAt = user.createdAt
      ? new Date(new Date(user.createdAt).getTime() + 5 * 24 * 60 * 60 * 1000)
      : null;
    const rawTrialEndsAt = user.trialEndsAt || primaryCompany?.trialEndsAt || fallbackTrialEndsAt;
    const isTrialActive = Boolean(rawTrialEndsAt && new Date(rawTrialEndsAt) > new Date());
    const trialEndsAtIso = rawTrialEndsAt ? new Date(rawTrialEndsAt).toISOString() : null;
    const daysLeftTrial = isTrialActive
      ? Math.min(5, Math.max(1, Math.ceil((new Date(rawTrialEndsAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24))))
      : 0;

    // Se o trial estiver ativo (5 dias de teste), o usuário possui acesso completo com todas as ferramentas
    const effectivePlan = isTrialActive ? 'master' : (user.planType || user.plano);
    const planConfig = getCommercialPlanConfig(effectivePlan);

    const normalizedEmail = normalizeAuthEmail(user.emailNormalized || user.email);
    const isSuperAdmin = SUPER_ADMIN_EMAILS.has(normalizedEmail);

    return {
      id: user.id,
      tenant_id: user.tenantId,
      email: normalizedEmail,
      apelido: user.apelido ?? null,
      nome: user.nome,
      telefone: user.telefone,
      plano: isTrialActive ? 'master' : user.plano,
      planType: isTrialActive ? 'MASTER' : (user.planType ?? planConfig.prismaPlanType),
      permissoes: [...planConfig.features],
      email_verificado: user.emailVerificado,
      ultimo_acesso: user.ultimoAcesso ? user.ultimoAcesso.toISOString() : null,
      created_at: user.createdAt.toISOString(),
      role: isSuperAdmin ? 'super_admin' : user.role,
      isAdmin: isSuperAdmin,
      is_admin: isSuperAdmin,
      oab_numero: user.oabNumero ?? null,
      oab_uf: user.oabUf ?? null,
      crc_numero: user.crcNumero ?? null,
      crc_uf: user.crcUf ?? null,
      company_id: resolvedCompany?.id ?? null,
      company: resolvedCompany,
      isTrialActive,
      trialEndsAt: trialEndsAtIso,
      daysLeftTrial,
    };
  }

  public issueTokens(user: AuthUser) {
    const jwtSecret = getJwtSecret();

    const accessPayload: TokenClaims = { ...user, token_type: 'access' };
    const refreshPayload: TokenClaims = { ...user, token_type: 'refresh' };

    const accessToken = jwt.sign(accessPayload, jwtSecret, {
      expiresIn: JWT_EXPIRES_IN as any,
      jwtid: randomUUID(),
    });
    const refreshToken = jwt.sign(refreshPayload, jwtSecret, {
      expiresIn: JWT_REFRESH_EXPIRES_IN as any,
      jwtid: randomUUID(),
    });

    return {
      accessToken,
      refreshToken,
      accessExpiresAt: this.resolveTokenExpiry(accessToken),
      refreshExpiresAt: this.resolveTokenExpiry(refreshToken),
    };
  }

  public resolveTokenExpiry(token: string) {
    const decoded = jwt.decode(token) as jwt.JwtPayload | null;
    return decoded?.exp ? new Date(decoded.exp * 1000).toISOString() : new Date(Date.now() + 30 * 86400000).toISOString();
  }

  async registerUser(validatedData: any) {
    const {
      apelido,
      email,
      nome,
      senha,
      telefone,
      aceite_lgpd,
      cnpj,
    } = validatedData;
    const emailNormalized = normalizeAuthEmail(email);

    const existingUser = await prisma.user.findUnique({
      where: { emailNormalized },
      select: { id: true },
    });
    if (existingUser) {
      throw new ApiError(
        'Já existe uma conta com este email.',
        409,
        'EMAIL_ALREADY_EXISTS',
      );
    }

    const cleanCnpj = String(cnpj || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanCnpj.length > 0 && (cleanCnpj.length !== 14 || /^([A-Z0-9])\1{13}$/.test(cleanCnpj))) {
      throw new ApiError('Informe um CNPJ válido com 14 caracteres alfanuméricos.', 400, 'CNPJ_INVALID');
    }

    const manualRazao = (
      validatedData.razao_social ||
      validatedData.razoesocial ||
      validatedData.razaoSocial ||
      ''
    ).trim();

    const manualFantasia = (
      validatedData.nome_fantasia ||
      validatedData.nomeFantasia ||
      manualRazao ||
      ''
    ).trim();

    const manualCnae = (
      validatedData.cnaePrincipal ||
      validatedData.cnae_principal ||
      ''
    ).trim();

    const manualNicho = Array.from(
      new Set(
        [
          ...(Array.isArray(validatedData.cnaesSecundarios) ? validatedData.cnaesSecundarios : []),
          ...(Array.isArray(validatedData.cnaes_secundarios) ? validatedData.cnaes_secundarios : []),
          ...(Array.isArray(validatedData.nicho) ? validatedData.nicho : []),
        ]
          .map((item) => String(item || '').trim())
          .filter(Boolean),
      ),
    );

    let empresaOficial: {
      cnpj: string;
      razao_social: string;
      nome_fantasia: string | null;
      municipio: string | null;
      uf: string | null;
      cnae_principal: string | null;
      status: string | null;
      nicho: string[];
    };

    if (cleanCnpj.length === 14) {
      try {
        const jaTemEmpresa = Boolean((validatedData.razao_social || validatedData.razaoSocial) && (validatedData.cnae_principal || validatedData.cnaePrincipal) && validatedData.uf);
        const oficial: any = jaTemEmpresa
          ? {
              status: 'ATIVA',
              razao_social: String(validatedData.razao_social || validatedData.razaoSocial || '').trim(),
              nome_fantasia: validatedData.nome_fantasia || validatedData.nomeFantasia || null,
              municipio: validatedData.municipio || null,
              uf: validatedData.uf,
              cnae_principal: validatedData.cnae_principal || validatedData.cnaePrincipal,
            }
          : await consultarCnpjOficial(cleanCnpj);
        const oficialInapto = /INAPTA|BAIXADA|NULA|SUSPENSA/i.test(String(oficial.status || ''));

        if (oficialInapto) {
          empresaOficial = {
            cnpj: cleanCnpj,
            razao_social: manualRazao || `Empresa ${cleanCnpj}`,
            nome_fantasia: manualFantasia || manualRazao || null,
            municipio: validatedData.municipio?.trim() || null,
            uf: validatedData.uf ? String(validatedData.uf).trim().slice(0, 2).toUpperCase() : null,
            cnae_principal: manualCnae || null,
            status: oficial.status || 'INAPTA',
            nicho: manualNicho,
          };
        } else {
          empresaOficial = {
            cnpj: cleanCnpj,
            razao_social: manualRazao || oficial.razao_social?.trim() || `Empresa ${cleanCnpj}`,
            nome_fantasia: manualFantasia || oficial.nome_fantasia?.trim() || null,
            municipio: validatedData.municipio?.trim() || oficial.municipio || null,
            uf: (validatedData.uf || oficial.uf || null)?.slice(0, 2).toUpperCase() || null,
            cnae_principal: manualCnae || oficial.cnae_principal || null,
            status: oficial.status || 'ATIVO',
            nicho:
              manualNicho.length > 0
                ? manualNicho
                : Array.isArray((oficial as any).cnaes_secundarios)
                  ? (oficial as any).cnaes_secundarios
                  : [],
          };
        }
      } catch (companyError: any) {
        console.warn(`[AUTH_REGISTER_CNPJ_FALLBACK] Consulta externa falhou para CNPJ ${cleanCnpj}. Utilizando dados manuais/fallback:`, companyError?.message || companyError);

        const fallbackRazao = manualRazao || manualFantasia || (validatedData.nome ? `${validatedData.nome} Ltda` : '') || `Empresa ${cleanCnpj}`;

        empresaOficial = {
          cnpj: cleanCnpj,
          razao_social: fallbackRazao,
          nome_fantasia: manualFantasia || fallbackRazao,
          municipio: validatedData.municipio?.trim() || null,
          uf: validatedData.uf ? String(validatedData.uf).trim().slice(0, 2).toUpperCase() : null,
          cnae_principal: manualCnae || null,
          status: 'ATIVO',
          nicho: manualNicho,
        };
      }
    } else {
      const fallbackRazao = manualRazao || manualFantasia || (validatedData.nome ? `${validatedData.nome} Ltda` : 'Minha Empresa (Exploração)');
      empresaOficial = {
        cnpj: '',
        razao_social: fallbackRazao,
        nome_fantasia: manualFantasia || fallbackRazao,
        municipio: validatedData.municipio?.trim() || null,
        uf: validatedData.uf ? String(validatedData.uf).trim().slice(0, 2).toUpperCase() : null,
        cnae_principal: manualCnae || null,
        status: 'ATIVO',
        nicho: manualNicho,
      };
    }

    if (!empresaOficial.razao_social?.trim()) {
      empresaOficial.razao_social = cleanCnpj ? `Empresa ${cleanCnpj}` : 'Minha Empresa (Exploração)';
    }

    const hashedPassword = await bcrypt.hash(senha, BCRYPT_ROUNDS);

    return prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: empresaOficial.razao_social.trim(),
          slug: `workspace-${randomUUID()}`,
        },
      });
      // Janela oficial de Teste Gratuito de 5 dias com acesso completo
      const trialEndsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);

      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: emailNormalized,
          emailNormalized,
          nome: nome.trim(),
          telefone: telefone?.trim() || null,
          plano: 'master',
          planType: 'MASTER',
          trialEndsAt,
          passwordHash: hashedPassword,
          aceiteLgpd: aceite_lgpd,
          ultimoAcesso: new Date(),
          role: 'fornecedor',
          oabNumero: null,
          oabUf: null,
          crcNumero: null,
          crcUf: null,
        },
      });

      const [, createdCompany] = await Promise.all([
        tx.auditEvent.create({
          data: {
            userId: user.id,
            scope: 'privacy',
            action: 'LGPD_TERMS_ACCEPTED',
            outcome: 'success',
            entityType: 'user',
            entityId: user.id,
            metadata: {
              termsVersion: LGPD_TERMS_VERSION,
              acceptedAt: new Date().toISOString(),
            },
          },
        }),
        tx.company.create({
          data: {
            tenantId: tenant.id,
            userId: user.id,
            cnpj: cleanCnpj,
            razaoSocial: empresaOficial.razao_social.trim(),
            nomeFantasia: empresaOficial.nome_fantasia?.trim() || null,
            cnaePrincipal: empresaOficial.cnae_principal,
            nicho: empresaOficial.nicho,
            municipio: empresaOficial.municipio,
            uf: empresaOficial.uf,
            cep: validatedData.cep?.trim() || (empresaOficial as any).cep || null,
            logradouro: validatedData.logradouro?.trim() || (empresaOficial as any).logradouro || null,
            bairro: validatedData.bairro?.trim() || (empresaOficial as any).bairro || null,
            telefone: telefone?.trim() || (empresaOficial as any).telefone || null,
            email: emailNormalized,
            porte: inferirPorteERegimeReceita({
              razaoSocial: empresaOficial.razao_social.trim(),
              porte: validatedData.porte?.trim() || (empresaOficial as any).porte || null,
              naturezaJuridica: (empresaOficial as any).natureza_juridica || null,
              opcaoSimples: (empresaOficial as any).opcao_pelo_simples ?? null,
              opcaoMei: (empresaOficial as any).opcao_pelo_mei ?? null,
            }).porte,
            regimeTributario: inferirPorteERegimeReceita({
              razaoSocial: empresaOficial.razao_social.trim(),
              porte: validatedData.porte?.trim() || (empresaOficial as any).porte || null,
              naturezaJuridica: (empresaOficial as any).natureza_juridica || null,
              opcaoSimples: (empresaOficial as any).opcao_pelo_simples ?? null,
              opcaoMei: (empresaOficial as any).opcao_pelo_mei ?? null,
            }).regimeTributario,
            status: empresaOficial.status,
            trialEndsAt,
          },
        }),
        // Registrar assinatura inicial em status trialing
        tx.subscription.create({
          data: {
            userId: user.id,
            email: emailNormalized,
            plano: 'master',
            planType: 'MASTER',
            categoria: 'plataforma',
            status: 'trialing',
            periodoInicio: new Date(),
            periodoFim: trialEndsAt,
          },
        }),
        tx.notification.create({
          data: {
            userId: user.id,
            tipo: 'empresa_configurada',
            titulo: 'Empresa vinculada com sucesso',
            mensagem: `${empresaOficial.razao_social.trim()} foi vinculada à conta.`,
            link: '/fornecedor/dashboard',
            status: 'enviada',
            enviadaEm: new Date(),
            lida: false,
          },
        }),
      ]);

      const publicUser = this.buildPublicUser(user, createdCompany);
      const tokens = this.issueTokens(publicUser);

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: this.hashToken(tokens.refreshToken),
          expiresAt: new Date(tokens.refreshExpiresAt),
        },
      });

      return { publicUser, tokens };
    });
  }

  async loginUser(email: string, senha: string, auditContext: any) {
    const emailNormalized = normalizeAuthEmail(email);
    const user = await prisma.user.findUnique({ where: { emailNormalized } });

    if (!user || user.deletedAt) {
      await logAuthEvent('LOGIN_FAILED', { email: emailNormalized, reason: 'user_not_found', ...auditContext });
      throw new Error('INVALID_CREDENTIALS');
    }

    if (!isValidPasswordHash(user.passwordHash)) {
      await logAuthEvent('LOGIN_FAILED', { email: emailNormalized, userId: user.id, role: user.role, reason: 'invalid_password_hash', ...auditContext });
      throw new Error('INVALID_PASSWORD_HASH');
    }

    const passwordMatches = await bcrypt.compare(senha, user.passwordHash);
    if (!passwordMatches) {
      await logAuthEvent('LOGIN_FAILED', { email: emailNormalized, userId: user.id, role: user.role, reason: 'password_mismatch', ...auditContext });
      throw new Error('INVALID_CREDENTIALS');
    }

    const [refreshedUser, primaryCompany] = await Promise.all([
      prisma.user.update({ where: { id: user.id }, data: { ultimoAcesso: new Date() } }),
      prisma.company.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const publicUser = this.buildPublicUser(refreshedUser, primaryCompany);
    const tokens = this.issueTokens(publicUser);

    await prisma.refreshToken.deleteMany({
      where: { OR: [{ userId: user.id }, { expiresAt: { lte: new Date() } }] }
    });
    await prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: this.hashToken(tokens.refreshToken), expiresAt: new Date(tokens.refreshExpiresAt) }
    });

    await logAuthEvent('LOGIN_SUCCESS', { email: publicUser.email, userId: publicUser.id, role: publicUser.role, ...auditContext });
    return { publicUser, tokens };
  }

  async refreshUser(userId: string, refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);

    return prisma.$transaction(async (tx) => {
      const session = await tx.refreshToken.findUnique({
        where: {
          userId_tokenHash: {
            userId,
            tokenHash,
          },
        },
      });

      if (!session || session.expiresAt <= new Date()) {
        throw new ApiError(
          'Refresh token inválido ou expirado.',
          401,
          'AUTH_REFRESH_INVALID',
        );
      }

      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || user.deletedAt) {
        throw new ApiError(
          'A conta associada a esta sessão não está disponível.',
          401,
          'AUTH_REFRESH_INVALID',
        );
      }

      const consumed = await tx.refreshToken.deleteMany({
        where: {
          id: session.id,
          userId,
          tokenHash,
        },
      });
      if (consumed.count !== 1) {
        throw new ApiError(
          'A sessão já está sendo renovada por outra requisição.',
          409,
          'AUTH_REFRESH_CONFLICT',
        );
      }

      const [refreshedUser, primaryCompany] = await Promise.all([
        tx.user.update({
          where: { id: user.id },
          data: { ultimoAcesso: new Date() },
        }),
        tx.company.findFirst({
          where: { userId: user.id },
          orderBy: { createdAt: 'asc' },
        }),
      ]);
      const publicUser = this.buildPublicUser(refreshedUser, primaryCompany);
      const tokens = this.issueTokens(publicUser);

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: this.hashToken(tokens.refreshToken),
          expiresAt: new Date(tokens.refreshExpiresAt),
        },
      });

      return { publicUser, tokens };
    });
  }

  // --- LGPD Compliance ---

  async exportUserData(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        subscriptions: true,
      },
    });

    if (!user) throw new ApiError('Usuário não encontrado.', 404);

    // Strip sensitive fields like passwordHash
    const { passwordHash, ...safeUserData } = user;
    return safeUserData;
  }

  async deleteUserAccount(userId: string) {
    const now = new Date();
    const anonymousEmail = `anon-${userId}@privacy.invalid`;

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          deletedAt: now,
          anonymizedAt: now,
          email: anonymousEmail,
          emailNormalized: anonymousEmail,
          nome: null,
          apelido: null,
          telefone: null,
          passwordHash: `ANONYMIZED:${randomBytes(32).toString('hex')}`,
          emailVerificado: false,
          aceiteLgpd: false,
          oabNumero: null,
          oabUf: null,
          crcNumero: null,
          crcUf: null,
          resetToken: null,
          resetTokenExp: null,
        },
      });

      await tx.refreshToken.deleteMany({
        where: { userId },
      });
    });

    invalidateCompanyContextCache(userId);
    invalidateUserPlanCache(userId);
  }
}

export const authOperationsService = new AuthOperationsService();
