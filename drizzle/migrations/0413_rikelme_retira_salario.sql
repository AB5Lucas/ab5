-- Fim de 29/12: retira do Rikelme a visualização do valor hora liberada só para aquele dia (migração 0411).
DELETE FROM public.user_page_access WHERE user_id = 'b44ced6c-ba3a-4d25-804a-cdf2b0b91bf0' AND path = '@salario';
