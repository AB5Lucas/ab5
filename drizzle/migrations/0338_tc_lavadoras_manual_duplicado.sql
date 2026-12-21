-- Três Corações: as lavadoras já são cobradas pelo rateio automático por pedido (tc-sync, "· rateio n/24 · pedido …").
-- Os lançamentos manuais mensais de out–nov/2026 cobravam o mesmo equipamento de novo: saem, e as recorrências que os
-- geravam ficam inativas (senão generate_recurring_entries recria os lançamentos).
UPDATE public.work_entry_recurrences SET active = false WHERE id IN ('cfd152c6-a315-4872-8d75-d7ba5be03bfc', '20c5501a-d796-4e1a-81d5-ff7be0883217');
DELETE FROM public.work_entries WHERE id IN ('be7c0b2f-12a0-4508-a64a-f72faeaefada', '1d8df5ba-88d1-415a-8c16-51e807b78230', '437d5f83-1493-495b-aacb-aadaf52a0c9b');
