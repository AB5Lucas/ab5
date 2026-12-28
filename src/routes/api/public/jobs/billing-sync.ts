import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
export const Route = createFileRoute("/api/public/jobs/billing-sync")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const body = await request.json().catch(() => null);
    if (!body || !["daily", "industry", "mars", "tc", "candidates", "purchases", "valida", "valida-custo", "suzano-frs", "work-reports"].includes(body.kind)) return Response.json({ error: "Invalid request" }, { status: 400 });
    if (body.kind === "work-reports") {
      // Relatórios de obra (0389): um por chamada, com a conexão aberta até terminar (IA + fotos passam dos ~30 s do segundo plano).
      const { processWorkReports } = await import("@/lib/work-report.server");
      try { return Response.json(await processWorkReports(new URL(request.url).origin)); }
      catch (e) { console.error("Work reports failed", e); return Response.json({ error: "Work reports failed" }, { status: 503 }); }
    }
    if (body.kind === "candidates") {
      // Banco de currículos: lotes seguidos 06:00–08:00 enquanto houver pendência (lease = nunca dois ao mesmo tempo).
      const lk = process.env["LOVABLE_API_KEY"]; const ek = process.env["MICROSOFT_EXCEL_API_KEY"];
      if (!lk || !ek) return Response.json({ error: "Excel connection missing" }, { status: 503 });
      const { continueCandidateSync } = await import("@/lib/candidates.server");
      const { deferBilling } = await import("@/lib/billing-background.server");
      const { started, pending, task } = await continueCandidateSync({ lovableKey: lk, excelKey: ek, onedriveKey: process.env["MICROSOFT_ONEDRIVE_API_KEY"] });
      const bg = task.catch(e => console.error("Candidate sync failed", e));
      if ("waitUntil" in request && typeof request.waitUntil === "function") request.waitUntil(bg);
      else if (!deferBilling(bg)) await bg;
      return Response.json({ started, pending }, { status: started ? 202 : 200 });
    }
    if (body.kind === "purchases") {
      // Compras › Relatório em chamada própria (0366): cada chamada tem ~30 s e a próxima continua de onde esta parou;
      // com tudo lido, só lista as pastas (arquivo igual é pulado, purchase_sync_files).
      const lk = process.env["LOVABLE_API_KEY"]; const ek = process.env["MICROSOFT_EXCEL_API_KEY"];
      if (!lk || !ek) return Response.json({ error: "Excel connection missing" }, { status: 503 });
      const { executePurchaseSync } = await import("@/lib/purchases.server");
      const { deferBilling } = await import("@/lib/billing-background.server");
      const bg = executePurchaseSync({ lovableKey: lk, excelKey: ek }).catch(e => console.error("Purchases sync failed", e));
      if ("waitUntil" in request && typeof request.waitUntil === "function") request.waitUntil(bg);
      else if (!deferBilling(bg)) await bg;
      return Response.json({ status: "accepted" }, { status: 202 });
    }
    if (body.kind === "valida") {
      // Almoxarifado: saldo dos EPIs copiado do Valida EPI (0369), 08:00 com novas tentativas até dar certo no dia.
      const { executeValidaSync } = await import("@/lib/valida-epi.server");
      const { deferBilling } = await import("@/lib/billing-background.server");
      const bg = executeValidaSync("daily").catch(e => console.error("Valida EPI sync failed", e));
      if ("waitUntil" in request && typeof request.waitUntil === "function") request.waitUntil(bg);
      else if (!deferBilling(bg)) await bg;
      return Response.json({ status: "accepted" }, { status: 202 });
    }
    if (body.kind === "suzano-frs") {
      // FRs da Suzano (0382): Portal EVA → PDF da FR → fila do e-mail de faturamento; uma vez por dia, 8h (0383).
      const { executeSuzanoFrsSync } = await import("@/lib/suzano-frs.server");
      const { deferBilling } = await import("@/lib/billing-background.server");
      const bg = executeSuzanoFrsSync("daily", { origin: new URL(request.url).origin, chain: Number(body.chain) || 0 }).catch(e => console.error("Suzano FRS sync failed", e));
      if ("waitUntil" in request && typeof request.waitUntil === "function") request.waitUntil(bg);
      else if (!deferBilling(bg)) await bg;
      return Response.json({ status: "accepted" }, { status: 202 });
    }
    if (body.kind === "valida-custo") {
      // Custo de EPI por obra pela movimentação do Valida (0370), separado do saldo para cada um ter o seu tempo de servidor.
      const { executeEpiCosts } = await import("@/lib/valida-epi-cost.server");
      const { deferBilling } = await import("@/lib/billing-background.server");
      const bg = executeEpiCosts("daily").catch(e => console.error("Valida EPI custo failed", e));
      if ("waitUntil" in request && typeof request.waitUntil === "function") request.waitUntil(bg);
      else if (!deferBilling(bg)) await bg;
      return Response.json({ status: "accepted" }, { status: 202 });
    }
    if (body.kind === "tc") {
      // Relê a planilha da Três Corações (cron-secret).
      const lk = process.env["LOVABLE_API_KEY"]; const ek = process.env["MICROSOFT_EXCEL_API_KEY"];
      if (!lk || !ek) return Response.json({ error: "Invalid request" }, { status: 400 });
      const { executeTcSync } = await import("@/lib/tc-sync.server");
      return Response.json(await executeTcSync({ lovableKey: lk, excelKey: ek }, "manual"));
    }
    if (body.kind === "mars") {
      // Reprocessa meses da MARS (cron-secret); overwriteSuffix troca o sufixo do CC pelo da planilha (coluna C).
      const months = Array.isArray(body.months) ? body.months.filter((m: unknown) => typeof m === "string" && /^\d{4}-\d{2}$/.test(m)) : [];
      const lk = process.env["LOVABLE_API_KEY"]; const ek = process.env["MICROSOFT_EXCEL_API_KEY"];
      if (!months.length || !lk || !ek) return Response.json({ error: "Invalid request" }, { status: 400 });
      const { executeMarsSync } = await import("@/lib/mars-sync.server");
      const out = [];
      for (const m of months) out.push({ month: m, ...(await executeMarsSync({ lovableKey: lk, excelKey: ek }, "manual", m, { overwriteSuffix: body.overwriteSuffix === true })) });
      return Response.json(out);
    }
    if (body.kind === "industry") {
      // Reprocess specific Indústria months (cron-secret protected).
      const months = Array.isArray(body.months) ? body.months.filter((m: unknown) => typeof m === "string" && /^\d{4}-\d{2}$/.test(m)) : [];
      const lk = process.env["LOVABLE_API_KEY"]; const ek = process.env["MICROSOFT_EXCEL_API_KEY"];
      if (!months.length || !lk || !ek) return Response.json({ error: "Invalid request" }, { status: 400 });
      const { executeIndustrySync } = await import("@/lib/industry-sync.server");
      return Response.json(await executeIndustrySync({ lovableKey: lk, excelKey: ek }, "manual", months));
    }
    const lovableKey = process.env["LOVABLE_API_KEY"];
    const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
    if (!lovableKey || !excelKey) return Response.json({ error: "Excel connection missing" }, { status: 503 });
    // Feriados nacionais e de Mogi Guaçu do ano atual e do seguinte (holidays_sync_year não recria os removidos/trocados).
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const year = new Date().getFullYear();
    await Promise.all([year, year + 1].map((y) => supabaseAdmin.rpc("holidays_sync_year", { y }))).catch((e) => console.error("Holiday sync failed", e));
    const { executeBillingSync } = await import("@/lib/billing-sync.server");
    const { deferBilling } = await import("@/lib/billing-background.server");
    const { executeIndustrySync } = await import("@/lib/industry-sync.server");
    // MARS primeiro: os serviços que a planilha da MARS cria já recebem o faturamento na mesma execução.
    const { executeMarsSync } = await import("@/lib/mars-sync.server");
    const mars = executeMarsSync({ lovableKey, excelKey }, "daily").catch(error => console.error("MARS sync failed", error));
    // Três Corações (GM - FATURAMENTO - <ano>.xlsx) também antes do faturamento: o pedido novo já recebe a nota.
    const { executeTcSync } = await import("@/lib/tc-sync.server");
    const tc = mars.then(() => executeTcSync({ lovableKey, excelKey }, "daily")).catch(error => console.error("Três Corações sync failed", error));
    const services = tc.then(() => executeBillingSync({ lovableKey, excelKey }, "daily"));
    const industry = executeIndustrySync({ lovableKey, excelKey }, "daily").catch(error => console.error("Industry sync failed", error));
    const { executeFleetSync } = await import("@/lib/fleet-costs.server");
    const fleet = executeFleetSync({ lovableKey, excelKey }).catch(error => console.error("Fleet costs sync failed", error));
    // Compras › Relatório roda em chamadas próprias (kind "purchases"): junto com estas, era cortado pelo limite de tempo.
    // Ausências › Atestados: arquivos novos da pasta do RH (mês atual; até o dia 5 também o anterior).
    const { executeMedicalLeaveSync } = await import("@/lib/medical-leaves.server");
    const leaves = executeMedicalLeaveSync({ lovableKey, excelKey, onedriveKey: process.env["MICROSOFT_ONEDRIVE_API_KEY"] }).catch(error => console.error("Medical leaves sync failed", error));
    // Contratações › Banco de currículos: arquivos novos da raiz da pasta de currículos do RH.
    const { executeCandidateSync } = await import("@/lib/candidates.server");
    const cvs = executeCandidateSync({ lovableKey, excelKey, onedriveKey: process.env["MICROSOFT_ONEDRIVE_API_KEY"] }).catch(error => console.error("Candidate sync failed", error));
    const work = services.finally(() => Promise.all([industry, fleet, mars, leaves, cvs]));
    const background = Promise.allSettled([services, industry, fleet, mars, leaves, cvs]).then(r => { if (r[0].status === "rejected") console.error("Billing sync failed", r[0].reason); });
    // Nitro's Cloudflare adapter attaches the execution context to the request.
    if ("waitUntil" in request && typeof request.waitUntil === "function") {
      request.waitUntil(background);
      return Response.json({ status: "accepted" }, { status: 202 });
    }
    if (deferBilling(background)) return Response.json({ status: "accepted" }, { status: 202 });
    try { return Response.json(await work); } catch { return Response.json({ error: "Synchronization failed; see run history" }, { status: 503 }); }
  } } },
});