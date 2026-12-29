import { describe, expect, it } from "vitest";
import { baseFolderPath, clientCc, fillItemAccounts, closestPlate, driverRanking, fixedRateio, matchDriverName, plateRuleSplit, folderMonthScore, fuelRateio, infoFields, itemAccountFor, maintenanceState, matchPhotosByTime, otherPlates, parseFuelPdf, parseFuelXml, pdfNoteFields, photoTime, pickMonthFolder, sharepointPath } from "./fleet-notes";

const KEY = "35261112345678000199550010000482111000482115";
const XML = `<?xml version="1.0"?><nfeProc><NFe><infNFe Id="NFe${KEY}" versao="4.00">
<ide><nNF>48211</nNF><dhEmi>2026-11-03T08:15:00-03:00</dhEmi></ide>
<emit><xNome>AUTO POSTO X LTDA</xNome><xFant>Posto X</xFant></emit>
<det nItem="1"><prod><xProd>OLEO DIESEL B S10</xProd><uCom>L</uCom><qCom>62.4000</qCom><vUnCom>6.1900</vUnCom><vProd>386.26</vProd><comb><cProdANP>820101034</cProdANP></comb></prod></det>
<total><ICMSTot><vNF>386.26</vNF></ICMSTot></total>
<infAdic><infCpl>PLACA: TDJ-9B37 KM: 84.320 MOTORISTA: MATHEUS QUIRINO - FROTA</infCpl></infAdic>
</infNFe></NFe></nfeProc>`;

describe("XML do posto", () => {
  it("lê chave, NF, combustível, placa, km e motorista", () => {
    const rows = parseFuelXml(XML, `${KEY}.xml`)!;
    expect(rows).toHaveLength(1);
    const r = rows[0]!;
    expect(r.item_no).toBe(1);
    expect(r.access_key).toBe(KEY);
    expect(r.nf_number).toBe("48211");
    expect(r.issuer).toBe("Posto X");
    expect(r.fuel).toBe("OLEO DIESEL B S10");
    expect(r.quantity).toBe(62.4);
    expect(r.unit_price).toBeCloseTo(6.19, 3);
    expect(r.total).toBe(386.26);
    expect(r.plate).toBe("TDJ9B37");
    expect(r.km).toBe(84320);
    expect(r.driver).toBe("Matheus Quirino");
  });
  it("placa antiga vira Mercosul e campos de observação também valem", () => {
    expect(infoFields("xCampo PLACA: FRE 2810 | HODOMETRO: 120880,5 | CONDUTOR: ANA DE SOUZA").plate).toBe("FRE2I10");
    expect(infoFields("HODOMETRO: 120880,5").km).toBe(120880.5);
    expect(infoFields("CONDUTOR: ANA DE SOUZA").driver).toBe("Ana de Souza");
  });
  it("arquivo que não é NF-e é ignorado", () => {
    expect(parseFuelXml("<evento/>", "x.xml")).toBeNull();
  });
  it("compra sem combustível e sem placa não vira abastecimento; com placa continua", () => {
    const compra = XML.replace(/<det nItem="1">[\s\S]*?<\/det>/, '<det nItem="1"><prod><xProd>Alicate De Pressao Garra</xProd><qCom>2</qCom><vUnCom>55.40</vUnCom><vProd>110.80</vProd></prod></det>');
    expect(parseFuelXml(compra.replace(/<infAdic>[\s\S]*?<\/infAdic>/, ""), `${KEY}.xml`)).toEqual([]);
    expect(parseFuelXml(compra, `${KEY}.xml`)).toHaveLength(1);
  });
});

describe("notas reais do posto", () => {
  const INFO = "CX:CAIXA 4 -  OP:CARLINDO V:432.  CLIENTE: AB5 INDUSTRIA E COMERCIO LTDA.  IE: 455143410113 .  PLACA: LQA-2I52 VOLKSWAGEN KOMBI     KM: 112643.  MOTORISTA: ANDRE JESUS. AV. MINISTRO ROBERTO CARDOSO ALVES 1215, PARQ INDUSTRIAL, MOGI GUACU/SP, CEP 13849-212.  MEDIA ATUAL 9,3 KM/L.";
  it("lê placa, km e motorista do texto do posto", () => {
    expect(infoFields(INFO)).toEqual({ plate: "LQA2I52", km: 112643, driver: "Andre Jesus" });
    expect(otherPlates(INFO, "LQA2I52")).toEqual([]);
    expect(otherPlates("PLACA: TDJ-9B39 ONIX KM: 53533.  MOTORISTA: ANDRE JESUS - TDE4F86 FROTA", "TDJ9B39")).toEqual(["TDE4F86"]);
  });
  it("liga a foto do WhatsApp pela hora", () => {
    expect(photoTime("WhatsApp Image 2026-11-04 at 15.16.43.jpeg")).toBe(Date.parse("2026-11-04T15:16:43-03:00"));
    const m = matchPhotosByTime(
      [{ key: "a", issued_at: "2026-11-04T15:14:00-03:00" }, { key: "b", issued_at: "2026-11-04T17:45:00-03:00" }, { key: "c", issued_at: "2026-11-01T08:00:00-03:00" }],
      ["WhatsApp Image 2026-11-04 at 15.16.43.jpeg", "WhatsApp Image 2026-11-04 at 17.51.28.jpeg"],
    );
    expect(m.get("a")).toBe("WhatsApp Image 2026-11-04 at 15.16.43.jpeg");
    expect(m.get("b")).toBe("WhatsApp Image 2026-11-04 at 17.51.28.jpeg");
    expect(m.has("c")).toBe(false);
  });
});

describe("pastas", () => {
  it("reconhece a pasta 112026 e sobe um nível quando colam a pasta do mês", () => {
    expect(pickMonthFolder([{ name: "102026" }, { name: "112026" }], "2026-11")?.name).toBe("112026");
    expect(folderMonthScore("112025", "2026-11")).toBe(0);
    expect(baseFolderPath("C:\\Users\\x\\AB5\\servidor dados - Compras\\04 COMPRAS\\04 CONSUMO VEICULAR\\02 XML\\112026")).toBe("Compras/04 COMPRAS/04 CONSUMO VEICULAR/02 XML");
  });
  it("acha a pasta do mês pelo nome", () => {
    expect(folderMonthScore("11 - NOVEMBRO", "2026-11")).toBeGreaterThan(0);
    expect(folderMonthScore("2026-11", "2026-11")).toBeGreaterThan(0);
    expect(folderMonthScore("11.2025", "2026-11")).toBe(0);
    expect(folderMonthScore("01", "2026-11")).toBe(0);
    expect(pickMonthFolder([{ name: "10 - OUTUBRO" }, { name: "11 - NOVEMBRO" }, { name: "12" }], "2026-11")?.name).toBe("11 - NOVEMBRO");
    expect(pickMonthFolder([{ name: "2026" }], "2026-02")).toBeNull();
  });
  it("converte o caminho do computador para o SharePoint", () => {
    expect(sharepointPath("C:\\Users\\x\\AB5\\servidor dados - Compras\\06 FISCAL\\POSTO\\")).toBe("Compras/06 FISCAL/POSTO");
  });
});

describe("rateio e centro de custo", () => {
  const clients = new Map([
    ["c1", { id: "c1", name: "Suzano", cc_prefix: "0102" }],
    ["c2", { id: "c2", name: "Indústria", cc_prefix: "0001" }],
  ]);
  const works = [
    { id: "w1", client_id: "c1", cc_suffix: "001", active: true },
    { id: "w2", client_id: "c1", cc_suffix: "002", active: true },
    { id: "w3", client_id: "c2", cc_suffix: "001", active: true },
  ];
  it("um serviço ativo usa o CC dele; mais de um vai para o almoxarifado", () => {
    expect(clientCc(clients.get("c2"), works).cc).toBe("0001001");
    expect(clientCc(clients.get("c1"), works).cc).toBe("0102999");
  });
  it("mesmo CC com dois rateios: vale o nome do cliente; sem prefixo, o CC vem da tabela", () => {
    const table = [
      { cc_code: "1001999", item_account: "003", description: "INDÚSTRIA" },
      { cc_code: "1001999", item_account: "008", description: "PATIO" },
      { cc_code: "2030999", item_account: "008", description: "SUZANO" },
    ];
    expect(itemAccountFor("1001999", table, "INDUSTRIA")).toBe("003");
    expect(itemAccountFor("1001999", table, "Pátio")).toBe("008");
    expect(itemAccountFor("1001999", table, "Outro")).toBeNull();
    expect(itemAccountFor("2030999", table, "Suzano Papel")).toBe("008");
    expect(clientCc({ id: "p", name: "PATIO", cc_prefix: null }, [], table)).toEqual({ cc: "1001999", rule: "CC da tabela Item Conta (cliente sem prefixo)" });
    expect(clientCc({ id: "c", name: "COCA", cc_prefix: "2025" }, [{ id: "w", client_id: "c", cc_suffix: null, active: true }]).cc).toBe("2025999");
  });
  it("rateio com outro nome vale pelo cliente escolhido no sistema", () => {
    const table = [
      { cc_code: "1001999", item_account: "003", description: "Indústria geral", client_id: "ind" },
      { cc_code: "1001999", item_account: "008", description: "PATIO" },
      { cc_code: "2004999", item_account: "008", description: "MARS", client_id: "mars" },
      { cc_code: "2004221", item_account: "018", description: "ADM MARS", client_id: "mars" },
    ];
    expect(itemAccountFor("1001999", table, "INDUSTRIA", "ind")).toBe("003");
    expect(itemAccountFor("1001999", table, "PATIO", "pat")).toBe("008");
    expect(itemAccountFor(null, table, "MARS", "mars")).toBe("008");
    expect(clientCc({ id: "ind", name: "INDUSTRIA", cc_prefix: null }, [], table).cc).toBe("1001999");
  });
  it("divide pelos dias desde o abastecimento anterior", () => {
    const schedules = [
      ...["2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-03"].map((d) => ({ vehicle_id: "v1", schedule_date: d, client_id: "c1" })),
      ...["2026-11-01", "2026-11-02"].map((d) => ({ vehicle_id: "v1", schedule_date: d, client_id: "c2" })),
      { vehicle_id: "v1", schedule_date: "2026-10-27", client_id: "c2" },
    ];
    const r = fuelRateio({ vehicleId: "v1", day: "2026-11-03", prevDay: "2026-10-27", total: 386.26, schedules, clients, works, accounts: [{ cc_code: "0102", item_account: "4.1.02" }] });
    expect(r.parts.map((p) => [p.client, p.days, p.cc, p.item_account])).toEqual([["Suzano", 5, "0102999", "4.1.02"], ["Indústria", 2, "0001001", null]]);
    expect(r.parts.reduce((s, p) => s + p.value, 0)).toBeCloseTo(386.26, 2);
  });
});

describe("manutenção", () => {
  it("vence pelo km ou pelo tempo", () => {
    const plan = { interval_km: 10000, interval_months: 6, base_km: 76100, base_date: "2026-06-12" };
    expect(maintenanceState(plan, null, 84320, "2026-11-11").status).toBe("em-dia");
    expect(maintenanceState(plan, null, 85300, "2026-11-11").status).toBe("perto");
    expect(maintenanceState(plan, null, 84320, "2026-11-20").status).toBe("perto");
    expect(maintenanceState(plan, null, 86200, "2026-11-11").status).toBe("vencida");
    expect(maintenanceState(plan, { km: 84000, date: "2026-11-01" }, 84320, "2026-11-11").status).toBe("em-dia");
    expect(maintenanceState(null, null, 1000, "2026-11-11").status).toBe("sem-regra");
  });
  it("revisão feita um pouco antes do próximo serviço informado conta como ele (CYT2B52)", () => {
    const plan = { interval_km: 10000, interval_months: null, base_km: 208500, base_date: null, next_items: [{ service: "Revisão + troca de óleo e filtros", km: 218500 }] };
    const s = maintenanceState(plan, { km: 218285, date: "2026-12-02" }, 218285, "2026-12-02");
    expect(s.nextKm).toBe(228285);
    expect(s.status).toBe("em-dia");
  });
});

describe("ADM como Diretoria", () => {
  it("cliente cujo CC calculado não está na tabela usa a linha com o nome dele", () => {
    const clients = new Map([["a", { id: "a", name: "ADM", cc_prefix: "2000" }]]);
    const works = [{ id: "w", client_id: "a", cc_suffix: null, active: true }];
    const accounts = [
      { cc_code: "2000999", item_account: "013", description: "COMERCIAL SERVIÇOS" },
      { cc_code: "2000999", item_account: "007", description: "SERVIÇOS" },
      { cc_code: "2000", item_account: "010", description: "ADM" },
    ];
    const r = fuelRateio({ vehicleId: "v", day: "2026-11-05", prevDay: "2026-11-01", total: 100, schedules: [{ vehicle_id: "v", schedule_date: "2026-11-03", client_id: "a" }], clients, works, accounts });
    expect([r.parts[0]!.cc, r.parts[0]!.item_account]).toEqual(["2000", "010"]);
  });
});

describe("ranking de entrega de notas", () => {
  it("motorista pela Transporte, pelo nome da nota quando não há programação, e prazo de 2 dias", () => {
    const names = new Map([["m1", "Maycon Roberto Ribeiro dos Santos"], ["m2", "André Jesus de Souza"]]);
    const vehicles = new Map([["URY3B26", "v1"], ["TDE4F86", "v2"]]);
    const schedules = [{ vehicle_id: "v1", schedule_date: "2026-11-02", driver_id: "m1" }, { vehicle_id: "v1", schedule_date: "2026-11-03", driver_id: "m1" }];
    const base = { plate_fix: null, driver_fix: null, total: 100 };
    const notes = [
      { ...base, id: "a", nf_number: "1", issued_at: "2026-11-02T15:00:00-03:00", plate: "URY3B26", driver: "MAYCON", note_file: "f.jpg" },
      { ...base, id: "b", nf_number: "2", issued_at: "2026-11-04T05:00:00-03:00", plate: "URY3B26", driver: "MAYCON", note_file: null },
      { ...base, id: "c", nf_number: "3", issued_at: "2026-11-10T19:00:00-03:00", plate: "TDE4F86", driver: "Andre Jesus", note_file: null },
    ];
    const r = driverRanking(notes, schedules, vehicles, names, "2026-11-11");
    const maycon = r.find((x) => x.key === "id:m1")!;
    expect([maycon.total, maycon.delivered, maycon.pending, maycon.score]).toEqual([2, 1, 1, 50]);
    const andre = r.find((x) => x.key === "id:m2")!;
    expect([andre.source, andre.waiting, andre.pending]).toEqual(["nota", 1, 0]);
  });
  it("nome da nota que casa com o cadastro vale mais que a Transporte", () => {
    const names = new Map([["c1", "Cristiano Aparecido Petekevicius"], ["m3", "Matheus Jonathan Braz de Viveiros"]]);
    const r = driverRanking(
      [{ id: "x", nf_number: "9", issued_at: "2026-11-05T11:58:00-03:00", plate: "TDJ9B39", plate_fix: null, driver: "Matheus Jonathan", driver_fix: "MATHEUS JONATHAN BRAZ DE VIVEIROS", total: 50, note_file: null }],
      [{ vehicle_id: "v", schedule_date: "2026-11-04", driver_id: "c1" }], new Map([["TDJ9B39", "v"]]), names, "2026-11-18");
    expect(r.map((x) => [x.key, x.pending])).toEqual([["id:m3", 1]]);
  });
  it("nome da nota sem cadastro e diferente do programado não vai para o motorista da Transporte", () => {
    const names = new Map([["d1", "Davi Mota Machado"]]);
    const r = driverRanking(
      [{ id: "y", nf_number: "91", issued_at: "2026-12-02T12:20:00-03:00", plate: "LQA2I52", plate_fix: null, driver: "Rosiel Fone", driver_fix: null, total: 225.5, note_file: "n.jpg" }],
      [{ vehicle_id: "v", schedule_date: "2026-12-02", driver_id: "d1" }], new Map([["LQA2I52", "v"]]), names, "2026-12-29");
    expect(r.map((x) => x.key)).toEqual(["nome:ROSIEL FONE"]);
  });
});

describe("CC à mão e placa com CC fixo", () => {
  const acc = [{ cc_code: "2004221", item_account: "018", description: "ADM MARS" }, { cc_code: "2030999", item_account: "008", description: "SUZANO" }];
  it("divide o valor pelas % de cada CC, fechando os centavos no último", () => {
    const r = fixedRateio([{ cc_code: "2004221", item_account: null, label: "ADM MARS", pct: 33.33 }, { cc_code: "2030999", item_account: null, label: "SUZANO", pct: 66.67 }], 100, "2026-11-05", "CC informado à mão", acc);
    expect(r.parts.map((p) => [p.cc, p.item_account, p.value])).toEqual([["2004221", "018", 33.33], ["2030999", "008", 66.67]]);
  });
  it("DAJ5I66 vai sempre para o 2004221", () => {
    expect(plateRuleSplit("DAJ5I66", acc)).toEqual([{ cc_code: "2004221", item_account: "018", label: "ADM MARS", pct: 100 }]);
    expect(plateRuleSplit("TDJ9B39", acc)).toBeNull();
    const dir = [{ cc_code: "2000", item_account: "010", description: "DIRETORIA" }, { cc_code: "2000", item_account: "010", description: "ADM" }];
    expect(plateRuleSplit("STW1E26", dir)).toEqual([{ cc_code: "2000", item_account: "010", label: "DIRETORIA", pct: 100 }]);
  });
});

describe("nota com dois combustíveis", () => {
  const TWO = XML.replace(/<det nItem="1">[\s\S]*?<\/det>/, `<det nItem="1"><prod><xProd>OLEO DIESEL B S10</xProd><uCom>L</uCom><qCom>50</qCom><vUnCom>6.00</vUnCom><vProd>300.00</vProd><comb><cProdANP>820101034</cProdANP></comb></prod></det>
<det nItem="2"><prod><xProd>ARLA 32</xProd><uCom>L</uCom><qCom>20</qCom><vUnCom>4.313</vUnCom><vProd>86.26</vProd><comb><cProdANP>810102001</cProdANP></comb></prod></det>`);
  it("vira duas linhas do mesmo XML, cada uma com o seu valor", () => {
    const rows = parseFuelXml(TWO, `${KEY}.xml`)!;
    expect(rows.map((r) => [r.item_no, r.fuel, r.quantity, r.total])).toEqual([[1, "OLEO DIESEL B S10", 50, 300], [2, "ARLA 32", 20, 86.26]]);
    expect(rows.every((r) => r.access_key === KEY && r.plate === "TDJ9B37")).toBe(true);
  });
});

describe("placa e motorista da nota → cadastro", () => {
  it("placa antiga vira a Mercosul cadastrada e erro de digitação acha a mais próxima", () => {
    expect(closestPlate("ECM8414", ["ECM8E14", "TDJ9B39"])).toBe("ECM8E14");
    expect(closestPlate("ECM-8E14", [], ["ECM8E14"])).toBe("ECM8E14");
    expect(closestPlate("TDJ9B3O", ["TDJ9B30", "TDJ9B39"])).toBe("TDJ9B30");
    expect(closestPlate("TDJ9B38", ["TDJ9B39"])).toBe("TDJ9B39");
    expect(closestPlate("XYZ1A23", ["TDJ9B39"])).toBe("XYZ1A23");
  });
  it("nome da nota vira o nome completo, primeiro entre os liberados", () => {
    const liberados = ["MATHEUS QUIRINO DA SILVA", "ANDRE DE JESUS SANTOS"];
    expect(matchDriverName("Matheus Quirino", liberados)).toBe("MATHEUS QUIRINO DA SILVA");
    expect(matchDriverName("Andre Jesus", liberados)).toBe("ANDRE DE JESUS SANTOS");
    expect(matchDriverName("Andre Jesu", liberados)).toBe("ANDRE DE JESUS SANTOS");
    expect(matchDriverName("Andre", liberados)).toBe("ANDRE DE JESUS SANTOS");
    expect(matchDriverName("Jessica Oci", ["Jéssica Faustino Castro Oki", "Jessica Souza"])).toBe("Jéssica Faustino Castro Oki");
    expect(matchDriverName("Jessica Ota", ["Jéssica Faustino Castro Oki", "Jessica Souza"])).toBe(null);
    expect(matchDriverName("Andre", [], ["ANDRE DE JESUS SANTOS", "ANDRE LUIZ"])).toBeNull();
    expect(matchDriverName("Carlos Souza", liberados, ["CARLOS EDUARDO SOUZA"])).toBe("CARLOS EDUARDO SOUZA");
    expect(matchDriverName("Carlos", liberados)).toBeNull();
  });
});

describe("rateio pelo km", () => {
  it("divide pelo km rodado em cada cliente no período", () => {
    const clients = new Map([["a", { id: "a", name: "Suzano", cc_prefix: "0102" }], ["b", { id: "b", name: "Mars", cc_prefix: "0200" }]]);
    const schedules = [
      { vehicle_id: "v", schedule_date: "2026-11-02", client_id: "a", km: 50, trips: 1 },
      { vehicle_id: "v", schedule_date: "2026-11-03", client_id: "a", km: 50, trips: 1 },
      { vehicle_id: "v", schedule_date: "2026-11-04", client_id: "b", km: 10, trips: 1, extra_client_ids: ["a"], extra_km: 20 },
    ];
    const r = fuelRateio({ vehicleId: "v", day: "2026-11-05", prevDay: "2026-11-01", total: 240, schedules, clients, works: [], accounts: [] });
    expect(r.basis).toBe("km");
    // Suzano: 100 + 100 + 20 extra = 220 km; Mars: 20 km.
    expect(r.parts.map((p) => [p.client, p.km, p.value])).toEqual([["Suzano", 220, 220], ["Mars", 20, 20]]);
  });
});

import { fuelRateio as _fuelRateio } from "./fleet-notes";
describe("rateio no mesmo dia", () => {
  it("abastecimento anterior no mesmo dia usa só o dia, não os últimos 30", () => {
    const schedules = [
      { vehicle_id: "v", schedule_date: "2026-10-20", client_id: "a", km: 50, trips: 1 },
      { vehicle_id: "v", schedule_date: "2026-11-12", client_id: "b", km: 10, trips: 1 },
    ];
    const clients = new Map([["a", { id: "a", name: "A", cc_prefix: "2001" }], ["b", { id: "b", name: "B", cc_prefix: "2002" }]]);
    const r = _fuelRateio({ vehicleId: "v", day: "2026-11-12", prevDay: "2026-11-12", total: 100, schedules, clients, works: [], accounts: [] });
    expect(r.from).toBe("2026-11-12");
    expect(r.parts.map((p) => p.client)).toEqual(["B"]);
  });
});

describe("rateio com serviço escolhido no caminhão", () => {
  it("Indústria com serviço vai para o CC do serviço, não para o 999", () => {
    const clients = new Map([["i", { id: "i", name: "INDUSTRIA", cc_prefix: "1001" }]]);
    const works = [
      { id: "ppo", client_id: "i", cc_suffix: "001", active: true, name: "PPO" },
      { id: "pliq", client_id: "i", cc_suffix: "004", active: true, name: "Pliq" },
    ];
    const schedules = [
      { vehicle_id: "t", schedule_date: "2026-11-10", client_id: "i", work_id: "ppo", km: 30, trips: 1 },
      { vehicle_id: "t", schedule_date: "2026-11-11", client_id: "i", work_id: "pliq", km: 10, trips: 1 },
      { vehicle_id: "t", schedule_date: "2026-11-12", client_id: "i", km: 10, trips: 1 },
    ];
    const r = _fuelRateio({ vehicleId: "t", day: "2026-11-12", prevDay: "2026-11-09", total: 100, schedules, clients, works, accounts: [] });
    expect(r.parts.map((p) => [p.client, p.cc, p.value])).toEqual([["INDUSTRIA · PPO", "1001001", 60], ["INDUSTRIA · Pliq", "1001004", 20], ["INDUSTRIA", "1001999", 20]]);
  });
});

describe("rateio com Suzano Local", () => {
  it("Suzano Local vai para o CC da Suzano", () => {
    const clients = new Map([["s", { id: "s", name: "SUZANO", cc_prefix: "2030" }], ["m", { id: "m", name: "MARS MM", cc_prefix: "2040" }]]);
    const schedules = [
      { vehicle_id: "v", schedule_date: "2026-11-10", client_id: null, is_suzano_local: true, km: 6, trips: 2 },
      { vehicle_id: "v", schedule_date: "2026-11-11", client_id: "m", km: 6, trips: 2 },
    ];
    const r = _fuelRateio({ vehicleId: "v", day: "2026-11-12", prevDay: "2026-11-09", total: 100, schedules, clients, works: [], accounts: [] });
    expect(r.parts.map((p) => [p.client, p.cc, p.value])).toEqual([["SUZANO", "2030999", 50], ["MARS MM", "2040999", 50]]);
  });
});

import { matchDriverName as _mdn } from "./fleet-notes";
describe("nome do motorista com 2 letras erradas em sobrenome longo", () => {
  it("Gosalves → Goncalves", () => {
    expect(_mdn("Guilherme Gosalves da Silva", [], ["Guilherme Goncalves da Silva", "Guilherme Fernando de Oliveira"])).toBe("Guilherme Goncalves da Silva");
  });
});

describe("obra adicional com serviço (caminhão/pickup)", () => {
  it("cada obra adicional vai para o CC do seu serviço", () => {
    const clients = new Map([["i", { id: "i", name: "INDUSTRIA", cc_prefix: "1001" }]]);
    const works = [
      { id: "ppo", client_id: "i", cc_suffix: "001", active: true, name: "PPO" },
      { id: "pliq", client_id: "i", cc_suffix: "004", active: true, name: "Pliq" },
    ];
    const schedules = [
      { vehicle_id: "t", schedule_date: "2026-11-10", client_id: "i", work_id: "ppo", km: 10, trips: 1, extra_client_ids: ["i"], extra_work_ids: ["pliq"], extra_km: 20 },
    ];
    const r = _fuelRateio({ vehicleId: "t", day: "2026-11-11", prevDay: "2026-11-09", total: 100, schedules, clients, works, accounts: [] });
    expect(r.parts.map((p) => [p.cc, p.value])).toEqual([["1001001", 50], ["1001004", 50]]);
  });
});

import { revisionWithOil, withOilRevision } from "./fleet-notes";
describe("revisão junto com a troca de óleo", () => {
  it("só próprio a combustão", () => {
    expect(revisionWithOil({ ownership: "proprio", model: "Palio" })).toBe(true);
    expect(revisionWithOil({ ownership: "proprio", model: "Dolphin Mini" })).toBe(false);
    expect(revisionWithOil({ ownership: "alugado", model: "Onix" })).toBe(false);
  });
  it("prefixa só serviços de óleo, sem repetir", () => {
    expect(withOilRevision("Troca de óleo e filtros")).toBe("Revisão + troca de óleo e filtros");
    expect(withOilRevision("Revisão + troca de óleo")).toBe("Revisão + troca de óleo");
    expect(withOilRevision("Verificar freios")).toBe("Verificar freios");
  });
});

describe("cupom em PDF (NFC-e do posto)", () => {
  // Textos como o pdfTexts devolve (um por Tj) do PDF da Linx Posto Fácil.
  const PARTS = ("CNPJ 16.581.582/0001-87 COMERCIAL DE COMBUSTIVEIS APOLLO ANHANGUERA LTDA Valor total R$ 238,89 Valor a Pagar R$ 238,89 "
    + "Consulte pela Chave de Acesso em https://www.nfce.fazenda.sp.gov.br/consulta 3526 1116 5815 8200 0187 6500 1000 1521 3310 4345 4970 "
    + "CONSUMIDOR - CNPJ 03.102.481/0001-34 NFC-e nº 000152133 Série 001 27/11/2026 17:48:46 Protocolo de autorização: 13526008192923049 "
    + "PLACA: TDJ9B45 KM: 83457 MARCA: ONIX USUARIO: VIVINEY CNPJ: 03102481000134 IE: 455143410113").split(" ");

  it("lê NF (sem zeros à esquerda), chave, placa e valor a pagar", () => {
    expect(pdfNoteFields(PARTS)).toEqual({ nf: "152133", chave: "35261116581582000187650010001521331043454970", placa: "TDJ9B45", total: 238.89 });
  });

  it("sem o nº escrito, tira a NF da chave", () => {
    const parts = PARTS.filter((p) => p !== "NFC-e" && p !== "nº" && p !== "000152133");
    expect(pdfNoteFields(parts)?.nf).toBe("152133");
  });

  it("PDF sem texto de cupom devolve null (vai para a IA)", () => {
    expect(pdfNoteFields([])).toBeNull();
    expect(pdfNoteFields(["Fatura", "123"])).toBeNull();
  });
});

describe("cupom em PDF sem XML vira abastecimento", () => {
  const PARTS = ("CNPJ 16.581.582/0001-87 COMERCIAL DE COMBUSTIVEIS APOLLO ANHANGUERA LTDA AVENIDA GRACILIANO RAMOS, 22, ANTONIO ZANAGA, "
    + "Americana, 13474-480 ------ Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica ------ # COD DESC QTD UN VL UNIT VL TOTAL ------ "
    + "001 C1 B15-GASOLINA COMUM 37,980 L X 6,290 238,89 ------ Qtde. total de itens 1 Valor total R$ 238,89 Valor a Pagar R$ 238,89 "
    + "FORMA DE PAGAMENTO VALOR PAGO R$ Crédito Loja 238,89 ------ Consulte pela Chave de Acesso em https://www.nfce.fazenda.sp.gov.br/consulta "
    + "3526 1116 5815 8200 0187 6500 1000 1521 3310 4345 4970 CONSUMIDOR - CNPJ 03.102.481/0001-34 NFC-e nº 000152133 Série 001 27/11/2026 17:48:46 "
    + "Via consumidor Protocolo de autorização: 13526008192923049 Data de autorização: 27/11/2026 17:48:42 "
    + "PLACA: TDJ9B45 KM: 83457 MARCA: ONIX USUARIO: VIVINEY (F-1809) AB5 INDUSTRIA E COMERCIO LTDA ASS: ____ ICMS monofasico").split(" ");

  it("lê os mesmos campos do XML", () => {
    const rows = parseFuelPdf(PARTS, "NFC-e_152133_27-11-2026_1748.pdf")!;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      access_key: "35261116581582000187650010001521331043454970", item_no: 1, xml_file: "NFC-e_152133_27-11-2026_1748.pdf",
      issued_at: "2026-11-27T17:48:46-03:00", nf_number: "152133", issuer: "COMERCIAL DE COMBUSTIVEIS APOLLO ANHANGUERA LTDA",
      plate: "TDJ9B45", km: 83457, driver: "Viviney", fuel: "B15-GASOLINA COMUM", quantity: 37.98, unit_price: 6.29, total: 238.89,
    });
  });

  it("PDF sem itens de cupom não vira linha", () => {
    expect(parseFuelPdf(["Fatura", "3526 1116 5815 8200 0187 6500 1000 1521 3310 4345 4970"], "f.pdf")).toBeNull();
  });
});

describe("rateio aprovado sem item conta", () => {
  it("completa o item conta pelo cadastro atual sem mexer no CC e nos valores", () => {
    const r = { from: "2026-11-30", to: "2026-12-01", fallback: false, parts: [{ client_id: "m", client: "MANSERV", days: 0, pct: 100, value: 111.87, cc: "2121999", cc_rule: "x", item_account: null }] };
    const out = fillItemAccounts(r, [{ cc_code: "2121999", item_account: "008", description: "MANSERV" }]);
    expect(out.parts[0]).toMatchObject({ cc: "2121999", value: 111.87, pct: 100, item_account: "008" });
    expect(fillItemAccounts(r, [])).toEqual(r);
  });
});
