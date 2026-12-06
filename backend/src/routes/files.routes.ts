import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { verifyFileSignature } from '../lib/fileUrls';
import { resolveUploadPath } from '../middlewares/upload';

/**
 * Serve ficheiros carregados apenas com um URL assinado e válido (ver lib/fileUrls.ts).
 * Montado em /uploads.
 */
const router = Router();

const CONTENT_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

router.get('/:folder/:file', (req, res) => {
  const publicPath = `/uploads/${req.params.folder}/${req.params.file}`;

  if (!verifyFileSignature(publicPath, req.query.exp, req.query.sig)) {
    res.status(403).json({
      error: { code: 'FILE_LINK_INVALID', message: 'Link inválido ou expirado. Atualiza a página e tenta de novo.' },
    });
    return;
  }

  const fullPath = resolveUploadPath(publicPath);
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ficheiro não encontrado.' } });
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  res.setHeader('Content-Type', CONTENT_TYPES[ext] || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(fullPath)}"`);
  res.sendFile(fullPath);
});

export default router;
