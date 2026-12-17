import cron from 'node-cron';
import { Resend } from 'resend';
import { prisma } from '../database/prisma';
import { isDatabaseConfigured } from '../config/env';

const DEFAULT_CRON = '0 */2 * * *'; // A cada 2 horas
const DEFAULT_TIMEZONE = 'America/Sao_Paulo';
let tableReady = false;

interface PncpRef {
  cnpj: string;
  sequencial: string;
  ano: string;
}

function parsePncpControlNumber(raw: string | null | undefined): PncpRef | null {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (!m) return null;
  return { cnpj: m[1], sequencial: String(Number(m[2])), ano: m[3] };
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function ensureSnapshotTable(): Promise<void> {
  if (tableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS pncp_watch_snapshots (
      pncp_id TEXT PRIMARY KEY,
      situacao TEXT,
      data_atualizacao TEXT,
      data_abertura TEXT,
      valor_estimado DOUBLE PRECISION,
      checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  tableReady = true;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runPncpWatcherScan(): Promise<{ verificados: number; alteracoes: number; emails: number }> {
  if (!isDatabaseConfigured()) {
    return { verificados: 0, alteracoes: 0, emails: 0 };
  }

  await ensureSnapshotTable();

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.EMAIL_FROM?.trim() || 'Expertise Licitatória <alertas@expertiselicitatoria.com.br>';
  const appUrl = (process.env.FRONTEND_URL || 'https://expertiselicitatoria.com.br').replace(/\/+$/, '');
  const resend = apiKey ? new Resend(apiKey) : null;

  const rows: Array<{
    notice_id: string;
    pncp_id: string;
    buyer_name: string | null;
    object: string | null;
    user_email: string | null;
    user_name: string | null;
  }> = (await prisma.$queryRawUnsafe<any[]>(`
    SELECT DISTINCT ON (pn.pncp_id)
      pn.id AS notice_id,
      pn.pncp_id AS pncp_id,
      pn.buyer_name AS buyer_name,
      pn.object AS object,
      u.email AS user_email,
      u.name AS user_name
    FROM company_monitored_notices cmn
    INNER JOIN procurement_notices pn ON pn.id = cmn.notice_id
    INNER JOIN companies c ON c.id = cmn.company_id
    INNER JOIN users u ON u.id = c.user_id
    WHERE pn.pncp_id IS NOT NULL
      AND pn.pncp_id <> ''
    ORDER BY pn.pncp_id, cmn.created_at DESC
    LIMIT 30
  `).catch(() => [])) as any[];

  let verificados = 0;
  let alteracoes = 0;
  let emails = 0;

  for (const row of rows) {
    const ref = parsePncpControlNumber(row.pncp_id);
    if (!ref) continue;

    try {
      const url = `https://pncp.gov.br/api/consulta/v1/orgaos/${ref.cnpj}/compras/${ref.ano}/${ref.sequencial}`;
      const resp = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        await sleep(300);
        continue;
      }

      const data: any = await resp.json();
      verificados += 1;

      const situacao = String(data?.situacaoCompraNome || '').trim() || null;
      const dataAtualizacao = String(data?.dataAtualizacao || '').trim() || null;
      const dataAbertura = String(data?.dataAberturaProposta || '').trim() || null;
      const valorEstimado = Number.isFinite(Number(data?.valorTotalEstimado)) ? Number(data.valorTotalEstimado) : null;

      const prevRows: any[] = await prisma.$queryRawUnsafe(
        `SELECT situacao, data_atualizacao, data_abertura, valor_estimado FROM pncp_watch_snapshots WHERE pncp_id = $1 LIMIT 1`,
        row.pncp_id,
      );
      const prev = prevRows[0] || null;

      const mudouSituacao = Boolean(prev && prev.situacao && situacao && prev.situacao !== situacao);
      const mudouAbertura = Boolean(prev && prev.data_abertura && dataAbertura && prev.data_abertura !== dataAbertura);
      const mudouAtualizacao = Boolean(prev && prev.data_atualizacao && dataAtualizacao && prev.data_atualizacao !== dataAtualizacao);

      await prisma.$executeRawUnsafe(
        `INSERT INTO pncp_watch_snapshots (pncp_id, situacao, data_atualizacao, data_abertura, valor_estimado, checked_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (pncp_id)
         DO UPDATE SET
           situacao = EXCLUDED.situacao,
           data_atualizacao = EXCLUDED.data_atualizacao,
           data_abertura = EXCLUDED.data_abertura,
           valor_estimado = EXCLUDED.valor_estimado,
           checked_at = NOW()`,
        row.pncp_id,
        situacao,
        dataAtualizacao,
        dataAbertura,
        valorEstimado,
      );

      if (mudouSituacao || mudouAbertura || mudouAtualizacao) {
        alteracoes += 1;
        const motivos: string[] = [];
        if (mudouSituacao) motivos.push(`Situação alterada de "${prev.situacao}" para "${situacao}"`);
        if (mudouAbertura) motivos.push(`Data de abertura alterada para ${dataAbertura}`);
        if (mudouAtualizacao && !mudouSituacao && !mudouAbertura) motivos.push(`Nova atualização/retificação oficial publicada no PNCP`);

        if (resend && row.user_email) {
          const subject = `Atualização oficial no PNCP: ${row.buyer_name || row.pncp_id}`;
          const html = `
            <div style="font-family: Arial, sans-serif; color: #0F172A; max-width: 600px;">
              <h2 style="color: #0B192C; margin-bottom: 8px;">Movimentação oficial detectada</h2>
              <p>Olá, ${escapeHtml(row.user_name || 'licitante')}.</p>
              <p>O monitoramento automático identificou uma alteração oficial no PNCP para o edital:</p>
              <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px; margin: 14px 0;">
                <strong>${escapeHtml(row.buyer_name || 'Órgão público')}</strong><br/>
                <span style="color: #475569; font-size: 13px;">${escapeHtml((row.object || '').slice(0, 220))}</span><br/>
                <ul style="margin: 10px 0 0 16px; color: #C2410C; font-weight: bold;">
                  ${motivos.map((m) => `<li>${escapeHtml(m)}</li>`).join('')}
                </ul>
              </div>
              <p>
                <a href="${appUrl}/fornecedor/licitacoes/${encodeURIComponent(row.notice_id)}"
                   style="display: inline-block; background: #FF6600; color: #FFFFFF; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: bold;">
                  Ver edital na Expertise
                </a>
              </p>
            </div>
          `;
          await resend.emails.send({
            from: fromEmail,
            to: row.user_email,
            subject,
            html,
          }).then(() => { emails += 1; }).catch(() => null);
        }
      }

      await sleep(400);
    } catch {
      await sleep(300);
    }
  }

  return { verificados, alteracoes, emails };
}

export function setupPncpWatcherCron(): void {
  const cronExpression = process.env.PNCP_WATCHER_CRON || DEFAULT_CRON;
  const timezone = process.env.TZ || DEFAULT_TIMEZONE;

  if (!cron.validate(cronExpression)) {
    console.error(`[PncpWatcherCron] Expressão cron inválida: ${cronExpression}`);
    return;
  }

  cron.schedule(
    cronExpression,
    async () => {
      try {
        const res = await runPncpWatcherScan();
        if (res.alteracoes > 0 || res.emails > 0) {
          console.info(`[PncpWatcherCron] Verificados: ${res.verificados} | Alterações: ${res.alteracoes} | E-mails: ${res.emails}`);
        }
      } catch (err) {
        console.error('[PncpWatcherCron] Erro na varredura automática:', err);
      }
    },
    { timezone },
  );

  console.info(`[PncpWatcherCron] Worker ativo: ${cronExpression} (${timezone})`);
}
