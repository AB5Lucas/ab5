/**
 * Demanda de pessoas por serviço (work_staffing_demands, migração 0385): quantidade pedida por dia, turno e função.
 * A Programação mostra no quadro do serviço a demanda do dia e quantos já estão escalados em cada função.
 * A mesma conta está na view v_work_staffing_demand, que a skill de programação (fora do HUB) lê.
 */
export type StaffingDemand = {
  work_id: string;
  shift: "dia" | "noite";
  role: string;
  role_order: number;
  /** Expressão regular (sem diferenciar maiúsculas) sobre o nome do cargo. */
  position_pattern: string;
  quantity: number;
};

export type StaffingRoleSummary = {
  role: string;
  day: number;
  night: number;
  total: number;
  allocated: number;
  missing: number;
};

function safeRegex(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, "i");
  } catch {
    return null;
  }
}

/**
 * Junta a demanda do dia por função (dia + noite) e conta os escalados: cada pessoa entra na 1ª função
 * (role_order) cujo padrão casa com o nome do cargo; cargos que não casam com nenhuma função não contam.
 * O turno noturno é do serviço inteiro, então os escalados são comparados com a soma dia + noite.
 */
export function summarizeStaffing(demands: StaffingDemand[], positionNames: (string | null | undefined)[]): StaffingRoleSummary[] {
  const byRole = new Map<string, { order: number; re: RegExp | null; day: number; night: number }>();
  for (const d of demands) {
    const cur = byRole.get(d.role) ?? { order: d.role_order, re: safeRegex(d.position_pattern), day: 0, night: 0 };
    cur.order = Math.min(cur.order, d.role_order);
    if (d.shift === "noite") cur.night += d.quantity;
    else cur.day += d.quantity;
    byRole.set(d.role, cur);
  }
  const roles = [...byRole.entries()].sort((a, b) => a[1].order - b[1].order || a[0].localeCompare(b[0], "pt-BR"));
  const allocated = new Map<string, number>();
  for (const name of positionNames) {
    if (!name) continue;
    const hit = roles.find(([, r]) => r.re?.test(name));
    if (hit) allocated.set(hit[0], (allocated.get(hit[0]) ?? 0) + 1);
  }
  return roles.map(([role, r]) => {
    const total = r.day + r.night;
    const got = allocated.get(role) ?? 0;
    return { role, day: r.day, night: r.night, total, allocated: got, missing: Math.max(total - got, 0) };
  });
}
