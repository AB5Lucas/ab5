-- Compras em chamada própria (22/12/2026): junto com as outras sincronizações das 06:00 era cortada em ~30 s, e dezembro ficou
-- com CCs de dois relatórios. Roda a cada 6 min das 06:02 às 06:56 e das 08:02 às 08:56 (relatório reexportado às 08:00);
-- cada chamada continua de onde a anterior parou e, com tudo lido, só confere as pastas. Reusa a autenticação do job diário.
SELECT cron.schedule('purchases-morning', '2-59/6 9,11 * * *', replace(command, '"daily"', '"purchases"'))
FROM cron.job WHERE jobname = 'billing-excel-daily' AND command LIKE '%"daily"%';
