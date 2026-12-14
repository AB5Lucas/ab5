-- Correção de dado (pedido do usuário em 14/12/2026): na SC-CAROLINA RONDINI-002 a Vitoria Quaresma Amazio pôs o item 1
-- em SOLICITAÇÃO ENVIADA em vez de COMPRADO (a SC ficou em COMPRA EFETIVADA de 14/12). Volta o item para COMPRADO em
-- 14/12/2026; o gatilho recalcula a SC. Registro no histórico da SC.
SELECT set_config('purchase.rpc', '1', false);
UPDATE public.purchase_request_items i SET status = 'COMPRADO', status_at = DATE '2026-12-14'
  FROM public.purchase_requests r
 WHERE r.id = i.request_id AND r.number = 'SC-CAROLINA RONDINI-002' AND i.item_no = 1 AND i.status = 'SOLICITAÇÃO ENVIADA';
INSERT INTO public.purchase_request_edits (request_id, field, old_value, new_value, edited_by)
SELECT r.id, 'Item 1 · Status', 'SOLICITAÇÃO ENVIADA', 'COMPRADO em 14/12/2026 (correção: status escolhido por engano)', NULL
  FROM public.purchase_requests r WHERE r.number = 'SC-CAROLINA RONDINI-002';
SELECT set_config('purchase.rpc', '', false);
