/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Mensagens de WhatsApp da programação de um ou mais dias (02/12): uma por cliente com equipe escalada e uma por
 * quadro (integração por cliente, ASO, treinamento, folga, férias, atestado, personalizados…), no mesmo formato do
 * "Copiar mensagem" dos quadros da Programação. Recebe o cliente do Supabase para servir na tela e no servidor.
 */
import {
  ASO_ADDRESS,
  ASO_FOOTER,
  ABSENCE_BOX,
  BOX_LABEL,
  INTEGRATION_PREFIX,
  STATUS_BOXES,
  appointmentBoxKey,
  boxLabelOf,
  dayLine,
  hourLabel,
  type AppointmentRow,
} from "@/components/schedule-planner/boxes";

export type ScheduleMessage = {
  key: string;
  label: string;
  kind: "client" | "box";
  date: string;
  text: string;
};

type Sb = { from: (t: string) => any };
const chunk = <T>(a: T[], n: number) =>
  Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
async function all<T>(
  q: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await q(a, a + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Saudação pelo dia do envio: sexta = segunda e fim de semana; demais = amanhã. */
export function greeting(today: string): string {
  const wd = new Date(`${today}T12:00:00`).getDay();
  return wd === 5
    ? "Boa tarde!\nSegue o planejamento de segunda e fim de semana:"
    : "Boa tarde!\nSegue o planejamento de amanhã:";
}

const BOX_ORDER = STATUS_BOXES.map((b) => b.key as string);
const boxRank = (k: string) =>
  k.startsWith(INTEGRATION_PREFIX) ? 0 : Math.max(0, BOX_ORDER.indexOf(k)) + 1;

export async function loadScheduleMessages(sb: Sb, dates: string[]): Promise<ScheduleMessage[]> {
  if (!dates.length) return [];
  const scheds =
    (await sb.from("daily_schedules").select("id, schedule_date").in("schedule_date", dates))
      .data ?? [];
  const sids: string[] = scheds.map((s: any) => s.id);
  const minD = [...dates].sort()[0]!,
    maxD = [...dates].sort().at(-1)!;
  const [allocs, entries, titles, appts, works, people, vac, leaves, offs] = await Promise.all([
    Promise.all(
      chunk(sids, 100).map((c) =>
        all<any>((a, b) =>
          sb
            .from("daily_allocations")
            .select("id, schedule_id, work_id, collaborator_id")
            .in("schedule_id", c)
            .order("id")
            .range(a, b),
        ),
      ),
    ).then((x) => x.flat()),
    Promise.all(
      chunk(sids, 100).map((c) =>
        all<any>((a, b) =>
          sb
            .from("daily_status_entries")
            .select("id, schedule_id, box_key, collaborator_id")
            .in("schedule_id", c)
            .order("id")
            .range(a, b),
        ),
      ),
    ).then((x) => x.flat()),
    sids.length
      ? sb
          .from("schedule_box_titles")
          .select("schedule_id, box_key, title")
          .in("schedule_id", sids)
          .then((r: any) => r.data ?? [])
      : Promise.resolve([]),
    all<any>((a, b) =>
      sb
        .from("appointments")
        .select(
          "id, type, collaborator_id, scheduled_date, scheduled_time, notes, trainings(name), clients(name)",
        )
        .in("scheduled_date", dates)
        .in("status", ["agendado", "realizado"])
        .order("id")
        .range(a, b),
    ),
    all<any>((a, b) =>
      sb.from("works").select("id, name, client_id, clients(name)").order("id").range(a, b),
    ),
    all<any>((a, b) => sb.from("collaborators").select("id, full_name").order("id").range(a, b)),
    all<any>((a, b) =>
      sb
        .from("vacations")
        .select("id, collaborator_id, start_date, end_date, status")
        .lte("start_date", maxD)
        .gte("end_date", minD)
        .order("id")
        .range(a, b),
    ),
    all<any>((a, b) =>
      sb
        .from("medical_leaves")
        .select("id, collaborator_id, start_date, end_date")
        .lte("start_date", maxD)
        .gte("end_date", minD)
        .order("id")
        .range(a, b),
    ),
    all<any>((a, b) =>
      sb
        .from("days_off")
        .select("id, collaborator_id, date, end_date")
        .lte("date", maxD)
        .or(`end_date.gte.${minD},date.gte.${minD}`)
        .order("id")
        .range(a, b),
    ),
  ]);
  const workBy = new Map(works.map((w: any) => [w.id, w]));
  const nameBy = new Map(people.map((p: any) => [p.id, String(p.full_name ?? "—")]));
  const nm = (id: string) => nameBy.get(id) ?? "—";
  const sortNames = (ids: Iterable<string>) =>
    [...new Set(ids)].map(nm).sort((a, b) => a.localeCompare(b, "pt-BR"));

  const out: ScheduleMessage[] = [];
  for (const date of [...dates].sort()) {
    const sid = scheds.find((s: any) => s.schedule_date === date)?.id;
    const dl = dayLine(date);
    // Ausências cadastradas no dia (mesma prioridade da Programação: folga > atestado > férias).
    const absent = new Map<string, string>();
    vac
      .filter((v: any) => v.status !== "cancelada" && v.start_date <= date && v.end_date >= date)
      .forEach((v: any) => absent.set(v.collaborator_id, "Férias"));
    leaves
      .filter((v: any) => v.start_date <= date && v.end_date >= date)
      .forEach((v: any) => absent.set(v.collaborator_id, "Atestado"));
    offs
      .filter((v: any) => v.date <= date && (v.end_date ? v.end_date >= date : v.date === date))
      .forEach((v: any) => absent.set(v.collaborator_id, "Folga"));
    const dayAppts = appts.filter((a: any) => a.scheduled_date === date) as (AppointmentRow & {
      scheduled_date: string;
    })[];
    const busy = new Set(dayAppts.map((a) => a.collaborator_id));

    // Clientes
    const byClient = new Map<string, { name: string; ids: string[] }>() as Map<
      string,
      { name: string; ids: string[] }
    >;
    for (const a of allocs) {
      if (
        a.schedule_id !== sid ||
        !a.collaborator_id ||
        busy.has(a.collaborator_id) ||
        absent.has(a.collaborator_id)
      )
        continue;
      const w: any = workBy.get(a.work_id);
      const key: string = String(w?.client_id ?? `w:${a.work_id}`);
      const g = byClient.get(key) ?? {
        name: w?.clients?.name ?? w?.name ?? "Sem cliente",
        ids: [] as string[],
      };
      g.ids.push(a.collaborator_id);
      byClient.set(key, g);
    }
    for (const [key, g] of [...byClient.entries()].sort((x, y) =>
      x[1].name.localeCompare(y[1].name, "pt-BR"),
    )) {
      out.push({
        key: `c:${key}`,
        label: g.name,
        kind: "client",
        date,
        text: [`*${g.name}*`, dl, "", sortNames(g.ids).join("\n")].join("\n"),
      });
    }

    // Quadros: lançados à mão + ausências + agendamentos.
    const boxIds = new Map<string, Set<string>>();
    const add = (k: string, id: string) => {
      const s = boxIds.get(k) ?? new Set<string>();
      s.add(id);
      boxIds.set(k, s);
    };
    entries
      .filter((e: any) => e.schedule_id === sid)
      .forEach((e: any) => {
        const reg = absent.get(e.collaborator_id);
        const regKey = reg ? ABSENCE_BOX[reg] : undefined;
        if (!regKey || regKey === e.box_key) add(e.box_key, e.collaborator_id);
      });
    absent.forEach((reason, id) => {
      const k = ABSENCE_BOX[reason];
      if (k) add(k, id);
    });
    const apptsByBox = new Map<string, typeof dayAppts>();
    dayAppts.forEach((a) => {
      const k = appointmentBoxKey(a);
      if (!k) return;
      add(k, a.collaborator_id);
      apptsByBox.set(k, [...(apptsByBox.get(k) ?? []), a]);
    });
    const title = (k: string) =>
      titles.find((t: any) => t.schedule_id === sid && t.box_key === k)?.title as
        string | undefined;
    for (const k of [...boxIds.keys()].sort(
      (a, b) => boxRank(a) - boxRank(b) || a.localeCompare(b, "pt-BR"),
    )) {
      const ids = [...boxIds.get(k)!];
      const names = sortNames(ids);
      const list = names.join("\n");
      const ap = apptsByBox.get(k) ?? [];
      const first = ap[0];
      const hour = hourLabel(first?.scheduled_time);
      const label =
        title(k) ??
        (k.startsWith(INTEGRATION_PREFIX) ? boxLabelOf(k) : (BOX_LABEL[k] ?? k.toUpperCase()));
      let text: string;
      if (k === "aso") {
        text = [
          "*EXAME ASO*",
          ASO_ADDRESS,
          `${dl}${hour ? ` as ${hour}` : ""}`,
          "",
          list,
          "",
          ASO_FOOTER,
        ].join("\n");
      } else if (k === "treinamento") {
        const byPerson = new Map(ap.map((a) => [a.collaborator_id, a]));
        const groups = new Map<string, { nr: string; time: string | null; ids: string[] }>();
        ids.forEach((id) => {
          const a = byPerson.get(id) ?? first;
          const nr = a?.trainings?.name ?? "";
          const time = a?.scheduled_time ?? null;
          const g = groups.get(`${nr}|${time ?? ""}`) ?? { nr, time, ids: [] };
          g.ids.push(id);
          groups.set(`${nr}|${time ?? ""}`, g);
        });
        text = [...groups.values()]
          .sort(
            (x, y) =>
              (x.time ?? "").localeCompare(y.time ?? "") ||
              x.nr.localeCompare(y.nr, "pt-BR", { numeric: true }),
          )
          .map((g) => {
            const h = hourLabel(g.time);
            return [
              `*TREINAMENTO ${g.nr}*`.replace(" *", "*"),
              `${dl}${h ? ` as ${h}` : ""}`,
              "Local: Sala de Treinamentos AB5",
              "",
              sortNames(g.ids).join("\n"),
            ].join("\n");
          })
          .join("\n\n");
      } else if (k.startsWith(INTEGRATION_PREFIX)) {
        const client = first?.clients?.name ?? k.slice(INTEGRATION_PREFIX.length);
        const obs = first?.notes?.trim();
        text = [
          `*${client} - INTEGRAÇÃO*`,
          `${dl}${hour ? ` as ${hour}` : ""}`,
          ...(obs ? [`*${obs}*`] : []),
          "",
          list,
        ].join("\n");
      } else {
        text = [`*${label}*`, dl, "", list].join("\n");
      }
      out.push({ key: `b:${k}`, label, kind: "box", date, text });
    }
  }
  return out;
}
