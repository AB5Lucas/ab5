-- 28/12: fecha os RDOs em rascunho da Suzano/Klaus (PG Engenharia Klaus, Adicional PG e Adicional 2) que têm efetivo.
-- Pedido do usuário. Os rascunhos vazios (PG 06/11 e 08/11, Adicional PG 04/12) ficam como estão.
UPDATE public.rdos
   SET status = 'finalized', finalized_at = now()
 WHERE status = 'draft'
   AND id IN (
     'b2a043a6-a560-4703-9290-c54cbeb9f0c6','3c4450d1-a629-4157-b654-59d35e9bfe83','64184f74-ee81-444b-86bc-8540c918e2cc',
     '6964b430-85e4-4e90-a334-d021cf5b526b','586ee486-98fa-4dc5-a06a-c1baad682747','3d8a6ddc-e925-488b-95b0-659b2b16a06a',
     '52d25739-6cbd-4dd8-ab26-c3bee5454fd9','31117337-3675-4adb-aae7-f3f6d56e6375','b30a3f75-83d2-44d3-aec1-545765a663d2',
     '34c92d08-286d-4ffc-8f48-080e5396afd8','804769c7-0d8c-4628-b64b-2ac81e565870','940b0317-b245-4ed5-916f-ce87493f8062',
     '9a639e27-cabe-4c02-9a34-e69f84a78e3c','e9337dbe-0d18-41b0-ae6d-b093a8922c9f','a59eeb67-8696-4683-b681-098fbc4a5e0f',
     'bd6ed8ab-7b74-48c2-9819-d57c8bef40fb'
   );
