import { Router, Request, Response } from 'express';
import { simularOrcamentoEngenharia } from './engenharia-engine.service';
import { gerarPlanilhaEngenhariaXlsx } from './engenharia-excel.service';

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

export default router;