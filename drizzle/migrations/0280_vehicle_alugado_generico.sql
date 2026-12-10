-- Item genérico "ALUGADO" na lista de veículos do Transporte (pedido do usuário em 10/12/2026): para programar um veículo
-- alugado (diária, locação avulsa) sem cadastrar a placa. Aparece na timeline como "Veículo alugado · ALUGADO".
INSERT INTO public.vehicles (plate, brand, model, type, passenger_capacity, ownership, monthly_rent, status, notes)
VALUES ('ALUGADO', 'Veículo', 'alugado', 'Carro', 5, 'alugado', 0, 'available',
        'Item genérico para programar veículo alugado sem placa cadastrada.')
ON CONFLICT (plate) DO NOTHING;
