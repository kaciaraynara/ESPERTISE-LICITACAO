import { RequestHandler, Response } from 'express';
import path from 'path';
import multer from 'multer';
import { documentoSchema } from '../shared/validations';
import { AuthRequest } from '../shared/middlewares/auth.middleware';
import { prisma } from '../database/prisma';
import { documentosService } from '../services/documentos.service';

const allowedMimeTypes = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/heic', 'image/heif', 'application/octet-stream']);

function stripKnownExtension(fileName: string) {
  return fileName.replace(/\.(pdf|png|jpg|jpeg)$/i, '');
}

function isStorageError(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  return /^(SUPABASE_|DOCUMENTO_STORAGE_)/.test(message);
}

const documentosUploadParser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Number(process.env.DOCUMENTOS_MAX_FILE_SIZE_BYTES || 10 * 1024 * 1024),
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      callback(new Error('DOCUMENTO_TIPO_INVALIDO'));
      return;
    }
    callback(null, true);
  },
}).single('arquivo');

function hasValidDocumentMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 4) return false;
  // PDF: %PDF-
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('latin1') === '%PDF-';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  // JPEG: FF D8 FF
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/webp') {
    return buffer.length >= 12 && buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP';
  }

  if (mimeType === 'image/heic' || mimeType === 'image/heif') {
    return buffer.length >= 12 && buffer.subarray(4, 8).toString('latin1') === 'ftyp';
  }

  if (mimeType === 'application/octet-stream') {
    const isPdf = buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-';
    const isPng = buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    return isPdf || isPng || isJpg;
  }
  return false;
}

export const documentosUpload: RequestHandler = (req, res, next) => {
  documentosUploadParser(req, res, (err) => {
    if (!err) {
      const file = (req as any).file as Express.Multer.File | undefined;
      if (file?.buffer && !hasValidDocumentMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          success: false,
          message: 'O conteúdo real do arquivo não corresponde a um PDF, PNG ou JPG válido.',
        });
        return;
      }
      next();
      return;
    }
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ success: false, message: 'Arquivo acima do tamanho máximo permitido.' });
      return;
    }
    if (err instanceof Error && err.message === 'DOCUMENTO_TIPO_INVALIDO') {
      res.status(400).json({ success: false, message: 'Formato não aceito. Envie PDF ou foto (JPG, PNG, WEBP ou HEIC).' });
      return;
    }
    next(err);
  });
};

export class DocumentosController {
  async storageStatus(req: AuthRequest, res: Response) {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Usuário não autenticado' });
    }
    return res.json({ success: true, data: { available: true, provider: 'cloud-storage' } });
  }

  async download(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ success: false, message: 'Usuário não autenticado' });

      const { prisma } = await import('../database/prisma');
      const tenantId = req.user?.tenantId;
      const doc = await prisma.document.findFirst({
        where: {
          id: req.params.id,
          OR: [
            { userId },
            ...(tenantId ? [{ company: { tenantId } }] : []),
          ],
        },
        select: {
          id: true,
          tipo: true,
          companyId: true,
          storageKey: true,
          url: true,
          fileMimeType: true,
          arquivoNome: true,
          company: true,
        },
      });

      if (!doc) {
        return res.status(404).json({ success: false, message: 'Documento não encontrado' });
      }

      // Se já tiver uma URL pública externa configurada
      if (doc.url && (doc.url.startsWith('http://') || doc.url.startsWith('https://'))) {
        return res.redirect(doc.url);
      }

      // 1. Tenta obter o buffer através do storage (S3 ou local)
      if (doc.storageKey) {
        try {
          const { storageService } = await import('../services/storage.service');
          const downloadUrl = await storageService.getPresignedDownloadUrl(doc.storageKey);

          // Se for URL externa do S3, redireciona diretamente com presigned URL
          if (downloadUrl.startsWith('http://') || downloadUrl.startsWith('https://')) {
            return res.redirect(downloadUrl);
          }

          // Modo local fallback
          const fileContent = await storageService.getFileBuffer(doc.storageKey);
          res.setHeader('Content-Type', doc.fileMimeType || fileContent.mimeType || 'application/pdf');
          res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.arquivoNome || 'documento.pdf')}"`);
          return res.send(fileContent.buffer);
        } catch (storageErr) {
          console.warn(`[DocumentosController] Storage local/S3 indisponível para key ${doc.storageKey}. Tentando contingência dinâmica...`, storageErr);
        }
      }

      // 2. Contingência dinâmica EXCLUSIVAMENTE para Declarações Oficiais da própria empresa (Art. 63 da Lei 14.133/2021)
      const empresa =
        doc.company ||
        (doc.companyId ? await prisma.company.findUnique({ where: { id: doc.companyId } }) : null);

      if (doc.tipo === 'c12_declaracoes_obrigatorias' && empresa) {
        const { habilitacaoService } = await import('../services/habilitacao.service');
        const buffer = await habilitacaoService.gerarBufferPdfDeclaracoesLei14133(empresa);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.arquivoNome || '12 - Declaracoes Obrigatorias Lei 14.133.pdf')}"`);
        return res.send(buffer);
      }

      if (doc.tipo === 'c01_cnpj') {
        return res.status(404).json({
          success: false,
          message: 'O Comprovante de Inscrição e Situação Cadastral deve ser obtido diretamente no portal oficial da Receita Federal do Brasil (https://solucoes.receita.fazenda.gov.br/Servicos/cnpjreva/Cnpjreva_Solicitacao.asp) e anexado na pasta da sua empresa. A plataforma não emite certidões fazendárias em cumprimento à autenticidade documental pública.',
        });
      }

      return res.status(404).json({ success: false, message: 'Arquivo não localizado no armazenamento' });
    } catch (error) {
      console.error('[Documentos] Erro no download:', error);
      return res.status(500).json({ success: false, message: 'Erro ao baixar arquivo' });
    }
  }

  async downloadLocal(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Usuário não autenticado' });
      }

      const storageKey = req.params[0] || (req.params as any).storageKey;
      if (!storageKey) {
        return res.status(400).json({ success: false, message: 'Chave de armazenamento não informada' });
      }

      const decodedKey = decodeURIComponent(storageKey).trim();
      if (!decodedKey || decodedKey.includes('..') || decodedKey.includes('\0') || decodedKey.includes('\\')) {
        return res.status(400).json({ success: false, message: 'Chave de armazenamento inválida' });
      }

      // Validação rigorosa de posse (anti-IDOR cross-tenant) antes de servir qualquer arquivo
      const docAutorizado = await prisma.document.findFirst({
        where: {
          storageKey: decodedKey,
          company: { userId },
        },
        select: { id: true, arquivoNome: true },
      });

      if (!docAutorizado) {
        return res.status(404).json({ success: false, message: 'Documento não encontrado ou acesso não autorizado' });
      }

      const { storageService } = await import('../services/storage.service');
      const fileContent = await storageService.getFileBuffer(decodedKey);
      const rawFileName = docAutorizado.arquivoNome || path.basename(decodedKey);
      const safeFileName = rawFileName.replace(/[\r\n"\\/]+/g, '_');

      res.setHeader('Content-Type', fileContent.mimeType || 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodeURIComponent(safeFileName)}`);
      return res.send(fileContent.buffer);
    } catch (error) {
      console.error('[Documentos] Erro no download local:', error);
      return res.status(404).json({ success: false, message: 'Arquivo não localizado no armazenamento local' });
    }
  }

  async listar(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ success: false, message: 'Usuário não autenticado' });

      const empresaId = typeof req.query.empresa_id === 'string' ? req.query.empresa_id : undefined;
      const data = await documentosService.listar(userId, empresaId);

      return res.json({ success: true, data });
    } catch (err: any) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ success: false, message: err.message });
      }
      if (isStorageError(err)) {
        return res.status(503).json({
          success: false,
          code: 'DOCUMENT_STORAGE_UNAVAILABLE',
          message: 'O armazenamento de documentos está temporariamente indisponível.',
        });
      }
      console.error('[Documentos] Erro ao listar:', err);
      return res.status(500).json({ success: false, message: 'Erro ao listar documentos' });
    }
  }

  async criar(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ success: false, message: 'Usuário não autenticado' });

      const file = req.file;
      const body = req.body as Record<string, string | undefined>;

      if (!file) {
        return res.status(400).json({
          success: false,
          message: 'Selecione um arquivo PDF, PNG ou JPG para cadastrar o documento.',
        });
      }
      
      const validatedData = documentoSchema.parse({
        ...body,
        nome: body.nome || (file ? stripKnownExtension(file.originalname) : body.nome),
        arquivo_nome: file?.originalname || body.arquivo_nome,
      });

      const data = await documentosService.criar(userId, validatedData, file);

      return res.status(201).json({
        success: true,
        data,
        message: 'Documento enviado ao armazenamento seguro.',
      });
    } catch (err: any) {
      if (err.name === 'ZodError') {
        return res.status(400).json({ success: false, message: 'Dados inválidos', errors: err.errors });
      }
      if (err.statusCode) {
        return res.status(err.statusCode).json({ success: false, message: err.message });
      }
      if (isStorageError(err)) {
        return res.status(503).json({
          success: false,
          code: 'DOCUMENT_STORAGE_UNAVAILABLE',
          message: 'O armazenamento de documentos está temporariamente indisponível.',
        });
      }
      console.error('[Documentos] Erro ao salvar:', err);
      return res.status(500).json({ success: false, message: 'Erro ao salvar documento' });
    }
  }

  async expedir(req: AuthRequest, res: Response) {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Usuário não autenticado' });
    }

    return res.status(501).json({
      success: false,
      code: 'DOCUMENT_EXPEDITION_NOT_IMPLEMENTED',
      message: 'O envio de documentos para portais externos ainda não está disponível.',
    });
  }

  async remover(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ success: false, message: 'Usuário não autenticado' });

      await documentosService.remover(userId, req.params.id);

      return res.json({ success: true, message: 'Documento removido do cofre' });
    } catch (err: any) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ success: false, message: err.message });
      }
      if (isStorageError(err)) {
        return res.status(503).json({
          success: false,
          code: 'DOCUMENT_STORAGE_UNAVAILABLE',
          message: 'O armazenamento de documentos está temporariamente indisponível.',
        });
      }
      console.error('[Documentos] Erro ao remover:', err);
      return res.status(500).json({ success: false, message: 'Erro ao remover documento' });
    }
  }
}


