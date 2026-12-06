import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { UPLOAD_FOLDERS, UploadFolder } from '../lib/fileUrls';
import { httpError } from '../lib/errors';

export const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');

for (const folder of UPLOAD_FOLDERS) {
  fs.mkdirSync(path.join(UPLOADS_ROOT, folder), { recursive: true });
}

type Kind = 'pdf' | 'image' | 'pdfOrImage';

const PDF_TYPES: Record<string, string> = { '.pdf': 'application/pdf' };
const IMAGE_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const allowedFor = (kind: Kind): Record<string, string> =>
  kind === 'pdf' ? PDF_TYPES : kind === 'image' ? IMAGE_TYPES : { ...PDF_TYPES, ...IMAGE_TYPES };

const KIND_ERROR: Record<Kind, string> = {
  pdf: 'Formato de ficheiro inválido. O relatório deve ser um documento PDF (.pdf).',
  image: 'Formato inválido. A imagem deve ser .png, .jpg, .jpeg ou .webp.',
  pdfOrImage:
    'Formato de ficheiro inválido. O comprovativo deve ser uma imagem (.png, .jpg, .jpeg, .webp) ou PDF (.pdf).',
};

/** Verifica os "magic bytes" do ficheiro: não confiamos apenas na extensão nem no mimetype enviado pelo browser. */
export const detectFileType = (buffer: Buffer): 'pdf' | 'png' | 'jpeg' | 'webp' | null => {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'webp';
  return null;
};

const createUploader = (folder: UploadFolder, prefix: string, kind: Kind, maxMb: number) => {
  const allowed = allowedFor(kind);
  return multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, path.join(UPLOADS_ROOT, folder)),
      // Nome totalmente aleatório: não expõe o nome original nem é adivinhável
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `${prefix}_${crypto.randomUUID()}${ext === '.jpeg' ? '.jpg' : ext}`);
      },
    }),
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const expectedMime = allowed[ext];
      const mimeOk = expectedMime && (file.mimetype === expectedMime || file.mimetype === 'image/jpg');
      if (mimeOk) cb(null, true);
      else cb(httpError(400, 'INVALID_FILE_TYPE', KIND_ERROR[kind]));
    },
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
  });
};

/** Depois do multer: confirma o conteúdo real do ficheiro e apaga-o se não corresponder. */
export const verifyUploadedFile = (kind: Kind) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.file) return next();
  const filePath = req.file.path;
  try {
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(16);
    fs.readSync(fd, header, 0, 16, 0);
    fs.closeSync(fd);
    const detected = detectFileType(header);
    const ok =
      detected !== null &&
      (kind === 'pdfOrImage' || (kind === 'pdf' ? detected === 'pdf' : detected !== 'pdf'));
    if (!ok) {
      fs.rmSync(filePath, { force: true });
      return next(httpError(400, 'INVALID_FILE_CONTENT', KIND_ERROR[kind]));
    }
    next();
  } catch (err) {
    fs.rmSync(filePath, { force: true });
    next(err);
  }
};

/** Converte "/uploads/sad/x.pdf" no caminho absoluto em disco (com proteção contra path traversal). */
export const resolveUploadPath = (publicPath: string | null | undefined): string | null => {
  if (!publicPath) return null;
  const match = /^\/uploads\/(sad|receipts|proofs|avatars)\/([A-Za-z0-9._-]+)$/.exec(publicPath);
  if (!match) return null;
  const full = path.resolve(UPLOADS_ROOT, match[1], match[2]);
  return full.startsWith(UPLOADS_ROOT + path.sep) ? full : null;
};

export const deleteUploadedFile = (publicPath: string | null | undefined) => {
  const full = resolveUploadPath(publicPath);
  if (full) fs.rm(full, { force: true }, () => undefined);
};

export const uploadSadReport = createUploader('sad', 'sad', 'pdf', 25);
export const uploadReimbursementReceipt = createUploader('receipts', 'fatura', 'pdfOrImage', 25);
export const uploadRefundProof = createUploader('proofs', 'devolucao', 'pdfOrImage', 25);
export const uploadAvatar = createUploader('avatars', 'avatar', 'image', 5);
