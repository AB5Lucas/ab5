/**
 * Logística › Endereços › Clientes da Indústria (01/12, a pedido): os locais da Indústria usados nos fretes da
 * Transporte (industry_customers, ex.: PALINI) aparecem aqui com o endereço; "Localizar" busca as coordenadas no
 * OpenStreetMap (Nominatim, gratuito) e grava em industry_customers.address/lat/lon — o mapa dos Fretes do dia usa.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LOG_KEY } from "./use-log-data";

/** Busca coordenadas de um endereço no OpenStreetMap (sem chave). */
export async function geocodeAddress(q: string): Promise<{ lat: number; lon: number; label: string } | null> {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`, { headers: { "Accept-Language": "pt-BR" } });
  const j = await res.json();
  const r = Array.isArray(j) ? j[0] : null;
  return r ? { lat: Number(r.lat), lon: Number(r.lon), label: String(r.display_name ?? q) } : null;
}

type Place = { id: string; name: string; km_one_way: number | null; address: string | null; lat: number | null; lon: number | null; active: boolean };
export const INDUSTRY_PLACES_KEY = [...LOG_KEY, "industry-places"];

export function useIndustryPlaces() {
  return useQuery({
    queryKey: INDUSTRY_PLACES_KEY,
    queryFn: async () => ((await supabase.from("industry_customers").select("*").order("name")).data ?? []) as unknown as Place[],
  });
}

/** Grava o endereço e as coordenadas achadas de um cliente da Indústria. */
export function useSavePlaceAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, address }: { id: string; address: string }) => {
      const geo = await geocodeAddress(address);
      if (!geo) throw new Error("Endereço não encontrado no mapa. Inclua rua, número e cidade.");
      const { error } = await supabase.from("industry_customers").update({ address, lat: geo.lat, lon: geo.lon } as never).eq("id", id);
      if (error) throw error;
      return geo;
    },
    onSuccess: (g) => { toast.success(`Localizado: ${g.label.split(",").slice(0, 3).join(",")}`); qc.invalidateQueries({ queryKey: LOG_KEY }); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function IndustryPlaces() {
  const q = useIndustryPlaces();
  const save = useSavePlaceAddress();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const list = (q.data ?? []).filter((p) => p.active !== false);
  return (
    <section className="space-y-2">
      <h2 className="font-display text-sm font-semibold uppercase tracking-wide">Clientes da Indústria (fretes da Transporte)</h2>
      <p className="text-xs text-muted-foreground">Locais escolhidos para o caminhão na Transporte (Indústria). Informe o endereço e clique em Localizar para o trajeto aparecer no mapa dos Fretes do dia.</p>
      <div className="overflow-x-auto rounded-md border border-border">
        <Table className="text-xs">
          <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead className="text-right">Km (ida)</TableHead><TableHead>Endereço</TableHead><TableHead>Mapa</TableHead></TableRow></TableHeader>
          <TableBody>
            {!list.length && <TableRow><TableCell colSpan={4} className="text-muted-foreground">{q.isLoading ? "Carregando…" : "Nenhum cliente da Indústria."}</TableCell></TableRow>}
            {list.map((p) => {
              const val = draft[p.id] ?? p.address ?? "";
              return (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.km_one_way ?? "—"}</TableCell>
                  <TableCell className="min-w-72">
                    <div className="flex gap-1">
                      <Input className="h-8" placeholder="Rua, número, cidade" value={val} onChange={(e) => setDraft({ ...draft, [p.id]: e.target.value })} />
                      <Button size="sm" variant="outline" className="h-8" disabled={!val.trim() || save.isPending} onClick={() => save.mutate({ id: p.id, address: val.trim() })}><MapPin className="h-3.5 w-3.5" /> Localizar</Button>
                    </div>
                  </TableCell>
                  <TableCell>{p.lat != null ? <span className="text-emerald-600">No mapa</span> : <span className="text-muted-foreground">Sem endereço</span>}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
