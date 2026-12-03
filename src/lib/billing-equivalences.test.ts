import {describe, expect, it} from 'vitest';
import {billingSourceKey, parentheticalAlias, uniqueBillingClients} from './billing-equivalences';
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
});
