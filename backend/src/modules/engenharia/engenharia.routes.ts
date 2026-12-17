import { Router, Request, Response } from 'express';
import { prisma } from '../../database/prisma';
import { AuthRequest } from '../../shared/middlewares/auth.middleware';
import { simularOrcamentoEngenharia } from './engenharia-engine.service';
import { gerarPlanilhaEngenhariaXlsx } from './engenharia-excel.service';
import { importarPlanilhaEngenhariaXlsx } from './engenharia-import.service';
import { gerarCronogramaFisicoFinanceiro } from './engenharia-cronograma.service';
import { validarAcervoTecnico } from './engenharia-acervo.service';
import { calcularPosObraEngenharia } from './engenharia-medicao.service';
import { simularPlanilhaUniversal, gerarPlanilhaUniversalXlsx } from './planilha-completa.service';

const router = Router();

router.post('/simular', (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    if (!Array.isArray(body.itens) || body.itens.length === 0) {
      return res.status(400).json({ success: false, message: 'Informe ao menos um item na planilha orçamentária.' });
    }
    const resultado = simularOrcamentoEngenharia({
      nomeObra: String(body.nomeObra || 'Orçamento de Engenharia'),
      tipoLicitacao: body.tipoLicitacao === 'PRIVADA' ? 'PRIVADA' : 'PUBLICA_14133',
      regimeTributario: body.regimeTributario || 'LUCRO_PRESUMIDO',
      valorOrcadoOrgao: body.valorOrcadoOrgao !== undefined ? Number(body.valorOrcadoOrgao) : undefined,
      percentualDesconto: body.percentualDesconto !== undefined ? Number(body.percentualDesconto) : undefined,
      valorPropostaSimulada: body.valorPropostaSimulada !== undefined ? Number(body.valorPropostaSimulada) : undefined,
      prazoRecebimentoDias: body.prazoRecebimentoDias !== undefined ? Number(body.prazoRecebimentoDias) : undefined,
      retencaoContratualPercentual:
        body.retencaoContratualPercentual !== undefined ? Number(body.retencaoContratualPercentual) : undefined,
      bdiObra: body.bdiObra,
      bdiDiferenciado: body.bdiDiferenciado,
      itens: body.itens,
    });
    return res.json({ success: true, data: resultado });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err?.message || 'Erro ao simular orçamento de engenharia.' });
  }
});

router.post('/exportar-xlsx', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    if (!Array.isArray(body.itens) || body.itens.length === 0) {
      return res.status(400).json({ success: false, message: 'Informe ao menos um item para exportar.' });
    }
    const buffer = await gerarPlanilhaEngenhariaXlsx({
      empresaNome: body.empresaNome ? String(body.empresaNome) : undefined,
      empresaCnpj: body.empresaCnpj ? String(body.empresaCnpj) : undefined,
      empresaEndereco: body.empresaEndereco ? String(body.empresaEndereco) : undefined,
      orgao: body.orgao ? String(body.orgao) : undefined,
      numeroEdital: body.numeroEdital ? String(body.numeroEdital) : undefined,
      objeto: body.objeto ? String(body.objeto) : undefined,
      nomeObra: String(body.nomeObra || 'Orcamento_Engenharia'),
      tipoLicitacao: body.tipoLicitacao === 'PRIVADA' ? 'PRIVADA' : 'PUBLICA_14133',
      regimeTributario: body.regimeTributario || 'LUCRO_PRESUMIDO',
      valorOrcadoOrgao: body.valorOrcadoOrgao !== undefined ? Number(body.valorOrcadoOrgao) : undefined,
      percentualDesconto: body.percentualDesconto !== undefined ? Number(body.percentualDesconto) : undefined,
      valorPropostaSimulada: body.valorPropostaSimulada !== undefined ? Number(body.valorPropostaSimulada) : undefined,
      prazoRecebimentoDias: body.prazoRecebimentoDias !== undefined ? Number(body.prazoRecebimentoDias) : undefined,
      retencaoContratualPercentual:
        body.retencaoContratualPercentual !== undefined ? Number(body.retencaoContratualPercentual) : undefined,
      bdiObra: body.bdiObra,
      bdiDiferenciado: body.bdiDiferenciado,
      itens: body.itens,
    });
    const safeName = String(body.nomeObra || 'planilha_engenharia').replace(/[^a-zA-Z0-9_-]+/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.xlsx"`);
    return res.send(buffer);
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err?.message || 'Erro ao gerar planilha Excel.' });
  }
});

router.post('/importar-xlsx', async (req: Request, res: Response) => {
  try {
    const fileBase64 = String(req.body?.fileBase64 || '');
    if (!fileBase64) {
      return res.status(400).json({ success: false, message: 'Envie o arquivo .xlsx em base64 para importação.' });
    }
    const cleanB64 = fileBase64.includes(',') ? fileBase64.split(',').pop() || '' : fileBase64;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      return res.status(400).json({ success: false, message: 'Arquivo .xlsx inválido ou acima de 10 MB.' });
    }
    const resultado = await importarPlanilhaEngenhariaXlsx(buffer);
    return res.json({ success: true, data: resultado });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err?.message || 'Erro ao importar planilha Excel.' });
  }
});

router.post('/cronograma', (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    const resultado = gerarCronogramaFisicoFinanceiro({
      custoDiretoTotal: Number(b.custoDiretoTotal || 0),
      precoTotalComBdi: Number(b.precoTotalComBdi || 0),
      prazoMeses: Number(b.prazoMeses || 6),
      perfil: b.perfil === 'LINEAR' ? 'LINEAR' : 'CURVA_S',
      prazoRecebimentoDias: b.prazoRecebimentoDias !== undefined ? Number(b.prazoRecebimentoDias) : 30,
      retencaoContratualPercentual: b.retencaoContratualPercentual !== undefined ? Number(b.retencaoContratualPercentual) : 0,
    });
    return res.json({ success: true, data: resultado });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err?.message || 'Erro ao gerar cronograma.' });
  }
});

router.post('/validar-acervo', (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    const resultado = validarAcervoTecnico({
      valorEstimadoObra: Number(b.valorEstimadoObra || 0),
      permitirSomatorio: Boolean(b.permitirSomatorio),
      acervos: Array.isArray(b.acervos) ? b.acervos : [],
      exigencias: Array.isArray(b.exigencias) ? b.exigencias : [],
    });
    return res.json({ success: true, data: resultado });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err?.message || 'Erro ao validar acervo técnico.' });
  }
});

router.post('/medicao-aditivos', (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    const resultado = calcularPosObraEngenharia({
      valorContratoInicial: Number(b.valorContratoInicial || 0),
      tipoIntervencao: b.tipoIntervencao === 'REFORMA' ? 'REFORMA' : 'OBRA_NOVA',
      dataBaseOrcamento: String(b.dataBaseOrcamento || new Date().toISOString().slice(0, 10)),
      dataReferenciaAtual: b.dataReferenciaAtual ? String(b.dataReferenciaAtual) : undefined,
      indiceReajustePercentual: b.indiceReajustePercentual !== undefined ? Number(b.indiceReajustePercentual) : 0,
      retencaoContratualPercentual: b.retencaoContratualPercentual !== undefined ? Number(b.retencaoContratualPercentual) : 0,
      medicoes: Array.isArray(b.medicoes) ? b.medicoes : [],
      aditivos: Array.isArray(b.aditivos) ? b.aditivos : [],
    });
    return res.json({ success: true, data: resultado });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err?.message || 'Erro ao calcular medições e aditivos.' });
  }
});

router.post('/planilha-completa/simular', (req: Request, res: Response) => {
  try {
    const resultado = simularPlanilhaUniversal(req.body);
    return res.json({ success: true, data: resultado });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err?.message || 'Erro ao simular planilha completa.' });
  }
});

router.post('/planilha-completa/exportar-xlsx', async (req: Request, res: Response) => {
  try {
    const buffer = await gerarPlanilhaUniversalXlsx(req.body);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="Planilha_Completa_Licitacao.xlsx"');
    return res.send(buffer);
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err?.message || 'Erro ao exportar planilha completa.' });
  }
});


let engineeringTableReady = false;
async function ensureEngineeringBudgetsTable(): Promise<void> {
  if (engineeringTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS engineering_budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      notice_key TEXT NOT NULL,
      notice_id TEXT,
      nome_obra TEXT NOT NULL,
      payload JSONB NOT NULL,
      valor_total DOUBLE PRECISION DEFAULT 0,
      piso_75 DOUBLE PRECISION DEFAULT 0,
      garantia_adicional DOUBLE PRECISION DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, company_id, notice_key)
    );
  `);
  engineeringTableReady = true;
}

router.get('/orcamentos', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const companyId = req.companyId || String(req.query.companyId || '');
    if (!userId) return res.status(401).json({ success: false, message: 'Usuário não autenticado.' });
    if (!companyId) return res.json({ success: true, data: null, lista: [] });

    await ensureEngineeringBudgetsTable();
    const editalId = String(req.query.editalId || '').trim();

    if (editalId) {
      const rows: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, notice_id, nome_obra, payload, valor_total, piso_75, garantia_adicional, updated_at
         FROM engineering_budgets
         WHERE user_id = $1 AND company_id = $2 AND notice_key = $3
         LIMIT 1`,
        userId,
        companyId,
        editalId,
      );
      return res.json({ success: true, data: rows[0] || null });
    }

    const lista: any[] = await prisma.$queryRawUnsafe(
      `SELECT id, notice_id, notice_key, nome_obra, valor_total, piso_75, garantia_adicional, updated_at
       FROM engineering_budgets
       WHERE user_id = $1 AND company_id = $2
       ORDER BY updated_at DESC
       LIMIT 30`,
      userId,
      companyId,
    );
    return res.json({ success: true, lista });
  } catch (err: any) {
    console.error('[Engenharia] Erro ao carregar orçamento:', err);
    return res.status(500).json({ success: false, message: 'Erro ao carregar orçamento salvo.' });
  }
});

router.put('/orcamentos', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const companyId = req.companyId || String(req.body?.companyId || '');
    if (!userId) return res.status(401).json({ success: false, message: 'Usuário não autenticado.' });
    if (!companyId) return res.status(400).json({ success: false, message: 'Selecione uma empresa para salvar o orçamento.' });

    await ensureEngineeringBudgetsTable();
    const noticeId = String(req.body?.noticeId || '').trim() || null;
    const noticeKey = noticeId || 'AVULSO';
    const nomeObra = String(req.body?.nomeObra || 'Orçamento de Engenharia').slice(0, 200);
    const payload = req.body?.payload || {};
    const valorTotal = Number(req.body?.valorTotal || 0);
    const piso75 = Number(req.body?.piso75 || 0);
    const garantiaAdicional = Number(req.body?.garantiaAdicional || 0);
    const rowId = `eng_${userId}_${companyId}_${noticeKey}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);

    await prisma.$executeRawUnsafe(
      `INSERT INTO engineering_budgets
        (id, user_id, company_id, notice_key, notice_id, nome_obra, payload, valor_total, piso_75, garantia_adicional, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, NOW())
       ON CONFLICT (user_id, company_id, notice_key)
       DO UPDATE SET
         nome_obra = EXCLUDED.nome_obra,
         payload = EXCLUDED.payload,
         valor_total = EXCLUDED.valor_total,
         piso_75 = EXCLUDED.piso_75,
         garantia_adicional = EXCLUDED.garantia_adicional,
         updated_at = NOW()`,
      rowId,
      userId,
      companyId,
      noticeKey,
      noticeId,
      nomeObra,
      JSON.stringify(payload),
      valorTotal,
      piso75,
      garantiaAdicional,
    );

    return res.json({ success: true, data: { id: rowId, noticeKey, savedAt: new Date().toISOString() } });
  } catch (err: any) {
    console.error('[Engenharia] Erro ao salvar orçamento:', err);
    return res.status(500).json({ success: false, message: 'Erro ao salvar orçamento no servidor.' });
  }
});

export default router;