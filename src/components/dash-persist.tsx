import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/hooks/use-auth";
import { clearDash, restoreDash, startDashPersist } from "@/lib/dash-persist";

/**
 * Liga a guarda dos dados dos dashboards no navegador (lib/dash-persist.ts): ao entrar, restaura o que o usuário tinha
 * (os dashboards abrem na hora com os últimos números e se atualizam por trás); depois guarda de novo a cada carga.
 * Quem vê os valores borrados (sem canSeeValues) não guarda nada, e o que houver é apagado.
 */
export function DashPersist() {
  const qc = useQueryClient();
  const { user, loading, canSeeValues } = useCurrentUser();
  const uid = user?.id;
  const restored = useRef<string | null>(null);
  useEffect(() => {
    if (!uid || restored.current === uid) return;
    restored.current = uid;
    void restoreDash(qc, uid);
  }, [uid, qc]);
  useEffect(() => {
    if (!uid || loading) return;
    if (!canSeeValues) { void clearDash(); return; }
    return startDashPersist(qc, uid);
  }, [uid, loading, canSeeValues, qc]);
  return null;
}
