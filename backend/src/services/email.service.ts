import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env';

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const layout = (title: string, bodyHtml: string) => `
<!DOCTYPE html>
<html lang="pt">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #151e33;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden;">
    <div style="background-color: #151e33; padding: 28px 24px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0; font-size: 22px; font-weight: 800;">YME APP</h1>
      <p style="color: rgba(255,255,255,0.7); margin: 6px 0 0; font-size: 13px;">Plataforma Interna de Membros</p>
    </div>
    <div style="padding: 32px 24px;">${bodyHtml}</div>
    <div style="background-color: #f8fafc; padding: 16px 24px; text-align: center; border-top: 1px solid #e2e8f0;">
      <p style="font-size: 11px; color: #94a3b8; margin: 0;">Young Minho Enterprise &bull; <a href="${env.APP_URL}" style="color: #64748b;">${env.APP_URL.replace(/^https?:\/\//, '')}</a></p>
    </div>
  </div>
</body>
</html>`;

const button = (href: string, label: string) => `
  <div style="text-align: center; margin: 28px 0;">
    <a href="${href}" style="display: inline-block; background-color: #151e33; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 10px; font-weight: 700; font-size: 14px;">${escapeHtml(label)}</a>
  </div>
  <p style="font-size: 12px; color: #94a3b8; word-break: break-all; margin: 0 0 16px;">Se o botão não funcionar, copia este link: ${href}</p>`;

export class EmailService {
  private static transporter: Transporter | null = null;

  static isConfigured() {
    return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  }

  private static getTransporter(): Transporter | null {
    if (!this.isConfigured()) return null;
    if (!this.transporter) {
      const port = Number(process.env.SMTP_PORT) || 465;
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
    }
    return this.transporter;
  }

  private static async send(to: string, subject: string, html: string): Promise<boolean> {
    const transporter = this.getTransporter();
    if (!transporter) {
      console.log(`ℹ️ [EmailService] SMTP não configurado. Email "${subject}" não enviado.`);
      return false;
    }
    const from =
      process.env.SMTP_FROM || `"YME - Young Minho Enterprise" <${process.env.SMTP_USER || 'geral@yme.pt'}>`;
    try {
      await transporter.sendMail({ from, to, subject, html });
      return true;
    } catch (err: any) {
      console.error(`❌ [EmailService] Erro ao enviar "${subject}":`, err.message);
      return false;
    }
  }

  /** Boas-vindas com link de ativação (o membro escolhe a própria palavra-passe). Nunca enviamos passwords por email. */
  static sendActivationEmail(data: {
    to: string;
    fullName: string;
    departmentName: string;
    position: string;
    activationUrl: string;
  }) {
    const html = layout(
      'Ativa a tua conta YME APP',
      `
      <h2 style="font-size: 20px; margin: 0 0 12px;">Olá, ${escapeHtml(data.fullName)}! 👋</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 20px;">
        Foi criada a tua conta na plataforma interna da <strong>Young Minho Enterprise</strong>
        (${escapeHtml(data.position)} &bull; ${escapeHtml(data.departmentName)}).
        Para começar, define a tua palavra-passe no link abaixo.
      </p>
      ${button(data.activationUrl, 'Ativar conta e definir palavra-passe')}
      <p style="font-size: 12px; color: #94a3b8; margin: 0;">O link é pessoal, só pode ser usado uma vez e expira em 72 horas.
      O teu email de login é <strong>${escapeHtml(data.to)}</strong>.</p>`
    );
    return this.send(data.to, 'Ativa a tua conta na YME APP', html);
  }

  static sendPasswordResetEmail(data: { to: string; fullName: string; resetUrl: string; requestedByAdmin: boolean }) {
    const intro = data.requestedByAdmin
      ? 'Um administrador pediu a redefinição da tua palavra-passe na YME APP.'
      : 'Recebemos um pedido para redefinir a tua palavra-passe na YME APP.';
    const html = layout(
      'Redefinir palavra-passe',
      `
      <h2 style="font-size: 18px; margin: 0 0 12px;">Olá, ${escapeHtml(data.fullName)}</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 8px;">${intro}</p>
      ${button(data.resetUrl, 'Definir nova palavra-passe')}
      <p style="font-size: 12px; color: #94a3b8; margin: 0;">O link expira em 1 hora e só pode ser usado uma vez.
      Se não pediste esta alteração, ignora este email e avisa a Direção da YME.</p>`
    );
    return this.send(data.to, 'YME APP - Redefinir palavra-passe', html);
  }

  static sendPasswordChangedEmail(data: { to: string; fullName: string }) {
    const html = layout(
      'Palavra-passe alterada',
      `
      <h2 style="font-size: 18px; margin: 0 0 12px;">Olá, ${escapeHtml(data.fullName)}</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #475569;">A palavra-passe da tua conta YME APP foi alterada e
      todas as sessões abertas noutros dispositivos foram terminadas.</p>
      <p style="font-size: 13px; color: #b91c1c;">Se não foste tu, contacta de imediato a Direção da YME.</p>`
    );
    return this.send(data.to, 'YME APP - A tua palavra-passe foi alterada', html);
  }
}
