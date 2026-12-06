import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { UserService } from '../services/user.service';
import { AuditService } from '../services/audit.service';

const createUserSchema = z.object({
  email: z.string().trim().email('Email inválido'),
  fullName: z.string().trim().min(3, 'O nome deve ter pelo menos 3 caracteres').max(120),
  departmentId: z.string().uuid('ID de departamento inválido'),
  assignedDepartmentId: z.string().uuid().nullable().optional(),
  position: z.string().trim().min(2, 'O cargo é obrigatório').max(80),
  role: z.nativeEnum(Role).optional(),
  taskgroups: z.array(z.string().max(80)).max(30).optional(),
  careerHistory: z.array(z.string().max(120)).max(30).optional(),
  highestPreviousPosition: z.enum(['NONE', 'TRAINEE', 'JUNIOR_CONSULTANT']).optional(),
  previousPositions: z.array(z.string().max(120)).max(30).optional(),
});

const updateUserSchema = z.object({
  fullName: z.string().trim().min(3).max(120).optional(),
  departmentId: z.string().uuid().optional(),
  assignedDepartmentId: z.string().uuid().nullable().optional(),
  position: z.string().trim().min(2).max(80).optional(),
  role: z.nativeEnum(Role).optional(),
  taskgroups: z.array(z.string().max(80)).max(30).optional(),
  careerHistory: z.array(z.string().max(120)).max(30).optional(),
  isActive: z.boolean().optional(),
});

export class UserController {
  static async getAll(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json({ users: await UserService.getAllUsers() });
    } catch (error) {
      next(error);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json({ user: await UserService.getUserById(req.params.id) });
    } catch (error) {
      next(error);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createUserSchema.parse(req.body);
      const user = await UserService.createUser({ ...validated, actorId: req.user!.id });
      res.status(201).json({
        message: user.activation.emailSent
          ? `Membro criado. Foi enviado um link de ativação para ${user.email}.`
          : 'Membro criado. O email não pôde ser enviado: partilha o link de ativação com o membro.',
        user,
      });
    } catch (error) {
      next(error);
    }
  }

  static async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = updateUserSchema.parse(req.body);
      const user = await UserService.updateUser(req.params.id, validated, req.user!.id);
      res.status(200).json({ message: 'Membro atualizado com sucesso', user });
    } catch (error) {
      next(error);
    }
  }

  /** Envia ao membro um link para definir nova palavra-passe (o admin nunca escolhe nem vê a password). */
  static async sendPasswordReset(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json(await UserService.sendPasswordReset(req.params.id, req.user!.id));
    } catch (error) {
      next(error);
    }
  }

  static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json(await UserService.deleteUser(req.params.id, req.user!.id));
    } catch (error) {
      next(error);
    }
  }

  static async getDepartments(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json({ departments: await UserService.getDepartments() });
    } catch (error) {
      next(error);
    }
  }

  static async getContacts(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json({ groups: await UserService.getContacts() });
    } catch (error) {
      next(error);
    }
  }

  static async exportMyData(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await UserService.exportMyData(req.user!.id);
      res.setHeader('Content-Disposition', 'attachment; filename="os-meus-dados-yme.json"');
      res.status(200).json(data);
    } catch (error) {
      next(error);
    }
  }

  static async getDashboardSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json(await UserService.getDashboardSummary(req.user!.id));
    } catch (error) {
      next(error);
    }
  }

  static async uploadAvatar(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.file) {
        res.status(400).json({ error: { code: 'NO_FILE', message: 'Nenhuma imagem foi enviada.' } });
        return;
      }
      const user = await UserService.updateAvatar(req.user!.id, `/uploads/avatars/${req.file.filename}`);
      res.status(200).json({ user, message: 'Foto de perfil atualizada com sucesso!' });
    } catch (error) {
      next(error);
    }
  }

  static async getAuditLog(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 50;
      const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : undefined;
      res.status(200).json(await AuditService.list({ page, limit, entityType }));
    } catch (error) {
      next(error);
    }
  }
}
