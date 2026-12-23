-- FRs da Suzano: uma conferência por dia, às 8h de Brasília (o envio do dia 1 sai nessa mesma conferência).
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('suzano-frs', 'suzano-frs-dia1');
--> statement-breakpoint
SELECT cron.schedule('suzano-frs', '0 11 * * *', replace(command, '"daily"', '"suzano-frs"'))
FROM cron.job WHERE jobname = 'billing-excel-daily' AND command LIKE '%"daily"%';
