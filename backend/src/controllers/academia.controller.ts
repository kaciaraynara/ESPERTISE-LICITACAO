import { Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../database/prisma';
import { AuthRequest } from '../shared/middlewares/auth.middleware';
import { getJwtSecret } from '../shared/runtime-config';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function legacySha256(pwd: string): string {
  return crypto.createHash('sha256').update(String(pwd)).digest('hex');
}

async function ensureSeedCourses() {
  const seed = [
    {
      title: 'Do Zero à Primeira Vitória na Lei 14.133/21 (Trilha Iniciante)',
      category: 'Trilha Iniciante',
      level: 'Iniciante',
      partnerName: 'Equipe Especialista Expertise Licitatória',
      featured: true,
      description: 'Passo a passo completo para empresas iniciantes (MEI, ME e EPP): CNPJ/CNAE, SICAF gratuito, 13 certidões, Dispensa Eletrônica, leitura de edital sem medo e precificação segura.',
      lessons: [
        {
          title: 'Começando do Zero: CNPJ, CNAE e Cadastro Gratuito no Gov.br / SICAF',
          description: 'Alinhe seu CNAE ao objeto dos editais e ative seu credenciamento gratuito no SICAF (Compras.gov.br) sem burocracia.',
          lessonType: 'GUIA',
          duration: 15,
          activity: 'Verifique seus CNAEs e regime tributário em Dados da Empresa.',
        },
        {
          title: 'As 13 Certidões Obrigatórias e o Cofre de Habilitação (Arts. 62 a 70)',
          description: 'Entenda quais certidões são exigidas e como usar os benefícios da LC 123/2006 para ME/EPP não serem inabilitadas.',
          lessonType: 'GUIA',
          duration: 18,
          activity: 'Atualize suas certidões no módulo Habilitação & Documentos.',
        },
        {
          title: 'Dispensa Eletrônica na Prática: o caminho mais rápido para a primeira venda',
          description: 'Domine o Art. 75 da Lei 14.133/2021 para vencer compras diretas rápidas com menor concorrência.',
          lessonType: 'GUIA',
          duration: 20,
          activity: 'Filtre 3 oportunidades remotas na aba Dispensa Eletrônica.',
        },
        {
          title: 'Como Ler um Edital e Termo de Referência em 5 Minutos sem Medo',
          description: 'Método prático em 5 blocos para identificar exigências, riscos e prazos usando o Leitor de Editais Lado a Lado.',
          lessonType: 'GUIA',
          duration: 22,
          activity: 'Abra um edital salvo no Leitor de Editais e confira o Termo de Referência.',
        },
        {
          title: 'Formação de Preço B2G, Impostos por Dentro e Proposta Vencedora',
          description: 'Aprenda a calcular custo direto, frete CIF, impostos sobre faturamento (Simples/Presumido) e proteger sua margem líquida.',
          lessonType: 'GUIA',
          duration: 25,
          activity: 'Simule uma proposta completa com Raio-X do Preço em Criar Proposta.',
        },
      ],
    },
    {
      title: 'Lei 14.133/21 — Aplicação Prática no Pregão',
      category: 'Cursos Online',
      level: 'Essencial',
      partnerName: 'Equipe Especialista Expertise Licitatória',
      featured: false,
      description: 'Domine as fases do pregão eletrônico, habilitação jurídica/técnica, lances e julgamento sem cair em desclassificações.',
      lessons: [
        {
          title: 'Visão geral da Nova Lei de Licitações e modalidades',
          description: 'Entenda o funcionamento do Pregão Eletrônico, modos de disputa aberto/fechado e critérios de julgamento.',
          lessonType: 'GUIA',
          duration: 18,
          activity: 'Mapeie 3 editais do seu CNAE no Radar e identifique o critério de julgamento.',
        },
        {
          title: 'Leitura estratégica do Edital e Termo de Referência',
          description: 'Identifique exigências técnicas, amostras, garantias e prazos críticos antes de ofertar preço.',
          lessonType: 'GUIA',
          duration: 24,
          activity: 'Extraia os requisitos de habilitação e prazos de entrega de um edital aberto.',
        },
        {
          title: 'Habilitação jurídica, fiscal e qualificação técnica',
          description: 'Prepare atestados de capacidade técnica e certidões sem risco de inabilitação após vencer o lance.',
          lessonType: 'PDF',
          duration: 20,
          activity: 'Confira se todas as certidões no Cofre estão válidas para o certame.',
        },
      ],
    },
    {
      title: 'Gestão e Fiscalização de Contratos Públicos',
      category: 'Cursos de Extensão',
      level: 'Avançado',
      partnerName: 'Equipe Especialista Expertise Licitatória',
      featured: false,
      description: 'Execução contratual, aditivos, medições, recebimento provisório/definitivo e prevenção de glosas e sanções.',
      lessons: [
        {
          title: 'Assinatura, garantia contratual e ordem de fornecimento',
          description: 'Saiba quando iniciar a entrega, como escolher o Seguro-Garantia e garantir recebimento sem atrasos.',
          lessonType: 'GUIA',
          duration: 22,
          activity: 'Cadastre uma garantia contratual simulada em Gestão Pós-Vitória.',
        },
        {
          title: 'Aditivos de prazo e acréscimos de até 25% (Art. 124)',
          description: 'Domine os limites legais do Art. 125 (25% / 50% reformas) e evite a perda de vigência contratual.',
          lessonType: 'GUIA',
          duration: 19,
          activity: 'Calcule o limite legal de aditivo sobre um contrato de R$ 100.000.',
        },
      ],
    },
    {
      title: 'Reequilíbrio, Reajuste e Repactuação de Preços',
      category: 'Aulas ao Vivo',
      level: 'Estratégico',
      partnerName: 'Equipe Especialista Expertise Licitatória',
      featured: false,
      description: 'Como preservar sua margem de lucro em contratos de longo prazo e atas de registro de preços.',
      lessons: [
        {
          title: 'Diferença prática entre Reajuste (IPCA), Repactuação e Reequilíbrio',
          description: 'Quando usar cada instrumento da Lei 14.133/2021 para proteger sua empresa contra inflação e altas de custos.',
          lessonType: 'GUIA',
          duration: 35,
          activity: 'Simule um pedido de reequilíbrio com notas fiscais comprobatórias.',
        },
        {
          title: 'Como protocolar ofício de reequilíbrio sem indeferimento',
          description: 'Monte o dossiê documental exigido pelo TCU com notas fiscais antigas/novas e memória de cálculo.',
          lessonType: 'PDF',
          duration: 15,
          activity: 'Revise os documentos comprobatórios exigidos pelo TCU.',
        },
      ],
    },
    {
      title: 'Impugnações, Recursos e Malha Fina de Concorrentes',
      category: 'Biblioteca Digital',
      level: 'Especialista',
      partnerName: 'Equipe Especialista Expertise Licitatória',
      featured: false,
      description: 'Identifique cláusulas restritivas, afaste empresas de fachada e proteja seu direito em fase recursal.',
      lessons: [
        {
          title: 'Cláusulas nulas mais comuns e prazo decadencial (Art. 164)',
          description: 'Detecte direcionamento de marca, atestados abusivos > 50% e protocole impugnação em até 3 dias úteis.',
          lessonType: 'GUIA',
          duration: 25,
          activity: 'Analise um edital buscando exigência abusiva de atestado > 50%.',
        },
        {
          title: 'Contrarrazões recursais vencedoras na Lei 14.133/21',
          description: 'Como manifestar intenção no chat e redigir razões/contrarrazões técnicas no prazo do Art. 165.',
          lessonType: 'GUIA',
          duration: 28,
          activity: 'Estruture 3 tópicos objetivos para rebater recurso de concorrente.',
        },
      ],
    },
  ];

  // Garante de forma idempotente que todas as trilhas essenciais existam e que aulas antigas sem descrição sejam atualizadas
  const existingCourses: any[] = await prisma.$queryRawUnsafe(
    `SELECT id, title FROM academy_courses`
  );
  const existingByTitle = new Map(
    existingCourses.map((c) => [String(c.title || '').trim().toLowerCase(), String(c.id)])
  );

  for (const c of seed) {
    const key = c.title.trim().toLowerCase();
    let courseId = existingByTitle.get(key);

    if (!courseId) {
      const inserted: any[] = await prisma.$queryRawUnsafe(
        `INSERT INTO academy_courses (title, category, level, partner_name, featured, description) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        c.title, c.category, c.level, c.partnerName, c.featured, c.description
      );
      courseId = inserted[0].id;
      for (let i = 0; i < c.lessons.length; i++) {
        const l = c.lessons[i];
        await prisma.$queryRawUnsafe(
          `INSERT INTO academy_lessons (course_id, title, description, lesson_type, duration_minutes, activity_prompt, sort_order) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7)`,
          courseId, l.title, l.description, l.lessonType, l.duration, l.activity, i + 1
        );
      }
    } else {
      // Atualiza nome institucional em cursos sem parceiro externo e preenche descrições nulas em aulas antigas
      await prisma.$queryRawUnsafe(
        `UPDATE academy_courses SET partner_name = $1 WHERE id = $2::uuid AND partner_id IS NULL`,
        c.partnerName, courseId
      ).catch(() => null);
      for (const l of c.lessons) {
        await prisma.$queryRawUnsafe(
          `UPDATE academy_lessons SET description = COALESCE(NULLIF(description, ''), $1) WHERE course_id = $2::uuid AND LOWER(title) = LOWER($3)`,
          l.description, courseId, l.title
        ).catch(() => null);
      }
    }
  }
}

export class AcademiaController {
  listarCatalogo = async (req: AuthRequest, res: Response) => {
    try {
      await ensureSeedCourses();
      const userId = String(req.user?.id || 'anon');
      const courses: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, partner_id AS "partnerId", partner_name AS "partnerName", title, category, level, description, thumbnail_url AS "thumbnailUrl", featured, created_at AS "createdAt" FROM academy_courses WHERE published = true ORDER BY featured DESC, created_at DESC`
      );
      const lessons: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, course_id AS "courseId", title, description, lesson_type AS "lessonType", video_url AS "videoUrl", material_url AS "materialUrl", activity_prompt AS "activityPrompt", duration_minutes AS "durationMinutes", sort_order AS "sortOrder" FROM academy_lessons ORDER BY sort_order ASC, created_at ASC`
      );
      const progress: any[] = await prisma.$queryRawUnsafe(
        `SELECT lesson_id AS "lessonId", completed FROM academy_progress WHERE user_id = $1`,
        userId
      );
      const doneSet = new Set(progress.filter((p) => p.completed).map((p) => String(p.lessonId)));

      const seenTitles = new Set<string>();
      const uniqueCourses = courses.filter((c) => {
        const key = String(c.title || '').trim().toLowerCase();
        if (!key || seenTitles.has(key)) return false;
        seenTitles.add(key);
        return true;
      });

      const data = uniqueCourses.map((c) => {
        const courseLessons = lessons
          .filter((l) => String(l.courseId) === String(c.id))
          .map((l) => ({ ...l, completed: doneSet.has(String(l.id)) }));
        const total = courseLessons.length;
        const concluidas = courseLessons.filter((l) => l.completed).length;
        const progresso = total > 0 ? Math.round((concluidas / total) * 100) : 0;
        return { ...c, lessons: courseLessons, progresso, totalAulas: total, aulasConcluidas: concluidas };
      });

      return res.json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro ao carregar Academia' });
    }
  };

  alternarConclusaoAula = async (req: AuthRequest, res: Response) => {
    try {
      const userId = String(req.user?.id || '');
      const lessonId = String(req.params.lessonId || '').trim();
      if (!userId) return res.status(401).json({ success: false, message: 'Não autenticado' });
      if (!UUID_RE.test(lessonId)) return res.status(400).json({ success: false, message: 'Identificador de aula inválido.' });

      const lessonRows: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, course_id AS "courseId" FROM academy_lessons WHERE id = $1::uuid`,
        lessonId
      );
      if (!lessonRows.length) return res.status(404).json({ success: false, message: 'Aula não encontrada' });

      const existing: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, completed FROM academy_progress WHERE user_id = $1 AND lesson_id = $2::uuid`,
        userId, lessonId
      );

      let completed = true;
      if (existing.length > 0) {
        completed = !existing[0].completed;
        await prisma.$queryRawUnsafe(
          `UPDATE academy_progress SET completed = $1, completed_at = NOW() WHERE id = $2::uuid`,
          completed, existing[0].id
        );
      } else {
        await prisma.$queryRawUnsafe(
          `INSERT INTO academy_progress (user_id, course_id, lesson_id, completed) VALUES ($1, $2::uuid, $3::uuid, true)`,
          userId, lessonRows[0].courseId, lessonId
        );
      }

      return res.json({ success: true, completed });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro ao salvar progresso' });
    }
  };

  cadastrarParceiro = async (req: Request, res: Response) => {
    try {
      const { name, email, password, specialty, bio } = req.body || {};
      if (!name || !email || !password) {
        return res.status(400).json({ success: false, message: 'Nome, e-mail e senha são obrigatórios.' });
      }
      const cleanEmail = String(email).trim().toLowerCase();
      const exists: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM academy_partners WHERE email = $1`, cleanEmail);
      if (exists.length > 0) {
        return res.status(409).json({ success: false, message: 'Já existe um parceiro cadastrado com este e-mail.' });
      }
      const passwordHash = await bcrypt.hash(String(password), 10);
      const rows: any[] = await prisma.$queryRawUnsafe(
        `INSERT INTO academy_partners (name, email, password_hash, specialty, bio) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, email, specialty, bio, status`,
        String(name).trim(), cleanEmail, passwordHash, specialty || 'Especialista em Licitações', bio || ''
      );
      const partner = rows[0];
      const token = jwt.sign({ partnerId: partner.id, email: partner.email, name: partner.name, role: 'ACADEMY_PARTNER' }, getJwtSecret(), { expiresIn: '7d' });
      return res.status(201).json({ success: true, token, partner });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro ao cadastrar parceiro' });
    }
  };

  loginParceiro = async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rows: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, name, email, password_hash AS "passwordHash", specialty, bio, status FROM academy_partners WHERE email = $1`,
        cleanEmail
      );
      const storedHash = String(rows[0]?.passwordHash || '');
      const rawPwd = String(password || '');
      const isBcrypt = /^\$2[aby]\$/.test(storedHash);
      const valid = rows.length > 0 && (isBcrypt ? await bcrypt.compare(rawPwd, storedHash) : storedHash === legacySha256(rawPwd));
      if (!valid) {
        return res.status(401).json({ success: false, message: 'E-mail ou senha de parceiro inválidos.' });
      }
      const partner = rows[0];
      const token = jwt.sign({ partnerId: partner.id, email: partner.email, name: partner.name, role: 'ACADEMY_PARTNER' }, getJwtSecret(), { expiresIn: '7d' });
      return res.json({ success: true, token, partner: { id: partner.id, name: partner.name, email: partner.email, specialty: partner.specialty, bio: partner.bio } });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro no login do parceiro' });
    }
  };

  private resolvePartner(req: Request): { partnerId: string; name: string } | null {
    const authHeader = req.headers.authorization || '';
    const rawToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!rawToken) return null;
    try {
      const decoded: any = jwt.verify(rawToken, getJwtSecret());
      if (decoded?.partnerId) return { partnerId: decoded.partnerId, name: decoded.name || 'Professor Parceiro' };
      return null;
    } catch {
      return null;
    }
  }

  meusCursosParceiro = async (req: Request, res: Response) => {
    try {
      const partner = this.resolvePartner(req);
      if (!partner) return res.status(401).json({ success: false, message: 'Token de parceiro inválido.' });
      const courses: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, title, category, level, description, thumbnail_url AS "thumbnailUrl", created_at AS "createdAt" FROM academy_courses WHERE partner_id = $1::uuid ORDER BY created_at DESC`,
        partner.partnerId
      );
      const lessons: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, course_id AS "courseId", title, description, lesson_type AS "lessonType", video_url AS "videoUrl", material_url AS "materialUrl", activity_prompt AS "activityPrompt", duration_minutes AS "durationMinutes", sort_order AS "sortOrder" FROM academy_lessons WHERE course_id IN (SELECT id FROM academy_courses WHERE partner_id = $1::uuid) ORDER BY sort_order ASC`,
        partner.partnerId
      );
      const data = courses.map((c) => ({
        ...c,
        lessons: lessons.filter((l) => String(l.courseId) === String(c.id)),
      }));
      return res.json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro ao listar cursos do parceiro' });
    }
  };

  criarCursoParceiro = async (req: Request, res: Response) => {
    try {
      const partner = this.resolvePartner(req);
      if (!partner) return res.status(401).json({ success: false, message: 'Token de parceiro inválido.' });
      const { title, category, level, description, thumbnailUrl } = req.body || {};
      if (!title || !description) {
        return res.status(400).json({ success: false, message: 'Título e descrição do curso são obrigatórios.' });
      }
      const rows: any[] = await prisma.$queryRawUnsafe(
        `INSERT INTO academy_courses (partner_id, partner_name, title, category, level, description, thumbnail_url) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7) RETURNING id, title, category, level, description, thumbnail_url AS "thumbnailUrl"`,
        partner.partnerId, partner.name, String(title).trim(), category || 'Cursos Online', level || 'Essencial', String(description).trim(), thumbnailUrl || null
      );
      return res.status(201).json({ success: true, data: { ...rows[0], lessons: [] } });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro ao criar curso' });
    }
  };

  criarAulaParceiro = async (req: Request, res: Response) => {
    try {
      const partner = this.resolvePartner(req);
      if (!partner) return res.status(401).json({ success: false, message: 'Token de parceiro inválido.' });
      const courseId = String(req.params.courseId || '').trim();
      const { title, description, lessonType, videoUrl, materialUrl, activityPrompt, durationMinutes } = req.body || {};
      if (!UUID_RE.test(courseId)) return res.status(400).json({ success: false, message: 'Identificador de curso inválido.' });
      if (!title) return res.status(400).json({ success: false, message: 'Título da aula é obrigatório.' });

      const own: any[] = await prisma.$queryRawUnsafe(
        `SELECT id FROM academy_courses WHERE id = $1::uuid AND partner_id = $2::uuid`,
        courseId, partner.partnerId
      );
      if (!own.length) return res.status(403).json({ success: false, message: 'Curso não pertence a este parceiro.' });

      const rows: any[] = await prisma.$queryRawUnsafe(
        `INSERT INTO academy_lessons (course_id, title, description, lesson_type, video_url, material_url, activity_prompt, duration_minutes) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8) RETURNING id, course_id AS "courseId", title, description, lesson_type AS "lessonType", video_url AS "videoUrl", material_url AS "materialUrl", activity_prompt AS "activityPrompt", duration_minutes AS "durationMinutes"`,
        courseId, String(title).trim(), description || '', lessonType || 'VIDEO', videoUrl || null, materialUrl || null, activityPrompt || null, Number(durationMinutes || 15)
      );
      return res.status(201).json({ success: true, data: rows[0] });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || 'Erro ao publicar aula' });
    }
  };
}

export const academiaController = new AcademiaController();