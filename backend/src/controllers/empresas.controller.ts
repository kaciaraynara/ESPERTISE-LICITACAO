import { Response } from 'express';
import { AuthRequest, invalidateCompanyContextCache } from '../shared/middlewares/auth.middleware';
import { empresasService } from '../services/empresas.service';
import { ApiError } from '../shared/errors/ApiError';
import { incrementPlanUsage } from '../shared/middlewares/plan-limits.middleware';

export class EmpresasController {
  public async listar(req: AuthRequest, res: Response) {
    const userId = req.user?.id;

    if (!userId) {
      throw new ApiError('Usuário não autenticado', 401);
    }

    const empresas = await empresasService.listar(userId);
    return res.json({ success: true, data: empresas });
  }

  public async buscarPorId(req: AuthRequest, res: Response) {
    const userId = req.user?.id;
    const { id } = req.params;

    if (!userId) {
      throw new ApiError('Usuário não autenticado', 401);
    }

    const empresa = await empresasService.buscarPorId(userId, id);
    return res.json({ success: true, data: empresa });
  }

  public async criar(req: AuthRequest, res: Response) {
    const userId = req.user?.id;

    if (!userId) {
      throw new ApiError('Usuário não autenticado', 401);
    }

    const body = req.body as Record<string, unknown>;
    const empresa = await empresasService.criar(userId, body);
    invalidateCompanyContextCache(userId);
    void incrementPlanUsage(userId, 'cnpjs');

    return res.status(201).json({ success: true, data: empresa });
  }

  public async atualizar(req: AuthRequest, res: Response) {
    const userId = req.user?.id;
    const { id } = req.params;

    if (!userId) {
      throw new ApiError('Usuário não autenticado', 401);
    }

    const body = req.body as Record<string, unknown>;
    const empresa = await empresasService.atualizar(userId, id, body);
    invalidateCompanyContextCache(userId);

    return res.json({ success: true, data: empresa });
  }

  async consultarCnpjPublico(req: any, res: any): Promise<void> {
    const cnpj = String(req.params.cnpj || '').replace(/\D/g, '');
    if (cnpj.length !== 14) {
      res.status(400).json({ success: false, message: 'CNPJ inválido.' });
      return;
    }

    try {
      const resp = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'ExpertiseLicitatoria/1.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) {
        const data = await resp.json();
        res.json({ success: true, data });
        return;
      }
    } catch {
      // fallback abaixo
    }

    try {
      const resp2 = await fetch(`https://publica.cnpj.ws/cnpj/${cnpj}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'ExpertiseLicitatoria/1.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (resp2.ok) {
        const raw: any = await resp2.json();
        const est = raw?.estabelecimento || {};
        const data = {
          cnpj,
          razao_social: raw?.razao_social || '',
          nome_fantasia: est?.nome_fantasia || raw?.razao_social || '',
          cep: est?.cep || '',
          descricao_tipo_de_logradouro: est?.tipo_logradouro || '',
          logradouro: est?.logradouro || '',
          numero: est?.numero || '',
          bairro: est?.bairro || '',
          municipio: est?.cidade?.nome || '',
          uf: est?.estado?.sigla || '',
          cnae_fiscal: est?.atividade_principal?.id || '',
          cnae_fiscal_descricao: est?.atividade_principal?.descricao || '',
          descricao_situacao_cadastral: est?.situacao_cadastral || 'ATIVA',
          porte: raw?.porte?.descricao || '',
        };
        res.json({ success: true, data });
        return;
      }
    } catch {
      // falha controlada
    }

    res.status(502).json({
      success: false,
      message: 'Não foi possível consultar os dados do CNPJ nos serviços públicos no momento.',
    });
  }
}
