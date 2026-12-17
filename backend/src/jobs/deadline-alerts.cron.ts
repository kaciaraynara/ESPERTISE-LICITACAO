import cron from 'node-cron';
import { DeadlineStatus } from '@prisma/client';
import { Resend } from 'resend';
import { prisma } from '../database/prisma';
import { isDatabaseConfigured } from '../config/env';

const DEFAULT_CRON = '*/30 * * * *'; // A cada 30 minutos
const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

// Evita reenviar o mesmo alerta dentro do mesmo ciclo de vida do processo
const sentWindowKeys = new Set<string>();

function resolveWindow(hoursLeft: number): '2H' | '24H' | '48H' | null {
  if (hoursLeft <= 0) return null;
  if (hoursLeft <= 2.5) return '2H';
  if (hoursLeft <= 24.5) return '24H';
  if (hoursLeft <= 48.5) return '48H';
  return null;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function runDeadlineAlertsScan(): Promise<{ verificados: number; enviados: number }> {
  if (!isDatabaseConfigured()) {
    return { verificados: 0, enviados: 0 };
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.EMAIL_FROM?.trim() || 'Expertise Licitatória <alertas@expertiselicitatoria.com.br>';
  const appUrl = (process.env.FRONTEND_URL || 'https://expertiselicitatoria.com.br').replace(/\/+$/, '');

  if (!apiKey) {
    return { verificados: 0, enviados: 0 };
  }

  const now = new Date();
  const in48h = new Date(now.getTime() + 48.5 * 60 * 60 * 1000);

  const deadlines = await prisma.deadline.findMany({
    where: {
      status: DeadlineStatus.PENDENTE,
      dueAt: {
        gt: now,
        lte: in48h,
      },
    },
    include: {
      user: { select: { id: true, email: true, nome: true } },
      company: { select: { razaoSocial: true, nomeFantasia: true } },
    },
    take: 200,
  });

  const resend = new Resend(apiKey);
  let enviados = 0;

  for (const dl of deadlines) {
    const email = dl.user?.email?.trim();
    if (!email || !dl.dueAt) continue;

    const hoursLeft = (new Date(dl.dueAt).getTime() - now.getTime()) / (1000 * 60 * 60);
    const windowKey = resolveWindow(hoursLeft);
    if (!windowKey) continue;

    const dedupeKey = `${dl.id}:${windowKey}`;
    if (sentWindowKeys.has(dedupeKey)) continue;

    const prazoLabel =
      windowKey === '2H'
        ? 'vence em menos de 2 horas'
        : windowKey === '24H'
        ? 'vence nas próximas 24 horas'
        : 'vence nas próximas 48 horas';

    const dataFormatada = new Date(dl.dueAt).toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const nomeUsuario = dl.user?.nome?.split(' ')[0] || 'Cliente';
    const empresaNome = dl.company?.nomeFantasia || dl.company?.razaoSocial || 'Sua empresa';
    const subject = `[Expertise] Atenção: ${dl.title} (${prazoLabel})`;

    const html = `
      <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: #081C3A; padding: 20px 24px;">
          <h2 style="color: #ffffff; margin: 0; font-size: 18px;">Alerta automático de prazo</h2>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 12px;">Olá, <strong>${escapeHtml(nomeUsuario)}</strong>,</p>
          <p style="margin: 0 0 16px; color: #334155;">
            O prazo abaixo vinculado à empresa <strong>${escapeHtml(empresaNome)}</strong> <strong>${prazoLabel}</strong>:
          </p>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; margin-bottom: 16px;">
            <p style="margin: 0 0 6px; font-weight: bold; color: #081C3A;">${escapeHtml(dl.title)}</p>
            <p style="margin: 0; font-size: 13px; color: #475569;"><strong>Data/hora limite:</strong> ${escapeHtml(dataFormatada)}</p>
            ${dl.description ? `<p style="margin: 8px 0 0; font-size: 13px; color: #475569;">${escapeHtml(dl.description.slice(0, 350))}</p>` : ''}
          </div>
          <a href="${appUrl}/fornecedor/prazos" style="display: inline-block; background: #FF6600; color: #ffffff; text-decoration: none; font-weight: bold; padding: 11px 18px; border-radius: 10px; font-size: 13px;">
            Abrir Prazos e Alertas
          </a>
        </div>
      </div>
    `;

    try {
      await resend.emails.send({
        from: fromEmail,
        to: email,
        subject,
        html,
      });
      sentWindowKeys.add(dedupeKey);
      enviados += 1;
    } catch (err) {
      console.warn('[DeadlineAlertsCron] Falha ao enviar e-mail para', email, err);
    }
  }

  return { verificados: deadlines.length, enviados };
}

export function setupDeadlineAlertsCron(): void {
  const cronExpression = process.env.DEADLINE_ALERTS_CRON || DEFAULT_CRON;
  const timezone = process.env.CRON_TZ || DEFAULT_TIMEZONE;

  if (!cron.validate(cronExpression)) {
    console.error(`[DeadlineAlertsCron] Expressão cron inválida: ${cronExpression}`);
    return;
  }

  cron.schedule(
    cronExpression,
    async () => {
      try {
        const result = await runDeadlineAlertsScan();
        if (result.enviados > 0) {
          console.info(`[DeadlineAlertsCron] ${result.enviados} alerta(s) enviado(s) automaticamente por e-mail.`);
        }
      } catch (err) {
        console.error('[DeadlineAlertsCron] Erro na varredura automática de prazos:', err);
      }
    },
    { timezone },
  );

  console.info(`[DeadlineAlertsCron] Worker ativo: ${cronExpression} (${timezone})`);
}
