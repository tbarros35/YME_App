import { Router } from 'express';
import { UserController } from '../controllers/user.controller';
import { authenticate, requireRole } from '../middlewares/auth';
import { uploadAvatar, verifyUploadedFile } from '../middlewares/upload';
import { Role } from '@prisma/client';

const router = Router();

// Acesso de qualquer membro
router.get('/dashboard', authenticate, UserController.getDashboardSummary);
router.get('/departments', authenticate, UserController.getDepartments);
router.get('/contacts', authenticate, UserController.getContacts);
router.get('/me/export', authenticate, UserController.exportMyData);
router.post('/profile/avatar', authenticate, uploadAvatar.single('avatar'), verifyUploadedFile('image'), UserController.uploadAvatar);

// Registo de auditoria (apenas Executive Board)
router.get('/audit-log', authenticate, requireRole(Role.ADMIN), UserController.getAuditLog);

// Diretório (Admins, Diretores, RH e Legal & Finance)
router.get(
  '/',
  authenticate,
  (req, res, next) => {
    if (
      req.user?.role === Role.ADMIN ||
      req.user?.role === Role.DIRECTOR ||
      req.user?.departmentName === 'Human Resources' ||
      req.user?.departmentName === 'Legal & Finance'
    ) {
      next();
      return;
    }
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Acesso reservado.' } });
  },
  UserController.getAll
);

router.get('/:id', authenticate, requireRole(Role.DIRECTOR, Role.ADMIN), UserController.getById);

// Gestão de membros (apenas Executive Board)
router.post('/', authenticate, requireRole(Role.ADMIN), UserController.create);
router.put('/:id', authenticate, requireRole(Role.ADMIN), UserController.update);
router.post('/:id/password-reset', authenticate, requireRole(Role.ADMIN), UserController.sendPasswordReset);
router.delete('/:id', authenticate, requireRole(Role.ADMIN), UserController.delete);

export default router;
