import axios from 'axios';
import {
  extrairPregoeiroDeTextoPdf,
  extrairParticipantesDeTextoPdf,
  getTceCoverageInfo,
  consultarTceCe,
} from './tce-intelligence.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('tce-intelligence.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('extrai pregoeiro e equipe de apoio reais de texto de edital/ata sem inventar', () => {
    const texto = `
      PREFEITURA MUNICIPAL DE IPU
      PREGÃO ELETRÔNICO Nº 010/2025
      Pregoeiro: MARIA CLARA DE SOUSA
      Equipe de Apoio: JOAO PEDRO LIMA, ANA PAULA FERREIRA
    `;
    const res = extrairPregoeiroDeTextoPdf(texto, 'EDITAL_PDF');
    expect(res.pregoeiros).toHaveLength(1);
    expect(res.pregoeiros[0].nome).toBe('MARIA CLARA DE SOUSA');
    expect(res.equipeApoio.map((e) => e.nome)).toEqual([
      'JOAO PEDRO LIMA',
      'ANA PAULA FERREIRA',
    ]);
  });

  it('retorna vazio quando texto nao traz pregoeiro explicito', () => {
    const res = extrairPregoeiroDeTextoPdf('Objeto: Aquisição de material escolar.', 'EDITAL_PDF');
    expect(res.pregoeiros).toHaveLength(0);
    expect(res.equipeApoio).toHaveLength(0);
  });

  it('extrai participantes com CNPJ de ata oficial', () => {
    const texto = '12.345.678/0001-90 - ALFA COMERCIO LTDA\n98.765.432/0001-10 - BETA SERVICOS ME';
    const parts = extrairParticipantesDeTextoPdf(texto);
    expect(parts).toHaveLength(2);
    expect(parts[0].cnpj).toBe('12345678000190');
    expect(parts[1].cnpj).toBe('98765432000110');
  });

  it('informa cobertura honesta para estados com e sem API aberta de TCE', () => {
    const ce = getTceCoverageInfo('CE');
    expect(ce.possuiApiAberta).toBe(true);
    expect(ce.orgaoTce).toContain('TCE-CE');

    const sp = getTceCoverageInfo('SP');
    expect(sp.possuiApiAberta).toBe(false);
    expect(sp.orgaoTce).toContain('TCE-SP');
  });

  it('consulta TCE-CE SIM filtrando membros ativos e casando licitantes', async () => {
    mockedAxios.get.mockImplementation(async (url: string) => {
      if (url.includes('/municipios')) {
        return { data: { elements: [{ codigo_municipio: '078', nome_municipio: 'IPU' }] } } as any;
      }
      if (url.includes('/identificacao_responsaveis_contratacao')) {
        return {
          data: {
            elements: [
              {
                nome_membro: 'SAVIO RIBEIRO PAULINO',
                tipo_membro: '2',
                numero_comissao_licitacao: '07',
                data_saida_membro: null,
              },
              {
                nome_membro: 'MEMBRO DESLIGADO ANTIGO',
                tipo_membro: '4',
                numero_comissao_licitacao: '07',
                data_saida_membro: '2024-12-01T00:00:00',
              },
            ],
          },
        } as any;
      }
      if (url.includes('/licitantes_fornecedores_bens_servicos')) {
        return {
          data: {
            elements: [
              {
                numero_licitacao: '0920240001SRP',
                numero_documento_negociante: '13858769000197',
                nome_negociante: '7SERV GESTAO DE BENEFICIOS',
                nome_municipio_negociante: 'Fortaleza',
                codigo_uf: 'CE',
              },
            ],
          },
        } as any;
      }
      return { data: { elements: [] } } as any;
    });

    const out = await consultarTceCe({ municipio: 'IPU', dataAbertura: '2025-03-10' });
    expect(out.consultado).toBe(true);
    expect(out.pregoeiros.map((p) => p.nome)).toEqual(['SAVIO RIBEIRO PAULINO']);
    expect(out.equipeApoio).toHaveLength(0);
    expect(out.participantes).toHaveLength(1);
    expect(out.participantes[0].cnpj).toBe('13858769000197');
  });
});
