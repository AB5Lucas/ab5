import { createFileRoute } from "@tanstack/react-router";

/** Política de Privacidade pública (sem login): exigida pela Meta para ativar o app de WhatsApp das notificações. */
export const Route = createFileRoute("/privacidade")({
  head: () => ({
    meta: [
      { title: "Política de Privacidade | AB5 HUB" },
      { name: "description", content: "Como o AB5 HUB, sistema interno da AB5 Indústria e Comércio Ltda., trata os dados usados nas notificações." },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-10 text-sm leading-relaxed">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Política de Privacidade</h1>
        <p className="text-muted-foreground">AB5 HUB · AB5 Indústria e Comércio Ltda. · Atualizada em 22/12/2026</p>
      </header>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">1. Sobre o AB5 HUB</h2>
        <p>O AB5 HUB é o sistema interno de gestão da AB5 Indústria e Comércio Ltda. (Mogi Guaçu/SP). Ele é usado apenas por colaboradores e parceiros autorizados, com login individual, para organizar programação de obras, compras, almoxarifado e rotinas administrativas.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">2. Dados que tratamos</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Nome, e-mail corporativo e cargo do usuário.</li>
          <li>Número de WhatsApp, apenas quando o próprio usuário o informa na tela de preferências de notificação.</li>
          <li>Registros de uso do sistema necessários ao trabalho (por exemplo, solicitações de compra, aprovações e datas).</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">3. Para que usamos</h2>
        <p>Os dados são usados somente para operar o sistema e enviar avisos de trabalho ao próprio usuário: pendências, prazos, aprovações e lembretes do cronograma de compras. As mensagens de WhatsApp são enviadas pela API oficial do WhatsApp Business (Meta) e só para quem ativou esse canal. Não enviamos propaganda e não vendemos nem compartilhamos dados com terceiros para fins comerciais.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">4. Com quem compartilhamos</h2>
        <p>Apenas com os provedores necessários ao funcionamento do sistema: hospedagem e banco de dados, Microsoft (e-mail corporativo) e Meta (entrega das mensagens de WhatsApp). Esses provedores tratam os dados somente para prestar o serviço.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">5. Guarda e segurança</h2>
        <p>Os dados ficam em ambiente com acesso restrito por login e permissões por função. Mantemos as informações enquanto o vínculo de trabalho existir ou pelo prazo exigido por lei.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">6. Seus direitos e exclusão de dados</h2>
        <p>Conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018), você pode pedir acesso, correção ou exclusão dos seus dados. Para parar de receber mensagens de WhatsApp, desligue o canal em Notificações › Preferências no próprio sistema ou peça a exclusão ao setor administrativo da AB5 (contato abaixo).</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">7. Contato</h2>
        <p>AB5 Indústria e Comércio Ltda. · Mogi Guaçu/SP · setor administrativo da AB5, pelos canais corporativos de atendimento.</p>
      </section>
    </main>
  );
}
