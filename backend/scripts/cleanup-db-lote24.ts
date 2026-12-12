import 'dotenv/config';
import { prisma } from '../src/database/prisma';
import { sanitizeProfileKeywordsForCnae } from '../src/services/cnae-compatibility.service';

async function main() {
  let empresasAtualizadas = 0;
  const companies = await prisma.company.findMany({
    select: { id: true, cnaePrincipal: true, nicho: true, palavrasChave: true },
  });

  for (const c of companies) {
    const orig = Array.isArray(c.palavrasChave) ? c.palavrasChave : [];
    const clean = sanitizeProfileKeywordsForCnae(c.cnaePrincipal, c.nicho, orig);
    if (JSON.stringify(orig) !== JSON.stringify(clean)) {
      await prisma.company.update({
        where: { id: c.id },
        data: { palavrasChave: clean },
      });
      empresasAtualizadas += 1;
    }
  }

  const obrasSuspeitas = await prisma.procurementNotice.findMany({
    where: { objectType: 'OBRAS' },
    select: { id: true, object: true },
    take: 2000,
  });

  const reObraReal = /\b(obra|obras|engenharia|pavimentacao|asfalto|drenagem|terraplenagem|edificacao|alvenaria|construcao civil|reforma predial|saneamento)\b/i;
  const reBens = /\b(medicamento|medicamentos|uniforme|uniformes|vestuario|roupa|calcado|alimento|alimenticio|merenda|computador|notebook|mobiliario|ar[-\s]?condicionado|papelaria|material escolar|cozinha)\b/i;
  const reServicos = /\b(software|licenca de uso|sistema|suporte tecnico|limpeza|conservacao|vigilancia|seguranca patrimonial|locacao)\b/i;

  let editaisReclassificados = 0;
  for (const ed of obrasSuspeitas) {
    const txt = String(ed.object || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (reObraReal.test(txt)) continue;
    let novoTipo: string | null = null;
    if (reBens.test(txt)) novoTipo = 'BENS';
    else if (reServicos.test(txt)) novoTipo = 'SERVICOS';
    if (novoTipo) {
      await prisma.procurementNotice.update({
        where: { id: ed.id },
        data: { objectType: novoTipo },
      });
      editaisReclassificados += 1;
    }
  }

  console.log(`[CLEANUP_LOTE24] Empresas sanitizadas: ${empresasAtualizadas} | Editais OBRAS reclassificados: ${editaisReclassificados}`);
}

main()
  .catch((err) => {
    console.error('[CLEANUP_LOTE24] Erro:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
