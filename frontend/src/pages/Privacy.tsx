import React from 'react';
import { Link } from 'react-router-dom';
import { YmeLogo } from '@/components/ui/YmeLogo';

/**
 * Política de privacidade da YME APP.
 * NOTA PARA A DIREÇÃO: rever o texto (sobretudo prazos de conservação e contacto) antes de publicar.
 */
const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-2">
    <h2 className="text-base font-bold text-[#151e33]">{title}</h2>
    <div className="text-sm leading-relaxed text-[#151e33]/75 space-y-2">{children}</div>
  </section>
);

export const Privacy: React.FC = () => (
  <main className="min-h-screen bg-[#fafbfc] text-[#151e33] px-4 py-10">
    <article className="max-w-2xl mx-auto bg-white rounded-[32px] border border-[#151e33]/10 p-8 sm:p-10 space-y-6">
      <header className="space-y-3">
        <YmeLogo className="h-14 w-auto" />
        <h1 className="text-2xl font-bold">Política de Privacidade da YME APP</h1>
        <p className="text-xs text-[#151e33]/50">Última atualização: dezembro de 2026</p>
      </header>

      <Section title="1. Quem é responsável pelos dados">
        <p>
          A <strong>Young Minho Enterprise (YME)</strong> é a responsável pelo tratamento dos dados pessoais na YME APP, a
          plataforma interna usada exclusivamente pelos seus membros. Para qualquer questão sobre os teus dados contacta a
          Direção através de <a className="underline" href="mailto:geral@yme.pt">geral@yme.pt</a>.
        </p>
      </Section>

      <Section title="2. Que dados tratamos e porquê">
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>Identificação e percurso na YME</strong> (nome, email, departamento, cargo, taskgroups, marcos): gestão interna dos membros.</li>
          <li><strong>Avaliações SAD</strong> (nota, feedback e relatório PDF): acompanhamento do desempenho, visível apenas a ti, aos Recursos Humanos autorizados e à Executive Board.</li>
          <li><strong>Carteira YME, pedidos de saldo e reembolsos</strong> (montantes, justificações, faturas e comprovativos): gestão financeira interna, visível a ti, a Legal &amp; Finance e à Executive Board.</li>
          <li><strong>Calendário e presenças</strong>: organização de eventos.</li>
          <li><strong>Pedidos de suporte</strong>: resposta às tuas questões.</li>
          <li><strong>Dados técnicos</strong> (registo de ações sensíveis, endereço IP em tentativas de login, subscrições de notificações): segurança da plataforma.</li>
        </ul>
        <p>
          A base legal é a relação de membro com a associação e o interesse legítimo da YME em gerir a sua atividade
          interna e manter a plataforma segura. Não usamos os teus dados para publicidade nem os vendemos.
        </p>
      </Section>

      <Section title="3. Onde ficam os dados">
        <p>
          Os dados estão alojados num servidor da Oracle Cloud na União Europeia (Madrid), com cópias de segurança diárias.
          O tráfego passa pelo Cloudflare, que protege a plataforma contra ataques. Os emails são enviados através do Google
          Workspace da YME. Os ficheiros carregados só são acessíveis através de links temporários a quem tem permissão.
        </p>
      </Section>

      <Section title="4. Durante quanto tempo">
        <p>
          Enquanto fores membro ativo. Quando saíres da YME, a tua conta é desativada e os dados são apagados no prazo
          máximo de 12 meses, salvo registos financeiros que a lei obrigue a conservar durante mais tempo. Podes pedir o
          apagamento antecipado a qualquer momento.
        </p>
      </Section>

      <Section title="5. Os teus direitos">
        <p>
          Tens direito a aceder, corrigir, apagar e levar os teus dados, e a opor-te ao seu tratamento. Podes descarregar
          todos os teus dados em qualquer momento em <strong>Perfil → Os meus dados</strong>. Para os restantes pedidos,
          contacta a Direção. Tens também direito a apresentar reclamação à CNPD (www.cnpd.pt).
        </p>
      </Section>

      <Section title="6. Cookies">
        <p>
          A YME APP usa apenas um cookie estritamente necessário, que mantém a tua sessão iniciada. Não usamos cookies de
          análise nem de publicidade.
        </p>
      </Section>

      <footer className="pt-4 border-t border-[#151e33]/10">
        <Link to="/" className="text-sm font-bold underline">
          Voltar à app
        </Link>
      </footer>
    </article>
  </main>
);

export default Privacy;
