import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';

export type UserRole = 'fornecedor' | 'admin' | 'super_admin';

export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const role = req.user?.role;

    if (!role) {
      return res.status(401).json({ success: false, message: 'Usuário não autenticado' });
    }

    if (role === 'super_admin') {
      return next();
    }

    if (!roles.includes(role)) {
      return res.status(403).json({
        success: false,
        message: 'Permissão insuficiente para acessar este recurso',
      });
    }

    return next();
  };
}
