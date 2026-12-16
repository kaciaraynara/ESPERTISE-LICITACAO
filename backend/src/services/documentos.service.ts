import { prisma } from '../database/prisma';
import { ApiError } from '../shared/errors/ApiError';
import { storageService } from './storage.service';

export type DocumentoWithUrl = {
  id: string;
  user_id: string;
  url?: string | null;
  tamanho?: number | null;
};


async function extrairValidadeAutomaticaPdf(buffer?: Buffer | null, tipo?: string | null): Promise<Date | null> {
  if (!buffer || buffer.length < 10) return null;
  const tipoNorm = String(tipo || '').toLowerCase();
  // Atestados de capacidade tecnica e documentos permanentes nao exigem validade
  if (/atestado|capacidade|contrato social|identidade|rg|cnh|cnpj|comprovante/.test(tipoNorm)) {
    return null;
  }
  try {
    const pdfParse = require('pdf-parse');
    const parsed = await pdfParse(buffer);
    const texto = String(parsed?.text || '');
    const rangeMatch = texto.match(/(?:validade|v[aá]lida\s+de)\s*:?\s*\d{2}\/\d{2}\/\d{4}\s*(?:a|at[eé]|-)\s*(\d{2}\/\d{2}\/\d{4})/i);
    const candidatos = [
      rangeMatch?.[1],
      texto.match(/(?:v[aá]lid[oa]\s+at[eé]|data\s+de\s+validade|prazo\s+de\s+validade|vencimento|expira\s+em)\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1],
      texto.match(/validade\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1],
    ].filter(Boolean) as string[];
    for (const raw of candidatos) {
      const [dd, mm, yyyy] = raw.split('/').map(Number);
      if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12 && yyyy >= 2020 && yyyy <= 2040) {
        const dt = new Date(yyyy, mm - 1, dd, 23, 59, 59);
        if (!Number.isNaN(dt.getTime())) return dt;
      }
    }
  } catch {
    // PDF escaneado ou imagem sem camada de texto
  }
  return null;
}

export class DocumentosService {
  private async getTenantId(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { tenantId: true, deletedAt: true },
    });

    if (!user || user.deletedAt) {
      throw new ApiError('Conta não encontrada ou inativa.', 401, 'ACCOUNT_UNAVAILABLE');
    }

    return user.tenantId;
  }

  private async assertCompanyInTenant(tenantId: string, companyId?: string | null) {
    if (!companyId) {
      throw new ApiError('Selecione uma empresa para vincular o documento.', 400);
    }

    const company = await prisma.company.findFirst({
      where: { id: companyId, tenantId },
      select: { id: true },
    });

    if (!company) {
      throw new ApiError('Empresa não encontrada neste workspace.', 404);
    }
  }

  private resolveStatus(validade?: Date | null) {
    if (!validade) return 'sem_validade';

    const daysRemaining = Math.ceil(
      (validade.getTime() - Date.now()) / 86_400_000,
    );

    if (daysRemaining < 0) return 'vencido';
    if (daysRemaining <= 30) return 'atencao';
    return 'valido';
  }

  private stripKnownExtension(fileName: string) {
    return fileName.replace(/\.(pdf|png|jpg|jpeg)$/i, '');
  }

  private mapDocumento(doc: any) {
    const downloadUrl = `/api/v1/documentos/${doc.id}/download`;
    return {
      id: doc.id,
      user_id: doc.userId,
      empresa_id: doc.companyId,
      tipo: doc.tipo,
      nome: doc.nome,
      validade: doc.validade ? doc.validade.toISOString() : null,
      status: this.resolveStatus(doc.validade),
      url: doc.storageKey ? downloadUrl : (doc.url || downloadUrl),
      arquivo_nome: doc.arquivoNome,
      tamanho: doc.tamanho ?? doc.fileSize ?? null,
      file_size: doc.fileSize ?? doc.tamanho ?? null,
      file_mime_type: doc.fileMimeType,
      storage_key: doc.storageKey ?? null,
      criado_em: doc.criadoEm.toISOString(),
      atualizado_em: doc.atualizadoEm.toISOString(),
    };
  }

  async listar(userId: string, empresaId?: string) {
    const tenantId = await this.getTenantId(userId);
    if (empresaId) {
      await this.assertCompanyInTenant(tenantId, empresaId);
    }

    const dbDocs = await prisma.document.findMany({
      where: {
        company: { tenantId },
        ...(empresaId ? { companyId: empresaId } : {}),
      },
      orderBy: { atualizadoEm: 'desc' },
    });

    return dbDocs.map((doc) => this.mapDocumento(doc));
  }

  async criar(userId: string, data: any, file?: Express.Multer.File) {
    const tenantId = await this.getTenantId(userId);
    await this.assertCompanyInTenant(tenantId, data.empresa_id);

    if (!file) {
      throw new ApiError('Selecione um arquivo para cadastrar o documento.', 400);
    }

    const nome = data.nome || this.stripKnownExtension(file.originalname);

    // Upload seguro para o Object Storage (AWS S3) - NENHUM buffer salvo no PostgreSQL
    const uploadResult = await storageService.uploadFile({
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: file.mimetype,
      userId,
      folder: 'documentos-cofre',
    });

    const dbDoc = await prisma.document.create({
      data: {
        userId,
        companyId: data.empresa_id || null,
        tipo: data.tipo,
        nome,
        validade: data.validade ? new Date(data.validade) : await extrairValidadeAutomaticaPdf((data as any).fileBuffer || (data as any).buffer, data.tipo),
        status: 'valido',
        arquivoNome: uploadResult.fileName,
        storageKey: uploadResult.storageKey,
        fileSize: uploadResult.fileSize,
        tamanho: uploadResult.fileSize,
        fileMimeType: uploadResult.mimeType,
        url: uploadResult.url,
      },
    });

    return this.mapDocumento(dbDoc);
  }

  async remover(userId: string, docId: string) {
    const tenantId = await this.getTenantId(userId);
    const doc = await prisma.document.findFirst({
      where: {
        id: docId,
        company: { tenantId },
      },
    });

    if (!doc) {
      throw new ApiError('Documento não encontrado', 404);
    }

    // Remove do bucket S3 caso possua storageKey vinculada
    if (doc.storageKey) {
      try {
        await storageService.deleteFile(doc.storageKey);
      } catch (storageErr) {
        console.warn(`[DocumentosService] Falha ao deletar arquivo do bucket (${doc.storageKey}):`, storageErr);
      }
    }

    await prisma.document.delete({ where: { id: doc.id } });
  }
}

export const documentosService = new DocumentosService();
