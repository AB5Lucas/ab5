import { memo, useMemo, type ReactNode } from "react";
import { useProgressive } from "@/hooks/use-grow";

const SIZE = 60;
const Chunk = memo(function Chunk({ rows, render }: { rows: any[]; render: (row: any, i: number) => ReactNode }) {
  return <>{rows.map(render)}</>;
});

/**
 * Linhas de uma tabela longa em blocos de 60: o primeiro aparece na hora e os outros entram sozinhos com o navegador
 * livre. Cada bloco novo não redesenha os anteriores. Uso: <ProgressiveRows items={lista}>{(x) => <TableRow key={x.id}>…}</ProgressiveRows>
 */
export function ProgressiveRows<T>({ items, children }: { items: readonly T[]; children: (row: T, i: number) => ReactNode }) {
  const chunks = useMemo(() => Array.from({ length: Math.ceil(items.length / SIZE) }, (_, i) => items.slice(i * SIZE, i * SIZE + SIZE) as T[]), [items]);
  const n = useProgressive(chunks.length, 1, 1);
  return <>{chunks.slice(0, n).map((rows, i) => <Chunk key={i} rows={rows} render={children} />)}</>;
}
