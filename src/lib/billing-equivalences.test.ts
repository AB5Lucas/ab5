import {describe, expect, it} from 'vitest';
import {billingQuoteKey, billingSourceKey, documentAlias, parentheticalAlias, similarClientNames, uniqueBillingClients} from './billing-equivalences';
describe('equivalências', () => {
 it('não repete os clientes das notas', () => {
  expect(uniqueBillingClients(['SPAL JUNDIAI','SPAL JUNDIAI','spal jundiaí','HYSTER']).map(c=>c.name)).toEqual(['HYSTER','SPAL JUNDIAI']);
 });
 it('aplica uma mesma chave a todas as notas do cliente sem misturar unidades', () => {
  expect(billingSourceKey('spal jundiaí')).toBe('SPALJUNDIAI');
  expect(billingSourceKey('SPAL OUTRA UNIDADE')).not.toBe('SPALJUNDIAI');
 });
 it('cliente com a unidade entre parênteses vira equivalência do cliente sem os parênteses', () => {
  const clients = [{id: 'm', key: 'MANSERV'}, {id: 's', key: 'SPALJUNDIAI'}];
  expect(parentheticalAlias('MANSERV (ITAU)', clients, new Set())).toEqual({sourceKey: 'MANSERVITAU', clientId: 'm'});
  expect(parentheticalAlias('MANSERV', clients, new Set())).toBeNull();
  expect(parentheticalAlias('MANSERV (ITAU)', clients, new Set(['MANSERVITAU']))).toBeNull();
  expect(parentheticalAlias('OUTRO (ITAU)', clients, new Set())).toBeNull();
  expect(parentheticalAlias('SPAL OUTRA UNIDADE', clients, new Set())).toBeNull();
 });
 it('pedido de um único cliente com nome parecido vira equivalência (MAHLE METAL LEVE → MAHLE)', () => {
  const clients = [{id: 'mh', name: 'MAHLE'}, {id: 'x', name: 'OUTRA EMPRESA'}];
  const works = [{client_id: 'mh', order_number: '4500854782', quote_number: '26/0330', orders: []}, {client_id: 'mh', order_number: '4500852924', quote_number: '26/0268', orders: []}];
  expect(documentAlias({client: 'MAHLE METAL LEVE', order: '4500854782'}, clients, works, new Set())).toEqual({sourceKey: 'MAHLEMETALLEVE', clientId: 'mh'});
  expect(documentAlias({client: 'MAHLE METAL LEVE', order: '', quote: '26/268'}, clients, works, new Set())).toEqual({sourceKey: 'MAHLEMETALLEVE', clientId: 'mh'});
  expect(documentAlias({client: 'OUTRA EMPRESA SA', order: '4500854782'}, clients, works, new Set())).toBeNull();
  expect(documentAlias({client: 'MAHLE METAL LEVE', order: '999999'}, clients, works, new Set())).toBeNull();
  expect(documentAlias({client: 'MAHLE METAL LEVE', order: '4500854782'}, clients, works, new Set(['MAHLEMETALLEVE']))).toBeNull();
  expect(billingQuoteKey('26/268')).toBe(billingQuoteKey('26/0268'));
  expect(similarClientNames('SPAL JUNDIAI', 'SPAL OUTRA UNIDADE')).toBe(true);
  expect(similarClientNames('ABC', 'ABCD')).toBe(false);
 });
});
