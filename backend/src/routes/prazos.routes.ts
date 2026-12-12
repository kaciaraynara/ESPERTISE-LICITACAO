import { Router, RequestHandler } from 'express';
import { PrazosController } from '../controllers/prazos.controller';
import { requireRole } from '../shared/middlewares/role.middleware';

const router = Router();
const controller = new PrazosController();

const handle = (handler: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const fornecedorOuContador = requireRole('fornecedor') as RequestHandler;

router.get('/', fornecedorOuContador, handle(controller.listar.bind(controller) as RequestHandler));
router.get('/pca-alertas', fornecedorOuContador, handle(controller.listarAlertasPca.bind(controller) as RequestHandler));
router.post('/pca-alertas', fornecedorOuContador, handle(controller.ativarAlertaPca.bind(controller) as RequestHandler));
router.post('/pca-alertas/desativar', fornecedorOuContador, handle(controller.desativarAlertaPca.bind(controller) as RequestHandler));
router.post('/sincronizar-monitorados', fornecedorOuContador, handle(controller.sincronizarMonitorados.bind(controller) as RequestHandler));
router.post('/', fornecedorOuContador, handle(controller.criar.bind(controller) as RequestHandler));
router.patch('/:id/concluir', fornecedorOuContador, handle(controller.concluir.bind(controller) as RequestHandler));

export default router;
